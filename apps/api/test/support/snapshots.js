"use strict";

// Snapshots for test/db/snapshot.test.js (plan.md A7). A8's differential snapshot test can reuse them. Not a
// test file: no script runs test/support by itself.
//
// A snapshot here is in **canonical form**: each section is exactly what the matching GET returns once the
// snapshot is imported (design.md, "Snapshot format"), so import followed by export must give it back unchanged
// (R22), and so must the GETs:
//   word.words      GET word's entries: { ...data, id, posid: id, pos, spelling }. spelling is a string, null, or
//                   absent (P26).
//   course          GET course: { id, name, module: [...], section: [...] }, the embedded lists being the
//                   top-level module and section rows of that course, in their order.
//   module, section GET module / GET section: { id, name, courseid }.
//   vocab           GET vocab: { id, name, module: [{ id, name, courseid }], nounlist, verblist, modifierlist },
//                   entries { posid, spelling, pos } with the word's current spelling (absent or null as the word's).
//   assignments     GET assignment-admin/{id} for each, in order. course is the module's course, else the
//                   section's (shape.js), as { id, name }.
//   counters        { name: next } as numbers. Each is at least the highest numeric id suffix of its type plus 1.
//
//   baseSnapshot()        a small valid snapshot: three words, one of each other type, all linked
//   snapshotArb           fast-check arbitrary of valid canonical snapshots, ids in file order not id order
//   clone(x)              a deep copy
//   FORMAT                "gc-snapshot/1"

const fc = require("fast-check");

const FORMAT = "gc-snapshot/1";
const clone = (x) => JSON.parse(JSON.stringify(x));
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

const RECYCLE_OFF = { recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null };

function baseSnapshot() {
  const m1 = { id: "m1", name: "Modul 1: Nomen", courseid: "1" };
  const s1 = { id: "1", name: "T600", courseid: "1" };
  return clone({
    format: FORMAT,
    word: {
      words: [
        { id: "1", posid: "1", pos: "noun", spelling: "Kind", definition: "child", gender: "neuter", weak: 0, form: [], link: [] },
        { id: "2", posid: "2", pos: "verb", spelling: "gehen", definition: "to go", auxiliary: 1, form: [], link: [] },
        { id: "goodword", posid: "goodword", pos: "modifier", spelling: "heute", definition: "today", tmp: "Time", link: [] },
      ],
    },
    course: [{ id: "1", name: "GER2340", module: [m1], section: [s1] }],
    module: [m1],
    section: [s1],
    vocab: [
      {
        id: "vl1",
        name: "Alltag",
        module: [m1],
        nounlist: [{ posid: "1", spelling: "Kind", pos: "noun" }],
        verblist: [{ posid: "2", spelling: "gehen", pos: "verb" }],
        modifierlist: [{ posid: "goodword", spelling: "heute", pos: "Time" }],
      },
    ],
    assignments: [
      {
        id: "1",
        name: "Mein Alltag",
        type: "vocab list",
        grade: "practice",
        published: 1,
        start: 1767225600000,
        due: null,
        vocabid: "vl1",
        ...RECYCLE_OFF,
        course: { id: "1", name: "GER2340" },
        module: { id: "m1", name: "Modul 1: Nomen" },
        section: { id: "1", name: "T600" },
        directions: "Bilde einen Satz.",
        passage: null,
        position: [
          { description: "Subjekt (Wer?)", punctuation: "none", mapping: "WHO" },
          { description: "Verb (Was?)", punctuation: "period", mapping: "WHAT" },
        ],
      },
    ],
    counters: { word: 3, course: 2, module: 2, section: 2, vocab: 2, assignment: 2 },
  });
}

// ---- the generator ------------------------------------------------------------------------------------------

const POS = ["noun", "verb", "modifier", "article", "preposition", "pronoun"];
const ENTRY_POS = [...POS, "Time", "Space", "Manner", "Reason"];
const MAPPINGS = ["WHO", "WHAT", "WHERE", "WHEN", "HOW", "WHY", ""];
const PUNCTUATION = ["none", "period", "comma", "question", "exclamation"];

