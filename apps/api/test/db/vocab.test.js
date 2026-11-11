"use strict";

// Vocab lists on MySQL: vocab (metadata) and vocablist (contents) (plan.md A5; R1, R3, R6, R7, R11, R31, P11,
// P12; design.md "Write semantics" and deliberate differences 1, 2, 4 and 6). Needs a real MySQL: run through
// scripts/test-db.sh. Without its variables every test here FAILS. None skips.
//
// CONTRACTS THE IMPLEMENTER MUST MEET (tests can't be edited once committed)
//
// `node src/server.js` serves the real route under AUTH_MODE=none, against a database it has migrated itself.
// Tests talk HTTP to it, and read or set rows with root SQL on the side.
//
// id_counters (name, next): the vocab list row is named `vocab`, as in the mock's counters, and ids are
// vl<n>. A missing row starts at 1.
//
// Tables these tests touch directly: id_counters (name, next) INSERT; vocab_lists, vocab_list_modules and
// vocab_entries are only COUNTed.
//
// The mock's semantics (apps/admin/mock-backend/server.js, "vocab list metadata" and "vocab list contents"),
// with deliberate differences 1, 2, 4 and 6:
//   GET vocab: [{ id, name, module: [{ id, name, courseid }], nounlist, verblist, modifierlist }] in creation
//   order. A basket entry reads { posid, spelling, pos }: posid is the dictionary word's id, spelling is the
//   word's CURRENT spelling (difference 2), pos is the pos sent with the entry or else the word's pos.
//   POST vocab: { id: "vl<n>", ...the list }. `module` is [{ moduleid }] or [{ id }]; a module named twice is
//   stored once, at its first place (difference 6); an unknown module is 400 and stores nothing (difference 1).
//   A name never sent reads as null (difference 4); a non-string name is 400 (P11); over 255 characters, 400.
//   PUT vocab/{id}: partial. Only `name` and `module` change, and only when present. Answers the list.
//   PUT vocablist/{id}: replaces all three baskets from the body. A basket that is absent becomes []. Entries
//   keep the body's order and its duplicates. A body entry's `spelling` is ignored. An unknown posid, a pos
//   over 32 characters or a non-string pos is 400 and the old contents stay (R11). Answers the list.
//   Other methods on vocablist: 405. Unknown list id: 404.
//   DELETE vocab/{id}: { deleted: id }. Deleting a word removes it from every basket of every list; deleting
//   a module removes it from every list's `module`; the lists themselves stay (R6).

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const fc = require("fast-check");
const { sharedApi } = require("../support/api");

const API_ROOT = path.join(__dirname, "..", "..");
const A5_FILES = ["src/repo/vocab.js"];
const shared = sharedApi(A5_FILES);

// Asserted here first, so a missing file fails by assertion and names A5.
async function ready() {
  for (const rel of A5_FILES) {
    assert.ok(fs.existsSync(path.join(API_ROOT, rel)), `${rel} must exist (plan.md A5)`);
  }
  return shared();
}

const idsOf = (list) => list.map((x) => x.id);
const count = async (api, table) => Number((await api.sql(`SELECT COUNT(*) AS n FROM \`${table}\``))[0].n);
const BAD_TEXT = [5, true, { de: "Deutsch" }, ["Deutsch"]];
const NON_OBJECT_BODIES = ["[1]", "null", '"Liste"', "5"];
const EMPTY = { nounlist: [], verblist: [], modifierlist: [] };

// Two courses, three modules, and one word for each part of speech.
async function world(api) {
  const c1 = await api.ok("POST", "/course", { name: "Deutsch 1" });
  const c2 = await api.ok("POST", "/course", { name: "Deutsch 2" });
  const m1 = await api.ok("POST", "/module", { name: "Modul A", courseid: c1.id });
  const m2 = await api.ok("POST", "/module", { name: "Modul B", courseid: c2.id });
  const m3 = await api.ok("POST", "/module", { name: "Modul C", courseid: c1.id });
  const w = {};
  for (const [key, pos, spelling] of [
    ["kind", "noun", "Kind"],
    ["haus", "noun", "Haus"],
    ["gehen", "verb", "gehen"],
    ["schnell", "modifier", "schnell"],
    ["der", "article", "der"],
    ["mit", "preposition", "mit"],
    ["ich", "pronoun", "ich"],
    ["strasse", "noun", "Straße"],
  ]) {
    w[key] = await api.ok("POST", `/word/${pos}`, { spelling });
  }
  return { c1, c2, m1, m2, m3, w };
}

