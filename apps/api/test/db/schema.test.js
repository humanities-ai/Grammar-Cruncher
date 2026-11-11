"use strict";

// Schema v1, migrations and db.js (plan.md A3; R10, R12, R27, R28, R29's schema part, R30's collation part).
// Needs a real MySQL: run through scripts/test-db.sh. Without its variables every test here FAILS. None skips.
//
// CONTRACTS THE IMPLEMENTER MUST MEET (tests can't be edited once committed)
//
// apps/api/migrations/NNN_*.sql
//   001_init.sql's header says `-- min-code-schema: 0`. The code's version is the highest NNN.
//   The tables, columns, types, lengths, keys and delete rules are the TABLES, FOREIGN_KEYS and
//   UNIQUE_KEYS tables below (design.md's data model plus P12). `assignments` also has exactly five more
//   columns, for recycle, named as you like. Other columns are refused, so a new one means a new migration.
//   Every table and text column is utf8mb4_0900_bin, declared in the migration: the database here defaults
//   to utf8mb4_0900_ai_ci to catch inheritance. ENGINE=InnoDB. Works with gc_api's privileges only.
//
// GC_MIGRATIONS_DIR (test-only)
//   When set, both bin/migrate.js and src/server.js read migrations from that directory instead of
//   apps/api/migrations, and the highest NNN there is the code's version. Files apply in NNN order, one
//   schema_migrations row each, written only after the whole file has succeeded. A file with no
//   `-- min-code-schema: N` header records the current floor.
//
// schema_migrations
//   Columns `version`, `min_code_schema`, `applied_at`. This file inserts rows with
//   (version, min_code_schema, applied_at) VALUES (?, ?, NOW()). Database version = MAX(version), floor =
//   MAX(min_code_schema).
//
// bin/migrate.js (reads DATABASE_URL from the environment only)
//   Exit 0 when it applied migrations and when there was nothing to do. Exit 1 if a migration fails. Non-zero
//   with no retry if the database is unreachable (P16), inside 30 s. Holds GET_LOCK('gc_migrate_<db>', 60) and
//   rechecks the version once it has the lock. Never prints the password.
//
// src/server.js at startup (`node src/server.js`, R12)
//   Database behind code: migrates, then serves. Otherwise, with floor <= code, serves without migrating, and
//   /healthz says the database's version. Floor > code: exit 1, with one stderr line holding all three numbers,
//   matching each of /code\D*<n>\b/i, /database\D*<n>\b/i and /floor\D*<n>\b/i, for example
//   `gc-api refuses to start: code=1 database=50 floor=40`. A failed migration: exit 1. stdout carries only
//   A6's JSON lines, so startup messages go to stderr.
//
// src/db.js (reads DATABASE_URL from process.env when start() is called)
//   start(), which needs no await to make progress. state() returns one of the strings waiting, checking,
//   migrating, serving, degraded. pool() returns a mysql2/promise pool, with charset utf8mb4, and sql_mode
//   exactly STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION on every connection (P13) whatever the server's default,
//   and no multipleStatements. withTx(fn) calls fn(conn), and resolves to its result after COMMIT. If fn
//   throws, it rolls back and rejects with that error. migrate(conn) and health() are A3's own seam.
//
// Dump: a user with only SELECT, SHOW VIEW, TRIGGER runs vm-deploy's exact flags, through `docker exec` on
// TEST_DB_CONTAINER. Restore goes through the admin login (vm-deploy plan: the dump holds LOCK TABLES).
//
// Tables the tests INSERT into directly, so any further column must be nullable or have a default:
//   courses (id, name); words (id, pos, spelling, spelling_lc, data); assignments (id, name) and (id, name, grade,
//   directions, passage), so `published` and the recycle columns need defaults or NULL;
//   modules, sections (id, name, course_id); vocab_lists (id, name);
//   vocab_entries (vocab_id, basket, ord, word_id, pos); assignment_positions (assignment_id, ord, description, punctuation, mapping).

const { after, test, describe } = require("node:test");
const assert = require("node:assert");
const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  API_ROOT,
  GRANT_LIST,
  adminConnection,
  freshDatabase,
  requireDbEnv,
  runMigrate,
  sleep,
  startApi,
  waitForExit,
  waitForHealth,
} = require("../support/db");

const MIGRATIONS = path.join(API_ROOT, "migrations");
const INIT_SQL = path.join(MIGRATIONS, "001_init.sql");
const SERVE_LIMIT_MS = 30000;
const EXIT_LIMIT_MS = 30000;

const ID = { type: "varchar", length: 32 };
const SEQ = { type: "bigint", autoIncrement: true };
const NAME = { type: "varchar", length: 255, nullable: true };

