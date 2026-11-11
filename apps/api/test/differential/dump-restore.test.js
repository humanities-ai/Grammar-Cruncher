"use strict";

// R10's restart and R29's GET half (plan.md A8). Restarting gc-api loses nothing, and a dump taken with vm-deploy's
// exact mysqldump flags restores into an empty database that gives identical contract GETs and the same schema
// version. Needs a real MySQL: run through scripts/test-db.sh. Without its variables, including
// TEST_DB_CONTAINER, the test FAILS. It doesn't skip.
//
// The dump is taken as A3's schema test takes it (test/db/schema.test.js, "R29's schema part"): `docker exec` on
// TEST_DB_CONTAINER, as a user with only SELECT, SHOW VIEW, TRIGGER, with the passwords in docker's environment
// and `-e MYSQL_PWD`, never on a command line. It restores through the root login, because the dump holds LOCK
// TABLES (vm-deploy plan).
//
// What "loses nothing" covers here: the seed (`bin/seed.js`), then writes through HTTP on top of it, then the GET
// list (test/support/ops.js) and /healthz, and the next ids, all the same after a SIGKILL and a new process, and
// again on the restored copy.

const { test } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { API_ROOT, adminConnection, apiEnv, freshDatabase, request, requireDbEnv, startApi, waitForHealth } = require("../support/db");
const { httpCall } = require("../support/mock");
const { readContract } = require("../support/ops");

const SERVE_LIMIT_MS = 60000;
const DUMP_FLAGS = ["--single-transaction", "--quick", "--no-tablespaces", "--set-gtid-purged=OFF", "--default-character-set=utf8mb4"];

function run(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: API_ROOT, env: apiEnv(env), stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (part) => (out += part));
    child.stderr.on("data", (part) => (out += part));
    const timer = setTimeout(() => child.kill("SIGKILL"), 90000);
    child.once("error", reject);
    child.once("close", (code) => {
      clearTimeout(timer);
      resolve({ code, out });
    });
  });
}

function inContainer(args, password, input) {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", ["exec", ...(input === undefined ? [] : ["-i"]), "-e", "MYSQL_PWD", process.env.TEST_DB_CONTAINER, ...args], {
      env: { ...process.env, MYSQL_PWD: password },
      stdio: ["pipe", "pipe", "pipe"],
    });
    child.stdin.on("error", () => {});
    const out = [];
    let err = "";
    child.stdout.on("data", (part) => out.push(part));
    child.stderr.on("data", (part) => (err += part));
    child.once("error", reject);
    const timer = setTimeout(() => child.kill("SIGKILL"), 60000);
    child.once("close", (code) => {
      clearTimeout(timer);
      resolve({ code, out: Buffer.concat(out), err });
    });
    child.stdin.end(input);
  });
}

async function serve(t, url) {
  const server = await startApi(t, { DATABASE_URL: url, AUTH_MODE: "none" });
  const health = await waitForHealth(server, 200, SERVE_LIMIT_MS);
  return { server, call: httpCall(server.port), health: health.json };
}

async function ok(call, method, target, body) {
  const res = await call(method, target, body);
  assert.strictEqual(res.status, 200, `${method} ${target} answered ${res.status} ${res.text}`);
  return res.body;
}

async function sameAs(want, call, label) {
  const got = await readContract(call, want.map((r) => r.path));
  for (let i = 0; i < want.length; i++) {
    assert.deepStrictEqual({ status: got[i].status, body: got[i].body }, { status: want[i].status, body: want[i].body }, `${label}: GET ${want[i].path} differs`);
  }
}

// The ids the next POSTs get, one per counter. Called on two copies that must agree.
async function nextIds(call) {
  const course = await ok(call, "POST", "/course", { name: "Probe" });
  const module = await ok(call, "POST", "/module", { name: "Probe", courseid: course.id });
  const word = await ok(call, "POST", "/word/noun", { spelling: "Probe", definition: "probe" });
  const vocab = await ok(call, "POST", "/vocab", { name: "Probe", module: [] });
  const assignment = await ok(call, "POST", "/assignment-admin", { name: "Probe", type: "free form", grade: "practice", published: 0, directions: "" });
  return [course.id, module.id, word.id, vocab.id, assignment.id];
}

