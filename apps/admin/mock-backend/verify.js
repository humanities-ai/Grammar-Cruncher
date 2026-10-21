#!/usr/bin/env node
//
// Contract check for the mock backend.
//
//   npm run mock-backend:verify     (with the server already running on :3002)
//   node verify.js --apps-dir <dir> (admin in <dir>/admin, student in <dir>/student)
//
// This does NOT test the server in isolation. It re-implements apiParser() from
// src/utils/httpUtils.js, takes each app's REACT_APP_* values from its env file,
// and then calls every backend endpoint the two apps actually use -- asserting
// the response shape each consumer depends on. If someone changes a URL, an env
// value, or a payload shape in either app, this is what catches it.
//
// Env files: an app's .env is used alone when it is a regular, readable file.
// If it is missing, unreadable (e.g. masked by a sandbox) or not a regular file,
// the .env.example beside it is used instead and a "note:" line says so. With
// neither file, admin is an error and student is skipped; an .env.example that exists but
// cannot be read is an error (exit 1) for either app. The values in use must
// include REACT_APP_BASE_API_DEV, REACT_APP_DEV_VERSION and REACT_APP_HASH_DEV,
// or the check exits 1 before making any call.
//
// Output never contains REACT_APP_HASH_DEV: it is shown as <REACT_APP_HASH_DEV>.
// The requests themselves still send the real value.
const fs = require("fs");
const path = require("path");

function loadEnv(file) {
  const env = {};
  fs.readFileSync(file, "utf8").split("\n").forEach((line) => {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].trim().replace(/^"(.*)"$/, "$1");
  });
  return env;
}

const REQUIRED_KEYS = ["REACT_APP_BASE_API_DEV", "REACT_APP_DEV_VERSION", "REACT_APP_HASH_DEV"];
const missingKeys = (env) => REQUIRED_KEYS.filter((k) => !env[k]);

const isRegular = (file) => {
  try { return fs.statSync(file).isFile(); } catch (e) { return false; }
};
const isReadable = (file) => {
  try { fs.accessSync(file, fs.constants.R_OK); return true; } catch (e) { return false; }
};

// Which env file an app's values come from: its .env if usable, else .env.example, else null.
function envSource(appDir) {
  const envFile = path.join(appDir, ".env");
  const example = path.join(appDir, ".env.example");
  let reason = "unreadable";
  try { fs.statSync(envFile); } catch (e) { if (e && e.code === "ENOENT") reason = "missing"; }
  if (reason !== "missing" && isRegular(envFile) && isReadable(envFile)) return { file: envFile, fallback: false };
  if (!isRegular(example)) return null;
  return { file: example, fallback: true, reason };
}

// Verbatim port of apiParser's development branch.
const makeParser = (env) => (param1, { param2 = "", param3 = "", devParam = "" } = {}) =>
  `${env.REACT_APP_BASE_API_DEV}/${env.REACT_APP_DEV_VERSION}/${param1}` +
  `${param2 ? "/" + param2 : ""}${param3 ? "/" + param3 : ""}` +
  `${devParam ? devParam : "?"}${env.REACT_APP_HASH_DEV}`;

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
  ["student", "getAssignment(105)",    (p) => p("assignment-student", { param2: "105" }),        (d) => Array.isArray(d) && d[0] && d[0].recycle === 1 && typeof d[0].recyclemodifier === "number"],
  ["student", "getSpecificWord(Kind)", (p) => p("word", { param2: "spelling?spelling=Kind", devParam: "&" }), (d) => Array.isArray(d.noun)],
];

const PLACEHOLDER = "<REACT_APP_HASH_DEV>";

