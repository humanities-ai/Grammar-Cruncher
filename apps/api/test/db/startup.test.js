"use strict";

// Startup and recovery, spawning `node src/server.js` (plan.md A3; R24, R25, R26, R13/R14's overlap).
// Needs a real MySQL: run through scripts/test-db.sh. Without its variables every test here FAILS. None skips.
// "The database goes away" is P8's TCP forwarder closing, so no test needs Docker control.
//
// CONTRACTS THE IMPLEMENTER MUST MEET (tests can't be edited once committed)
//
// GET /healthz (and /v1.2/healthz, as every route's version segment goes), with no identity, in any AUTH_MODE:
//   database answering and migrations done: 200, body exactly { ok: true, schema: <database's version> }, a number.
//   otherwise: 503, body exactly { ok: false }, not A6's { MSG }. Content-Type is JSON.
//   GET only. A6 pins POST and HEAD /healthz as needing auth, so they stay 401 with no identity.
//
// Every other route while not serving: auth runs first and needs no database, so 401 and 403 are unchanged, and
//   an allowed caller gets 503 { MSG }.
//
// Not reachable (a closed port, or a login the server refuses): the process stays up and retries, with backoff
//   from 1 s to a 30 s ceiling. It never exits for this, and it isn't a failed migration.
//
// Recovery has no restart. Timings these tests allow: a lost database shows as 503 within LOSS_LIMIT_MS,
//   and a database that's back shows as 200 within RECOVERY_LIMIT_MS, which is the backoff ceiling plus margin.
//
// Passwords: the one in DATABASE_URL is in neither stdout nor stderr, ever. stdout carries only A6's JSON lines.
//
// Settings come from the environment: DATABASE_URL, PORT, HOST, AUTH_MODE, GC_INSTRUCTORS and so on (P1).

const { test, describe } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { createForwarder } = require("../support/forwarder");
const { API_ROOT, freePort, freshDatabase, request, requireDbEnv, sleep, startApi, waitForHealth } = require("../support/db");

const CANARY = "CANARY" + "-not-a-real-password";
const MIGRATIONS = path.join(API_ROOT, "migrations");
const LISTEN_LIMIT_MS = 15000;
const LOSS_LIMIT_MS = 15000;
const RECOVERY_LIMIT_MS = 45000;

const STUDENT = { "X-Remote-User": "student@example.test", "X-Remote-Affiliation": "student" };
const INSTRUCTOR = { "X-Remote-User": "prof@example.test" };
const HEADER_MODE = { AUTH_MODE: "header", GC_INSTRUCTORS: "prof@example.test" };
const JSON_BODY = { "Content-Type": "application/json" };

const codeVersion = () =>
  Math.max(...fs.readdirSync(MIGRATIONS).map((f) => /^(\d+)_.*\.sql$/.exec(f)).filter(Boolean).map((m) => Number(m[1])));

function preflight() {
  requireDbEnv();
  const db = path.join(API_ROOT, "src", "db.js");
  assert.ok(fs.existsSync(db), "src/db.js must exist (plan.md A3)");
}

// A real database reached only through a forwarder, which starts closed: no database yet.
async function behindForwarder(t) {
  preflight();
  const db = await freshDatabase();
  t.after(() => db.drop());
  const fwd = await createForwarder(db.url);
  t.after(() => fwd.close());
  await fwd.close();
  return { db, fwd };
}

// A DATABASE_URL on a port nothing listens on. Touches no database at all.
async function closedPortUrl() {
  return `mysql://gc_api:${CANARY}@127.0.0.1:${await freePort()}/gc_t_none`;
}

async function assertUnavailable(api, target = "/healthz") {
  const res = await request(api.port, "GET", target);
  assert.strictEqual(res.status, 503, res.text);
  assert.deepStrictEqual(res.json, { ok: false });
  assert.match(res.headers["content-type"], /^application\/json/);
}

function assertOnlyJsonOnStdout(api) {
  for (const line of api.output.out.split("\n").filter(Boolean)) {
    assert.doesNotThrow(() => JSON.parse(line), `stdout is only A6's JSON lines; got: ${line}`);
  }
}