// design.md's data model, with P12's lengths. Nullable is pinned only where design.md says so.
const TABLES = {
  schema_migrations: { version: {}, min_code_schema: {}, applied_at: {} },
  id_counters: { name: {}, next: {} },
  words: {
    id: ID,
    seq: SEQ,
    pos: { type: "varchar", length: 32 },
    spelling: { type: "varchar", length: 255, nullable: true },
    spelling_lc: { type: "varchar", length: 512 },
    data: { type: "json" },
  },
  courses: { id: ID, seq: SEQ, name: NAME },
  modules: { id: ID, seq: SEQ, name: NAME, course_id: ID },
  sections: { id: ID, seq: SEQ, name: NAME, course_id: ID },
  vocab_lists: { id: ID, seq: SEQ, name: NAME },
  vocab_list_modules: { vocab_id: ID, ord: {}, module_id: ID },
  vocab_entries: {
    vocab_id: ID,
    basket: { type: "enum", columnType: "enum('noun','verb','modifier')" },
    ord: {},
    word_id: ID,
    pos: { type: "varchar", length: 32 },
  },
  assignments: {
    id: ID,
    seq: SEQ,
    name: NAME,
    type: { type: "varchar", length: 64, nullable: true },
    grade: { type: "json", nullable: true },
    published: { type: "tinyint" },
    start: { type: "bigint", nullable: true },
    due: { type: "bigint", nullable: true },
    vocab_id: { ...ID, nullable: true },
    module_id: { ...ID, nullable: true },
    section_id: { ...ID, nullable: true },
    directions: { type: "json", nullable: true },
    passage: { type: "json", nullable: true },
  },
  assignment_positions: {
    assignment_id: ID,
    ord: {},
    description: { type: "text" },
    punctuation: { type: "varchar", length: 32 },
    mapping: { type: "varchar", length: 32 },
  },
};
const RECYCLE_COLUMN_COUNT = 5;

const PRIMARY_KEYS = {
  schema_migrations: ["version"],
  id_counters: ["name"],
  words: ["id"],
  courses: ["id"],
  modules: ["id"],
  sections: ["id"],
  vocab_lists: ["id"],
  vocab_list_modules: ["vocab_id", "ord"],
  vocab_entries: ["vocab_id", "basket", "ord"],
  assignments: ["id"],
  assignment_positions: ["assignment_id", "ord"],
};

// [table, column, referenced table, delete rule]
const FOREIGN_KEYS = [
  ["modules", "course_id", "courses", "CASCADE"],
  ["sections", "course_id", "courses", "CASCADE"],
  ["vocab_list_modules", "vocab_id", "vocab_lists", "CASCADE"],
  ["vocab_list_modules", "module_id", "modules", "CASCADE"],
  ["vocab_entries", "vocab_id", "vocab_lists", "CASCADE"],
  ["vocab_entries", "word_id", "words", "CASCADE"],
  ["assignments", "vocab_id", "vocab_lists", "SET NULL"],
  ["assignments", "module_id", "modules", "SET NULL"],
  ["assignments", "section_id", "sections", "SET NULL"],
  ["assignment_positions", "assignment_id", "assignments", "CASCADE"],
];

const UNIQUE_KEYS = [
  ["words", ["seq"]],
  ["courses", ["seq"]],
  ["modules", ["seq"]],
  ["sections", ["seq"]],
  ["vocab_lists", ["seq"]],
  ["assignments", ["seq"]],
  ["vocab_list_modules", ["vocab_id", "module_id"]],
];

const codeVersion = () =>
  Math.max(...fs.readdirSync(MIGRATIONS).map((f) => /^(\d+)_.*\.sql$/.exec(f)).filter(Boolean).map((m) => Number(m[1])));

// In this order, so a missing database is the failure a run without one reports, then missing code.
function preflight() {
  requireDbEnv();
  for (const file of [INIT_SQL, path.join(API_ROOT, "src", "db.js"), path.join(API_ROOT, "bin", "migrate.js")]) {
    assert.ok(fs.existsSync(file), `${path.relative(API_ROOT, file)} must exist (plan.md A3)`);
  }
}

async function newDatabase(t, options) {
  preflight();
  const db = await freshDatabase(options);
  t.after(() => db.drop());
  return db;
}

// A migrations directory holding 001_init.sql plus these extra files, for GC_MIGRATIONS_DIR.
function migrationsDir(t, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-migrations-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.copyFileSync(INIT_SQL, path.join(dir, "001_init.sql"));
  for (const [name, sql] of Object.entries(extra)) fs.writeFileSync(path.join(dir, name), sql);
  return dir;
}

// A database migrated to v1 alone, so these tests stay true when later migrations ship.
async function migratedDatabase(t, options) {
  const db = await newDatabase(t, options);
  const dir = migrationsDir(t);
  const out = await runMigrate({ DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir });
  assert.strictEqual(out.code, 0, out.err);
  return { db, dir };
}

// One migrated database for tests that don't disturb each other, called once in a describe. Each fresh one
// costs a second or more, and a scratch run saw --test-timeout cut a whole slow file (see the A3 hand-off).
function sharedDatabase(options) {
  const cleanups = [];
  const scope = { after: (fn) => cleanups.push(fn) };
  let shared;
  after(async () => {
    for (const fn of cleanups) await fn();
  });
  return () => (shared = shared || migratedDatabase(scope, options));
}

async function withConn(open, fn) {
  const conn = await open();
  try {
    return await fn(conn);
  } finally {
    await conn.end();
  }
}

// Plain copies, so deepStrictEqual compares values and not how the driver builds a row.
const rowsOf = async (open, sql, params) =>
  withConn(open, async (conn) => (await conn.query(sql, params))[0].map((row) => ({ ...row })));

