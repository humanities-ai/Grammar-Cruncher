"use strict";

// Repro (codex, confirmed by claude): apps/api/src/db.js:300-302. After an outage, a database whose floor is
// above the code's version (restored from a newer release's dump) is served without the refusal R12 requires
// ("IF floor > code THEN it SHALL refuse to start and log all three numbers"). At startup the same database
// is refused (bringUp); on recovery it is not.
//
//   node --test apps/api/test/unit/gc-api-recover-floor.test.js      (no MySQL needed; ~10 s)

const test = require("node:test");
const assert = require("node:assert");
const { install, until } = require("./gc-api-fake-mysql.js");

test("a database with floor > code that comes back after an outage is refused, as at startup", async () => {
  const world = { up: true, schemaPresent: true, version: 1, floor: 0, other: [] };
  const db = install(world);
  const fatal = [];
  db.start({ onFatal: (m) => fatal.push(m) });

  assert.ok(await until(() => db.state() === "serving", 5000), "serves at first");

  world.up = false;
  assert.ok(await until(() => db.state() === "degraded", 10000), "notices the outage");

  world.version = 3; // restored from a release whose contract migration raised the floor
  world.floor = 2; // above this code's version, 1
  world.up = true;
  await until(() => db.state() !== "degraded" || fatal.length > 0, 10000);

  // Expected: a refusal naming code=1 database=3 floor=2, and never serving. Actual: serving, no refusal.
  assert.ok(fatal.length > 0, `no refusal; state=${db.state()} health=${JSON.stringify(db.health())}`);
  // db.js has no stop(); its watch loop would keep the process alive after a failure.
});

test.after(() => setTimeout(() => process.exit(), 1000));
