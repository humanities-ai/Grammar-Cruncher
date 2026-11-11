"use strict";

// Shared by the gc-api-recover-*.test.js repros. Installs a fake `mysql2/promise` in require.cache, as
// apps/api/src/db.js resolves it, so db.js's real state machine runs with no MySQL. `world` controls what
// the "server" does: up/down, whether schema_migrations exists, and the versions it holds.

const path = require("node:path");
const { EventEmitter } = require("node:events");

const API = path.resolve(__dirname, "../..");

function install(world) {
  const down = () => Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED", fatal: true });
  const versions = () => {
    if (!world.schemaPresent) {
      throw Object.assign(new Error("Table 'gc.schema_migrations' doesn't exist"), { code: "ER_NO_SUCH_TABLE", sqlState: "42S02" });
    }
    return [[{ version: world.version, floor: world.floor }]];
  };
  const answer = async (sql, params) => {
    if (!world.up) throw down();
    if (/schema_migrations/.test(sql) && /^SELECT/.test(sql)) return versions();
    if (/DATABASE\(\)/.test(sql)) return [[{ db: "gc" }]];
    if (/GET_LOCK/.test(sql)) return [[{ got: 1 }]];
    if (world.failOn && world.failOn.test(sql)) throw Object.assign(new Error("You have an error in your SQL syntax"), { code: "ER_PARSE_ERROR", sqlState: "42000" });
    if (/CREATE TABLE/.test(sql)) world.created = (world.created || 0) + 1;
    if (/^INSERT INTO schema_migrations/.test(sql)) {
      // As the real table would: it now exists, and holds this version and floor.
      world.schemaPresent = true;
      world.version = Number(params[0]);
      world.floor = Math.max(world.floor, Number(params[1]));
    }
    world.other.push(sql);
    return [[{ 1: 1 }]];
  };
  const fake = {
    createConnection: async () => {
      if (!world.up) throw down();
      return { on() {}, destroy() {}, query: answer };
    },
    createPool: () => ({ pool: new EventEmitter(), query: answer }),
  };
  const resolved = require.resolve("mysql2/promise", { paths: [API] });
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: fake };
  process.env.DATABASE_URL = "mysql://fake:fake@127.0.0.1:1/gc";
  delete process.env.GC_MIGRATIONS_DIR; // the real migrations: code version 1
  return require(path.join(API, "src/db.js"));
}

async function until(predicate, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return predicate();
}

module.exports = { install, until };
