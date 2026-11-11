"use strict";

// Snapshot read, validate and write (docs/specs/gc-api design.md "Snapshot format"; plan.md A7; R19 to R23,
// P11, P12, P14 to P17). Shared by bin/import.js, bin/export.js and bin/seed.js. Every SQL string here is a
// literal with `?` placeholders. Nothing here prints DATABASE_URL or a password: a failure is reported by code.

const crypto = require("node:crypto");
const db = require("./db");
const { recycleFields } = require("./recycle");
const { listWords } = require("./repo/words");
const { listCourses, listChildren } = require("./repo/courses");
const { loadLists } = require("./repo/vocab");
const { listAdmin, detail } = require("./repo/assignments");

const FORMAT = "gc-snapshot/1";
const CHUNK = 500;
const MAX_ID = 32;
const MAX_NAME = 255;
const MAX_SPELLING_LC = 512;
const MAX_POS = 32;
const MAX_TYPE = 64;
const MAX_SHORT = 32;
const BASKETS = [
  ["noun", "nounlist"],
  ["verb", "verblist"],
  ["modifier", "modifierlist"],
];
// counter name -> [snapshot key]; the six types whose ids carry a numeric suffix.
const COUNTER_TYPES = ["word", "course", "module", "section", "vocab", "assignment"];

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
// MySQL counts characters (code points), JavaScript counts UTF-16 units.
const length = (s) => Array.from(s).length;
const codeOf = (err) => (err && (err.code || (err.errno !== undefined ? `errno ${err.errno}` : null))) || "unknown";

// ---- the mock's seed as a snapshot --------------------------------------------------------------------------

