"use strict";

// withTx (src/db.js) retries the whole transaction once on ER_LOCK_DEADLOCK (errno 1213) and on nothing else.
// A fake `mysql2/promise` stands in for the pool, so no MySQL is needed. `script` holds what each attempt's
// callback does; `log` records every connection event in order.

const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");

const API = path.resolve(__dirname, "../..");
const log = [];
let connections = 0;
let rollbackFails = false;

const fakePool = {
  pool: { on() {} },
  async getConnection() {
    const id = ++connections;
    log.push(`get ${id}`);
    return {
      id,
      beginTransaction: async () => void log.push(`begin ${id}`),
      commit: async () => void log.push(`commit ${id}`),
      rollback: async () => {
        log.push(`rollback ${id}`);
        if (rollbackFails) throw new Error("rollback failed");
      },
      release: () => void log.push(`release ${id}`),
    };
  },
  query: async () => [[{ 1: 1 }]],
};
const resolved = require.resolve("mysql2/promise", { paths: [API] });
require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: { createPool: () => fakePool } };
process.env.DATABASE_URL = "mysql://fake:fake@127.0.0.1:1/gc";
const { withTx } = require(path.join(API, "src/db.js"));

const deadlock = () => Object.assign(new Error("Deadlock found when trying to get lock"), { code: "ER_LOCK_DEADLOCK", errno: 1213 });

function reset() {
  log.length = 0;
  connections = 0;
  rollbackFails = false;
}

test("a deadlock is retried once, on a new connection, and the second attempt's result is returned", async () => {
  reset();
  let calls = 0;
  const result = await withTx(async (conn) => {
    calls += 1;
    if (calls === 1) throw deadlock();
    return `done on ${conn.id}`;
  });
  assert.strictEqual(result, "done on 2");
  assert.strictEqual(calls, 2);
  assert.deepStrictEqual(log, ["get 1", "begin 1", "rollback 1", "release 1", "get 2", "begin 2", "commit 2", "release 2"]);
});

test("a deadlock reported by errno alone is retried", async () => {
  reset();
  let calls = 0;
  const result = await withTx(async () => {
    calls += 1;
    if (calls === 1) throw Object.assign(new Error("deadlock"), { errno: 1213 });
    return "ok";
  });
  assert.strictEqual(result, "ok");
  assert.strictEqual(calls, 2);
});

test("a failed rollback on the first attempt still lets the retry run", async () => {
  reset();
  let calls = 0;
  rollbackFails = true;
  const result = await withTx(async () => {
    calls += 1;
    if (calls === 1) throw deadlock();
    return "ok";
  });
  assert.strictEqual(result, "ok");
  assert.ok(log.includes("release 1"), "the first connection is released");
});

test("a second deadlock propagates, after exactly two attempts", async () => {
  reset();
  let calls = 0;
  await assert.rejects(
    withTx(async () => {
      calls += 1;
      throw deadlock();
    }),
    (err) => err.errno === 1213
  );
  assert.strictEqual(calls, 2);
  assert.deepStrictEqual(log, ["get 1", "begin 1", "rollback 1", "release 1", "get 2", "begin 2", "rollback 2", "release 2"]);
});

test("any other error is not retried, and the connection is rolled back and released", async () => {
  for (const err of [
    Object.assign(new Error("lock wait timeout"), { code: "ER_LOCK_WAIT_TIMEOUT", errno: 1205 }),
    Object.assign(new Error("duplicate"), { code: "ER_DUP_ENTRY", errno: 1062 }),
    new Error("plain"),
  ]) {
    reset();
    let calls = 0;
    await assert.rejects(
      withTx(async () => {
        calls += 1;
        throw err;
      }),
      (e) => e === err
    );
    assert.strictEqual(calls, 1, `${err.message}: one attempt`);
    assert.deepStrictEqual(log, ["get 1", "begin 1", "rollback 1", "release 1"]);
  }
});

test("success commits once and releases, with no retry", async () => {
  reset();
  assert.strictEqual(await withTx(async () => 42), 42);
  assert.deepStrictEqual(log, ["get 1", "begin 1", "commit 1", "release 1"]);
});
