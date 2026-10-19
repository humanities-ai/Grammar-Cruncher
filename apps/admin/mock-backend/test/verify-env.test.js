// Tests for verify.js choosing each app's env file, checking required keys and
// redacting the dev hash in its output.
//
//   npm run test:mock
//
// Spec: docs/specs/contract-env-fallback/ (R1-R6, R8, R10; R7 is agent-verify e2e).
//
// node:test only, zero dependencies. Every .env / .env.example here is synthetic
// and lives under os.tmpdir(); nothing reads apps/*/.env. Synthetic
// REACT_APP_BASE_API_DEV values always point at an in-process server on
// 127.0.0.1 with an ephemeral port, never at :3002.
//
// verify.js is required lazily (loadVerify) so that, before it exports its
// helpers, each test fails with its own message instead of the whole file
// failing to load. The spawn tests call loadVerify() first too: an older
// verify.js ignores --apps-dir and would read the real apps/admin/.env.

const { test, describe, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const VERIFY = path.join(__dirname, "..", "verify.js");
const PLACEHOLDER = "<REACT_APP_HASH_DEV>";
const IS_ROOT = typeof process.getuid === "function" && process.getuid() === 0;

function loadVerify() {
  const mod = require(VERIFY);
  for (const name of ["envSource", "loadEnv", "missingKeys"]) {
    assert.equal(typeof mod[name], "function", `verify.js must export ${name}()`);
  }
  return mod;
}

// ---- synthetic files -------------------------------------------------------

const roots = [];
after(() => {
  for (const d of roots) fs.rmSync(d, { recursive: true, force: true });
});
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "gc-verify-env-"));
  roots.push(d);
  return d;
}
const envText = (obj) => Object.entries(obj).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
function put(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof obj === "string" ? obj : envText(obj));
}
const appEnv = (base, hash) => ({
  REACT_APP_BASE_API_DEV: base,
  REACT_APP_DEV_VERSION: "v1.1",
  REACT_APP_HASH_DEV: hash,
});

// ---- in-process backend stand-in --------------------------------------------

// Echo: 200 + {"url": req.url}. Every shape check fails, so every call prints a
// FAIL line with its URL and a got: line that echoes the hash back.
const echo = (url) => ({ url });

// Shaped: just enough of each response for every one of the 13 checks to pass.
function shaped(url) {
  const p = url.split("?")[0].replace(/^\/v1\.1/, "");
  const bodies = {
    "/stat": { words: 3 },
    "/word": { words: [] },
    "/word/spelling": { noun: [{ spelling: "Kind" }] },
    "/course": [{ module: [], section: [] }],
    "/vocab": [{ nounlist: [] }],
    "/assignment-admin": [{ course: { id: "2" } }],
    "/assignment-admin/201": { position: [] },
    "/assignment-student": [{ vocab: { nounlist: [] } }],
    "/assignment-section/1": [{ section: { id: "1" } }],
    "/assignment-student/201": [{ vocab: { nounlist: [] } }],
  };
  return bodies[p] || {};
}

async function startServer(respond = echo) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ url: req.url, origin: req.headers.origin });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(respond(req.url)));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((r) => {
      if (server.closeAllConnections) server.closeAllConnections();
      server.close(r);
    }),
  };
}

// Async spawn: the server above shares this event loop, so spawnSync would deadlock.
function runVerify(appsDir) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [VERIFY, "--apps-dir", appsDir], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), 20000);
    child.on("error", reject);
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const lines = stdout.split("\n");
      resolve({
        code, signal, stdout, stderr, all: stdout + stderr, lines,
        results: lines.filter((l) => /^(PASS|FAIL)\s/.test(l)),
        notes: lines.filter((l) => l.startsWith("note:")),
        firstResult: lines.findIndex((l) => /^(PASS|FAIL)\s/.test(l)),
      });
    });
  });
}

