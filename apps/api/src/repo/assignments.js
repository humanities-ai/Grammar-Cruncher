"use strict";

// Assignments (plan.md A5; the mock's assignment-admin, assignment-student and assignment-section, with
// normalizeAssignment; P11, P12, deliberate differences 1, 2, 4 and 8, D-4). A PUT is a full replace, except
// that a body with none of the five recycle keys keeps the stored recycle settings. Reads go through
// shape.js, so the module's course wins and the student view maps basket entries to { id, spelling, pos }.
// Each function takes a connection first.

const { HttpError } = require("../errors");
const { RECYCLE_KEYS, recycleFields } = require("../recycle");
const { assignmentBase, assignmentDetail, studentAssignment } = require("../shape");
const { nextId } = require("./ids");
const { loadLists } = require("./vocab");

const BAD = "That request could not be saved.";
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const notFound = (id) => new HttpError(404, `no assignment ${id}`);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// P11: a text value is a string, null or nothing.
function text(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "string") throw new HttpError(400, BAD);
  return value;
}

// The mock's `p.x || default`: a blank position text takes the default too.
const orDefault = (value, fallback) => text(value, fallback) || fallback;

// Number(x), and NULL unless that is a safe integer (P11).
function wholeNumber(value) {
  if (value === undefined || value === null) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

// Any JSON value, kept as sent; nothing and null are NULL.
const jsonOf = (value) => (value === undefined || value === null ? null : JSON.stringify(value));

// A reference that is sent and not null must name a row (difference 1). Returns the id as a string or null.
async function refOf(conn, value, table) {
  if (value === undefined || value === null) return null;
  const id = String(value);
  let rows;
  if (table === "vocab_lists") [rows] = await conn.query("SELECT `id` FROM vocab_lists WHERE `id` = ?", [id]);
  else if (table === "modules") [rows] = await conn.query("SELECT `id` FROM modules WHERE `id` = ?", [id]);
  else [rows] = await conn.query("SELECT `id` FROM sections WHERE `id` = ?", [id]);
  if (rows.length === 0) throw new HttpError(400, BAD);
  return rows[0].id;
}

function positionsOf(body) {
  const list = body.position === undefined || body.position === null ? [] : body.position;
  if (!Array.isArray(list)) throw new HttpError(400, BAD);
  return list.map((p) => {
    if (!isObject(p)) throw new HttpError(400, BAD);
    return {
      description: orDefault(p.description, ""),
      punctuation: orDefault(p.punctuation, "none"),
      mapping: orDefault(p.mapping, ""),
    };
  });
}

// The mock's normalizeAssignment, checked against the database: what to store, or a 400.
async function normalize(conn, body) {
  return {
    name: text(body.name, null),
    type: text(body.type, null),
    grade: jsonOf(body.grade),
    published: Number(body.published) ? 1 : 0,
    start: wholeNumber(body.start),
    due: wholeNumber(body.due),
    vocab_id: await refOf(conn, body.vocabid, "vocab_lists"),
    module_id: await refOf(conn, body.moduleid, "modules"),
    section_id: await refOf(conn, body.sectionid, "sections"),
    directions: jsonOf(body.directions),
    passage: jsonOf(body.passage),
    position: positionsOf(body),
  };
}

async function writePositions(conn, id, position) {
  await conn.query("DELETE FROM assignment_positions WHERE `assignment_id` = ?", [id]);
  if (position.length > 0) {
    await conn.query(
      "INSERT INTO assignment_positions (`assignment_id`, `ord`, `description`, `punctuation`, `mapping`) VALUES ?",
      [position.map((p, i) => [id, i, p.description, p.punctuation, p.mapping])]
    );
  }
}

// Assignments in creation order as the mock's objects: the row's ids under the mock's names, and the
// tables shape.js reads. `id` and `section` narrow the rows; `publishedOnly` keeps the published ones.
async function load(conn, { id = null, section = null, publishedOnly = false, withVocab = false } = {}) {
  const [rows] = await conn.query(
    `SELECT \`id\`, \`name\`, \`type\`, \`grade\`, \`published\`, \`start\`, \`due\`, \`vocab_id\`, \`module_id\`,
            \`section_id\`, \`directions\`, \`passage\`, \`recycle\`, \`recycleorder\`, \`recyclenoun\`,
            \`recycleverb\`, \`recyclemodifier\`
       FROM assignments
      WHERE (? IS NULL OR \`id\` = ?) AND (? IS NULL OR \`section_id\` = ?) AND (? = 0 OR \`published\` = 1)
      ORDER BY \`seq\``,
    [id, id, section, section, publishedOnly ? 1 : 0]
  );
  const ids = rows.map((r) => r.id);
  const positions = new Map();
  if (ids.length > 0) {
    const [ps] = await conn.query(
      `SELECT \`assignment_id\`, \`description\`, \`punctuation\`, \`mapping\` FROM assignment_positions
        WHERE \`assignment_id\` IN (?) ORDER BY \`assignment_id\`, \`ord\``,
      [ids]
    );
    for (const p of ps) {
      if (!positions.has(p.assignment_id)) positions.set(p.assignment_id, []);
      positions.get(p.assignment_id).push({ description: p.description, punctuation: p.punctuation, mapping: p.mapping });
    }
  }
  const [courses] = await conn.query("SELECT `id`, `name` FROM courses");
  const [modules] = await conn.query("SELECT `id`, `name`, `course_id` FROM modules");
  const [sections] = await conn.query("SELECT `id`, `name`, `course_id` FROM sections");
  const vocabIds = [...new Set(rows.map((r) => r.vocab_id).filter((v) => v !== null))];
  const tables = {
    courses,
    modules: modules.map((m) => ({ id: m.id, name: m.name, courseid: m.course_id })),
    sections: sections.map((s) => ({ id: s.id, name: s.name, courseid: s.course_id })),
    vocab: withVocab ? await loadLists(conn, vocabIds) : [],
  };
  const items = rows.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    grade: r.grade,
    published: r.published,
    start: r.start === null ? null : Number(r.start),
    due: r.due === null ? null : Number(r.due),
    vocabid: r.vocab_id,
    moduleid: r.module_id,
    sectionid: r.section_id,
    recycle: r.recycle,
    recycleorder: r.recycleorder,
    recyclenoun: r.recyclenoun,
    recycleverb: r.recycleverb,
    recyclemodifier: r.recyclemodifier,
    directions: r.directions,
    passage: r.passage,
    position: positions.get(r.id) || [],
  }));
  return { items, tables };
}

