"use strict";

// Auth, CORS and the write log (docs/specs/gc-api R13 to R18, P2, P18 to P23, D-2; task A6).
//
// What this file pins, because plan.md leaves it open. The implementer builds to these:
// - auth.js exports loadAuthConfig(env), classify(method, resource) and authorize(req, config), all pure.
// - classify returns "public" (no identity), "identity" (any identity) or "instructor". The table is
//   exact: GET healthz is public; GET course, word, assignment-student and assignment-section need an
//   identity; everything else, in any method, needs an instructor.
// - authorize reads req.method, req.url and req.headers (lowercase names, as node gives them). It returns
//   { identity } to allow, with null in `none` mode, and throws errors.js's HttpError to refuse. It must
//   find the resource exactly as server.js does, or a crafted path is judged as one route and served as another.
// - createServer({ route, auth, state, log, cors }): `cors` is optional and is { origins: [exact origins] }.
//   Absent or empty means no CORS at all. CORS headers go only on GET, POST, PUT and DELETE responses to a
//   listed origin, and on a preflight (OPTIONS, a listed Origin, and an Access-Control-Request-Method).
// - Write log: each response puts one string, one JSON object, through `log` (callable, or .info, .write).
//   main() sends it to stdout. The fake below takes any of these. auth(req) may return undefined.
// - main() parses CORS_ORIGINS on `,` (trimmed, blanks dropped), and requiring server.js must not run it.
//
// Stricter than the brief (each is fail-closed, or follows from R15/R17/R18):
// - NODE_ENV compared trimmed and case-insensitively for R16, so `Production` can't fall through to `none`.
// - `identity` is null on GET, HEAD and OPTIONS, refused or not. PATCH's identity is left open.
// - `id`: `word/{pos}` is not an id, so PUT and DELETE take p3, POST takes the created id, and
//   GET word/spelling is null. Only a POST's result gives a created id, and never the body.
// - CORS responses to a listed origin carry `Vary: Origin` and no Allow-Credentials, and the preflight
//   doesn't allow the identity headers.

const { test, describe } = require("node:test");
const assert = require("node:assert");
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const API_ROOT = path.join(__dirname, "..", "..");
const SRC = path.join(API_ROOT, "src");
const JSON_TYPE = "application/json; charset=utf-8";
const MSG_401 = "Sign-in required.";
const MSG_403 = "You don't have permission to do that.";
const CANARY = "CANARY" + "-not-a-real-password";
const WAIT_MS = 15000;

const D2 = { GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "faculty;staff" };
const ANON = {};
const STUDENT = { "X-Remote-User": "student@example.test", "X-Remote-Affiliation": "student" };
const PROF = { "X-Remote-User": "prof@example.test", "X-Remote-Affiliation": "faculty" };
const ORIGIN = "http://localhost:3000";
const OTHER_ORIGIN = "http://localhost:3001";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function load(file) {
  const full = path.join(SRC, file);
  assert.ok(fs.existsSync(full), `apps/api/src/${file} must exist (plan.md A6)`);
  return require(full);
}

const compact = (obj) => Object.fromEntries(Object.entries(obj).filter(([, value]) => value !== undefined));

// One call to authorize with a frozen fake request, so a mutation throws. Refusals must be HttpError.
function decide(env, { method = "POST", url = "/course", headers = {} } = {}) {
  const { loadAuthConfig, authorize } = load("auth.js");
  const { HttpError } = load("errors.js");
  const config = loadAuthConfig(compact({ AUTH_MODE: "header", ...env }));
  const lower = Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
  const req = Object.freeze({ method, url, headers: Object.freeze(lower) });
  try {
    const out = authorize(req, config);
    return { allowed: true, identity: out.identity };
  } catch (err) {
    assert.ok(err instanceof HttpError, `a refusal must be an HttpError, got ${err && err.stack}`);
    return { allowed: false, status: err.status, MSG: err.MSG };
  }
}

function isInstructor(env, headers) {
  const out = decide(env, { headers });
  if (out.allowed) return true;
  assert.strictEqual(out.status, 403, "this identity should at least be signed in");
  assert.strictEqual(out.MSG, MSG_403);
  return false;
}

function fakeLog(entries) {
  const log = (...args) => entries.push(args.map(String).join(" "));
  return Object.assign(log, { info: log, warn: log, error: log, write: log });
}

// The JSON lines among everything logged.
function writeLines(entries) {
  const lines = [];
  for (const line of entries.join("\n").split("\n")) {
    try {
      const value = JSON.parse(line);
      if (value !== null && typeof value === "object" && "status" in value && "method" in value) lines.push(value);
    } catch (e) {
      // a text line, such as an error code
    }
  }
  return lines;
}

// Waits for the line that comes at response finish, then a little longer so a duplicate would show.
async function linesAfter(entries, count) {
  const deadline = Date.now() + 2000;
  while (writeLines(entries).length < count && Date.now() < deadline) await sleep(5);
  await sleep(15);
  return writeLines(entries);
}

// A real server over the real authorize. `route` and `state` are fakes that record their calls.
async function startWired(t, { env = D2, cors, route, state, auth, log } = {}) {
  const { createServer } = load("server.js");
  const { loadAuthConfig, authorize } = load("auth.js");
  const config = loadAuthConfig(compact({ AUTH_MODE: "header", ...env }));
  const calls = [];
  const events = [];
  const entries = [];
  const server = createServer({
    route: (...args) => {
      events.push("route");
      calls.push(args);
      return route ? route(...args) : { ok: true };
    },
    auth: (req) => {
      events.push("auth");
      return auth ? auth(req) : authorize(req, config);
    },
    state: () => {
      events.push("state");
      return state ? state() : "serving";
    },
    log: log || fakeLog(entries),
    ...(cors ? { cors } : {}),
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  return { port: server.address().port, calls, events, entries };
}

function request(port, method, target, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const allHeaders = { ...headers };
    if (body !== undefined) allHeaders["Content-Length"] = Buffer.byteLength(body);
    const req = http.request({ host: "127.0.0.1", port, method, path: target, headers: allHeaders, agent: false }, (res) => {
      const parts = [];
      res.on("data", (part) => parts.push(part));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(parts).toString("utf8") }));
    });
    req.setTimeout(WAIT_MS, () => req.destroy(new Error(`no response to ${method} ${target}`)));
    req.on("error", reject);
    req.end(body);
  });
}

function parseResponse(text) {
  const end = text.indexOf("\r\n\r\n");
  if (end === -1) return { status: 0, headers: {}, text };
  const [statusLine, ...rest] = text.slice(0, end).split("\r\n");
  const headers = {};
  for (const line of rest) {
    const colon = line.indexOf(":");
    headers[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim();
  }
  return { status: Number(statusLine.split(" ")[1]), headers, text: text.slice(end + 4) };
}

// A socket, for targets http.request would tidy up and for bodies never sent. Resolves on the first
// whole response, on close (no response parses to status 0), or with timedOut.
function rawRequest(port, bytes, { timeoutMs = 5000 } = {}) {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    let data = Buffer.alloc(0);
    const finish = (timedOut) => {
      clearTimeout(timer);
      socket.destroy();
      resolve({ ...parseResponse(data.toString("utf8")), timedOut });
    };
    const timer = setTimeout(() => finish(true), timeoutMs);
    socket.on("data", (part) => {
      data = Buffer.concat([data, part]);
      const res = parseResponse(data.toString("utf8"));
      const length = res.headers["content-length"];
      if (res.status && length !== undefined && Buffer.byteLength(res.text) >= Number(length)) finish(false);
    });
    socket.on("error", () => {});
    socket.on("close", () => finish(false));
    socket.on("connect", () => socket.write(bytes));
  });
}

const rawHead = (method, target, headers = {}) =>
  `${method} ${target} HTTP/1.1\r\nHost: test\r\n${Object.entries(headers)
    .map(([name, value]) => `${name}: ${value}\r\n`)
    .join("")}\r\n`;

function assertRefusal(res, status, MSG) {
  assert.strictEqual(res.status, status, res.text);
  assert.strictEqual(res.headers["content-type"], JSON_TYPE);
  assert.deepStrictEqual(JSON.parse(res.text), { MSG });
}

function assertNoCors(res) {
  const cors = Object.keys(res.headers).filter((name) => name.startsWith("access-control-"));
  assert.deepStrictEqual(cors, []);
}

function assertCorsFor(res, origin) {
  assert.strictEqual(res.headers["access-control-allow-origin"], origin);
  assert.strictEqual(res.headers["access-control-allow-credentials"], undefined);
  assert.ok(/(^|,\s*)origin(\s*,|$)/i.test(res.headers.vary || ""), `Vary must name Origin: ${res.headers.vary}`);
}