// ---- seeded PRNG (mulberry32), so property failures reproduce -------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rnd, s) => s[Math.floor(rnd() * s.length)];
const int = (rnd, lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const str = (rnd, chars, lo, hi) => Array.from({ length: int(rnd, lo, hi) }, () => pick(rnd, chars)).join("");

// ---- envSource (R1, R2, R4) ----------------------------------------------------

describe("envSource picks each app's env file", () => {
  const TEMPLATE = { REACT_APP_HASH_DEV: "hash=from-template" };

  test("R1: a regular, readable .env is used, not .env.example", () => {
    const { envSource } = loadVerify();
    const d = tmpDir();
    put(path.join(d, ".env"), { REACT_APP_HASH_DEV: "hash=from-env" });
    put(path.join(d, ".env.example"), TEMPLATE);
    const src = envSource(d);
    assert.equal(src.file, path.join(d, ".env"));
    assert.equal(src.fallback, false);
  });

  const fallsBack = (d, reason) => {
    const { envSource, loadEnv } = loadVerify();
    assert.deepEqual(envSource(d), { file: path.join(d, ".env.example"), fallback: true, reason });
    assert.deepEqual(loadEnv(envSource(d).file), TEMPLATE);
  };

  test("R2: a missing .env falls back to .env.example with reason 'missing'", () => {
    const d = tmpDir();
    put(path.join(d, ".env.example"), TEMPLATE);
    fallsBack(d, "missing");
  });

  test("R2: an .env with mode 000 falls back with reason 'unreadable' (skipped when running as root, where chmod does not stop reads)",
    { skip: IS_ROOT && "running as root: chmod 000 does not stop reads" }, () => {
      const d = tmpDir();
      put(path.join(d, ".env"), { REACT_APP_HASH_DEV: "hash=locked" });
      fs.chmodSync(path.join(d, ".env"), 0o000);
      put(path.join(d, ".env.example"), TEMPLATE);
      fallsBack(d, "unreadable");
    });

  test("R2: an .env symlinked to /dev/null (a character device, like the sandbox mask) falls back with reason 'unreadable'", () => {
    const d = tmpDir();
    fs.symlinkSync("/dev/null", path.join(d, ".env"));
    put(path.join(d, ".env.example"), TEMPLATE);
    fallsBack(d, "unreadable");
  });

  test("R2: an .env that is a directory falls back with reason 'unreadable'", () => {
    const d = tmpDir();
    fs.mkdirSync(path.join(d, ".env"));
    put(path.join(d, ".env.example"), TEMPLATE);
    fallsBack(d, "unreadable");
  });

  test("R4: neither .env nor .env.example gives null (also for an app dir that does not exist)", () => {
    const { envSource } = loadVerify();
    const d = tmpDir();
    assert.equal(envSource(d), null);
    assert.equal(envSource(path.join(d, "not-checked-out")), null);
  });
});

// ---- missingKeys (R5) ---------------------------------------------------------

describe("missingKeys", () => {
  test("R5: names the required keys that are blank or absent", () => {
    const { missingKeys } = loadVerify();
    const env = { REACT_APP_BASE_API_DEV: "http://127.0.0.1:1", REACT_APP_HASH_DEV: "", OTHER: "x" };
    assert.deepEqual([...missingKeys(env)].sort(), ["REACT_APP_DEV_VERSION", "REACT_APP_HASH_DEV"]);
    assert.deepEqual([...missingKeys({})].sort(), ["REACT_APP_BASE_API_DEV", "REACT_APP_DEV_VERSION", "REACT_APP_HASH_DEV"]);
  });

  test("R5: a complete env has no missing keys", () => {
    const { missingKeys } = loadVerify();
    assert.deepEqual([...missingKeys({ ...appEnv("http://127.0.0.1:1", "hash=x"), EXTRA: "" })], []);
  });
});

// ---- loadEnv (R8) ---------------------------------------------------------------

describe("loadEnv parses exactly as before", () => {
  test("R8: today's KEY=value, KEY = value, quoted, comment, blank and CRLF lines give the pinned values", () => {
    const { loadEnv } = loadVerify();
    const d = tmpDir();
    const file = path.join(d, ".env");
    put(file, [
      "A=v", "B = v", 'C = "v"', 'D="a b"', "# E=commented", "", "   ", "F=v # c",
      "lower=v", "REACT_APP_V2=x", "H=crlf\r", '  I  =  "q"  ', "J=", 'K="open', "L=x=y",
      "export M=1", "N=1", "N=2", "O='single'", "\tP\t=\ttab",
    ].join("\n"));
    assert.deepEqual(loadEnv(file), {
      A: "v", B: "v", C: "v", D: "a b", F: "v # c", H: "crlf", I: "q", J: "",
      K: '"open', L: "x=y", N: "2", O: "'single'", P: "tab",
    });
  });
});

// ---- R6 [PROPERTY] ------------------------------------------------------------

const R6_SEED = 20261019;
const R6_CASES = 200;
test(`R6 [PROPERTY]: a usable .env is used alone, never mixed with .env.example (mulberry32 seed ${R6_SEED}, ${R6_CASES} cases)`, () => {
  const { envSource, loadEnv } = loadVerify();
  const rnd = mulberry32(R6_SEED);
  const KEY = "ABCDEFGHIJKLMNOPQRSTUVWXYZ_";
  // Printable ASCII without '"'; no leading/trailing space (inputs today's parser keeps unchanged).
  const INNER = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).filter((c) => c !== '"').join("");
  const EDGE = INNER.replace(" ", "");
  const value = () => {
    const n = int(rnd, 1, 20);
    return n === 1 ? pick(rnd, EDGE) : pick(rnd, EDGE) + str(rnd, INNER, n - 2, n - 2) + pick(rnd, EDGE);
  };
  const line = (k, v) => pick(rnd, [`${k}=${v}`, `${k} = ${v}`, `${k}="${v}"`]);
  const root = tmpDir();

  for (let i = 0; i < R6_CASES; i++) {
    const env = {};
    for (let n = int(rnd, 1, 8); Object.keys(env).length < n;) env[str(rnd, KEY, 1, 12)] = value();
    // A different set: some shared keys with other values, plus keys only the template has.
    const example = {};
    for (const k of Object.keys(env)) if (rnd() < 0.5) example[k] = env[k] + "x";
    for (let n = int(rnd, 1, 4); n > 0; n--) example[str(rnd, KEY, 1, 12)] = value();
    if (JSON.stringify(example) === JSON.stringify(env)) example.TEMPLATE_ONLY = "t";

    const d = path.join(root, String(i));
    put(path.join(d, ".env"), Object.entries(env).map(([k, v]) => line(k, v)).join("\n") + "\n");
    put(path.join(d, ".env.example"), example);
    const src = envSource(d);
    const ctx = `case ${i} (seed ${R6_SEED}): .env=${JSON.stringify(env)} .env.example=${JSON.stringify(example)}`;
    assert.equal(src.file, path.join(d, ".env"), ctx);
    assert.equal(src.fallback, false, ctx);
    assert.deepEqual(loadEnv(src.file), env, ctx);
  }
});