const versions = (db) => rowsOf(db.admin, "SELECT version, min_code_schema FROM schema_migrations ORDER BY version");

// An INSERT answers with a ResultSetHeader, not rows, so this doesn't go through rowsOf.
const insertVersion = (db, version, floor) =>
  withConn(db.admin, (conn) =>
    conn.query("INSERT INTO schema_migrations (version, min_code_schema, applied_at) VALUES (?, ?, NOW())", [version, floor]),
  );

// Runs fn(db.js) in a child process with DATABASE_URL set. fn is source, so it uses only its argument.
function inDbModule(url, fn, { limitMs = 60000 } = {}) {
  const source = `
    const db = require("./src/db.js");
    db.start();
    (async () => {
      const deadline = Date.now() + ${SERVE_LIMIT_MS};
      while (db.state() !== "serving") {
        if (Date.now() > deadline) throw new Error("not serving; state is " + db.state());
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const result = await (${fn.toString()})(db);
      process.stdout.write("RESULT:" + JSON.stringify(result) + "\\n");
      process.exit(0);
    })().catch((err) => {
      process.stderr.write("FAILED: " + (err.code || "") + " " + err.message + "\\n");
      process.exit(9);
    });`;
  const out = spawnSync(process.execPath, ["-e", source], {
    cwd: API_ROOT,
    env: { DATABASE_URL: url, NODE_ENV: "test" },
    encoding: "utf8",
    timeout: limitMs,
    maxBuffer: 1 << 24,
  });
  assert.strictEqual(out.status, 0, `${out.stderr}\n${out.stdout}`);
  const line = out.stdout.split("\n").find((l) => l.startsWith("RESULT:"));
  assert.ok(line, out.stdout);
  return JSON.parse(line.slice("RESULT:".length));
}

describe("the migrator", () => {
  test("the variables are set: this file never skips", () => {
    requireDbEnv(["DATABASE_URL", "TEST_DB_ADMIN_URL", "TEST_DB_CONTAINER"]);
  });

  test("an empty database migrates to the code's version, starting with v1 at floor 0", async (t) => {
    const db = await newDatabase(t);
    const out = await runMigrate({ DATABASE_URL: db.url });
    assert.strictEqual(out.code, 0, out.err);
    const rows = await versions(db);
    assert.deepStrictEqual(rows[0], { version: 1, min_code_schema: 0 });
    assert.strictEqual(rows[rows.length - 1].version, codeVersion());
    const [stamp] = await rowsOf(db.admin, "SELECT applied_at FROM schema_migrations WHERE version = 1");
    assert.ok(stamp.applied_at !== null, "applied_at is recorded");
  });

  test("a second run does nothing and exits 0", async (t) => {
    const { db, dir } = await migratedDatabase(t);
    const before = await rowsOf(db.admin, "SELECT version, min_code_schema, applied_at FROM schema_migrations ORDER BY version");
    await sleep(1100); // applied_at has one-second resolution, so a re-apply would show.
    const out = await runMigrate({ DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir });
    assert.strictEqual(out.code, 0, out.err);
    assert.deepStrictEqual(await rowsOf(db.admin, "SELECT version, min_code_schema, applied_at FROM schema_migrations ORDER BY version"), before);
  });

  test("pending migrations apply in order; a missing header records the current floor, and a header its own", async (t) => {
    const { db } = await migratedDatabase(t);
    const dir = migrationsDir(t, {
      "002_probe.sql": "CREATE TABLE gc_probe (id INT PRIMARY KEY) ENGINE=InnoDB COLLATE utf8mb4_0900_bin;\n",
      "003_probe.sql": "-- min-code-schema: 2\nALTER TABLE gc_probe ADD COLUMN note VARCHAR(8) NULL;\n",
      "004_probe.sql": "ALTER TABLE gc_probe ADD COLUMN later VARCHAR(8) NULL;\n",
    });
    const out = await runMigrate({ DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir });
    assert.strictEqual(out.code, 0, out.err);
    assert.deepStrictEqual(await versions(db), [
      { version: 1, min_code_schema: 0 },
      { version: 2, min_code_schema: 0 },
      { version: 3, min_code_schema: 2 },
      { version: 4, min_code_schema: 2 },
    ]);
  });

  for (const [tool, launch] of [
    ["bin/migrate.js", (env) => runMigrate(env)],
    [
      "src/server.js",
      async (env, t) => {
        const api = await startApi(t, env);
        const result = await waitForExit(api, EXIT_LIMIT_MS);
        return result;
      },
    ],
  ]) {
    test(`a bad migration under ${tool}: exit 1, and it isn't recorded`, async (t) => {
      const { db } = await migratedDatabase(t);
      const dir = migrationsDir(t, { "002_bad.sql": "THIS IS NOT SQL;\n" });
      const out = await launch({ DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir }, t);
      assert.strictEqual(out.code, 1, out.err);
      assert.deepStrictEqual(await versions(db), [{ version: 1, min_code_schema: 0 }]);
      assert.ok(!(out.out + out.err).includes(new URL(db.url).password), "the password is never printed");
    });
  }

  test("a bad migration part way through a file isn't recorded either", async (t) => {
    const { db } = await migratedDatabase(t);
    const dir = migrationsDir(t, {
      "002_bad.sql": "CREATE TABLE gc_probe (id INT PRIMARY KEY) ENGINE=InnoDB COLLATE utf8mb4_0900_bin;\nTHIS IS NOT SQL;\n",
    });
    const out = await runMigrate({ DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir });
    assert.strictEqual(out.code, 1, out.err);
    assert.deepStrictEqual(await versions(db), [{ version: 1, min_code_schema: 0 }]);
  });

  test("bin/migrate.js with the database unreachable: non-zero, no retry, and no password (P16)", async () => {
    preflight();
    const url = `mysql://gc_api:${"CANARY" + "-not-a-real-password"}@127.0.0.1:1/gc_t_none`;
    const started = Date.now();
    const out = await runMigrate({ DATABASE_URL: url }, EXIT_LIMIT_MS);
    assert.strictEqual(out.signal, null, "it must exit by itself, not retry until killed");
    assert.notStrictEqual(out.code, 0);
    assert.ok(Date.now() - started < EXIT_LIMIT_MS);
    assert.ok(!(out.out + out.err).includes("CANARY"), "the password is never printed");
  });
});