describe("no database", () => {
  test("the variables are set: this file never skips", () => {
    requireDbEnv(["DATABASE_URL", "TEST_DB_ADMIN_URL", "TEST_DB_CONTAINER"]);
  });

  test("/healthz answers 503 { ok: false } and the process stays up, retrying", async (t) => {
    preflight();
    const api = await startApi(t, { DATABASE_URL: await closedPortUrl() });
    await waitForHealth(api, 503, LISTEN_LIMIT_MS);
    for (let i = 0; i < 4; i += 1) {
      await assertUnavailable(api);
      await sleep(1000); // Past the first backoff steps: a retry that exits would show here.
    }
    await assertUnavailable(api, "/v1.2/healthz");
    assert.ok(api.alive(), "an unreachable database isn't a failed migration");
  });

  test("the canary password is never printed, even when every route is asked for", async (t) => {
    preflight();
    const api = await startApi(t, { DATABASE_URL: await closedPortUrl(), NODE_ENV: "development" });
    await waitForHealth(api, 503, LISTEN_LIMIT_MS);
    for (const [method, target] of [["GET", "/course"], ["GET", "/word"], ["POST", "/course"], ["GET", "/nope"]]) {
      const res = await request(api.port, method, target, method === "POST" ? { body: "{}", headers: JSON_BODY } : {});
      assert.strictEqual(res.status, 503, target);
      assert.ok(!res.text.includes(CANARY));
    }
    await sleep(2500);
    assert.ok(api.alive());
    assert.ok(!api.output.out.includes(CANARY), "canary on stdout");
    assert.ok(!api.output.err.includes(CANARY), "canary on stderr");
    assert.ok(!api.output.err.includes("mysql://"), "no connection string on stderr");
    assertOnlyJsonOnStdout(api);
  });

  test("a login the server refuses is waiting too: it stays up, 503, and doesn't print the password", async (t) => {
    preflight();
    const db = await freshDatabase();
    t.after(() => db.drop());
    const wrong = new URL(db.url);
    wrong.password = CANARY;
    const api = await startApi(t, { DATABASE_URL: wrong.href });
    await waitForHealth(api, 503, LISTEN_LIMIT_MS);
    await sleep(2500);
    await assertUnavailable(api);
    assert.ok(api.alive());
    assert.ok(!(api.output.out + api.output.err).includes(CANARY));
  });
});

describe("the database appearing and going away", () => {
  test("503, then 200 { ok: true, schema } once it opens, with no restart", async (t) => {
    const { db, fwd } = await behindForwarder(t);
    const api = await startApi(t, { DATABASE_URL: fwd.url });
    await waitForHealth(api, 503, LISTEN_LIMIT_MS);
    await sleep(1500);
    await assertUnavailable(api);
    const pid = api.child.pid;

    await fwd.open();
    const res = await waitForHealth(api, 200, RECOVERY_LIMIT_MS);
    assert.deepStrictEqual(res.json, { ok: true, schema: codeVersion() });
    assert.match(res.headers["content-type"], /^application\/json/);
    assert.ok(api.alive());
    assert.strictEqual(api.child.pid, pid);

    const password = new URL(db.url).password;
    assert.ok(!(api.output.out + api.output.err).includes(password), "the real password is never printed either");
    assertOnlyJsonOnStdout(api);
  });

  test("200, 503, 200 across a close and an open, twice, with no restart", async (t) => {
    const { db, fwd } = await behindForwarder(t);
    await fwd.open();
    const api = await startApi(t, { DATABASE_URL: fwd.url });
    const want = { ok: true, schema: codeVersion() };
    assert.deepStrictEqual((await waitForHealth(api, 200, RECOVERY_LIMIT_MS)).json, want);

    for (let round = 0; round < 2; round += 1) {
      await fwd.close();
      const down = await waitForHealth(api, 503, LOSS_LIMIT_MS);
      assert.deepStrictEqual(down.json, { ok: false });
      await fwd.open();
      assert.deepStrictEqual((await waitForHealth(api, 200, RECOVERY_LIMIT_MS)).json, want);
      assert.ok(api.alive(), `round ${round}`);
    }
    assert.ok(!(api.output.out + api.output.err).includes(new URL(db.url).password));
  });

  test("the schema it reports is the database's, and it isn't migrated twice by coming back", async (t) => {
    const { db, fwd } = await behindForwarder(t);
    await fwd.open();
    const api = await startApi(t, { DATABASE_URL: fwd.url });
    await waitForHealth(api, 200, RECOVERY_LIMIT_MS);
    const read = async () => {
      const conn = await db.admin();
      try {
        return (await conn.query("SELECT version, applied_at FROM schema_migrations ORDER BY version"))[0];
      } finally {
        await conn.end();
      }
    };
    const before = await read();
    await fwd.close();
    await waitForHealth(api, 503, LOSS_LIMIT_MS);
    await sleep(1100);
    await fwd.open();
    await waitForHealth(api, 200, RECOVERY_LIMIT_MS);
    assert.deepStrictEqual(await read(), before);
  });
});