async function listAdmin(conn) {
  const { items, tables } = await load(conn);
  return items.map((a) => assignmentBase(a, tables));
}

async function detail(conn, id) {
  const { items, tables } = await load(conn, { id: String(id) });
  if (items.length === 0) throw notFound(id);
  return assignmentDetail(items[0], tables);
}

async function listStudent(conn) {
  const { items, tables } = await load(conn, { publishedOnly: true });
  return items.map((a) => assignmentBase(a, tables));
}

// An array of one, or [] with 200 when it is missing or unpublished (R4).
async function studentOne(conn, id) {
  const { items, tables } = await load(conn, { id: String(id), publishedOnly: true, withVocab: true });
  return items.map((a) => studentAssignment(a, tables));
}

async function listSection(conn, sectionId) {
  const { items, tables } = await load(conn, { section: String(sectionId), publishedOnly: true });
  return items.map((a) => assignmentBase(a, tables));
}

async function createAssignment(conn, body) {
  const a = await normalize(conn, body);
  const recycle = recycleFields(body);
  const id = await nextId(conn, "assignment");
  await conn.query(
    `INSERT INTO assignments (\`id\`, \`name\`, \`type\`, \`grade\`, \`published\`, \`start\`, \`due\`, \`vocab_id\`,
       \`module_id\`, \`section_id\`, \`directions\`, \`passage\`, \`recycle\`, \`recycleorder\`, \`recyclenoun\`,
       \`recycleverb\`, \`recyclemodifier\`) VALUES (?)`,
    [
      [
        id, a.name, a.type, a.grade, a.published, a.start, a.due, a.vocab_id, a.module_id, a.section_id,
        a.directions, a.passage, recycle.recycle, recycle.recycleorder, recycle.recyclenoun, recycle.recycleverb,
        recycle.recyclemodifier,
      ],
    ]
  );
  await writePositions(conn, id, a.position);
  return detail(conn, id);
}

async function updateAssignment(conn, id, body) {
  const [rows] = await conn.query("SELECT `id` FROM assignments WHERE `id` = ? FOR UPDATE", [String(id)]);
  if (rows.length === 0) throw notFound(id);
  const a = await normalize(conn, body);
  await conn.query(
    `UPDATE assignments SET \`name\` = ?, \`type\` = ?, \`grade\` = ?, \`published\` = ?, \`start\` = ?, \`due\` = ?,
       \`vocab_id\` = ?, \`module_id\` = ?, \`section_id\` = ?, \`directions\` = ?, \`passage\` = ? WHERE \`id\` = ?`,
    [a.name, a.type, a.grade, a.published, a.start, a.due, a.vocab_id, a.module_id, a.section_id, a.directions, a.passage, rows[0].id]
  );
  // A body with none of the five recycle keys keeps the stored settings; any one normalizes all five.
  if (RECYCLE_KEYS.some((k) => has(body, k))) {
    const r = recycleFields(body);
    await conn.query(
      `UPDATE assignments SET \`recycle\` = ?, \`recycleorder\` = ?, \`recyclenoun\` = ?, \`recycleverb\` = ?,
         \`recyclemodifier\` = ? WHERE \`id\` = ?`,
      [r.recycle, r.recycleorder, r.recyclenoun, r.recycleverb, r.recyclemodifier, rows[0].id]
    );
  }
  await writePositions(conn, rows[0].id, a.position);
  return detail(conn, rows[0].id);
}

async function deleteAssignment(conn, id) {
  const [res] = await conn.query("DELETE FROM assignments WHERE `id` = ?", [String(id)]);
  if (res.affectedRows === 0) throw notFound(id);
  return { deleted: String(id) };
}

module.exports = {
  listAdmin,
  detail,
  listStudent,
  studentOne,
  listSection,
  createAssignment,
  updateAssignment,
  deleteAssignment,
};
