"use strict";

// Generated admin writes and the contract GETs, for test/differential (plan.md A8; R8, R22, R29). Not a test file:
// no script runs test/support by itself.
//
//   opsArb               fast-check arbitrary: up to 30 abstract ops. An op names its references as indices
//                        (fc.nat), resolved against the live model when it runs, so every op stays valid however
//                        fast-check shrinks the list.
//   new Model(data)      what exists right now, from a dataset in the mock's data.json format. It is kept up to
//                        date from the reference's (the mock's) responses.
//   resolve(op, model)   { method, path, body } for one op, or null when it has nothing to act on (a PUT with no
//                        rows yet). Only VALID admin writes come out (plan.md A8):
//                          - every reference is to a row that exists now (deliberate difference 1);
//                          - every field of deliberate difference 4 is always sent: an assignment's name, type,
//                            grade and directions, and a course's, module's, section's or vocab list's name;
//                          - no PUT word renames a word that is on a vocab list (difference 2): it sends the
//                            current spelling;
//                          - no body carries an id or a posid (difference 5);
//                          - a vocab list never names a module twice (difference 6);
//                          - text is fc.string({ unit: "grapheme" }), well inside P12's limits (difference 6),
//                            and every text field is a string (difference 8, P11);
//                          - start and due are whole numbers far from now, or null, so `stat` agrees however long
//                            a run takes (difference 8).
//   model.apply(req, res) records what the reference did.
//   readContract(call)    `call` is (method, target, body) => { status, body, text }. The contract GET list, every path derived from what that server itself returns:
//                          stat, word, word/spelling for every spelling plus "" and a miss, course, module,
//                          section, vocab, assignment-admin (list and each id), assignment-student (list, each
//                          assignment's id, and a miss), assignment-section for each section that exists, and
//                          P25's odd routes (GET word/foo, GET course/5). Returns [{ path, status, body }].
//   sameContract(ref, got, label)  reads the list from `ref`, asks `got` for the same paths, and asserts each
//                        { status, body } with assert.deepStrictEqual: array order counts, key order doesn't (R8).
//
// assignment-section is read only for sections that exist. After a section is deleted the mock still lists its
// assignments under GET assignment-section/<deleted id> (it keeps the dangling sectionid), while gc-api's
// ON DELETE SET NULL gives []. R6, as D-4 decided, says an assignment reads a deleted section "as null or omit[s]
// it"; gc-api omitting it is that. The plan's list reads "assignment-section for each section", the sections that
// exist, and no client can ask for a section it can't list. Nothing else is narrowed.

const assert = require("node:assert");
const fc = require("fast-check");

const POS = ["noun", "verb", "modifier", "article", "preposition", "pronoun"];
const MODIFIER_POS = ["modifier", "article", "preposition", "pronoun", "Time", "Space", "Manner"];
const MAPPINGS = ["WHO", "WHAT", "WHERE", "WHEN", "HOW", "WHY", ""];
const PUNCTUATION = ["none", "period", "comma", "question", "exclamation"];
const BASKETS = ["nounlist", "verblist", "modifierlist"];
const RECYCLE_KEYS = ["recycle", "recycleorder", "recyclenoun", "recycleverb", "recyclemodifier"];

// A spelling no generated text can equal: longer than any generated one, and plain ASCII.
const MISS_SPELLING = "zz-no-such-spelling-in-any-run";
const MISS_ID = "x-miss";

const NOW = Date.now();
const YEAR = 365 * 24 * 60 * 60 * 1000;

// ---- the generator ------------------------------------------------------------------------------------------

// Graphemes, so no lone surrogate (MySQL refuses them). Short, so even many-code-point graphemes stay far inside
// P12's 255 characters.
const text = (maxLength = 12) => fc.string({ unit: "grapheme", maxLength });

const millis = fc.oneof(
  { weight: 1, arbitrary: fc.constant(null) },
  { weight: 2, arbitrary: fc.integer({ min: 0, max: NOW - YEAR }) },
  { weight: 2, arbitrary: fc.integer({ min: NOW + YEAR, max: NOW + 50 * YEAR }) }
);

const wordBody = fc.record(
  {
    spelling: text(16),
    definition: text(),
    gender: fc.constantFrom("masculine", "feminine", "neuter"),
    weak: fc.constantFrom(0, 1),
    auxiliary: fc.constantFrom(0, 1),
    tmp: fc.constantFrom("Time", "Space", "Manner"),
    form: fc.array(text(8), { maxLength: 2 }),
    link: fc.array(text(8), { maxLength: 2 }),
  },
  { requiredKeys: ["spelling", "definition"] }
);