// Graphemes, so no lone surrogate (MySQL refuses them). Short enough that even many-code-point graphemes stay
// inside P12's 255 characters.
const text = (maxLength = 12) => fc.string({ unit: "grapheme", maxLength });
const textOrNull = (maxLength) => fc.option(text(maxLength), { nil: null });
const unique = (record, max) => fc.uniqueArray(record, { selector: (r) => r.n, maxLength: max });
const pick = (list, i) => list[i % list.length];

const wordArb = fc.record({
  n: fc.integer({ min: 1, max: 400 }),
  pos: fc.constantFrom(...POS),
  // undefined: the key is absent.
  spelling: fc.oneof(
    { weight: 6, arbitrary: text(16) },
    { weight: 1, arbitrary: fc.constant(null) },
    { weight: 1, arbitrary: fc.constant(undefined) }
  ),
  data: fc.record(
    {
      definition: text(),
      gender: fc.constantFrom("masculine", "feminine", "neuter"),
      weak: fc.constantFrom(0, 1),
      auxiliary: fc.constantFrom(0, 1),
      tmp: fc.constantFrom("Time", "Space", "Manner"),
      form: fc.array(text(8), { maxLength: 2 }),
      link: fc.array(text(8), { maxLength: 2 }),
    },
    { requiredKeys: ["link"] }
  ),
});

const entriesArb = fc.array(fc.record({ word: fc.nat(), pos: fc.constantFrom(...ENTRY_POS) }), { maxLength: 4 });

const recycleArb = fc.oneof(
  fc.constant(RECYCLE_OFF),
  fc
    .record({
      recycleorder: fc.constantFrom("list", "shuffle"),
      recyclenoun: fc.option(fc.integer({ min: 1, max: 50 }), { nil: null }),
      recycleverb: fc.option(fc.integer({ min: 1, max: 50 }), { nil: null }),
      recyclemodifier: fc.option(fc.integer({ min: 1, max: 50 }), { nil: null }),
    })
    .map((r) => ({ recycle: 1, ...r, recyclenoun: r.recyclenoun === null && r.recycleverb === null && r.recyclemodifier === null ? 4 : r.recyclenoun }))
);

const millis = fc.option(fc.integer({ min: 0, max: 4102444800000 }), { nil: null });

const rawArb = fc.record({
  words: unique(wordArb, 8),
  courses: unique(fc.record({ n: fc.integer({ min: 1, max: 60 }), name: textOrNull() }), 3),
  modules: unique(fc.record({ n: fc.integer({ min: 1, max: 80 }), name: textOrNull(), course: fc.nat() }), 4),
  sections: unique(fc.record({ n: fc.integer({ min: 1, max: 80 }), name: textOrNull(), course: fc.nat() }), 4),
  vocab: unique(
    fc.record({
      n: fc.integer({ min: 1, max: 40 }),
      name: textOrNull(),
      modules: fc.array(fc.nat(), { maxLength: 3 }),
      nounlist: entriesArb,
      verblist: entriesArb,
      modifierlist: entriesArb,
    }),
    3
  ),
  assignments: unique(
    fc.record({
      n: fc.integer({ min: 1, max: 400 }),
      name: textOrNull(20),
      type: fc.option(fc.oneof(fc.constantFrom("vocab list", "passage", "free form"), text(10)), { nil: null }),
      grade: fc.option(fc.oneof(fc.constantFrom("assessment", "practice"), text(10)), { nil: null }),
      published: fc.constantFrom(0, 1),
      start: millis,
      due: millis,
      vocab: fc.option(fc.nat(), { nil: null }),
      module: fc.option(fc.nat(), { nil: null }),
      section: fc.option(fc.nat(), { nil: null }),
      recycle: recycleArb,
      directions: fc.oneof(text(40), fc.constant(""), fc.constant(null)),
      passage: fc.oneof(fc.constant(null), text(40), fc.record({ text: text(20), sentences: fc.array(text(10), { maxLength: 2 }) })),
      position: fc.array(
        fc.record({ description: text(20), punctuation: fc.constantFrom(...PUNCTUATION), mapping: fc.constantFrom(...MAPPINGS) }),
        { maxLength: 4 }
      ),
    }),
    4
  ),
  slack: fc.record({
    word: fc.nat(30),
    course: fc.nat(30),
    module: fc.nat(30),
    section: fc.nat(30),
    vocab: fc.nat(30),
    assignment: fc.nat(30),
  }),
  // Names no id type uses: kept as given. posid stays above every word id, so it reads the same however an
  // implementation treats it.
  extra: fc.record({ posid: fc.integer({ min: 401, max: 5000 }), legacy: fc.integer({ min: 1, max: 5000 }) }, { requiredKeys: [] }),
});