const mod = (m) => ({ id: m.id, name: m.name, courseid: m.courseid });
const entry = (word, pos = word.pos) => ({ posid: word.id, spelling: word.spelling, pos });

// Every id, posid and courseid anywhere in a response is a string; vocabid is a string or null (R3).
function assertIdTypes(value, where) {
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertIdTypes(v, `${where}[${i}]`));
  } else if (value && typeof value === "object") {
    for (const [key, v] of Object.entries(value)) {
      if (key === "id" || key === "posid" || key === "courseid") {
        assert.strictEqual(typeof v, "string", `${where}.${key} must be a string, was ${JSON.stringify(v)} (R3)`);
      }
      if (key === "vocabid") {
        assert.ok(v === null || typeof v === "string", `${where}.vocabid must be a string or null, was ${JSON.stringify(v)} (R3)`);
      }
      assertIdTypes(v, `${where}.${key}`);
    }
  }
}

test("POST vocab answers { id } as a string vl<n> from the counter, with the list's shape; GET vocab lists it", async () => {
  const api = await ready();
  const { m1 } = await world(api);
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), []);

  const first = await api.ok("POST", "/v1.2/vocab?hash=placeholder", { name: "Liste 1", module: [{ moduleid: m1.id }] });
  assert.strictEqual(typeof first.id, "string", "AddVocabList filters with item.id === id, so the id must be a string");
  assert.deepStrictEqual(first, { id: "vl1", name: "Liste 1", module: [mod(m1)], ...EMPTY });
  const second = await api.ok("POST", "/vocab", { name: "Liste 2" });
  assert.deepStrictEqual(second, { id: "vl2", name: "Liste 2", module: [], ...EMPTY });

  assert.deepStrictEqual(await api.ok("GET", "/vocab"), [first, second]);
  assert.ok((await api.ok("GET", "/vocab")).some((item) => item.id === first.id), "the wizard's re-fetch finds it by ===");

  await api.sql("INSERT INTO id_counters (`name`, `next`) VALUES ('vocab', 9) ON DUPLICATE KEY UPDATE `next` = VALUES(`next`)");
  assert.strictEqual((await api.ok("POST", "/vocab", { name: "neun" })).id, "vl9");
  assert.strictEqual((await api.ok("POST", "/vocab", { name: "zehn" })).id, "vl10");
  await api.ok("DELETE", "/vocab/vl10");
  assert.strictEqual((await api.ok("POST", "/vocab", { name: "elf" })).id, "vl11", "a deleted list's id isn't handed out again");
});

test("module is accepted as [{ moduleid }] and as [{ id }], on POST and PUT, in the order sent", async () => {
  const api = await ready();
  const { m1, m2, m3 } = await world(api);

  const a = await api.ok("POST", "/vocab", { name: "A", module: [{ moduleid: m2.id }, { moduleid: m1.id }] });
  assert.deepStrictEqual(a.module, [mod(m2), mod(m1)]);
  const b = await api.ok("POST", "/vocab", { name: "B", module: [{ id: m3.id }, { id: m1.id }] });
  assert.deepStrictEqual(b.module, [mod(m3), mod(m1)]);
  const c = await api.ok("POST", "/vocab", { name: "C", module: [{ id: m1.id }, { moduleid: m2.id }] });
  assert.deepStrictEqual(c.module, [mod(m1), mod(m2)]);

  assert.deepStrictEqual((await api.ok("PUT", `/vocab/${a.id}`, { module: [{ id: m3.id }] })).module, [mod(m3)]);
  assert.deepStrictEqual((await api.ok("PUT", `/vocab/${b.id}`, { module: [{ moduleid: m2.id }, { id: m3.id }] })).module, [mod(m2), mod(m3)]);

  const lists = await api.ok("GET", "/vocab");
  assert.deepStrictEqual(lists.map((l) => l.module), [[mod(m3)], [mod(m2), mod(m3)], [mod(m1), mod(m2)]]);
});