// A reference on an assignment: absent, null, or a row that exists.
const ref = fc.oneof(fc.constant("omit"), fc.constant("null"), fc.nat());

const count = fc.oneof(
  { weight: 4, arbitrary: fc.integer({ min: 1, max: 50 }) },
  { weight: 2, arbitrary: fc.constant(null) },
  { weight: 1, arbitrary: fc.integer({ min: 1, max: 50 }).map(String) },
  { weight: 1, arbitrary: fc.constantFrom(0, 51) }
);

const recycleArb = fc.record({
  recycle: fc.constantFrom(0, 1, 1, "1"),
  recycleorder: fc.constantFrom("list", "shuffle", "list", null),
  recyclenoun: count,
  recycleverb: count,
  recyclemodifier: count,
});

const assignmentFields = fc.record({
  name: text(20),
  type: fc.constantFrom("vocab list", "passage", "free form"),
  grade: fc.constantFrom("assessment", "practice"),
  published: fc.constantFrom(0, 1),
  start: millis,
  due: millis,
  module: ref,
  section: ref,
  vocab: ref,
  recycle: recycleArb,
  directions: fc.oneof(text(40), fc.constant(""), fc.constant(null)),
  passage: fc.oneof(fc.constant(null), text(40), fc.record({ text: text(20), sentences: fc.array(text(10), { maxLength: 2 }) })),
  position: fc.array(
    fc.record({ description: text(20), punctuation: fc.constantFrom(...PUNCTUATION), mapping: fc.constantFrom(...MAPPINGS) }),
    { maxLength: 4 }
  ),
});

const entries = (withPos) =>
  fc.array(withPos ? fc.record({ w: fc.nat(), pos: fc.constantFrom(...MODIFIER_POS) }) : fc.record({ w: fc.nat() }), { maxLength: 4 });

const opArb = fc.oneof(
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("word.post"), pos: fc.constantFrom(...POS), body: wordBody }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("word.put"), w: fc.nat(), pos: fc.constantFrom(...POS), body: wordBody }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("word.delete"), w: fc.nat() }) },

  { weight: 2, arbitrary: fc.record({ kind: fc.constant("course.post"), name: text() }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("course.put"), c: fc.nat(), name: text() }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("course.delete"), c: fc.nat() }) },

  ...["module", "section"].flatMap((kind) => [
    { weight: 2, arbitrary: fc.record({ kind: fc.constant(`${kind}.post`), name: text(), c: fc.nat() }) },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant(`${kind}.put`), x: fc.nat(), name: text(), c: fc.option(fc.nat(), { nil: null }) }) },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant(`${kind}.delete`), x: fc.nat() }) },
  ]),

  { weight: 2, arbitrary: fc.record({ kind: fc.constant("vocab.post"), name: text(), mods: fc.array(fc.nat(), { maxLength: 3 }) }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant("vocab.put"),
      v: fc.nat(),
      name: text(),
      mods: fc.option(fc.array(fc.nat(), { maxLength: 3 }), { nil: null }),
      key: fc.constantFrom("id", "moduleid"),
    }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("vocab.delete"), v: fc.nat() }) },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant("vocablist.put"),
      v: fc.nat(),
      nounlist: entries(false),
      verblist: entries(false),
      modifierlist: entries(true),
      omit: fc.subarray(BASKETS, { maxLength: 1 }),
    }),
  },

  { weight: 3, arbitrary: fc.record({ kind: fc.constant("assignment.post"), fields: assignmentFields }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("assignment.put"), a: fc.nat(), fields: assignmentFields, keepRecycle: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("assignment.delete"), a: fc.nat() }) }
);

// size "max": lengths spread over the whole 0 to 30, not fast-check's small default.
const opsArb = fc.array(opArb, { maxLength: 30, size: "max" });

// ---- the live model -----------------------------------------------------------------------------------------

const pick = (list, n) => list[n % list.length];
const enc = encodeURIComponent;

class Model {
  constructor(data) {
    this.words = data.words.map((w) => ({ id: w.id, pos: w.pos, spelling: w.spelling }));
    this.courses = data.courses.map((c) => c.id);
    this.modules = data.modules.map((m) => ({ id: m.id, courseid: m.courseid }));
    this.sections = data.sections.map((s) => ({ id: s.id, courseid: s.courseid }));
    this.vocab = data.vocab.map((v) => ({
      id: v.id,
      words: BASKETS.flatMap((b) => (v[b] || []).map((e) => String(e.posid))),
    }));
    this.assignments = data.assignments.map((a) => a.id);
  }

  listed(wordId) {
    return this.vocab.some((v) => v.words.includes(wordId));
  }

