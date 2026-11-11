"use strict";

// Shape functions (docs/specs/gc-api R1, R3, R5, R31's shape side; task A2). Expected values are
// what apps/admin/mock-backend/server.js:77-178 outputs for the same rows.
//
// Signature pinned here: each takes the row, then `rows`, an object holding what the mock read from
// its global `db`, under the same names and with the same row fields:
//   courseShape(course, { modules, sections })
//   vocabShape(list, { modules })
//   assignmentBase(a, { courses, modules, sections })
//   assignmentDetail(a, { courses, modules, sections })
//   studentAssignment(a, { courses, modules, sections, vocab })

const { test, describe } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const MODULE = path.join(__dirname, "..", "..", "src", "shape.js");

function loadShape() {
  assert.ok(fs.existsSync(MODULE), "apps/api/src/shape.js must exist (plan.md A2)");
  return require(MODULE);
}

const OFF = { recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null };

// Synthetic rows. Ids "10" and "2" are in row order, not sorted: a sort would swap them (R31).
const rows = () => ({
  courses: [
    { id: "10", name: "Kurs Zehn" },
    { id: "2", name: "Kurs Zwei" },
    { id: "1", name: "Kurs Eins" },
  ],
  modules: [
    { id: "m10", name: "Modul Zehn", courseid: "2" },
    { id: "m2", name: "Modul Zwei", courseid: "2" },
    { id: "m3", name: "Modul Drei", courseid: "10" },
  ],
  sections: [
    { id: "30", name: "Gruppe Dreißig", courseid: "1" },
    { id: "4", name: "Gruppe Vier", courseid: "1" },
    { id: "5", name: "Gruppe Fünf", courseid: "2" },
  ],
  vocab: [
    {
      id: "vl1",
      name: "Liste",
      moduleids: ["m3", "m10"],
      nounlist: [
        { posid: "12", spelling: "Hund", pos: "noun" },
        { posid: "3", spelling: "Kind", pos: "noun" },
      ],
      verblist: [{ posid: "15", spelling: "lesen", pos: "verb" }],
      modifierlist: [
        { posid: "40", spelling: "schön", pos: "modifier" },
        { posid: "41", spelling: "der", pos: "article" },
      ],
    },
  ],
});

const assignment = (extra) => ({
  id: "105",
  name: "Übung",
  type: "vocab list",
  grade: "practice",
  published: 1,
  start: 1700000000000,
  due: null,
  vocabid: "vl1",
  moduleid: "m2",
  sectionid: "5",
  directions: "Bilden Sie einen Satz.",
  passage: null,
  position: [
    { description: "Subjekt (Wer?)", punctuation: "none", mapping: "WHO" },
    { description: "Verb (Was?)", punctuation: "period", mapping: "" },
  ],
  ...OFF,
  ...extra,
});

const BASE_105 = {
  id: "105",
  name: "Übung",
  type: "vocab list",
  grade: "practice",
  published: 1,
  start: 1700000000000,
  due: null,
  vocabid: "vl1",
  ...OFF,
  course: { id: "2", name: "Kurs Zwei" },
  module: { id: "m2", name: "Modul Zwei" },
  section: { id: "5", name: "Gruppe Fünf" },
};

const DETAIL_105 = {
  ...BASE_105,
  directions: "Bilden Sie einen Satz.",
  passage: null,
  position: [
    { description: "Subjekt (Wer?)", punctuation: "none", mapping: "WHO" },
    { description: "Verb (Was?)", punctuation: "period", mapping: "" },
  ],
};