test("a module named twice in one list is stored once, at its first place (deliberate difference 6)", async () => {
  const api = await ready();
  const { m1, m2 } = await world(api);

  const list = await api.ok("POST", "/vocab", { name: "A", module: [{ moduleid: m1.id }, { moduleid: m2.id }, { moduleid: m1.id }] });
  assert.deepStrictEqual(list.module, [mod(m1), mod(m2)]);
  assert.strictEqual(await count(api, "vocab_list_modules"), 2);

  const put = await api.ok("PUT", `/vocab/${list.id}`, { module: [{ id: m2.id }, { moduleid: m2.id }, { id: m1.id }, { moduleid: m1.id }] });
  assert.deepStrictEqual(put.module, [mod(m2), mod(m1)]);
  assert.deepStrictEqual((await api.ok("GET", "/vocab"))[0].module, [mod(m2), mod(m1)]);
  assert.strictEqual(await count(api, "vocab_list_modules"), 2);
});

test("PUT vocab is partial: only name and module, only when present; the list keeps its contents and place", async () => {
  const api = await ready();
  const { m1, m2, w } = await world(api);
  const first = await api.ok("POST", "/vocab", { name: "Liste 1", module: [{ moduleid: m1.id }] });
  const second = await api.ok("POST", "/vocab", { name: "Liste 2" });
  await api.ok("PUT", `/vocablist/${first.id}`, { nounlist: [{ posid: w.kind.id }] });
  const filled = { ...first, nounlist: [entry(w.kind)] };

  assert.deepStrictEqual(await api.ok("PUT", `/vocab/${first.id}`, {}), filled);
  assert.deepStrictEqual(await api.ok("PUT", `/vocab/${first.id}`, { other: "ignored", nounlist: [] }), filled, "PUT vocab never touches the baskets");
  assert.deepStrictEqual(await api.ok("PUT", `/vocab/${first.id}`, { name: "Liste eins" }), { ...filled, name: "Liste eins" });
  assert.deepStrictEqual(await api.ok("PUT", `/vocab/${first.id}`, { module: [{ moduleid: m2.id }] }), { ...filled, name: "Liste eins", module: [mod(m2)] });
  assert.deepStrictEqual(await api.ok("PUT", `/vocab/${first.id}`, { module: [] }), { ...filled, name: "Liste eins", module: [] });
  assert.deepStrictEqual(await api.ok("PUT", `/vocab/${first.id}`, { name: null }), { ...filled, name: null, module: [] });

  assert.deepStrictEqual(idsOf(await api.ok("GET", "/vocab")), [first.id, second.id], "an update doesn't move a list (R31)");
  await api.refused(404, "PUT", "/vocab/vl99", { name: "x" });
  await api.refused(404, "PUT", "/vocab/VL1", { name: "x" });
});

test("an unknown module is 400: POST stores nothing and PUT changes nothing (deliberate difference 1)", async () => {
  const api = await ready();
  const { m1, m2 } = await world(api);

  for (const module of [[{ moduleid: "m99" }], [{ id: "M1" }], [{ moduleid: m1.id }, { moduleid: "m1 " }]]) {
    await api.refused(400, "POST", "/vocab", { name: "A", module });
  }
  assert.strictEqual(await count(api, "vocab_lists"), 0);
  assert.strictEqual(await count(api, "vocab_list_modules"), 0);
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), []);

  const list = await api.ok("POST", "/vocab", { name: "A", module: [{ moduleid: m1.id }] });
  await api.refused(400, "PUT", `/vocab/${list.id}`, { name: "B", module: [{ moduleid: m2.id }, { moduleid: "m99" }] });
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), [list], "neither the name nor the modules changed (R11)");
});

