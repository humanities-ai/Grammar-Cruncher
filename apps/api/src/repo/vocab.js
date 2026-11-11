"use strict";

// Vocab lists (plan.md A5; the mock's "vocab list metadata" and "vocab list contents", P11, P12, deliberate
// differences 1, 2, 4 and 6). A list is a row, its modules in `vocab_list_modules` and its three baskets in
// `vocab_entries`. An entry stores the word's id and a pos, and reads the word's current spelling. Each
// function takes a connection first.

const { HttpError } = require("../errors");
const { nextId } = require("./ids");

const BAD = "That request could not be saved.";
const BASKETS = [
  ["noun", "nounlist"],
  ["verb", "verblist"],
  ["modifier", "modifierlist"],
];
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const notFound = (id) => new HttpError(404, `no vocab list ${id}`);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// P11: a name is a string, null or nothing (which reads as null).
function nameOf(body) {
  const name = body.name;
  if (name === undefined || name === null) return null;
  if (typeof name !== "string") throw new HttpError(400, BAD);
  return name;
}

// The mock's moduleIds: [{ moduleid }] or [{ id }], a repeat kept once at its first place (difference 6).
// The ids are checked against the modules table (difference 1).
async function moduleIdsOf(conn, module) {
  if (module === undefined || module === null) return [];
  if (!Array.isArray(module)) throw new HttpError(400, BAD);
  const ids = [];
  for (const m of module) {
    if (!isObject(m)) throw new HttpError(400, BAD);
    const id = String(m.moduleid !== undefined ? m.moduleid : m.id);
    if (id && !ids.includes(id)) ids.push(id);
  }
  if (ids.length > 0) {
    const [rows] = await conn.query("SELECT `id` FROM modules WHERE `id` IN (?)", [ids]);
    const known = new Set(rows.map((r) => r.id));
    if (ids.some((id) => !known.has(id))) throw new HttpError(400, BAD);
  }
  return ids;
}

async function setModules(conn, id, moduleIds) {
  await conn.query("DELETE FROM vocab_list_modules WHERE `vocab_id` = ?", [id]);
  if (moduleIds.length > 0) {
    await conn.query("INSERT INTO vocab_list_modules (`vocab_id`, `ord`, `module_id`) VALUES ?", [
      moduleIds.map((m, i) => [id, i, m]),
    ]);
  }
}

// A word's spelling as the word reads: left out when it was never sent, null when null was (P26).
function spellingOf(row) {
  if (row.spelling !== null) return { spelling: row.spelling };
  const data = typeof row.data === "string" ? JSON.parse(row.data) : row.data || {};
  return has(data, "spelling") ? { spelling: null } : {};
}

// Lists in creation order (all, or those whose ids are given), in the shape of GET vocab.
async function loadLists(conn, ids = null) {
  if (ids !== null && ids.length === 0) return [];
  const [lists] =
    ids === null
      ? await conn.query("SELECT `id`, `name` FROM vocab_lists ORDER BY `seq`")
      : await conn.query("SELECT `id`, `name` FROM vocab_lists WHERE `id` IN (?) ORDER BY `seq`", [ids]);
  if (lists.length === 0) return [];
  const listIds = lists.map((l) => l.id);
  const [modules] = await conn.query(
    `SELECT vm.\`vocab_id\`, m.\`id\`, m.\`name\`, m.\`course_id\` FROM vocab_list_modules vm
       JOIN modules m ON m.\`id\` = vm.\`module_id\` WHERE vm.\`vocab_id\` IN (?) ORDER BY vm.\`vocab_id\`, vm.\`ord\``,
    [listIds]
  );
  const [entries] = await conn.query(
    `SELECT e.\`vocab_id\`, e.\`basket\`, e.\`word_id\`, e.\`pos\`, w.\`spelling\`, w.\`data\` FROM vocab_entries e
       JOIN words w ON w.\`id\` = e.\`word_id\` WHERE e.\`vocab_id\` IN (?) ORDER BY e.\`vocab_id\`, e.\`basket\`, e.\`ord\``,
    [listIds]
  );
  const byId = new Map(
    lists.map((l) => [l.id, { id: l.id, name: l.name, module: [], nounlist: [], verblist: [], modifierlist: [] }])
  );
  for (const m of modules) byId.get(m.vocab_id).module.push({ id: m.id, name: m.name, courseid: m.course_id });
  const basketKey = Object.fromEntries(BASKETS);
  for (const e of entries) {
    byId.get(e.vocab_id)[basketKey[e.basket]].push({ posid: e.word_id, ...spellingOf(e), pos: e.pos });
  }
  return lists.map((l) => byId.get(l.id));
}

