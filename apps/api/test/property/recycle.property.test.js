"use strict";

// R5 [PROPERTY] (docs/specs/gc-api, task A2): vocab-recycle's R10 normalization is idempotent and
// only ever yields the on or off form. Keep-on-omit needs storage, so it is A5's.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const fc = require("fast-check");

const MODULE = path.join(__dirname, "..", "..", "src", "recycle.js");

function loadRecycle() {
  assert.ok(fs.existsSync(MODULE), "apps/api/src/recycle.js must exist (plan.md A2)");
  return require(MODULE);
}

const OFF = { recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null };
const COUNT_KEYS = ["recyclenoun", "recycleverb", "recyclemodifier"];

const text = fc.string({ unit: "grapheme", maxLength: 12 });

// Mostly near the rules' edges, so generated input reaches the on form as well as the off form.
const flag = fc.oneof(fc.constantFrom(1, true, "1"), fc.constantFrom(0, false, "0", 2, "true", null, "01", " 1", [1]), text);
const order = fc.oneof(fc.constantFrom("list", "shuffle"), fc.constantFrom("List", "random", "", null), text);
const count = fc.oneof(
  fc.integer({ min: 1, max: 50 }),
  fc.integer({ min: 1, max: 50 }).map(String),
  fc.constantFrom(null, 0, 51, -1, 2.5, "0", "51", "8.0", " 8", "+8", "", "08", true, "1e1"),
  text
);
const absentOr = (arb) => fc.option(arb, { nil: undefined });

const withUndefinedDropped = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, value]) => value !== undefined));

const recycleInput = fc
  .record({
    recycle: absentOr(flag),
    recycleorder: absentOr(order),
    recyclenoun: absentOr(count),
    recycleverb: absentOr(count),
    recyclemodifier: absentOr(count),
  })
  .map(withUndefinedDropped);

// Any value at all, including ones that aren't objects, and any stored value in the five keys.
const anyInput = fc.oneof(
  recycleInput,
  fc.jsonValue(),
  fc.record({
    recycle: fc.jsonValue(),
    recycleorder: fc.jsonValue(),
    recyclenoun: fc.jsonValue(),
    recycleverb: fc.jsonValue(),
    recyclemodifier: fc.jsonValue(),
  })
);

// Every rule holds, whichever spelling each value uses.
const validCount = fc.oneof(
  fc.integer({ min: 1, max: 50 }),
  fc.integer({ min: 1, max: 50 }).map(String),
  fc.constant(null),
  fc.constant(undefined)
);
const validOn = fc
  .record({
    recycle: fc.constantFrom(1, true, "1"),
    recycleorder: fc.constantFrom("list", "shuffle"),
    recyclenoun: validCount,
    recycleverb: validCount,
    recyclemodifier: validCount,
  })
  .filter((x) => COUNT_KEYS.some((key) => x[key] !== null && x[key] !== undefined))
  .map(withUndefinedDropped);

function assertOnOrOffForm(out) {
  assert.deepStrictEqual(Object.keys(out).sort(), ["recycle", "recyclemodifier", "recyclenoun", "recycleorder", "recycleverb"]);
  if (out.recycle === 0) {
    assert.deepStrictEqual(out, OFF);
    return;
  }
  assert.strictEqual(out.recycle, 1);
  assert.ok(out.recycleorder === "list" || out.recycleorder === "shuffle", `order ${out.recycleorder}`);
  const counts = COUNT_KEYS.map((key) => out[key]);
  for (const value of counts) {
    assert.ok(value === null || (Number.isInteger(value) && value >= 1 && value <= 50), `count ${value}`);
  }
  assert.ok(counts.some((value) => value !== null), "on form with no count");
}

test("R5: any input normalizes to exactly the on form or the off form", () => {
  const { recycleFields } = loadRecycle();
  fc.assert(
    fc.property(anyInput, (input) => {
      assertOnOrOffForm(recycleFields(input));
    })
  );
});

test("R5: normalizing twice gives the same result as normalizing once", () => {
  const { recycleFields } = loadRecycle();
  fc.assert(
    fc.property(anyInput, (input) => {
      const once = recycleFields(input);
      assert.deepStrictEqual(recycleFields(once), once);
    })
  );
});

test("R5: a value that meets every rule reads as on, with counts as numbers and missing ones null", () => {
  const { recycleFields } = loadRecycle();
  fc.assert(
    fc.property(validOn, (input) => {
      const expected = { recycle: 1, recycleorder: input.recycleorder };
      for (const key of COUNT_KEYS) {
        expected[key] = input[key] === undefined || input[key] === null ? null : Number(input[key]);
      }
      assert.deepStrictEqual(recycleFields(input), expected);
    })
  );
});

test("R5: one bad count turns the whole setting off, whatever the others hold", () => {
  const { recycleFields } = loadRecycle();
  const bad = fc.constantFrom(0, 51, -1, 2.5, "0", "51", "8.0", " 8", "+8", "", true, false, {}, [], [8]);
  fc.assert(
    fc.property(validOn, bad, fc.constantFrom(...COUNT_KEYS), (input, value, key) => {
      assert.deepStrictEqual(recycleFields({ ...input, [key]: value }), OFF);
    })
  );
});

test("R5: a recycle flag other than 1, true or \"1\" is off, even if everything else is valid", () => {
  const { recycleFields } = loadRecycle();
  const notOn = fc.jsonValue().filter((value) => value !== 1 && value !== "1" && value !== true);
  fc.assert(
    fc.property(validOn, notOn, (input, value) => {
      assert.deepStrictEqual(recycleFields({ ...input, recycle: value }), OFF);
    })
  );
});
