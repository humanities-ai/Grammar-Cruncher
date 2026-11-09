"use strict";

// Denormalisation (from apps/admin/mock-backend/server.js:77-178), as functions of rows instead of a
// global db. `rows` holds what the mock read from db, under the same names. Row order is kept and
// no row is mutated.

const { recycleFields } = require("./recycle");

const findById = (list, id) => (list || []).find((x) => x.id === id) || null;

const courseShape = (c, rows) => ({
  id: c.id,
  name: c.name,
  module: (rows.modules || [])
    .filter((m) => m.courseid === c.id)
    .map((m) => ({ id: m.id, name: m.name, courseid: m.courseid })),
  section: (rows.sections || [])
    .filter((s) => s.courseid === c.id)
    .map((s) => ({ id: s.id, name: s.name, courseid: s.courseid })),
});

const vocabShape = (v, rows) => ({
  id: v.id,
  name: v.name,
  module: (v.moduleids || [])
    .map((id) => findById(rows.modules, id))
    .filter(Boolean)
    .map((m) => ({ id: m.id, name: m.name, courseid: m.courseid })),
  nounlist: v.nounlist || [],
  verblist: v.verblist || [],
  modifierlist: v.modifierlist || [],
});

// Shared by the admin list, the admin detail and the student views.
function assignmentBase(a, rows) {
  const mod = findById(rows.modules, a.moduleid);
  const sec = findById(rows.sections, a.sectionid);
  const course = findById(rows.courses, (mod && mod.courseid) || (sec && sec.courseid));
  return {
    id: a.id,
    name: a.name,
    type: a.type,
    grade: a.grade,
    published: a.published,
    start: a.start,
    due: a.due,
    vocabid: a.vocabid,
    ...recycleFields(a),
    course: course ? { id: course.id, name: course.name } : null,
    module: mod ? { id: mod.id, name: mod.name } : null,
    section: sec ? { id: sec.id, name: sec.name } : null,
  };
}

const assignmentDetail = (a, rows) => ({
  ...assignmentBase(a, rows),
  directions: a.directions,
  passage: a.passage,
  position: a.position || [],
});

// The student app reads vocab words by `id`, but vocab lists store `posid`. Map across.
function studentAssignment(a, rows) {
  const detail = assignmentDetail(a, rows);
  const list = a.vocabid ? findById(rows.vocab, a.vocabid) : null;
  const project = (items) =>
    (items || []).map((w) => ({ id: w.posid, spelling: w.spelling, pos: w.pos }));

  return {
    ...detail,
    vocab: list
      ? {
          nounlist: project(list.nounlist),
          verblist: project(list.verblist),
          modifierlist: project(list.modifierlist),
        }
      : null,
  };
}

module.exports = { courseShape, vocabShape, assignmentBase, assignmentDetail, studentAssignment };
