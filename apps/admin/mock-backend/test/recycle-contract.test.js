// Vocab Recycle contract tests for the mock backend (docs/specs/vocab-recycle, T1a).
//
//   npm run test:mock
//
// Uses Node's built-in test runner (node:test, stable in Node 18+) so the mock
// backend keeps its zero-dependency promise.
//
// Each run spawns the server on its own port against a throwaway --data file,
// so tests never touch the dataset you are working with.
//
// Ports: node --test runs each file in its own process, in parallel.
// server.test.js uses 3900-3989 and the verify-env tests use ephemeral ports,
// so this file takes 4100-4189 for its main server and 4200-4289 (PORT + 100)
// for the legacy-data server. (--port 0 can't be used: server.js reads it as 3002.)

const { test, before, after, describe } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SERVER = path.join(__dirname, "..", "server.js");
const PORT = 4100 + (process.pid % 90);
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
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-mock-recycle-"));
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

// ── Vocab Recycle: the five-field assignment contract ────────────────────────
// docs/specs/vocab-recycle (R7, R8, R10, R22). These pin what the real backend
// will copy (design.md, production action 1), so every comparison is strict:
// loose deepEqual would let a missing field (undefined) pass for null.

// R10 (vocab-recycle plan.md). Identical in mock-backend/test/server.test.js,
// apps/admin/src/utils/recycleUtils.test.js and apps/student/src/utils/recycleUtils.test.js.
const OFF = { recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null };
const on = (recycleorder, recyclenoun, recycleverb, recyclemodifier) =>
  ({ recycle: 1, recycleorder, recyclenoun, recycleverb, recyclemodifier });