describe("classify: the fixed table", () => {
  const classifier = () => load("auth.js").classify;

  test('GET healthz needs no identity, and that is the only "public" route', () => {
    assert.strictEqual(classifier()("GET", "healthz"), "public");
    for (const method of ["HEAD", "OPTIONS", "POST", "PUT", "DELETE", "PATCH"]) {
      assert.strictEqual(classifier()(method, "healthz"), "instructor", method);
    }
  });

  for (const resource of ["course", "word", "assignment-student", "assignment-section"]) {
    test(`R15: GET ${resource} needs any identity, and every other method an instructor`, () => {
      assert.strictEqual(classifier()("GET", resource), "identity");
      for (const method of ["POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS", "TRACE"]) {
        assert.strictEqual(classifier()(method, resource), "instructor", method);
      }
    });
  }

  for (const resource of ["assignment-admin", "stat", "module", "section", "vocab", "vocablist"]) {
    test(`R14: ${resource} needs an instructor, in every method`, () => {
      for (const method of ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"]) {
        assert.strictEqual(classifier()(method, resource), "instructor", method);
      }
    });
  }

  test("unknown routes are denied, including lookalikes and names every object inherits", () => {
    const unknown = ["nope", "COURSE", "Course", "courses", "course ", " course", "word/spelling", "healthz/", "HEALTHZ", "%63ourse"];
    const inherited = ["__proto__", "constructor", "prototype", "toString", "valueOf", "hasOwnProperty"];
    for (const resource of [...unknown, ...inherited, "", undefined, null]) {
      assert.strictEqual(classifier()("GET", resource), "instructor", String(resource));
    }
  });

  test("an unknown method is denied, including names every object inherits", () => {
    for (const method of ["get", "Get", "", undefined, null, "__proto__", "constructor", "toString"]) {
      assert.strictEqual(classifier()(method, "course"), "instructor", String(method));
      assert.strictEqual(classifier()(method, "healthz"), "instructor", String(method));
    }
  });
});

describe("R13: identity comes only from the configured header", () => {
  test("no header is 401, on every class of route but healthz, with R13's exact MSG", () => {
    for (const [method, url] of [
      ["GET", "/course"],
      ["GET", "/stat"],
      ["GET", "/nope"],
      ["GET", "/"],
      ["POST", "/course"],
      ["DELETE", "/word/noun/7"],
      ["POST", "/healthz"],
      ["HEAD", "/course"],
      ["OPTIONS", "/course"],
      ["PATCH", "/course"],
    ]) {
      assert.deepStrictEqual(decide(D2, { method, url }), { allowed: false, status: 401, MSG: MSG_401 }, `${method} ${url}`);
    }
  });

  for (const value of ["", " ", "   ", "\t"]) {
    test(`the user header holding ${JSON.stringify(value)} is 401`, () => {
      const headers = { "X-Remote-User": value, "X-Remote-Affiliation": "faculty" };
      assert.deepStrictEqual(decide(D2, { headers }), { allowed: false, status: 401, MSG: MSG_401 });
    });
  }

  test("GET healthz needs no identity, with or without the version segment", () => {
    for (const url of ["/healthz", "/v1.2/healthz"]) {
      assert.strictEqual(decide(D2, { method: "GET", url }).allowed, true, url);
    }
  });

  test("no other header authenticates, and a known affiliation doesn't stand in for a user", () => {
    const headers = {
      Authorization: "Bearer user@example.test",
      Cookie: "user=user@example.test",
      "X-Forwarded-User": "user@example.test",
      "Remote-User": "user@example.test",
      "X-Remote-Affiliation": "faculty",
      "X-Remote-Dept": "LLC",
    };
    assert.deepStrictEqual(decide(D2, { headers }), { allowed: false, status: 401, MSG: MSG_401 });
  });

  test("AUTH_USER_HEADER replaces the default, whatever its case", () => {
    const env = { ...D2, AUTH_USER_HEADER: "X-EPPN" };
    const headers = { "X-Remote-User": "user@example.test", "X-Remote-Affiliation": "faculty" };
    assert.strictEqual(decide(env, { headers }).status, 401);
    assert.strictEqual(decide(env, { headers: { "x-eppn": "user@example.test", "X-Remote-Affiliation": "faculty" } }).allowed, true);
  });

  test("authorize returns the identity", () => {
    const out = decide(D2, { method: "GET", url: "/course", headers: { "X-Remote-User": "user@example.test" } });
    assert.deepStrictEqual(out, { allowed: true, identity: "user@example.test" });
  });
});

describe("R14, D-2: launch settings", () => {
  for (const affiliation of ["STAFF", "FACULTY", "staff", "faculty", "Staff", " Faculty "]) {
    for (const dept of [undefined, "LLC", "Physics", ""]) {
      test(`${JSON.stringify(affiliation)} in department ${JSON.stringify(dept)} is an instructor`, () => {
        const headers = compact({ "X-Remote-User": "user@example.test", "X-Remote-Affiliation": affiliation, "X-Remote-Dept": dept });
        assert.strictEqual(isInstructor(D2, headers), true);
      });
    }
  }

  for (const affiliation of ["STUDENT", "GUEST", "student", "", " ", undefined, "facultyx", "xstaff", "faculty staff", "faculty,staff", "*"]) {
    test(`${JSON.stringify(affiliation)} is refused, even in LLC`, () => {
      const headers = compact({ "X-Remote-User": "user@example.test", "X-Remote-Affiliation": affiliation, "X-Remote-Dept": "LLC" });
      assert.strictEqual(isInstructor(D2, headers), false);
    });
  }

  test("a multi-valued affiliation counts if any value is listed", () => {
    for (const value of ["student;faculty", "STAFF;GUEST", " guest ; staff ", ";faculty;"]) {
      assert.strictEqual(isInstructor(D2, { "X-Remote-User": "user@example.test", "X-Remote-Affiliation": value }), true, value);
    }
    for (const value of ["student;guest", ";", " ; ", "student;facultyx"]) {
      assert.strictEqual(isInstructor(D2, { "X-Remote-User": "user@example.test", "X-Remote-Affiliation": value }), false, value);
    }
  });

  test("GC_INSTRUCTOR_AFFILIATIONS unset defaults to faculty;staff", () => {
    const env = { GC_INSTRUCTOR_DEPTS: "*" };
    assert.strictEqual(isInstructor(env, { ...PROF, "X-Remote-Affiliation": "staff" }), true);
    assert.strictEqual(isInstructor(env, { ...PROF, "X-Remote-Affiliation": "faculty" }), true);
    assert.strictEqual(isInstructor(env, STUDENT), false);
  });
});

describe("R14, P20: empty is nobody, and only an entire `*` drops a test", () => {
  const everyone = { "X-Remote-User": "user@example.test", "X-Remote-Dept": "LLC", "X-Remote-Affiliation": "faculty" };

  for (const [name, env] of [
    ["DEPTS unset", { GC_INSTRUCTOR_AFFILIATIONS: "faculty;staff" }],
    ["DEPTS empty", { GC_INSTRUCTOR_DEPTS: "", GC_INSTRUCTOR_AFFILIATIONS: "faculty;staff" }],
    ["DEPTS blank", { GC_INSTRUCTOR_DEPTS: "  ", GC_INSTRUCTOR_AFFILIATIONS: "faculty;staff" }],
    ["DEPTS only separators", { GC_INSTRUCTOR_DEPTS: " ; ; ", GC_INSTRUCTOR_AFFILIATIONS: "faculty;staff" }],
    ["DEPTS unset, AFFILIATIONS *", { GC_INSTRUCTOR_AFFILIATIONS: "*" }],
    ["DEPTS empty, AFFILIATIONS *", { GC_INSTRUCTOR_DEPTS: "", GC_INSTRUCTOR_AFFILIATIONS: "*" }],
    ["AFFILIATIONS empty", { GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS: "" }],
    ["AFFILIATIONS blank", { GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS: "   " }],
    ["AFFILIATIONS only separators", { GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS: ";" }],
    ["AFFILIATIONS empty, DEPTS *", { GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "" }],
    ["nothing set", {}],
    ["GC_INSTRUCTORS empty", { GC_INSTRUCTORS: "" }],
    ["GC_INSTRUCTORS only separators", { GC_INSTRUCTORS: ";;" }],
  ]) {
    test(`${name}: nobody is an instructor`, () => {
      assert.strictEqual(isInstructor(env, everyone), false);
      assert.strictEqual(isInstructor(env, { ...everyone, "X-Remote-Dept": "", "X-Remote-Affiliation": "" }), false);
    });
  }

  test("a blank header never matches a blank list entry", () => {
    const env = { GC_INSTRUCTOR_DEPTS: "LLC;;", GC_INSTRUCTOR_AFFILIATIONS: ";faculty" };
    assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Dept": "", "X-Remote-Affiliation": "faculty" }), false);
    assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Dept": "LLC", "X-Remote-Affiliation": "" }), false);
    assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Dept": "LLC", "X-Remote-Affiliation": "faculty" }), true);
  });

  test("DEPTS `*`, trimmed, drops only the department test", () => {
    for (const GC_INSTRUCTOR_DEPTS of ["*", " * "]) {
      const env = { GC_INSTRUCTOR_DEPTS, GC_INSTRUCTOR_AFFILIATIONS: "faculty" };
      assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Affiliation": "faculty" }), true);
      assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Dept": "LLC", "X-Remote-Affiliation": "staff" }), false);
    }
  });

  test("AFFILIATIONS `*`, trimmed, drops only the affiliation test", () => {
    for (const GC_INSTRUCTOR_AFFILIATIONS of ["*", " * "]) {
      const env = { GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS };
      assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Dept": "LLC" }), true);
      assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Affiliation": "faculty" }), false);
    }
  });

  test("`*` inside a list is no wildcard", () => {
    for (const GC_INSTRUCTOR_DEPTS of ["*;LLC", "LLC;*", "*;*", "**", "*,LLC"]) {
      const env = { GC_INSTRUCTOR_DEPTS, GC_INSTRUCTOR_AFFILIATIONS: "faculty" };
      assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Dept": "Physics", "X-Remote-Affiliation": "faculty" }), false, GC_INSTRUCTOR_DEPTS);
    }
    for (const GC_INSTRUCTOR_AFFILIATIONS of ["*;faculty", "faculty;*", "*;*", "**"]) {
      const env = { GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS };
      assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Dept": "LLC", "X-Remote-Affiliation": "student" }), false, GC_INSTRUCTOR_AFFILIATIONS);
    }
  });

  test("`*;*` is not the entire setting, so it isn't refused as both `*`", () => {
    assert.doesNotThrow(() => load("auth.js").loadAuthConfig({ AUTH_MODE: "header", GC_INSTRUCTOR_DEPTS: "*;*", GC_INSTRUCTOR_AFFILIATIONS: "*" }));
  });

  test("`*` in GC_INSTRUCTORS never makes everyone an instructor (refusing to start would do too)", () => {
    const { loadAuthConfig } = load("auth.js");
    let refused = false;
    try {
      loadAuthConfig({ AUTH_MODE: "header", GC_INSTRUCTORS: "*" });
    } catch (e) {
      refused = true;
    }
    if (!refused) assert.strictEqual(isInstructor({ GC_INSTRUCTORS: "*" }, STUDENT), false);
  });
});

