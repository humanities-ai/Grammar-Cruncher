"use strict";

// R22's mock half (plan.md A8; A7 owns the round trip): for any valid generated snapshot, the contract GETs after
// importing it into gc-api match the mock backend loaded with the same data. Needs a real MySQL: run through
// scripts/test-db.sh. Without its variables every test here FAILS. None skips.
//
// The snapshots come from test/support/snapshots.js (A7's generator, in canonical form: each section as its GET
// returns it). test/support/mock.js's toMockData() turns one into the mock's data.json format, and the mock is
// started on it per P3 (--data, no --reset). gc-api gets the same snapshot through `bin/import.js --replace`.
// The GET list is test/support/ops.js's, compared with assert.deepStrictEqual (R8's rule: array order counts, key
// order doesn't).

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const fc = require("fast-check");
const { API_ROOT, freshDatabase, requireDbEnv, startApi, waitForHealth } = require("../support/db");
const { MOCK_SERVER, httpCall, loadApi, startMock, toMockData } = require("../support/mock");
const { baseSnapshot, snapshotArb } = require("../support/snapshots");
const { sameContract } = require("../support/ops");

const SERVE_LIMIT_MS = 60000;
const RUN_BUDGET_MS = 50000;
const NUM_RUNS = 15;

function preflight() {
  requireDbEnv();
  for (const file of ["src/snapshot.js", "bin/import.js", MOCK_SERVER]) {
    const full = path.isAbsolute(file) ? file : path.join(API_ROOT, file);
    assert.ok(fs.existsSync(full), `${file} must exist`);
  }
}

test("toMockData: the base snapshot in the mock's format", () => {
  const data = toMockData(baseSnapshot());
  assert.deepStrictEqual(Object.keys(data).sort(), ["assignments", "counters", "courses", "modules", "sections", "vocab", "words"]);
  assert.deepStrictEqual(data.courses, [{ id: "1", name: "GER2340" }]);
  assert.deepStrictEqual(data.vocab[0].moduleids, ["m1"]);
  assert.strictEqual(data.assignments[0].moduleid, "m1");
  assert.strictEqual(data.assignments[0].sectionid, "1");
  assert.strictEqual(data.assignments[0].vocabid, "vl1");
  assert.ok(!("course" in data.assignments[0]) && !("module" in data.assignments[0]), "the mock derives these");
});

test("R22: a generated snapshot imported into gc-api reads the same as the mock loaded with it", async (t) => {
  preflight();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-differential-snapshot-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fresh = await freshDatabase();
  t.after(() => fresh.drop());
  const server = await startApi(t, { DATABASE_URL: fresh.url, AUTH_MODE: "none" });
  await waitForHealth(server, 200, SERVE_LIMIT_MS);
  const api = httpCall(server.port);

  let run = 0;
  await fc.assert(
    fc.asyncProperty(snapshotArb, async (snap) => {
      run += 1;
      const here = path.join(dir, `run-${run}`);
      await loadApi(fresh.url, snap, here);
      const mock = await startMock({ data: toMockData(snap), dir: here });
      try {
        await sameContract(mock.call, api, "after import: ");
      } finally {
        await mock.stop();
      }
    }),
    { numRuns: NUM_RUNS, examples: [[baseSnapshot()]], interruptAfterTimeLimit: RUN_BUDGET_MS, markInterruptAsFailure: true }
  );
  assert.ok(run >= NUM_RUNS, `only ${run} runs happened`);
});