describe("R12: the three numbers", () => {
  test("an empty database: server.js migrates, then serves", async (t) => {
    const db = await newDatabase(t);
    const api = await startApi(t, { DATABASE_URL: db.url });
    const res = await waitForHealth(api, 200, SERVE_LIMIT_MS);
    assert.deepStrictEqual(res.json, { ok: true, schema: codeVersion() });
  });

  test("database > code with floor <= code serves, without migrating: an image rollback", async (t) => {
    const { db, dir } = await migratedDatabase(t);
    await insertVersion(db, 50, 0);
    const before = await versions(db);
    const api = await startApi(t, { DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir });
    const res = await waitForHealth(api, 200, SERVE_LIMIT_MS);
    assert.deepStrictEqual(res.json, { ok: true, schema: 50 }, "the database's version, not the code's");
    assert.deepStrictEqual(await versions(db), before);
    assert.ok(api.alive());
  });

  test("floor > code exits 1 and logs all three numbers", async (t) => {
    const { db, dir } = await migratedDatabase(t);
    await insertVersion(db, 50, 40);
    const api = await startApi(t, { DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir });
    const out = await waitForExit(api, EXIT_LIMIT_MS);
    assert.strictEqual(out.code, 1, out.err);
    const line = out.err.split("\n").find((l) => /code\D*1\b/i.test(l) && /database\D*50\b/i.test(l) && /floor\D*40\b/i.test(l));
    assert.ok(line, `one stderr line must hold code 1, database 50 and floor 40:\n${out.err}`);
    assert.ok(!(out.out + out.err).includes(new URL(db.url).password), "the password is never printed");
  });

  test("floor equal to code serves: only above it refuses", async (t) => {
    const { db, dir } = await migratedDatabase(t);
    await insertVersion(db, 50, 1);
    const api = await startApi(t, { DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir });
    assert.deepStrictEqual((await waitForHealth(api, 200, SERVE_LIMIT_MS)).json, { ok: true, schema: 50 });
  });

  test("the floor is the highest of any applied migration, not the newest row's", async (t) => {
    const { db, dir } = await migratedDatabase(t);
    await insertVersion(db, 40, 30);
    await insertVersion(db, 50, 1);
    const api = await startApi(t, { DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir });
    const out = await waitForExit(api, EXIT_LIMIT_MS);
    assert.strictEqual(out.code, 1, out.err);
    assert.match(out.err, /floor\D*30\b/i);
  });
});

describe("R27: one migrator at a time", () => {
  // The sleep makes the two certainly overlap: without the lock, the second fails on a table that exists.
  const slow = {
    "002_slow.sql": "DO SLEEP(2);\nCREATE TABLE gc_probe (id INT PRIMARY KEY) ENGINE=InnoDB COLLATE utf8mb4_0900_bin;\n",
  };

  test("two bin/migrate.js at once apply each migration once, and both exit 0", async (t) => {
    const db = await newDatabase(t);
    const dir = migrationsDir(t, slow);
    const env = { DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir };
    const [a, b] = await Promise.all([runMigrate(env), runMigrate(env)]);
    assert.strictEqual(a.code, 0, a.err);
    assert.strictEqual(b.code, 0, b.err);
    assert.deepStrictEqual(await versions(db), [
      { version: 1, min_code_schema: 0 },
      { version: 2, min_code_schema: 0 },
    ]);
  });

  test("server.js and bin/migrate.js at once: same, and the server ends up serving", async (t) => {
    const db = await newDatabase(t);
    const dir = migrationsDir(t, slow);
    const env = { DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir };
    const [api, migrated] = await Promise.all([startApi(t, env), runMigrate(env)]);
    assert.strictEqual(migrated.code, 0, migrated.err);
    assert.deepStrictEqual((await waitForHealth(api, 200, SERVE_LIMIT_MS)).json, { ok: true, schema: 2 });
    assert.strictEqual((await versions(db)).length, 2);
  });

  test("it holds GET_LOCK('gc_migrate_<db>'): while someone else has it, nothing is applied", async (t) => {
    const db = await newDatabase(t);
    const dir = migrationsDir(t);
    const holder = await db.admin();
    t.after(() => holder.end());
    const [[got]] = await holder.query("SELECT GET_LOCK(?, 0) AS got", [`gc_migrate_${db.name}`]);
    assert.strictEqual(got.got, 1);
    const running = runMigrate({ DATABASE_URL: db.url, GC_MIGRATIONS_DIR: dir });
    await sleep(2500);
    const [tables] = await holder.query("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?", [db.name]);
    assert.strictEqual(Number(tables[0].n), 0, "the migrator must wait for the lock");
    await holder.query("SELECT RELEASE_LOCK(?)", [`gc_migrate_${db.name}`]);
    const out = await running;
    assert.strictEqual(out.code, 0, out.err);
    assert.deepStrictEqual(await versions(db), [{ version: 1, min_code_schema: 0 }]);
  });
});