// ---- verify.js as a process (R3, R4, R5, R8, R10) ---------------------------------

describe("verify.js --apps-dir output and exit codes", () => {
  const A = "hash=synthetic-a1";
  const S = "hash=synthetic-s1";

  test("R3: fallback notes name the app and its .env.example, before the first result line", async () => {
    loadVerify();
    const srv = await startServer();
    try {
      const apps = tmpDir();
      put(path.join(apps, "admin", ".env.example"), appEnv(srv.base, A)); // admin/.env missing
      fs.mkdirSync(path.join(apps, "student", ".env"), { recursive: true }); // student/.env unreadable
      put(path.join(apps, "student", ".env.example"), appEnv(srv.base, S));
      const r = await runVerify(apps);
      const adminNote = r.lines.findIndex((l) => l.startsWith("note:") && l.includes("admin") && l.includes(".env.example"));
      const studentNote = r.lines.findIndex((l) => l.startsWith("note:") && l.includes("student") && l.includes(".env.example"));
      assert.ok(adminNote >= 0, `no note naming admin and its .env.example:\n${r.all}`);
      assert.ok(studentNote >= 0 && studentNote !== adminNote, `no note naming student and its .env.example:\n${r.all}`);
      assert.ok(r.firstResult > Math.max(adminNote, studentNote), `notes must come before the results:\n${r.all}`);
      assert.equal(srv.requests.length, 13, "the student half runs from its template too (R2)");
      assert.ok(!r.all.includes(A) && !r.all.includes(S), `hash printed (R10):\n${r.all}`);
    } finally { await srv.close(); }
  });

  test("R4: admin with neither .env nor .env.example exits 1 naming both files, before any request", async () => {
    loadVerify();
    const srv = await startServer();
    try {
      const apps = tmpDir();
      fs.mkdirSync(path.join(apps, "admin"));
      put(path.join(apps, "student", ".env"), appEnv(srv.base, S));
      const r = await runVerify(apps);
      assert.equal(r.code, 1, r.all);
      assert.match(r.all, /admin/);
      assert.match(r.all, /\.env(?!\.example)/, "names the missing .env");
      assert.match(r.all, /\.env\.example/, "names the missing .env.example");
      assert.equal(srv.requests.length, 0);
      assert.deepEqual(r.results, []);
    } finally { await srv.close(); }
  });

  test("R4: student with neither file is skipped with a note; the 7 admin calls still run", async () => {
    loadVerify();
    const srv = await startServer();
    try {
      const apps = tmpDir();
      put(path.join(apps, "admin", ".env"), appEnv(srv.base, A));
      fs.mkdirSync(path.join(apps, "student"));
      const r = await runVerify(apps);
      const note = r.lines.findIndex((l) => l.startsWith("note:") && l.includes("student") && /skip/i.test(l));
      assert.ok(note >= 0 && note < r.firstResult, `no student skip note before the results:\n${r.all}`);
      assert.equal(srv.requests.length, 7);
      assert.ok(srv.requests.every((q) => q.origin === "http://localhost:3000"));
      assert.equal(r.results.length, 7);
      assert.ok(r.results.every((l) => /^(PASS|FAIL)\s+admin\s/.test(l)), r.all);
    } finally { await srv.close(); }
  });

  test("R5: admin values missing required keys exit 1 naming admin and the keys, before any request", async () => {
    loadVerify();
    const srv = await startServer();
    try {
      const apps = tmpDir();
      put(path.join(apps, "admin", ".env"), { REACT_APP_BASE_API_DEV: srv.base, REACT_APP_HASH_DEV: "" });
      put(path.join(apps, "student", ".env"), appEnv(srv.base, S));
      const r = await runVerify(apps);
      assert.equal(r.code, 1, r.all);
      assert.match(r.all, /admin/);
      assert.match(r.all, /REACT_APP_DEV_VERSION/);
      assert.match(r.all, /REACT_APP_HASH_DEV/);
      assert.equal(srv.requests.length, 0);
      assert.deepEqual(r.results, []);
      assert.ok(!r.all.includes(S), `hash printed (R10):\n${r.all}`);
    } finally { await srv.close(); }
  });

  test("R5: student values missing a required key exit 1 naming student, before any request (admin calls included)", async () => {
    loadVerify();
    const srv = await startServer();
    try {
      const apps = tmpDir();
      put(path.join(apps, "admin", ".env"), appEnv(srv.base, A));
      put(path.join(apps, "student", ".env.example"), { REACT_APP_DEV_VERSION: "v1.1", REACT_APP_HASH_DEV: S });
      const r = await runVerify(apps);
      assert.equal(r.code, 1, r.all);
      assert.match(r.all, /student/);
      assert.match(r.all, /REACT_APP_BASE_API_DEV/);
      assert.equal(srv.requests.length, 0);
      assert.deepEqual(r.results, []);
      assert.ok(!r.all.includes(A) && !r.all.includes(S), `hash printed (R10):\n${r.all}`);
    } finally { await srv.close(); }
  });

  test("R8: the same 13 calls, URLs, Origin headers and result lines; exit 0 when every call passes", async () => {
    loadVerify();
    const srv = await startServer(shaped);
    try {
      const apps = tmpDir();
      put(path.join(apps, "admin", ".env"), appEnv(srv.base, A));
      put(path.join(apps, "student", ".env"), appEnv(srv.base, S));
      const r = await runVerify(apps);
      const admin = ["stat", "word", "course", "vocab", "assignment-admin", "assignment-admin/201"]
        .map((p) => `/v1.1/${p}?${A}`).concat(`/v1.1/word/spelling?spelling=Kind&${A}`);
      const student = ["course", "word", "assignment-student", "assignment-section/1", "assignment-student/201"]
        .map((p) => `/v1.1/${p}?${S}`).concat(`/v1.1/word/spelling?spelling=Kind&${S}`);
      assert.deepEqual(srv.requests, [
        ...admin.map((url) => ({ url, origin: "http://localhost:3000" })),
        ...student.map((url) => ({ url, origin: "http://localhost:3001" })),
      ]);
      const names = [
        ["admin", "getStats"], ["admin", "getAllWords"], ["admin", "getAllCourses"], ["admin", "getVocabLists"],
        ["admin", "getAllAssignments"], ["admin", "getAssignment(201)"], ["admin", "getSpecificWord(Kind)"],
        ["student", "getAllCourses"], ["student", "getAllWords"], ["student", "getAllAssignments"],
        ["student", "getSectionAssignments(1)"], ["student", "getAssignment(201)"], ["student", "getSpecificWord(Kind)"],
      ];
      const urls = [...admin, ...student].map((u) => srv.base + u.split(A).join(PLACEHOLDER).split(S).join(PLACEHOLDER));
      assert.deepEqual(r.results, names.map(([app, name], i) => `PASS  ${app.padEnd(7)} ${name.padEnd(24)} 200  ${urls[i]}`));
      assert.match(r.stdout, /^13 passed, 0 failed$/m);
      assert.equal(r.code, 0, r.all);
      assert.ok(!r.all.includes(A) && !r.all.includes(S), `hash printed (R10):\n${r.all}`);
    } finally { await srv.close(); }
  });
});

