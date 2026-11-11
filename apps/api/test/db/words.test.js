"use strict";

// The dictionary and stat on MySQL (plan.md A4; R1, R3, R7, R11, R30, R31, P11, P12, P25, P26; design.md
// "Write semantics" and deliberate difference 5). Needs a real MySQL: run through scripts/test-db.sh. Without
// its variables every test here FAILS. None skips.
//
// CONTRACTS THE IMPLEMENTER MUST MEET (tests can't be edited once committed)
//
// `node src/server.js` serves the real route (A4's one line in main()), under AUTH_MODE=none, against a
// database it has migrated itself. Tests talk HTTP to it, and read or set rows with root SQL on the side.
//
// id_counters (name, next): `next` is the NEXT id to hand out, as the mock's counters are. The row for words is
// named `word`, as in the mock's counters and the snapshot format's "counters". A missing row starts at 1, as
// the mock's `db.counters[key] || 1`. The row is read FOR UPDATE inside the write's transaction.
//
// Tables these tests INSERT into directly: id_counters (name, next); assignments (id, name, published, start).
//
// Words (the mock's semantics, apps/admin/mock-backend/server.js "dictionary"):
//   GET word, and GET word/<anything but spelling>/...: { words: [...] } in creation order.
//   A word reads as { ...the fields it was saved with, id, posid: id, pos, spelling }, with `spelling` left out
//   when it was never sent and null when null was sent (P26).
//   GET word/spelling?spelling=X: exactly the six POS buckets, each its matching words in creation order.
//   Matching is X.toLowerCase() === spelling.toLowerCase(), computed as JavaScript does, and otherwise exact.
//   POST word/<pos>: pos lowercased from the path, 404 unless one of the six; link defaults to [].
//   PUT word/<anything>/<id>: merges the body into the stored word; pos from the body (lowercased) or kept;
//   a body id or posid is ignored. DELETE word/<anything>/<id>: { deleted: id }. Unknown id: 404.

const { test } = require("node:test");
const assert = require("node:assert");
const { sharedApi, sleep } = require("../support/api");

const ready = sharedApi(["src/repo/words.js"]);

const POS = ["noun", "verb", "modifier", "article", "preposition", "pronoun"];
const EMPTY_BUCKETS = { noun: [], verb: [], modifier: [], article: [], preposition: [], pronoun: [] };

const lookup = (api, spelling) => api.ok("GET", `/word/spelling?spelling=${encodeURIComponent(spelling)}`);
const allWords = async (api) => (await api.ok("GET", "/word")).words;
const idsOf = (list) => list.map((w) => w.id);
// Every word a lookup returned, bucket by bucket, as [pos, id] pairs.
const found = (buckets) => Object.entries(buckets).flatMap(([pos, list]) => list.map((w) => [pos, w.id]));

test("POST word/{pos} gives id = posid as a string, takes pos from the path lowercased, and defaults link to []", async () => {
  const api = await ready();
  const kind = { spelling: "Kind", gender: "neuter", plural: "Kinder", weak: 0, form: ["Kind", "Kindes"] };
  const created = await api.ok("POST", "/v1.2/word/Noun?hash=placeholder", kind);
  assert.deepStrictEqual(created, { ...kind, id: "1", posid: "1", pos: "noun", link: [] });

  const gehen = { spelling: "gehen", auxiliary: "sein", link: ["laufen"] };
  const second = await api.ok("POST", "/word/verb", gehen);
  assert.deepStrictEqual(second, { ...gehen, id: "2", posid: "2", pos: "verb" });

  assert.deepStrictEqual(await api.ok("GET", "/v1.2/word?hash=placeholder"), { words: [created, second] });
  for (const w of await allWords(api)) {
    assert.strictEqual(typeof w.id, "string");
    assert.strictEqual(w.posid, w.id);
  }
});

test("POST word with a missing or unknown part of speech is 404, as the mock, and stores nothing", async () => {
  const api = await ready();
  await api.refused(404, "POST", "/word/adjective", { spelling: "schnell" });
  await api.refused(404, "POST", "/word", { spelling: "schnell" });
  assert.deepStrictEqual(await allWords(api), []);
});

