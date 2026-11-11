#!/usr/bin/env node
//
// GC mock backend — a zero-dependency stand-in for the Grammar Cruncher backend API.
//
//   node mock-backend/server.js            start on :3002
//   node mock-backend/server.js --reset    discard data.json and reseed
//   node mock-backend/server.js --port N   listen elsewhere
//   node mock-backend/server.js --host H   bind elsewhere (default 127.0.0.1)
//   node mock-backend/server.js --data F   use another data file (tests use this)
//
// Both apps already point REACT_APP_BASE_API_DEV at http://localhost:3002, so
// nothing needs configuring: start this, then start either app.
//
// URL shape comes from apiParser() in src/utils/httpUtils.js:
//   {BASE}/{version}/{resource}[/{param2}][/{param3}]?hash=...
// The version segment and the hash are accepted and ignored — this is a local
// development fixture, not an auth boundary.
//
// Writes persist to mock-backend/data.json (gitignored) so content authored in
// gc-admin shows up in gc-student. Delete that file, or pass --reset, to start over.

const http = require("http");
const fs = require("fs");
const path = require("path");
const makeSeed = require("./seed");

const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);

// --data keeps tests off the developer's working dataset. Without it a test run
// would overwrite whatever you had authored locally.
const DATA_FILE = path.resolve(flag("--data") || path.join(__dirname, "data.json"));
const PORT = Number(flag("--port")) || 3002;
// Loopback by default: this fixture has no auth, and the apps it backs have none
// either. Pass --host 0.0.0.0 deliberately if you need it off-box.
const HOST = flag("--host") || "127.0.0.1";
const RESET = argv.includes("--reset");

// ── Store ────────────────────────────────────────────────────────────────────

let db;

function load() {
  if (!RESET && fs.existsSync(DATA_FILE)) {
    try {
      db = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      console.log(`[mock-backend] loaded ${path.basename(DATA_FILE)}`);
      return;
    } catch (e) {
      console.warn(`[mock-backend] ${DATA_FILE} unreadable (${e.message}) — reseeding`);
    }
  }
  db = makeSeed();
  save();
  console.log("[mock-backend] seeded fresh dataset");
}

function save() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

// counters hold the NEXT available id, so read then increment.
const nextId = (key, prefix = "") => {
  const n = db.counters[key] || 1;
  db.counters[key] = n + 1;
  return `${prefix}${n}`;
};

// ── Denormalisation ──────────────────────────────────────────────────────────
// Storage keeps foreign keys; the apps expect embedded objects. Everything the
// apps read goes through these.

const moduleById = (id) => db.modules.find((m) => m.id === id) || null;
const sectionById = (id) => db.sections.find((s) => s.id === id) || null;
const courseById = (id) => db.courses.find((c) => c.id === id) || null;

const courseShape = (c) => ({
  id: c.id,
  name: c.name,
  module: db.modules
    .filter((m) => m.courseid === c.id)
    .map((m) => ({ id: m.id, name: m.name, courseid: m.courseid })),
  section: db.sections
    .filter((s) => s.courseid === c.id)
    .map((s) => ({ id: s.id, name: s.name, courseid: s.courseid })),
});

const vocabShape = (v) => ({
  id: v.id,
  name: v.name,
  module: (v.moduleids || [])
    .map(moduleById)
    .filter(Boolean)
    .map((m) => ({ id: m.id, name: m.name, courseid: m.courseid })),
  nounlist: v.nounlist || [],
  verblist: v.verblist || [],
  modifierlist: v.modifierlist || [],
});

// R10: recycle settings are on only when every rule holds; anything else is the
// off form. Whole numbers are JSON integers or strings of decimal digits.
const RECYCLE_KEYS = ["recycle", "recycleorder", "recyclenoun", "recycleverb", "recyclemodifier"];
const RECYCLE_OFF = {
  recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null,
};

