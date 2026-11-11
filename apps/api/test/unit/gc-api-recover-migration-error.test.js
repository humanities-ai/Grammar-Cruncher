"use strict";

// watch()'s MigrationError branch (src/db.js): a migration that fails while recovering is fatal, not an
// outage to wait out (R12 on recovery, R26). (A floor above the code is refused inside bringUp; see
// gc-api-recover-floor.test.js.)

const test = require("node:test");
const assert = require("node:assert");
const { install, until } = require("./gc-api-fake-mysql.js");

test("a migration that fails on a database that comes back empty calls onFatal and does not serve", async () => {
  const world = { up: true, schemaPresent: true, version: 1, floor: 0, other: [] };
  const db = install(world);
  const fatal = [];
  db.start({ onFatal: (m) => fatal.push(m) });
  assert.ok(await until(() => db.state() === "serving", 5000), "serves at first");

  world.up = false;
  assert.ok(await until(() => db.state() === "degraded", 10000), "notices the outage");

  world.schemaPresent = false; // comes back empty, so R12 migrates, and the migration SQL is rejected
  world.version = 0;
  world.failOn = /CREATE TABLE/;
  world.up = true;
  assert.ok(await until(() => fatal.length > 0, 15000), "onFatal is called");
  assert.match(fatal[0], /refuses to continue/);
  assert.notStrictEqual(db.state(), "serving");
});

test.after(() => setTimeout(() => process.exit(), 500));
