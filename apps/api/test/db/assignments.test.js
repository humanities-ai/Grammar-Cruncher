"use strict";

// Assignments on MySQL: assignment-admin, assignment-student, assignment-section (plan.md A5; R1, R3, R4, R5,
// R6, R7, R11, R31, P11, P12, D-4; design.md "Write semantics" and deliberate differences 1, 2, 4 and 8).
// Needs a real MySQL: run through scripts/test-db.sh. Without its variables every test here FAILS. None skips.
//
// CONTRACTS THE IMPLEMENTER MUST MEET (tests can't be edited once committed)
//
// `node src/server.js` serves the real route under AUTH_MODE=none, against a database it has migrated itself.
// Tests talk HTTP to it, and read or set rows with root SQL on the side.
//
// id_counters (name, next): the assignment row is named `assignment`, as in the mock's counters, and ids are
// <n>. A missing row starts at 1.
//
// Tables these tests touch directly: id_counters (name, next) INSERT; assignments and assignment_positions are
// only COUNTed.
//
// The mock's semantics (apps/admin/mock-backend/server.js, "assignments", normalizeAssignment, assignmentBase,
// assignmentDetail, studentAssignment), with the deliberate differences:
//   An assignment reads, as `base`: { id, name, type, grade, published, start, due, vocabid, recycle,
//   recycleorder, recyclenoun, recycleverb, recyclemodifier, course: {id,name}|null, module: {id,name}|null,
//   section: {id,name}|null }. `detail` adds { directions, passage, position: [{ description, punctuation,
//   mapping }] }. `course` is the module's course, else the section's, else null.
//   GET assignment-admin: [base] for every assignment, in creation order. GET assignment-admin/{id}: detail,
//   an OBJECT; unknown id 404. POST: detail. PUT {id}: a FULL replace (an absent moduleid, sectionid or vocabid
//   clears it; absent name, type, grade and directions read null, difference 4), except that a body with
//   none of the five recycle keys keeps the stored recycle settings, and a body with any of them normalizes
//   all five from the body (vocab-recycle R10, R5). DELETE {id}: { deleted: id }.
//   published: Number(x) ? 1 : 0. start, due: Number(x), and NULL unless that is a safe integer (P11).
//   position defaults: description "", punctuation "none", mapping "" (mapping otherwise stored as sent).
//   passage and directions: any JSON value, round-tripped ("" stays "", null stays null).
//   GET assignment-student: [base] for published (=== 1) only. GET assignment-student/{id}: an ARRAY, [detail
//   plus vocab: { nounlist, verblist, modifierlist } of { id: the word's id, spelling: its current spelling
//   (difference 2), pos } or vocab: null], or [] with 200 when the assignment is missing or unpublished (R4).
//   GET assignment-section/{id}: [base] for published assignments in that section.
//   Refusals: a non-null unknown vocabid, moduleid or sectionid (difference 1); a non-object body, a non-null
//   non-string name, type, description, punctuation or mapping (P11); name over 255, type over 64, punctuation
//   or mapping over 32 characters (P12). All 400, and nothing is stored or changed (R11).
//   Deleting a vocab list sets vocabid null; deleting a module, section or course reads as null; the
//   assignment survives (R6, D-4).

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const fc = require("fast-check");
const { sharedApi } = require("../support/api");

const API_ROOT = path.join(__dirname, "..", "..");
const A5_FILES = ["src/repo/vocab.js", "src/repo/assignments.js"];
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
const without = (obj, ...keys) => Object.fromEntries(Object.entries(obj).filter(([key]) => !keys.includes(key)));
const setCounter = (api, next) =>
  api.sql("INSERT INTO id_counters (`name`, `next`) VALUES ('assignment', ?) ON DUPLICATE KEY UPDATE `next` = VALUES(`next`)", [next]);

const BAD_TEXT = [5, true, { de: "Wer?" }, ["Wer?"]];
const NON_OBJECT_BODIES = ["[1]", "null", '"Aufgabe"', "5"];
const START = 1767225600000;
const DUE = 1767830400000;
const OFF = { recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null };
const ON = { recycle: 1, recycleorder: "list", recyclenoun: 4, recycleverb: 4, recyclemodifier: 6 };
const POSITIONS = [
  { description: "Wer?", punctuation: "none", mapping: "WHO" },
  { description: "Was tut die Person?", punctuation: "none", mapping: "WHAT" },
  { description: "Wo?", punctuation: "period", mapping: "WHERE" },
];
const FACES = ["WHO", "WHAT", "WHERE", "WHEN", "HOW", "WHY"];

// Two courses with a module and a section each, five words, and two vocab lists.
async function world(api) {
  const c1 = await api.ok("POST", "/course", { name: "Deutsch 1" });
  const c2 = await api.ok("POST", "/course", { name: "Deutsch 2" });
  const m1 = await api.ok("POST", "/module", { name: "Modul A", courseid: c1.id });
  const m2 = await api.ok("POST", "/module", { name: "Modul B", courseid: c2.id });
  const s1 = await api.ok("POST", "/section", { name: "Sektion 1", courseid: c1.id });
  const s2 = await api.ok("POST", "/section", { name: "Sektion 2", courseid: c2.id });
  const w = {
    kind: await api.ok("POST", "/word/noun", { spelling: "Kind", gender: "neuter" }),
    haus: await api.ok("POST", "/word/noun", { spelling: "Haus", gender: "neuter" }),
    gehen: await api.ok("POST", "/word/verb", { spelling: "gehen" }),
    schnell: await api.ok("POST", "/word/modifier", { spelling: "schnell" }),
    der: await api.ok("POST", "/word/article", { spelling: "der" }),
  };
  const vl = await api.ok("POST", "/vocab", { name: "Liste 1", module: [{ moduleid: m1.id }] });
  await api.ok("PUT", `/vocablist/${vl.id}`, {
    nounlist: [{ posid: w.haus.id }, { posid: w.kind.id }],
    verblist: [{ posid: w.gehen.id }],
    modifierlist: [{ posid: w.schnell.id, pos: "modifier" }, { posid: w.der.id, pos: "article" }],
  });
  const vl2 = await api.ok("POST", "/vocab", { name: "Liste 2" });
  await api.ok("PUT", `/vocablist/${vl2.id}`, { nounlist: [{ posid: w.kind.id }] });
  return { c1, c2, m1, m2, s1, s2, w, vl, vl2 };
}