  apply(req, res) {
    const { op } = req;
    const drop = (list, id) => list.filter((x) => (typeof x === "string" ? x : x.id) !== id);
    switch (op.kind) {
      case "word.post":
        this.words.push({ id: res.id, pos: op.pos, spelling: req.body.spelling });
        break;
      case "word.put": {
        const w = this.words.find((x) => x.id === req.id);
        w.pos = op.pos;
        w.spelling = req.body.spelling;
        break;
      }
      case "word.delete":
        this.words = drop(this.words, req.id);
        for (const v of this.vocab) v.words = v.words.filter((id) => id !== req.id);
        break;
      case "course.post":
        this.courses.push(res.id);
        break;
      case "course.delete":
        this.courses = drop(this.courses, req.id);
        this.modules = this.modules.filter((m) => m.courseid !== req.id);
        this.sections = this.sections.filter((s) => s.courseid !== req.id);
        break;
      case "module.post":
      case "section.post":
        this[op.kind === "module.post" ? "modules" : "sections"].push({ id: res.id, courseid: req.body.courseid });
        break;
      case "module.put":
      case "section.put":
        if (req.body.courseid !== undefined) {
          this[op.kind === "module.put" ? "modules" : "sections"].find((x) => x.id === req.id).courseid = req.body.courseid;
        }
        break;
      case "module.delete":
        this.modules = drop(this.modules, req.id);
        break;
      case "section.delete":
        this.sections = drop(this.sections, req.id);
        break;
      case "vocab.post":
        this.vocab.push({ id: res.id, words: [] });
        break;
      case "vocab.delete":
        this.vocab = drop(this.vocab, req.id);
        break;
      case "vocablist.put":
        this.vocab.find((v) => v.id === req.id).words = BASKETS.flatMap((b) => (req.body[b] || []).map((e) => e.posid));
        break;
      case "assignment.post":
        this.assignments.push(res.id);
        break;
      case "assignment.delete":
        this.assignments = drop(this.assignments, req.id);
        break;
      default:
        break;
    }
  }
}

// ---- resolving an op ----------------------------------------------------------------------------------------

function liveModules(model, picks) {
  if (model.modules.length === 0) return [];
  const out = [];
  for (const n of picks) {
    const m = pick(model.modules, n);
    if (!out.includes(m.id)) out.push(m.id);
  }
  return out;
}

function assignmentBody(model, f, { keepRecycle = false } = {}) {
  const body = {
    name: f.name,
    type: f.type,
    grade: f.grade,
    published: f.published,
    start: f.start,
    due: f.due,
    directions: f.directions,
    passage: f.passage,
    position: f.position,
  };
  const reference = (choice, list, key) => {
    if (choice === "omit") return;
    if (choice === "null" || list.length === 0) body[key] = null;
    else body[key] = pick(list, choice);
  };
  reference(f.module, model.modules.map((m) => m.id), "moduleid");
  reference(f.section, model.sections.map((s) => s.id), "sectionid");
  reference(f.vocab, model.vocab.map((v) => v.id), "vocabid");
  if (!keepRecycle) for (const key of RECYCLE_KEYS) body[key] = f.recycle[key];
  return body;
}

