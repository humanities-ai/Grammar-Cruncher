"use strict";

// A word's pos can be set to any string by PUT (as in the mock), and the pos is lowercased, so
// "constructor" and "__proto__" are the Object.prototype members that are reachable. GET word/spelling
// must answer for them like for any other pos, not throw (500).

const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");

const words = require(path.resolve(__dirname, "../../src/repo/words.js"));

const SIX = ["noun", "verb", "modifier", "article", "preposition", "pronoun"];

for (const pos of ["constructor", "__proto__"]) {
  test(`spellingBuckets for a word whose pos is "${pos}" returns it in its own bucket`, async () => {
    const conn = { query: async () => [[{ id: "1", pos, spelling: "Haus", data: "{}" }]] };
    const out = await words.spellingBuckets(conn, "Haus");
    assert.deepStrictEqual(Object.keys(out), [...SIX, pos]);
    assert.strictEqual(Object.getOwnPropertyDescriptor(out, pos).value.length, 1);
    const wire = JSON.parse(JSON.stringify(out));
    assert.deepStrictEqual(Object.keys(wire), [...SIX, pos]);
    assert.strictEqual(Object.getOwnPropertyDescriptor(wire, pos).value[0].id, "1");
  });
}

test("spellingBuckets keeps the six buckets first, then other pos in first-seen order", async () => {
  const rows = [
    { id: "1", pos: "zeta", spelling: "Haus", data: "{}" },
    { id: "2", pos: "noun", spelling: "Haus", data: "{}" },
    { id: "3", pos: "alpha", spelling: "Haus", data: "{}" },
    { id: "4", pos: "zeta", spelling: "Haus", data: "{}" },
  ];
  const out = await words.spellingBuckets({ query: async () => [rows] }, "Haus");
  assert.deepStrictEqual(Object.keys(out), [...SIX, "zeta", "alpha"]);
  assert.strictEqual(out.zeta.length, 2);
  assert.strictEqual(out.noun.length, 1);
});
