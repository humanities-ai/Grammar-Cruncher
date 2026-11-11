"use strict";

// Database state machine and migrator (docs/specs/gc-api design.md "State machine"; R10, R12, R24 to R27; P13, P16).
//
//   waiting ──connected──▶ checking ──floor > code──▶ refuse (one stderr line, exit 1)
//      ▲                      │ db < code      │ otherwise
//      │                      ▼                ▼
//      │                  migrating ──ok──▶ serving ──connection lost──▶ degraded ──reconnected──▶ serving
//      │                      │ error
//      └─ unreachable, backoff   exit 1 (a failed migration; never for an unreachable database)
//
// Reads DATABASE_URL from process.env when start() is called. Nothing here prints a password or a URL: errors
// are reported by err.code alone. Startup messages go to stderr; stdout belongs to server.js's JSON log lines.

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");

const SQL_MODE = "STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION";
const DEFAULT_MIGRATIONS_DIR = path.join(__dirname, "..", "migrations");
const LOCK_SECONDS = 60;
const BACKOFF_START_MS = 1000;
const BACKOFF_CEILING_MS = 30000;
const CONNECT_TIMEOUT_MS = 10000;
const PING_EVERY_MS = 2000;
const PING_LIMIT_MS = 4000;
const HEADER = /^--\s*min-code-schema:\s*(\d+)\s*$/m;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stderr = (line) => process.stderr.write(`${line}\n`);
const codeOf = (err) => (err && (err.code || (err.errno !== undefined ? `errno ${err.errno}` : null))) || "unknown";

// ---- configuration ------------------------------------------------------------------------------------------

function connectionOptions(env = process.env) {
  const raw = env.DATABASE_URL;
  if (typeof raw !== "string" || raw.trim() === "") throw new Error("DATABASE_URL is not set");
  let url;
  try {
    url = new URL(raw);
  } catch (e) {
    throw new Error("DATABASE_URL is not a valid URL"); // never echo the value: it holds the password
  }
  if (url.protocol !== "mysql:") throw new Error("DATABASE_URL must be a mysql:// URL");
  const options = {
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    charset: "utf8mb4",
    connectTimeout: CONNECT_TIMEOUT_MS,
  };
  const database = decodeURIComponent(url.pathname.slice(1));
  if (database) options.database = database;
  return options;
}

function migrationsDir() {
  return process.env.GC_MIGRATIONS_DIR || DEFAULT_MIGRATIONS_DIR;
}

// [{ version, file, sql, header }] in NNN order. header is the declared floor, or null.
function readMigrations(dir = migrationsDir()) {
  return fs
    .readdirSync(dir)
    .map((file) => ({ file, match: /^(\d+)_.*\.sql$/.exec(file) }))
    .filter((entry) => entry.match)
    .map(({ file, match }) => {
      const sql = fs.readFileSync(path.join(dir, file), "utf8");
      const header = HEADER.exec(sql);
      return { version: Number(match[1]), file, sql, header: header ? Number(header[1]) : null };
    })
    .sort((a, b) => a.version - b.version);
}

const codeVersion = (migrations) => migrations.reduce((high, m) => Math.max(high, m.version), 0);

// ---- connections --------------------------------------------------------------------------------------------

// The only connection with multipleStatements: a migration file runs as one query. Strict like the pool (P13).
async function openMigrateConnection(env = process.env) {
  const conn = await mysql.createConnection({ ...connectionOptions(env), multipleStatements: true });
  conn.on("error", () => {}); // a later drop is seen by the query that is running, not as an unhandled event
  try {
    await conn.query("SET SESSION sql_mode = ?", [SQL_MODE]);
  } catch (err) {
    conn.destroy();
    throw err;
  }
  return conn;
}

function createPool(env = process.env) {
  const pool = mysql.createPool({
    ...connectionOptions(env),
    connectionLimit: 5,
    waitForConnections: true,
    queueLimit: 0,
  });
  // The listener runs before the connection is handed out, and commands on a connection run in order, so
  // every connection is strict before its first query, whatever the server's global mode is.
  pool.pool.on("connection", (conn) => {
    conn.query("SET SESSION sql_mode = ?", [SQL_MODE], () => {});
  });
  return pool;
}

