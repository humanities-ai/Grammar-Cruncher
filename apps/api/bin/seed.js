#!/usr/bin/env node
"use strict";

// Loads the mock backend's seed (apps/admin/mock-backend/seed.js) into an empty database: converted by
// snapshot.fromMockSeed, then imported as `import` does (migrations first, refuses a database with content).
// It runs under NODE_ENV=production too (P17). Reads DATABASE_URL from the environment only. No retry.

const snapshot = require("../src/snapshot");

const out = (line) => process.stdout.write(`${line}\n`);
const err = (line) => process.stderr.write(`${line}\n`);

async function main() {
  const makeSeed = require("../../admin/mock-backend/seed");
  return snapshot.importSnapshot(snapshot.fromMockSeed(makeSeed()), { replace: false, tool: "seed", out, err });
}

main().then(
  (code) => process.exit(code),
  (e) => {
    err(`seed: unexpected failure (${snapshot.codeOf(e)})`);
    process.exit(1);
  }
);