test("names: one never sent reads as null (difference 4); a non-string is 400 (P11); over 255 characters is 400 (P12)", async () => {
  const api = await ready();
  await world(api);
  const list = await api.ok("POST", "/vocab", {});
  assert.deepStrictEqual(list, { id: "vl1", name: null, module: [], ...EMPTY });
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), [list]);

  for (const name of [...BAD_TEXT, "x".repeat(256), "ä".repeat(256)]) {
    await api.refused(400, "POST", "/vocab", { name });
    await api.refused(400, "PUT", `/vocab/${list.id}`, { name });
  }
  assert.strictEqual(await count(api, "vocab_lists"), 1);
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), [list]);

  for (const name of ["ä".repeat(255), "😀".repeat(255), "Wörter 😀", ""]) {
    assert.strictEqual((await api.ok("PUT", `/vocab/${list.id}`, { name })).name, name);
    assert.strictEqual((await api.ok("GET", "/vocab"))[0].name, name, "round-trips unchanged");
  }
});

test("a body that isn't a JSON object is 400 on POST vocab, PUT vocab and PUT vocablist (P11)", async () => {
  const api = await ready();
  await world(api);
  const list = await api.ok("POST", "/vocab", { name: "A" });
  for (const raw of NON_OBJECT_BODIES) {
    await api.refused(400, "POST", "/vocab", raw);
    await api.refused(400, "PUT", `/vocab/${list.id}`, raw);
    await api.refused(400, "PUT", `/vocablist/${list.id}`, raw);
  }
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), [list]);
});

test("PUT vocablist fills the baskets from the dictionary, keeps order, duplicates and each modifier's pos; an absent basket is cleared", async () => {
  const api = await ready();
  const { m1, w } = await world(api);
  const list = await api.ok("POST", "/vocab", { name: "Liste 1", module: [{ moduleid: m1.id }] });

  const full = await api.ok("PUT", `/v1.2/vocablist/${list.id}?hash=placeholder`, {
    nounlist: [{ posid: w.haus.id }, { posid: w.kind.id }, { posid: w.haus.id }, { posid: w.strasse.id, spelling: "falsch" }],
    verblist: [{ posid: w.gehen.id }],
    modifierlist: [
      { posid: w.der.id, pos: "article" },
      { posid: w.schnell.id, pos: "modifier" },
      { posid: w.ich.id, pos: "pronoun" },
      { posid: w.mit.id, pos: "preposition" },
      { posid: w.der.id, pos: "article" },
      { posid: w.mit.id },
    ],
  });
  const expected = {
    id: list.id,
    name: "Liste 1",
    module: [mod(m1)],
    nounlist: [entry(w.haus), entry(w.kind), entry(w.haus), entry(w.strasse)],
    verblist: [entry(w.gehen)],
    modifierlist: [entry(w.der), entry(w.schnell), entry(w.ich), entry(w.mit), entry(w.der), entry(w.mit, "preposition")],
  };
  assert.deepStrictEqual(full, expected, "a body entry's spelling is ignored; the dictionary's is used");
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), [expected]);
  for (const item of full.nounlist) assert.strictEqual(typeof item.posid, "string");

  // Only nounlist present: verblist and modifierlist are cleared, and the nouns are replaced, not appended.
  const nounsOnly = await api.ok("PUT", `/vocablist/${list.id}`, { nounlist: [{ posid: w.kind.id }, { posid: w.kind.id }] });
  assert.deepStrictEqual(nounsOnly, { ...expected, nounlist: [entry(w.kind), entry(w.kind)], verblist: [], modifierlist: [] });
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), [nounsOnly]);

  const emptied = await api.ok("PUT", `/vocablist/${list.id}`, {});
  assert.deepStrictEqual(emptied, { ...expected, ...EMPTY });
  assert.strictEqual(await count(api, "vocab_entries"), 0);
  assert.deepStrictEqual((await api.ok("GET", "/vocab"))[0].module, [mod(m1)], "PUT vocablist leaves the metadata alone");
});