// ---- schema version and the migrator ------------------------------------------------------------------------

// { version, floor } from schema_migrations, or zeros while the table doesn't exist yet.
async function readVersions(conn) {
  try {
    const [[row]] = await conn.query("SELECT MAX(`version`) AS version, MAX(`min_code_schema`) AS floor FROM schema_migrations");
    return { version: Number(row.version || 0), floor: Number(row.floor || 0) };
  } catch (err) {
    if (err && err.code === "ER_NO_SUCH_TABLE") return { version: 0, floor: 0 };
    throw err;
  }
}

class MigrationError extends Error {
  constructor(file, cause) {
    super(`migration ${file} failed`);
    this.name = "MigrationError";
    this.file = file;
    this.code = codeOf(cause);
  }
}

// A lock that couldn't be had in time, or a connection that dropped: worth another try, unlike bad SQL.
function isTransient(err) {
  return Boolean(err) && (err.transient === true || err.fatal === true || !err.sqlState);
}

function lockName(database) {
  const name = `gc_migrate_${database}`;
  return name.length <= 64 ? name : `gc_migrate_${crypto.createHash("sha1").update(database).digest("hex")}`;
}

// Applies every pending migration on conn, holding GET_LOCK, and rechecks the version once it has the lock.
// A schema_migrations row is written only after the whole file has run. DDL commits by itself in MySQL, so a
// failed file is not undone; the row is simply not written. Resolves { version, floor, applied }.
async function migrate(conn, { migrations = readMigrations() } = {}) {
  const [[{ db }]] = await conn.query("SELECT DATABASE() AS db");
  if (!db) throw new Error("migrate needs a connection with a database selected");
  const name = lockName(db);
  const [[got]] = await conn.query("SELECT GET_LOCK(?, ?) AS got", [name, LOCK_SECONDS]);
  if (Number(got.got) !== 1) {
    const err = new Error("could not get the migration lock");
    err.code = "GC_LOCK_TIMEOUT";
    err.transient = true;
    throw err;
  }
  try {
    const state = await readVersions(conn); // after the lock: someone else may have just finished
    const applied = [];
    for (const m of migrations) {
      if (m.version <= state.version) continue;
      const floor = m.header === null ? state.floor : m.header;
      try {
        await conn.query(m.sql);
      } catch (err) {
        if (isTransient(err)) throw err;
        throw new MigrationError(m.file, err);
      }
      await conn.query("INSERT INTO schema_migrations (`version`, `min_code_schema`, `applied_at`) VALUES (?, ?, NOW())", [m.version, floor]);
      state.version = m.version;
      state.floor = Math.max(state.floor, floor);
      applied.push(m.version);
    }
    return { version: state.version, floor: state.floor, applied };
  } finally {
    try {
      await conn.query("SELECT RELEASE_LOCK(?)", [name]);
    } catch (e) {
      // the lock goes with the connection
    }
  }
}

// ---- the running state --------------------------------------------------------------------------------------

let current = "waiting"; // waiting | checking | migrating | serving | degraded
let started = false;
let thePool = null;
let schema = 0;
let onFatal = (message) => {
  stderr(message);
  process.exitCode = 1;
  setImmediate(() => process.exit(1));
};

const state = () => current;

function pool() {
  if (!thePool) thePool = createPool();
  return thePool;
}

// Healthy only while serving; the version is the database's, which can be ahead of the code's after a rollback.
function health() {
  return current === "serving" ? { ok: true, schema } : { ok: false };
}

// One attempt: a pooled connection, one transaction, rolled back on any failure and always released.
async function attemptTx(fn) {
  const conn = await pool().getConnection();
  try {
    await conn.beginTransaction();
    let result;
    try {
      result = await fn(conn);
    } catch (err) {
      try {
        await conn.rollback();
      } catch (e) {
        // the original error is the one to report
      }
      throw err;
    }
    await conn.commit();
    return result;
  } finally {
    conn.release();
  }
}

const isDeadlock = (err) => Boolean(err) && (err.errno === 1213 || err.code === "ER_LOCK_DEADLOCK");