describe("the v1 schema", () => {
  const v1 = sharedDatabase();

  async function columnsOf(db) {
    return rowsOf(
      db.admin,
      `SELECT TABLE_NAME AS tbl, COLUMN_NAME AS col, DATA_TYPE AS type, COLUMN_TYPE AS columnType,
              CHARACTER_MAXIMUM_LENGTH AS length, IS_NULLABLE AS nullable, EXTRA AS extra, COLLATION_NAME AS collation
         FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?`,
      [db.name]
    );
  }

  test("exactly design.md's tables, all InnoDB", async () => {
    const { db } = await v1();
    const rows = await rowsOf(db.admin, "SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?", [db.name]);
    assert.deepStrictEqual(rows.map((r) => r.name).sort(), Object.keys(TABLES).sort());
    for (const row of rows) assert.strictEqual(row.engine, "InnoDB", row.name);
  });

  test("each table's columns, types and P12's lengths", async () => {
    const { db } = await v1();
    const columns = await columnsOf(db);
    for (const [table, expected] of Object.entries(TABLES)) {
      const actual = columns.filter((c) => c.tbl === table);
      const names = actual.map((c) => c.col);
      for (const [col, want] of Object.entries(expected)) {
        const found = actual.find((c) => c.col === col);
        assert.ok(found, `${table}.${col} is missing; has ${names}`);
        const label = `${table}.${col}`;
        if (want.type) assert.strictEqual(found.type, want.type, label);
        if (want.length) assert.strictEqual(Number(found.length), want.length, label);
        if (want.columnType) assert.strictEqual(found.columnType, want.columnType, label);
        if (want.nullable) assert.strictEqual(found.nullable, "YES", `${label} must be nullable`);
        if (want.autoIncrement) assert.match(found.extra, /auto_increment/, label);
      }
      const extra = names.filter((n) => !(n in expected));
      assert.strictEqual(extra.length, table === "assignments" ? RECYCLE_COLUMN_COUNT : 0, `${table} has unexpected columns: ${extra}`);
    }
  });

  test("primary keys, and the unique keys that hold seq and a repeated module", async () => {
    const { db } = await v1();
    const rows = await rowsOf(
      db.admin,
      `SELECT TABLE_NAME AS tbl, INDEX_NAME AS idx, NON_UNIQUE AS nonUnique, COLUMN_NAME AS col, SEQ_IN_INDEX AS position
         FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? ORDER BY tbl, idx, position`,
      [db.name]
    );
    const indexes = {};
    for (const row of rows) {
      const key = `${row.tbl}/${row.idx}`;
      indexes[key] = indexes[key] || { tbl: row.tbl, idx: row.idx, unique: Number(row.nonUnique) === 0, cols: [] };
      indexes[key].cols.push(row.col);
    }
    const all = Object.values(indexes);
    for (const [table, cols] of Object.entries(PRIMARY_KEYS)) {
      const primary = all.find((i) => i.tbl === table && i.idx === "PRIMARY");
      assert.ok(primary, `${table} has no primary key`);
      assert.deepStrictEqual(primary.cols, cols, table);
    }
    for (const [table, cols] of UNIQUE_KEYS) {
      assert.ok(
        all.some((i) => i.tbl === table && i.unique && JSON.stringify(i.cols) === JSON.stringify(cols)),
        `${table} needs a unique key on (${cols})`
      );
    }
    assert.ok(all.some((i) => i.tbl === "words" && i.cols[0] === "spelling_lc"), "words.spelling_lc is indexed");
  });

  test("every foreign key design.md lists, with its delete rule", async () => {
    const { db } = await v1();
    const rows = await rowsOf(
      db.admin,
      `SELECT k.TABLE_NAME AS tbl, k.COLUMN_NAME AS col, k.REFERENCED_TABLE_NAME AS ref, r.DELETE_RULE AS rule
         FROM information_schema.KEY_COLUMN_USAGE k
         JOIN information_schema.REFERENTIAL_CONSTRAINTS r
           ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
        WHERE k.TABLE_SCHEMA = ? AND k.REFERENCED_TABLE_NAME IS NOT NULL`,
      [db.name]
    );
    const actual = rows.map((r) => [r.tbl, r.col, r.ref, r.rule].join(" ")).sort();
    assert.deepStrictEqual(actual, FOREIGN_KEYS.map((k) => k.join(" ")).sort());
  });

  test("R28: no triggers, routines, events or views", async (t) => {
    const db = await newDatabase(t);
    const out = await runMigrate({ DATABASE_URL: db.url }); // Every shipped migration, not just v1.
    assert.strictEqual(out.code, 0, out.err);
    for (const [what, sql] of [
      ["triggers", "SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ?"],
      ["routines", "SELECT ROUTINE_NAME FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ?"],
      ["events", "SELECT EVENT_NAME FROM information_schema.EVENTS WHERE EVENT_SCHEMA = ?"],
      ["views", "SELECT TABLE_NAME FROM information_schema.VIEWS WHERE TABLE_SCHEMA = ?"],
    ]) {
      assert.deepStrictEqual(await rowsOf(db.admin, sql, [db.name]), [], what);
    }
  });

  test("gc_api migrated it with design.md's exact privileges, and no others on this database", async () => {
    const { db } = await v1();
    const rows = await rowsOf(db.admin, "SHOW GRANTS FOR 'gc_api'@'%'");
    const lines = rows.map((row) => Object.values(row)[0]);
    const line = lines.find((l) => l.includes(`\`${db.name}\`.*`));
    assert.ok(line, lines.join("\n"));
    const privileges = /^GRANT (.+) ON /.exec(line)[1].split(", ");
    assert.deepStrictEqual([...privileges].sort(), [...GRANT_LIST].sort());
    const global = lines.find((l) => l.includes(" ON *.* "));
    assert.match(global, /^GRANT USAGE ON \*\.\* /, "no global rights");
  });
});