test("PUT vocablist with an unknown posid, or a bad pos in its last entry, is 400 and the old contents stay (R11, P11, P12)", async () => {
  const api = await ready();
  const { w } = await world(api);
  const list = await api.ok("POST", "/vocab", { name: "Liste 1" });
  const saved = await api.ok("PUT", `/vocablist/${list.id}`, {
    nounlist: [{ posid: w.kind.id }, { posid: w.haus.id }],
    verblist: [{ posid: w.gehen.id }],
    modifierlist: [{ posid: w.der.id, pos: "article" }],
  });
  const entriesBefore = await count(api, "vocab_entries");

  const good = { nounlist: [{ posid: w.haus.id }], verblist: [], modifierlist: [{ posid: w.schnell.id, pos: "modifier" }] };
  for (const lastModifier of [
    { posid: "999" },
    { posid: `0${w.kind.id}` },
    { posid: `${w.kind.id} ` },
    { posid: w.mit.id, pos: "p".repeat(33) },
    { posid: w.mit.id, pos: 5 },
    { posid: w.mit.id, pos: { de: "Präposition" } },
  ]) {
    await api.refused(400, "PUT", `/vocablist/${list.id}`, { ...good, modifierlist: [...good.modifierlist, lastModifier] });
    assert.deepStrictEqual(await api.ok("GET", "/vocab"), [saved], `after ${JSON.stringify(lastModifier)}`);
    assert.strictEqual(await count(api, "vocab_entries"), entriesBefore);
  }
  await api.refused(400, "PUT", `/vocablist/${list.id}`, { nounlist: [{ posid: w.kind.id }, { posid: "nope" }] });
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), [saved]);

  // A pos of exactly 32 characters fits.
  const fits = await api.ok("PUT", `/vocablist/${list.id}`, { modifierlist: [{ posid: w.mit.id, pos: "p".repeat(32) }] });
  assert.deepStrictEqual(fits.modifierlist, [entry(w.mit, "p".repeat(32))]);
});

test("vocablist: an unknown list is 404, and any method but PUT is 405", async () => {
  const api = await ready();
  const { w } = await world(api);
  const list = await api.ok("POST", "/vocab", { name: "A" });
  await api.refused(404, "PUT", "/vocablist/vl99", { nounlist: [{ posid: w.kind.id }] });
  await api.refused(404, "PUT", "/vocablist/VL1", { nounlist: [] });
  await api.refused(405, "GET", `/vocablist/${list.id}`);
  await api.refused(405, "POST", `/vocablist/${list.id}`, { nounlist: [] });
  await api.refused(405, "DELETE", `/vocablist/${list.id}`);
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), [list]);
});

test("a list reads each word's current spelling after a rename (deliberate difference 2)", async () => {
  const api = await ready();
  const { w } = await world(api);
  const list = await api.ok("POST", "/vocab", { name: "A" });
  await api.ok("PUT", `/vocablist/${list.id}`, { nounlist: [{ posid: w.kind.id }, { posid: w.haus.id }], modifierlist: [{ posid: w.der.id, pos: "article" }] });

  await api.ok("PUT", `/word/noun/${w.kind.id}`, { spelling: "Kinder" });
  await api.ok("PUT", `/word/article/${w.der.id}`, { spelling: "die" });
  const [read] = await api.ok("GET", "/vocab");
  assert.deepStrictEqual(read.nounlist, [{ posid: w.kind.id, spelling: "Kinder", pos: "noun" }, entry(w.haus)]);
  assert.deepStrictEqual(read.modifierlist, [{ posid: w.der.id, spelling: "die", pos: "article" }]);
});