async function main() {
  const argv = process.argv.slice(2);
  const i = argv.indexOf("--apps-dir");
  const appsDir = i >= 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : path.join(__dirname, "..", "..");

  // Every printed line goes through say(): a literal (not RegExp) replace of both hashes.
  const secrets = [];
  // Longest first: if one hash is a prefix of the other, replacing the shorter first would
  // leave the rest of the longer one printed.
  const redact = (text) => [...secrets].sort((a, b) => b.length - a.length).reduce((t, h) => t.split(h).join(PLACEHOLDER), String(text));
  const say = (text = "", stream = process.stdout) => stream.write(redact(text) + "\n");
  const fail = (text) => { say(text, process.stderr); process.exit(1); };

  // Resolve an app's values. A .env that passes the stat checks but still can't be read
  // falls back like any other unreadable one.
  const resolve = (app) => {
    const dir = path.join(appsDir, app);
    const example = path.join(dir, ".env.example");
    let src = envSource(dir);
    if (!src) return { app, dir, src: null };
    try {
      return { app, dir, src, env: loadEnv(src.file) };
    } catch (e) {
      if (src.fallback) return { app, dir, src: null, unreadable: example };
      if (!fs.existsSync(example)) return { app, dir, src: null };
      src = { file: example, fallback: true, reason: "unreadable" };
      try { return { app, dir, src, env: loadEnv(example) }; } catch (e2) { return { app, dir, src: null, unreadable: example }; }
    }
  };

  const admin = resolve("admin");
  const student = resolve("student");
  for (const a of [admin, student]) if (a.env && a.env.REACT_APP_HASH_DEV) secrets.push(a.env.REACT_APP_HASH_DEV);

  // Why an app has no values: no env file at all, or a .env it can't use and no template.
  const noValues = (a) => {
    const envFile = path.join(a.dir, ".env");
    const example = path.join(a.dir, ".env.example");
    return fs.existsSync(envFile)
      ? `${envFile} is unreadable and there is no ${example}`
      : `neither ${envFile} nor ${example} exists`;
  };

  for (const a of [admin, student]) {
    if (a.unreadable) fail(`error: ${a.app}: ${a.unreadable} exists but is unreadable -- cannot run the contract check`);
  }
  if (!admin.src) {
    fail(`error: admin: ${noValues(admin)} -- cannot run the contract check`);
  }
  const hasStudent = !!student.src;
  for (const a of [admin, student]) {
    if (a.src && a.src.fallback) {
      say(`note: ${a.app}: using ${a.src.file} (${a.app} .env ${a.src.reason}); values are the public template ones`);
    }
  }
  if (!hasStudent) {
    say(`note: student: ${noValues(student)} -- skipping the student half of the contract`);
  }
  for (const a of hasStudent ? [admin, student] : [admin]) {
    const missing = missingKeys(a.env);
    if (missing.length) fail(`error: ${a.app}: ${a.src.file} lacks ${missing.join(", ")} -- no calls made`);
  }
  say();

  let pass = 0, failed = 0;
  for (const [app, name, build, check] of calls) {
    if (app === "student" && !hasStudent) continue;
    const parser = makeParser(app === "admin" ? admin.env : student.env);
    const url = build(parser);
    try {
      const res = await fetch(url, { headers: { Origin: `http://localhost:${app === "admin" ? 3000 : 3001}` } });
      let data, isJson = true;
      try { data = await res.json(); } catch (e) { isJson = false; }
      const ok = isJson && res.status === 200 && check(data);
      say(`${ok ? "PASS" : "FAIL"}  ${app.padEnd(7)} ${name.padEnd(24)} ${res.status}  ${url.replace(/^http:\/\/localhost:3002/, "")}`);
      ok ? pass++ : failed++;
      if (!ok) say("      got: " + (isJson ? redact(JSON.stringify(data)).slice(0, 200) : "response is not JSON"));
    } catch (e) {
      say(`FAIL  ${app.padEnd(7)} ${name.padEnd(24)} ${e.message}`);
      failed++;
    }
  }
  say(`\n${pass} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

module.exports = { envSource, loadEnv, missingKeys };

if (require.main === module) main();