describe("R30: exact comparison, whatever the database's default", () => {
  // The database defaults to a _ci collation here, so a table that inherits instead of declaring is caught.
  const ciDefault = { collation: "utf8mb4_0900_ai_ci" };

  test("every table and text column is utf8mb4_0900_bin, declared in the migration", async (t) => {
    const { db } = await migratedDatabase(t, ciDefault);
    const tables = await rowsOf(db.admin, "SELECT TABLE_NAME AS name, TABLE_COLLATION AS collation FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?", [db.name]);
    assert.ok(tables.length >= Object.keys(TABLES).length);
    for (const row of tables) assert.strictEqual(row.collation, "utf8mb4_0900_bin", row.name);
    const columns = await rowsOf(
      db.admin,
      "SELECT TABLE_NAME AS tbl, COLUMN_NAME AS col, COLLATION_NAME AS collation FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND COLLATION_NAME IS NOT NULL",
      [db.name]
    );
    assert.ok(columns.length > 0);
    for (const row of columns) assert.strictEqual(row.collation, "utf8mb4_0900_bin", `${row.tbl}.${row.col}`);
  });

  test("M1 isn't m1, 'Kind ' isn't Kind, schon isn't schön, Straße isn't Strasse: as ids and as spellings", async (t) => {
    const { db } = await migratedDatabase(t, ciDefault);
    const pairs = [
      ["M1", "m1"],
      ["Kind ", "Kind"],
      ["schon", "schön"],
      ["Straße", "Strasse"],
    ];
    await withConn(db.connect, async (conn) => {
      for (const [index, [a, b]] of pairs.entries()) {
        const label = JSON.stringify([a, b]);
        // Both fit, because the primary key sees two different ids.
        await conn.query("INSERT INTO courses (id, name) VALUES (?, 'a'), (?, 'b')", [a, b]);
        const [courses] = await conn.query("SELECT id FROM courses WHERE id = ?", [b]);
        assert.deepStrictEqual(courses.map((row) => row.id), [b], label);
        await conn.query("INSERT INTO words (id, pos, spelling, spelling_lc, data) VALUES (?, 'noun', ?, ?, '{}'), (?, 'noun', ?, ?, '{}')", [
          `w${index}a`,
          a,
          a.toLowerCase(),
          `w${index}b`,
          b,
          b.toLowerCase(),
        ]);
        const [words] = await conn.query("SELECT id FROM words WHERE spelling = ?", [a]);
        assert.deepStrictEqual(words.map((row) => row.id), [`w${index}a`], label);
      }
    });
  });
});

