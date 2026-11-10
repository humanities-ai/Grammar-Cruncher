"use strict";

// The course tree on MySQL: course, module, section (plan.md A4; R1, R3, R6's course cascade, R7, R11, R30,
// R31, P11, P12, P25; design.md "Write semantics" and deliberate differences 1 and 4). Needs a real MySQL: run
// through scripts/test-db.sh. Without its variables every test here FAILS. None skips.
//
// CONTRACTS THE IMPLEMENTER MUST MEET (tests can't be edited once committed)
//
// `node src/server.js` serves the real route (A4's one line in main()), under AUTH_MODE=none, against a
// database it has migrated itself. Tests talk HTTP to it, and read or set rows with root SQL on the side.
//
// id_counters (name, next): `next` is the NEXT id to hand out, as the mock's counters are. The rows are named
// `course`, `module` and `section`, as in the mock's counters and the snapshot format's "counters". A missing
// row starts at 1 (the mock's `|| 1`). Ids: course <n>, module m<n>, section <n>. Read FOR UPDATE inside the
// write's transaction, so concurrent writes never share an id.
//
// Tables these tests INSERT into directly: id_counters (name, next); courses (id, name).
//
// The mock's semantics (apps/admin/mock-backend/server.js, "courses / modules / sections"), plus deliberate
// differences 1 and 4:
//   GET course and GET course/<anything>: [{ id, name, module: [{ id, name, courseid }], section: [...] }].
//   GET module, GET section (with or without an id): [{ id, name, courseid }]. Every list in creation order.
//   POST course: { id, name }. POST module, section: { id, name, courseid } with courseid a string; a missing,
//   null or unknown courseid is 400 and stores nothing.
//   PUT course, module, section: partial (only keys present change), answering the row in the POST's shape. A
//   null or unknown courseid is 400 and changes nothing. A name never sent reads as null.
//   DELETE: { deleted: id }. A course takes its modules and sections with it. Unknown id: 404.

const { test } = require("node:test");
const assert = require("node:assert");
const { sharedApi } = require("../support/api");

const ready = sharedApi(["src/repo/courses.js"]);

const idsOf = (list) => list.map((x) => x.id);
const count = async (api, table) => Number((await api.sql(`SELECT COUNT(*) AS n FROM \`${table}\``))[0].n);
const BAD_NAMES = [5, true, { de: "Deutsch" }, ["Deutsch"]];

test("POST course, module and section answer string ids, and GET course embeds each course's modules and sections", async () => {
  const api = await ready();
  assert.deepStrictEqual(await api.ok("GET", "/course"), []);

  const c1 = await api.ok("POST", "/v1.2/course?hash=placeholder", { name: "Deutsch 1" });
  assert.deepStrictEqual(c1, { id: "1", name: "Deutsch 1" });
  const c2 = await api.ok("POST", "/course", { name: "Deutsch 2" });
  const m1 = await api.ok("POST", "/module", { name: "Modul A", courseid: "1" });
  assert.deepStrictEqual(m1, { id: "m1", name: "Modul A", courseid: "1" });
  const s1 = await api.ok("POST", "/section", { name: "Sektion 1", courseid: 1 });
  assert.deepStrictEqual(s1, { id: "1", name: "Sektion 1", courseid: "1" }, "a numeric courseid is stored as a string (R3)");
  const s2 = await api.ok("POST", "/section", { name: "Sektion 2", courseid: c2.id });

  assert.deepStrictEqual(await api.ok("GET", "/course"), [
    { ...c1, module: [m1], section: [s1] },
    { ...c2, module: [], section: [s2] },
  ]);
  assert.deepStrictEqual(await api.ok("GET", "/module"), [m1]);
  assert.deepStrictEqual(await api.ok("GET", "/section"), [s1, s2]);
});