// makeSeed()'s output in this format, so `seed` is an import. Shapes follow the GETs, as design.md says.
function fromMockSeed(seed) {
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
      module: (v.moduleids || []).map((id) => find(seed.modules, id)).filter(Boolean).map(child),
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

// ---- validation ---------------------------------------------------------------------------------------------

const isId = (v) => typeof v === "string" || typeof v === "number";
const idOf = (v) => (isId(v) && String(v) !== "" ? String(v) : null);

// Validates a parsed snapshot. Returns { errors: [line], plan } where plan holds the rows to write; plan is
// only meaningful when errors is empty. Every bad record gets a line with its type and id.
function validate(snap) {
  const errors = [];
  const problem = (line) => errors.push(line);
  if (!isObject(snap)) return { errors: ["format: the file is not a JSON object"], plan: null };
  if (snap.format !== FORMAT) problem(`format: expected "${FORMAT}", found ${JSON.stringify(snap.format) ?? "none"}`);

  // A list under `key`, or [] when absent. Anything else is one error.
  const listOf = (value, where) => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) {
      problem(`${where} must be an array`);
      return [];
    }
    return value;
  };
  const words = isObject(snap.word) && Array.isArray(snap.word.words) ? snap.word.words : (problem("word.words must be an array"), []);

  // One pass per type: id present, short enough and unique. Returns [{ rec, id, label }] in file order.
  const index = (type, records) => {
    const seen = new Set();
    const out = [];
    records.forEach((rec, i) => {
      if (!isObject(rec)) {
        problem(`${type} #${i + 1}: not an object, and has no id`);
        return;
      }
      const id = idOf(rec.id);
      if (id === null) {
        problem(`${type} #${i + 1}: missing id`);
        return;
      }
      let ok = true;
      if (length(id) > MAX_ID) {
        problem(`${type} ${id}: id is longer than ${MAX_ID} characters`);
        ok = false;
      }
      if (seen.has(id)) {
        problem(`${type} ${id}: duplicate id`);
        ok = false;
      } else seen.add(id);
      if (ok) out.push({ rec, id });
      else out.push({ rec, id, bad: true });
    });
    return out;
  };

  // A text column: string, null or absent, within max code points.
  const text = (type, id, what, value, max) => {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string") {
      problem(`${type} ${id}: ${what} must be text`);
      return null;
    }
    if (length(value) > max) problem(`${type} ${id}: ${what} is longer than ${max} characters`);
    return value;
  };
  // A text column that is NOT NULL: a string is required.
  const required = (type, id, what, value, max) => {
    if (typeof value !== "string") {
      problem(`${type} ${id}: ${what} must be text`);
      return "";
    }
    if (length(value) > max) problem(`${type} ${id}: ${what} is longer than ${max} characters`);
    return value;
  };

  const wordRows = [];
  const wordInfo = new Map(); // id -> { pos, spelling }
  for (const { rec, id, bad } of index("word", words)) {
    const pos = required("word", id, "pos", rec.pos, MAX_POS);
    const spelling = text("word", id, "spelling", rec.spelling, MAX_NAME);
    if (spelling !== null && length(spelling.toLowerCase()) > MAX_SPELLING_LC) problem(`word ${id}: spelling is too long`);
    if (bad) continue;
    const data = { ...rec };
    for (const key of ["id", "posid", "pos", "spelling"]) delete data[key];
    if (rec.spelling === null) data.spelling = null; // P26: a null sent reads back as null
    wordInfo.set(id, { pos, spelling });
    wordRows.push([id, pos, spelling, spelling === null ? "" : spelling.toLowerCase(), JSON.stringify(data)]);
  }

  const courseRows = [];
  const courseIds = new Set();
  for (const { rec, id, bad } of index("course", listOf(snap.course, "course"))) {
    const name = text("course", id, "name", rec.name, MAX_NAME);
    if (bad) continue;
    courseIds.add(id);
    courseRows.push([id, name]);
  }

  const children = (type, records) => {
    const rows = [];
    const ids = new Set();
    for (const { rec, id, bad } of index(type, records)) {
      const name = text(type, id, "name", rec.name, MAX_NAME);
      const courseid = idOf(rec.courseid);
      if (courseid === null) problem(`${type} ${id}: missing courseid`);
      else if (!courseIds.has(courseid)) problem(`${type} ${id}: courseid ${courseid} names no course`);
      if (bad) continue;
      ids.add(id);
      rows.push([id, name, courseid]);
    }
    return { rows, ids };
  };
  const mods = children("module", listOf(snap.module, "module"));
  const secs = children("section", listOf(snap.section, "section"));

  const vocabRows = [];
  const vocabModuleRows = [];
  const entryRows = [];
  const vocabIds = new Set();
  let staleSpellings = 0;
  for (const { rec, id, bad } of index("vocab", listOf(snap.vocab, "vocab"))) {
    const name = text("vocab", id, "name", rec.name, MAX_NAME);
    const moduleIds = [];
    for (const m of listOf(rec.module, `vocab ${id}: module`)) {
      const mid = isObject(m) ? idOf(m.id) : null;
      if (mid === null) problem(`vocab ${id}: a module has no id`);
      else if (!mods.ids.has(mid)) problem(`vocab ${id}: module ${mid} does not exist`);
      else if (!moduleIds.includes(mid)) moduleIds.push(mid);
    }
    const entries = [];
    for (const [basket, key] of BASKETS) {
      listOf(rec[key], `vocab ${id}: ${key}`).forEach((e, i) => {
        const posid = isObject(e) ? idOf(e.posid) : null;
        if (posid === null) return problem(`vocab ${id}: ${key}[${i}] has no posid`);
        const w = wordInfo.get(posid);
        if (!w) return problem(`vocab ${id}: ${key}[${i}] posid ${posid} is not a word id`);
        let pos = w.pos;
        if (e.pos !== undefined && e.pos !== null) pos = required("vocab", id, `${key}[${i}] pos`, e.pos, MAX_POS);
        if (e.spelling !== undefined && (e.spelling ?? null) !== w.spelling) staleSpellings += 1;
        entries.push({ basket, posid, pos });
      });
    }
    if (bad) continue;
    vocabIds.add(id);
    vocabRows.push([id, name]);
    moduleIds.forEach((mid, ord) => vocabModuleRows.push([id, ord, mid]));
    const ord = {};
    for (const e of entries) {
      ord[e.basket] = (ord[e.basket] === undefined ? -1 : ord[e.basket]) + 1;
      entryRows.push([id, e.basket, ord[e.basket], e.posid, e.pos]);
    }
  }

  const assignmentRows = [];
  const positionRows = [];
  const ref = (type, id, what, value, known) => {
    if (value === undefined || value === null) return null;
    const target = isObject(value) ? idOf(value.id) : idOf(value);
    if (target === null) {
      problem(`${type} ${id}: ${what} has no id`);
      return null;
    }
    if (!known.has(target)) {
      problem(`${type} ${id}: ${what} ${target} does not exist`);
      return null;
    }
    return target;
  };
  const whole = (value) => {
    if (value === undefined || value === null) return null;
    const n = Number(value);
    return Number.isSafeInteger(n) ? n : null;
  };
  const jsonOf = (value) => (value === undefined || value === null ? null : JSON.stringify(value));
  for (const { rec, id, bad } of index("assignment", listOf(snap.assignments, "assignments"))) {
    const name = text("assignment", id, "name", rec.name, MAX_NAME);
    const type = text("assignment", id, "type", rec.type, MAX_TYPE);
    const vocabid = ref("assignment", id, "vocab list", rec.vocabid, vocabIds);
    const moduleid = ref("assignment", id, "module", rec.module, mods.ids);
    const sectionid = ref("assignment", id, "section", rec.section, secs.ids);
    const positions = [];
    listOf(rec.position, `assignment ${id}: position`).forEach((p, i) => {
      if (!isObject(p)) return problem(`assignment ${id}: position ${i + 1} is not an object`);
      const where = `position ${i + 1}`;
      const description = text("assignment", id, `${where} description`, p.description, Infinity);
      const punctuation = text("assignment", id, `${where} punctuation`, p.punctuation, MAX_SHORT);
      const mapping = text("assignment", id, `${where} mapping`, p.mapping, MAX_SHORT);
      positions.push([description === null ? "" : description, punctuation === null ? "none" : punctuation, mapping === null ? "" : mapping]);
    });
    if (bad) continue;
    const r = recycleFields(rec);
    assignmentRows.push([
      id, name, type, jsonOf(rec.grade), Number(rec.published) ? 1 : 0, whole(rec.start), whole(rec.due), vocabid, moduleid,
      sectionid, jsonOf(rec.directions), jsonOf(rec.passage), r.recycle, r.recycleorder, r.recyclenoun, r.recycleverb, r.recyclemodifier,
    ]);
    positions.forEach((p, ord) => positionRows.push([id, ord, ...p]));
  }

  // Counters: every given name kept; each type's is the larger of the given value and the highest suffix + 1.
  const given = {};
  if (snap.counters !== undefined && snap.counters !== null) {
    if (!isObject(snap.counters)) problem("counters must be an object");
    else {
      for (const [name, value] of Object.entries(snap.counters)) {
        if (length(name) > MAX_ID) problem(`counters: name ${name} is longer than ${MAX_ID} characters`);
        else if (!Number.isSafeInteger(value) || value < 0) problem(`counters: ${name} must be a whole number`);
        else given[name] = BigInt(value);
      }
    }
  }
  const highest = (rows) =>
    rows.reduce((top, row) => {
      const m = /(\d+)$/.exec(row[0]);
      return m && BigInt(m[1]) > top ? BigInt(m[1]) : top;
    }, 0n);
  const byType = { word: wordRows, course: courseRows, module: mods.rows, section: secs.rows, vocab: vocabRows, assignment: assignmentRows };
  const counters = { ...given };
  for (const type of COUNTER_TYPES) {
    const floor = highest(byType[type]) + 1n;
    counters[type] = given[type] !== undefined && given[type] > floor ? given[type] : floor;
  }

  return {
    errors,
    plan: {
      wordRows, courseRows, moduleRows: mods.rows, sectionRows: secs.rows, vocabRows, vocabModuleRows, entryRows,
      assignmentRows, positionRows, counters: Object.entries(counters).map(([name, next]) => [name, String(next)]), staleSpellings,
    },
  };
}