const one = async (conn, id) => (await loadLists(conn, [id]))[0];

async function listVocab(conn) {
  return loadLists(conn);
}

async function createVocab(conn, body) {
  const name = nameOf(body);
  const moduleIds = await moduleIdsOf(conn, body.module);
  const id = await nextId(conn, "vocab", "vl");
  await conn.query("INSERT INTO vocab_lists (`id`, `name`) VALUES (?, ?)", [id, name]);
  await setModules(conn, id, moduleIds);
  return one(conn, id);
}

async function lockList(conn, id) {
  const [rows] = await conn.query("SELECT `id` FROM vocab_lists WHERE `id` = ? FOR UPDATE", [String(id)]);
  if (rows.length === 0) throw notFound(id);
  return rows[0].id;
}

// Only `name` and `module` change, and only when present.
async function updateVocab(conn, id, body) {
  const listId = await lockList(conn, id);
  if (body.name !== undefined) {
    const name = nameOf(body);
    await conn.query("UPDATE vocab_lists SET `name` = ? WHERE `id` = ?", [name, listId]);
  }
  if (body.module !== undefined) await setModules(conn, listId, await moduleIdsOf(conn, body.module));
  return one(conn, listId);
}

// Deleting a list takes its modules and entries; assignments that named it read vocabid null.
async function deleteVocab(conn, id) {
  const [res] = await conn.query("DELETE FROM vocab_lists WHERE `id` = ?", [String(id)]);
  if (res.affectedRows === 0) throw notFound(id);
  return { deleted: String(id) };
}

// Replaces all three baskets from the body; one that is absent becomes []. Entries keep their order and
// duplicates. A body entry's own spelling is ignored; an unknown posid is 400 (R11).
async function updateContents(conn, id, body) {
  const listId = await lockList(conn, id);
  const wanted = [];
  for (const [basket, key] of BASKETS) {
    const items = body[key];
    if (items === undefined || items === null) continue;
    if (!Array.isArray(items)) throw new HttpError(400, BAD);
    items.forEach((it) => {
      if (!isObject(it)) throw new HttpError(400, BAD);
      if (it.pos !== undefined && it.pos !== null && typeof it.pos !== "string") throw new HttpError(400, BAD);
      wanted.push({ basket, posid: String(it.posid), pos: it.pos });
    });
  }
  const ids = [...new Set(wanted.map((w) => w.posid))];
  const known = new Map();
  if (ids.length > 0) {
    const [rows] = await conn.query("SELECT `id`, `pos` FROM words WHERE `id` IN (?)", [ids]);
    for (const r of rows) known.set(r.id, r.pos);
  }
  if (ids.some((x) => !known.has(x))) throw new HttpError(400, BAD);

  await conn.query("DELETE FROM vocab_entries WHERE `vocab_id` = ?", [listId]);
  const ord = {};
  const values = wanted.map((w) => {
    ord[w.basket] = (ord[w.basket] === undefined ? -1 : ord[w.basket]) + 1;
    return [listId, w.basket, ord[w.basket], w.posid, w.pos || known.get(w.posid)];
  });
  if (values.length > 0) {
    await conn.query("INSERT INTO vocab_entries (`vocab_id`, `basket`, `ord`, `word_id`, `pos`) VALUES ?", [values]);
  }
  return one(conn, listId);
}

module.exports = { listVocab, createVocab, updateVocab, deleteVocab, updateContents, loadLists };