test("GET course/{anything} answers the whole list, as the mock (P25), and so do GET module/{id} and section/{id}", async () => {
  const api = await ready();
  const c = await api.ok("POST", "/course", { name: "Deutsch 1" });
  const m = await api.ok("POST", "/module", { name: "Modul A", courseid: c.id });
  const s = await api.ok("POST", "/section", { name: "Sektion 1", courseid: c.id });
  const list = [{ ...c, module: [m], section: [s] }];
  for (const target of ["/course/5", `/course/${c.id}`, "/v1.2/course/xyz?hash=placeholder"]) {
    assert.deepStrictEqual(await api.ok("GET", target), list, target);
  }
  assert.deepStrictEqual(await api.ok("GET", `/module/${m.id}`), [m]);
  assert.deepStrictEqual(await api.ok("GET", "/module/m99"), [m]);
  assert.deepStrictEqual(await api.ok("GET", "/section/99"), [s]);
});

test("PUT course is partial: only a name that is present changes; an unknown or missing id is 404", async () => {
  const api = await ready();
  const c = await api.ok("POST", "/course", { name: "Deutsch 1" });
  const m = await api.ok("POST", "/module", { name: "Modul A", courseid: c.id });

  assert.deepStrictEqual(await api.ok("PUT", `/course/${c.id}`, {}), c);
  assert.deepStrictEqual(await api.ok("PUT", `/course/${c.id}`, { other: "ignored" }), c);
  assert.deepStrictEqual(await api.ok("PUT", `/v1.2/course/${c.id}?hash=placeholder`, { name: "Deutsch I" }), { id: c.id, name: "Deutsch I" });
  assert.deepStrictEqual(await api.ok("GET", "/course"), [{ id: c.id, name: "Deutsch I", module: [m], section: [] }]);
  assert.deepStrictEqual(await api.ok("PUT", `/course/${c.id}`, { name: null }), { id: c.id, name: null });
  assert.strictEqual((await api.ok("GET", "/course"))[0].name, null);

  await api.refused(404, "PUT", "/course/99", { name: "x" });
  await api.refused(404, "PUT", "/course", { name: "x" });
});

for (const kind of ["module", "section"]) {
  test(`PUT ${kind} is partial: name alone, courseid alone, or neither`, async () => {
    const api = await ready();
    const c1 = await api.ok("POST", "/course", { name: "Deutsch 1" });
    const c2 = await api.ok("POST", "/course", { name: "Deutsch 2" });
    const item = await api.ok("POST", `/${kind}`, { name: "A", courseid: c1.id });

    assert.deepStrictEqual(await api.ok("PUT", `/${kind}/${item.id}`, {}), item);
    assert.deepStrictEqual(await api.ok("PUT", `/${kind}/${item.id}`, { name: "B" }), { ...item, name: "B" });
    assert.deepStrictEqual(await api.ok("PUT", `/${kind}/${item.id}`, { courseid: c2.id }), { id: item.id, name: "B", courseid: c2.id });
    assert.deepStrictEqual(await api.ok("GET", `/${kind}`), [{ id: item.id, name: "B", courseid: c2.id }]);

    const tree = await api.ok("GET", "/course");
    assert.deepStrictEqual(tree[0][kind], [], "moved out of the first course");
    assert.deepStrictEqual(tree[1][kind], [{ id: item.id, name: "B", courseid: c2.id }]);

    assert.deepStrictEqual(await api.ok("PUT", `/${kind}/${item.id}`, { courseid: Number(c1.id) }), { id: item.id, name: "B", courseid: c1.id });
    assert.deepStrictEqual(await api.ok("PUT", `/${kind}/${item.id}`, { name: null }), { id: item.id, name: null, courseid: c1.id });
    await api.refused(404, "PUT", `/${kind}/${kind === "module" ? "m99" : "99"}`, { name: "x" });
  });

  test(`POST ${kind}: a missing, null or unknown courseid is 400, ids compare exactly, and nothing is stored`, async () => {
    const api = await ready();
    await api.ok("POST", "/course", { name: "Deutsch 1" });
    await api.sql("INSERT INTO courses (`id`, `name`) VALUES ('C7', 'Imported')");
    const table = kind === "module" ? "modules" : "sections";

    for (const body of [
      { name: "A" },
      { name: "A", courseid: null },
      { name: "A", courseid: "999" },
      { name: "A", courseid: 999 },
      { name: "A", courseid: "" },
      { name: "A", courseid: "c7" },
      { name: "A", courseid: "C7 " },
      { name: "A", courseid: "01" },
    ]) {
      await api.refused(400, "POST", `/${kind}`, body);
    }
    assert.strictEqual(await count(api, table), 0);
    assert.deepStrictEqual(await api.ok("GET", `/${kind}`), []);

    const ok = await api.ok("POST", `/${kind}`, { name: "A", courseid: "C7" });
    assert.strictEqual(ok.courseid, "C7");
  });

  test(`PUT ${kind}: a null or unknown courseid is 400 and the row is unchanged`, async () => {
    const api = await ready();
    const c = await api.ok("POST", "/course", { name: "Deutsch 1" });
    const item = await api.ok("POST", `/${kind}`, { name: "A", courseid: c.id });
    for (const body of [{ courseid: null }, { courseid: "999" }, { courseid: "" }, { name: "B", courseid: "nope" }]) {
      await api.refused(400, "PUT", `/${kind}/${item.id}`, body);
    }
    assert.deepStrictEqual(await api.ok("GET", `/${kind}`), [item]);
  });
}