test("GET word/spelling answers all six POS buckets, empty ones included", async () => {
  const api = await ready();
  assert.deepStrictEqual(await lookup(api, "nichts"), EMPTY_BUCKETS);
  await api.ok("POST", "/word/noun", { spelling: "Kind" });
  assert.deepStrictEqual(await lookup(api, "nichts"), EMPTY_BUCKETS);
  const buckets = await lookup(api, "Kind");
  assert.deepStrictEqual(Object.keys(buckets).sort(), [...POS].sort());
});

test("every POS bucket is filled, several entries per bucket, in creation order, each the whole word", async () => {
  const api = await ready();
  const made = {};
  for (const pos of POS) made[pos] = [await api.ok("POST", `/word/${pos}`, { spelling: "der", note: `${pos} 1` })];
  made.article.push(await api.ok("POST", "/word/article", { spelling: "Der", note: "article 2" }));
  made.noun.push(await api.ok("POST", "/word/noun", { spelling: "DER", note: "noun 2" }));
  await api.ok("POST", "/word/noun", { spelling: "die" });

  const buckets = await lookup(api, "der");
  assert.deepStrictEqual(buckets, made);
  // The bucket entries are the dictionary's words, unchanged.
  const byId = new Map((await allWords(api)).map((w) => [w.id, w]));
  for (const list of Object.values(buckets)) for (const w of list) assert.deepStrictEqual(w, byId.get(w.id));
});

test("spelling lookup lowercases as JavaScript does and is otherwise exact: KIND finds Kind, schon isn't schön, Straße isn't Strasse (R30)", async () => {
  const api = await ready();
  const kind = await api.ok("POST", "/word/noun", { spelling: "Kind" });
  const schoen = await api.ok("POST", "/word/modifier", { spelling: "schön" });
  const strasse1 = await api.ok("POST", "/word/noun", { spelling: "Straße" });
  const strasse2 = await api.ok("POST", "/word/noun", { spelling: "Strasse" });
  const emoji = await api.ok("POST", "/word/noun", { spelling: "Größe 😀" });

  for (const q of ["KIND", "kind", "Kind", "kInD"]) assert.deepStrictEqual(found(await lookup(api, q)), [["noun", kind.id]], q);
  for (const q of ["Kind ", " Kind", "Kinder", "Kin", "K"]) assert.deepStrictEqual(found(await lookup(api, q)), [], JSON.stringify(q));

  assert.deepStrictEqual(found(await lookup(api, "schon")), [], "schon must not find schön");
  assert.deepStrictEqual(found(await lookup(api, "SCHÖN")), [["modifier", schoen.id]]);

  assert.deepStrictEqual(found(await lookup(api, "straße")), [["noun", strasse1.id]], "straße finds Straße only");
  assert.deepStrictEqual(found(await lookup(api, "STRASSE")), [["noun", strasse2.id]], "STRASSE finds Strasse only");
  assert.deepStrictEqual(found(await lookup(api, "STRAẞE")), [["noun", strasse1.id]], "capital ẞ lowercases to ß");

  assert.deepStrictEqual(found(await lookup(api, "GRÖSSE 😀")), []);
  assert.deepStrictEqual(found(await lookup(api, "GRÖßE 😀")), [["noun", emoji.id]]);
  const stored = (await allWords(api)).find((w) => w.id === emoji.id);
  assert.strictEqual(stored.spelling, "Größe 😀", "umlaut, ß and emoji round-trip unchanged");
});

test("a spelling whose lowercase is longer than itself saves at 255 characters and is found (P12: spelling_lc 512)", async () => {
  const api = await ready();
  const long = "İ".repeat(255); // "İ".toLowerCase() is two code points
  assert.strictEqual(long.toLowerCase().length, 510);
  const word = await api.ok("POST", "/word/noun", { spelling: long });
  assert.strictEqual(word.spelling, long);
  assert.deepStrictEqual(found(await lookup(api, long)), [["noun", word.id]]);
  assert.deepStrictEqual(found(await lookup(api, long.toLowerCase())), [["noun", word.id]]);
  assert.deepStrictEqual(found(await lookup(api, "i".repeat(255))), []);
});