// ---- connecting ---------------------------------------------------------------------------------------------

// One connection attempt, no retry. Resolves a connection, or throws { report } with a line safe to print.
async function connect(tool) {
  try {
    return await db.openMigrateConnection();
  } catch (err) {
    const why = err && err.message && /^DATABASE_URL/.test(err.message) ? err.message : `database unreachable (${codeOf(err)})`;
    throw Object.assign(new Error(why), { report: `${tool}: ${why}` });
  }
}

// P16: the same function and lock as bin/migrate.js.
async function applyMigrations(conn) {
  return db.migrate(conn, { migrations: db.readMigrations() });
}

// ---- import -------------------------------------------------------------------------------------------------

async function insertChunks(conn, sql, rows) {
  for (let i = 0; i < rows.length; i += CHUNK) await conn.query(sql, [rows.slice(i, i + CHUNK)]);
}

async function contentCounts(conn) {
  const one = async (sql) => Number((await conn.query(sql))[0][0].n);
  return {
    words: await one("SELECT COUNT(*) AS n FROM words"),
    courses: await one("SELECT COUNT(*) AS n FROM courses"),
    modules: await one("SELECT COUNT(*) AS n FROM modules"),
    sections: await one("SELECT COUNT(*) AS n FROM sections"),
    "vocab lists": await one("SELECT COUNT(*) AS n FROM vocab_lists"),
    assignments: await one("SELECT COUNT(*) AS n FROM assignments"),
  };
}