describe("R14, P18, P19: whole values, case-insensitive, split on `;`", () => {
  const dept = (value) => ({ "X-Remote-User": "u@example.test", "X-Remote-Dept": value, "X-Remote-Affiliation": "faculty" });
  const LLC = { GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS: "faculty;staff" };

  for (const value of ["LLC", "llc", " LLC ", "Physics;LLC", "llc;Physics", " Physics ; Llc ", ";LLC;"]) {
    test(`department ${JSON.stringify(value)} matches LLC`, () => {
      assert.strictEqual(isInstructor(LLC, dept(value)), true);
    });
  }

  for (const value of ["LLC2", "XLLC", "LL", "LLC2;XLLC", "LLC Physics", "LLC,Physics", "Physics, LLC", "L;L;C", ""]) {
    test(`department ${JSON.stringify(value)} doesn't match LLC`, () => {
      assert.strictEqual(isInstructor(LLC, dept(value)), false);
    });
  }

  test("P18: a department setting splits on `;`, so a value can hold a comma", () => {
    const env = { GC_INSTRUCTOR_DEPTS: "Languages, Literatures, and Cultures; Physics", GC_INSTRUCTOR_AFFILIATIONS: "faculty" };
    assert.strictEqual(isInstructor(env, dept("languages, literatures, and cultures")), true);
    assert.strictEqual(isInstructor(env, dept("Physics")), true);
    assert.strictEqual(isInstructor(env, dept("Languages")), false);
    assert.strictEqual(isInstructor(env, dept("Cultures")), false);
  });

  test("both tests must hold, on the same request", () => {
    const u = "u@example.test";
    assert.strictEqual(isInstructor(LLC, { "X-Remote-User": u, "X-Remote-Dept": "LLC", "X-Remote-Affiliation": "student" }), false);
    assert.strictEqual(isInstructor(LLC, { "X-Remote-User": u, "X-Remote-Dept": "Physics", "X-Remote-Affiliation": "faculty" }), false);
    assert.strictEqual(isInstructor(LLC, { "X-Remote-User": u, "X-Remote-Dept": "LLC" }), false);
    assert.strictEqual(isInstructor(LLC, { "X-Remote-User": u, "X-Remote-Affiliation": "faculty" }), false);
  });

  test("GC_INSTRUCTORS matches whole values, trimmed and case-insensitive, without the attribute rule", () => {
    const env = { GC_INSTRUCTORS: " prof@example.test ; Second@Example.Test " };
    for (const user of ["prof@example.test", "PROF@EXAMPLE.TEST", "second@example.test"]) {
      assert.strictEqual(isInstructor(env, { "X-Remote-User": user }), true, user);
    }
    for (const user of ["prof@example.test2", "xprof@example.test", "prof", "example.test", "student@example.test"]) {
      assert.strictEqual(isInstructor(env, { "X-Remote-User": user }), false, user);
    }
  });

  test("P19: the user header is one whole value, never split on `;`", () => {
    const env = { GC_INSTRUCTORS: "prof@example.test" };
    for (const user of ["student@example.test;prof@example.test", "prof@example.test;student@example.test", ";prof@example.test;"]) {
      assert.strictEqual(isInstructor(env, { "X-Remote-User": user }), false, user);
    }
  });

  test("P19: duplicate headers, which node joins with `, `, match nothing", () => {
    const u = "u@example.test";
    assert.strictEqual(isInstructor({ GC_INSTRUCTORS: "prof@example.test" }, { "X-Remote-User": "prof@example.test, student@example.test" }), false);
    assert.strictEqual(isInstructor(LLC, { "X-Remote-User": u, "X-Remote-Dept": "LLC, Physics", "X-Remote-Affiliation": "faculty" }), false);
    assert.strictEqual(isInstructor(LLC, { "X-Remote-User": u, "X-Remote-Dept": "LLC", "X-Remote-Affiliation": "faculty, student" }), false);
  });

  test("P19, over real HTTP: a repeated user header isn't an instructor", async (t) => {
    const { port, calls } = await startWired(t, { env: { GC_INSTRUCTORS: "prof@example.test" } });
    const res = await request(port, "POST", "/course", { body: "{}", headers: { "X-Remote-User": ["prof@example.test", "student@example.test"] } });
    assertRefusal(res, 403, MSG_403);
    assert.strictEqual(calls.length, 0);
  });

  test("names every object inherits match nothing", () => {
    const env = { GC_INSTRUCTORS: "prof@example.test", GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS: "faculty" };
    for (const name of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
      assert.strictEqual(isInstructor(env, { "X-Remote-User": name }), false, name);
      assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Dept": name, "X-Remote-Affiliation": "faculty" }), false, name);
      assert.strictEqual(isInstructor(env, { "X-Remote-User": "u@example.test", "X-Remote-Dept": "LLC", "X-Remote-Affiliation": name }), false, name);
    }
  });

  test("attributes are read only from the configured names", () => {
    const env = { GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS: "faculty", AUTH_DEPT_HEADER: "X-UFAD-Groups", AUTH_AFFILIATION_HEADER: "X-Primary" };
    const u = "u@example.test";
    assert.strictEqual(isInstructor(env, { "X-Remote-User": u, "X-Remote-Dept": "LLC", "X-Remote-Affiliation": "faculty" }), false);
    assert.strictEqual(isInstructor(env, { "X-Remote-User": u, "X-UFAD-Groups": "LLC", "X-Remote-Affiliation": "faculty" }), false);
    assert.strictEqual(isInstructor(env, { "X-Remote-User": u, "X-Remote-Dept": "LLC", "X-Primary": "faculty" }), false);
    assert.strictEqual(isInstructor(env, { "X-Remote-User": u, "X-UFAD-Groups": "LLC", "X-Primary": "faculty" }), true);
  });
});