test("names: one never sent reads as null (deliberate difference 4); a non-string is 400 (P11); over 255 characters is 400 (P12)", async () => {
  const api = await ready();
  const c = await api.ok("POST", "/course", {});
  const m = await api.ok("POST", "/module", { courseid: c.id });
  const s = await api.ok("POST", "/section", { courseid: c.id });
  assert.deepStrictEqual(await api.ok("GET", "/course"), [
    { id: c.id, name: null, module: [{ id: m.id, name: null, courseid: c.id }], section: [{ id: s.id, name: null, courseid: c.id }] },
  ]);
  const before = await api.ok("GET", "/course");

  for (const name of [...BAD_NAMES, "x".repeat(256), "ä".repeat(256)]) {
    await api.refused(400, "POST", "/course", { name });
    await api.refused(400, "POST", "/module", { name, courseid: c.id });
    await api.refused(400, "POST", "/section", { name, courseid: c.id });
    await api.refused(400, "PUT", `/course/${c.id}`, { name });
    await api.refused(400, "PUT", `/module/${m.id}`, { name });
    await api.refused(400, "PUT", `/section/${s.id}`, { name });
  }
  assert.deepStrictEqual(await api.ok("GET", "/course"), before, "refused writes change nothing");
  assert.strictEqual(await count(api, "courses"), 1);
  assert.strictEqual(await count(api, "modules"), 1);
  assert.strictEqual(await count(api, "sections"), 1);

  for (const name of ["ä".repeat(255), "😀".repeat(255), "Größe 😀"]) {
    assert.strictEqual((await api.ok("PUT", `/course/${c.id}`, { name })).name, name);
    assert.strictEqual((await api.ok("PUT", `/module/${m.id}`, { name })).name, name);
    assert.strictEqual((await api.ok("POST", "/section", { name, courseid: c.id })).name, name);
    assert.strictEqual((await api.ok("GET", "/course"))[0].name, name, "round-trips unchanged");
  }
});

test("DELETE course answers { deleted } and removes its modules and sections, and only its own", async () => {
  const api = await ready();
  const c1 = await api.ok("POST", "/course", { name: "Deutsch 1" });
  const c2 = await api.ok("POST", "/course", { name: "Deutsch 2" });
  await api.ok("POST", "/module", { name: "A", courseid: c1.id });
  const m2 = await api.ok("POST", "/module", { name: "B", courseid: c2.id });
  await api.ok("POST", "/module", { name: "C", courseid: c1.id });
  await api.ok("POST", "/section", { name: "1", courseid: c1.id });
  const s2 = await api.ok("POST", "/section", { name: "2", courseid: c2.id });

  assert.deepStrictEqual(await api.ok("DELETE", `/v1.2/course/${c1.id}?hash=placeholder`), { deleted: c1.id });
  assert.deepStrictEqual(await api.ok("GET", "/course"), [{ ...c2, module: [m2], section: [s2] }]);
  assert.deepStrictEqual(await api.ok("GET", "/module"), [m2]);
  assert.deepStrictEqual(await api.ok("GET", "/section"), [s2]);
  assert.strictEqual(await count(api, "modules"), 1);
  assert.strictEqual(await count(api, "sections"), 1);

  await api.refused(404, "DELETE", `/course/${c1.id}`);
  await api.refused(404, "DELETE", "/course/99");
});

