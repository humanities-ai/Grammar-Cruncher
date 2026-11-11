"use strict";

// Repro (claude + codex): apps/api/src/db.js:300-302. After an outage, watch() goes back to `serving` without
// R12's checks. If the database that comes back has no schema (a recreated MySQL volume, or a restore that has
// not finished), readVersions() returns 0, `|| schema` keeps the old version, and /healthz answers
// 200 {ok:true, schema:1} while every content route fails on missing tables. R24 says 200 only "when the
// database answers and migrations are done"; R26 says recover "then proceed as R12 says".
//
//   node --test apps/api/test/unit/gc-api-recover-empty-db.test.js      (no MySQL needed; ~10 s)

const test = require("node:test");
const assert = require("node:assert");
const { install, until } = require("./gc-api-fake-mysql.js");

test("a database that comes back without a schema is not reported healthy", async () => {
  const world = { up: true, schemaPresent: true, version: 1, floor: 0, other: [] };
  const db = install(world);
  const fatal = [];
  db.start({ onFatal: (m) => fatal.push(m) });

  assert.ok(await until(() => db.state() === "serving", 5000), "serves at first");
  assert.deepStrictEqual(db.health(), { ok: true, schema: 1 });

  world.up = false; // MySQL goes away
  assert.ok(await until(() => db.state() === "degraded", 10000), "notices the outage");

  world.version = 0;
  world.created = 0;
  world.schemaPresent = false; // ...and comes back as an empty database
  world.up = true;
  await until(() => db.state() === "serving", 10000);

  // R24/R26: it migrates the empty database before serving, and then reports the migrated schema. The fake
  // records INSERT INTO schema_migrations, so a recovery that skips migrating ends {ok:true, schema:0}.
  assert.ok(world.created > 0, `no migration ran on recovery; state=${db.state()} health=${JSON.stringify(db.health())}`);
  assert.deepStrictEqual(db.health(), { ok: true, schema: 1 });
  assert.deepStrictEqual(fatal, []);
  // db.js has no stop(); its watch loop would keep the process alive after a failure.
});

test.after(() => setTimeout(() => process.exit(), 1000));