const suffix = (id) => {
  const m = /(\d+)$/.exec(id);
  return m ? Number(m[1]) : 0;
};
const highest = (rows) => rows.reduce((top, r) => Math.max(top, suffix(r.id)), 0);
const child = (m) => ({ id: m.id, name: m.name, courseid: m.courseid });

function build(raw) {
  const words = raw.words.map(({ n, pos, spelling, data }) => {
    const id = String(n);
    const w = { ...data, id, posid: id, pos };
    if (spelling !== undefined) w.spelling = spelling;
    return w;
  });
  const courses = raw.courses.map((c) => ({ id: String(c.n), name: c.name }));
  const modules = courses.length === 0 ? [] : raw.modules.map((m) => ({ id: `m${m.n}`, name: m.name, courseid: pick(courses, m.course).id }));
  const sections = courses.length === 0 ? [] : raw.sections.map((s) => ({ id: String(s.n), name: s.name, courseid: pick(courses, s.course).id }));

  const entries = (items) =>
    words.length === 0
      ? []
      : items.map((it) => {
          const w = pick(words, it.word);
          const e = { posid: w.id, pos: it.pos };
          if (has(w, "spelling")) e.spelling = w.spelling;
          return e;
        });
  const vocab = raw.vocab.map((v) => {
    const mods = [];
    if (modules.length > 0) {
      for (const i of v.modules) {
        const m = pick(modules, i);
        if (!mods.includes(m)) mods.push(m);
      }
    }
    return {
      id: `vl${v.n}`,
      name: v.name,
      module: mods.map(child),
      nounlist: entries(v.nounlist),
      verblist: entries(v.verblist),
      modifierlist: entries(v.modifierlist),
    };
  });

  const assignments = raw.assignments.map((a) => {
    const mod = a.module !== null && modules.length > 0 ? pick(modules, a.module) : null;
    const sec = a.section !== null && sections.length > 0 ? pick(sections, a.section) : null;
    const courseId = (mod && mod.courseid) || (sec && sec.courseid);
    const course = courseId ? courses.find((c) => c.id === courseId) : null;
    return {
      id: String(a.n),
      name: a.name,
      type: a.type,
      grade: a.grade,
      published: a.published,
      start: a.start,
      due: a.due,
      vocabid: a.vocab !== null && vocab.length > 0 ? pick(vocab, a.vocab).id : null,
      ...a.recycle,
      course: course ? { id: course.id, name: course.name } : null,
      module: mod ? { id: mod.id, name: mod.name } : null,
      section: sec ? { id: sec.id, name: sec.name } : null,
      directions: a.directions,
      passage: a.passage,
      position: a.position,
    };
  });

  const counters = {
    word: highest(words) + 1 + raw.slack.word,
    course: highest(courses) + 1 + raw.slack.course,
    module: highest(modules) + 1 + raw.slack.module,
    section: highest(sections) + 1 + raw.slack.section,
    vocab: highest(vocab) + 1 + raw.slack.vocab,
    assignment: highest(assignments) + 1 + raw.slack.assignment,
    ...raw.extra,
  };

  // Through JSON: fast-check may build null-prototype records, which deepStrictEqual tells apart from parsed JSON.
  return clone({
    format: FORMAT,
    word: { words },
    course: courses.map((c) => ({
      id: c.id,
      name: c.name,
      module: modules.filter((m) => m.courseid === c.id).map(child),
      section: sections.filter((s) => s.courseid === c.id).map(child),
    })),
    module: modules.map(child),
    section: sections.map(child),
    vocab,
    assignments,
    counters,
  });
}

const snapshotArb = rawArb.map(build);

module.exports = { FORMAT, RECYCLE_OFF, baseSnapshot, clone, snapshotArb };