// One import at a time per database (R19): GET_LOCK on the import connection, never waited for, held until
// RELEASE_LOCK in importSnapshot's finally (or the connection's end). Hashed when the name would pass MySQL's 64.
function importLockName(database) {
  const name = `gc_import_${database}`;
  return name.length <= 64 ? name : `gc_import_${crypto.createHash("sha1").update(database).digest("hex")}`;
}

// Validates, migrates, and writes in one transaction. `out` and `err` take one line each. Returns an exit
// code: 0 written, 1 refused or invalid, 2 the database could not be reached.
async function importSnapshot(snap, { replace = false, tool = "import", out, err } = {}) {
  const { errors, plan } = validate(snap);
  if (errors.length > 0) {
    err(`${tool}: the snapshot is invalid; ${errors.length} problem${errors.length === 1 ? "" : "s"}, nothing written`);
    for (const line of errors) err(`  ${line}`);
    return 1;
  }

  let conn;
  try {
    conn = await connect(tool);
  } catch (e) {
    err(e.report);
    return 2;
  }
  let lock = null;
  try {
    await applyMigrations(conn);
    const [[{ db: database }]] = await conn.query("SELECT DATABASE() AS db");
    const name = importLockName(database);
    const [[got]] = await conn.query("SELECT GET_LOCK(?, 0) AS got", [name]);
    if (Number(got.got) !== 1) {
      err(`${tool}: another import is running against this database; nothing written`);
      err(`${tool}: wait for it to finish, then run this again`);
      return 1;
    }
    lock = name;
    await conn.beginTransaction();
    try {
      const counts = await contentCounts(conn);
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      if (total > 0 && !replace) {
        await conn.rollback();
        err(`${tool}: the database already holds content (${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(", ")}); nothing written`);
        err(`${tool}: run with --replace to delete it and import this snapshot`);
        return 1;
      }
      if (total > 0) {
        out(`${tool}: --replace will delete:`);
        for (const [kind, n] of Object.entries(counts)) out(`  ${kind}: ${n}`);
        await conn.query("DELETE FROM assignments");
        await conn.query("DELETE FROM vocab_lists");
        await conn.query("DELETE FROM words");
        await conn.query("DELETE FROM courses");
      }
      await conn.query("DELETE FROM id_counters");
      await insertChunks(conn, "INSERT INTO courses (`id`, `name`) VALUES ?", plan.courseRows);
      await insertChunks(conn, "INSERT INTO modules (`id`, `name`, `course_id`) VALUES ?", plan.moduleRows);
      await insertChunks(conn, "INSERT INTO sections (`id`, `name`, `course_id`) VALUES ?", plan.sectionRows);
      await insertChunks(conn, "INSERT INTO words (`id`, `pos`, `spelling`, `spelling_lc`, `data`) VALUES ?", plan.wordRows);
      await insertChunks(conn, "INSERT INTO vocab_lists (`id`, `name`) VALUES ?", plan.vocabRows);
      await insertChunks(conn, "INSERT INTO vocab_list_modules (`vocab_id`, `ord`, `module_id`) VALUES ?", plan.vocabModuleRows);
      await insertChunks(conn, "INSERT INTO vocab_entries (`vocab_id`, `basket`, `ord`, `word_id`, `pos`) VALUES ?", plan.entryRows);
      await insertChunks(
        conn,
        "INSERT INTO assignments (`id`, `name`, `type`, `grade`, `published`, `start`, `due`, `vocab_id`, `module_id`, `section_id`, `directions`, `passage`, `recycle`, `recycleorder`, `recyclenoun`, `recycleverb`, `recyclemodifier`) VALUES ?",
        plan.assignmentRows
      );
      await insertChunks(
        conn,
        "INSERT INTO assignment_positions (`assignment_id`, `ord`, `description`, `punctuation`, `mapping`) VALUES ?",
        plan.positionRows
      );
      await insertChunks(conn, "INSERT INTO id_counters (`name`, `next`) VALUES ?", plan.counters);
      await conn.commit();
    } catch (e) {
      try {
        await conn.rollback();
      } catch (ignored) {
        // the original failure is the one to report
      }
      throw e;
    }
    out(
      `${tool}: imported ${plan.wordRows.length} words, ${plan.courseRows.length} courses, ${plan.moduleRows.length} modules, ` +
        `${plan.sectionRows.length} sections, ${plan.vocabRows.length} vocab lists, ${plan.assignmentRows.length} assignments`
    );
    out(`${tool}: ${plan.staleSpellings} vocab entries had a spelling that differed from the dictionary's (ignored; the dictionary's is kept)`);
    return 0;
  } catch (e) {
    if (e instanceof db.MigrationError) err(`${tool}: ${e.message} (${e.code})`);
    else err(`${tool}: failed (${codeOf(e)}); nothing written`);
    return db.isTransient(e) && !(e instanceof db.MigrationError) ? 2 : 1;
  } finally {
    if (lock) {
      try {
        await conn.query("SELECT RELEASE_LOCK(?)", [lock]);
      } catch (e) {
        // the lock goes with the connection
      }
    }
    conn.destroy();
  }
}

// ---- export -------------------------------------------------------------------------------------------------

// The snapshot of whatever the database holds, read in one consistent transaction.
async function readSnapshot(conn) {
  await conn.query("START TRANSACTION WITH CONSISTENT SNAPSHOT");
  try {
    const word = await listWords(conn);
    const course = await listCourses(conn);
    const module = await listChildren(conn, "module");
    const section = await listChildren(conn, "section");
    const vocab = await loadLists(conn);
    const assignments = [];
    for (const a of await listAdmin(conn)) assignments.push(await detail(conn, a.id));
    const [rows] = await conn.query("SELECT `name`, `next` FROM id_counters ORDER BY `name`");
    const counters = {};
    for (const r of rows) counters[r.name] = Number(r.next);
    return { format: FORMAT, word, course, module, section, vocab, assignments, counters };
  } finally {
    await conn.query("COMMIT");
  }
}

module.exports = { FORMAT, fromMockSeed, validate, connect, applyMigrations, importSnapshot, readSnapshot, codeOf };
