"use strict";

// Import, export and seed (plan.md A7; R19 to R21, R22's round trip, R23; P14 to P17; design.md "Snapshot
// format"). R22's "matches the mock" half is A8's. Needs a real MySQL: run through scripts/test-db.sh. Without its
// variables every test here FAILS. None skips.
//
// The tools are driven as a person would: `node bin/<tool>.js …` as a child process (and once each through
// `npm run <tool> -w gc-api -- …`), against a gc_t_<random> database from freshDatabase(). This whole file must
// finish inside test:db's --test-timeout (120 s), which node applies to the file, so keep it lean.
//
// CONTRACTS THE IMPLEMENTER MUST MEET (tests can't be edited once committed)
//
// All three tools read DATABASE_URL from the environment only. Exit 0 on success, non-zero on every failure,
// and always exit by themselves: no hang, and no retry when the database can't be reached (P16) — exactly one
// connection attempt, then non-zero. Nothing they print contains DATABASE_URL's password. The checks below read
// stdout and stderr together. A relative path resolves against INIT_CWD when it is set, else the cwd (P15).
//
// The snapshot (design.md): { format: "gc-snapshot/1", word: { words }, course, module, section, vocab,
// assignments, counters }, each section in the shape of its GET (test/support/snapshots.js spells it out):
//   - word.words[] is GET word's entry; module[]/section[] are { id, name, courseid }.
//   - course[] carries embedded module/section lists, which import IGNORES: the top-level lists rule.
//   - vocab[] names its modules as module[].id, and entries as { posid, spelling, pos }. An entry's spelling is
//     IGNORED (the dictionary's is read back) and each one that differs is counted.
//   - assignments[] is GET assignment-admin/{id}: the module and section are module.id and section.id (null for
//     none), the vocab list is vocabid, and course is derived, so ignored.
//   - counters is { name: next }, numbers. Every name is kept, including ones no type uses (the seed's posid).
//     The value stored is max(given, highest numeric id suffix of that type + 1), a missing one counting as 0.
//     Types: word "<n>", course "<n>", module "m<n>", section "<n>", vocab "vl<n>", assignment "<n>".
//   - Ids, courseids, posids and vocabids may be numbers in the file; they are stored and exported as strings.
//   - Rows are inserted in file order, so every list reads back in file order (R31).
//
// bin/import.js [--replace] <file>
//   Applies pending migrations first, with bin/migrate.js's function and lock (P16), so an empty database works.
//   Content means any row in words, courses, modules, sections, vocab_lists or assignments; id_counters rows
//   alone are not content. On content without --replace: non-zero, output mentions --replace, nothing changes.
//   With --replace: prints one count per content type, the number next to the type's name ("6 words" or
//   "words: 6"; names word(s), course(s), module(s), section(s), vocab or vocab list(s), assignment(s)), before
//   deleting; then deletes and imports in one transaction. Afterwards export gives exactly the new snapshot.
//   Success prints a line containing "spelling" and the count of entries whose spelling differed.
//   Invalid (plan A7: wrong format; word.words not an array; a missing or duplicate id within a type; an id over
//   32 characters; a module or section with a missing or unknown courseid; an assignment with a non-null unknown
//   module, section or vocab list; a vocab list with an unknown module; an entry whose posid isn't a word id; a
//   value past P12's limit; P11's types): non-zero, nothing written (id_counters included), and EVERY bad record
//   reported on a line holding its type (word, course, module, section, vocab, assignment) and its full id. A
//   record with no id: a line with its type and the word "id". A wrong format: a line saying "format". A bad
//   position or entry is reported under its assignment or vocab list. With --replace, a rejected import deletes
//   nothing.
// bin/export.js [file]
//   Writes the snapshot, exactly the eight keys above, to `file`, or by default to gc-snapshot-<UTC>.json (UTC as
//   YYYYMMDDTHHMMSSZ or with - and : separators, optional milliseconds) in INIT_CWD, else the cwd (P14). Prints
//   the written file's absolute path. Refuses (non-zero) to overwrite an existing file. Refuses (non-zero) when
//   the schema is absent, and doesn't create it (P16). Export, import into another database, export: the same.
// bin/seed.js
//   require("../../admin/mock-backend/seed")(), converted by src/snapshot.js's fromMockSeed(seed), then imported
//   as import does (migrations applied first). Refuses (non-zero) a database with content. Runs under
//   NODE_ENV=production too (P17). The seeded counters are the seed's, so new ids line up with the mock's (R23).
// src/snapshot.js exports fromMockSeed(seed): a snapshot ({ format: "gc-snapshot/1", …, counters: the seed's }).

const { after, test } = require("node:test");
const assert = require("node:assert");
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const fc = require("fast-check");
const { API_ROOT, apiEnv, freshDatabase, request, requireDbEnv, runMigrate, startApi, waitForHealth } = require("../support/db");
const { FORMAT, baseSnapshot, clone, snapshotArb } = require("../support/snapshots");

const REPO_ROOT = path.join(API_ROOT, "..", "..");
const A7_FILES = ["src/snapshot.js", "bin/import.js", "bin/export.js", "bin/seed.js"];
const NPM = process.env.npm_execpath;
const SERVE_LIMIT_MS = 60000;
const CONTENT = ["words", "courses", "modules", "sections", "vocab_lists", "assignments"];
const ALL_TABLES = [
  "assignment_positions",
  "vocab_entries",
  "vocab_list_modules",
  "assignments",
  "vocab_lists",
  "sections",
  "modules",
  "courses",
  "words",
  "id_counters",
];

// In this order, so a missing database is the failure a run without one reports, then missing A7 code.
function preflight() {
  requireDbEnv();
  for (const rel of A7_FILES) {
    assert.ok(fs.existsSync(path.join(API_ROOT, rel)), `${rel} must exist (plan.md A7)`);
  }
}

const codeVersion = () =>
  Math.max(
    ...fs
      .readdirSync(path.join(API_ROOT, "migrations"))
      .map((f) => /^(\d+)_.*\.sql$/.exec(f))
      .filter(Boolean)
      .map((m) => Number(m[1]))
  );

const password = () => decodeURIComponent(new URL(process.env.DATABASE_URL).password);

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-snapshot-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeJson(dir, name, value) {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value, null, 2));
  return file;
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