describe("src/db.js", () => {
  const v1 = sharedDatabase();

  test("state() reaches serving, and withTx commits and returns fn's result", async () => {
    const { db } = await v1();
    const out = inDbModule(db.url, async (mod) => {
      const value = await mod.withTx(async (conn) => {
        await conn.query("INSERT INTO courses (id, name) VALUES ('c1', 'one')");
        return "returned";
      });
      const [rows] = await mod.pool().query("SELECT id FROM courses WHERE id = 'c1'");
      return { value, ids: rows.map((row) => row.id), state: mod.state() };
    });
    assert.deepStrictEqual(out, { value: "returned", ids: ["c1"], state: "serving" });
  });

  test("withTx rolls back when fn throws, and rejects with that error", async () => {
    const { db } = await v1();
    const out = inDbModule(db.url, async (mod) => {
      let message = null;
      try {
        await mod.withTx(async (conn) => {
          await conn.query("INSERT INTO courses (id, name) VALUES ('c2', 'one')");
          throw new Error("stop here");
        });
      } catch (err) {
        message = err.message;
      }
      const [rows] = await mod.pool().query("SELECT id FROM courses WHERE id = 'c2'");
      return { message, ids: rows.map((row) => row.id) };
    });
    assert.deepStrictEqual(out, { message: "stop here", ids: [] });
  });

  test("P13: every pool connection is strict, even on a server that isn't, so R7's 400 gets an error", async (t) => {
    const { db } = await v1();
    const root = await db.admin();
    const [[{ mode }]] = await root.query("SELECT @@GLOBAL.sql_mode AS mode");
    await root.query("SET GLOBAL sql_mode = ''");
    t.after(async () => {
      await root.query("SET GLOBAL sql_mode = ?", [mode]);
      await root.end();
    });
    const out = inDbModule(db.url, async (mod) => {
      const [[row]] = await mod.pool().query("SELECT @@SESSION.sql_mode AS mode");
      let code = null;
      try {
        await mod.pool().query("INSERT INTO courses (id, name) VALUES ('c3', ?)", ["x".repeat(256)]);
      } catch (err) {
        code = err.code;
      }
      const [rows] = await mod.pool().query("SELECT id FROM courses WHERE id = 'c3'");
      return { mode: row.mode, code, count: rows.length };
    });
    assert.deepStrictEqual(out, { mode: "STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION", code: "ER_DATA_TOO_LONG", count: 0 });
  });

  test("the pool speaks utf8mb4 and refuses multiple statements", async () => {
    const { db } = await v1();
    const out = inDbModule(db.url, async (mod) => {
      const [[row]] = await mod.pool().query("SELECT @@SESSION.character_set_client AS client, @@SESSION.character_set_results AS results");
      let refused = false;
      try {
        await mod.pool().query("SELECT 1; SELECT 2");
      } catch (err) {
        refused = true;
      }
      return { client: row.client, results: row.results, refused };
    });
    assert.deepStrictEqual(out, { client: "utf8mb4", results: "utf8mb4", refused: true });
  });

  test('"", null, a string and an object round-trip through every JSON column', async () => {
    const { db } = await v1();
    const out = inDbModule(db.url, async (mod) => {
      const values = ["", null, "Beschreibe dein Haus", { blocks: [{ text: "Größe 😀" }], n: 1 }, 0, false, []];
      const back = [];
      for (const [index, value] of values.entries()) {
        const text = JSON.stringify(value);
        await mod.withTx((conn) =>
          conn.query("INSERT INTO assignments (id, name, grade, directions, passage) VALUES (?, 'a', ?, ?, ?)", [`a${index}`, text, text, text])
        );
        const [[row]] = await mod.pool().query("SELECT grade, directions, passage FROM assignments WHERE id = ?", [`a${index}`]);
        back.push([row.grade, row.directions, row.passage]);
      }
      await mod.withTx((conn) => conn.query("INSERT INTO assignments (id, name) VALUES ('sqlnull', 'a')"));
      const [[row]] = await mod.pool().query("SELECT directions, passage FROM assignments WHERE id = 'sqlnull'");
      return { values, back, sqlNull: [row.directions, row.passage] };
    });
    assert.ok(out.values.length > 3);
    assert.deepStrictEqual(out.back, out.values.map((value) => [value, value, value]));
    assert.deepStrictEqual(out.sqlNull, [null, null], "SQL NULL and JSON null read alike");
  });

  test("an umlaut and an emoji round-trip through every text column", async () => {
    const { db } = await v1();
    const out = inDbModule(db.url, async (mod) => {
      const text = "Größe 😀";
      await mod.withTx(async (conn) => {
        await conn.query("INSERT INTO courses (id, name) VALUES (?, ?)", [text, text]);
        await conn.query("INSERT INTO modules (id, name, course_id) VALUES (?, ?, ?)", [text, text, text]);
        await conn.query("INSERT INTO sections (id, name, course_id) VALUES (?, ?, ?)", [text, text, text]);
        await conn.query("INSERT INTO vocab_lists (id, name) VALUES (?, ?)", [text, text]);
        await conn.query("INSERT INTO words (id, pos, spelling, spelling_lc, data) VALUES (?, ?, ?, ?, ?)", [text, text, text, text, JSON.stringify({ gender: text })]);
        await conn.query("INSERT INTO vocab_entries (vocab_id, basket, ord, word_id, pos) VALUES (?, 'noun', 0, ?, ?)", [text, text, text]);
        await conn.query("INSERT INTO assignments (id, name, type) VALUES (?, ?, ?)", [text, text, text]);
        await conn.query(
          "INSERT INTO assignment_positions (assignment_id, ord, description, punctuation, mapping) VALUES (?, 0, ?, ?, ?)",
          [text, text, text, text]
        );
      });
      const read = async (sql) => (await mod.pool().query(sql, [text]))[0][0];
      return {
        text,
        rows: [
          await read("SELECT id, name FROM courses WHERE id = ?"),
          await read("SELECT id, name, course_id FROM modules WHERE id = ?"),
          await read("SELECT id, name, course_id FROM sections WHERE id = ?"),
          await read("SELECT id, name FROM vocab_lists WHERE id = ?"),
          await read("SELECT id, pos, spelling, spelling_lc FROM words WHERE id = ?"),
          await read("SELECT vocab_id, word_id, pos FROM vocab_entries WHERE vocab_id = ?"),
          await read("SELECT id, name, type FROM assignments WHERE id = ?"),
          await read("SELECT assignment_id, description, punctuation, mapping FROM assignment_positions WHERE assignment_id = ?"),
        ],
        data: (await read("SELECT data FROM words WHERE id = ?")).data,
      };
    });
    for (const row of out.rows) for (const [col, value] of Object.entries(row)) assert.strictEqual(value, out.text, col);
    assert.deepStrictEqual(out.data, { gender: out.text });
  });
});