// What admin's assignment form sends (apps/admin/src/forms/assignments/index.js), recycle unavailable.
const bodyFor = (env, overrides = {}) => ({
  name: "Aufgabe 1",
  moduleid: env.m1.id,
  sectionid: env.s1.id,
  grade: "assessment",
  type: "vocab list",
  published: 1,
  start: START,
  due: DUE,
  vocabid: env.vl.id,
  passage: null,
  position: POSITIONS,
  directions: "Baue einen Satz.",
  ...overrides,
});

const ref = (x) => (x ? { id: x.id, name: x.name } : null);

// The detail bodyFor(env) reads back as, with overrides.
const detailOf = (env, id, overrides = {}) => ({
  id,
  name: "Aufgabe 1",
  type: "vocab list",
  grade: "assessment",
  published: 1,
  start: START,
  due: DUE,
  vocabid: env.vl.id,
  ...OFF,
  course: ref(env.c1),
  module: ref(env.m1),
  section: ref(env.s1),
  directions: "Baue einen Satz.",
  passage: null,
  position: POSITIONS,
  ...overrides,
});
const baseOf = (detail) => without(detail, "directions", "passage", "position", "vocab");

const sv = (word, spelling = word.spelling, pos = word.pos) => ({ id: word.id, spelling, pos });
const studentVocabOf = (env) => ({
  nounlist: [sv(env.w.haus), sv(env.w.kind)],
  verblist: [sv(env.w.gehen)],
  modifierlist: [sv(env.w.schnell), sv(env.w.der, "der", "article")],
});

async function studentOne(api, id) {
  const res = await api.call("GET", `/assignment-student/${id}`);
  assert.strictEqual(res.status, 200, `GET assignment-student/${id} answered ${res.status} ${res.text}`);
  assert.ok(Array.isArray(res.body), `assignment-student/${id} must be an array (the student app reads data[0]), was ${res.text}`);
  return res.body;
}

async function adminOne(api, id) {
  const body = await api.ok("GET", `/assignment-admin/${id}`);
  assert.ok(body && typeof body === "object" && !Array.isArray(body), `assignment-admin/${id} must be an object, was ${JSON.stringify(body)}`);
  return body;
}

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

test("POST assignment-admin answers the detail; GET assignment-admin/{id} is that object; GET assignment-admin lists the base shape in order", async () => {
  const api = await ready();
  const env = await world(api);
  assert.deepStrictEqual(await api.ok("GET", "/assignment-admin"), []);
  await setCounter(api, 300);

  const first = await api.ok("POST", "/v1.2/assignment-admin?hash=placeholder", bodyFor(env));
  assert.deepStrictEqual(first, detailOf(env, "300"), "id from the counter, as a string (R3)");
  assert.deepStrictEqual(await adminOne(api, "300"), detailOf(env, "300"));
  assert.deepStrictEqual(await adminOne(api, "300?hash=placeholder"), detailOf(env, "300"));

  const second = await api.ok("POST", "/assignment-admin", bodyFor(env, { name: "Aufgabe 2", published: 0, vocabid: env.vl2.id }));
  assert.deepStrictEqual(second, detailOf(env, "301", { name: "Aufgabe 2", published: 0, vocabid: env.vl2.id }));
  assert.deepStrictEqual(await api.ok("GET", "/assignment-admin"), [baseOf(first), baseOf(second)], "unpublished included; no directions, passage or position");

  await api.refused(404, "GET", "/assignment-admin/999");
  await api.refused(404, "GET", "/assignment-admin/0300");
  await api.refused(404, "PUT", "/assignment-admin/999", bodyFor(env));
  await api.refused(404, "DELETE", "/assignment-admin/999");
});

test("assignment-student/{id} is an array of one, with vocab baskets of { id: the word's id, spelling, pos } (R1, R3)", async () => {
  const api = await ready();
  const env = await world(api);
  const a = await api.ok("POST", "/assignment-admin", bodyFor(env));

  const got = await studentOne(api, `${a.id}?hash=placeholder`);
  assert.deepStrictEqual(got, [{ ...detailOf(env, a.id), vocab: studentVocabOf(env) }]);
  const { vocab } = got[0];
  assert.strictEqual(vocab.nounlist[0].id, env.w.haus.id, "the first noun is Haus, the word with id " + env.w.haus.id);
  assert.strictEqual(vocab.nounlist[1].id, env.w.kind.id);
  assert.strictEqual(vocab.modifierlist[1].id, env.w.der.id);
  const listEntries = (await api.ok("GET", "/vocab")).find((l) => l.id === env.vl.id);
  for (const basket of ["nounlist", "verblist", "modifierlist"]) {
    assert.deepStrictEqual(vocab[basket].map((x) => x.id), listEntries[basket].map((x) => x.posid), `${basket}: id is the stored posid`);
  }
  assertIdTypes(got, "assignment-student");

  const noList = await api.ok("POST", "/assignment-admin", without(bodyFor(env), "vocabid"));
  assert.deepStrictEqual(await studentOne(api, noList.id), [{ ...detailOf(env, noList.id, { vocabid: null }), vocab: null }]);
});

test("assignment-student/{id} is [] with 200 for an unpublished or missing assignment, and follows publish and unpublish (R4)", async () => {
  const api = await ready();
  const env = await world(api);
  const pub = await api.ok("POST", "/assignment-admin", bodyFor(env));
  const draft = await api.ok("POST", "/assignment-admin", bodyFor(env, { name: "Entwurf", published: 0 }));
  const absent = await api.ok("POST", "/assignment-admin", without(bodyFor(env, { name: "Ohne" }), "published"));
  assert.strictEqual(absent.published, 0);

  for (const id of [draft.id, absent.id, "999", `0${pub.id}`, "x"]) {
    assert.deepStrictEqual(await studentOne(api, id), [], `assignment-student/${id}`);
  }
  assert.strictEqual((await studentOne(api, pub.id)).length, 1);

  await api.ok("PUT", `/assignment-admin/${draft.id}`, bodyFor(env, { name: "Entwurf", published: 1 }));
  await api.ok("PUT", `/assignment-admin/${pub.id}`, bodyFor(env, { published: 0 }));
  assert.deepStrictEqual(await studentOne(api, pub.id), []);
  const now = await studentOne(api, draft.id);
  assert.deepStrictEqual(idsOf(now), [draft.id]);
  assert.strictEqual(now[0].published, 1);
});