// Collects a child's output, kills it after limitMs, and checks it neither hung nor printed the password.
async function finish(label, child, limitMs) {
  const res = await new Promise((resolve) => {
    let out = "";
    let err = "";
    child.stdout.on("data", (part) => (out += part));
    child.stderr.on("data", (part) => (err += part));
    const timer = setTimeout(() => child.kill("SIGKILL"), limitMs);
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, out, err, all: `${out}\n${err}` });
    });
  });
  assert.strictEqual(res.signal, null, `${label} was still running after ${limitMs} ms and was killed\n${res.all}`);
  const secret = password();
  if (secret.length >= 6) assert.ok(!res.all.includes(secret), `${label} printed DATABASE_URL's password`);
  return res;
}

// `node bin/<tool>.js ...args`, with an explicit environment: nothing inherited, so no INIT_CWD unless given.
function runTool(tool, args, { url, env = {}, cwd = API_ROOT, limitMs = 60000 } = {}) {
  const script = path.join(API_ROOT, "bin", `${tool}.js`);
  assert.ok(fs.existsSync(script), `bin/${tool}.js must exist (plan.md A7)`);
  const child = spawn(process.execPath, [script, ...args], {
    cwd,
    env: apiEnv({ DATABASE_URL: url, ...env }),
    stdio: ["ignore", "pipe", "pipe"],
  });
  return finish(`${tool} ${args.join(" ")}`.trim(), child, limitMs);
}

// `npm run <script> -w gc-api -- ...args` from the repo root, as the README will say. npm sets INIT_CWD itself.
function runNpm(script, args, { url, limitMs = 90000 }) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^npm_/i.test(key) || key === "INIT_CWD" || key === "DATABASE_URL" || /^TEST_DB_/.test(key)) continue;
    env[key] = value;
  }
  Object.assign(env, { DATABASE_URL: url, NODE_ENV: "test" });
  const argv = ["run", script, "-w", "gc-api", "--", ...args];
  const child =
    NPM && /\.c?js$/.test(NPM)
      ? spawn(process.execPath, [NPM, ...argv], { cwd: REPO_ROOT, env, stdio: ["ignore", "pipe", "pipe"] })
      : spawn("npm", argv, { cwd: REPO_ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  return finish(`npm ${argv.join(" ")}`, child, limitMs);
}

function ok(res, what) {
  assert.strictEqual(res.code, 0, `${what} should succeed; exit ${res.code}\n${res.all}`);
  return res;
}

function refused(res, what) {
  assert.notStrictEqual(res.code, 0, `${what} should fail; it exited 0\n${res.all}`);
  return res;
}

// Imports a snapshot object through a temp file.
async function importSnapshot(t, url, snapshot, args = []) {
  const file = writeJson(tmpDir(t), "snapshot.json", snapshot);
  return runTool("import", [...args, file], { url });
}

// Exports to a temp file and returns the parsed snapshot.
async function exportSnapshot(t, url) {
  const file = path.join(tmpDir(t), "export.json");
  ok(await runTool("export", [file], { url }), "export");
  assert.ok(fs.existsSync(file), `export exited 0 but wrote no ${file}`);
  return readJson(file);
}

// ---- databases ----------------------------------------------------------------------------------------------

// Two migrated databases, reused across tests and emptied on every scratch() call: each fresh one costs a
// migration, and this file has a 120 s budget.
const scratches = [];
after(async () => {
  for (const pending of scratches) {
    try {
      const s = await pending;
      await s.admin.end();
      await s.fresh.drop();
    } catch (e) {
      // the next one is still dropped
    }
  }
});

async function empty(admin) {
  await admin.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const table of ALL_TABLES) await admin.query(`DELETE FROM \`${table}\``);
  await admin.query("SET FOREIGN_KEY_CHECKS = 1");
}

async function scratch(i) {
  if (!scratches[i]) {
    scratches[i] = (async () => {
      const fresh = await freshDatabase();
      const migrated = await runMigrate({ DATABASE_URL: fresh.url });
      assert.strictEqual(migrated.code, 0, `bin/migrate.js failed: ${migrated.err}`);
      const admin = await fresh.admin();
      return { fresh, admin, url: fresh.url };
    })();
  }
  const s = await scratches[i];
  await empty(s.admin);
  return s;
}

// A database with no tables at all.
async function unmigrated(t) {
  const fresh = await freshDatabase();
  t.after(() => fresh.drop());
  return fresh;
}

async function counts(admin) {
  const out = {};
  for (const table of ALL_TABLES) {
    const [[row]] = await admin.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
    out[table] = Number(row.n);
  }
  return out;
}

const NOTHING = Object.fromEntries(ALL_TABLES.map((table) => [table, 0]));

// ---- reports ------------------------------------------------------------------------------------------------

const TYPE_WORD = {
  word: "words?",
  course: "courses?",
  module: "modules?",
  section: "sections?",
  vocab: "vocab(?:[ _-]?lists?)?",
  assignment: "assignments?",
};
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const lines = (text) => text.split(/\r?\n/);

const tokenRe = (id) => new RegExp(`(^|[^A-Za-z0-9_-])${escape(id)}($|[^A-Za-z0-9_-])`);

// A line naming this type and this id (as a whole token). For id null: the type and the word "id", on a line
// that names none of `others` (so a line about another bad record doesn't count).
function assertNamed(report, type, id, what, others = []) {
  const typeRe = new RegExp(`\\b${TYPE_WORD[type]}\\b`, "i");
  const named = id === null
    ? (line) => /\bid\b/i.test(line) && !others.some((other) => tokenRe(other).test(line))
    : (line) => tokenRe(id).test(line);
  assert.ok(
    lines(report).some((line) => typeRe.test(line) && named(line)),
    `the report must name ${what} as ${type} ${id === null ? "(no id)" : id} on one line\n--- report ---\n${report}`
  );
}

// "6 words", "words: 6", "vocab lists = 4", on one line.
function assertCount(report, type, n) {
  const t = TYPE_WORD[type];
  const re = new RegExp(`(^|[^0-9])${n}[^\\w\\n]{0,3}${t}\\b|\\b${t}[^\\w\\n]{0,3}${n}($|[^0-9])`, "i");
  assert.ok(
    lines(report).some((line) => re.test(line)),
    `--replace must print ${n} next to "${type}" before deleting\n--- output ---\n${report}`
  );
}