test("DELETE module and section answer { deleted }; unknown ids, and ids differing only in case, are 404 (R30)", async () => {
  const api = await ready();
  const c = await api.ok("POST", "/course", { name: "Deutsch 1" });
  const m1 = await api.ok("POST", "/module", { name: "A", courseid: c.id });
  const m2 = await api.ok("POST", "/module", { name: "B", courseid: c.id });
  const s1 = await api.ok("POST", "/section", { name: "1", courseid: c.id });
  const s2 = await api.ok("POST", "/section", { name: "2", courseid: c.id });

  await api.refused(404, "PUT", "/module/M1", { name: "x" });
  await api.refused(404, "DELETE", "/module/M1");
  await api.refused(404, "DELETE", "/section/01");
  assert.deepStrictEqual(await api.ok("GET", "/module"), [m1, m2]);

  assert.deepStrictEqual(await api.ok("DELETE", `/module/${m1.id}`), { deleted: m1.id });
  assert.deepStrictEqual(await api.ok("DELETE", `/v1.2/section/${s2.id}?hash=placeholder`), { deleted: s2.id });
  assert.deepStrictEqual(await api.ok("GET", "/course"), [{ ...c, module: [m2], section: [s1] }]);
  await api.refused(404, "DELETE", `/module/${m1.id}`);
  await api.refused(404, "DELETE", `/section/${s2.id}`);
});