test("deleting a word removes it from every basket of every list and keeps the rest in order (R6)", async () => {
  const api = await ready();
  const { w } = await world(api);
  const a = await api.ok("POST", "/vocab", { name: "A" });
  const b = await api.ok("POST", "/vocab", { name: "B" });
  await api.ok("PUT", `/vocablist/${a.id}`, {
    nounlist: [{ posid: w.kind.id }, { posid: w.haus.id }, { posid: w.kind.id }, { posid: w.strasse.id }],
    verblist: [{ posid: w.gehen.id }],
    modifierlist: [{ posid: w.kind.id, pos: "noun" }, { posid: w.der.id, pos: "article" }],
  });
  await api.ok("PUT", `/vocablist/${b.id}`, { nounlist: [{ posid: w.strasse.id }, { posid: w.kind.id }] });

  assert.deepStrictEqual(await api.ok("DELETE", `/word/noun/${w.kind.id}`), { deleted: w.kind.id });
  const lists = await api.ok("GET", "/vocab");
  assert.deepStrictEqual(idsOf(lists), [a.id, b.id], "both lists survive");
  assert.deepStrictEqual(lists[0].nounlist, [entry(w.haus), entry(w.strasse)]);
  assert.deepStrictEqual(lists[0].verblist, [entry(w.gehen)]);
  assert.deepStrictEqual(lists[0].modifierlist, [entry(w.der)]);
  assert.deepStrictEqual(lists[1].nounlist, [entry(w.strasse)]);
  assert.strictEqual(await count(api, "vocab_entries"), 5);
  await api.refused(400, "PUT", `/vocablist/${a.id}`, { nounlist: [{ posid: w.kind.id }] });
});

test("deleting a module drops it from every list's modules, and a course delete drops its modules; the lists stay (R6)", async () => {
  const api = await ready();
  const { c1, m1, m2, m3, w } = await world(api);
  const a = await api.ok("POST", "/vocab", { name: "A", module: [{ moduleid: m1.id }, { moduleid: m2.id }, { moduleid: m3.id }] });
  const b = await api.ok("POST", "/vocab", { name: "B", module: [{ moduleid: m1.id }] });
  await api.ok("PUT", `/vocablist/${b.id}`, { nounlist: [{ posid: w.kind.id }] });

  await api.ok("DELETE", `/module/${m1.id}`);
  let lists = await api.ok("GET", "/vocab");
  assert.deepStrictEqual(idsOf(lists), [a.id, b.id]);
  assert.deepStrictEqual(lists[0].module, [mod(m2), mod(m3)]);
  assert.deepStrictEqual(lists[1].module, []);
  assert.deepStrictEqual(lists[1].nounlist, [entry(w.kind)], "contents are untouched");

  await api.ok("DELETE", `/course/${c1.id}`);
  lists = await api.ok("GET", "/vocab");
  assert.deepStrictEqual(idsOf(lists), [a.id, b.id]);
  assert.deepStrictEqual(lists[0].module, [mod(m2)], "m3 went with its course");
});

test("DELETE vocab answers { deleted }, takes its contents and modules with it, and leaves the other lists", async () => {
  const api = await ready();
  const { m1, w } = await world(api);
  const a = await api.ok("POST", "/vocab", { name: "A", module: [{ moduleid: m1.id }] });
  const b = await api.ok("POST", "/vocab", { name: "B", module: [{ moduleid: m1.id }] });
  await api.ok("PUT", `/vocablist/${a.id}`, { nounlist: [{ posid: w.kind.id }], verblist: [{ posid: w.gehen.id }] });
  const bFilled = await api.ok("PUT", `/vocablist/${b.id}`, { nounlist: [{ posid: w.haus.id }] });

  assert.deepStrictEqual(await api.ok("DELETE", `/v1.2/vocab/${a.id}?hash=placeholder`), { deleted: a.id });
  assert.deepStrictEqual(await api.ok("GET", "/vocab"), [bFilled]);
  assert.strictEqual(await count(api, "vocab_entries"), 1);
  assert.strictEqual(await count(api, "vocab_list_modules"), 1);
  assert.strictEqual((await api.ok("GET", "/word")).words.length, 8, "the words stay in the dictionary");

  await api.refused(404, "DELETE", `/vocab/${a.id}`);
  await api.refused(404, "DELETE", "/vocab/VL2");
  await api.refused(404, "PUT", `/vocablist/${a.id}`, { nounlist: [] });
});