// ---- the server's view --------------------------------------------------------------------------------------

async function get(port, target) {
  const res = await request(port, "GET", target);
  assert.strictEqual(res.status, 200, `GET ${target} answered ${res.status} ${res.text}`);
  return res.json;
}

// Every contract GET, keyed by path, for comparing two servers.
async function contractGets(port) {
  const paths = ["/stat", "/word", "/course", "/module", "/section", "/vocab", "/assignment-admin", "/assignment-student"];
  const words = (await get(port, "/word")).words;
  for (const w of words) if (typeof w.spelling === "string") paths.push(`/word/spelling?spelling=${encodeURIComponent(w.spelling.toLowerCase())}`);
  paths.push("/word/spelling?spelling=nichtda");
  for (const a of await get(port, "/assignment-admin")) paths.push(`/assignment-admin/${a.id}`, `/assignment-student/${a.id}`);
  paths.push("/assignment-student/99999");
  for (const s of await get(port, "/section")) paths.push(`/assignment-section/${s.id}`);
  const out = {};
  for (const p of paths) out[p] = await get(port, p);
  return out;
}

// The snapshot's sections against the GETs it says they are.
async function assertServes(port, snapshot) {
  assert.deepStrictEqual(await get(port, "/word"), snapshot.word, "GET word must be the snapshot's word");
  assert.deepStrictEqual(await get(port, "/course"), snapshot.course, "GET course must be the snapshot's course");
  assert.deepStrictEqual(await get(port, "/module"), snapshot.module, "GET module must be the snapshot's module");
  assert.deepStrictEqual(await get(port, "/section"), snapshot.section, "GET section must be the snapshot's section");
  assert.deepStrictEqual(await get(port, "/vocab"), snapshot.vocab, "GET vocab must be the snapshot's vocab");
  const listed = (await get(port, "/assignment-admin")).map((a) => a.id);
  assert.deepStrictEqual(listed, snapshot.assignments.map((a) => a.id), "GET assignment-admin must list the file's order");
  for (const a of snapshot.assignments) {
    assert.deepStrictEqual(await get(port, `/assignment-admin/${a.id}`), a, `GET assignment-admin/${a.id}`);
  }
}

async function serve(t, url) {
  const api = await startApi(t, { DATABASE_URL: url, AUTH_MODE: "none" });
  await waitForHealth(api, 200, SERVE_LIMIT_MS);
  return api;
}

// ---- the mock's seed, as the snapshot it must become --------------------------------------------------------

const makeSeed = require(path.join(REPO_ROOT, "apps", "admin", "mock-backend", "seed.js"));

function seedAsSnapshot(seed) {
  const find = (list, id) => list.find((x) => x.id === id) || null;
  const child = (m) => ({ id: m.id, name: m.name, courseid: m.courseid });
  return {
    format: FORMAT,
    word: { words: seed.words },
    course: seed.courses.map((c) => ({
      id: c.id,
      name: c.name,
      module: seed.modules.filter((m) => m.courseid === c.id).map(child),
      section: seed.sections.filter((s) => s.courseid === c.id).map(child),
    })),
    module: seed.modules.map(child),
    section: seed.sections.map(child),
    vocab: seed.vocab.map((v) => ({
      id: v.id,
      name: v.name,
      module: v.moduleids.map((id) => child(find(seed.modules, id))),
      nounlist: v.nounlist,
      verblist: v.verblist,
      modifierlist: v.modifierlist,
    })),
    assignments: seed.assignments.map((a) => {
      const mod = find(seed.modules, a.moduleid);
      const sec = find(seed.sections, a.sectionid);
      const course = find(seed.courses, (mod && mod.courseid) || (sec && sec.courseid));
      return {
        id: a.id,
        name: a.name,
        type: a.type,
        grade: a.grade,
        published: a.published,
        start: a.start,
        due: a.due,
        vocabid: a.vocabid,
        recycle: a.recycle,
        recycleorder: a.recycleorder,
        recyclenoun: a.recyclenoun,
        recycleverb: a.recycleverb,
        recyclemodifier: a.recyclemodifier,
        course: course ? { id: course.id, name: course.name } : null,
        module: mod ? { id: mod.id, name: mod.name } : null,
        section: sec ? { id: sec.id, name: sec.name } : null,
        directions: a.directions,
        passage: a.passage,
        position: a.position,
      };
    }),
    counters: seed.counters,
  };
}

// seed.js reads Date.now() when it loads, so start and due differ between processes (plan.md P3). Compared
// apart: null stays null, a number stays a number near the seed's.
function withoutTimes(snapshot) {
  const copy = clone(snapshot);
  for (const a of copy.assignments || []) {
    delete a.start;
    delete a.due;
  }
  return copy;
}

function assertTimesLike(actual, expected) {
  for (const [i, a] of expected.assignments.entries()) {
    for (const key of ["start", "due"]) {
      const got = actual.assignments[i][key];
      if (a[key] === null) assert.strictEqual(got, null, `assignment ${a.id} ${key} must stay null`);
      else assert.ok(Number.isSafeInteger(got) && Math.abs(got - a[key]) < 10 * 60 * 1000, `assignment ${a.id} ${key}: ${got}`);
    }
  }
}

// ---- seed (R23, P16, P17) -----------------------------------------------------------------------------------

test("seed loads the mock's seed into an empty database: migrations applied, every record in order, the seed's counters (R23, P16, P17)", async (t) => {
  preflight();
  const fresh = await unmigrated(t);
  const seeded = await runTool("seed", [], { url: fresh.url, env: { NODE_ENV: "production" } });
  ok(seeded, "seed under NODE_ENV=production (P17 says it doesn't refuse)");

  const admin = await fresh.admin();
  t.after(() => admin.end());
  const [[v]] = await admin.query("SELECT MAX(`version`) AS v FROM schema_migrations");
  assert.strictEqual(Number(v.v), codeVersion(), "seed must apply the migrations first (P16)");

  const expected = seedAsSnapshot(makeSeed());
  const exported = await exportSnapshot(t, fresh.url);
  assert.deepStrictEqual(withoutTimes(exported), withoutTimes(expected));
  assertTimesLike(exported, expected);
  assert.deepStrictEqual(exported.counters, makeSeed().counters, "the seed's counters, posid included, so new ids match the mock's");

  // fromMockSeed is the conversion seed uses (plan.md A7). Run in a child, so nothing it opens keeps this one alive.
  const conv = spawnSync(
    process.execPath,
    [
      "-e",
      'const { fromMockSeed } = require("./src/snapshot.js"); const s = fromMockSeed(require("../admin/mock-backend/seed.js")()); process.stdout.write(JSON.stringify(s)); process.exit(0);',
    ],
    { cwd: API_ROOT, env: { NODE_ENV: "test" }, encoding: "utf8", timeout: 30000 }
  );
  assert.strictEqual(conv.status, 0, `src/snapshot.js must export fromMockSeed(seed):\n${conv.stderr}`);
  const converted = JSON.parse(conv.stdout);
  assert.strictEqual(converted.format, FORMAT);
  assert.deepStrictEqual(converted.counters, makeSeed().counters);
  assert.deepStrictEqual(converted.assignments.map((a) => String(a.id)), ["104", "105", "201", "101", "102", "103"]);
});