test("R10 and R29: a restart, and a dump restored to a new database, give the same GETs, /healthz and next ids", async (t) => {
  requireDbEnv(["DATABASE_URL", "TEST_DB_ADMIN_URL", "TEST_DB_CONTAINER"]);
  for (const rel of ["bin/seed.js", "src/routes.js"]) assert.ok(fs.existsSync(path.join(API_ROOT, rel)), `${rel} must exist`);

  const db = await freshDatabase();
  t.after(() => db.drop());
  const first = await serve(t, db.url);
  const seeded = await run(["bin/seed.js"], { DATABASE_URL: db.url });
  assert.strictEqual(seeded.code, 0, `bin/seed.js: ${seeded.out}`);

  // Writes through gc-api on top of the seed, so the restart covers what a request committed, not only an import.
  const word = await ok(first.call, "POST", "/word/noun", { spelling: "Größe 😀", definition: "size", gender: "feminine", weak: 0, form: [] });
  await ok(first.call, "PUT", "/vocablist/vl2", { nounlist: [{ posid: word.id }, { posid: "3" }], verblist: [{ posid: "22" }], modifierlist: [{ posid: "38", pos: "article" }] });
  await ok(first.call, "PUT", "/course/2", { name: "GER5006 – Straße" });
  await ok(first.call, "DELETE", "/section/2");
  await ok(first.call, "POST", "/assignment-admin", {
    name: "Nach dem Neustart",
    type: "vocab list",
    grade: "assessment",
    published: 1,
    start: Date.now() - 400 * 24 * 60 * 60 * 1000,
    due: null,
    moduleid: "m1",
    sectionid: "1",
    vocabid: "vl2",
    directions: "Bilde einen Satz.",
    passage: { text: "Kind" },
    position: [{ description: "Subjekt", punctuation: "period", mapping: "WHO" }],
    recycle: 1,
    recycleorder: "shuffle",
    recyclenoun: 2,
    recycleverb: null,
    recyclemodifier: null,
  });

  const before = await readContract(first.call);
  assert.ok(before.length > 80, `the GET list covers the seed: ${before.length} paths`);
  for (const r of before) assert.strictEqual(r.status, 200, `GET ${r.path} answered ${r.status}`);

  // R10: a hard stop and a new process on the same database.
  await first.server.stop();
  const again = await serve(t, db.url);
  await sameAs(before, again.call, "after a restart");
  assert.deepStrictEqual(again.health, first.health, "/healthz after a restart");

  // R29: vm-deploy's dump, as a SELECT, SHOW VIEW, TRIGGER user, restored into an empty database.
  const backupUser = `gc_t_b_${crypto.randomBytes(4).toString("hex")}`;
  const backupPassword = crypto.randomBytes(16).toString("hex");
  const root = await adminConnection();
  try {
    await root.query("CREATE USER ?@'%' IDENTIFIED BY ?", [backupUser, backupPassword]);
    await root.query(`GRANT SELECT, SHOW VIEW, TRIGGER ON \`${db.name}\`.* TO ?@'%'`, [backupUser]);
  } finally {
    await root.end();
  }
  t.after(async () => {
    const conn = await adminConnection();
    try {
      await conn.query("DROP USER IF EXISTS ?@'%'", [backupUser]);
    } finally {
      await conn.end();
    }
  });

  const dump = await inContainer(["mysqldump", "--protocol=tcp", "-h127.0.0.1", `-u${backupUser}`, ...DUMP_FLAGS, db.name], backupPassword);
  assert.strictEqual(dump.code, 0, dump.err);
  assert.match(dump.out.toString("utf8"), /-- Dump completed/);

  const restored = await freshDatabase();
  t.after(() => restored.drop());
  const rootPassword = decodeURIComponent(new URL(process.env.TEST_DB_ADMIN_URL).password);
  const loaded = await inContainer(["mysql", "--protocol=tcp", "-h127.0.0.1", "-uroot", "--default-character-set=utf8mb4", restored.name], rootPassword, dump.out);
  assert.strictEqual(loaded.code, 0, loaded.err);

  const copy = await serve(t, restored.url);
  assert.deepStrictEqual(copy.health, again.health, "the same schema on /healthz");
  assert.strictEqual(copy.health.ok, true);
  assert.ok(Number.isInteger(copy.health.schema) && copy.health.schema >= 1, `schema: ${JSON.stringify(copy.health)}`);
  await sameAs(before, copy.call, "on the restored copy");

  // The counters came across too: the next ids agree with the original's.
  assert.deepStrictEqual(await nextIds(copy.call), await nextIds(again.call), "next ids on the restored copy");

  const res = await request(copy.server.port, "GET", "/healthz");
  assert.strictEqual(res.status, 200);
});