describe("courseShape", () => {
  test("embeds its own modules and sections as {id, name, courseid}, in row order", () => {
    const { courseShape } = loadShape();
    const all = rows();
    all.modules[0].seq = 7;
    all.sections[0].seq = 8;
    assert.deepStrictEqual(courseShape({ id: "2", name: "Kurs Zwei", seq: 9 }, all), {
      id: "2",
      name: "Kurs Zwei",
      module: [
        { id: "m10", name: "Modul Zehn", courseid: "2" },
        { id: "m2", name: "Modul Zwei", courseid: "2" },
      ],
      section: [{ id: "5", name: "Gruppe Fünf", courseid: "2" }],
    });
  });

  test("a course with none gets empty arrays, not missing keys", () => {
    const { courseShape } = loadShape();
    assert.deepStrictEqual(courseShape({ id: "99", name: "Leer" }, rows()), {
      id: "99",
      name: "Leer",
      module: [],
      section: [],
    });
  });

  test('ids compare exactly: course "1" doesn\'t take course "10"\'s module', () => {
    const { courseShape } = loadShape();
    assert.deepStrictEqual(courseShape({ id: "1", name: "Kurs Eins" }, rows()).module, []);
  });

  test("a null name stays null (deliberate difference 4)", () => {
    const { courseShape } = loadShape();
    assert.strictEqual(courseShape({ id: "99", name: null }, rows()).name, null);
  });
});

describe("vocabShape", () => {
  test("modules follow moduleids' order as {id, name, courseid}; entries pass through as stored", () => {
    const { vocabShape } = loadShape();
    const all = rows();
    assert.deepStrictEqual(vocabShape(all.vocab[0], all), {
      id: "vl1",
      name: "Liste",
      module: [
        { id: "m3", name: "Modul Drei", courseid: "10" },
        { id: "m10", name: "Modul Zehn", courseid: "2" },
      ],
      nounlist: [
        { posid: "12", spelling: "Hund", pos: "noun" },
        { posid: "3", spelling: "Kind", pos: "noun" },
      ],
      verblist: [{ posid: "15", spelling: "lesen", pos: "verb" }],
      modifierlist: [
        { posid: "40", spelling: "schön", pos: "modifier" },
        { posid: "41", spelling: "der", pos: "article" },
      ],
    });
  });

  test("a moduleid with no module is left out", () => {
    const { vocabShape } = loadShape();
    const list = { id: "vl2", name: "L", moduleids: ["gone", "m2"], nounlist: [], verblist: [], modifierlist: [] };
    assert.deepStrictEqual(
      vocabShape(list, rows()).module.map((m) => m.id),
      ["m2"]
    );
  });

  test("absent moduleids and baskets read as empty arrays", () => {
    const { vocabShape } = loadShape();
    assert.deepStrictEqual(vocabShape({ id: "vl3", name: "Neu" }, rows()), {
      id: "vl3",
      name: "Neu",
      module: [],
      nounlist: [],
      verblist: [],
      modifierlist: [],
    });
  });
});

describe("assignmentBase", () => {
  test("embeds course, module and section as {id, name}, and drops the foreign keys and detail fields", () => {
    const { assignmentBase } = loadShape();
    assert.deepStrictEqual(assignmentBase(assignment(), rows()), BASE_105);
  });

  test("the module's course wins over the section's", () => {
    const { assignmentBase } = loadShape();
    const out = assignmentBase(assignment({ moduleid: "m3", sectionid: "5" }), rows());
    assert.deepStrictEqual(out.course, { id: "10", name: "Kurs Zehn" });
    assert.deepStrictEqual(out.section, { id: "5", name: "Gruppe Fünf" });
  });

  test("no module: the course comes from the section", () => {
    const { assignmentBase } = loadShape();
    const out = assignmentBase(assignment({ moduleid: null, sectionid: "4" }), rows());
    assert.deepStrictEqual(out.course, { id: "1", name: "Kurs Eins" });
    assert.strictEqual(out.module, null);
  });

  test("no module or section: course, module and section all read as null", () => {
    const { assignmentBase } = loadShape();
    for (const refs of [
      { moduleid: null, sectionid: null },
      { moduleid: undefined, sectionid: undefined },
      { moduleid: "gone", sectionid: "gone" },
    ]) {
      const out = assignmentBase(assignment(refs), rows());
      assert.strictEqual(out.course, null);
      assert.strictEqual(out.module, null);
      assert.strictEqual(out.section, null);
    }
  });

  test("stored recycle fields are normalized by R10 on the way out", () => {
    const { assignmentBase } = loadShape();
    const on = assignmentBase(assignment({ recycle: "1", recycleorder: "list", recyclenoun: "4", recycleverb: 4, recyclemodifier: null }), rows());
    assert.deepStrictEqual(
      [on.recycle, on.recycleorder, on.recyclenoun, on.recycleverb, on.recyclemodifier],
      [1, "list", 4, 4, null]
    );
    const bad = assignmentBase(assignment({ recycle: 1, recycleorder: "random", recyclenoun: 8 }), rows());
    assert.deepStrictEqual(
      [bad.recycle, bad.recycleorder, bad.recyclenoun, bad.recycleverb, bad.recyclemodifier],
      [0, null, null, null, null]
    );
  });

  test("a row with no recycle fields at all reads as off", () => {
    const { assignmentBase } = loadShape();
    const row = assignment();
    for (const key of Object.keys(OFF)) delete row[key];
    assert.deepStrictEqual(assignmentBase(row, rows()), BASE_105);
  });

  test("null name, type, grade and vocabid stay null (R3, deliberate difference 4)", () => {
    const { assignmentBase } = loadShape();
    const out = assignmentBase(assignment({ name: null, type: null, grade: null, vocabid: null }), rows());
    assert.deepStrictEqual(
      [out.name, out.type, out.grade, out.vocabid],
      [null, null, null, null]
    );
  });
});

