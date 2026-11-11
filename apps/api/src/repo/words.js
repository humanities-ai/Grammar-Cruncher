"use strict";

// The dictionary and stat (plan.md A4; the mock's "dictionary" routes, P11, P12, P25, P26). A word is a row
// with its searchable fields as columns and every other field the form sent in `data`. Each function takes a
// connection first.

const { HttpError } = require("../errors");
const { nextId } = require("./ids");

const POS_BUCKETS = ["noun", "verb", "modifier", "article", "preposition", "pronoun"];
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const notFound = (id) => new HttpError(404, `no word with id ${id}`);

// P11: a column that holds text takes a string, null or nothing.
function checkText(value) {
  if (value !== undefined && value !== null && typeof value !== "string") {
    throw new HttpError(400, "That request could not be saved.");
  }
}

// The body's fields that live in `data`: not id, posid, pos or spelling, which are columns or derived.
function fields(body) {
  const out = { ...body };
  for (const key of ["id", "posid", "pos", "spelling"]) delete out[key];
  return out;
}

const parseData =(raw) => (typeof raw === "string" ? JSON.parse(raw) : raw || {});

// { ...data, id, posid: id, pos, spelling }, with spelling left out unless the column holds one (P26: a null
// sent is kept in data and reads back as null).
function wordOf(row) {
  const out = { ...parseData(row.data), id: row.id, posid: row.id, pos: row.pos };
  if (row.spelling !== null) out.spelling = row.spelling;
  return out;
}

const lower = (spelling) => (typeof spelling === "string" ? spelling.toLowerCase() : "");

async function listWords(conn) {
  const [rows] = await conn.query("SELECT `id`, `pos`, `spelling`, `data` FROM words ORDER BY `seq`");
  return { words: rows.map(wordOf) };
}

// Exactly the six buckets, plus any other pos a PUT gave a word, as the mock.
async function spellingBuckets(conn, spelling) {
  // No prototype: a pos of "constructor" or "__proto__" must not find an inherited member.
  const out = Object.create(null);
  POS_BUCKETS.forEach((p) => (out[p] = []));
  const [rows] = await conn.query(
    "SELECT `id`, `pos`, `spelling`, `data` FROM words WHERE `spelling_lc` = ? ORDER BY `seq`",
    [String(spelling).toLowerCase()]
  );
  for (const row of rows) {
    if (!out[row.pos]) out[row.pos] = [];
    out[row.pos].push(wordOf(row));
  }
  return out;
}

async function createWord(conn, rawPos, body) {
  const pos = String(rawPos || "").toLowerCase();
  if (!POS_BUCKETS.includes(pos)) throw new HttpError(404, `unknown part of speech "${rawPos}"`);
  checkText(body.spelling);
  const id = await nextId(conn, "word");
  const { spelling } = body;
  const data = { ...fields(body), link: body.link || [] };
  if (spelling === null) data.spelling = null;
  const column = typeof spelling === "string" ? spelling : null;
  await conn.query("INSERT INTO words (`id`, `pos`, `spelling`, `spelling_lc`, `data`) VALUES (?, ?, ?, ?, ?)", [
    id,
    pos,
    column,
    lower(column),
    JSON.stringify(data),
  ]);
  return wordOf({ id, pos, spelling: column, data });
}

// The path's id alone finds the row; a body id, posid or originalPos changes nothing.
async function updateWord(conn, id, body) {
  const [rows] = await conn.query("SELECT `id`, `pos`, `spelling`, `data` FROM words WHERE `id` = ? FOR UPDATE", [String(id)]);
  if (rows.length === 0) throw notFound(id);
  checkText(body.spelling);
  checkText(body.pos);
  const row = rows[0];
  const { pos, spelling } = body;
  const data = { ...parseData(row.data), ...fields(body) };
  let column = row.spelling;
  if (has(body, "spelling")) {
    column = spelling === null ? null : spelling;
    if (spelling === null) data.spelling = null;
    else delete data.spelling;
  }
  const next = { id: row.id, pos: (pos || row.pos).toLowerCase(), spelling: column, data };
  await conn.query("UPDATE words SET `pos` = ?, `spelling` = ?, `spelling_lc` = ?, `data` = ? WHERE `id` = ?", [
    next.pos,
    column,
    lower(column),
    JSON.stringify(data),
    next.id,
  ]);
  return wordOf(next);
}

// Vocab entries go with the word through their foreign key.
async function deleteWord(conn, id) {
  const [res] = await conn.query("DELETE FROM words WHERE `id` = ?", [String(id)]);
  if (res.affectedRows === 0) throw notFound(id);
  return { deleted: String(id) };
}

async function stat(conn, now = Date.now()) {
  const [[words]] = await conn.query("SELECT COUNT(*) AS n FROM words");
  const [[drafts]] = await conn.query("SELECT COUNT(*) AS n FROM assignments WHERE `published` <> 1");
  const [[delayed]] = await conn.query(
    "SELECT COUNT(*) AS n FROM assignments WHERE `published` = 1 AND `start` IS NOT NULL AND `start` > ?",
    [now]
  );
  return { words: Number(words.n), drafts: Number(drafts.n), delayedPublishes: Number(delayed.n) };
}

module.exports = { listWords, spellingBuckets, createWord, updateWord, deleteWord, stat, POS_BUCKETS };