test("lists keep creation order past id 10, nested lists too, and updates (a move between courses included) don't reorder (R31)", async () => {
  const api = await ready();
  const courses = [];
  for (let i = 1; i <= 11; i += 1) courses.push(await api.ok("POST", "/course", { name: `Kurs ${i}` }));
  assert.deepStrictEqual(idsOf(courses), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"]);
  const [c1, c2] = courses;

  // m2 starts in the second course; every other module and section in the first.
  const modules = [];
  const sections = [];
  for (let i = 1; i <= 11; i += 1) {
    modules.push(await api.ok("POST", "/module", { name: `Modul ${i}`, courseid: i === 2 ? c2.id : c1.id }));
    sections.push(await api.ok("POST", "/section", { name: `Sektion ${i}`, courseid: c1.id }));
  }
  const moduleIds = ["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "m9", "m10", "m11"];
  assert.deepStrictEqual(idsOf(modules), moduleIds);
  assert.deepStrictEqual(idsOf(sections), idsOf(courses));

  await api.ok("PUT", "/course/2", { name: "Kurs zwei" });
  await api.ok("PUT", "/course/10", { name: "Kurs zehn" });
  await api.ok("PUT", "/module/m2", { courseid: c1.id });
  await api.ok("PUT", "/module/m10", { name: "Modul zehn" });
  await api.ok("PUT", "/section/3", { name: "Sektion drei" });

  const tree = await api.ok("GET", "/course");
  assert.deepStrictEqual(idsOf(tree), idsOf(courses));
  assert.deepStrictEqual(idsOf(tree[0].module), moduleIds, "m2 keeps its place after moving into the first course");
  assert.deepStrictEqual(idsOf(tree[0].section), idsOf(courses));
  assert.deepStrictEqual(tree[1].module, []);
  assert.deepStrictEqual(idsOf(await api.ok("GET", "/module")), moduleIds);
  assert.deepStrictEqual(idsOf(await api.ok("GET", "/section")), idsOf(courses));
  assert.strictEqual(tree[9].name, "Kurs zehn");
});

test("list order is creation order, not id order: counters set out of order still list as created", async () => {
  const api = await ready();
  await api.sql("INSERT INTO id_counters (`name`, `next`) VALUES ('course', 50), ('module', 50)");
  const c50 = await api.ok("POST", "/course", { name: "fünfzig" });
  const m50 = await api.ok("POST", "/module", { name: "fünfzig", courseid: c50.id });
  await api.sql("UPDATE id_counters SET `next` = 5 WHERE `name` IN ('course', 'module')");
  const c5 = await api.ok("POST", "/course", { name: "fünf" });
  const m5 = await api.ok("POST", "/module", { name: "fünf", courseid: c50.id });
  assert.deepStrictEqual([c50.id, c5.id, m50.id, m5.id], ["50", "5", "m50", "m5"]);

  assert.deepStrictEqual(idsOf(await api.ok("GET", "/course")), ["50", "5"]);
  assert.deepStrictEqual(idsOf(await api.ok("GET", "/module")), ["m50", "m5"]);
  assert.deepStrictEqual(idsOf((await api.ok("GET", "/course"))[0].module), ["m50", "m5"]);
});

test("new ids continue from the counters (course <n>, module m<n>, section <n>); with no counter row they start at 1", async () => {
  const api = await ready();
  const c = await api.ok("POST", "/course", { name: "eins" });
  assert.strictEqual(c.id, "1");
  assert.strictEqual((await api.ok("POST", "/module", { name: "eins", courseid: c.id })).id, "m1");
  assert.strictEqual((await api.ok("POST", "/section", { name: "eins", courseid: c.id })).id, "1");

  // The mock seed's counters.
  for (const [name, next] of [["course", 3], ["module", 5], ["section", 4]]) {
    await api.sql("INSERT INTO id_counters (`name`, `next`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `next` = VALUES(`next`)", [name, next]);
  }
  assert.strictEqual((await api.ok("POST", "/course", { name: "drei" })).id, "3");
  assert.strictEqual((await api.ok("POST", "/module", { name: "fünf", courseid: c.id })).id, "m5");
  assert.strictEqual((await api.ok("POST", "/section", { name: "vier", courseid: c.id })).id, "4");
  assert.strictEqual((await api.ok("POST", "/course", { name: "vier" })).id, "4");
  assert.strictEqual((await api.ok("POST", "/module", { name: "sechs", courseid: c.id })).id, "m6");
  assert.strictEqual((await api.ok("POST", "/section", { name: "fünf", courseid: c.id })).id, "5");
  // A deleted row's id isn't handed out again.
  await api.ok("DELETE", "/course/4");
  assert.strictEqual((await api.ok("POST", "/course", { name: "fünf" })).id, "5");
});

test("concurrent POSTs get distinct consecutive ids: the counter is serialized (FOR UPDATE)", async () => {
  const api = await ready();
  await api.sql("INSERT INTO id_counters (`name`, `next`) VALUES ('course', 20), ('module', 7)");

  const courses = await Promise.all(Array.from({ length: 10 }, (_, i) => api.call("POST", "/course", { name: `Kurs ${i}` })));
  for (const res of courses) assert.strictEqual(res.status, 200, res.text);
  const courseIds = courses.map((res) => res.body.id).sort((a, b) => Number(a) - Number(b));
  assert.deepStrictEqual(courseIds, ["20", "21", "22", "23", "24", "25", "26", "27", "28", "29"]);

  const modules = await Promise.all(Array.from({ length: 8 }, (_, i) => api.call("POST", "/module", { name: `Modul ${i}`, courseid: "20" })));
  for (const res of modules) assert.strictEqual(res.status, 200, res.text);
  const moduleIds = modules.map((res) => res.body.id).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  assert.deepStrictEqual(moduleIds, ["m7", "m8", "m9", "m10", "m11", "m12", "m13", "m14"]);

  assert.strictEqual(await count(api, "courses"), 10);
  assert.strictEqual(await count(api, "modules"), 8);
  assert.strictEqual((await api.ok("POST", "/course", { name: "danach" })).id, "30");
});

test("an unknown resource is 404 with { MSG }", async () => {
  const api = await ready();
  await api.refused(404, "GET", "/courses");
  await api.refused(404, "GET", "/v1.2/nope?hash=placeholder");
  await api.refused(404, "POST", "/stats", {});
});
