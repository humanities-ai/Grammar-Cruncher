#!/usr/bin/env node
//
// Contract check for the mock backend.
//
//   npm run mock-backend:verify     (with the server already running on :3002)
//
// This does NOT test the server in isolation. It re-implements apiParser() from
// src/utils/httpUtils.js, reads both apps' .env files, and then calls
// every backend endpoint the two apps actually use -- asserting the response
// shape each consumer depends on. If someone changes a URL, an .env value, or a
// payload shape in either app, this is what catches it.
const fs = require("fs");

function loadEnv(file) {
  const env = {};
  fs.readFileSync(file, "utf8").split("\n").forEach((line) => {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].trim().replace(/^"(.*)"$/, "$1");
  });
  return env;
}

// Verbatim port of apiParser's development branch.
const makeParser = (env) => (param1, { param2 = "", param3 = "", devParam = "" } = {}) =>
  `${env.REACT_APP_BASE_API_DEV}/${env.REACT_APP_DEV_VERSION}/${param1}` +
  `${param2 ? "/" + param2 : ""}${param3 ? "/" + param3 : ""}` +
  `${devParam ? devParam : "?"}${env.REACT_APP_HASH_DEV}`;

const path = require("path");
const adminEnv = loadEnv(path.join(__dirname, "..", ".env"));

// apps/student sits beside apps/admin. If its .env has not been created yet
// (cp .env.example .env), run the admin half rather than failing.
const studentEnvFile = path.join(__dirname, "..", "..", "student", ".env");
const hasStudent = fs.existsSync(studentEnvFile);
const studentEnv = hasStudent ? loadEnv(studentEnvFile) : null;
if (!hasStudent) {
  console.log("note: apps/student/.env not found — skipping the student half of the contract\n");
}

// Exactly the calls each app's thunks make.
const calls = [
  ["admin", "getStats",             (p) => p("stat"),                                            (d) => typeof d.words === "number"],
  ["admin", "getAllWords",          (p) => p("word"),                                            (d) => Array.isArray(d.words)],
  ["admin", "getAllCourses",        (p) => p("course"),                                          (d) => Array.isArray(d) && Array.isArray(d[0].module)],
  ["admin", "getVocabLists",        (p) => p("vocab"),                                           (d) => Array.isArray(d) && Array.isArray(d[0].nounlist)],
  ["admin", "getAllAssignments",    (p) => p("assignment-admin"),                                (d) => Array.isArray(d) && d[0].course != null],
  ["admin", "getAssignment(201)",   (p) => p("assignment-admin", { param2: "201" }),             (d) => !Array.isArray(d) && Array.isArray(d.position)],
  ["admin", "getSpecificWord(Kind)",(p) => p("word", { param2: "spelling?spelling=Kind", devParam: "&" }), (d) => Array.isArray(d.noun) && d.noun.length === 1],

  ["student", "getAllCourses",         (p) => p("course"),                                       (d) => Array.isArray(d) && Array.isArray(d[0].section)],
  ["student", "getAllWords",           (p) => p("word"),                                         (d) => Array.isArray(d.words)],
  ["student", "getAllAssignments",     (p) => p("assignment-student"),                           (d) => Array.isArray(d)],
  ["student", "getSectionAssignments(1)", (p) => p("assignment-section", { param2: "1" }),        (d) => Array.isArray(d) && d.every((a) => a.section.id === "1")],
  ["student", "getAssignment(201)",    (p) => p("assignment-student", { param2: "201" }),        (d) => Array.isArray(d) && d[0] && d[0].vocab && Array.isArray(d[0].vocab.nounlist)],
  ["student", "getSpecificWord(Kind)", (p) => p("word", { param2: "spelling?spelling=Kind", devParam: "&" }), (d) => Array.isArray(d.noun)],
];

(async () => {
  let pass = 0, fail = 0;
  for (const [app, name, build, check] of calls) {
    if (app === "student" && !hasStudent) continue;
    const parser = makeParser(app === "admin" ? adminEnv : studentEnv);
    const url = build(parser);
    try {
      const res = await fetch(url, { headers: { Origin: `http://localhost:${app === "admin" ? 3000 : 3001}` } });
      const data = await res.json();
      const ok = res.status === 200 && check(data);
      console.log(`${ok ? "PASS" : "FAIL"}  ${app.padEnd(7)} ${name.padEnd(24)} ${res.status}  ${url.replace(/^http:\/\/localhost:3002/, "")}`);
      ok ? pass++ : fail++;
      if (!ok) console.log("      got:", JSON.stringify(data).slice(0, 200));
    } catch (e) {
      console.log(`FAIL  ${app.padEnd(7)} ${name.padEnd(24)} ${e.message}`);
      fail++;
    }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
