"use strict";

// R8, the differential (plan.md A8; design.md "Deliberate differences from the mock"). For any sequence of valid
// admin writes, every contract GET returns the same JSON from gc-api as from the mock backend given the same
// sequence. Array order counts; object key order doesn't (assert.deepStrictEqual). Needs a real MySQL: run through
// scripts/test-db.sh, which runs `npm run test:differential -w gc-api`. Without its variables every test here
// FAILS. None skips.
//
// How (P3): this process calls makeSeed() ONCE. Each run writes that object to a fresh --data file and starts the
// real mock on a free port with no --reset, and imports the same object into gc-api (`bin/import.js --replace`
// of src/snapshot.js's fromMockSeed), so `start` and `due` agree. gc-api keeps running across runs; its database
// is cleared and reimported each time. Then the same op sequence goes to both, and the GET list is compared.
//
// The generator (test/support/ops.js) sends only valid admin writes, referring only to rows that exist, and steers
// clear of the listed differences: 1 (no dangling reference), 2 (no rename of a word on a list), 4 (always sends
// those fields), 5 (no body id), 6 (no repeated module; short text), 8 (strings, whole-number start/due far from
// now). There is no other exclusion. A mismatch is a bug in gc-api, not a reason to narrow the generator. One
// note, in test/support/ops.js's header: assignment-section is read for the sections that exist.
//
// Every write must answer 200 from both. The reference's POST id must be gc-api's too (R23: the counters line
// up), or the next op would refer to different rows.
//
// fast-check: numRuns 30, up to 30 ops, its default random seed (it prints the seed and path on failure, which
// reproduce the run with fc.assert's `seed` and `path`). The whole differential suite must finish inside
// test-db.sh's `timeout 240` on a 2-core box, so a run that is still going after RUN_BUDGET_MS is a FAILURE
// (markInterruptAsFailure), never fewer runs reported as a pass.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const fc = require("fast-check");
const { API_ROOT, freshDatabase, requireDbEnv, startApi, waitForHealth } = require("../support/db");
const { EMPTY_SNAPSHOT, MOCK_SERVER, emptyMockData, httpCall, loadApi, seedSnapshot, startMock } = require("../support/mock");
const { Model, describeReq, opsArb, resolve, sameContract } = require("../support/ops");

const SERVE_LIMIT_MS = 60000;
const RUN_BUDGET_MS = 140000; // leaves the rest of the 240 s to snapshot (50 s), dump-restore and contract-target
const NEEDED = ["src/routes.js", "src/snapshot.js", "bin/import.js", MOCK_SERVER];

function preflight() {
  requireDbEnv();
  for (const file of NEEDED) {
    const full = path.isAbsolute(file) ? file : path.join(API_ROOT, file);
    assert.ok(fs.existsSync(full), `${file} must exist`);
  }
}

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-differential-ops-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function gcApi(t) {
  const fresh = await freshDatabase();
  t.after(() => fresh.drop());
  const server = await startApi(t, { DATABASE_URL: fresh.url, AUTH_MODE: "none" });
  await waitForHealth(server, 200, SERVE_LIMIT_MS);
  return { url: fresh.url, server, call: httpCall(server.port) };
}

// Sends each op to the mock (the reference), then to gc-api, and keeps the model in step with the mock.
async function play(ops, data, mock, api) {
  const model = new Model(data);
  const sent = [];
  for (const op of ops) {
    const req = resolve(op, model);
    if (req === null) continue;
    sent.push(describeReq(req));
    const trail = () => `\nwrites so far:\n  ${sent.join("\n  ")}`;
    const want = await mock.call(req.method, req.path, req.body);
    assert.strictEqual(want.status, 200, `the mock refused a write the generator thinks valid: ${want.status} ${want.text}${trail()}`);
    const got = await api.call(req.method, req.path, req.body);
    assert.strictEqual(got.status, 200, `gc-api refused a valid write: ${got.status} ${got.text}${trail()}`);
    if (req.method === "POST") {
      assert.strictEqual(got.body && got.body.id, want.body.id, `the new id differs: the counters don't line up${trail()}`);
    }
    model.apply(req, want.body);
  }
  return sent;
}

test("R8: any generated sequence of admin writes on the seed reads back the same from gc-api as from the mock", async (t) => {
  preflight();
  const makeSeed = require("../../../admin/mock-backend/seed");
  const seed = JSON.parse(JSON.stringify(makeSeed())); // once (P3); as the mock will read it back from --data
  const dir = tmpDir(t);
  const api = await gcApi(t);
  const snapshot = await seedSnapshot(seed, dir);

  // Before any write, the seed itself reads the same (R23's "matches the mock"). Once: every run starts here.
  await loadApi(api.url, snapshot, path.join(dir, "seed"));
  const first = await startMock({ data: seed, dir: path.join(dir, "seed") });
  try {
    await sameContract(first.call, api.call, "the seed, before any write: ");
  } finally {
    await first.stop();
  }

  let run = 0;
  await fc.assert(
    fc.asyncProperty(opsArb, async (ops) => {
      run += 1;
      const here = path.join(dir, `run-${run}`);
      await loadApi(api.url, snapshot, here);
      const mock = await startMock({ data: seed, dir: here });
      try {
        const sent = await play(ops, seed, mock, api);
        await sameContract(mock.call, api.call, `after ${sent.length} writes:\n  ${sent.join("\n  ")}\n`);
      } finally {
        await mock.stop();
      }
    }),
    { numRuns: 30, interruptAfterTimeLimit: RUN_BUDGET_MS, markInterruptAsFailure: true }
  );
  assert.ok(run >= 30, `only ${run} runs happened`);
});