test("P26: a spelling never sent is left out on read, null reads as null, and both match only an empty lookup", async () => {
  const api = await ready();
  const absent = await api.ok("POST", "/word/noun", { gender: "neuter" });
  const nulled = await api.ok("POST", "/word/noun", { spelling: null, gender: "masculine" });
  const named = await api.ok("POST", "/word/noun", { spelling: "Kind" });

  const [a, n] = await allWords(api);
  assert.strictEqual(a.id, absent.id);
  assert.ok(!Object.prototype.hasOwnProperty.call(a, "spelling"), `absent spelling must be left out, got ${JSON.stringify(a)}`);
  assert.deepStrictEqual(a, { gender: "neuter", id: absent.id, posid: absent.id, pos: "noun", link: [] });
  assert.strictEqual(n.id, nulled.id);
  assert.ok(Object.prototype.hasOwnProperty.call(n, "spelling"), "a null spelling is kept");
  assert.strictEqual(n.spelling, null);

  assert.deepStrictEqual(found(await lookup(api, "")), [["noun", absent.id], ["noun", nulled.id]]);
  assert.deepStrictEqual(found(await api.ok("GET", "/word/spelling")), [["noun", absent.id], ["noun", nulled.id]]);
  assert.deepStrictEqual(found(await lookup(api, "null")), []);
  assert.deepStrictEqual(found(await lookup(api, "kind")), [["noun", named.id]]);
});

test("PUT word merges into the stored word, ignores originalPos, and takes pos from the body, lowercased", async () => {
  const api = await ready();
  const kind = await api.ok("POST", "/word/noun", { spelling: "Kind", gender: "neuter", plural: "Kinder", link: ["Kinder"] });
  const other = await api.ok("POST", "/word/verb", { spelling: "spielen" });

  // The path's pos (verb) is wrong for this noun and ignored; with no pos in the body it stays noun.
  const merged = await api.ok("PUT", `/word/verb/${kind.id}`, { plural: "Kinderlein", meaning: "child" });
  const expected = { spelling: "Kind", gender: "neuter", plural: "Kinderlein", meaning: "child", link: ["Kinder"], id: kind.id, posid: kind.id, pos: "noun" };
  assert.deepStrictEqual(merged, expected);
  assert.deepStrictEqual(await allWords(api), [expected, other]);

  const retyped = await api.ok("PUT", `/word/adjective/${kind.id}`, { pos: "VERB" });
  assert.deepStrictEqual(retyped, { ...expected, pos: "verb" });
  assert.deepStrictEqual(found(await lookup(api, "kind")), [["verb", kind.id]], "the lookup follows the new pos");
  assert.deepStrictEqual(await allWords(api), [{ ...expected, pos: "verb" }, other]);
});

test("PUT word updates what the spelling lookup finds", async () => {
  const api = await ready();
  const word = await api.ok("POST", "/word/noun", { spelling: "Kind" });
  await api.ok("PUT", `/word/noun/${word.id}`, { spelling: "Hund" });
  assert.deepStrictEqual(found(await lookup(api, "kind")), []);
  assert.deepStrictEqual(found(await lookup(api, "HUND")), [["noun", word.id]]);
});

test("a PUT word body's id or posid changes nothing: the path decides (deliberate difference 5)", async () => {
  const api = await ready();
  const word = await api.ok("POST", "/word/noun", { spelling: "Kind" });
  const out = await api.ok("PUT", `/word/noun/${word.id}`, { id: "999", posid: "998", spelling: "Hund" });
  assert.strictEqual(out.id, word.id);
  assert.strictEqual(out.posid, word.id);
  assert.strictEqual(out.spelling, "Hund");

  const words = await allWords(api);
  assert.deepStrictEqual(idsOf(words), [word.id]);
  assert.strictEqual(words[0].posid, word.id);
  assert.strictEqual(words[0].spelling, "Hund");
  await api.refused(404, "PUT", "/word/noun/999", { spelling: "Katze" });
  await api.refused(404, "PUT", "/word/noun/998", { spelling: "Katze" });
  assert.strictEqual((await api.ok("POST", "/word/noun", { spelling: "Maus" })).id, "2", "the counter is untouched");
});

test("PUT and DELETE on an unknown word id are 404, and ids compare exactly", async () => {
  const api = await ready();
  const word = await api.ok("POST", "/word/noun", { spelling: "Kind" });
  await api.refused(404, "PUT", "/word/noun/42", { spelling: "Hund" });
  await api.refused(404, "DELETE", "/word/noun/42");
  await api.refused(404, "PUT", `/word/noun/${word.id}%20`, { spelling: "Hund" });
  await api.refused(404, "DELETE", `/word/noun/0${word.id}`);
  assert.deepStrictEqual(await allWords(api), [word]);
});

