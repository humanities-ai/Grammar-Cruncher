#!/usr/bin/env node
"use strict";

// Exports the database as a snapshot (design.md "Snapshot format"): `npm run export -w gc-api -- [file]`.
// Default file gc-snapshot-<UTC>.json; relative paths resolve against INIT_CWD, else the cwd (P14, P15).
// Prints the absolute path written, never overwrites, and refuses when the schema is absent without creating
// it (P16). Reads DATABASE_URL from the environment only. No retry. Exit 0 written, 1 refused, 2 unreachable.

const fs = require("node:fs");
const path = require("node:path");
const db = require("../src/db");
const snapshot = require("../src/snapshot");

const out = (line) => process.stdout.write(`${line}\n`);
const err = (line) => process.stderr.write(`${line}\n`);

// YYYYMMDDTHHMMSSZ
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

async function main(argv) {
  if (argv.length > 1 || (argv[0] || "").startsWith("--")) {
    err("usage: export [file]");
    return 1;
  }
  const base = process.env.INIT_CWD || process.cwd();
  const file = path.resolve(base, argv[0] || `gc-snapshot-${stamp()}.json`);
  if (fs.existsSync(file)) {
    err(`export: ${file} already exists; not overwriting`);
    return 1;
  }

  let conn;
  try {
    conn = await snapshot.connect("export");
  } catch (e) {
    err(e.report);
    return 2;
  }
  let data;
  try {
    if ((await db.readVersions(conn)).version < 1) {
      err("export: the database has no schema; run migrate or import first");
      return 1;
    }
    data = await snapshot.readSnapshot(conn);
  } catch (e) {
    err(`export: failed (${snapshot.codeOf(e)})`);
    return db.isTransient(e) ? 2 : 1;
  } finally {
    conn.destroy();
  }

  try {
    fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, { flag: "wx" });
  } catch (e) {
    err(`export: cannot write ${file} (${e.code || "unknown"})`);
    return 1;
  }
  out(`export: wrote ${file}`);
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e) => {
    err(`export: unexpected failure (${snapshot.codeOf(e)})`);
    process.exit(1);
  }
);