function recycleCount(v) {
  if (v === null || v === undefined) return { ok: true, n: null };
  let n;
  if (typeof v === "number" && Number.isInteger(v)) n = v;
  else if (typeof v === "string" && /^[0-9]+$/.test(v)) n = Number(v);
  else return { ok: false };
  return n >= 1 && n <= 50 ? { ok: true, n } : { ok: false };
}

function recycleFields(x) {
  const src = x || {};
  if (!(src.recycle === 1 || src.recycle === true || src.recycle === "1")) return { ...RECYCLE_OFF };
  if (src.recycleorder !== "list" && src.recycleorder !== "shuffle") return { ...RECYCLE_OFF };
  const counts = [src.recyclenoun, src.recycleverb, src.recyclemodifier].map(recycleCount);
  if (counts.some((c) => !c.ok) || counts.every((c) => c.n === null)) return { ...RECYCLE_OFF };
  return {
    recycle: 1,
    recycleorder: src.recycleorder,
    recyclenoun: counts[0].n,
    recycleverb: counts[1].n,
    recyclemodifier: counts[2].n,
  };
}

// Shared by the admin list, the admin detail and the student views.
function assignmentBase(a) {
  const mod = moduleById(a.moduleid);
  const sec = sectionById(a.sectionid);
  const course = courseById((mod && mod.courseid) || (sec && sec.courseid));
  return {
    id: a.id,
    name: a.name,
    type: a.type,
    grade: a.grade,
    published: a.published,
    start: a.start,
    due: a.due,
    vocabid: a.vocabid,
    ...recycleFields(a),
    course: course ? { id: course.id, name: course.name } : null,
    module: mod ? { id: mod.id, name: mod.name } : null,
    section: sec ? { id: sec.id, name: sec.name } : null,
  };
}

const assignmentDetail = (a) => ({
  ...assignmentBase(a),
  directions: a.directions,
  passage: a.passage,
  position: a.position || [],
});

// The student app reads vocab words by `id` (ConstructSentence keys each basket
// button off word.id), but vocab lists store `posid`. Map across, or every
// basket renders with an undefined key and duplicate words collide.
function studentAssignment(a) {
  const detail = assignmentDetail(a);
  const list = a.vocabid ? db.vocab.find((v) => v.id === a.vocabid) : null;
  const project = (items) =>
    (items || []).map((w) => ({ id: w.posid, spelling: w.spelling, pos: w.pos }));

  return {
    ...detail,
    vocab: list
      ? {
          nounlist: project(list.nounlist),
          verblist: project(list.verblist),
          modifierlist: project(list.modifierlist),
        }
      : null,
  };
}

// gc-student must never see unpublished work — that is what makes the admin
// publish toggle meaningful. Seed assignment "103" is unpublished on purpose.
const publishedOnly = (list) => list.filter((a) => Number(a.published) === 1);

// ── Words ────────────────────────────────────────────────────────────────────

const POS_BUCKETS = ["noun", "verb", "modifier", "article", "preposition", "pronoun"];

// GET word/spelling?spelling=X returns POS-keyed buckets, and one spelling can
// have several entries in the same bucket.
function spellingBuckets(spelling) {
  // No prototype: a pos of "constructor" or "__proto__" must not find an inherited member.
  const out = Object.create(null);
  POS_BUCKETS.forEach((p) => (out[p] = []));
  db.words
    .filter((w) => (w.spelling || "").toLowerCase() === String(spelling).toLowerCase())
    .forEach((w) => {
      if (!out[w.pos]) out[w.pos] = [];
      out[w.pos].push(w);
    });
  return out;
}

// ── HTTP plumbing ────────────────────────────────────────────────────────────