// R31 and R3 over generated writes: lists in creation order whatever the counter, modules and entries in the
// order saved (a repeated module once, at its first place), updates don't move a list, and every id is a string.
test("[PROPERTY] R31, R3: generated lists keep creation order, saved nested order, and string ids", async () => {
  await ready();
  const MODULES = ["m1", "m2", "m3"];
  const WORDS = ["kind", "haus", "gehen", "schnell", "der", "mit", "ich", "strasse"];
  const BASKET = { noun: "nounlist", verb: "verblist" };

  const listArb = fc.record({
    name: fc.string({ unit: "grapheme", maxLength: 10 }),
    modules: fc.array(fc.constantFrom(...MODULES), { maxLength: 5 }),
    useIdKey: fc.boolean(),
    entries: fc.array(fc.constantFrom(...WORDS), { maxLength: 7 }),
  });
  const updateArb = fc.record({
    index: fc.nat(),
    kind: fc.constantFrom("rename", "reverse", "modules"),
    name: fc.string({ unit: "grapheme", maxLength: 10 }),
    modules: fc.array(fc.constantFrom(...MODULES), { maxLength: 4 }),
  });
  const arb = fc.record({
    counter: fc.integer({ min: 1, max: 12 }),
    lists: fc.array(listArb, { minLength: 2, maxLength: 4 }),
    updates: fc.array(updateArb, { maxLength: 4 }),
  });

  const firstPlaces = (ids) => ids.filter((id, i) => ids.indexOf(id) === i);
  const moduleBody = (ids, useIdKey) => ids.map((id) => (useIdKey ? { id } : { moduleid: id }));

  await fc.assert(
    fc.asyncProperty(arb, async ({ counter, lists, updates }) => {
      const api = await ready();
      const env = await world(api);
      const modules = { m1: env.m1, m2: env.m2, m3: env.m3 };
      await api.sql("INSERT INTO id_counters (`name`, `next`) VALUES ('vocab', ?) ON DUPLICATE KEY UPDATE `next` = VALUES(`next`)", [counter]);

      const contents = (keys) => {
        const out = { nounlist: [], verblist: [], modifierlist: [] };
        for (const key of keys) {
          const word = env.w[key];
          out[BASKET[word.pos] || "modifierlist"].push({ key, pos: word.pos });
        }
        return out;
      };
      const vocablistBody = (baskets) =>
        Object.fromEntries(Object.entries(baskets).map(([b, items]) => [b, items.map(({ key, pos }) => ({ posid: env.w[key].id, pos }))]));

      const model = [];
      for (const [i, l] of lists.entries()) {
        const created = await api.ok("POST", "/vocab", { name: l.name, module: moduleBody(l.modules, l.useIdKey) });
        assert.strictEqual(created.id, `vl${counter + i}`);
        const baskets = contents(l.entries);
        await api.ok("PUT", `/vocablist/${created.id}`, vocablistBody(baskets));
        model.push({ id: created.id, name: l.name, modules: firstPlaces(l.modules), baskets });
      }
      for (const u of updates) {
        const target = model[u.index % model.length];
        if (u.kind === "rename") {
          await api.ok("PUT", `/vocab/${target.id}`, { name: u.name });
          target.name = u.name;
        } else if (u.kind === "modules") {
          await api.ok("PUT", `/vocab/${target.id}`, { module: moduleBody(u.modules, false) });
          target.modules = firstPlaces(u.modules);
        } else {
          const reversed = Object.fromEntries(Object.entries(target.baskets).map(([b, items]) => [b, [...items].reverse()]));
          await api.ok("PUT", `/vocablist/${target.id}`, vocablistBody(reversed));
          target.baskets = reversed;
        }
      }

      const got = await api.ok("GET", "/vocab");
      assertIdTypes(got, "GET vocab");
      const expected = model.map((m) => ({
        id: m.id,
        name: m.name,
        module: m.modules.map((id) => mod(modules[id])),
        ...Object.fromEntries(Object.entries(m.baskets).map(([b, items]) => [b, items.map(({ key, pos }) => entry(env.w[key], pos))])),
      }));
      assert.deepStrictEqual(got, expected);
    }),
    { numRuns: 8, endOnFailure: true }
  );
});