function resolve(op, model) {
  const at = (method, path, body, id) => ({ op, method, path, body, id });
  switch (op.kind) {
    case "word.post":
      return at("POST", `/word/${op.pos}`, { ...op.body });
    case "word.put": {
      if (model.words.length === 0) return null;
      const w = pick(model.words, op.w);
      const body = { ...op.body, pos: op.pos };
      if (model.listed(w.id)) body.spelling = w.spelling; // no rename while on a list (difference 2)
      return at("PUT", `/word/${enc(w.pos)}/${enc(w.id)}`, body, w.id);
    }
    case "word.delete": {
      if (model.words.length === 0) return null;
      const w = pick(model.words, op.w);
      return at("DELETE", `/word/${enc(w.pos)}/${enc(w.id)}`, undefined, w.id);
    }
    case "course.post":
      return at("POST", "/course", { name: op.name });
    case "course.put":
    case "course.delete": {
      if (model.courses.length === 0) return null;
      const id = pick(model.courses, op.c);
      return op.kind === "course.put" ? at("PUT", `/course/${enc(id)}`, { name: op.name }, id) : at("DELETE", `/course/${enc(id)}`, undefined, id);
    }
    case "module.post":
    case "section.post": {
      if (model.courses.length === 0) return null;
      const resource = op.kind.split(".")[0];
      return at("POST", `/${resource}`, { name: op.name, courseid: pick(model.courses, op.c) });
    }
    case "module.put":
    case "section.put":
    case "module.delete":
    case "section.delete": {
      const [resource, verb] = op.kind.split(".");
      const list = resource === "module" ? model.modules : model.sections;
      if (list.length === 0) return null;
      const id = pick(list, op.x).id;
      if (verb === "delete") return at("DELETE", `/${resource}/${enc(id)}`, undefined, id);
      const body = { name: op.name };
      if (op.c !== null && model.courses.length > 0) body.courseid = pick(model.courses, op.c);
      return at("PUT", `/${resource}/${enc(id)}`, body, id);
    }
    case "vocab.post":
      return at("POST", "/vocab", { name: op.name, module: liveModules(model, op.mods).map((moduleid) => ({ moduleid })) });
    case "vocab.put":
    case "vocab.delete": {
      if (model.vocab.length === 0) return null;
      const id = pick(model.vocab, op.v).id;
      if (op.kind === "vocab.delete") return at("DELETE", `/vocab/${enc(id)}`, undefined, id);
      const body = { name: op.name };
      if (op.mods !== null) body.module = liveModules(model, op.mods).map((m) => ({ [op.key]: m }));
      return at("PUT", `/vocab/${enc(id)}`, body, id);
    }
    case "vocablist.put": {
      if (model.vocab.length === 0) return null;
      const id = pick(model.vocab, op.v).id;
      const body = {};
      for (const basket of BASKETS) {
        if (op.omit.includes(basket)) continue; // an absent basket clears it
        body[basket] =
          model.words.length === 0
            ? []
            : op[basket].map((e) => (e.pos === undefined ? { posid: pick(model.words, e.w).id } : { posid: pick(model.words, e.w).id, pos: e.pos }));
      }
      return at("PUT", `/vocablist/${enc(id)}`, body, id);
    }
    case "assignment.post":
      return at("POST", "/assignment-admin", assignmentBody(model, op.fields));
    case "assignment.put":
    case "assignment.delete": {
      if (model.assignments.length === 0) return null;
      const id = pick(model.assignments, op.a);
      if (op.kind === "assignment.delete") return at("DELETE", `/assignment-admin/${enc(id)}`, undefined, id);
      return at("PUT", `/assignment-admin/${enc(id)}`, assignmentBody(model, op.fields, { keepRecycle: op.keepRecycle }), id);
    }
    default:
      throw new Error(`unknown op ${op.kind}`);
  }
}

const describeReq = (req) => `${req.method} ${req.path}${req.body === undefined ? "" : ` ${JSON.stringify(req.body)}`}`;

// ---- the contract GETs --------------------------------------------------------------------------------------

async function contractPaths(call) {
  const body = async (path) => {
    const res = await call("GET", path);
    assert.strictEqual(res.status, 200, `GET ${path} answered ${res.status} ${res.text}`);
    return res.body;
  };
  const words = (await body("/word")).words;
  const assignments = await body("/assignment-admin");
  const sections = await body("/section");
  assert.ok(Array.isArray(words) && Array.isArray(assignments) && Array.isArray(sections), "word.words, assignment-admin and section are arrays");

  const spellings = [...new Set(words.filter((w) => typeof w.spelling === "string").map((w) => w.spelling))];
  return [
    "/stat",
    "/word",
    "/word/foo",
    ...spellings.map((s) => `/word/spelling?spelling=${enc(s)}`),
    "/word/spelling?spelling=",
    `/word/spelling?spelling=${enc(MISS_SPELLING)}`,
    "/course",
    "/course/5",
    "/module",
    "/section",
    "/vocab",
    "/assignment-admin",
    ...assignments.map((a) => `/assignment-admin/${enc(a.id)}`),
    "/assignment-student",
    ...assignments.map((a) => `/assignment-student/${enc(a.id)}`),
    `/assignment-student/${MISS_ID}`,
    // Live sections only: see the header.
    ...sections.map((s) => `/assignment-section/${enc(s.id)}`),
  ];
}

async function inBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

async function readContract(call, paths) {
  const list = paths || (await contractPaths(call));
  return inBatches(list, 4, async (path) => {
    const res = await call("GET", path);
    return { path, status: res.status, body: res.body };
  });
}

async function sameContract(ref, got, label = "") {
  const want = await readContract(ref);
  const seen = await readContract(got, want.map((r) => r.path));
  for (let i = 0; i < want.length; i++) {
    assert.strictEqual(want[i].status, 200, `the reference answered GET ${want[i].path} with ${want[i].status}`);
    assert.deepStrictEqual(
      { status: seen[i].status, body: seen[i].body },
      { status: want[i].status, body: want[i].body },
      `${label}GET ${want[i].path} differs`
    );
  }
  return want;
}

module.exports = {
  MISS_ID,
  MISS_SPELLING,
  Model,
  contractPaths,
  describeReq,
  opsArb,
  readContract,
  resolve,
  sameContract,
};