// Runs fn in one transaction. InnoDB resolves a deadlock by rolling one transaction back with ER_LOCK_DEADLOCK
// (errno 1213), which is safe to replay, so that one error, and only that, is retried: once, in a new
// transaction on a connection that has been rolled back and released. A second deadlock propagates, as every
// other error does at once. Replay is safe because every callback in routes.js does only database work on
// `conn` (the repo functions read their arguments and write nothing outside it), so nothing runs twice but SQL
// that was rolled back.
async function withTx(fn) {
  try {
    return await attemptTx(fn);
  } catch (err) {
    if (!isDeadlock(err)) throw err;
    return attemptTx(fn);
  }
}

const withinLimit = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(Object.assign(new Error("ping timed out"), { code: "GC_PING_TIMEOUT" })), ms);
      timer.unref();
    }),
  ]);

async function ping() {
  await withinLimit(pool().query("SELECT 1"), PING_LIMIT_MS);
}

// One pass through waiting → checking → (migrating) → serving. Resolves when serving; throws when unreachable.
async function bringUp() {
  current = "checking";
  const migrations = readMigrations();
  const code = codeVersion(migrations);
  const conn = await openMigrateConnection();
  try {
    let found = await readVersions(conn);
    if (found.floor <= code && found.version < code) {
      current = "migrating";
      stderr(`gc-api: database at ${found.version}, code at ${code}; migrating`);
      await migrate(conn, { migrations });
      found = await readVersions(conn);
    }
    if (found.floor > code) {
      onFatal(`gc-api refuses to start: code=${code} database=${found.version} floor=${found.floor}`);
      return new Promise(() => {}); // the process is exiting; never serve
    }
    schema = found.version;
  } finally {
    conn.destroy();
  }
  await ping();
  current = "serving";
  stderr(`gc-api: database ready, schema ${schema}`);
}

async function run() {
  let wait = BACKOFF_START_MS;
  for (;;) {
    try {
      await bringUp();
      break;
    } catch (err) {
      if (err instanceof MigrationError) {
        return onFatal(`gc-api refuses to start: ${err.message} (${err.code})`);
      }
      current = "waiting";
      stderr(`gc-api: database not ready (${codeOf(err)}); retrying in ${Math.round(wait / 1000)}s`);
      await sleep(wait);
      wait = Math.min(wait * 2, BACKOFF_CEILING_MS);
    }
  }
  await watch();
}

// While serving, a ping every few seconds; a failed one (twice in a row) is degraded, and pings back off
// until one works. The pool opens fresh connections itself, so recovery needs no restart.
async function watch() {
  let wait = BACKOFF_START_MS;
  for (;;) {
    await sleep(current === "serving" ? PING_EVERY_MS : wait);
    try {
      try {
        await ping();
      } catch (first) {
        if (current !== "serving") throw first;
        await ping();
      }
      if (current !== "serving") {
        // R12 again: a database that comes back may be empty, behind, or from a newer release. None of
        // bringUp's states is serving, so it stays out of service until the checks pass.
        await bringUp();
        stderr("gc-api: database back");
      }
      wait = BACKOFF_START_MS;
    } catch (err) {
      if (err instanceof MigrationError) return onFatal(`gc-api refuses to continue: ${err.message} (${err.code})`);
      if (current === "serving") stderr(`gc-api: database lost (${codeOf(err)})`);
      current = "degraded";
      wait = Math.min(wait * 2, BACKOFF_CEILING_MS);
    }
  }
}

// Begins the loop and returns at once: nothing here needs an await. Pass { onFatal } to replace the default,
// which writes one line to stderr and exits 1.
function start(options = {}) {
  if (started) return;
  started = true;
  if (typeof options.onFatal === "function") onFatal = options.onFatal;
  try {
    connectionOptions(); // a missing or malformed DATABASE_URL is a setting to fix, not an outage
    if (codeVersion(readMigrations()) < 1) throw new Error("no migrations found");
  } catch (err) {
    onFatal(`gc-api refuses to start: ${err.message}`);
    return;
  }
  run().catch((err) => onFatal(`gc-api refuses to start: unexpected ${codeOf(err)}`));
}

module.exports = {
  start,
  state,
  pool,
  withTx,
  health,
  migrate,
  openMigrateConnection,
  readMigrations,
  readVersions,
  MigrationError,
  isTransient,
  SQL_MODE,
};
