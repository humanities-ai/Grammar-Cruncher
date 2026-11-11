"use strict";

// Repro (claude): apps/api/src/errors.js:16-24. R7: "503 while the database can't be reached". In vm-deploy the
// host is the Docker DNS name `mysql` (deploy/vm/test/gc-update.test.js:366, vm-deploy plan "api.env.example"),
// so a stopped MySQL container fails a request with ENOTFOUND / EAI_AGAIN, and a dead pooled connection with
// PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR. Requests in flight before watch() flips to `degraded` (up to ~4 s)
// get 500 "Something went wrong." instead of 503. Deadlocks (ER_LOCK_DEADLOCK) are also 500.
//
//   node --test apps/api/test/unit/gc-api-unreachable-codes.test.js

const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { toResponse } = require(path.resolve(__dirname, "../../src/errors.js"));

for (const code of ["ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR"]) {
  test(`${code} (database unreachable) answers 503`, () => {
    assert.strictEqual(toResponse(Object.assign(new Error("x"), { code, fatal: true })).status, 503);
  });
}
