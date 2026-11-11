#!/usr/bin/env node
"use strict";

// Imports a snapshot (design.md "Snapshot format"): `npm run import -w gc-api -- [--replace] <file>`.
// Reads DATABASE_URL from the environment only. Applies migrations first (P16). Refuses a database that holds
// content unless --replace, which prints a count per type and then replaces everything in one transaction.
// A relative path resolves against INIT_CWD (set by npm), else the cwd (P15). No retry. Exit 0 written,
// 1 refused or invalid, 2 the database could not be reached.

const fs = require("node:fs");
const path = require("node:path");
const snapshot = require("../src/snapshot");

const out = (line) => process.stdout.write(`${line}\n`);
const err = (line) => process.stderr.write(`${line}\n`);

async function main(argv) {
  const replace = argv.includes("--replace");
  const rest = argv.filter((a) => a !== "--replace");
  if (rest.length !== 1 || rest[0].startsWith("--")) {
    err("usage: import [--replace] <file>");
    return 1;
  }
  const file = path.resolve(process.env.INIT_CWD || process.cwd(), rest[0]);
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    err(`import: cannot read ${file} as JSON (${e instanceof SyntaxError ? "not valid JSON" : e.code || "unknown"})`);
    return 1;
  }
  return snapshot.importSnapshot(parsed, { replace, tool: "import", out, err });
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e) => {
    err(`import: unexpected failure (${snapshot.codeOf(e)})`);
    process.exit(1);
  }
);