describe("R16, P20: loadAuthConfig", () => {
  // Loaded first: load's own assertion must not count as the refusal.
  const refuses = (env) => {
    const { loadAuthConfig } = load("auth.js");
    assert.throws(() => loadAuthConfig(Object.freeze(env)), undefined, JSON.stringify(env));
  };

  for (const [name, env] of [
    ["production, AUTH_MODE unset", { NODE_ENV: "production" }],
    ["production, AUTH_MODE none", { NODE_ENV: "production", AUTH_MODE: "none" }],
    ["production, AUTH_MODE empty", { NODE_ENV: "production", AUTH_MODE: "" }],
    ["Production, AUTH_MODE unset", { NODE_ENV: "Production" }],
    ["PRODUCTION, AUTH_MODE none", { NODE_ENV: "PRODUCTION", AUTH_MODE: "none" }],
    ["' production ', AUTH_MODE unset", { NODE_ENV: " production " }],
    ["both *, header", { AUTH_MODE: "header", GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "*" }],
    ["both *, none", { AUTH_MODE: "none", GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "*" }],
    ["both *, mode unset", { GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "*" }],
    ["both * with spaces", { AUTH_MODE: "header", GC_INSTRUCTOR_DEPTS: " * ", GC_INSTRUCTOR_AFFILIATIONS: "\t*  " }],
    ["both *, production", { NODE_ENV: "production", AUTH_MODE: "header", GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "*" }],
    ...["basic", "off", "true", "disabled", "NONE", "None", "nonex", "headers", "*"].map((AUTH_MODE) => [`unknown AUTH_MODE ${AUTH_MODE}`, { AUTH_MODE }]),
    ["unknown AUTH_MODE, production", { NODE_ENV: "production", AUTH_MODE: "basic" }],
  ]) {
    test(`refuses: ${name}`, () => refuses(env));
  }

  for (const [name, env] of [
    ["production, header", { NODE_ENV: "production", AUTH_MODE: "header", ...D2 }],
    ["production, header, no instructor settings", { NODE_ENV: "production", AUTH_MODE: "header" }],
    ["test, nothing set", { NODE_ENV: "test" }],
    ["development, none", { NODE_ENV: "development", AUTH_MODE: "none" }],
    ["NODE_ENV unset", {}],
  ]) {
    test(`accepts: ${name}`, () => {
      assert.doesNotThrow(() => load("auth.js").loadAuthConfig(Object.freeze(env)));
    });
  }

  test("R16: AUTH_MODE unset outside production means no checks, with a null identity even if a header is sent", () => {
    const { loadAuthConfig, authorize } = load("auth.js");
    for (const env of [{}, { NODE_ENV: "test" }, { NODE_ENV: "development" }, { AUTH_MODE: "none" }]) {
      const config = loadAuthConfig(env);
      for (const headers of [{}, { "x-remote-user": "user@example.test" }]) {
        for (const [method, url] of [["GET", "/stat"], ["POST", "/course"], ["DELETE", "/nope"]]) {
          assert.deepStrictEqual(authorize({ method, url, headers }, config).identity, null, `${method} ${url}`);
        }
      }
    }
  });

  test("it reads the env it is given, not process.env", () => {
    const { loadAuthConfig, authorize } = load("auth.js");
    const saved = { AUTH_MODE: process.env.AUTH_MODE, NODE_ENV: process.env.NODE_ENV };
    process.env.AUTH_MODE = "header";
    process.env.NODE_ENV = "production";
    try {
      const config = loadAuthConfig({});
      assert.strictEqual(authorize({ method: "GET", url: "/stat", headers: {} }, config).identity, null);
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  test("auth.js loads no database code", () => {
    assert.ok(fs.existsSync(path.join(SRC, "auth.js")), "apps/api/src/auth.js must exist (plan.md A6)");
    const script = 'require("./src/auth.js"); process.stdout.write(JSON.stringify(Object.keys(require.cache)))';
    const out = spawnSync(process.execPath, ["-e", script], { cwd: API_ROOT, env: {}, encoding: "utf8", timeout: WAIT_MS });
    assert.strictEqual(out.status, 0, out.stderr);
    const loaded = JSON.parse(out.stdout).filter((file) => /mysql2|[\\/]src[\\/](db|routes|server)\.js|[\\/]repo[\\/]/.test(file));
    assert.deepStrictEqual(loaded, []);
  });
});

describe("R13 to R15, through createServer with a fake route", () => {
  const WRITES = [
    ["POST", "/course"],
    ["PUT", "/course/5"],
    ["DELETE", "/course/5"],
    ["POST", "/word/noun"],
    ["PUT", "/word/noun/7"],
    ["POST", "/assignment-student"],
    ["PUT", "/assignment-section/3"],
    ["POST", "/assignment-admin"],
    ["PUT", "/vocablist/vl1"],
    ["DELETE", "/nope/1"],
    ["POST", "/"],
    ["POST", "/healthz"],
  ];
  const INSTRUCTOR_READS = ["/assignment-admin", "/assignment-admin/201", "/stat", "/module", "/section", "/vocab", "/vocab/vl1", "/vocablist/vl1", "/nope", "/", "/__proto__", "/constructor", "/toString"];
  const STUDENT_READS = ["/course", "/course/5", "/word", "/word/spelling?spelling=Kind", "/assignment-student", "/assignment-student/105", "/assignment-section/3", "/v1.2/course", "/V1/word/spelling?spelling=Kind", "/course/"];

  test("401: only auth ran, not state, the body or the route", async (t) => {
    const { port, calls, events } = await startWired(t);
    for (const [method, target] of [...WRITES, ...INSTRUCTOR_READS.map((url) => ["GET", url]), ...STUDENT_READS.map((url) => ["GET", url])]) {
      events.length = 0;
      const body = method === "GET" || method === "DELETE" ? undefined : "{not json";
      assertRefusal(await request(port, method, target, { body, headers: ANON }), 401, MSG_401);
      assert.deepStrictEqual(events, ["auth"], `${method} ${target}`);
    }
    assert.strictEqual(calls.length, 0);
  });

  test("403 for a student's write: only auth ran, whatever the body held", async (t) => {
    const { port, calls, events } = await startWired(t);
    for (const [method, target] of WRITES) {
      events.length = 0;
      const body = method === "DELETE" ? undefined : '{"name":"x","pos":"noun"}';
      assertRefusal(await request(port, method, target, { body, headers: STUDENT }), 403, MSG_403);
      assert.deepStrictEqual(events, ["auth"], `${method} ${target}`);
    }
    assert.strictEqual(calls.length, 0);
  });

  test("403 for a student on an instructor-only or unknown read", async (t) => {
    const { port, calls, events } = await startWired(t);
    for (const target of INSTRUCTOR_READS) {
      events.length = 0;
      assertRefusal(await request(port, "GET", target, { headers: STUDENT }), 403, MSG_403);
      assert.deepStrictEqual(events, ["auth"], target);
    }
    assert.strictEqual(calls.length, 0);
  });

  test("R15: a student reads what the student app calls, in the order auth, state, route", async (t) => {
    const { port, calls, events } = await startWired(t);
    for (const target of STUDENT_READS) {
      events.length = 0;
      const res = await request(port, "GET", target, { headers: STUDENT });
      assert.strictEqual(res.status, 200, target);
      assert.deepStrictEqual(events, ["auth", "state", "route"], target);
    }
    assert.strictEqual(calls.length, STUDENT_READS.length);
  });

  test("R15: any identity reads them, with no attributes at all", async (t) => {
    const { port } = await startWired(t);
    assert.strictEqual((await request(port, "GET", "/course", { headers: { "X-Remote-User": "guest@example.test" } })).status, 200);
  });

  test("an instructor reaches every route, and an unknown one is the route's to answer", async (t) => {
    const { port, calls } = await startWired(t);
    for (const [method, target] of [...WRITES, ...INSTRUCTOR_READS.map((url) => ["GET", url]), ...STUDENT_READS.map((url) => ["GET", url])]) {
      const body = method === "POST" || method === "PUT" ? "{}" : undefined;
      assert.strictEqual((await request(port, method, target, { body, headers: PROF })).status, 200, `${method} ${target}`);
    }
    assert.ok(calls.some((call) => call[0] === "POST" && call[1] === "assignment-student"));
    assert.ok(calls.some((call) => call[0] === "GET" && call[1] === undefined));
  });

  test("R26's overlap: while not serving, 401 and 403 stand, and an allowed caller gets 503", async (t) => {
    const { port, calls, events } = await startWired(t, { state: () => "waiting" });
    assertRefusal(await request(port, "GET", "/course"), 401, MSG_401);
    assert.deepStrictEqual(events.splice(0), ["auth"]);
    assertRefusal(await request(port, "POST", "/course", { body: "{}", headers: STUDENT }), 403, MSG_403);
    assert.deepStrictEqual(events.splice(0), ["auth"]);
    assert.strictEqual((await request(port, "GET", "/course", { headers: STUDENT })).status, 503);
    assert.deepStrictEqual(events.splice(0), ["auth", "state"]);
    assert.strictEqual((await request(port, "POST", "/course", { body: "{}", headers: PROF })).status, 503);
    assert.deepStrictEqual(events.splice(0), ["auth", "state"]);
    assert.strictEqual(calls.length, 0);
  });

  test("no method override: POST is judged as POST, GET as GET", async (t) => {
    const { port, calls } = await startWired(t);
    const headers = { ...STUDENT, "X-HTTP-Method-Override": "GET", "X-HTTP-Method": "GET", "X-Method-Override": "GET" };
    assertRefusal(await request(port, "POST", "/course?_method=GET", { body: "{}", headers }), 403, MSG_403);
    assert.strictEqual(calls.length, 0);
    const read = await request(port, "GET", "/course", { headers: { ...STUDENT, "X-HTTP-Method-Override": "DELETE" } });
    assert.strictEqual(read.status, 200);
    assert.strictEqual(calls[0][0], "GET");
  });

  test("the refusal never echoes who asked or what they lack", async (t) => {
    const { port } = await startWired(t);
    const res = await request(port, "POST", "/course", { body: "{}", headers: { ...STUDENT, "X-Remote-User": "marker@example.test" } });
    assert.ok(!JSON.stringify(res).includes("marker@example.test"));
  });
});

describe("Auth judges the resource the route receives", () => {
  // Each is one route to a naive split of req.url and another after new URL(), which normalizes dot
  // segments (encoded too), backslashes and a second leading slash. Tab and absolute forms are raw HTTP.
  const CRAFTED = [
    "/course/../assignment-admin/5",
    "/course/%2e%2e/assignment-admin/5",
    "/course/%2E%2E/assignment-admin/5",
    "/course/.%2e/assignment-admin/5",
    "/course/./../stat",
    "/./stat",
    "/word/spelling/../../stat",
    "/course;/../stat",
    "//course/assignment-admin/5",
    "///course/assignment-admin/5",
    "/\\course/stat",
    "\\\\course\\stat",
    "/course\\..\\stat",
    "/course/..\\stat",
    "/healthz/../stat",
    "/v1/course/../stat",
    "/v1.2/../stat",
    "/v1/v1/course",
    "/v1/v2/course",
    "/v1course/stat",
    "/v1x/assignment-admin/5",
    "/V1/stat",
    "/v2/stat",
    "/course%2f..%2fstat",
    "/%63ourse",
    "/%73tat",
    "/COURSE",
    "/course%20",
    "/course%00",
    "/stat#/course",
    "/stat?/course",
    "/stat?x=/../course",
    "/stat;course",
    "/course\t/../stat",
    "http://course/stat",
    "http://localhost/assignment-admin/5",
    "http://evil.example/assignment-admin/5",
    "*",
    "//",
  ];
  const READABLE = new Set(["course", "word", "assignment-student", "assignment-section"]);

  for (const method of ["GET", "HEAD", "POST"]) {
    test(`a student's crafted ${method} never reaches anything but an R15 read`, async (t) => {
      const { port, calls } = await startWired(t);
      for (const target of CRAFTED) {
        const before = calls.length;
        const head = rawHead(method, target, { "X-Remote-User": STUDENT["X-Remote-User"], "Content-Length": "2", Connection: "close" });
        await rawRequest(port, `${head}{}`);
        for (const call of calls.slice(before)) {
          assert.strictEqual(call[0], "GET", `${method} ${target} reached the route`);
          assert.ok(READABLE.has(call[1]), `${method} ${target} reached ${call[1]}`);
        }
      }
    });
  }

  test("an anonymous crafted request never reaches the route, or a 2xx", async (t) => {
    const { port, calls } = await startWired(t);
    for (const target of CRAFTED) {
      const res = await rawRequest(port, rawHead("GET", target, { Connection: "close" }));
      assert.ok(res.status !== 200, `GET ${target}: ${res.status}`);
      assert.deepStrictEqual(calls, [], `GET ${target}`);
    }
  });

  test("a query or fragment that merely mentions a route changes nothing for an allowed read", async (t) => {
    const { port, calls } = await startWired(t);
    for (const target of ["/course?x=/../stat", "/course?/../stat", "/course#/../stat", "/course/5?resource=stat"]) {
      assert.strictEqual((await rawRequest(port, rawHead("GET", target, { ...STUDENT, Connection: "close" }))).status, 200, target);
      assert.strictEqual(calls.at(-1)[1], "course");
    }
  });
});

describe("P22: auth before the body is read", () => {
  const head = (target, headers) => rawHead("POST", target, { ...headers, Connection: "close" });

  test("401 arrives with the body never sent", async (t) => {
    const { port, calls, events } = await startWired(t);
    const res = await rawRequest(port, head("/course", { "Content-Length": "1000" }));
    assert.strictEqual(res.timedOut, false, "the server waited for a body before refusing");
    assertRefusal(res, 401, MSG_401);
    assert.deepStrictEqual(events, ["auth"]);
    assert.strictEqual(calls.length, 0);
  });

  test("403 arrives with the body never sent, and an oversized declaration doesn't make it 413", async (t) => {
    const { port, calls } = await startWired(t);
    for (const framing of [{ "Content-Length": "1000" }, { "Content-Length": "6000000" }, { "Transfer-Encoding": "chunked" }]) {
      const res = await rawRequest(port, head("/course", { ...STUDENT, ...framing }));
      assert.strictEqual(res.timedOut, false, "the server waited for a body before refusing");
      assertRefusal(res, 403, MSG_403);
    }
    assert.strictEqual(calls.length, 0);
  });

  test("the control: an instructor's request does wait for its body", async (t) => {
    const { port, calls } = await startWired(t);
    const res = await rawRequest(port, head("/course", { ...PROF, "Content-Length": "1000" }), { timeoutMs: 250 });
    assert.strictEqual(res.timedOut, true);
    assert.strictEqual(res.status, 0);
    assert.strictEqual(calls.length, 0);
  });

  test("a refused caller's bad or oversized body is 401 or 403, not 400 or 413", async (t) => {
    const { port } = await startWired(t);
    assertRefusal(await request(port, "POST", "/course", { body: "{not json" }), 401, MSG_401);
    assertRefusal(await request(port, "PUT", "/course/5", { body: "[1]", headers: STUDENT }), 403, MSG_403);
    const big = "x".repeat(5000001);
    assertRefusal(await rawRequest(port, head("/course", { ...STUDENT, "Content-Length": String(big.length) }) + big), 403, MSG_403);
  });

  test("an instructor past 5,000,000 bytes gets 413 and no route call; a refused request leaves the server answering", async (t) => {
    const { port, calls } = await startWired(t);
    const big = `{"a":"${"x".repeat(5000000)}"}`;
    const res = await rawRequest(port, head("/course", { ...PROF, "Content-Length": String(big.length) }) + big, { timeoutMs: WAIT_MS });
    assert.strictEqual(res.status, 413);
    assert.strictEqual(calls.length, 0);
    assert.strictEqual((await request(port, "GET", "/course", { headers: PROF })).status, 200);
  });
});

describe("R18: CORS", () => {
  const cors = { origins: [ORIGIN, OTHER_ORIGIN] };
  const preflight = (origin) => ({ Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" });

  test("a listed origin's preflight is 204 with no identity, and neither auth, state nor the route runs", async (t) => {
    const { port, calls, events } = await startWired(t, { cors, state: () => "waiting" });
    const res = await request(port, "OPTIONS", "/course", { headers: preflight(ORIGIN) });
    assert.strictEqual(res.status, 204);
    assert.strictEqual(res.text, "");
    assertCorsFor(res, ORIGIN);
    const methods = res.headers["access-control-allow-methods"].split(",").map((m) => m.trim());
    for (const method of ["GET", "POST", "PUT", "DELETE"]) assert.ok(methods.includes(method), method);
    assert.ok(/content-type/i.test(res.headers["access-control-allow-headers"]));
    assert.deepStrictEqual(events, []);
    assert.strictEqual(calls.length, 0);
  });

  test("each listed origin gets itself back, under the version segment too", async (t) => {
    const { port } = await startWired(t, { cors });
    for (const origin of cors.origins) {
      assertCorsFor(await request(port, "OPTIONS", "/v1.2/assignment-admin/5", { headers: preflight(origin) }), origin);
    }
  });

  test("a preflight can't ask to send the identity headers", async (t) => {
    const { port } = await startWired(t, { cors });
    const res = await request(port, "OPTIONS", "/course", {
      headers: { ...preflight(ORIGIN), "Access-Control-Request-Headers": "x-remote-user,x-remote-affiliation" },
    });
    const allowed = res.headers["access-control-allow-headers"] || "";
    assert.ok(!/x-remote|\*/i.test(allowed), allowed);
  });

  for (const origin of [
    "http://evil.example",
    `${ORIGIN}.evil.example`,
    `${ORIGIN}0`,
    `${ORIGIN}/`,
    ORIGIN.replace("http:", "https:"),
    "http://localhost",
    "null",
    "*",
    "",
    `${ORIGIN}, http://evil.example`,
    `http://evil.example, ${ORIGIN}`,
  ]) {
    test(`origin ${JSON.stringify(origin)} isn't listed: no CORS headers, and its preflight needs an identity`, async (t) => {
      const { port, calls, events } = await startWired(t, { cors });
      const read = await request(port, "GET", "/course", { headers: { ...STUDENT, Origin: origin } });
      assert.strictEqual(read.status, 200);
      assertNoCors(read);
      events.length = 0;
      calls.length = 0;
      const res = await request(port, "OPTIONS", "/course", { headers: preflight(origin) });
      assertRefusal(res, 401, MSG_401);
      assertNoCors(res);
      assert.deepStrictEqual(events, ["auth"]);
      assert.strictEqual(calls.length, 0);
    });
  }

  test("`*` in the list is not a wildcard, and an origin is never reflected", async (t) => {
    const { port } = await startWired(t, { cors: { origins: ["*"] } });
    for (const res of [
      await request(port, "GET", "/course", { headers: { ...STUDENT, Origin: "http://evil.example" } }),
      await request(port, "OPTIONS", "/course", { headers: preflight("http://evil.example") }),
    ]) {
      assertNoCors(res);
    }
  });

  for (const [name, config] of [
    ["absent", undefined],
    ["empty", { origins: [] }],
  ]) {
    test(`a ${name} list means no CORS headers, and no preflight exemption`, async (t) => {
      const { port, events } = await startWired(t, { cors: config });
      const read = await request(port, "GET", "/course", { headers: { ...STUDENT, Origin: ORIGIN } });
      assert.strictEqual(read.status, 200);
      assertNoCors(read);
      events.length = 0;
      const res = await request(port, "OPTIONS", "/course", { headers: preflight(ORIGIN) });
      assertRefusal(res, 401, MSG_401);
      assertNoCors(res);
      assert.deepStrictEqual(events, ["auth"]);
    });
  }

  test("no Origin, no CORS headers", async (t) => {
    const { port } = await startWired(t, { cors });
    assertNoCors(await request(port, "GET", "/course", { headers: STUDENT }));
  });

  test("a listed origin can read every answer, so a 401 or 403 isn't an opaque network error (R32)", async (t) => {
    const { HttpError } = load("errors.js");
    const { port } = await startWired(t, {
      cors,
      route: (method, resource) => {
        if (resource === "gone") throw new HttpError(404, "No such thing.");
        if (resource === "boom") throw new Error("internal");
        return { ok: true };
      },
    });
    const withOrigin = (headers) => ({ ...headers, Origin: ORIGIN });
    for (const [status, method, target, opts] of [
      [200, "GET", "/course", { headers: withOrigin(STUDENT) }],
      [200, "POST", "/course", { body: "{}", headers: withOrigin(PROF) }],
      [200, "PUT", "/course/5", { body: "{}", headers: withOrigin(PROF) }],
      [200, "DELETE", "/course/5", { headers: withOrigin(PROF) }],
      [401, "GET", "/course", { headers: withOrigin(ANON) }],
      [403, "POST", "/course", { body: "{}", headers: withOrigin(STUDENT) }],
      [400, "POST", "/course", { body: "{not json", headers: withOrigin(PROF) }],
      [404, "GET", "/gone", { headers: withOrigin(PROF) }],
      [500, "GET", "/boom", { headers: withOrigin(PROF) }],
    ]) {
      const res = await request(port, method, target, opts);
      assert.strictEqual(res.status, status, `${method} ${target}`);
      assertCorsFor(res, ORIGIN);
    }
  });

  test("a listed origin can read a 503 too", async (t) => {
    const { port } = await startWired(t, { cors, state: () => "degraded" });
    const res = await request(port, "GET", "/course", { headers: { ...STUDENT, Origin: ORIGIN } });
    assert.strictEqual(res.status, 503);
    assertCorsFor(res, ORIGIN);
  });
});

describe("P21: other OPTIONS, HEAD and PATCH", () => {
  const cors = { origins: [ORIGIN] };

  for (const [method, extra] of [
    ["OPTIONS", {}],
    ["HEAD", {}],
    ["PATCH", {}],
    ["HEAD", { "Access-Control-Request-Method": "GET" }],
    ["PATCH", { "Access-Control-Request-Method": "GET" }],
  ]) {
    const label = `${method}${extra["Access-Control-Request-Method"] ? " with a preflight's header" : ""}`;

    test(`${label} from a listed origin: 405 for an instructor, 403 for a student, 401 for nobody, never CORS`, async (t) => {
      const { port, calls } = await startWired(t, { cors });
      for (const [status, who] of [
        [405, PROF],
        [403, STUDENT],
        [401, ANON],
      ]) {
        const res = await request(port, method, "/course", { headers: { ...who, ...extra, Origin: ORIGIN } });
        assert.strictEqual(res.status, status, JSON.stringify(who));
        assertNoCors(res);
      }
      assert.strictEqual(calls.length, 0);
    });
  }

  test("an OPTIONS with an empty Access-Control-Request-Method isn't a preflight", async (t) => {
    const { port, events } = await startWired(t, { cors });
    const res = await request(port, "OPTIONS", "/course", { headers: { Origin: ORIGIN, "Access-Control-Request-Method": "" } });
    assertRefusal(res, 401, MSG_401);
    assertNoCors(res);
    assert.deepStrictEqual(events, ["auth"]);
  });

  test("HEAD on healthz isn't public: only GET is", async (t) => {
    const { port } = await startWired(t);
    assert.strictEqual((await request(port, "HEAD", "/healthz")).status, 401);
  });

  test("in `none` mode they go straight to 405", async (t) => {
    const { port } = await startWired(t, { env: { AUTH_MODE: "none" }, cors });
    for (const method of ["OPTIONS", "HEAD", "PATCH"]) {
      const res = await request(port, method, "/course", { headers: { Origin: ORIGIN } });
      assert.strictEqual(res.status, 405, method);
      assertNoCors(res);
    }
  });
});

describe("R17, P23: one JSON line per response", () => {
  const FIELDS = ["id", "identity", "method", "resource", "status", "time"];

  function assertLine(line, expected) {
    assert.deepStrictEqual(Object.keys(line).sort(), FIELDS);
    assert.strictEqual(new Date(line.time).toISOString(), line.time, "time must be ISO");
    const { time, ...rest } = line;
    assert.ok(time);
    assert.deepStrictEqual(rest, expected);
  }

  async function oneLine(ctx) {
    const lines = await linesAfter(ctx.entries, 1);
    assert.strictEqual(lines.length, 1, ctx.entries.join("\n"));
    ctx.entries.length = 0;
    return lines[0];
  }

  const PROF_ID = PROF["X-Remote-User"];
  const STUDENT_ID = STUDENT["X-Remote-User"];

  for (const [name, method, target, opts, route, expected] of [
    ["an update names the path id", "PUT", "/v1.2/course/5", { body: "{}" }, null, { identity: PROF_ID, method: "PUT", resource: "course", id: "5", status: 200 }],
    ["a delete names the path id", "DELETE", "/module/m1", {}, null, { identity: PROF_ID, method: "DELETE", resource: "module", id: "m1", status: 200 }],
    ["a create names the created id", "POST", "/course", { body: '{"name":"x"}' }, () => ({ id: "9", name: "x" }), { identity: PROF_ID, method: "POST", resource: "course", id: "9", status: 200 }],
    ["POST word/{pos}: the pos is no id", "POST", "/word/noun", { body: "{}" }, () => ({ id: "70", posid: "70" }), { identity: PROF_ID, method: "POST", resource: "word", id: "70", status: 200 }],
    ["PUT word/{pos}/{id}: the id is p3", "PUT", "/word/noun/7", { body: "{}" }, null, { identity: PROF_ID, method: "PUT", resource: "word", id: "7", status: 200 }],
    ["DELETE word/{pos}/{id}: the id is p3", "DELETE", "/word/noun/7", {}, null, { identity: PROF_ID, method: "DELETE", resource: "word", id: "7", status: 200 }],
    ["the body's id is never logged", "POST", "/course", { body: '{"id":"BODY-ID"}' }, () => ({ ok: true }), { identity: PROF_ID, method: "POST", resource: "course", id: null, status: 200 }],
    ["a POST answering an array has no created id", "POST", "/course", { body: "{}" }, () => [{ id: "9" }], { identity: PROF_ID, method: "POST", resource: "course", id: null, status: 200 }],
    ["the query's id is never logged", "PUT", "/course?id=QUERY-ID", { body: "{}" }, null, { identity: PROF_ID, method: "PUT", resource: "course", id: null, status: 200 }],
  ]) {
    test(`${name}`, async (t) => {
      const ctx = await startWired(t, { route: route || undefined });
      const res = await request(ctx.port, method, target, { ...opts, headers: PROF });
      assert.strictEqual(res.status, 200);
      assertLine(await oneLine(ctx), expected);
    });
  }

  test("a refused write is logged: 401 with a null identity, 403 with who tried", async (t) => {
    const ctx = await startWired(t);
    await request(ctx.port, "PUT", "/course/5", { body: "{}" });
    assertLine(await oneLine(ctx), { identity: null, method: "PUT", resource: "course", id: "5", status: 401 });
    await request(ctx.port, "PUT", "/course/5", { body: "{}", headers: { "X-Remote-User": "  " } });
    assertLine(await oneLine(ctx), { identity: null, method: "PUT", resource: "course", id: "5", status: 401 });
    await request(ctx.port, "PUT", "/course/5", { body: "{}", headers: STUDENT });
    assertLine(await oneLine(ctx), { identity: STUDENT_ID, method: "PUT", resource: "course", id: "5", status: 403 });
    await request(ctx.port, "POST", "/nope", { body: "{}", headers: STUDENT });
    assertLine(await oneLine(ctx), { identity: STUDENT_ID, method: "POST", resource: "nope", id: null, status: 403 });
    await request(ctx.port, "DELETE", "/word/noun/7", { headers: STUDENT });
    assertLine(await oneLine(ctx), { identity: STUDENT_ID, method: "DELETE", resource: "word", id: "7", status: 403 });
  });

  test("a failed write logs who tried, the status, and no created id", async (t) => {
    const { HttpError } = load("errors.js");
    const ctx = await startWired(t, {
      route: () => {
        throw new HttpError(400, "Unknown course.");
      },
    });
    await request(ctx.port, "POST", "/module", { body: '{"id":"BODY-ID"}', headers: PROF });
    assertLine(await oneLine(ctx), { identity: PROF_ID, method: "POST", resource: "module", id: null, status: 400 });
  });

  test("R17: reads carry no identity, refused or not, whoever asks", async (t) => {
    const ctx = await startWired(t, { route: () => ({ id: "not-created", name: "x" }) });
    for (const [who, target, status, resource, id] of [
      [STUDENT, "/course", 200, "course", null],
      [STUDENT, "/assignment-student/105", 200, "assignment-student", "105"],
      [STUDENT, "/word/spelling?spelling=Kind", 200, "word", null],
      [PROF, "/stat", 200, "stat", null],
      [PROF, "/assignment-admin/201", 200, "assignment-admin", "201"],
      [STUDENT, "/stat", 403, "stat", null],
      [STUDENT, "/assignment-admin/201", 403, "assignment-admin", "201"],
      [ANON, "/course", 401, "course", null],
    ]) {
      await request(ctx.port, "GET", target, { headers: who });
      assertLine(await oneLine(ctx), { identity: null, method: "GET", resource, id, status });
    }
  });

  test("HEAD and non-preflight OPTIONS carry no identity either", async (t) => {
    const ctx = await startWired(t);
    for (const method of ["HEAD", "OPTIONS"]) {
      await request(ctx.port, method, "/course", { headers: PROF });
      assertLine(await oneLine(ctx), { identity: null, method, resource: "course", id: null, status: 405 });
      await request(ctx.port, method, "/course", { headers: STUDENT });
      assertLine(await oneLine(ctx), { identity: null, method, resource: "course", id: null, status: 403 });
    }
  });

  test("PATCH gets one line too", async (t) => {
    const ctx = await startWired(t);
    await request(ctx.port, "PATCH", "/course/5", { headers: PROF });
    const line = await oneLine(ctx);
    assert.deepStrictEqual(Object.keys(line).sort(), FIELDS);
    assert.strictEqual(line.status, 405);
  });

  test("`none` mode logs a null identity on writes, whatever header arrives", async (t) => {
    const ctx = await startWired(t, { env: { AUTH_MODE: "none" } });
    await request(ctx.port, "PUT", "/course/5", { body: "{}", headers: PROF });
    assertLine(await oneLine(ctx), { identity: null, method: "PUT", resource: "course", id: "5", status: 200 });
  });

  test("a resourceless path keeps all six fields, with nulls", async (t) => {
    const ctx = await startWired(t);
    await request(ctx.port, "GET", "/", { headers: PROF });
    assertLine(await oneLine(ctx), { identity: null, method: "GET", resource: null, id: null, status: 200 });
    await request(ctx.port, "POST", "/", { body: "{}", headers: PROF });
    assertLine(await oneLine(ctx), { identity: PROF_ID, method: "POST", resource: null, id: null, status: 200 });
  });

  test("every other answer gets its one line: 400, 404, 413, 500, 503, 204 and an unparsable target", async (t) => {
    const { HttpError } = load("errors.js");
    const ctx = await startWired(t, {
      cors: { origins: [ORIGIN] },
      route: (method, resource) => {
        if (resource === "gone") throw new HttpError(404, "No such thing.");
        if (resource === "boom") throw new Error("internal");
        return { ok: true };
      },
    });
    await request(ctx.port, "POST", "/course", { body: "{not json", headers: PROF });
    assert.strictEqual((await oneLine(ctx)).status, 400);
    await request(ctx.port, "GET", "/gone/1", { headers: PROF });
    assert.strictEqual((await oneLine(ctx)).status, 404);
    await request(ctx.port, "GET", "/boom", { headers: PROF });
    assert.strictEqual((await oneLine(ctx)).status, 500);
    await request(ctx.port, "OPTIONS", "/course", { headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" } });
    assertLine(await oneLine(ctx), { identity: null, method: "OPTIONS", resource: "course", id: null, status: 204 });
    const big = `{"a":"${"x".repeat(5000000)}"}`;
    await rawRequest(ctx.port, rawHead("POST", "/course", { ...PROF, "Content-Length": String(big.length), Connection: "close" }) + big, { timeoutMs: WAIT_MS });
    assertLine(await oneLine(ctx), { identity: PROF_ID, method: "POST", resource: "course", id: null, status: 413 });
    await rawRequest(ctx.port, rawHead("GET", "//", { Connection: "close" }));
    const unparsable = await oneLine(ctx);
    assert.deepStrictEqual(Object.keys(unparsable).sort(), FIELDS);
    assert.strictEqual(unparsable.identity, null);
  });

  test("a 503 is logged too", async (t) => {
    const ctx = await startWired(t, { state: () => "degraded" });
    await request(ctx.port, "POST", "/course", { body: "{}", headers: PROF });
    assertLine(await oneLine(ctx), { identity: PROF_ID, method: "POST", resource: "course", id: null, status: 503 });
  });

  test("the JSON line replaces A2's text line: one log entry for a success", async (t) => {
    const ctx = await startWired(t);
    await request(ctx.port, "GET", "/course/5/extra", { headers: STUDENT });
    await linesAfter(ctx.entries, 1);
    assert.strictEqual(ctx.entries.length, 1, ctx.entries.join("\n"));
  });

  test("no body, header value, query string or extra path segment reaches any log entry", async (t) => {
    const ctx = await startWired(t, {
      route: () => {
        throw Object.assign(new Error(`failed on ${CANARY}`), { code: "ER_PARSE_ERROR", sql: CANARY, sqlMessage: CANARY });
      },
    });
    const noisy = {
      "X-Remote-Dept": CANARY,
      "X-Forwarded-For": CANARY,
      Cookie: `session=${CANARY}`,
      Authorization: `Bearer ${CANARY}`,
      Referer: `http://example.test/${CANARY}`,
      "User-Agent": CANARY,
      Origin: `http://${CANARY}.example`,
    };
    const body = JSON.stringify({ id: CANARY, name: CANARY, description: CANARY });
    const target = `/course?spelling=${CANARY}&hash=${CANARY}`;
    for (const [who, count] of [
      [ANON, 1],
      [STUDENT, 2],
      [PROF, 3],
    ]) {
      await request(ctx.port, "POST", target, { body, headers: { ...noisy, ...who } });
      await linesAfter(ctx.entries, count);
    }
    await request(ctx.port, "POST", target, { body: `{not json ${CANARY}`, headers: { ...noisy, ...PROF } });
    await request(ctx.port, "GET", `/course/5/extra/${CANARY}?spelling=${CANARY}`, { headers: { ...noisy, ...PROF } });
    const lines = await linesAfter(ctx.entries, 5);
    assert.strictEqual(lines.length, 5);
    const everything = ctx.entries.join("\n");
    assert.ok(!everything.includes(CANARY), everything);
    for (const line of lines) assert.deepStrictEqual(Object.keys(line).sort(), FIELDS);
  });

  test("R17: a student's identity reaches no log entry on a read", async (t) => {
    const ctx = await startWired(t);
    await request(ctx.port, "GET", "/course", { headers: { "X-Remote-User": `${CANARY}@example.test` } });
    await request(ctx.port, "GET", "/stat", { headers: { "X-Remote-User": `${CANARY}@example.test` } });
    await linesAfter(ctx.entries, 2);
    assert.ok(!ctx.entries.join("\n").includes(CANARY), ctx.entries.join("\n"));
  });

  test("a line can't be forged: quotes in the identity and encoded newlines in the path stay in one line", async (t) => {
    const ctx = await startWired(t);
    const identity = 'a"b\\c@example.test';
    await request(ctx.port, "POST", "/course", { body: "{}", headers: { "X-Remote-User": identity } });
    assert.strictEqual((await oneLine(ctx)).identity, identity);
    await request(ctx.port, "PUT", "/course/x%0A%7B%22status%22%3A200%7D", { body: "{}", headers: STUDENT });
    const line = await oneLine(ctx);
    assert.strictEqual(line.status, 403);
    assert.strictEqual(line.identity, STUDENT_ID);
  });

  test("a log that throws doesn't take the request down, and auth may return nothing", async (t) => {
    const broken = () => {
      throw new Error("disk full");
    };
    const { port } = await startWired(t, {
      auth: () => undefined,
      log: Object.assign(broken, { info: broken, warn: broken, error: broken, write: broken }),
    });
    assert.strictEqual((await request(port, "POST", "/course", { body: "{}" })).status, 200);
  });
});

describe("Spawned: node src/server.js", () => {
  const freePort = () =>
    new Promise((resolve, reject) => {
      const probe = net.createServer();
      probe.once("error", reject);
      probe.listen(0, "127.0.0.1", () => {
        const { port } = probe.address();
        probe.close(() => resolve(port));
      });
    });

  // Explicit, with nothing inherited. The closed database port means every state stays short of
  // serving once A3 replaces main()'s stub, as it does with A6's.
  function childEnv(extra, port) {
    return compact({
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: port === undefined ? undefined : String(port),
      DATABASE_URL: `mysql://gc_t:${CANARY}@127.0.0.1:1/gc_t`,
      ...extra,
    });
  }

  function spawnApi(t, env, args = []) {
    const child = spawn(process.execPath, [...args, "src/server.js"], { cwd: API_ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    const output = { out: "", err: "" };
    child.stdout.on("data", (part) => (output.out += part));
    child.stderr.on("data", (part) => (output.err += part));
    const exited = new Promise((resolve) => child.once("close", (code, signal) => resolve({ code, signal })));
    t.after(async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      await exited;
    });
    return { child, output, exited };
  }

  const within = (promise, ms, label) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${label}: nothing within ${ms} ms`)), ms);
      promise.then((value) => {
        clearTimeout(timer);
        resolve(value);
      }, reject);
    });

  async function waitForListening(api, port) {
    const deadline = Date.now() + WAIT_MS;
    let gone = null;
    api.exited.then((result) => (gone = result));
    while (Date.now() < deadline) {
      assert.strictEqual(gone, null, `exited before listening: ${JSON.stringify(gone)}\n${api.output.err}`);
      const open = await new Promise((resolve) => {
        const socket = net.connect(port, "127.0.0.1");
        socket.once("connect", () => {
          socket.destroy();
          resolve(true);
        });
        socket.once("error", () => resolve(false));
      });
      if (open) return;
      await sleep(25);
    }
    assert.fail(`not listening on 127.0.0.1:${port} within ${WAIT_MS} ms\n${api.output.err}`);
  }

  async function startApi(t, extra) {
    const port = await freePort();
    const api = spawnApi(t, childEnv(extra, port));
    await waitForListening(api, port);
    return { ...api, port };
  }

  async function stdoutLines(api, count) {
    const deadline = Date.now() + 2000;
    const read = () => writeLines([api.output.out]);
    while (read().length < count && Date.now() < deadline) await sleep(10);
    await sleep(20);
    return read();
  }

  for (const [name, extra] of [
    ["NODE_ENV=production without AUTH_MODE", { NODE_ENV: "production" }],
    ["NODE_ENV=production with AUTH_MODE=none", { NODE_ENV: "production", AUTH_MODE: "none" }],
    ["both *, under test", { GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "*" }],
    ["both *, in header mode", { AUTH_MODE: "header", GC_INSTRUCTOR_DEPTS: " * ", GC_INSTRUCTOR_AFFILIATIONS: "*" }],
    ["both *, in none mode", { AUTH_MODE: "none", GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "*" }],
    ["both *, in production", { NODE_ENV: "production", AUTH_MODE: "header", GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "*" }],
    ["an unknown AUTH_MODE", { AUTH_MODE: "basic" }],
    ["an unknown AUTH_MODE, in production", { NODE_ENV: "production", AUTH_MODE: "NONE" }],
  ]) {
    test(`${name} exits 1, says why, and prints no secret`, async (t) => {
      const api = spawnApi(t, childEnv(extra, await freePort()));
      const { code } = await within(api.exited, WAIT_MS, "exit");
      assert.strictEqual(code, 1, api.output.err);
      assert.ok(api.output.err.trim().length > 0, "a refusal must explain itself on stderr");
      assert.ok(!(api.output.out + api.output.err).includes(CANARY));
    });
  }

  test("requiring server.js runs nothing, even with a setting main() would refuse", () => {
    assert.ok(fs.existsSync(path.join(SRC, "auth.js")), "apps/api/src/auth.js must exist (plan.md A6)");
    const out = spawnSync(process.execPath, ["-e", 'require("./src/server.js"); process.stdout.write("loaded")'], {
      cwd: API_ROOT,
      env: { AUTH_MODE: "basic", HOST: "127.0.0.1", PORT: "1" },
      encoding: "utf8",
      timeout: WAIT_MS,
    });
    assert.strictEqual(out.status, 0, out.stderr);
    assert.strictEqual(out.stdout, "loaded");
  });

  for (const [name, extra] of [
    ["AUTH_MODE unset under NODE_ENV=test", {}],
    ["AUTH_MODE unset with NODE_ENV unset", { NODE_ENV: undefined }],
    ["AUTH_MODE=none under NODE_ENV=development", { NODE_ENV: "development", AUTH_MODE: "none" }],
  ]) {
    test(`${name} starts in none: no identity is asked for, and A6's stub or an absent database answers 503`, async (t) => {
      const { port } = await startApi(t, extra);
      assert.strictEqual((await request(port, "GET", "/stat")).status, 503);
      assert.strictEqual((await request(port, "POST", "/course", { body: "{}" })).status, 503);
    });
  }

  test("production with D-2's settings: 401, 403 and 503 in order, and one clean JSON line each on stdout", async (t) => {
    const { port, output } = await startApi(t, { NODE_ENV: "production", AUTH_MODE: "header", ...D2, CORS_ORIGINS: "" });
    const body = JSON.stringify({ name: CANARY });
    const target = `/course?spelling=${CANARY}`;
    const noisy = { Cookie: CANARY, "X-Remote-Dept": CANARY };
    assertRefusal(await request(port, "GET", target, { headers: noisy }), 401, MSG_401);
    assertRefusal(await request(port, "POST", target, { body, headers: { ...noisy, ...STUDENT } }), 403, MSG_403);
    assertRefusal(await request(port, "GET", "/stat", { headers: { ...noisy, ...STUDENT } }), 403, MSG_403);
    assert.strictEqual((await request(port, "GET", target, { headers: { ...noisy, ...STUDENT } })).status, 503);
    assert.strictEqual((await request(port, "POST", target, { body, headers: { ...noisy, ...PROF } })).status, 503);
    const preflight = await request(port, "OPTIONS", "/course", { headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" } });
    assertRefusal(preflight, 401, MSG_401);
    assertNoCors(preflight);

    const lines = await stdoutLines({ output }, 6);
    assert.deepStrictEqual(
      lines.map((line) => [line.identity, line.method, line.resource, line.status]),
      [
        [null, "GET", "course", 401],
        [STUDENT["X-Remote-User"], "POST", "course", 403],
        [null, "GET", "stat", 403],
        [null, "GET", "course", 503],
        [PROF["X-Remote-User"], "POST", "course", 503],
        [null, "OPTIONS", "course", 401],
      ]
    );
    assert.ok(!(output.out + output.err).includes(CANARY), output.out + output.err);
  });

  test("the configured header names reach the running server", async (t) => {
    const { port } = await startApi(t, {
      AUTH_MODE: "header",
      AUTH_USER_HEADER: "X-Eppn",
      AUTH_DEPT_HEADER: "X-Groups",
      AUTH_AFFILIATION_HEADER: "X-Primary",
      GC_INSTRUCTOR_DEPTS: "LLC",
      GC_INSTRUCTOR_AFFILIATIONS: "faculty",
    });
    const write = (headers) => request(port, "POST", "/course", { body: "{}", headers });
    assertRefusal(await write({ "X-Remote-User": "u@example.test", "X-Remote-Dept": "LLC", "X-Remote-Affiliation": "faculty" }), 401, MSG_401);
    assertRefusal(await write({ "X-Eppn": "u@example.test", "X-Remote-Dept": "LLC", "X-Remote-Affiliation": "faculty" }), 403, MSG_403);
    assert.strictEqual((await write({ "X-Eppn": "u@example.test", "X-Groups": "LLC", "X-Primary": "faculty" })).status, 503);
  });

  test("P18: CORS_ORIGINS splits on commas, trims, and drops blanks", async (t) => {
    const { port } = await startApi(t, { CORS_ORIGINS: " http://a.example:3000 , ,http://b.example," });
    for (const origin of ["http://a.example:3000", "http://b.example"]) {
      const res = await request(port, "OPTIONS", "/course", { headers: { Origin: origin, "Access-Control-Request-Method": "GET" } });
      assert.strictEqual(res.status, 204, origin);
      assertCorsFor(res, origin);
      assertCorsFor(await request(port, "GET", "/course", { headers: { Origin: origin } }), origin);
    }
    for (const origin of ["http://c.example", "", " "]) {
      assertNoCors(await request(port, "GET", "/course", { headers: { Origin: origin } }));
    }
  });

  test("P18: CORS_ORIGINS doesn't split on `;`, and unset means none", async (t) => {
    const semi = await startApi(t, { CORS_ORIGINS: "http://a.example;http://b.example" });
    assertNoCors(await request(semi.port, "GET", "/course", { headers: { Origin: "http://a.example" } }));
    const unset = await startApi(t, {});
    assertNoCors(await request(unset.port, "GET", "/course", { headers: { Origin: "http://evil.example" } }));
  });

  // P2, without binding anything: a preload reports the first listen() and exits before it happens, so
  // a wrong default can't open a wildcard socket, and :3002 may be in use by the mock.
  describe("P2: what main() asks to bind", () => {
    const SHIM = `
      const net = require("node:net");
      net.Server.prototype.listen = function (...args) {
        const first = args[0] !== null && typeof args[0] === "object" ? args[0] : { port: args[0], host: args.slice(1).find((a) => typeof a === "string") };
        process.stderr.write("LISTEN-PROBE " + JSON.stringify({ host: first.host === undefined ? null : first.host, port: Number(first.port) }) + "\\n");
        process.exit(42);
      };
    `;

    async function probe(t, extra) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-api-auth-"));
      t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
      const shim = path.join(dir, "listen-probe.js");
      fs.writeFileSync(shim, SHIM);
      const api = spawnApi(t, childEnv(extra), ["--require", shim]);
      const { code } = await within(api.exited, WAIT_MS, "listen probe");
      assert.strictEqual(code, 42, `main() never called listen(): exit ${code}\n${api.output.err}`);
      const line = api.output.err.split("\n").find((text) => text.startsWith("LISTEN-PROBE "));
      return JSON.parse(line.slice("LISTEN-PROBE ".length));
    }

    test("with HOST and PORT unset: 127.0.0.1:3002", async (t) => {
      assert.deepStrictEqual(await probe(t, { HOST: undefined, PORT: undefined }), { host: "127.0.0.1", port: 3002 });
    });

    test("HOST and PORT are what it binds", async (t) => {
      assert.deepStrictEqual(await probe(t, { HOST: "127.0.0.2", PORT: "4567" }), { host: "127.0.0.2", port: 4567 });
    });
  });
});