describe("R29's schema part: a dump with vm-deploy's exact flags", () => {
  const DUMP_FLAGS = ["--single-transaction", "--quick", "--no-tablespaces", "--set-gtid-purged=OFF", "--default-character-set=utf8mb4"];

  // The passwords reach docker through its environment and -e NAME, so they are on no command line.
  function inContainer(args, password, input) {
    return new Promise((resolve, reject) => {
      const child = spawn("docker", ["exec", ...(input === undefined ? [] : ["-i"]), "-e", "MYSQL_PWD", process.env.TEST_DB_CONTAINER, ...args], {
        env: { ...process.env, MYSQL_PWD: password },
        stdio: ["pipe", "pipe", "pipe"],
      });
      child.stdin.on("error", () => {}); // Without -i, docker may not read it.
      const out = [];
      let err = "";
      child.stdout.on("data", (part) => out.push(part));
      child.stderr.on("data", (part) => (err += part));
      child.once("error", reject);
      const timer = setTimeout(() => child.kill("SIGKILL"), 60000);
      child.once("close", (code) => {
        clearTimeout(timer);
        resolve({ code, out: Buffer.concat(out), err });
      });
      child.stdin.end(input);
    });
  }

  test("as a SELECT, SHOW VIEW, TRIGGER user, it restores to the same version, rows and collation", async (t) => {
    requireDbEnv(["DATABASE_URL", "TEST_DB_ADMIN_URL", "TEST_DB_CONTAINER"]);
    const { db } = await migratedDatabase(t);
    const backupUser = `gc_t_b_${crypto.randomBytes(4).toString("hex")}`;
    const backupPassword = crypto.randomBytes(16).toString("hex");
    await withConn(db.admin, async (conn) => {
      await conn.query("CREATE USER ?@'%' IDENTIFIED BY ?", [backupUser, backupPassword]);
      await conn.query(`GRANT SELECT, SHOW VIEW, TRIGGER ON \`${db.name}\`.* TO ?@'%'`, [backupUser]);
      await conn.query("INSERT INTO courses (id, name) VALUES ('M1', 'Größe 😀'), ('m1', 'lower')");
      await conn.query("INSERT INTO assignments (id, name, directions, passage) VALUES ('201', 'a', ?, ?)", [JSON.stringify(""), JSON.stringify({ a: "😀" })]);
    });
    t.after(() => withConn(adminConnection, (conn) => conn.query("DROP USER ?@'%'", [backupUser])));

    const dump = await inContainer(
      ["mysqldump", "--protocol=tcp", "-h127.0.0.1", `-u${backupUser}`, ...DUMP_FLAGS, db.name],
      backupPassword
    );
    assert.strictEqual(dump.code, 0, dump.err);
    assert.match(dump.out.toString("utf8"), /-- Dump completed/);
    assert.ok(!dump.err.includes(backupPassword));

    const restored = await freshDatabase();
    t.after(() => restored.drop());
    const rootPassword = decodeURIComponent(new URL(process.env.TEST_DB_ADMIN_URL).password);
    const loaded = await inContainer(["mysql", "--protocol=tcp", "-h127.0.0.1", "-uroot", "--default-character-set=utf8mb4", restored.name], rootPassword, dump.out);
    assert.strictEqual(loaded.code, 0, loaded.err);

    assert.deepStrictEqual(await versions(restored), await versions(db));
    const read = "SELECT id, name FROM courses ORDER BY seq";
    assert.deepStrictEqual(await rowsOf(restored.admin, read), await rowsOf(db.admin, read));
    const json = "SELECT directions, passage FROM assignments";
    assert.deepStrictEqual(await rowsOf(restored.admin, json), [{ directions: "", passage: { a: "😀" } }]);
    const tables = await rowsOf(restored.admin, "SELECT TABLE_NAME AS name, TABLE_COLLATION AS collation FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?", [restored.name]);
    assert.strictEqual(tables.length, Object.keys(TABLES).length);
    for (const row of tables) assert.strictEqual(row.collation, "utf8mb4_0900_bin", row.name);

    // gc_api can open what was restored, on the same version, with nothing to migrate.
    const api = await startApi(t, { DATABASE_URL: restored.url, GC_MIGRATIONS_DIR: migrationsDir(t) });
    assert.deepStrictEqual((await waitForHealth(api, 200, SERVE_LIMIT_MS)).json, { ok: true, schema: 1 });
  });
});