test("DELETE word/{pos}/{id} answers { deleted: id }, whatever the path's pos, and the word is gone everywhere", async () => {
  const api = await ready();
  const kind = await api.ok("POST", "/word/noun", { spelling: "Kind" });
  const hund = await api.ok("POST", "/word/noun", { spelling: "Hund" });
  assert.deepStrictEqual(await api.ok("DELETE", `/v1.2/word/verb/${kind.id}?hash=placeholder`), { deleted: kind.id });
  assert.deepStrictEqual(await allWords(api), [hund]);
  assert.deepStrictEqual(await lookup(api, "kind"), EMPTY_BUCKETS);
  await api.refused(404, "DELETE", `/word/noun/${kind.id}`);
});

test("GET word lists words in creation order past id 10, an update doesn't move a row, and ids aren't the order (R31)", async () => {
  const api = await ready();
  for (let i = 1; i <= 12; i += 1) await api.ok("POST", "/word/noun", { spelling: `Wort${i}` });
  const expected = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];
  assert.deepStrictEqual(idsOf(await allWords(api)), expected);

  await api.ok("PUT", "/word/noun/2", { spelling: "zwei", pos: "verb" });
  await api.ok("PUT", "/word/noun/10", { spelling: "zehn" });
  const after = await allWords(api);
  assert.deepStrictEqual(idsOf(after), expected);
  assert.strictEqual(after[1].spelling, "zwei");
  assert.strictEqual(after[9].spelling, "zehn");

  // Counters set out of order: creation order still wins over numeric and lexical id order.
  await api.sql("UPDATE id_counters SET `next` = 100 WHERE `name` = 'word'");
  assert.strictEqual((await api.ok("POST", "/word/noun", { spelling: "hundert" })).id, "100");
  await api.sql("UPDATE id_counters SET `next` = 13 WHERE `name` = 'word'");
  assert.strictEqual((await api.ok("POST", "/word/noun", { spelling: "dreizehn" })).id, "13");
  assert.deepStrictEqual(idsOf(await allWords(api)), [...expected, "100", "13"]);

  // The spelling lookup's buckets keep creation order too.
  await api.ok("PUT", "/word/noun/12", { spelling: "Wort1" });
  await api.ok("PUT", "/word/noun/1", { note: "edited" });
  assert.deepStrictEqual(found(await lookup(api, "wort1")), [["noun", "1"], ["noun", "12"]]);
});

test("new word ids continue from the word counter; with no counter row they start at 1, as the mock", async () => {
  const api = await ready();
  assert.strictEqual((await api.ok("POST", "/word/noun", { spelling: "eins" })).id, "1");
  assert.strictEqual((await api.ok("POST", "/word/verb", { spelling: "zwei" })).id, "2");
  await api.sql("INSERT INTO id_counters (`name`, `next`) VALUES ('word', 70) ON DUPLICATE KEY UPDATE `next` = 70");
  assert.strictEqual((await api.ok("POST", "/word/noun", { spelling: "siebzig" })).id, "70");
  assert.strictEqual((await api.ok("POST", "/word/noun", { spelling: "einundsiebzig" })).id, "71");
  assert.deepStrictEqual(idsOf(await allWords(api)), ["1", "2", "70", "71"]);
});

test("the word counter is read FOR UPDATE: a POST waits for a transaction holding the row and uses its value", async () => {
  const api = await ready();
  await api.sql("INSERT INTO id_counters (`name`, `next`) VALUES ('word', 10)");
  const holder = await api.fresh.admin();
  try {
    await holder.beginTransaction();
    await holder.query("SELECT `next` FROM id_counters WHERE `name` = 'word' FOR UPDATE");
    await holder.query("UPDATE id_counters SET `next` = 500 WHERE `name` = 'word'");

    let settled = false;
    const pending = api.call("POST", "/word/noun", { spelling: "Kind" });
    pending.then(
      () => (settled = true),
      () => (settled = true)
    );
    await sleep(700);
    assert.strictEqual(settled, false, "POST word must wait while another transaction holds the counter row");
    await holder.commit();

    const res = await pending;
    assert.strictEqual(res.status, 200, res.text);
    assert.strictEqual(res.body.id, "500", "the id must come from the committed counter, not a snapshot read before the lock");
  } finally {
    await holder.end();
  }
  assert.strictEqual((await api.ok("POST", "/word/noun", { spelling: "Hund" })).id, "501");
});