describe("R26 and auth: during an outage, auth still answers", () => {
  async function checkOutage(api) {
    const noIdentity = await request(api.port, "GET", "/course");
    assert.strictEqual(noIdentity.status, 401, noIdentity.text);
    assert.deepStrictEqual(noIdentity.json, { MSG: "Sign-in required." });

    const noIdentityWrite = await request(api.port, "POST", "/course", { body: "{}", headers: JSON_BODY });
    assert.strictEqual(noIdentityWrite.status, 401, noIdentityWrite.text);

    const studentWrite = await request(api.port, "POST", "/course", { body: "{}", headers: { ...JSON_BODY, ...STUDENT } });
    assert.strictEqual(studentWrite.status, 403, studentWrite.text);
    assert.deepStrictEqual(studentWrite.json, { MSG: "You don't have permission to do that." });

    const studentAdminRead = await request(api.port, "GET", "/stat", { headers: STUDENT });
    assert.strictEqual(studentAdminRead.status, 403, studentAdminRead.text);

    const studentRead = await request(api.port, "GET", "/course", { headers: STUDENT });
    assert.strictEqual(studentRead.status, 503, studentRead.text);
    assert.strictEqual(typeof studentRead.json.MSG, "string");

    const instructorWrite = await request(api.port, "POST", "/course", { body: "{}", headers: { ...JSON_BODY, ...INSTRUCTOR } });
    assert.strictEqual(instructorWrite.status, 503, instructorWrite.text);
    assert.strictEqual(typeof instructorWrite.json.MSG, "string");

    // /healthz is public, and GET only: A6 pins the others as needing auth.
    await assertUnavailable(api);
    assert.strictEqual((await request(api.port, "POST", "/healthz", { body: "{}", headers: JSON_BODY })).status, 401);
    assert.strictEqual((await request(api.port, "HEAD", "/healthz")).status, 401);
  }

  test("before the database has ever been there: no header 401, a student's write 403, an instructor 503", async (t) => {
    const { fwd } = await behindForwarder(t);
    const api = await startApi(t, { DATABASE_URL: fwd.url, ...HEADER_MODE });
    await waitForHealth(api, 503, LISTEN_LIMIT_MS);
    await checkOutage(api);
    assert.ok(api.alive());
  });

  test("after it goes away: the same, and /healthz needs no identity when it's back", async (t) => {
    const { fwd } = await behindForwarder(t);
    await fwd.open();
    const api = await startApi(t, { DATABASE_URL: fwd.url, ...HEADER_MODE });
    const up = await waitForHealth(api, 200, RECOVERY_LIMIT_MS);
    assert.deepStrictEqual(up.json, { ok: true, schema: codeVersion() });

    await fwd.close();
    await waitForHealth(api, 503, LOSS_LIMIT_MS);
    await checkOutage(api);

    await fwd.open();
    assert.deepStrictEqual((await waitForHealth(api, 200, RECOVERY_LIMIT_MS)).json, { ok: true, schema: codeVersion() });
    assert.strictEqual((await request(api.port, "GET", "/course")).status, 401, "401 is still 401 while serving");
    assert.strictEqual((await request(api.port, "POST", "/course", { body: "{}", headers: { ...JSON_BODY, ...STUDENT } })).status, 403);
  });
});