function send(res, status, body) {
  const payload = body === undefined ? "" : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

// submissionMSG() in both apps reads data.data.MSG when a write fails.
const fail = (res, status, MSG) => send(res, status, { MSG });

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
      if (raw.length > 5e6) reject(new Error("body too large"));
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error(`invalid JSON body: ${e.message}`));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  // The apps are served from :3000 and :3001; allow any origin so a teammate on
  // a different port is not mysteriously blocked.
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const parsed = new URL(req.url, `http://localhost:${PORT}`);
  const seg = parsed.pathname.split("/").filter(Boolean);
  // Drop the version segment (v1.1 / v1.2) — accepted and ignored.
  if (seg.length && /^v\d/i.test(seg[0])) seg.shift();
  const [resource, p2, p3] = seg;
  const q = parsed.searchParams;

  let body = {};
  if (["POST", "PUT"].includes(req.method)) {
    try {
      body = await readBody(req);
    } catch (e) {
      return fail(res, 400, e.message);
    }
  }

  try {
    const out = await route(req.method, resource, p2, p3, q, body, res);
    if (out !== undefined) send(res, 200, out);
  } catch (e) {
    console.error(`[mock-backend] ${req.method} ${req.url} -> ${e.message}`);
    if (!res.headersSent) fail(res, e.status || 500, e.message);
  }
  console.log(`[mock-backend] ${req.method} ${parsed.pathname} ${res.statusCode}`);
});

const notFound = (msg) => Object.assign(new Error(msg), { status: 404 });

// ── Routes ───────────────────────────────────────────────────────────────────