// ---- R10 [PROPERTY] -------------------------------------------------------------

const R10_SEED = 1010;
const R10_RANDOM = 50;
// a-z, 0-9 and regex metacharacters only: nothing in the placeholder, nothing a URL
// or JSON re-encodes (spec plan, open question 2). Fixed cases break a naive RegExp.
const HASH_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789.+*()[]{}|^$-~!";
const FIXED = ["a+b", "x$y", "(", "*", "[q", "v1.1", "127.0.0.1"];

test(`R10 [PROPERTY]: no printed line contains either app's REACT_APP_HASH_DEV; result and got: lines show ${PLACEHOLDER} (mulberry32 seed ${R10_SEED}, ${R10_RANDOM} random + ${FIXED.length} fixed values)`, async () => {
  loadVerify();
  const rnd = mulberry32(R10_SEED);
  const values = [...FIXED, ...Array.from({ length: R10_RANDOM }, () => str(rnd, HASH_CHARS, 1, 24))];
  const srv = await startServer(echo);
  try {
    for (const [i, ha] of values.entries()) {
      let hs = str(rnd, HASH_CHARS, 1, 24);
      while (hs === ha) hs = str(rnd, HASH_CHARS, 1, 24);
      const apps = tmpDir();
      put(path.join(apps, "admin", ".env"), appEnv(srv.base, ha));
      put(path.join(apps, "student", ".env"), appEnv(srv.base, hs));
      srv.requests.length = 0;
      const r = await runVerify(apps);
      const ctx = `value ${i} (seed ${R10_SEED}) admin=${JSON.stringify(ha)} student=${JSON.stringify(hs)}\n${r.all}`;

      assert.equal(srv.requests.length, 13, ctx);
      srv.requests.forEach((q, n) => assert.ok(q.url.endsWith(n < 7 ? ha : hs), `request ${n} must send the real hash: ${q.url}\n${ctx}`));
      assert.ok(!r.stdout.includes(ha) && !r.stdout.includes(hs), `stdout contains a hash\n${ctx}`);
      assert.ok(!r.stderr.includes(ha) && !r.stderr.includes(hs), `stderr contains a hash\n${ctx}`);
      assert.equal(r.results.length, 13, ctx);
      assert.ok(r.results.every((l) => l.startsWith("FAIL") && l.includes(PLACEHOLDER)), `result line without ${PLACEHOLDER}\n${ctx}`);
      // The indented got: lines. Matched by indent, not by "got:": redaction may
      // legitimately over-redact fixed text (a hash of "o" turns it into g<...>t:).
      const got = r.lines.filter((l) => /^\s+\S/.test(l));
      assert.equal(got.length, 13, ctx);
      assert.ok(got.every((l) => l.includes(PLACEHOLDER)), `got: line without ${PLACEHOLDER}\n${ctx}`);
      assert.equal(r.code, 1, `a failing call must exit 1 (R8)\n${ctx}`);
    }
  } finally { await srv.close(); }
});
