"use strict";

// recycleFields (docs/specs/gc-api R5, task A2): vocab-recycle's R10 table, ported from
// apps/admin/mock-backend/test/recycle-contract.test.js as direct calls. Keep-on-omit needs
// storage, so it is A5's. Comparisons are strict: a missing field must not pass for null.

const { test, describe } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const MODULE = path.join(__dirname, "..", "..", "src", "recycle.js");

function loadRecycle() {
  assert.ok(fs.existsSync(MODULE), "apps/api/src/recycle.js must exist (plan.md A2)");
  return require(MODULE);
}

const OFF = { recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null };
const on = (recycleorder, recyclenoun, recycleverb, recyclemodifier) => ({
  recycle: 1,
  recycleorder,
  recyclenoun,
  recycleverb,
  recyclemodifier,
});

const R10_CASES = [
  // [name, input, normalized]
  ["on: list, three counts", { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: 8 }, on("list", 8, 8, 8)],
  ["on: true reads as 1, bounds 1/50", { recycle: true, recycleorder: "shuffle", recyclenoun: 1, recycleverb: null, recyclemodifier: 50 }, on("shuffle", 1, null, 50)],
  ["on: missing counts read as null", { recycle: 1, recycleorder: "list", recyclenoun: 4 }, on("list", 4, null, null)],
  ["on: only modifiers page", { recycle: 1, recycleorder: "shuffle", recyclenoun: null, recycleverb: null, recyclemodifier: 6 }, on("shuffle", null, null, 6)],
  ["on: seed 105", { recycle: 1, recycleorder: "list", recyclenoun: 4, recycleverb: 4, recyclemodifier: 6 }, on("list", 4, 4, 6)],
  ["off: empty", {}, OFF],
  ["off: the off form", { ...OFF }, OFF],
  ["off: recycle 0, rest valid", { recycle: 0, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: 8 }, OFF],
  ["off: recycle false", { recycle: false, recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: recycle 2", { recycle: 2, recycleorder: "list", recyclenoun: 8 }, OFF],
  ['on: recycle "1" reads as 1', { recycle: "1", recycleorder: "list", recyclenoun: 8 }, on("list", 8, null, null)],
  ["on: digit strings read as numbers", { recycle: 1, recycleorder: "shuffle", recyclenoun: "8", recycleverb: "50", recyclemodifier: null }, on("shuffle", 8, 50, null)],
  ['off: recycle "true"', { recycle: "true", recycleorder: "list", recyclenoun: 8 }, OFF],
  ['off: recycle "0"', { recycle: "0", recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: unknown order", { recycle: 1, recycleorder: "random", recyclenoun: 8 }, OFF],
  ["off: order is case-sensitive", { recycle: 1, recycleorder: "List", recyclenoun: 8 }, OFF],
  ["off: null order", { recycle: 1, recycleorder: null, recyclenoun: 8 }, OFF],
  ["off: missing order", { recycle: 1, recyclenoun: 8 }, OFF],
  ["off: all counts null", { recycle: 1, recycleorder: "list", recyclenoun: null, recycleverb: null, recyclemodifier: null }, OFF],
  ["off: all counts missing", { recycle: 1, recycleorder: "shuffle" }, OFF],
  ["off: count 0", { recycle: 1, recycleorder: "list", recyclenoun: 0, recycleverb: 8, recyclemodifier: 8 }, OFF],
  ["off: count 51", { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 51, recyclemodifier: 8 }, OFF],
  ["off: count -1", { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: -1 }, OFF],
  ["off: count 2.5", { recycle: 1, recycleorder: "list", recyclenoun: 2.5 }, OFF],
  ['off: count "51"', { recycle: 1, recycleorder: "list", recyclenoun: "51" }, OFF],
  ['off: count "0"', { recycle: 1, recycleorder: "list", recyclenoun: "0" }, OFF],
  ['off: count "8.0"', { recycle: 1, recycleorder: "list", recyclenoun: "8.0" }, OFF],
  ['off: count " 8"', { recycle: 1, recycleorder: "list", recyclenoun: " 8" }, OFF],
  ['off: count "+8"', { recycle: 1, recycleorder: "list", recyclenoun: "+8" }, OFF],
  ["off: count true", { recycle: 1, recycleorder: "list", recycleverb: true }, OFF],
  ['off: count ""', { recycle: 1, recycleorder: "list", recyclenoun: 8, recyclemodifier: "" }, OFF],
];

describe("recycleFields: vocab-recycle's R10 table", () => {
  for (const [name, input, normalized] of R10_CASES) {
    test(name, () => {
      const { recycleFields } = loadRecycle();
      assert.deepStrictEqual(recycleFields(input), normalized);
    });
  }
});

// The mock's PUT normalizes all five from the body, not merged with what's stored. The two
// "which writes" rows that need no storage: what a partial body normalizes to on its own.
describe("recycleFields: a partial body", () => {
  test("some keys: the rest read as missing", () => {
    const { recycleFields } = loadRecycle();
    const input = { recycle: 1, recycleorder: "shuffle", recyclenoun: 2 };
    assert.deepStrictEqual(recycleFields(input), on("shuffle", 2, null, null));
  });

  test("only recycleorder: recycle reads as missing, so off", () => {
    const { recycleFields } = loadRecycle();
    assert.deepStrictEqual(recycleFields({ recycleorder: "shuffle" }), OFF);
  });
});

// The rest of server.js:102-129, which the plan says is ported verbatim.
describe("recycleFields: what the mock's code does beyond the table", () => {
  for (const [name, input] of [
    ["undefined", undefined],
    ["null", null],
  ]) {
    test(`${name} reads as off`, () => {
      const { recycleFields } = loadRecycle();
      assert.deepStrictEqual(recycleFields(input), OFF);
    });
  }

  test("a whole row goes in, and only the five fields come out", () => {
    const { recycleFields } = loadRecycle();
    const row = { id: "105", name: "Probe", recycle: 1, recycleorder: "list", recyclenoun: 4 };
    assert.deepStrictEqual(recycleFields(row), on("list", 4, null, null));
    assert.deepStrictEqual(recycleFields({ id: "105", name: "Probe" }), OFF);
  });

  for (const value of ["01", " 1", "1.0", 1.5, [1]]) {
    test(`recycle ${JSON.stringify(value)} isn't 1, true or "1": strict, so off`, () => {
      const { recycleFields } = loadRecycle();
      assert.deepStrictEqual(recycleFields({ recycle: value, recycleorder: "list", recyclenoun: 8 }), OFF);
    });
  }

  test('a zero-padded digit string is a whole number: "08" reads as 8', () => {
    const { recycleFields } = loadRecycle();
    assert.deepStrictEqual(recycleFields({ recycle: 1, recycleorder: "list", recyclenoun: "08" }), on("list", 8, null, null));
  });

  test("each call returns its own object, so a caller can't corrupt the off form", () => {
    const { recycleFields } = loadRecycle();
    const first = recycleFields({});
    first.recycle = 99;
    first.recycleorder = "list";
    assert.deepStrictEqual(recycleFields({}), OFF);
  });

  test("RECYCLE_KEYS names the five fields, for A5's keep-on-omit", () => {
    const { RECYCLE_KEYS } = loadRecycle();
    assert.deepStrictEqual(RECYCLE_KEYS, ["recycle", "recycleorder", "recyclenoun", "recycleverb", "recyclemodifier"]);
  });
});