describe("assignmentDetail", () => {
  test("is the base plus directions, passage and position, in saved order", () => {
    const { assignmentDetail } = loadShape();
    assert.deepStrictEqual(assignmentDetail(assignment(), rows()), DETAIL_105);
  });

  test("absent position reads as an empty array", () => {
    const { assignmentDetail } = loadShape();
    assert.deepStrictEqual(assignmentDetail(assignment({ position: undefined }), rows()).position, []);
  });

  for (const [name, value] of [
    ["an empty string", ""],
    ["null", null],
    ["a string", "Es war einmal 🙂"],
    ["an object", { title: "Märchen", body: ["eins", "zwei"] }],
  ]) {
    test(`directions and passage come back unchanged as ${name}`, () => {
      const { assignmentDetail } = loadShape();
      const out = assignmentDetail(assignment({ directions: value, passage: value }), rows());
      assert.deepStrictEqual(out.directions, value);
      assert.deepStrictEqual(out.passage, value);
    });
  }
});

describe("studentAssignment", () => {
  test("is the detail plus vocab, each entry {id, spelling, pos} with id taken from posid", () => {
    const { studentAssignment } = loadShape();
    assert.deepStrictEqual(studentAssignment(assignment(), rows()), {
      ...DETAIL_105,
      vocab: {
        nounlist: [
          { id: "12", spelling: "Hund", pos: "noun" },
          { id: "3", spelling: "Kind", pos: "noun" },
        ],
        verblist: [{ id: "15", spelling: "lesen", pos: "verb" }],
        modifierlist: [
          { id: "40", spelling: "schön", pos: "modifier" },
          { id: "41", spelling: "der", pos: "article" },
        ],
      },
    });
  });

  test("no vocab list, or one that's gone: vocab is null", () => {
    const { studentAssignment } = loadShape();
    for (const vocabid of [null, "gone"]) {
      const out = studentAssignment(assignment({ vocabid }), rows());
      assert.strictEqual(out.vocab, null);
      assert.strictEqual(out.vocabid, vocabid);
    }
  });

  test("an absent basket reads as an empty array", () => {
    const { studentAssignment } = loadShape();
    const all = { ...rows(), vocab: [{ id: "vl1", name: "L" }] };
    assert.deepStrictEqual(studentAssignment(assignment(), all).vocab, { nounlist: [], verblist: [], modifierlist: [] });
  });

  test("returns one object, not the route's array: the route wraps it", () => {
    const { studentAssignment } = loadShape();
    assert.ok(!Array.isArray(studentAssignment(assignment(), rows())));
  });
});