test("GET word/{anything} returns every word, as the mock (P25)", async () => {
  const api = await ready();
  const a = await api.ok("POST", "/word/noun", { spelling: "Kind" });
  const b = await api.ok("POST", "/word/verb", { spelling: "gehen" });
  for (const target of ["/word/foo", "/word/noun/1", "/v1.2/word/foo?hash=placeholder"]) {
    assert.deepStrictEqual(await api.ok("GET", target), { words: [a, b] }, target);
  }
});

test("P11: a non-null, non-string spelling or pos is 400, and nothing changes", async () => {
  const api = await ready();
  for (const spelling of [5, true, { de: "Kind" }, ["Kind"]]) {
    await api.refused(400, "POST", "/word/noun", { spelling });
  }
  assert.deepStrictEqual(await allWords(api), []);

  const word = await api.ok("POST", "/word/noun", { spelling: "Kind", gender: "neuter" });
  for (const body of [{ spelling: 7 }, { spelling: { a: 1 } }, { pos: 3 }, { pos: { noun: true } }, { pos: ["verb"] }, { spelling: "Hund", pos: false }]) {
    await api.refused(400, "PUT", `/word/noun/${word.id}`, body);
  }
  assert.deepStrictEqual(await allWords(api), [word]);
  assert.deepStrictEqual(found(await lookup(api, "kind")), [["noun", word.id]]);
});

test("P12: a spelling over 255 characters or a pos over 32 is 400 and changes nothing; 255 characters save", async () => {
  const api = await ready();
  await api.refused(400, "POST", "/word/noun", { spelling: "x".repeat(256) });
  await api.refused(400, "POST", "/word/noun", { spelling: "ü".repeat(256) });
  assert.deepStrictEqual(await allWords(api), []);

  const word = await api.ok("POST", "/word/noun", { spelling: "ü".repeat(255) });
  const emoji = await api.ok("POST", "/word/noun", { spelling: "😀".repeat(255) });
  assert.deepStrictEqual(idsOf(await allWords(api)), [word.id, emoji.id]);
  assert.strictEqual((await allWords(api))[1].spelling, "😀".repeat(255));

  await api.refused(400, "PUT", `/word/noun/${word.id}`, { spelling: "y".repeat(256), gender: "neuter" });
  await api.refused(400, "PUT", `/word/noun/${word.id}`, { pos: "p".repeat(33), gender: "neuter" });
  assert.deepStrictEqual(await allWords(api), [word, emoji], "a refused PUT leaves the word as it was");
});

test("stat counts words, drafts and delayed publishes", async () => {
  const api = await ready();
  assert.deepStrictEqual(await api.ok("GET", "/stat"), { words: 0, drafts: 0, delayedPublishes: 0 });

  const a = await api.ok("POST", "/word/noun", { spelling: "Kind" });
  await api.ok("POST", "/word/verb", { spelling: "gehen" });
  await api.ok("POST", "/word/noun", { spelling: "Hund" });
  await api.ok("DELETE", `/word/noun/${a.id}`);

  // Assignments' routes arrive in A5, so these rows go in by SQL.
  const now = Date.now();
  const rows = [
    ["a1", "draft", 0, null],
    ["a2", "draft, start ahead", 0, now + 86400000],
    ["a3", "published, no start", 1, null],
    ["a4", "published, start ahead", 1, now + 86400000],
    ["a5", "published, start passed", 1, now - 86400000],
    ["a6", "published, start 0", 1, 0],
    ["a7", "published, start far ahead", 1, now + 365 * 86400000],
  ];
  for (const row of rows) {
    await api.sql("INSERT INTO assignments (`id`, `name`, `published`, `start`) VALUES (?, ?, ?, ?)", row);
  }
  assert.deepStrictEqual(await api.ok("GET", "/v1.2/stat?hash=placeholder"), { words: 2, drafts: 2, delayedPublishes: 2 });
});

test("stat is GET only: POST, PUT and DELETE are 405", async () => {
  const api = await ready();
  await api.refused(405, "POST", "/stat", {});
  await api.refused(405, "PUT", "/stat", {});
  await api.refused(405, "DELETE", "/stat");
});
