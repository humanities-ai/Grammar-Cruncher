"use strict";

// R3 and R31's shape side [PROPERTY] (docs/specs/gc-api, task A2), over generated rows. Signatures
// are the ones test/unit/shape.test.js pins. Rows are deep-frozen, so a shape function that
// writes to what it was given throws.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const fc = require("fast-check");

const SRC = path.join(__dirname, "..", "..", "src");

function load(file) {
  const full = path.join(SRC, file);
  assert.ok(fs.existsSync(full), `apps/api/src/${file} must exist (plan.md A2)`);
  return require(full);
}

function deepFreeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const text = fc.string({ unit: "grapheme", maxLength: 16 });
const nullableText = fc.option(text, { nil: null });
const json = fc.oneof(nullableText, fc.record({ title: text, lines: fc.array(text, { maxLength: 3 }) }));

// Leading zeros and mixed case, so a Number() or a toLowerCase() on an id shows up (R30).
const id = fc.oneof(
  fc.nat(9999).map(String),
  fc.nat(9999).map((n) => `m${n}`),
  fc.nat(9999).map((n) => `vl${n}`),
  fc.constantFrom("007", "10", "2", "M1", "m1")
);
const ids = (minLength) => fc.uniqueArray(id, { minLength, maxLength: 5 });

const refTo = (known) => fc.oneof(fc.constant(null), fc.constantFrom(...known), fc.constant("no-such-row"));
const namedUnder = (rowIds, courseIds) =>
  fc.tuple(...rowIds.map((rowId) => fc.record({ id: fc.constant(rowId), name: nullableText, courseid: fc.constantFrom(...courseIds) })));

const entry = fc.record({ posid: id, spelling: text, pos: fc.constantFrom("noun", "verb", "modifier", "article", "preposition", "pronoun") });
const basket = fc.array(entry, { maxLength: 4 });
const position = fc.record({ description: text, punctuation: fc.constantFrom("none", "period"), mapping: fc.constantFrom("WHO", "WHAT", "") });
const stamp = fc.option(fc.maxSafeInteger(), { nil: null });

const dataset = fc
  .record({ courseIds: ids(1), moduleIds: ids(1), sectionIds: ids(1), vocabIds: ids(1) })
  .chain(({ courseIds, moduleIds, sectionIds, vocabIds }) =>
    fc.record({
      courses: fc.tuple(...courseIds.map((rowId) => fc.record({ id: fc.constant(rowId), name: nullableText }))),
      modules: namedUnder(moduleIds, courseIds),
      sections: namedUnder(sectionIds, courseIds),
      vocab: fc.tuple(
        ...vocabIds.map((rowId) =>
          fc.record({
            id: fc.constant(rowId),
            name: nullableText,
            moduleids: fc.array(fc.oneof(fc.constantFrom(...moduleIds), fc.constant("no-such-row")), { maxLength: 4 }),
            nounlist: basket,
            verblist: basket,
            modifierlist: basket,
          })
        )
      ),
      assignment: fc.record({
        id,
        name: nullableText,
        type: nullableText,
        grade: json,
        published: fc.constantFrom(0, 1),
        start: stamp,
        due: stamp,
        vocabid: refTo(vocabIds),
        moduleid: refTo(moduleIds),
        sectionid: refTo(sectionIds),
        directions: json,
        passage: json,
        position: fc.array(position, { maxLength: 4 }),
        recycle: fc.constantFrom(0, 1, "1", true, null),
        recycleorder: fc.constantFrom("list", "shuffle", "random", null),
        recyclenoun: fc.constantFrom(null, 1, "8", 50, 51),
        recycleverb: fc.constantFrom(null, 4),
        recyclemodifier: fc.constantFrom(null, "6"),
      }),
    })
  )
  .map(deepFreeze);

// R3: everything named id, posid or courseid is a string, and vocabid a string or null. `grade`,
// `directions` and `passage` are the instructor's own JSON, so what's inside them isn't an id.
const OPAQUE = new Set(["grade", "directions", "passage"]);

function assertIdTypes(value, where) {
  if (Array.isArray(value)) {
    value.forEach((item, i) => assertIdTypes(item, `${where}[${i}]`));
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (OPAQUE.has(key)) continue;
    const at = `${where}.${key}`;
    if (key === "id" || key === "posid" || key === "courseid") {
      assert.strictEqual(typeof child, "string", `${at} must be a string`);
    } else if (key === "vocabid") {
      assert.ok(child === null || typeof child === "string", `${at} must be a string or null`);
    }
    assertIdTypes(child, at);
  }
}

