// Contract tests for the mock backend.
//
//   npm run test:mock
//
// Uses Node's built-in test runner (node:test, stable in Node 18+) so the mock
// backend keeps its zero-dependency promise.
//
// Each run spawns the server on an ephemeral port against a throwaway --data
// file, so tests never touch the dataset you are working with.

const { test, before, after, describe } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SERVER = path.join(__dirname, "..", "server.js");
const PORT = 3900 + (process.pid % 90);
const BASE = `http://127.0.0.1:${PORT}/v1.1`;
const HASH = "hash=test";

let proc;
let dataDir;

const api = async (p, opts = {}) => {
  const sep = p.includes("?") ? "&" : "?";
  const res = await fetch(`${BASE}${p}${sep}${HASH}`, {
    ...opts,
    headers: opts.body ? { "Content-Type": "application/json" } : undefined,
  });
  return { status: res.status, body: await res.json() };
};

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-mock-"));
  proc = spawn(process.execPath, [
    SERVER, "--port", String(PORT), "--data", path.join(dataDir, "data.json"), "--reset",
  ], { stdio: "ignore" });

  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`${BASE}/stat?${HASH}`);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error("mock backend did not start");
});

after(() => {
  if (proc) proc.kill();
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("shape contracts the apps depend on", () => {
  test("GET word wraps the list — both apps read data.words", async () => {
    const { status, body } = await api("/word");
    assert.equal(status, 200);
    assert.ok(Array.isArray(body.words), "expected { words: [...] }");
    assert.ok(body.words.length > 0);
  });

  test("GET word/spelling returns ALL SIX buckets even when empty", async () => {
    // Regression: gc-admin's vocab bulk add tested `data.noun || data.verb || ...`
    // to decide whether a spelling exists. Empty arrays are truthy, so every
    // unknown word was reported as "already in list" instead of "not found".
    // The real API returns all six keys too, so consumers must test .length.
    const { body } = await api("/word/spelling?spelling=Fahrrad");
    for (const pos of ["noun", "verb", "modifier", "article", "preposition", "pronoun"]) {
      assert.ok(Array.isArray(body[pos]), `bucket ${pos} must be present`);
      assert.equal(body[pos].length, 0, `bucket ${pos} must be empty for an unknown word`);
    }
    const hasAnyByLength = ["noun", "verb", "modifier", "article", "preposition", "pronoun"]
      .some((p) => body[p].length > 0);
    assert.equal(hasAnyByLength, false, "length test must report the word as absent");
  });

  test("assignment-admin/{id} is an object, assignment-student/{id} is an array", async () => {
    const admin = await api("/assignment-admin/201");
    assert.equal(Array.isArray(admin.body), false, "admin detail must be an object");
    assert.ok(Array.isArray(admin.body.position));

    const student = await api("/assignment-student/201");
    assert.ok(Array.isArray(student.body), "student detail must be an array — app reads data[0]");
    assert.equal(student.body[0].id, "201");
  });

  test("student endpoints hide unpublished assignments", async () => {
    const list = await api("/assignment-student");
    assert.equal(list.body.some((a) => a.id === "103"), false, "103 is unpublished");

    const detail = await api("/assignment-student/103");
    assert.deepEqual(detail.body, [], "unpublished detail must be an empty array");

    const admin = await api("/assignment-admin");
    assert.ok(admin.body.some((a) => a.id === "103"), "admin still sees it");
  });

  test("failed writes carry MSG — submissionMSG reads data.data.MSG", async () => {
    const { status, body } = await api("/assignment-admin/does-not-exist", { method: "DELETE" });
    assert.equal(status, 404);
    assert.equal(typeof body.MSG, "string");
  });
});

describe("vocab lists", () => {
  test("a vocab entry's posid is the dictionary entry's id", async () => {
    // Regression: the seed once gave words a separate posid namespace ("n1"
    // beside id "1"). gc-admin sends the dictionary id as posid, so nothing
    // resolved and every save silently wrote an empty list.
    const words = (await api("/word")).body.words;
    const ids = new Set(words.map((w) => w.id));
    const lists = (await api("/vocab")).body;
    assert.ok(lists.length > 0);
    for (const list of lists) {
      for (const key of ["nounlist", "verblist", "modifierlist"]) {
        for (const item of list[key]) {
          assert.ok(ids.has(item.posid),
            `${list.id}.${key} posid ${item.posid} matches no dictionary word id`);
        }
      }
    }
  });

  test("PUT vocablist hydrates spellings from bare dictionary ids", async () => {
    const created = await api("/vocab", {
      method: "POST",
      body: JSON.stringify({ name: "Test List", module: [{ moduleid: "m1" }] }),
    });
    const id = created.body.id;
    assert.equal(typeof id, "string", "POST vocab must return a string id");

    // Exactly what gc-admin sends: posid only, no spelling.
    const saved = await api(`/vocablist/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        nounlist: [{ posid: "1" }],
        verblist: [{ posid: "15" }],
        modifierlist: [{ posid: "38", pos: "article" }],
      }),
    });
    assert.equal(saved.body.nounlist.length, 1, "words must not be dropped");
    assert.equal(saved.body.nounlist[0].spelling, "Professorin");
    assert.equal(saved.body.verblist[0].spelling, "lesen");
    assert.equal(saved.body.modifierlist[0].spelling, "der");
    assert.equal(saved.body.modifierlist[0].pos, "article");
  });

  test("POST vocab returns an id findable by strict equality in GET vocab", async () => {
    // addVocabList re-fetches and filters with item.id === id; a number id here
    // would match nothing and stall the wizard at step 1.
    const { body } = await api("/vocab", {
      method: "POST",
      body: JSON.stringify({ name: "Strict Equality", module: [] }),
    });
    const all = (await api("/vocab")).body;
    assert.equal(all.filter((v) => v.id === body.id).length, 1);
  });

  test("vocab joins into the student assignment keyed by id", async () => {
    const { body } = await api("/assignment-student/201");
    const vocab = body[0].vocab;
    assert.ok(vocab, "vocab-list assignments must carry vocab");
    for (const key of ["nounlist", "verblist", "modifierlist"]) {
      for (const w of vocab[key]) {
        // ConstructSentence keys each basket button off word.id.
        assert.ok(w.id, `${key} entry must expose id`);
        assert.ok(w.spelling, `${key} entry must expose spelling`);
      }
    }
  });

  test("passage assignments carry vocab: null", async () => {
    const { body } = await api("/assignment-student/102");
    assert.equal(body[0].vocab, null);
    assert.ok(body[0].passage.includes("{Sentence 1}"));
  });
});

describe("dictionary writes", () => {
  test("a created word gets posid === id and is findable by spelling", async () => {
    const created = await api("/word/noun", {
      method: "POST",
      body: JSON.stringify({ spelling: "Testwort", definition: "test", gender: "Neuter" }),
    });
    assert.equal(created.body.posid, created.body.id, "posid must mirror id");

    const found = await api("/word/spelling?spelling=Testwort");
    assert.equal(found.body.noun.length, 1);
    assert.equal(found.body.noun[0].id, created.body.id);
  });

  test("PUT word/{originalPos}/{id} moves the entry to a new bucket", async () => {
    const created = await api("/word/noun", {
      method: "POST",
      body: JSON.stringify({ spelling: "Wandelwort", definition: "x", gender: "Neuter" }),
    });
    const id = created.body.id;

    await api(`/word/noun/${id}`, {
      method: "PUT",
      body: JSON.stringify({ spelling: "Wandelwort", definition: "x", pos: "modifier", tmp: "Manner" }),
    });

    const found = await api("/word/spelling?spelling=Wandelwort");
    assert.equal(found.body.noun.length, 0, "must leave the old bucket");
    assert.equal(found.body.modifier.length, 1, "must appear in the new one");
  });

  test("deleting a word removes it from vocab lists", async () => {
    const created = await api("/word/noun", {
      method: "POST",
      body: JSON.stringify({ spelling: "Kurzwort", definition: "x", gender: "Neuter" }),
    });
    const wordId = created.body.id;

    const list = await api("/vocab", {
      method: "POST",
      body: JSON.stringify({ name: "Cascade", module: [] }),
    });
    await api(`/vocablist/${list.body.id}`, {
      method: "PUT",
      body: JSON.stringify({ nounlist: [{ posid: wordId }], verblist: [], modifierlist: [] }),
    });

    await api(`/word/noun/${wordId}`, { method: "DELETE" });

    const after = (await api("/vocab")).body.find((v) => v.id === list.body.id);
    assert.equal(after.nounlist.length, 0, "dangling reference must be cleaned up");
  });

  for (const pos of ["constructor", "__proto__"]) {
    test(`a word re-typed to pos "${pos}" still answers GET word/spelling (no inherited-member collision)`, async () => {
      const spelling = `Proto${pos.replace(/_/g, "")}`;
      const made = await api("/word/noun", { method: "POST", body: JSON.stringify({ spelling }) });
      assert.equal(made.status, 200);
      const put = await api(`/word/noun/${made.body.id}`, { method: "PUT", body: JSON.stringify({ pos }) });
      assert.equal(put.status, 200);
      const { status, body } = await api(`/word/spelling?spelling=${spelling}`);
      assert.equal(status, 200);
      assert.deepEqual(Object.keys(body), ["noun", "verb", "modifier", "article", "preposition", "pronoun", pos]);
      const bucket = Object.getOwnPropertyDescriptor(body, pos).value;
      assert.equal(bucket.length, 1);
      assert.equal(bucket[0].id, made.body.id);
    });
  }
});

describe("the ECS mapping contract", () => {
  test("every seeded position uses one of the six 5W1H faces", async () => {
    // A position whose mapping is not one of these is silently dropped from the
    // student's ECS export — a blank mapping in admin becomes missing student work.
    const FACES = ["WHO", "WHAT", "WHERE", "WHEN", "HOW", "WHY"];
    const list = (await api("/assignment-admin")).body;
    for (const summary of list) {
      const { body } = await api(`/assignment-admin/${summary.id}`);
      for (const pos of body.position) {
        assert.ok(FACES.includes(pos.mapping),
          `assignment ${summary.id} position "${pos.description}" has mapping "${pos.mapping}"`);
      }
    }
  });

  test("a position saved without a mapping round-trips as empty, not undefined", async () => {
    const created = await api("/assignment-admin", {
      method: "POST",
      body: JSON.stringify({
        name: "Mapping Probe", moduleid: "m1", sectionid: "1",
        grade: "practice", type: "passage", published: 1,
        start: null, due: null, vocabid: null, passage: "ein Wort",
        directions: "d",
        position: [{ description: "No mapping", punctuation: "none" }],
      }),
    });
    assert.equal(created.body.position[0].mapping, "",
      "a missing mapping must normalise to empty string so the UI can flag it");
  });
});
