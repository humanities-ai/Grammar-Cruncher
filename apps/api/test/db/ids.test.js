"use strict";

// Review finding 5: on an empty id_counters, two concurrent first-ever nextId() calls used to deadlock (both
// took the gap lock with SELECT ... FOR UPDATE, then both inserted into it). nextId is now one upsert, and
// withTx retries a deadlock once. Needs a real MySQL: run through scripts/test-db.sh. None skips.

const { test } = require("node:test");
const assert = require("node:assert");
const { freshDatabase, requireDbEnv, runMigrate } = require("../support/db");

// A migrated database (through bin/migrate.js), and a callback run in its own transaction on its own connection.
async function migrated(t) {
  requireDbEnv();
  const fresh = await freshDatabase();
  t.after(() => fresh.drop());
  const migrate = await runMigrate({ DATABASE_URL: fresh.url });
  assert.strictEqual(migrate.code, 0, `migrate failed\n${migrate.out}\n${migrate.err}`);
  return { fresh };
}

async function inOwnTx(fresh, fn) {
  const conn = await fresh.connect();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    await conn.end();
  }
}

test("concurrent first-ever nextId calls on an empty id_counters all succeed, with distinct sequential ids per name", async (t) => {
  const { fresh } = await migrated(t);
  const { nextId } = require("../../src/repo/ids.js");
  const admin = await fresh.admin();
  t.after(() => admin.end());
  const [[empty]] = await admin.query("SELECT COUNT(*) AS n FROM id_counters");
  assert.strictEqual(Number(empty.n), 0, "the counters start empty");

  const names = ["course", "word", "course", "word", "course", "module", "word", "course"];
  const results = await Promise.allSettled(names.map((name) => inOwnTx(fresh, (conn) => nextId(conn, name, name === "module" ? "m" : ""))));
  const failed = results.filter((r) => r.status === "rejected").map((r) => r.reason.code || r.reason.message);
  assert.deepStrictEqual(failed, [], `every call succeeds, got ${failed.join(", ")}`);

  const byName = {};
  results.forEach((r, i) => (byName[names[i]] = byName[names[i]] || []).push(r.value));
  assert.deepStrictEqual(byName.course.slice().sort(), ["1", "2", "3", "4"]);
  assert.deepStrictEqual(byName.word.slice().sort(), ["1", "2", "3"]);
  assert.deepStrictEqual(byName.module, ["m1"]);

  const [rows] = await admin.query("SELECT `name`, `next` FROM id_counters ORDER BY `name`");
  assert.deepStrictEqual(
    rows.map((r) => [r.name, String(r.next)]),
    [
      ["course", "5"],
      ["module", "2"],
      ["word", "4"],
    ]
  );
});

test("an existing counter continues from its next, one per call", async (t) => {
  const { fresh } = await migrated(t);
  const { nextId } = require("../../src/repo/ids.js");
  const admin = await fresh.admin();
  t.after(() => admin.end());
  await admin.query("INSERT INTO id_counters (`name`, `next`) VALUES ('course', 70)");
  assert.strictEqual(await inOwnTx(fresh, (conn) => nextId(conn, "course")), "70");
  assert.strictEqual(await inOwnTx(fresh, (conn) => nextId(conn, "course", "m")), "m71");
  const [rows] = await admin.query("SELECT `name`, `next` FROM id_counters");
  assert.deepStrictEqual(rows.map((r) => [r.name, String(r.next)]), [["course", "72"]]);
});

test("two concurrent first-ever creates through the real repo functions both succeed", async (t) => {
  const { fresh } = await migrated(t);
  const courses = require("../../src/repo/courses.js");
  const words = require("../../src/repo/words.js");
  const [a, b] = await Promise.allSettled([
    inOwnTx(fresh, (conn) => courses.createCourse(conn, { name: "First course" })),
    inOwnTx(fresh, (conn) => words.createWord(conn, "noun", { spelling: "Haus", pos: "noun", gender: "n" })),
  ]);
  assert.strictEqual(a.status, "fulfilled", a.reason && (a.reason.code || a.reason.message));
  assert.strictEqual(b.status, "fulfilled", b.reason && (b.reason.code || b.reason.message));
  const admin = await fresh.admin();
  t.after(() => admin.end());
  const [rows] = await admin.query("SELECT `name`, `next` FROM id_counters ORDER BY `name`");
  assert.deepStrictEqual(rows.map((r) => [r.name, String(r.next)]), [["course", "2"], ["word", "2"]]);
});