const without = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([key]) => !keys.includes(key)));

test("R3, R31: courseShape holds string ids, and its own modules and sections in row order", () => {
  const { courseShape } = load("shape.js");
  fc.assert(
    fc.property(dataset, (all) => {
      for (const course of all.courses) {
        const out = courseShape(course, all);
        assertIdTypes(out, "course");
        assert.deepStrictEqual(Object.keys(out).sort(), ["id", "module", "name", "section"]);
        assert.strictEqual(out.id, course.id);
        assert.strictEqual(out.name, course.name);
        for (const [key, source] of [["module", all.modules], ["section", all.sections]]) {
          const expected = source
            .filter((row) => row.courseid === course.id)
            .map((row) => ({ id: row.id, name: row.name, courseid: row.courseid }));
          assert.deepStrictEqual(out[key], expected);
        }
      }
    })
  );
});

test("R3, R31: vocabShape holds string ids, modules in moduleids' order and baskets as saved", () => {
  const { vocabShape } = load("shape.js");
  fc.assert(
    fc.property(dataset, (all) => {
      for (const list of all.vocab) {
        const out = vocabShape(list, all);
        assertIdTypes(out, "vocab");
        assert.strictEqual(out.id, list.id);
        assert.strictEqual(out.name, list.name);
        const known = list.moduleids.filter((moduleId) => all.modules.some((m) => m.id === moduleId));
        assert.deepStrictEqual(out.module.map((m) => m.id), known);
        for (const key of ["nounlist", "verblist", "modifierlist"]) {
          assert.deepStrictEqual(out[key], list[key]);
        }
      }
    })
  );
});

test("R3, R5: assignmentBase holds string ids, a string or null vocabid, and normalized recycle fields", () => {
  const { assignmentBase } = load("shape.js");
  const { recycleFields } = load("recycle.js");
  fc.assert(
    fc.property(dataset, (all) => {
      const a = all.assignment;
      const out = assignmentBase(a, all);
      assertIdTypes(out, "assignment");
      assert.strictEqual(out.id, a.id);
      assert.strictEqual(out.vocabid, a.vocabid);
      assert.strictEqual(out.name, a.name);
      assert.strictEqual(out.start, a.start);
      assert.strictEqual(out.due, a.due);
      const recycle = Object.fromEntries(Object.keys(recycleFields({})).map((key) => [key, out[key]]));
      assert.deepStrictEqual(recycle, recycleFields(a));
      for (const key of ["course", "module", "section"]) {
        assert.ok(out[key] === null || Object.keys(out[key]).sort().join() === "id,name", `${key} is null or {id, name}`);
      }
    })
  );
});

test("R31: assignmentDetail is the base plus directions and passage unchanged, and positions as saved", () => {
  const { assignmentBase, assignmentDetail } = load("shape.js");
  fc.assert(
    fc.property(dataset, (all) => {
      const a = all.assignment;
      const out = assignmentDetail(a, all);
      assertIdTypes(out, "detail");
      assert.deepStrictEqual(without(out, ["directions", "passage", "position"]), assignmentBase(a, all));
      assert.deepStrictEqual(out.directions, a.directions);
      assert.deepStrictEqual(out.passage, a.passage);
      assert.deepStrictEqual(out.position, a.position);
    })
  );
});

test("R3, R31: studentAssignment's vocab entries carry the word's id as id, in saved order", () => {
  const { assignmentDetail, studentAssignment } = load("shape.js");
  fc.assert(
    fc.property(dataset, (all) => {
      const a = all.assignment;
      const out = studentAssignment(a, all);
      assertIdTypes(out, "student");
      assert.deepStrictEqual(without(out, ["vocab"]), assignmentDetail(a, all));
      const list = all.vocab.find((v) => v.id === a.vocabid);
      if (!list) {
        assert.strictEqual(out.vocab, null);
        return;
      }
      assert.deepStrictEqual(Object.keys(out.vocab).sort(), ["modifierlist", "nounlist", "verblist"]);
      for (const key of ["nounlist", "verblist", "modifierlist"]) {
        const expected = list[key].map((w) => ({ id: w.posid, spelling: w.spelling, pos: w.pos }));
        assert.deepStrictEqual(out.vocab[key], expected);
      }
    })
  );
});
