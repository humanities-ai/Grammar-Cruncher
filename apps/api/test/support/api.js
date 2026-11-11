"use strict";

// Shared by test/db/words.test.js and test/db/courses.test.js (plan.md A4). Not a test file: no script runs
// test/support by itself.
//
//   const ready = sharedApi(["src/repo/words.js"]);
//   test("...", async () => {
//     const api = await ready();   // asserts A4's files exist, then an empty database behind a running gc-api
//     const res = await api.call("POST", "/word/noun", { spelling: "Kind" });
//     await api.sql("SELECT ...");
//   });
//
// One gc_t_<random> database and one `node src/server.js` per test file (each costs a second or more), started
// on the first ready() and stopped by the file's after(). Every ready() empties the content tables and
// id_counters first, so each test starts from an empty database with no counters (the mock's `|| 1`).
//
// gc-api is exercised as the apps reach it, through HTTP, so the status a test sees is the one toResponse()
// gives a client. The route is not called in this process: db.js's loop never lets a process exit, which is
// why A3's tests run db.js in a child too.

const assert = require("node:assert");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { after } = require("node:test");
const { API_ROOT, freshDatabase, request, requireDbEnv, sleep, startApi, waitForHealth } = require("./db");

const SERVE_LIMIT_MS = 60000;

// Children before parents, so no foreign key refuses a delete.
const CONTENT_TABLES = [
  "assignment_positions",
  "vocab_entries",
  "vocab_list_modules",
  "assignments",
  "vocab_lists",
  "sections",
  "modules",
  "courses",
  "words",
  "id_counters",
];

let routeChecked = false;

// src/routes.js must load and export route(). Checked in a child, once, so a module that opens a pool or a
// timer when required can't keep this process alive.
function checkRouteModule() {
  if (routeChecked) return;
  const out = spawnSync(
    process.execPath,
    ["-e", 'const m = require("./src/routes.js"); process.stdout.write(typeof m.route); process.exit(0);'],
    { cwd: API_ROOT, env: { NODE_ENV: "test" }, encoding: "utf8", timeout: 30000 }
  );
  assert.strictEqual(out.status, 0, `requiring src/routes.js failed:\n${out.stderr}`);
  assert.strictEqual(out.stdout, "function", "src/routes.js must export route(method, resource, p2, p3, query, body)");
  routeChecked = true;
}

function sharedApi(files = []) {
  const cleanups = [];
  const scope = { after: (fn) => cleanups.push(fn) };
  after(async () => {
    for (const fn of cleanups.reverse()) {
      try {
        await fn();
      } catch (e) {
        // the next cleanup still runs
      }
    }
  });

  let booted;
  async function boot() {
    const fresh = await freshDatabase();
    scope.after(() => fresh.drop());
    const admin = await fresh.admin();
    scope.after(() => admin.end());
    const server = await startApi(scope, { DATABASE_URL: fresh.url, AUTH_MODE: "none" });
    await waitForHealth(server, 200, SERVE_LIMIT_MS);
    return { fresh, admin, server };
  }

  return async function ready() {
    requireDbEnv();
    for (const rel of ["src/routes.js", "src/repo/ids.js", ...files]) {
      assert.ok(fs.existsSync(path.join(API_ROOT, rel)), `${rel} must exist (plan.md A4)`);
    }
    checkRouteModule();
    booted = booted || boot();
    const ctx = await booted;
    for (const table of CONTENT_TABLES) await ctx.admin.query(`DELETE FROM \`${table}\``);
    return client(ctx);
  };
}

function client({ fresh, admin, server }) {
  // { status, body (parsed JSON or undefined), text }. body undefined sends nothing.
  async function call(method, target, body) {
    const options = {};
    if (body !== undefined) {
      options.body = typeof body === "string" ? body : JSON.stringify(body);
      options.headers = { "Content-Type": "application/json" };
    }
    const res = await request(server.port, method, target, options);
    return { status: res.status, body: res.json, text: res.text };
  }

  // A 200, or a failure naming the call and what came back.
  async function ok(method, target, body) {
    const res = await call(method, target, body);
    assert.strictEqual(res.status, 200, `${method} ${target} answered ${res.status} ${res.text}`);
    return res.body;
  }

  // A refusal with this status and the { MSG } body, holding nothing from the driver.
  async function refused(status, method, target, body) {
    const res = await call(method, target, body);
    assert.strictEqual(res.status, status, `${method} ${target} ${JSON.stringify(body)} answered ${res.status} ${res.text}`);
    assert.ok(res.body && typeof res.body.MSG === "string", `${method} ${target}: body must be { MSG }, was ${res.text}`);
    assert.doesNotMatch(res.body.MSG, /ER_[A-Z]|sqlMessage|Data too long|foreign key constraint|INSERT INTO|UPDATE `?\w+`? SET/i, "a driver message reached the body");
    return res.body;
  }

  // Rows as plain objects, through the root connection on this test's database.
  async function sql(query, params) {
    const [rows] = await admin.query(query, params);
    return Array.isArray(rows) ? rows.map((row) => ({ ...row })) : rows;
  }

  return { call, ok, refused, sql, fresh, port: server.port };
}

module.exports = { sharedApi, sleep };
