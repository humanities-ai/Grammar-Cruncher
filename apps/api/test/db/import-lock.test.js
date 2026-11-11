"use strict";

// Review finding 6: nothing serialized two imports, so two different snapshots imported at once could both
// commit (R19 forbids that). importSnapshot (src/snapshot.js, used by bin/import.js and bin/seed.js) now holds
// GET_LOCK('gc_import_<database>', 0) on its connection for the whole import and refuses when another holds it.
// Needs a real MySQL: run through scripts/test-db.sh. None skips.

const { test } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { API_ROOT, apiEnv, freshDatabase, requireDbEnv } = require("../support/db");
const { baseSnapshot } = require("../support/snapshots");

const TABLES = ["words", "courses", "modules", "sections", "vocab_lists", "assignments", "id_counters"];

function run(tool, args, url) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [`bin/${tool}.js`, ...args], {
      cwd: API_ROOT,
      env: apiEnv({ DATABASE_URL: url }),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let all = "";
    child.stdout.on("data", (d) => (all += d));
    child.stderr.on("data", (d) => (all += d));
    const timer = setTimeout(() => child.kill("SIGKILL"), 60000);
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, all });
    });
  });
}

async function rowCounts(conn) {
  const out = {};
  for (const table of TABLES) {
    const [[row]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
    out[table] = Number(row.n);
  }
  return out;
}

test("import and seed refuse while another connection holds the import lock, writing nothing; once it is released, import succeeds", async (t) => {
  requireDbEnv();
  const fresh = await freshDatabase();
  t.after(() => fresh.drop());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-import-lock-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "snapshot.json");
  fs.writeFileSync(file, JSON.stringify(baseSnapshot()));

  const holder = await fresh.connect();
  t.after(() => holder.end().catch(() => {}));
  const name = `gc_import_${fresh.name}`;
  const [[taken]] = await holder.query("SELECT GET_LOCK(?, 0) AS got", [name]);
  assert.strictEqual(Number(taken.got), 1, "the test takes the lock first");

  // The first refused run applies migrations (before the lock), so the tables exist for the counts afterwards.
  const admin = await fresh.admin();
  t.after(() => admin.end());
  for (const [tool, args] of [["import", [file]], ["import", ["--replace", file]], ["seed", []]]) {
    const res = await run(tool, args, fresh.url);
    assert.strictEqual(res.signal, null, `${tool} hung\n${res.all}`);
    assert.strictEqual(res.code, 1, `${tool} ${args.join(" ")}: exit code\n${res.all}`);
    assert.match(res.all, /another import is running/, `${tool}: the refusal says why\n${res.all}`);
    assert.match(res.all, /nothing written/, `${tool}: the refusal says nothing was written\n${res.all}`);
    assert.deepStrictEqual(
      await rowCounts(admin),
      Object.fromEntries(TABLES.map((n) => [n, 0])),
      `${tool}: the database holds no content and no counters`
    );
  }

  const [[freed]] = await holder.query("SELECT RELEASE_LOCK(?) AS released", [name]);
  assert.strictEqual(Number(freed.released), 1);

  const res = await run("import", [file], fresh.url);
  assert.strictEqual(res.code, 0, `import after the lock is released\n${res.all}`);
  assert.match(res.all, /imported/);
  const counts = await rowCounts(admin);
  assert.ok(counts.words > 0 && counts.courses > 0, `the import wrote content: ${JSON.stringify(counts)}`);

  // and the import released its own lock: the same connection can take it now
  const [[again]] = await holder.query("SELECT GET_LOCK(?, 0) AS got", [name]);
  assert.strictEqual(Number(again.got), 1, "a finished import leaves the lock free");
});