test("assignment-student and assignment-section list published assignments only, in creation order (R4, R31)", async () => {
  const api = await ready();
  const env = await world(api);
  const a1 = await api.ok("POST", "/assignment-admin", bodyFor(env, { name: "A1" }));
  const a2 = await api.ok("POST", "/assignment-admin", bodyFor(env, { name: "A2", published: 0 }));
  const a3 = await api.ok("POST", "/assignment-admin", bodyFor(env, { name: "A3", moduleid: env.m2.id, sectionid: env.s2.id }));
  const a4 = await api.ok("POST", "/assignment-admin", bodyFor(env, { name: "A4", published: 0, sectionid: env.s2.id }));

  assert.deepStrictEqual(await api.ok("GET", "/v1.2/assignment-student?hash=placeholder"), [baseOf(a1), baseOf(a3)]);
  assert.deepStrictEqual(await api.ok("GET", `/assignment-section/${env.s1.id}`), [baseOf(a1)]);
  assert.deepStrictEqual(await api.ok("GET", `/v1.2/assignment-section/${env.s2.id}?hash=placeholder`), [baseOf(a3)]);
  assert.deepStrictEqual(await api.ok("GET", "/assignment-section/99"), []);
  assert.deepStrictEqual(await api.ok("GET", `/assignment-section/0${env.s1.id}`), []);
  assert.deepStrictEqual(idsOf(await api.ok("GET", "/assignment-admin")), [a1.id, a2.id, a3.id, a4.id]);

  await api.ok("PUT", `/assignment-admin/${a1.id}`, bodyFor(env, { name: "A1", published: 0 }));
  await api.ok("PUT", `/assignment-admin/${a4.id}`, bodyFor(env, { name: "A4", published: 1, sectionid: env.s2.id }));
  const students = await api.ok("GET", "/assignment-student");
  assert.deepStrictEqual(idsOf(students), [a3.id, a4.id], "creation order, not publish order");
  for (const a of students) assert.strictEqual(a.published, 1);
  assert.deepStrictEqual(idsOf(await api.ok("GET", `/assignment-section/${env.s2.id}`)), [a3.id, a4.id]);
  assert.deepStrictEqual(await api.ok("GET", `/assignment-section/${env.s1.id}`), []);
  assert.deepStrictEqual(idsOf(await api.ok("GET", "/assignment-admin")), [a1.id, a2.id, a3.id, a4.id], "updates don't move a row (R31)");
});

test("no module, section or vocab list (absent or null) saves and reads as null, and is not an error (R7)", async () => {
  const api = await ready();
  const env = await world(api);
  const none = { vocabid: null, course: null, module: null, section: null };

  const absent = await api.ok("POST", "/assignment-admin", without(bodyFor(env), "moduleid", "sectionid", "vocabid"));
  assert.deepStrictEqual(absent, detailOf(env, absent.id, none));
  const nulls = await api.ok("POST", "/assignment-admin", bodyFor(env, { moduleid: null, sectionid: null, vocabid: null }));
  assert.deepStrictEqual(nulls, detailOf(env, nulls.id, none));

  for (const a of [absent, nulls]) {
    assert.deepStrictEqual(await adminOne(api, a.id), detailOf(env, a.id, none));
    assert.deepStrictEqual(await studentOne(api, a.id), [{ ...detailOf(env, a.id, none), vocab: null }]);
  }
  assert.deepStrictEqual(await api.ok("GET", "/assignment-student"), [baseOf(absent), baseOf(nulls)]);
  assert.deepStrictEqual(await api.ok("GET", `/assignment-section/${env.s1.id}`), []);
});

test("PUT is a full replace: a body without moduleid, sectionid or vocabid clears it, and absent fields read null", async () => {
  const api = await ready();
  const env = await world(api);
  const a = await api.ok("POST", "/assignment-admin", bodyFor(env));

  let put = await api.ok("PUT", `/assignment-admin/${a.id}`, without(bodyFor(env), "moduleid"));
  assert.deepStrictEqual(put, detailOf(env, a.id, { module: null, course: ref(env.c1) }), "course now comes from the section");
  put = await api.ok("PUT", `/assignment-admin/${a.id}`, without(bodyFor(env), "sectionid"));
  assert.deepStrictEqual(put, detailOf(env, a.id, { section: null }));
  put = await api.ok("PUT", `/assignment-admin/${a.id}`, without(bodyFor(env), "vocabid"));
  assert.deepStrictEqual(put, detailOf(env, a.id, { vocabid: null }));
  assert.strictEqual((await studentOne(api, a.id))[0].vocab, null);
  put = await api.ok("PUT", `/assignment-admin/${a.id}`, without(bodyFor(env), "moduleid", "sectionid"));
  assert.deepStrictEqual(put, detailOf(env, a.id, { module: null, section: null, course: null }));
  assert.deepStrictEqual(await adminOne(api, a.id), put);

  put = await api.ok("PUT", `/assignment-admin/${a.id}`, { name: "Nur Name" });
  const bare = {
    id: a.id, name: "Nur Name", type: null, grade: null, published: 0, start: null, due: null, vocabid: null, ...OFF,
    course: null, module: null, section: null, directions: null, passage: null, position: [],
  };
  assert.deepStrictEqual(put, bare, "absent name, type, grade and directions read null (difference 4)");
  assert.deepStrictEqual(await adminOne(api, a.id), bare);
  put = await api.ok("PUT", `/assignment-admin/${a.id}`, {});
  assert.deepStrictEqual(put, { ...bare, name: null });
  assert.strictEqual(await count(api, "assignment_positions"), 0);
});

