#!/usr/bin/env node
"use strict";

// Applies pending migrations with the same function and lock as the server's startup (P16, R27).
// Reads DATABASE_URL (and, in tests only, GC_MIGRATIONS_DIR) from the environment. No retry.
// Exit 0: applied, or nothing to do. Exit 1: a migration failed. Exit 2: the database couldn't be reached
// or the settings are wrong. It prints error codes only, never a URL or a password.

const db = require("../src/db");

async function main() {
  let migrations;
  try {
    migrations = db.readMigrations();
  } catch (err) {
    process.stderr.write(`migrate: cannot read migrations (${err.code || "unknown"})\n`);
    return 2;
  }

  let conn;
  try {
    conn = await db.openMigrateConnection();
  } catch (err) {
    const why = err && err.message && /^DATABASE_URL/.test(err.message) ? err.message : `database unreachable (${err.code || "unknown"})`;
    process.stderr.write(`migrate: ${why}\n`);
    return 2;
  }

  try {
    const out = await db.migrate(conn, { migrations });
    process.stderr.write(
      out.applied.length > 0 ? `migrate: applied ${out.applied.join(", ")}; schema is ${out.version}\n` : `migrate: nothing to do; schema is ${out.version}\n`
    );
    return 0;
  } catch (err) {
    if (err instanceof db.MigrationError) {
      process.stderr.write(`migrate: ${err.message} (${err.code})\n`);
      return 1;
    }
    process.stderr.write(`migrate: ${db.isTransient(err) ? "database trouble" : "failed"} (${err.code || "unknown"})\n`);
    return db.isTransient(err) ? 2 : 1;
  } finally {
    conn.destroy();
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`migrate: unexpected failure (${(err && err.code) || "unknown"})\n`);
    process.exit(1);
  }
);
