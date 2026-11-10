"use strict";

// The course tree: course, module, section (plan.md A4; the mock's "courses / modules / sections"). Lists are
// in creation order (`seq`). A name never sent reads as null. Each function takes a connection first.

const { HttpError } = require("../errors");
const { courseShape } = require("../shape");
const { nextId } = require("./ids");

const notFound = (kind, id) => new HttpError(404, `no ${kind} ${id}`);

// P11: a name is a string, null or nothing.
function nameOf(body) {
  const name = body.name;
  if (name === undefined || name === null) return null;
  if (typeof name !== "string") throw new HttpError(400, "That request could not be saved.");
  return name;
}

// R7: a courseid is a string or number, never null or absent; the database refuses one that names no course.
function courseIdOf(value) {
  if (typeof value !== "string" && typeof value !== "number") throw new HttpError(400, "That request could not be saved.");
  return String(value);
}

const PREFIX = { module: "m", section: "" };

async function listCourses(conn) {
  const [courses] = await conn.query("SELECT `id`, `name` FROM courses ORDER BY `seq`");
  const rows = { modules: await listChildren(conn, "module"), sections: await listChildren(conn, "section") };
  return courses.map((c) => courseShape({ id: c.id, name: c.name }, rows));
}

async function createCourse(conn, body) {
  const name = nameOf(body);
  const id = await nextId(conn, "course");
  await conn.query("INSERT INTO courses (`id`, `name`) VALUES (?, ?)", [id, name]);
  return { id, name };
}

async function updateCourse(conn, id, body) {
  if (id === undefined) throw notFound("course", id);
  const [rows] = await conn.query("SELECT `id`, `name` FROM courses WHERE `id` = ? FOR UPDATE", [String(id)]);
  if (rows.length === 0) throw notFound("course", id);
  let name = rows[0].name;
  if (body.name !== undefined) {
    name = nameOf(body);
    await conn.query("UPDATE courses SET `name` = ? WHERE `id` = ?", [name, rows[0].id]);
  }
  return { id: rows[0].id, name };
}

// Modules and sections go with the course through their foreign key.
async function deleteCourse(conn, id) {
  const [res] = await conn.query("DELETE FROM courses WHERE `id` = ?", [String(id)]);
  if (res.affectedRows === 0) throw notFound("course", id);
  return { deleted: String(id) };
}

async function listChildren(conn, kind) {
  const [rows] =
    kind === "module"
      ? await conn.query("SELECT `id`, `name`, `course_id` FROM modules ORDER BY `seq`")
      : await conn.query("SELECT `id`, `name`, `course_id` FROM sections ORDER BY `seq`");
  return rows.map((r) => ({ id: r.id, name: r.name, courseid: r.course_id }));
}

async function createChild(conn, kind, body) {
  const name = nameOf(body);
  const courseid = courseIdOf(body.courseid);
  const id = await nextId(conn, kind, PREFIX[kind]);
  if (kind === "module") {
    await conn.query("INSERT INTO modules (`id`, `name`, `course_id`) VALUES (?, ?, ?)", [id, name, courseid]);
  } else {
    await conn.query("INSERT INTO sections (`id`, `name`, `course_id`) VALUES (?, ?, ?)", [id, name, courseid]);
  }
  return { id, name, courseid };
}

async function updateChild(conn, kind, id, body) {
  if (id === undefined) throw notFound(kind, id);
  const [rows] =
    kind === "module"
      ? await conn.query("SELECT `id`, `name`, `course_id` FROM modules WHERE `id` = ? FOR UPDATE", [String(id)])
      : await conn.query("SELECT `id`, `name`, `course_id` FROM sections WHERE `id` = ? FOR UPDATE", [String(id)]);
  if (rows.length === 0) throw notFound(kind, id);
  const item = { id: rows[0].id, name: rows[0].name, courseid: rows[0].course_id };
  if (body.name !== undefined) item.name = nameOf(body);
  if (body.courseid !== undefined) item.courseid = courseIdOf(body.courseid);
  if (kind === "module") {
    await conn.query("UPDATE modules SET `name` = ?, `course_id` = ? WHERE `id` = ?", [item.name, item.courseid, item.id]);
  } else {
    await conn.query("UPDATE sections SET `name` = ?, `course_id` = ? WHERE `id` = ?", [item.name, item.courseid, item.id]);
  }
  return item;
}

async function deleteChild(conn, kind, id) {
  const [res] =
    kind === "module"
      ? await conn.query("DELETE FROM modules WHERE `id` = ?", [String(id)])
      : await conn.query("DELETE FROM sections WHERE `id` = ?", [String(id)]);
  if (res.affectedRows === 0) throw notFound(kind, id);
  return { deleted: String(id) };
}

module.exports = {
  listCourses,
  createCourse,
  updateCourse,
  deleteCourse,
  listChildren,
  createChild,
  updateChild,
  deleteChild,
};