test("R8 from an empty dataset: every kind of write, by hand, with counters starting at 1", async (t) => {
  preflight();
  const dir = tmpDir(t);
  const api = await gcApi(t);
  await loadApi(api.url, EMPTY_SNAPSHOT, path.join(dir, "api"));
  const data = emptyMockData();
  const mock = await startMock({ data, dir: path.join(dir, "mock") });
  t.after(() => mock.stop());

  await sameContract(mock.call, api.call, "empty, before any write: ");

  const fields = (over) => ({
    fields: {
      name: "Übung 😀",
      type: "vocab list",
      grade: "practice",
      published: 1,
      start: Date.now() - 400 * 24 * 60 * 60 * 1000,
      due: null,
      module: 0,
      section: 0,
      vocab: 0,
      recycle: { recycle: 1, recycleorder: "list", recyclenoun: 4, recycleverb: null, recyclemodifier: "6" },
      directions: "Bilde einen Satz.",
      passage: { text: "Der Hund läuft.", sentences: ["Der Hund läuft."] },
      position: [
        { description: "Subjekt (Wer?)", punctuation: "none", mapping: "WHO" },
        { description: "", punctuation: "period", mapping: "" },
      ],
      ...over,
    },
  });
  const word = (spelling, extra = {}) => ({ spelling, definition: "d", ...extra });
  const ops = [
    { kind: "course.post", name: "GER1000" },
    { kind: "course.post", name: "" },
    { kind: "module.post", name: "Modul 1", c: 0 },
    { kind: "module.post", name: "Modul 2", c: 1 },
    { kind: "section.post", name: "T100", c: 0 },
    { kind: "section.post", name: "T200", c: 1 },
    { kind: "word.post", pos: "noun", body: word("Kind", { gender: "neuter", weak: 0, form: [] }) },
    { kind: "word.post", pos: "verb", body: word("gehen", { auxiliary: 1, link: ["https://example.invalid/gehen"] }) },
    { kind: "word.post", pos: "modifier", body: word("schön", { tmp: "Manner" }) },
    { kind: "word.post", pos: "article", body: word("das") },
    { kind: "word.post", pos: "noun", body: word("Straße", { gender: "feminine" }) },
    { kind: "word.post", pos: "noun", body: word("KIND", { gender: "neuter" }) },
    { kind: "vocab.post", name: "Alltag", mods: [0, 1, 0] },
    { kind: "vocab.post", name: "Leer", mods: [] },
    { kind: "vocablist.put", v: 0, nounlist: [{ w: 0 }, { w: 4 }, { w: 0 }], verblist: [{ w: 1 }], modifierlist: [{ w: 2, pos: "Manner" }, { w: 3, pos: "article" }], omit: [] },
    { kind: "assignment.post", ...fields({}) },
    { kind: "assignment.post", ...fields({ published: 0, module: "omit", section: "null", vocab: "omit", directions: "", passage: null }) },
    { kind: "assignment.post", ...fields({ section: 1, module: "null", start: Date.now() + 5 * 365 * 24 * 60 * 60 * 1000, passage: "Ein Text." }) },
    { kind: "word.put", w: 5, pos: "verb", body: word("Kinder", { auxiliary: 0 }) },
    { kind: "word.put", w: 0, pos: "noun", body: word("ignored: on a list", { gender: "neuter", weak: 1 }) },
    { kind: "course.put", c: 1, name: "GER2000" },
    { kind: "module.put", x: 1, name: "Modul 2b", c: 0 },
    { kind: "section.put", x: 1, name: "T201", c: null },
    { kind: "vocab.put", v: 0, name: "Alltag 2", mods: [1], key: "id" },
    { kind: "vocab.put", v: 1, name: "Leer 2", mods: null, key: "moduleid" },
    { kind: "assignment.put", a: 0, ...fields({ name: "Übung 2", vocab: "omit" }), keepRecycle: true },
    { kind: "assignment.put", a: 1, ...fields({ published: 1, module: 1 }), keepRecycle: false },
    { kind: "vocablist.put", v: 0, nounlist: [{ w: 4 }], verblist: [], modifierlist: [], omit: ["verblist"] },
    { kind: "word.delete", w: 1 },
    { kind: "vocab.delete", v: 1 },
    { kind: "module.delete", x: 0 },
    { kind: "section.delete", x: 0 },
    { kind: "assignment.delete", a: 2 },
    { kind: "assignment.post", ...fields({ module: 0, section: 0, vocab: 0 }) },
    { kind: "course.delete", c: 1 },
    { kind: "course.post", name: "GER3000" },
    { kind: "module.post", name: "Modul 3", c: 1 },
  ];
  const sent = await play(ops, data, mock, api);
  assert.ok(sent.length === ops.length, `every hand-written op applies: ${sent.length} of ${ops.length}`);
  await sameContract(mock.call, api.call, `after:\n  ${sent.join("\n  ")}\n`);
});