test("course is the module's course when there is one, else the section's, as the mock does", async () => {
  const api = await ready();
  const env = await world(api);
  const both = await api.ok("POST", "/assignment-admin", bodyFor(env, { moduleid: env.m2.id, sectionid: env.s1.id }));
  assert.deepStrictEqual(both.course, ref(env.c2), "module m2 is in Deutsch 2, section s1 in Deutsch 1: the module wins");
  assert.deepStrictEqual(both.module, ref(env.m2));
  assert.deepStrictEqual(both.section, ref(env.s1));
  const sectionOnly = await api.ok("POST", "/assignment-admin", without(bodyFor(env, { sectionid: env.s2.id }), "moduleid"));
  assert.deepStrictEqual(sectionOnly.course, ref(env.c2));
  const moduleOnly = await api.ok("POST", "/assignment-admin", without(bodyFor(env), "sectionid"));
  assert.deepStrictEqual(moduleOnly.course, ref(env.c1));

  const courses = (list) => list.map((x) => x.course);
  assert.deepStrictEqual(courses(await api.ok("GET", "/assignment-admin")), [ref(env.c2), ref(env.c2), ref(env.c1)]);
  assert.deepStrictEqual(courses(await api.ok("GET", "/assignment-student")), [ref(env.c2), ref(env.c2), ref(env.c1)]);
  assert.deepStrictEqual((await adminOne(api, both.id)).course, ref(env.c2));
  assert.deepStrictEqual((await studentOne(api, both.id))[0].course, ref(env.c2));
  assert.deepStrictEqual((await api.ok("GET", `/assignment-section/${env.s1.id}`))[0].course, ref(env.c2));

  await api.ok("PUT", `/course/${env.c2.id}`, { name: "Deutsch II" });
  assert.deepStrictEqual((await adminOne(api, both.id)).course, { id: env.c2.id, name: "Deutsch II" }, "read at GET time");
});

test("a non-null unknown vocabid, moduleid or sectionid is 400: POST stores nothing and PUT changes nothing (difference 1, R11)", async () => {
  const api = await ready();
  const env = await world(api);
  const BAD_REFS = [
    { vocabid: "vl99" },
    { vocabid: env.vl.id.toUpperCase() },
    { vocabid: `${env.vl.id} ` },
    { moduleid: "m99" },
    { moduleid: env.m1.id.toUpperCase() },
    { sectionid: "99" },
    { sectionid: `0${env.s1.id}` },
    { sectionid: "" },
  ];
  for (const bad of BAD_REFS) await api.refused(400, "POST", "/assignment-admin", bodyFor(env, bad));
  assert.strictEqual(await count(api, "assignments"), 0);
  assert.strictEqual(await count(api, "assignment_positions"), 0);
  assert.deepStrictEqual(await api.ok("GET", "/assignment-admin"), []);

  const numericSection = await api.ok("POST", "/assignment-admin", bodyFor(env, { sectionid: Number(env.s1.id) }));
  assert.deepStrictEqual(numericSection.section, ref(env.s1), "a numeric sectionid is the string id");
  const before = await adminOne(api, numericSection.id);
  for (const bad of BAD_REFS) {
    await api.refused(400, "PUT", `/assignment-admin/${numericSection.id}`, bodyFor(env, { name: "Neu", position: [], ...bad }));
    assert.deepStrictEqual(await adminOne(api, numericSection.id), before, `after ${JSON.stringify(bad)}`);
  }
  assert.strictEqual(await count(api, "assignment_positions"), POSITIONS.length);
});

test("recycle: off unless sent; a PUT with none of the five keys keeps them; a PUT with any key normalizes all five from the body (R5)", async () => {
  const api = await ready();
  const env = await world(api);
  const plain = await api.ok("POST", "/assignment-admin", bodyFor(env));
  assert.deepStrictEqual(without(plain, "id"), without(detailOf(env, plain.id), "id"));

  const a = await api.ok("POST", "/assignment-admin", bodyFor(env, ON));
  assert.deepStrictEqual(a, detailOf(env, a.id, ON));
  const recycleOf = (x) => Object.fromEntries(Object.keys(OFF).map((k) => [k, x[k]]));

  const steps = [
    [{ name: "Umbenannt" }, ON, "no recycle key: kept"],
    [{ recyclenoun: 3 }, OFF, "one key, recycle absent: off"],
    [ON, ON, "all on again"],
    [{ recycle: "1", recycleorder: "shuffle", recyclenoun: "2" }, { recycle: 1, recycleorder: "shuffle", recyclenoun: 2, recycleverb: null, recyclemodifier: null }, "the absent counts become null"],
    [{ type: "passage" }, { recycle: 1, recycleorder: "shuffle", recyclenoun: 2, recycleverb: null, recyclemodifier: null }, "kept again"],
    [{ recycleorder: null }, OFF, "a key present with null: off"],
    [{ ...ON, recycleverb: 51 }, OFF, "a count past 50: off"],
    [{ recycle: true, recycleorder: "list", recyclenoun: null, recycleverb: null, recyclemodifier: 50 }, { recycle: 1, recycleorder: "list", recyclenoun: null, recycleverb: null, recyclemodifier: 50 }, "true counts as on"],
    [{ recycle: 0, recycleorder: "list", recyclenoun: 4 }, OFF, "recycle 0: off"],
    [{}, OFF, "kept off"],
  ];
  for (const [extra, expected, why] of steps) {
    const put = await api.ok("PUT", `/assignment-admin/${a.id}`, bodyFor(env, extra));
    assert.deepStrictEqual(recycleOf(put), expected, `PUT ${JSON.stringify(extra)}: ${why}`);
    assert.deepStrictEqual(recycleOf(await adminOne(api, a.id)), expected, `GET after ${JSON.stringify(extra)}`);
    assert.deepStrictEqual(recycleOf((await studentOne(api, a.id))[0]), expected);
    assert.deepStrictEqual(recycleOf((await api.ok("GET", "/assignment-admin")).find((x) => x.id === a.id)), expected);
  }
  assert.deepStrictEqual(recycleOf(await adminOne(api, plain.id)), OFF, "the other assignment never changed");
});