async function route(method, resource, p2, p3, q, body, res) {
  switch (resource) {
    // ---- dashboard counters (note: the endpoint is "stat", not "stats") ----
    case "stat":
      if (method !== "GET") break;
      return {
        words: db.words.length,
        drafts: db.assignments.filter((a) => Number(a.published) !== 1).length,
        delayedPublishes: db.assignments.filter(
          (a) => Number(a.published) === 1 && a.start && a.start > Date.now()
        ).length,
      };

    // ---- dictionary ----
    case "word": {
      if (method === "GET") {
        if (p2 === "spelling") return spellingBuckets(q.get("spelling") || "");
        return { words: db.words };
      }
      if (method === "POST") {
        const pos = String(p2 || "").toLowerCase();
        if (!POS_BUCKETS.includes(pos)) throw notFound(`unknown part of speech "${p2}"`);
        // posid mirrors id: a vocab list stores the dictionary entry's id under
        // that name, and gc-admin compares `item.posid !== word.id` directly.
        const id = nextId("word");
        const word = { ...body, id, posid: id, pos, link: body.link || [] };
        db.words.push(word);
        save();
        return word;
      }
      if (method === "PUT") {
        // PUT word/{originalPos}/{id} — the OLD pos is in the path, the NEW one
        // in the body, which is how a word gets re-typed.
        const i = db.words.findIndex((w) => w.id === String(p3));
        if (i === -1) throw notFound(`no word with id ${p3}`);
        const { pos, ...rest } = body;
        db.words[i] = {
          ...db.words[i],
          ...rest,
          pos: (pos || db.words[i].pos).toLowerCase(),
        };
        save();
        return db.words[i];
      }
      if (method === "DELETE") {
        const i = db.words.findIndex((w) => w.id === String(p3));
        if (i === -1) throw notFound(`no word with id ${p3}`);
        const [gone] = db.words.splice(i, 1);
        // Keep vocab lists honest rather than leaving dangling references.
        db.vocab.forEach((v) => {
          ["nounlist", "verblist", "modifierlist"].forEach((k) => {
            v[k] = (v[k] || []).filter(
              (w) => w.posid !== gone.id && w.posid !== gone.posid
            );
          });
        });
        save();
        return { deleted: gone.id };
      }
      break;
    }

    // ---- courses / modules / sections ----
    case "course": {
      if (method === "GET") return db.courses.map(courseShape);
      if (method === "POST") {
        const c = { id: nextId("course"), name: body.name };
        db.courses.push(c);
        save();
        return c;
      }
      if (method === "PUT") {
        const c = courseById(String(p2));
        if (!c) throw notFound(`no course ${p2}`);
        if (body.name !== undefined) c.name = body.name;
        save();
        return c;
      }
      if (method === "DELETE") {
        const i = db.courses.findIndex((c) => c.id === String(p2));
        if (i === -1) throw notFound(`no course ${p2}`);
        db.courses.splice(i, 1);
        // Cascade, so the tree cannot be left with orphaned modules/sections.
        db.modules = db.modules.filter((m) => m.courseid !== String(p2));
        db.sections = db.sections.filter((s) => s.courseid !== String(p2));
        save();
        return { deleted: String(p2) };
      }
      break;
    }

    case "module":
    case "section": {
      const coll = resource === "module" ? "modules" : "sections";
      const counter = resource;
      const prefix = resource === "module" ? "m" : "";
      if (method === "GET") return db[coll];
      if (method === "POST") {
        const item = { id: nextId(counter, prefix), name: body.name, courseid: String(body.courseid) };
        db[coll].push(item);
        save();
        return item;
      }
      if (method === "PUT") {
        const item = db[coll].find((x) => x.id === String(p2));
        if (!item) throw notFound(`no ${resource} ${p2}`);
        if (body.name !== undefined) item.name = body.name;
        if (body.courseid !== undefined) item.courseid = String(body.courseid);
        save();
        return item;
      }
      if (method === "DELETE") {
        const i = db[coll].findIndex((x) => x.id === String(p2));
        if (i === -1) throw notFound(`no ${resource} ${p2}`);
        db[coll].splice(i, 1);
        save();
        return { deleted: String(p2) };
      }
      break;
    }

    // ---- vocab list metadata ----
    case "vocab": {
      if (method === "GET") return db.vocab.map(vocabShape);
      if (method === "POST") {
        // AddVocabList reads data.id off this response, then re-GETs the
        // collection and filters by strict equality — so the id must be a
        // string here and a string there.
        const list = {
          id: nextId("vocab", "vl"),
          name: body.name,
          moduleids: moduleIds(body.module),
          nounlist: [],
          verblist: [],
          modifierlist: [],
        };
        db.vocab.push(list);
        save();
        return { id: list.id, ...vocabShape(list) };
      }
      if (method === "PUT") {
        const list = db.vocab.find((v) => v.id === String(p2));
        if (!list) throw notFound(`no vocab list ${p2}`);
        if (body.name !== undefined) list.name = body.name;
        if (body.module !== undefined) list.moduleids = moduleIds(body.module);
        save();
        return vocabShape(list);
      }
      if (method === "DELETE") {
        const i = db.vocab.findIndex((v) => v.id === String(p2));
        if (i === -1) throw notFound(`no vocab list ${p2}`);
        db.vocab.splice(i, 1);
        db.assignments.forEach((a) => {
          if (a.vocabid === String(p2)) a.vocabid = null;
        });
        save();
        return { deleted: String(p2) };
      }
      break;
    }

    // ---- vocab list contents (a DIFFERENT resource from "vocab") ----
    case "vocablist": {
      if (method !== "PUT") break;
      const list = db.vocab.find((v) => v.id === String(p2));
      if (!list) throw notFound(`no vocab list ${p2}`);
      // The client sends only {posid} (plus {pos} for modifiers); re-attach the
      // spelling from the dictionary so the student app has something to render.
      // What arrives as `posid` is the dictionary entry's id (see seed.js). Match
      // on id first, and tolerate a literal posid so older data.json files and
      // hand-written requests still resolve instead of silently vanishing.
      const hydrate = (items, fallbackPos) =>
        (items || [])
          .map((it) => {
            const key = String(it.posid);
            const w = db.words.find((x) => x.id === key) ||
                      db.words.find((x) => x.posid === key);
            if (!w) {
              console.warn(`[mock-backend] vocablist: no dictionary word for posid ${key} — dropping`);
              return null;
            }
            return { posid: w.id, spelling: w.spelling, pos: it.pos || w.pos || fallbackPos };
          })
          .filter(Boolean);
      list.nounlist = hydrate(body.nounlist, "noun");
      list.verblist = hydrate(body.verblist, "verb");
      list.modifierlist = hydrate(body.modifierlist, "modifier");
      save();
      return vocabShape(list);
    }

    // ---- assignments, instructor side ----
    case "assignment-admin": {
      if (method === "GET") {
        if (p2) {
          const a = db.assignments.find((x) => x.id === String(p2));
          if (!a) throw notFound(`no assignment ${p2}`);
          return assignmentDetail(a); // object — EditAssignment reads data directly
        }
        return db.assignments.map(assignmentBase);
      }
      if (method === "POST") {
        const a = { ...normalizeAssignment(body), id: nextId("assignment") };
        db.assignments.push(a);
        save();
        return assignmentDetail(a);
      }
      if (method === "PUT") {
        const i = db.assignments.findIndex((x) => x.id === String(p2));
        if (i === -1) throw notFound(`no assignment ${p2}`);
        const next = normalizeAssignment(body);
        // A body with none of the five recycle keys keeps the stored settings.
        if (!RECYCLE_KEYS.some((k) => Object.prototype.hasOwnProperty.call(body, k))) {
          RECYCLE_KEYS.forEach((k) => delete next[k]);
        }
        db.assignments[i] = { ...db.assignments[i], ...next, id: String(p2) };
        save();
        return assignmentDetail(db.assignments[i]);
      }
      if (method === "DELETE") {
        const i = db.assignments.findIndex((x) => x.id === String(p2));
        if (i === -1) throw notFound(`no assignment ${p2}`);
        db.assignments.splice(i, 1);
        save();
        return { deleted: String(p2) };
      }
      break;
    }

    // ---- assignments, student side (published only) ----
    case "assignment-student": {
      if (method !== "GET") break;
      if (p2) {
        const a = db.assignments.find((x) => x.id === String(p2));
        if (!a || Number(a.published) !== 1) return []; // getAssignment reads data[0]
        return [studentAssignment(a)]; // ARRAY — the student app unwraps res.data[0]
      }
      return publishedOnly(db.assignments).map(assignmentBase);
    }

    case "assignment-section": {
      if (method !== "GET") break;
      return publishedOnly(db.assignments)
        .filter((a) => a.sectionid === String(p2))
        .map(assignmentBase);
    }

    default:
      throw notFound(`unknown resource "${resource}"`);
  }

  throw Object.assign(new Error(`${method} not supported for "${resource}"`), { status: 405 });
}

