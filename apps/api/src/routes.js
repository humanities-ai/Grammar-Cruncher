"use strict";

// route(method, resource, p2, p3, query, body) (plan.md "The seam"): the mock's `switch`, same order, on
// MySQL. Each call opens one withTx (a read gets a consistent snapshot, a write is atomic). Vocab lists and
// assignments are A5's and answer 404 until it adds them. No driver message reaches a body (errors.js).

const { HttpError } = require("./errors");
const { withTx } = require("./db");
const words = require("./repo/words");
const courses = require("./repo/courses");

async function route(method, resource, p2, p3, query, body) {
  switch (resource) {
    // ---- dashboard counters (note: the endpoint is "stat", not "stats") ----
    case "stat":
      if (method !== "GET") break;
      return withTx((conn) => words.stat(conn));

    // ---- dictionary ----
    case "word": {
      if (method === "GET") {
        if (p2 === "spelling") return withTx((conn) => words.spellingBuckets(conn, query.get("spelling") || ""));
        return withTx((conn) => words.listWords(conn));
      }
      if (method === "POST") return withTx((conn) => words.createWord(conn, p2, body));
      if (method === "PUT") return withTx((conn) => words.updateWord(conn, p3, body));
      if (method === "DELETE") return withTx((conn) => words.deleteWord(conn, p3));
      break;
    }

    // ---- courses / modules / sections ----
    case "course": {
      if (method === "GET") return withTx((conn) => courses.listCourses(conn));
      if (method === "POST") return withTx((conn) => courses.createCourse(conn, body));
      if (method === "PUT") return withTx((conn) => courses.updateCourse(conn, p2, body));
      if (method === "DELETE") return withTx((conn) => courses.deleteCourse(conn, p2));
      break;
    }

    case "module":
    case "section": {
      if (method === "GET") return withTx((conn) => courses.listChildren(conn, resource));
      if (method === "POST") return withTx((conn) => courses.createChild(conn, resource, body));
      if (method === "PUT") return withTx((conn) => courses.updateChild(conn, resource, p2, body));
      if (method === "DELETE") return withTx((conn) => courses.deleteChild(conn, resource, p2));
      break;
    }

    default:
      throw new HttpError(404, `unknown resource "${resource}"`);
  }

  throw new HttpError(405, `${method} not supported for "${resource}"`);
}

module.exports = { route };