test("positions keep their saved order and defaults, and mapping is stored as sent, blank included", async () => {
  const api = await ready();
  const env = await world(api);
  const seven = [
    ...FACES.map((mapping, i) => ({ description: `Frage ${i + 1}: wer, was, wo? 😀`, punctuation: i % 2 ? "none" : "period", mapping })),
    { description: "Extra", punctuation: "question", mapping: "" },
  ];
  const a = await api.ok("POST", "/assignment-admin", bodyFor(env, { position: seven }));
  assert.deepStrictEqual(a.position, seven);
  assert.deepStrictEqual((await studentOne(api, a.id))[0].position, seven);

  const reversed = [...seven].reverse();
  assert.deepStrictEqual((await api.ok("PUT", `/assignment-admin/${a.id}`, bodyFor(env, { position: reversed }))).position, reversed);
  assert.deepStrictEqual((await adminOne(api, a.id)).position, reversed);

  const defaults = [
    {},
    { description: null, punctuation: null, mapping: null },
    { description: "", punctuation: "", mapping: "" },
    { description: "Wann?", mapping: "WHOM" },
  ];
  const put = await api.ok("PUT", `/assignment-admin/${a.id}`, bodyFor(env, { position: defaults }));
  const filled = [
    { description: "", punctuation: "none", mapping: "" },
    { description: "", punctuation: "none", mapping: "" },
    { description: "", punctuation: "none", mapping: "" },
    { description: "Wann?", punctuation: "none", mapping: "WHOM" },
  ];
  assert.deepStrictEqual(put.position, filled);
  assert.deepStrictEqual((await adminOne(api, a.id)).position, filled);
  assert.strictEqual(await count(api, "assignment_positions"), 4, "a PUT replaces the positions");

  const long = "Beschreibe die Straße, über die das Kind läuft. ".repeat(250);
  const big = await api.ok("PUT", `/assignment-admin/${a.id}`, bodyFor(env, { position: [{ description: long, punctuation: "p".repeat(32), mapping: "m".repeat(32) }] }));
  assert.deepStrictEqual(big.position, [{ description: long, punctuation: "p".repeat(32), mapping: "m".repeat(32) }], "description is TEXT; 32 characters fit");
});

test("a too-long punctuation or mapping in the last position is 400, and the old assignment stays whole (R11, P12)", async () => {
  const api = await ready();
  const env = await world(api);
  const a = await api.ok("POST", "/assignment-admin", bodyFor(env));
  const before = await adminOne(api, a.id);
  const positionsBefore = await count(api, "assignment_positions");

  const seven = FACES.map((mapping) => ({ description: "ok", punctuation: "none", mapping }));
  for (const last of [
    { description: "x", punctuation: "p".repeat(33), mapping: "WHO" },
    { description: "x", punctuation: "none", mapping: "m".repeat(33) },
    { description: "x", punctuation: "ä".repeat(33), mapping: "WHO" },
  ]) {
    const position = [...seven, last];
    await api.refused(400, "PUT", `/assignment-admin/${a.id}`, bodyFor(env, { name: "Neu", moduleid: env.m2.id, vocabid: env.vl2.id, published: 0, position }));
    assert.deepStrictEqual(await adminOne(api, a.id), before, `after a PUT ending ${JSON.stringify(last)}`);
    assert.strictEqual(await count(api, "assignment_positions"), positionsBefore);
    await api.refused(400, "POST", "/assignment-admin", bodyFor(env, { position }));
    assert.strictEqual(await count(api, "assignments"), 1);
    assert.strictEqual(await count(api, "assignment_positions"), positionsBefore);
  }
  assert.deepStrictEqual(await studentOne(api, a.id), [{ ...detailOf(env, a.id), vocab: studentVocabOf(env) }]);
});

test("directions and passage round-trip \"\", null, a string and an object, on POST, PUT and the student view", async () => {
  const api = await ready();
  const env = await world(api);
  const VALUES = ["", null, "Lies den Text und baue einen Satz.", { text: "Der Hund läuft über die Straße. 😀", source: "Übung 3", lines: [1, 2], note: null }];

  for (const [i, directions] of VALUES.entries()) {
    const passage = VALUES[(i + 1) % VALUES.length];
    const a = await api.ok("POST", "/assignment-admin", bodyFor(env, { directions, passage }));
    assert.deepStrictEqual([a.directions, a.passage], [directions, passage], `POST ${JSON.stringify({ directions, passage })}`);
    const got = await adminOne(api, a.id);
    assert.deepStrictEqual([got.directions, got.passage], [directions, passage]);
    const [student] = await studentOne(api, a.id);
    assert.deepStrictEqual([student.directions, student.passage], [directions, passage]);

    const swapped = { directions: passage, passage: directions };
    const put = await api.ok("PUT", `/assignment-admin/${a.id}`, bodyFor(env, swapped));
    assert.deepStrictEqual([put.directions, put.passage], [passage, directions], `PUT ${JSON.stringify(swapped)}`);
    const again = await adminOne(api, a.id);
    assert.deepStrictEqual([again.directions, again.passage], [passage, directions]);
  }
  const bare = await api.ok("POST", "/assignment-admin", without(bodyFor(env), "directions", "passage"));
  assert.deepStrictEqual([bare.directions, bare.passage], [null, null]);
  const grade = await api.ok("POST", "/assignment-admin", bodyFor(env, { grade: "practice" }));
  assert.strictEqual((await adminOne(api, grade.id)).grade, "practice");
});