// Accepts either [{moduleid}] (what AddVocabList sends) or [{id}] (what the edit
// path sends) — being liberal here avoids a whole class of silent no-ops.
const moduleIds = (module) =>
  (module || []).map((m) => String(m.moduleid !== undefined ? m.moduleid : m.id)).filter(Boolean);

function normalizeAssignment(body) {
  return {
    name: body.name,
    moduleid: body.moduleid !== undefined ? String(body.moduleid) : undefined,
    sectionid: body.sectionid !== undefined ? String(body.sectionid) : undefined,
    grade: body.grade,
    type: body.type,
    published: Number(body.published) ? 1 : 0,
    start: body.start != null ? Number(body.start) : null,
    due: body.due != null ? Number(body.due) : null,
    vocabid: body.vocabid != null ? String(body.vocabid) : null,
    passage: body.passage != null ? body.passage : null,
    directions: body.directions,
    position: (body.position || []).map((p) => ({
      description: p.description || "",
      punctuation: p.punctuation || "none",
      mapping: p.mapping || "",
    })),
    ...recycleFields(body),
  };
}

// ── Boot ─────────────────────────────────────────────────────────────────────

load();
server.listen(PORT, HOST, () => {
  console.log(`[mock-backend] listening on http://${HOST}:${PORT}`);
  console.log(`[mock-backend] data file: ${DATA_FILE}`);
  const blank = db.assignments.filter((a) =>
    (a.position || []).some((p) => !["WHO", "WHAT", "WHERE", "WHEN", "HOW", "WHY"].includes(p.mapping))
  );
  if (blank.length) {
    console.warn(
      `[mock-backend] NOTE: ${blank.length} assignment(s) have a position with a blank/invalid ` +
        `mapping — those positions are silently dropped from the student ECS export.`
    );
  }
});