test("seed refuses a database that holds content, and changes nothing (R23)", async (t) => {
  preflight();
  const s = await scratch(0);
  ok(await importSnapshot(t, s.url, baseSnapshot()), "import of the base snapshot");
  const before = await counts(s.admin);
  refused(await runTool("seed", [], { url: s.url }), "seed over content");
  assert.deepStrictEqual(await counts(s.admin), before, "a refused seed must write nothing");
  assert.deepStrictEqual(await exportSnapshot(t, s.url), baseSnapshot());
});

test("round trip: seed, export, import into an empty database, export again: the same file and the same GETs, and new ids continue from the seed's counters (R22, R23)", async (t) => {
  preflight();
  const a = await scratch(0);
  const b = await scratch(1);
  ok(await runTool("seed", [], { url: a.url }), "seed");
  const dir = tmpDir(t);
  const first = path.join(dir, "first.json");
  const second = path.join(dir, "second.json");
  ok(await runTool("export", [first], { url: a.url }), "export of the seeded database");
  ok(await runTool("import", [first], { url: b.url }), "import of that export");
  ok(await runTool("export", [second], { url: b.url }), "export of the imported database");
  assert.deepStrictEqual(readJson(second), readJson(first), "export -> import -> export must give the same snapshot");

  const apiA = await serve(t, a.url);
  const apiB = await serve(t, b.url);
  assert.deepStrictEqual(await contractGets(apiB.port), await contractGets(apiA.port), "every contract GET must match");

  // R23: new ids line up with the mock's, which hands out the seed's counters next.
  const post = async (target, body) => {
    const res = await request(apiB.port, "POST", target, { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
    assert.strictEqual(res.status, 200, `POST ${target}: ${res.status} ${res.text}`);
    return res.json.id;
  };
  assert.strictEqual(await post("/word/noun", { spelling: "Tasche" }), "70");
  assert.strictEqual(await post("/course", { name: "GER3000" }), "3");
  assert.strictEqual(await post("/module", { name: "Modul 5", courseid: "1" }), "m5");
  assert.strictEqual(await post("/section", { name: "T800", courseid: "1" }), "4");
  assert.strictEqual(await post("/vocab", { name: "Neu", module: [] }), "vl4");
  assert.strictEqual(await post("/assignment-admin", { name: "Neu", published: 0, position: [] }), "300");
});

// ---- the round-trip property (R22) --------------------------------------------------------------------------

test("[PROPERTY] any valid snapshot: import then export gives it back, counters included, and the GETs serve it (R22, R31)", async (t) => {
  preflight();
  const s = await scratch(0);
  const api = await serve(t, s.url);
  const dir = tmpDir(t);
  let run = 0;
  await fc.assert(
    fc.asyncProperty(snapshotArb, async (snapshot) => {
      run += 1;
      await empty(s.admin);
      const input = writeJson(dir, `in-${run}.json`, snapshot);
      const output = path.join(dir, `out-${run}.json`);
      ok(await runTool("import", [input], { url: s.url }), `import of generated snapshot ${run}`);
      ok(await runTool("export", [output], { url: s.url }), `export ${run}`);
      assert.deepStrictEqual(readJson(output), snapshot, "export must give back the imported snapshot");
      await assertServes(api.port, snapshot);
    }),
    // Each run spawns two processes; shrinking would blow this file's 120 s budget, so a failure ends the run and
    // fast-check prints the seed and the counterexample instead.
    { numRuns: 8, endOnFailure: true }
  );
});

// ---- import: the details of the format ----------------------------------------------------------------------

test("import applies migrations to an empty database, stores numeric ids as strings, keeps file order and P12's limits (R19, R31, P12, P16)", async (t) => {
  preflight();
  const fresh = await unmigrated(t);
  const longId = "x".repeat(32);
  const name255 = "N".repeat(255);
  const spelling255 = "ä".repeat(255);
  const file = {
    format: FORMAT,
    word: {
      words: [
        { id: 10, posid: 10, pos: "noun", spelling: "Haus", definition: "house", link: [] },
        { id: 2, posid: 2, pos: "verb", spelling: "sein", definition: "to be", link: [] },
        { id: longId, posid: longId, pos: "modifier", spelling: spelling255, link: [] },
      ],
    },
    course: [{ id: 3, name: name255, module: [], section: [] }],
    module: [{ id: "m1", name: "Modul 1", courseid: 3 }],
    section: [
      { id: 20, name: "T620", courseid: 3 },
      { id: 4, name: "T604", courseid: "3" },
    ],
    vocab: [
      {
        id: "vl1",
        name: "Übung 😀 ß",
        module: [{ id: "m1", name: "Modul 1", courseid: 3 }],
        nounlist: [{ posid: 10, spelling: "Haus", pos: "noun" }],
        verblist: [{ posid: 2, spelling: "sein", pos: "verb" }],
        modifierlist: [{ posid: longId, spelling: spelling255, pos: "Manner" }],
      },
    ],
    assignments: [
      {
        id: 11, name: "Elf", type: "t".repeat(64), grade: "assessment", published: 1, start: 1767225600000, due: 1767830400000,
        vocabid: "vl1", recycle: 1, recycleorder: "list", recyclenoun: 4, recycleverb: null, recyclemodifier: 6,
        course: { id: 3, name: name255 }, module: { id: "m1", name: "Modul 1" }, section: { id: 20, name: "T620" },
        directions: "", passage: { text: "Der Mann kauft einen Hund ." },
        position: [{ description: "Subjekt", punctuation: "p".repeat(32), mapping: "M".repeat(32) }],
      },
      {
        id: 9, name: null, type: null, grade: null, published: 0, start: null, due: null, vocabid: null,
        recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null,
        course: null, module: null, section: null, directions: null, passage: null, position: [],
      },
    ],
    counters: { word: 11, course: 4, module: 2, section: 21, vocab: 2, assignment: 12 },
  };
  ok(await importSnapshot(t, fresh.url, file), "import of a snapshot with numeric ids into an empty database");

  const admin = await fresh.admin();
  t.after(() => admin.end());
  const [[v]] = await admin.query("SELECT MAX(`version`) AS v FROM schema_migrations");
  assert.strictEqual(Number(v.v), codeVersion(), "import must apply the migrations first (P16)");

  const expected = clone(file);
  const s = (x) => String(x);
  for (const w of expected.word.words) w.id = w.posid = s(w.id);
  expected.course = [{ id: "3", name: name255, module: [{ id: "m1", name: "Modul 1", courseid: "3" }], section: [
    { id: "20", name: "T620", courseid: "3" },
    { id: "4", name: "T604", courseid: "3" },
  ] }];
  expected.module[0].courseid = "3";
  for (const x of expected.section) Object.assign(x, { id: s(x.id), courseid: "3" });
  expected.vocab[0].module[0].courseid = "3";
  for (const key of ["nounlist", "verblist", "modifierlist"]) for (const e of expected.vocab[0][key]) e.posid = s(e.posid);
  for (const a of expected.assignments) {
    a.id = s(a.id);
    if (a.course) a.course.id = s(a.course.id);
    if (a.section) a.section.id = s(a.section.id);
  }
  assert.deepStrictEqual(await exportSnapshot(t, fresh.url), expected, "ids as strings, file order, values at P12's limits kept");
});

test("counters: every name is kept, and each is max(given, highest numeric id suffix + 1), also when absent (design.md, Counters)", async (t) => {
  preflight();
  const s = await scratch(0);
  const snap = baseSnapshot();
  snap.word.words[0].id = snap.word.words[0].posid = "12";
  snap.vocab[0].nounlist[0].posid = "12";
  snap.course[0].id = "7";
  snap.course[0].module[0].courseid = "7";
  snap.course[0].section[0].courseid = "7";
  snap.module[0] = { id: "m9", name: "Modul 9", courseid: "7" };
  snap.course[0].module[0] = { ...snap.module[0] };
  snap.vocab[0].module[0] = { ...snap.module[0] };
  snap.section[0] = { id: "4", name: "T604", courseid: "7" };
  snap.course[0].section[0] = { ...snap.section[0] };
  snap.vocab[0].id = "vl6";
  Object.assign(snap.assignments[0], {
    id: "40",
    vocabid: "vl6",
    course: { id: "7", name: "GER2340" },
    module: { id: "m9", name: "Modul 9" },
    section: { id: "4", name: "T604" },
  });
  // word lower than its ids, course higher, module lower, section lower, vocab equal, assignment absent; two
  // names no type uses.
  snap.counters = { word: 2, course: 50, module: 1, section: 4, vocab: 7, posid: 100, legacy: 3 };
  ok(await importSnapshot(t, s.url, snap), "import with uneven counters");
  const exported = await exportSnapshot(t, s.url);
  assert.deepStrictEqual(exported.counters, { word: 13, course: 50, module: 10, section: 5, vocab: 7, assignment: 41, posid: 100, legacy: 3 });

  // An old-system snapshot has no counters at all.
  await empty(s.admin);
  const old = clone(snap);
  delete old.counters;
  ok(await importSnapshot(t, s.url, old), "import with no counters");
  assert.deepStrictEqual((await exportSnapshot(t, s.url)).counters, { word: 13, course: 8, module: 10, section: 5, vocab: 7, assignment: 41 });
});

test("an entry's spelling is ignored and each stale one counted; embedded course[].module and .section are ignored, the top-level lists rule", async (t) => {
  preflight();
  const s = await scratch(0);
  const snap = baseSnapshot();
  // Five stale of six entries: 5 is no id, and no other count in this snapshot.
  snap.vocab[0].nounlist = [
    { posid: "1", spelling: "Kinder", pos: "noun" },
    { posid: "1", spelling: "Kind", pos: "noun" },
    { posid: "1", spelling: "Kinde", pos: "noun" },
  ];
  snap.vocab[0].verblist = [
    { posid: "2", spelling: "ging", pos: "verb" },
    { posid: "2", spelling: "gegangen", pos: "verb" },
  ];
  snap.vocab[0].modifierlist = [{ posid: "goodword", spelling: "gestern", pos: "Time" }];
  snap.course[0].module = [{ id: "m-ghost", name: "Geistermodul", courseid: "1" }];
  snap.course[0].section = [];
  const res = ok(await importSnapshot(t, s.url, snap), "import with five stale spellings and a wrong embedded tree");
  assert.ok(
    lines(res.all).some((line) => /spelling/i.test(line) && /(^|[^0-9])5($|[^0-9])/.test(line)),
    `the import must report 5 entries whose spelling differed, on a line saying "spelling"\n${res.all}`
  );

  const expected = baseSnapshot();
  expected.vocab[0].nounlist = [1, 2, 3].map(() => ({ posid: "1", spelling: "Kind", pos: "noun" }));
  expected.vocab[0].verblist = [1, 2].map(() => ({ posid: "2", spelling: "gehen", pos: "verb" }));
  assert.deepStrictEqual(await exportSnapshot(t, s.url), expected, "the dictionary's spelling, and the course tree from module and section");
});

// ---- refusals and --replace (R19, R20) ----------------------------------------------------------------------

test("import refuses a row in any one content table without --replace, and changes nothing; id_counters alone aren't content (R19)", async (t) => {
  preflight();
  const s = await scratch(0);
  const rows = {
    words: "INSERT INTO words (`id`, `pos`, `spelling`, `spelling_lc`, `data`) VALUES ('alt1', 'noun', 'Alt', 'alt', '{}')",
    courses: "INSERT INTO courses (`id`, `name`) VALUES ('alt1', 'Alt')",
    modules: "INSERT INTO modules (`id`, `name`, `course_id`) VALUES ('alt1', 'Alt', 'nowhere')",
    sections: "INSERT INTO sections (`id`, `name`, `course_id`) VALUES ('alt1', 'Alt', 'nowhere')",
    vocab_lists: "INSERT INTO vocab_lists (`id`, `name`) VALUES ('alt1', 'Alt')",
    assignments: "INSERT INTO assignments (`id`, `name`) VALUES ('alt1', 'Alt')",
  };
  assert.deepStrictEqual(Object.keys(rows), CONTENT);
  const file = writeJson(tmpDir(t), "base.json", baseSnapshot());
  for (const table of CONTENT) {
    await empty(s.admin);
    await s.admin.query("SET FOREIGN_KEY_CHECKS = 0"); // a module or section with no course is still content
    await s.admin.query(rows[table]);
    await s.admin.query("SET FOREIGN_KEY_CHECKS = 1");
    const before = await counts(s.admin);
    const res = refused(await runTool("import", [file], { url: s.url }), `import over one row in ${table}`);
    assert.match(res.all, /--replace/, `the refusal must say --replace is how to proceed\n${res.all}`);
    assert.deepStrictEqual(await counts(s.admin), before, `a refused import over ${table} must change nothing`);
  }

  await empty(s.admin);
  await s.admin.query("INSERT INTO id_counters (`name`, `next`) VALUES ('word', 500), ('assignment', 900)");
  ok(await runTool("import", [file], { url: s.url }), "import over counters alone");
  const after = await counts(s.admin);
  assert.strictEqual(after.words, 3);
  assert.strictEqual(after.assignments, 1);
});

// Content with a different count for each type: words 6, courses 1, modules 2, sections 3, vocab lists 4,
// assignments 5. Ids have no numeric suffix and there are no counters, so nothing here outranks the snapshot
// that replaces it.
function oldContent() {
  const course = { id: "alt-c", name: "Alt" };
  const modules = ["alt-ma", "alt-mb"].map((id) => ({ id, name: id, courseid: course.id }));
  const sections = ["alt-sa", "alt-sb", "alt-sc"].map((id) => ({ id, name: id, courseid: course.id }));
  const words = ["a", "b", "c", "d", "e", "f"].map((x) => ({ id: `alt-w${x}`, posid: `alt-w${x}`, pos: "noun", spelling: `Alt${x}`, link: [] }));
  return {
    format: FORMAT,
    word: { words },
    course: [{ ...course, module: modules, section: sections }],
    module: modules,
    section: sections,
    vocab: ["a", "b", "c", "d"].map((x) => ({
      id: `alt-v${x}`, name: null, module: [], nounlist: [{ posid: "alt-wa", spelling: "Alta", pos: "noun" }], verblist: [], modifierlist: [],
    })),
    assignments: ["a", "b", "c", "d", "e"].map((x) => ({
      id: `alt-a${x}`, name: null, type: null, grade: null, published: 0, start: null, due: null, vocabid: null,
      recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null,
      course: null, module: null, section: null, directions: null, passage: null,
      position: [{ description: "", punctuation: "none", mapping: "" }],
    })),
  };
}

test("--replace prints the count of each type it will delete, then replaces everything (R19)", async (t) => {
  preflight();
  const s = await scratch(0);
  const old = oldContent();
  ok(await importSnapshot(t, s.url, old), "import of the old content");
  assert.deepStrictEqual(withoutCounters(await exportSnapshot(t, s.url)), old, "the old content round-trips (fixture check)");

  const res = ok(await importSnapshot(t, s.url, baseSnapshot(), ["--replace"]), "import --replace");
  for (const [type, n] of [["word", 6], ["course", 1], ["module", 2], ["section", 3], ["vocab", 4], ["assignment", 5]]) {
    assertCount(res.all, type, n);
  }
  assert.deepStrictEqual(await exportSnapshot(t, s.url), baseSnapshot(), "after --replace the database is the new snapshot");
});

function withoutCounters(snapshot) {
  const copy = clone(snapshot);
  delete copy.counters;
  return copy;
}

test("a rejected import under --replace deletes nothing (R20)", async (t) => {
  preflight();
  const s = await scratch(0);
  ok(await importSnapshot(t, s.url, baseSnapshot()), "import of the base snapshot");
  const before = await counts(s.admin);

  // Two problems, the last at the very end of the file, where a writer that checks as it goes finds it last.
  const bad = oldContent();
  bad.vocab[0].nounlist.push({ posid: "w404", spelling: "Nichts", pos: "noun" });
  const last = bad.assignments[bad.assignments.length - 1];
  last.position.push({ description: "Ende", punctuation: "p".repeat(33), mapping: "WHO" });
  const res = refused(await importSnapshot(t, s.url, bad, ["--replace"]), "import --replace of an invalid snapshot");
  assertNamed(res.all, "vocab", "alt-va", "the entry whose posid isn't a word");
  assertNamed(res.all, "assignment", last.id, "the position over P12's punctuation limit");
  assert.deepStrictEqual(await counts(s.admin), before, "nothing may be deleted or written");
  assert.deepStrictEqual(await exportSnapshot(t, s.url), baseSnapshot());
});

// ---- invalid snapshots (R20; plan.md A7's list) -------------------------------------------------------------

const LONG_ID = "c".repeat(33);
const word = (id, extra = {}) => ({ id, posid: id, pos: "noun", spelling: "Wort", link: [], ...extra });
const course = (id, extra = {}) => ({ id, name: "Kurs", module: [], section: [], ...extra });
const assignment = (id, extra = {}) => ({
  id, name: "Aufgabe", type: "vocab list", grade: "practice", published: 0, start: null, due: null, vocabid: null,
  recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null,
  course: null, module: null, section: null, directions: "", passage: null,
  position: [{ description: "Subjekt", punctuation: "none", mapping: "WHO" }],
  ...extra,
});
const list = (id, extra = {}) => ({ id, name: "Liste", module: [], nounlist: [], verblist: [], modifierlist: [], ...extra });
const position = (extra) => [{ description: "Subjekt", punctuation: "none", mapping: "WHO", ...extra }];

// [what, type, id (null: none), how to break the base snapshot]
const BAD_RECORDS = [
  ["a module with no id", "module", null, (s) => s.module.push({ name: "Ohne Id", courseid: "1" })],
  ["a duplicate word id", "word", "w-dup", (s) => s.word.words.push(word("w-dup"), word("w-dup", { spelling: "Doppel" }))],
  ["an id over 32 characters", "course", LONG_ID, (s) => s.course.push(course(LONG_ID))],
  ["a module with no courseid", "module", "m-nocourse", (s) => s.module.push({ id: "m-nocourse", name: "Ohne Kurs" })],
  ["a module whose course doesn't exist", "module", "m-badcourse", (s) => s.module.push({ id: "m-badcourse", name: "X", courseid: "c404" })],
  ["a section with no courseid", "section", "s-nocourse", (s) => s.section.push({ id: "s-nocourse", name: "Ohne Kurs" })],
  ["a section whose course doesn't exist", "section", "s-badcourse", (s) => s.section.push({ id: "s-badcourse", name: "X", courseid: "c404" })],
  ["an assignment with an unknown module", "assignment", "a-badmodule", (s) => s.assignments.push(assignment("a-badmodule", { module: { id: "m404", name: "?" } }))],
  ["an assignment with an unknown section", "assignment", "a-badsection", (s) => s.assignments.push(assignment("a-badsection", { section: { id: "s404", name: "?" } }))],
  ["an assignment with an unknown vocab list", "assignment", "a-badvocab", (s) => s.assignments.push(assignment("a-badvocab", { vocabid: "vl404" }))],
  ["a vocab list with an unknown module", "vocab", "vl-badmodule", (s) => s.vocab.push(list("vl-badmodule", { module: [{ id: "m404", name: "?", courseid: "1" }] }))],
  ["an entry whose posid isn't a word id", "vocab", "vl-badentry", (s) => s.vocab.push(list("vl-badentry", { nounlist: [{ posid: "w404", spelling: "Nichts", pos: "noun" }] }))],
  ["a course name over 255", "course", "c-longname", (s) => s.course.push(course("c-longname", { name: "N".repeat(256) }))],
  ["a word spelling over 255", "word", "w-longspelling", (s) => s.word.words.push(word("w-longspelling", { spelling: "s".repeat(256) }))],
  ["a word pos over 32", "word", "w-longpos", (s) => s.word.words.push(word("w-longpos", { pos: "p".repeat(33) }))],
  ["a vocab list name over 255", "vocab", "vl-longname", (s) => s.vocab.push(list("vl-longname", { name: "L".repeat(256) }))],
  ["an entry pos over 32", "vocab", "vl-longpos", (s) => s.vocab.push(list("vl-longpos", { nounlist: [{ posid: "1", spelling: "Kind", pos: "p".repeat(33) }] }))],
  ["an assignment type over 64", "assignment", "a-longtype", (s) => s.assignments.push(assignment("a-longtype", { type: "t".repeat(65) }))],
  ["an assignment name over 255", "assignment", "a-longname", (s) => s.assignments.push(assignment("a-longname", { name: "A".repeat(256) }))],
  ["a punctuation over 32", "assignment", "a-longpunct", (s) => s.assignments.push(assignment("a-longpunct", { position: position({ punctuation: "p".repeat(33) }) }))],
  ["a mapping over 32", "assignment", "a-longmapping", (s) => s.assignments.push(assignment("a-longmapping", { position: position({ mapping: "W".repeat(33) }) }))],
  ["a non-string course name (P11)", "course", "c-numname", (s) => s.course.push(course("c-numname", { name: 7 }))],
  ["a non-string module name (P11)", "module", "m-boolname", (s) => s.module.push({ id: "m-boolname", name: false, courseid: "1" })],
  ["a non-string word spelling (P11)", "word", "w-boolspelling", (s) => s.word.words.push(word("w-boolspelling", { spelling: true }))],
  ["a non-string word pos (P11)", "word", "w-numpos", (s) => s.word.words.push(word("w-numpos", { pos: 5 }))],
  ["a non-string entry pos (P11)", "vocab", "vl-numpos", (s) => s.vocab.push(list("vl-numpos", { nounlist: [{ posid: "1", spelling: "Kind", pos: 9 }] }))],
  ["a non-string assignment type (P11)", "assignment", "a-arraytype", (s) => s.assignments.push(assignment("a-arraytype", { type: ["vocab list"] }))],
  ["a non-string description (P11)", "assignment", "a-numdesc", (s) => s.assignments.push(assignment("a-numdesc", { position: position({ description: 3 }) }))],
  ["a non-string mapping (P11)", "assignment", "a-objmapping", (s) => s.assignments.push(assignment("a-objmapping", { position: position({ mapping: {} }) }))],
];

test("an invalid snapshot is rejected whole, writes nothing, and the report names every bad record by type and id, not just the first (R20)", async (t) => {
  preflight();
  const s = await scratch(0);
  const snap = baseSnapshot();
  for (const [, , , breakIt] of BAD_RECORDS) breakIt(snap);
  const res = refused(await importSnapshot(t, s.url, snap), `import of a snapshot with ${BAD_RECORDS.length} bad records`);
  const ids = BAD_RECORDS.map(([, , id]) => id).filter((id) => id !== null).concat(["m404", "s404", "vl404", "c404", "w404"]);
  for (const [what, type, id] of BAD_RECORDS) assertNamed(res.all, type, id, what, ids);
  assert.ok(!/goodword/.test(res.all), `the report must not name a good record (word goodword)\n${res.all}`);
  assert.deepStrictEqual(await counts(s.admin), NOTHING, "a rejected import writes nothing, not even id_counters");
});

test("a wrong format, or word.words that isn't an array, is rejected and says so, writing nothing (R20)", async (t) => {
  preflight();
  const s = await scratch(0);
  const wrongFormat = baseSnapshot();
  wrongFormat.format = "gc-snapshot/2";
  const res1 = refused(await importSnapshot(t, s.url, wrongFormat), "import of format gc-snapshot/2");
  assert.match(res1.all, /format/i, `the report must say the format is wrong\n${res1.all}`);

  const notArray = baseSnapshot();
  notArray.word = { words: { 1: notArray.word.words[0] } };
  const res2 = refused(await importSnapshot(t, s.url, notArray), "import with word.words an object");
  assert.ok(lines(res2.all).some((line) => /\bwords?\b/i.test(line)), `the report must name word.words\n${res2.all}`);
  assert.deepStrictEqual(await counts(s.admin), NOTHING);
});

// ---- export (R21, P14, P15, P16) ----------------------------------------------------------------------------

const DEFAULT_NAME = /^gc-snapshot-(\d{4})-?(\d{2})-?(\d{2})T(\d{2})[-:]?(\d{2})[-:]?(\d{2})(?:[.,]\d{1,3})?Z\.json$/;

test("export writes gc-snapshot-<UTC>.json in INIT_CWD by default, prints its path, and refuses to overwrite (R21, P14)", async (t) => {
  preflight();
  const s = await scratch(0);
  ok(await importSnapshot(t, s.url, baseSnapshot()), "import of the base snapshot");
  const cwd = tmpDir(t);
  const initCwd = tmpDir(t);

  const started = Date.now();
  const res = ok(await runTool("export", [], { url: s.url, cwd, env: { INIT_CWD: initCwd } }), "export with no file");
  const finished = Date.now();
  assert.deepStrictEqual(fs.readdirSync(cwd), [], "with INIT_CWD set, nothing is written to the cwd");
  const names = fs.readdirSync(initCwd);
  assert.strictEqual(names.length, 1, `one file in INIT_CWD, found ${JSON.stringify(names)}`);
  const m = DEFAULT_NAME.exec(names[0]);
  assert.ok(m, `default name must be gc-snapshot-<UTC>.json, was ${names[0]}`);
  const stamp = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
  assert.ok(stamp >= started - 61000 && stamp <= finished + 61000, `${names[0]} isn't the current UTC time`);
  const written = path.join(initCwd, names[0]);
  assert.ok(res.all.includes(written), `export must print the absolute path it wrote, ${written}\n${res.all}`);
  assert.deepStrictEqual(readJson(written), baseSnapshot());

  fs.writeFileSync(written, "sentinel: not to be overwritten");
  refused(await runTool("export", [written], { url: s.url }), "export onto an existing file");
  assert.strictEqual(fs.readFileSync(written, "utf8"), "sentinel: not to be overwritten", "the existing file must be untouched");
});

test("relative paths resolve against INIT_CWD when set, else the cwd, for import and export (P15)", async (t) => {
  preflight();
  const s = await scratch(0);
  const cwd = tmpDir(t);
  const initCwd = tmpDir(t);
  writeJson(initCwd, path.join("in", "snapshot.json"), baseSnapshot());

  ok(await runTool("import", [path.join("in", "snapshot.json")], { url: s.url, cwd, env: { INIT_CWD: initCwd } }), "import of a path relative to INIT_CWD");
  assert.strictEqual((await counts(s.admin)).words, 3);

  ok(await runTool("export", ["by-init-cwd.json"], { url: s.url, cwd, env: { INIT_CWD: initCwd } }), "export to a path relative to INIT_CWD");
  assert.ok(fs.existsSync(path.join(initCwd, "by-init-cwd.json")), "written in INIT_CWD");
  assert.ok(!fs.existsSync(path.join(cwd, "by-init-cwd.json")), "not in the cwd");

  ok(await runTool("export", ["by-cwd.json"], { url: s.url, cwd }), "export to a relative path with no INIT_CWD");
  assert.deepStrictEqual(readJson(path.join(cwd, "by-cwd.json")), baseSnapshot(), "written in the cwd");
});

test("npm run import and export -w gc-api take paths relative to where npm was run, not apps/api (R19, R21, P14, P15)", async (t) => {
  preflight();
  const s = await scratch(0);
  const dir = tmpDir(t);
  const input = writeJson(dir, "snapshot.json", baseSnapshot());
  const output = path.join(dir, "exported.json");
  const relIn = path.relative(REPO_ROOT, input);
  const relOut = path.relative(REPO_ROOT, output);
  assert.notStrictEqual(path.resolve(API_ROOT, relIn), input, "fixture check: the relative path must mean something else from apps/api");

  ok(await runNpm("import", [relIn], { url: s.url }), `npm run import -w gc-api -- ${relIn}`);
  const res = ok(await runNpm("export", [relOut], { url: s.url }), `npm run export -w gc-api -- ${relOut}`);
  assert.ok(res.all.includes(output), `export must print the absolute path it wrote, ${output}\n${res.all}`);
  assert.deepStrictEqual(readJson(output), baseSnapshot());
});

test("export refuses when the schema is absent, writes no file, and doesn't create the schema (P16)", async (t) => {
  preflight();
  const fresh = await unmigrated(t);
  const file = path.join(tmpDir(t), "export.json");
  refused(await runTool("export", [file], { url: fresh.url }), "export from a database with no schema");
  assert.ok(!fs.existsSync(file), "no file may be written");
  const admin = await fresh.admin();
  t.after(() => admin.end());
  const [[row]] = await admin.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ?", [fresh.name]);
  assert.strictEqual(Number(row.n), 0, "export must not migrate");
});

// ---- an unreachable database (P16, R25) ---------------------------------------------------------------------

test("with the database unreachable, import, export and seed try once, exit non-zero, and never print the password (P16, R25)", async (t) => {
  preflight();
  // Accepts and hangs up at once: a MySQL client fails fast, and every attempt is counted.
  let connections = 0;
  const refuser = net.createServer((socket) => {
    connections += 1;
    socket.destroy();
  });
  await new Promise((resolve) => refuser.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => refuser.close(resolve)));
  const canary = "CANARY" + "-not-a-real-password";
  const url = `mysql://gc_api:${canary}@127.0.0.1:${refuser.address().port}/gc_unreachable`;
  const dir = tmpDir(t);
  const input = writeJson(dir, "snapshot.json", baseSnapshot());
  const output = path.join(dir, "export.json");

  for (const [tool, args] of [["import", [input]], ["export", [output]], ["seed", []]]) {
    connections = 0;
    const res = refused(await runTool(tool, args, { url, limitMs: 30000 }), `${tool} with the database unreachable`);
    assert.ok(!res.all.includes(canary) && !res.all.includes("not-a-real-password"), `${tool} printed the password\n${res.all}`);
    assert.strictEqual(connections, 1, `${tool} must try the database once and stop (no retry); it connected ${connections} times`);
  }
  assert.ok(!fs.existsSync(output), "export may not write a file it has nothing for");
});