test("start and due read null unless they are a safe integer after Number() (P11)", async () => {
  const api = await ready();
  const env = await world(api);
  const cases = [
    ["bald", null],
    ["12abc", null],
    [1.5, null],
    [1e30, null],
    [2 ** 53, null],
    [null, null],
    ["1700000000000", 1700000000000],
    [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    [0, 0],
    [START, START],
  ];
  for (const [value, expected] of cases) {
    const a = await api.ok("POST", "/assignment-admin", bodyFor(env, { start: value, due: value }));
    assert.deepStrictEqual([a.start, a.due], [expected, expected], `POST start ${JSON.stringify(value)}`);
    const got = await adminOne(api, a.id);
    assert.deepStrictEqual([got.start, got.due], [expected, expected], `GET start ${JSON.stringify(value)}`);
    const put = await api.ok("PUT", `/assignment-admin/${a.id}`, bodyFor(env, { start: value, due: DUE }));
    assert.deepStrictEqual([put.start, put.due], [expected, DUE], `PUT start ${JSON.stringify(value)}`);
  }
  const absent = await api.ok("POST", "/assignment-admin", without(bodyFor(env), "start", "due"));
  assert.deepStrictEqual([absent.start, absent.due], [null, null]);
});

test("P11 and P12 refusals: a non-object body, a non-string name, type or position text, and over-long values are 400 and change nothing", async () => {
  const api = await ready();
  const env = await world(api);
  const a = await api.ok("POST", "/assignment-admin", bodyFor(env));
  const before = await adminOne(api, a.id);
  const nPositions = await count(api, "assignment_positions");

  const badBodies = [];
  for (const v of BAD_TEXT) {
    badBodies.push(bodyFor(env, { name: v }), bodyFor(env, { type: v }));
    for (const key of ["description", "punctuation", "mapping"]) {
      badBodies.push(bodyFor(env, { position: [...POSITIONS, { description: "x", punctuation: "none", mapping: "WHO", [key]: v }] }));
    }
  }
  badBodies.push(bodyFor(env, { name: "x".repeat(256) }), bodyFor(env, { name: "ä".repeat(256) }), bodyFor(env, { type: "t".repeat(65) }));

  for (const raw of NON_OBJECT_BODIES) {
    await api.refused(400, "POST", "/assignment-admin", raw);
    await api.refused(400, "PUT", `/assignment-admin/${a.id}`, raw);
  }
  for (const body of badBodies) {
    await api.refused(400, "POST", "/assignment-admin", body);
    await api.refused(400, "PUT", `/assignment-admin/${a.id}`, body);
  }
  assert.strictEqual(await count(api, "assignments"), 1);
  assert.strictEqual(await count(api, "assignment_positions"), nPositions);
  assert.deepStrictEqual(await adminOne(api, a.id), before);

  const fits = await api.ok("PUT", `/assignment-admin/${a.id}`, bodyFor(env, { name: "😀".repeat(255), type: "t".repeat(64) }));
  assert.deepStrictEqual([fits.name, fits.type], ["😀".repeat(255), "t".repeat(64)]);
  const nulls = await api.ok("PUT", `/assignment-admin/${a.id}`, bodyFor(env, { name: null, type: null }));
  assert.deepStrictEqual([nulls.name, nulls.type], [null, null]);
});

test("deletes (R6, D-4): a vocab list delete sets vocabid null; a module, section or course delete reads as null; the assignment survives", async () => {
  const api = await ready();
  const env = await world(api);
  const a = await api.ok("POST", "/assignment-admin", bodyFor(env, { name: "A", moduleid: env.m2.id, sectionid: env.s1.id }));
  const b = await api.ok("POST", "/assignment-admin", bodyFor(env, { name: "B", vocabid: env.vl2.id }));
  assert.deepStrictEqual(a.course, ref(env.c2));

  await api.ok("DELETE", `/vocab/${env.vl.id}`);
  let gotA = await adminOne(api, a.id);
  assert.strictEqual(gotA.vocabid, null);
  assert.strictEqual((await studentOne(api, a.id))[0].vocab, null);
  assert.strictEqual((await adminOne(api, b.id)).vocabid, env.vl2.id, "another list's assignment is untouched");
  assert.deepStrictEqual((await studentOne(api, b.id))[0].vocab, { nounlist: [sv(env.w.kind)], verblist: [], modifierlist: [] });

  await api.ok("DELETE", `/module/${env.m2.id}`);
  gotA = await adminOne(api, a.id);
  assert.deepStrictEqual([gotA.module, gotA.section, gotA.course], [null, ref(env.s1), ref(env.c1)], "the course now comes from the section");

  await api.ok("DELETE", `/section/${env.s1.id}`);
  gotA = await adminOne(api, a.id);
  assert.deepStrictEqual([gotA.module, gotA.section, gotA.course], [null, null, null]);
  const gotB = await adminOne(api, b.id);
  assert.deepStrictEqual([gotB.module, gotB.section, gotB.course], [ref(env.m1), null, ref(env.c1)]);
  assert.deepStrictEqual(await api.ok("GET", `/assignment-section/${env.s1.id}`), []);
  assert.deepStrictEqual(gotA, detailOf(env, a.id, { name: "A", vocabid: null, module: null, section: null, course: null }), "everything else survives");

  await api.ok("DELETE", `/course/${env.c1.id}`);
  const lastB = await adminOne(api, b.id);
  assert.deepStrictEqual([lastB.module, lastB.section, lastB.course], [null, null, null]);
  assert.deepStrictEqual(lastB.position, POSITIONS);

  assert.deepStrictEqual(idsOf(await api.ok("GET", "/assignment-admin")), [a.id, b.id]);
  assert.deepStrictEqual(idsOf(await api.ok("GET", "/assignment-student")), [a.id, b.id]);
  assert.strictEqual(await count(api, "assignments"), 2);
  assert.strictEqual(await count(api, "assignment_positions"), 2 * POSITIONS.length);
  const again = await api.ok("PUT", `/assignment-admin/${a.id}`, without(bodyFor(env, { name: "A" }), "moduleid", "sectionid", "vocabid"));
  assert.strictEqual(again.name, "A", "and it can still be saved");
});

test("the student view reads each word's current spelling after a rename (difference 2), and a word delete leaves the list (R6)", async () => {
  const api = await ready();
  const env = await world(api);
  const a = await api.ok("POST", "/assignment-admin", bodyFor(env));

  await api.ok("PUT", `/word/noun/${env.w.kind.id}`, { spelling: "Kinder" });
  let { vocab } = (await studentOne(api, a.id))[0];
  assert.deepStrictEqual(vocab.nounlist, [sv(env.w.haus), sv(env.w.kind, "Kinder")]);

  await api.ok("DELETE", `/word/noun/${env.w.haus.id}`);
  ({ vocab } = (await studentOne(api, a.id))[0]);
  assert.deepStrictEqual(vocab, { ...studentVocabOf(env), nounlist: [sv(env.w.kind, "Kinder")] });

  await api.ok("DELETE", `/word/noun/${env.w.kind.id}`);
  ({ vocab } = (await studentOne(api, a.id))[0]);
  assert.deepStrictEqual(vocab, { ...studentVocabOf(env), nounlist: [] }, "the list stays, so vocab isn't null");
  assert.deepStrictEqual((await studentOne(api, (await api.ok("POST", "/assignment-admin", bodyFor(env, { vocabid: env.vl2.id }))).id))[0].vocab, {
    nounlist: [],
    verblist: [],
    modifierlist: [],
  });
});

test("DELETE assignment-admin/{id} answers { deleted } and takes its positions; the student routes accept GET only", async () => {
  const api = await ready();
  const env = await world(api);
  const a = await api.ok("POST", "/assignment-admin", bodyFor(env));
  const b = await api.ok("POST", "/assignment-admin", bodyFor(env, { name: "B" }));

  assert.deepStrictEqual(await api.ok("DELETE", `/v1.2/assignment-admin/${a.id}?hash=placeholder`), { deleted: a.id });
  assert.strictEqual(await count(api, "assignment_positions"), POSITIONS.length);
  await api.refused(404, "GET", `/assignment-admin/${a.id}`);
  await api.refused(404, "DELETE", `/assignment-admin/${a.id}`);
  assert.deepStrictEqual(await studentOne(api, a.id), []);
  assert.deepStrictEqual(idsOf(await api.ok("GET", "/assignment-admin")), [b.id]);

  await api.refused(405, "POST", "/assignment-student", bodyFor(env));
  await api.refused(405, "PUT", `/assignment-student/${b.id}`, bodyFor(env));
  await api.refused(405, "DELETE", `/assignment-student/${b.id}`);
  await api.refused(405, "POST", `/assignment-section/${env.s1.id}`, bodyFor(env));
  await api.refused(405, "DELETE", `/assignment-section/${env.s1.id}`);
  assert.deepStrictEqual(idsOf(await api.ok("GET", "/assignment-admin")), [b.id]);
});

// ── Properties over generated writes ─────────────────────────────────────────────────────────────────────────

// A course with a module and two sections, and nothing else.
async function smallTree(api) {
  const c1 = await api.ok("POST", "/course", { name: "Deutsch 1" });
  const m1 = await api.ok("POST", "/module", { name: "Modul A", courseid: c1.id });
  const s1 = await api.ok("POST", "/section", { name: "Sektion 1", courseid: c1.id });
  const s2 = await api.ok("POST", "/section", { name: "Sektion 2", courseid: c1.id });
  return { c1, m1, s1, s2 };
}

const PROPERTY_RUNS = { numRuns: 8, endOnFailure: true };

test("[PROPERTY] R4: the student routes return exactly the published assignments, through any publish and unpublish", async () => {
  await ready();
  const arb = fc.record({
    assignments: fc.array(fc.record({ published: fc.constantFrom(0, 1), section: fc.constantFrom("s1", "s2", null) }), { minLength: 1, maxLength: 5 }),
    toggles: fc.array(fc.record({ index: fc.nat(), published: fc.constantFrom(0, 1) }), { maxLength: 4 }),
  });
  await fc.assert(
    fc.asyncProperty(arb, async ({ assignments, toggles }) => {
      const api = await ready();
      const tree = await smallTree(api);
      const model = [];
      for (const [i, g] of assignments.entries()) {
        const body = { name: `A${i}`, moduleid: tree.m1.id, published: g.published, position: [], directions: "" };
        if (g.section) body.sectionid = tree[g.section].id;
        const created = await api.ok("POST", "/assignment-admin", body);
        model.push({ id: created.id, section: g.section, body });
      }
      for (const t of toggles) {
        const m = model[t.index % model.length];
        m.body = { ...m.body, published: t.published };
        await api.ok("PUT", `/assignment-admin/${m.id}`, m.body);
      }

      const published = model.filter((m) => m.body.published === 1);
      const listed = await api.ok("GET", "/assignment-student");
      assert.deepStrictEqual(idsOf(listed), idsOf(published));
      for (const a of listed) assert.strictEqual(a.published, 1);
      for (const s of ["s1", "s2"]) {
        const inSection = await api.ok("GET", `/assignment-section/${tree[s].id}`);
        assert.deepStrictEqual(idsOf(inSection), idsOf(published.filter((m) => m.section === s)), `assignment-section/${tree[s].id}`);
        for (const a of inSection) assert.strictEqual(a.published, 1);
      }
      for (const m of model) {
        const one = await studentOne(api, m.id);
        if (m.body.published === 1) {
          assert.deepStrictEqual(idsOf(one), [m.id]);
          assert.strictEqual(one[0].published, 1);
        } else {
          assert.deepStrictEqual(one, [], `assignment-student/${m.id} is unpublished`);
        }
      }
      assert.deepStrictEqual(await studentOne(api, "999999"), []);
      assert.strictEqual((await api.ok("GET", "/assignment-admin")).length, model.length, "admin still sees every one");
    }),
    PROPERTY_RUNS
  );
});

test("[PROPERTY] R3: every id, posid and courseid in every response is a string, vocabid a string or null, and student vocab ids are the words' ids", async () => {
  await ready();
  const POS = ["noun", "verb", "modifier", "article", "preposition", "pronoun"];
  const SPELLINGS = ["Kind", "schön", "Straße", "gehen", "der", "Kind ", "mit", "😀"];
  const BASKET = { noun: "nounlist", verb: "verblist" };
  const arb = fc.record({
    words: fc.array(fc.record({ pos: fc.constantFrom(...POS), spelling: fc.constantFrom(...SPELLINGS) }), { minLength: 1, maxLength: 4 }),
    lists: fc.array(fc.record({ name: fc.string({ unit: "grapheme", maxLength: 8 }), entries: fc.array(fc.nat(), { maxLength: 5 }), withModule: fc.boolean() }), { maxLength: 2 }),
    assignments: fc.array(
      fc.record({
        name: fc.string({ unit: "grapheme", maxLength: 8 }),
        list: fc.option(fc.nat(), { nil: null }),
        module: fc.boolean(),
        section: fc.boolean(),
        published: fc.constantFrom(0, 1),
      }),
      { minLength: 1, maxLength: 3 }
    ),
    deleteFirstList: fc.boolean(),
    deleteModule: fc.boolean(),
  });

  await fc.assert(
    fc.asyncProperty(arb, async (g) => {
      const api = await ready();
      const tree = await smallTree(api);
      const words = [];
      for (const w of g.words) words.push(await api.ok("POST", `/word/${w.pos}`, { spelling: w.spelling }));
      const lists = [];
      for (const l of g.lists) {
        const created = await api.ok("POST", "/vocab", { name: l.name, module: l.withModule ? [{ moduleid: tree.m1.id }] : [] });
        const baskets = { nounlist: [], verblist: [], modifierlist: [] };
        for (const i of l.entries) {
          const word = words[i % words.length];
          baskets[BASKET[word.pos] || "modifierlist"].push(word);
        }
        const body = Object.fromEntries(Object.entries(baskets).map(([b, ws]) => [b, ws.map((w) => ({ posid: w.id, pos: w.pos }))]));
        await api.ok("PUT", `/vocablist/${created.id}`, body);
        lists.push({ id: created.id, baskets, deleted: false });
      }
      const assignments = [];
      for (const a of g.assignments) {
        const list = a.list === null || lists.length === 0 ? null : lists[a.list % lists.length];
        const body = { name: a.name, published: a.published, vocabid: list ? list.id : null, position: [{ description: a.name, punctuation: "none", mapping: "WHO" }] };
        if (a.module) body.moduleid = tree.m1.id;
        if (a.section) body.sectionid = tree.s1.id;
        const created = await api.ok("POST", "/assignment-admin", body);
        assertIdTypes(created, "POST assignment-admin");
        assignments.push({ id: created.id, list, published: a.published });
      }
      if (g.deleteFirstList && lists.length) {
        await api.ok("DELETE", `/vocab/${lists[0].id}`);
        lists[0].deleted = true;
      }
      if (g.deleteModule) await api.ok("DELETE", `/module/${tree.m1.id}`);

      const targets = [
        "/word",
        ...[...new Set(g.words.map((w) => w.spelling))].map((s) => `/word/spelling?spelling=${encodeURIComponent(s)}`),
        "/course",
        "/module",
        "/section",
        "/vocab",
        "/assignment-admin",
        "/assignment-student",
        `/assignment-section/${tree.s1.id}`,
        ...assignments.map((a) => `/assignment-admin/${a.id}`),
        ...assignments.map((a) => `/assignment-student/${a.id}`),
      ];
      for (const target of targets) assertIdTypes(await api.ok("GET", target), target);
      for (const w of (await api.ok("GET", "/word")).words) assert.strictEqual(w.posid, w.id, "a word's posid is its id");

      for (const a of assignments) {
        const detail = await adminOne(api, a.id);
        const live = a.list && !a.list.deleted ? a.list : null;
        assert.strictEqual(detail.vocabid, live ? live.id : null);
        const student = await studentOne(api, a.id);
        if (a.published !== 1) {
          assert.deepStrictEqual(student, []);
          continue;
        }
        if (!live) {
          assert.strictEqual(student[0].vocab, null);
          continue;
        }
        for (const [basket, ws] of Object.entries(live.baskets)) {
          assert.deepStrictEqual(student[0].vocab[basket], ws.map((w) => ({ id: w.id, spelling: w.spelling, pos: w.pos })), `${basket} of ${a.id}`);
        }
      }
    }),
    PROPERTY_RUNS
  );
});

test("[PROPERTY] R31: assignments list in creation order whatever the ids, updates don't move them, and positions keep the order saved", async () => {
  await ready();
  const position = fc.record({
    description: fc.string({ unit: "grapheme", maxLength: 6 }),
    punctuation: fc.constantFrom("none", "period", "question", "exclamation", "comma"),
    mapping: fc.constantFrom(...FACES, ""),
  });
  const arb = fc.record({
    counter: fc.integer({ min: 1, max: 12 }),
    creates: fc.array(
      fc.record({ name: fc.string({ unit: "grapheme", maxLength: 10 }), positions: fc.array(position, { maxLength: 4 }), published: fc.constantFrom(0, 1) }),
      { minLength: 2, maxLength: 5 }
    ),
    updates: fc.array(
      fc.record({ index: fc.nat(), name: fc.string({ unit: "grapheme", maxLength: 10 }), reverse: fc.boolean(), published: fc.constantFrom(0, 1) }),
      { maxLength: 4 }
    ),
  });

  await fc.assert(
    fc.asyncProperty(arb, async ({ counter, creates, updates }) => {
      const api = await ready();
      const tree = await smallTree(api);
      await setCounter(api, counter);
      const model = [];
      for (const [i, c] of creates.entries()) {
        // Plain objects: fast-check's records have a null prototype, which deepStrictEqual would count as a difference.
        const position = c.positions.map((p) => ({ description: p.description, punctuation: p.punctuation, mapping: p.mapping }));
        const body = { name: c.name, moduleid: tree.m1.id, sectionid: tree.s1.id, published: c.published, position, directions: c.name };
        const created = await api.ok("POST", "/assignment-admin", body);
        assert.strictEqual(created.id, String(counter + i));
        model.push({ id: created.id, body });
      }
      for (const u of updates) {
        const m = model[u.index % model.length];
        const positions = u.reverse ? [...m.body.position].reverse() : m.body.position;
        m.body = { ...m.body, name: u.name, published: u.published, position: positions };
        await api.ok("PUT", `/assignment-admin/${m.id}`, m.body);
      }

      const listed = await api.ok("GET", "/assignment-admin");
      assert.deepStrictEqual(idsOf(listed), idsOf(model));
      assert.deepStrictEqual(listed.map((a) => a.name), model.map((m) => m.body.name));
      const published = model.filter((m) => m.body.published === 1);
      assert.deepStrictEqual(idsOf(await api.ok("GET", "/assignment-student")), idsOf(published));
      assert.deepStrictEqual(idsOf(await api.ok("GET", `/assignment-section/${tree.s1.id}`)), idsOf(published));
      for (const m of model) {
        const detail = await adminOne(api, m.id);
        assert.deepStrictEqual(detail.position, m.body.position, `positions of ${m.id}`);
        assert.strictEqual(detail.directions, m.body.directions);
      }
    }),
    PROPERTY_RUNS
  );
});