const R10_CASES = [
  // [name, input, normalized]
  ["on: list, three counts",           { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: 8 }, on("list", 8, 8, 8)],
  ["on: true reads as 1, bounds 1/50", { recycle: true, recycleorder: "shuffle", recyclenoun: 1, recycleverb: null, recyclemodifier: 50 }, on("shuffle", 1, null, 50)],
  ["on: missing counts read as null",  { recycle: 1, recycleorder: "list", recyclenoun: 4 }, on("list", 4, null, null)],
  ["on: only modifiers page",          { recycle: 1, recycleorder: "shuffle", recyclenoun: null, recycleverb: null, recyclemodifier: 6 }, on("shuffle", null, null, 6)],
  ["on: seed 105",                     { recycle: 1, recycleorder: "list", recyclenoun: 4, recycleverb: 4, recyclemodifier: 6 }, on("list", 4, 4, 6)],
  ["off: empty",                       {}, OFF],
  ["off: the off form",                { ...OFF }, OFF],
  ["off: recycle 0, rest valid",       { recycle: 0, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: 8 }, OFF],
  ["off: recycle false",               { recycle: false, recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: recycle 2",                   { recycle: 2, recycleorder: "list", recyclenoun: 8 }, OFF],
  ["on: recycle \"1\" reads as 1",     { recycle: "1", recycleorder: "list", recyclenoun: 8 }, on("list", 8, null, null)],
  ["on: digit strings read as numbers", { recycle: 1, recycleorder: "shuffle", recyclenoun: "8", recycleverb: "50", recyclemodifier: null }, on("shuffle", 8, 50, null)],
  ["off: recycle \"true\"",            { recycle: "true", recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: recycle \"0\"",               { recycle: "0", recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: unknown order",               { recycle: 1, recycleorder: "random", recyclenoun: 8 }, OFF],
  ["off: order is case-sensitive",     { recycle: 1, recycleorder: "List", recyclenoun: 8 }, OFF],
  ["off: null order",                  { recycle: 1, recycleorder: null, recyclenoun: 8 }, OFF],
  ["off: missing order",               { recycle: 1, recyclenoun: 8 }, OFF],
  ["off: all counts null",             { recycle: 1, recycleorder: "list", recyclenoun: null, recycleverb: null, recyclemodifier: null }, OFF],
  ["off: all counts missing",          { recycle: 1, recycleorder: "shuffle" }, OFF],
  ["off: count 0",                     { recycle: 1, recycleorder: "list", recyclenoun: 0, recycleverb: 8, recyclemodifier: 8 }, OFF],
  ["off: count 51",                    { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 51, recyclemodifier: 8 }, OFF],
  ["off: count -1",                    { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: -1 }, OFF],
  ["off: count 2.5",                   { recycle: 1, recycleorder: "list", recyclenoun: 2.5 }, OFF],
  ["off: count \"51\"",                { recycle: 1, recycleorder: "list", recyclenoun: "51" }, OFF],
  ["off: count \"0\"",                 { recycle: 1, recycleorder: "list", recyclenoun: "0" }, OFF],
  ["off: count \"8.0\"",               { recycle: 1, recycleorder: "list", recyclenoun: "8.0" }, OFF],
  ["off: count \" 8\"",                { recycle: 1, recycleorder: "list", recyclenoun: " 8" }, OFF],
  ["off: count \"+8\"",                { recycle: 1, recycleorder: "list", recyclenoun: "+8" }, OFF],
  ["off: count true",                  { recycle: 1, recycleorder: "list", recycleverb: true }, OFF],
  ["off: count \"\"",                  { recycle: 1, recycleorder: "list", recyclenoun: 8, recyclemodifier: "" }, OFF],
];

const RECYCLE_KEYS = ["recycle", "recycleorder", "recyclenoun", "recycleverb", "recyclemodifier"];
// A missing key comes back as undefined, which the strict comparison reports.
const recycleOf = (obj) => Object.fromEntries(RECYCLE_KEYS.map((k) => [k, obj[k]]));
const SEED_105 = on("list", 4, 4, 6);

// A published vocab-list assignment on vl3, so all three reads can see it.
const validBody = () => ({
  name: "Recycle Probe", moduleid: "m4", sectionid: "1",
  grade: "practice", type: "vocab list", published: 1,
  start: null, due: null, vocabid: "vl3", passage: null,
  directions: "Synthetic recycle probe.",
  position: [
    { description: "Subjekt (Wer?)", punctuation: "none", mapping: "WHO" },
    { description: "Verb (Was?)", punctuation: "period", mapping: "WHAT" },
  ],
});

// The body admin's edit path would send back for a stored assignment.
const bodyFromDetail = (d) => ({
  name: d.name,
  moduleid: d.module ? d.module.id : null,
  sectionid: d.section ? d.section.id : null,
  grade: d.grade, type: d.type, published: d.published,
  start: d.start, due: d.due, vocabid: d.vocabid,
  passage: d.passage, directions: d.directions, position: d.position,
});

// Every read R8 names: the admin detail, the admin list and the student detail.
async function assertRecycleEverywhere(base, id, expected, label) {
  const detail = await base(`/assignment-admin/${id}`);
  assert.strictEqual(detail.status, 200, `${label}: assignment-admin/${id} must exist`);
  assert.deepStrictEqual(recycleOf(detail.body), expected, `${label}: assignment-admin/${id}`);

  const list = (await base("/assignment-admin")).body;
  const entry = list.find((a) => a.id === id);
  assert.ok(entry, `${label}: ${id} must be on the assignment-admin list`);
  assert.deepStrictEqual(recycleOf(entry), expected, `${label}: assignment-admin list entry ${id}`);

  const student = (await base(`/assignment-student/${id}`)).body;
  assert.ok(Array.isArray(student) && student.length === 1,
    `${label}: assignment-student/${id} must be a one-element array`);
  assert.deepStrictEqual(recycleOf(student[0]), expected, `${label}: assignment-student/${id}`);
}

const createAssignment = async (extra) => {
  const created = await api("/assignment-admin", {
    method: "POST",
    body: JSON.stringify({ ...validBody(), ...extra }),
  });
  assert.strictEqual(created.status, 200, "POST assignment-admin must succeed");
  assert.strictEqual(typeof created.body.id, "string");
  return created.body.id;
};

const putAssignment = async (id, body) => {
  const res = await api(`/assignment-admin/${id}`, { method: "PUT", body: JSON.stringify(body) });
  assert.strictEqual(res.status, 200, `PUT assignment-admin/${id} must succeed`);
  return res;
};

describe("vocab recycle: seeded assignments (R8, R22)", () => {
  test("assignment-student/105 is an array whose [0] carries seed 105's settings next to vocab", async () => {
    const { status, body } = await api("/assignment-student/105");
    assert.strictEqual(status, 200);
    assert.ok(Array.isArray(body), "student detail must be an array — the app reads data[0]");
    assert.strictEqual(body.length, 1, "105 must be seeded and published");
    assert.strictEqual(body[0].id, "105");
    assert.ok(body[0].vocab && typeof body[0].vocab === "object", "105 must carry vocab");
    assert.deepStrictEqual(recycleOf(body[0]), SEED_105);
  });

  test("assignment-student/105 still carries all 8 nouns, 9 verbs and 21 modifiers (R22)", async () => {
    const vl3 = (await api("/vocab")).body.find((v) => v.id === "vl3");
    assert.ok(vl3, "vl3 must be seeded");
    const { body } = await api("/assignment-student/105");
    assert.ok(Array.isArray(body) && body.length === 1, "105 must be seeded and published");
    const { vocab } = body[0];
    assert.ok(vocab, "105 must carry vocab");
    assert.strictEqual(vocab.nounlist.length, 8);
    assert.strictEqual(vocab.verblist.length, 9);
    assert.strictEqual(vocab.modifierlist.length, 21);
    for (const key of ["nounlist", "verblist", "modifierlist"]) {
      assert.deepStrictEqual(vocab[key].map((w) => w.id), vl3[key].map((w) => w.posid),
        `${key}: Recycle must not drop or reorder words the student receives`);
    }
  });

  test("105 copies 104's list, section and positions, and reads as seed 105 on the admin detail", async () => {
    const a105 = await api("/assignment-admin/105");
    assert.strictEqual(a105.status, 200, "105 must be seeded");
    const a104 = (await api("/assignment-admin/104")).body;
    assert.strictEqual(a105.body.type, "vocab list");
    assert.strictEqual(a105.body.vocabid, "vl3");
    assert.strictEqual(a105.body.section && a105.body.section.id, "1");
    assert.strictEqual(a105.body.module && a105.body.module.id, "m4");
    assert.strictEqual(Number(a105.body.published), 1);
    assert.deepStrictEqual(a105.body.position, a104.position);
    assert.deepStrictEqual(recycleOf(a105.body), SEED_105);
  });

  test("105 appears in assignment-section/1 and on the admin list", async () => {
    const section = (await api("/assignment-section/1")).body;
    assert.ok(section.some((a) => a.id === "105"), "105 must be listed in section 1");

    const list = (await api("/assignment-admin")).body;
    const entry = list.find((a) => a.id === "105");
    assert.ok(entry, "105 must be on the admin list");
    assert.deepStrictEqual(recycleOf(entry), SEED_105);
  });

  test("every other seeded assignment (101, 102, 103, 104, 201) reads as off", async () => {
    const list = (await api("/assignment-admin")).body;
    for (const id of ["101", "102", "103", "104", "201"]) {
      const detail = await api(`/assignment-admin/${id}`);
      assert.deepStrictEqual(recycleOf(detail.body), OFF, `assignment-admin/${id}`);
      const entry = list.find((a) => a.id === id);
      assert.ok(entry, `${id} must be on the admin list`);
      assert.deepStrictEqual(recycleOf(entry), OFF, `assignment-admin list entry ${id}`);
      if (id === "103") continue; // unpublished: the student view is [] by design
      const student = (await api(`/assignment-student/${id}`)).body;
      assert.deepStrictEqual(recycleOf(student[0]), OFF, `assignment-student/${id}`);
    }
  });
});

describe("vocab recycle: R10 normalization through POST (R7, R8, R10)", () => {
  for (const [name, input, normalized] of R10_CASES) {
    test(`POST ${name}`, async () => {
      const id = await createAssignment(input);
      await assertRecycleEverywhere(api, id, normalized, `POST ${name}`);
    });
  }
});

describe("vocab recycle: R10 normalization through PUT (R7, R8, R10)", () => {
  // Start every row from settings no row produces, so a PUT that is ignored shows.
  const BEFORE = on("shuffle", 3, 5, 7);
  for (const [name, input, normalized] of R10_CASES) {
    // R7: a PUT carrying none of the five keys keeps what is stored.
    const hasAny = RECYCLE_KEYS.some((k) => k in input);
    test(`PUT ${name}`, async () => {
      const id = await createAssignment(BEFORE);
      await assertRecycleEverywhere(api, id, BEFORE, `before PUT ${name}`);
      await putAssignment(id, { ...validBody(), ...input });
      await assertRecycleEverywhere(api, id, hasAny ? normalized : BEFORE, `PUT ${name}`);
    });
  }
});

describe("vocab recycle: which writes touch the stored settings (R7)", () => {
  test("a POST with none of the five keys stores off", async () => {
    const id = await createAssignment({});
    await assertRecycleEverywhere(api, id, OFF, "POST without recycle keys");
  });

  test("a PUT of 105 with its other fields only keeps seed 105's settings", async () => {
    const detail = await api("/assignment-admin/105");
    assert.strictEqual(detail.status, 200, "105 must be seeded");
    const body = bodyFromDetail(detail.body);
    for (const k of RECYCLE_KEYS) assert.ok(!(k in body), `the body must not carry ${k}`);
    await putAssignment("105", body);
    await assertRecycleEverywhere(api, "105", SEED_105, "PUT 105 without recycle keys");
  });

  test("a PUT with just recycle: 0 stores off", async () => {
    const id = await createAssignment(SEED_105);
    await putAssignment(id, { ...validBody(), recycle: 0 });
    await assertRecycleEverywhere(api, id, OFF, "PUT recycle: 0");
  });

  test("a PUT with some of the keys normalizes all five from the body, not merged with storage", async () => {
    const id = await createAssignment(SEED_105);
    await putAssignment(id, { ...validBody(), recycle: 1, recycleorder: "shuffle", recyclenoun: 2 });
    await assertRecycleEverywhere(api, id, on("shuffle", 2, null, null), "PUT with three keys");
  });

  test("a PUT with only recycleorder reads recycle as missing, so stores off", async () => {
    const id = await createAssignment(SEED_105);
    await putAssignment(id, { ...validBody(), recycleorder: "shuffle" });
    await assertRecycleEverywhere(api, id, OFF, "PUT with recycleorder only");
  });
});

describe("vocab recycle: records saved before this change (R8)", () => {
  // A second server on a data file written before the five fields existed:
  // the seed with every recycle key stripped, plus one hand-written legacy record.
  const LEGACY_PORT = PORT + 100;
  const LEGACY_BASE = `http://127.0.0.1:${LEGACY_PORT}/v1.1`;
  const legacyApi = async (p) => {
    const sep = p.includes("?") ? "&" : "?";
    const res = await fetch(`${LEGACY_BASE}${p}${sep}${HASH}`);
    return { status: res.status, body: await res.json() };
  };
  let legacyProc;
  let legacyDir;

  before(async () => {
    legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-mock-legacy-"));
    const data = require(path.join(__dirname, "..", "seed"))();
    for (const a of data.assignments) for (const k of RECYCLE_KEYS) delete a[k];
    data.assignments.push({
      id: "900", name: "Legacy Probe", type: "vocab list", grade: "practice",
      published: 1, start: null, due: null, moduleid: "m4", sectionid: "1",
      vocabid: "vl3", passage: null, directions: "Synthetic legacy record.",
      position: [{ description: "Subjekt (Wer?)", punctuation: "period", mapping: "WHO" }],
    });
    const file = path.join(legacyDir, "data.json");
    fs.writeFileSync(file, JSON.stringify(data, null, 2));

    legacyProc = spawn(process.execPath, [
      SERVER, "--port", String(LEGACY_PORT), "--data", file,
    ], { stdio: "ignore" });
    for (let i = 0; i < 100; i++) {
      try {
        await fetch(`${LEGACY_BASE}/stat?${HASH}`);
        return;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    throw new Error("legacy mock backend did not start");
  });

  after(() => {
    if (legacyProc) legacyProc.kill();
    if (legacyDir) fs.rmSync(legacyDir, { recursive: true, force: true });
  });

  test("a legacy record with no recycle fields reads as off on every read", async () => {
    await assertRecycleEverywhere(legacyApi, "900", OFF, "legacy 900");
  });

  test("seeded records with every recycle key stripped read as off on every read", async () => {
    for (const id of ["101", "102", "104", "201"]) {
      await assertRecycleEverywhere(legacyApi, id, OFF, `legacy ${id}`);
    }
  });
});
