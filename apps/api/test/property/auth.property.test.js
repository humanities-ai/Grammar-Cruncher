"use strict";

// R14 [PROPERTY] (docs/specs/gc-api, task A6, P7, P18 to P21). For generated methods, targets, settings and
// header sets, no non-instructor reaches a write or an instructor-only read, and a fake `route` records
// no call. The model below is written from R13 to R15, separately from auth.js, and is checked in both
// directions, because denying everyone would satisfy the safety half alone.
//
// Contracts are at the top of test/unit/auth.test.js: authorize(req, config) returns to allow and throws
// HttpError to refuse; classify returns "public", "identity" or "instructor".

const { test, describe } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const fc = require("fast-check");

const SRC = path.join(__dirname, "..", "..", "src");

function load(file) {
  const full = path.join(SRC, file);
  assert.ok(fs.existsSync(full), `apps/api/src/${file} must exist (plan.md A6)`);
  return require(full);
}

const READABLE = ["course", "word", "assignment-student", "assignment-section"];
const INSTRUCTOR_ONLY = ["assignment-admin", "stat", "module", "section", "vocab", "vocablist"];

// ---- The model ----

const clean = (value) => value.trim().toLowerCase();
const entries = (value) => value.split(";").map(clean).filter(Boolean);
const lower = (name, fallback) => (name || fallback).toLowerCase();

const names = (settings) => ({
  user: lower(settings.AUTH_USER_HEADER, "X-Remote-User"),
  dept: lower(settings.AUTH_DEPT_HEADER, "X-Remote-Dept"),
  affiliation: lower(settings.AUTH_AFFILIATION_HEADER, "X-Remote-Affiliation"),
});

function holds(setting, header) {
  if (setting.trim() === "*") return true;
  const held = entries(header === undefined ? "" : header);
  return entries(setting).some((entry) => held.includes(entry));
}

function identityOf(settings, headers) {
  const value = headers[names(settings).user];
  return value !== undefined && value.trim() !== "" ? value : null;
}

function modelInstructor(settings, headers) {
  const identity = identityOf(settings, headers);
  if (identity === null) return false;
  if (entries(settings.GC_INSTRUCTORS || "").includes(clean(identity))) return true;
  const { dept, affiliation } = names(settings);
  const depts = settings.GC_INSTRUCTOR_DEPTS === undefined ? "" : settings.GC_INSTRUCTOR_DEPTS;
  const affiliations = settings.GC_INSTRUCTOR_AFFILIATIONS === undefined ? "faculty;staff" : settings.GC_INSTRUCTOR_AFFILIATIONS;
  return holds(depts, headers[dept]) && holds(affiliations, headers[affiliation]);
}

// server.js's reading of a target (A2): undefined for "/", null if the URL parser rejects it.
function resourceOf(target) {
  let url;
  try {
    url = new URL(target, "http://localhost");
  } catch (e) {
    return null;
  }
  const seg = url.pathname.split("/").filter(Boolean);
  if (seg.length && /^v\d/i.test(seg[0])) seg.shift();
  return seg[0];
}

// "allow" | 401 | 403
function modelDecision(settings, method, resource, headers) {
  if (method === "GET" && resource === "healthz") return "allow";
  if (identityOf(settings, headers) === null) return 401;
  if (modelInstructor(settings, headers)) return "allow";
  if (method === "GET" && READABLE.includes(resource)) return "allow";
  return 403;
}

// ---- Generators ----

// Fixed settings, so that instructors are common. `*;LLC` is left out on purpose: whether a header holding a
// literal `*` matches it is unspecified, and the unit tests cover that `*` isn't a wildcard there.
const SETTINGS = [
  { GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "faculty;staff" }, // D-2
  { GC_INSTRUCTOR_DEPTS: "*" },
  { GC_INSTRUCTOR_DEPTS: " * ", GC_INSTRUCTOR_AFFILIATIONS: "staff" },
  { GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS: "*" },
  { GC_INSTRUCTOR_DEPTS: "LLC;History" },
  { GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS: "" },
  { GC_INSTRUCTOR_DEPTS: "", GC_INSTRUCTOR_AFFILIATIONS: "faculty;staff" },
  { GC_INSTRUCTOR_DEPTS: " ; ", GC_INSTRUCTOR_AFFILIATIONS: "*" },
  { GC_INSTRUCTOR_AFFILIATIONS: "*" },
  { GC_INSTRUCTOR_DEPTS: "*", GC_INSTRUCTOR_AFFILIATIONS: "" },
  { GC_INSTRUCTORS: "prof@example.test;Second@Example.Test" },
  { GC_INSTRUCTORS: "prof@example.test", GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS: "faculty" },
  { GC_INSTRUCTORS: ";;" },
  {},
  {
    AUTH_USER_HEADER: "X-Eppn",
    AUTH_DEPT_HEADER: "X-Groups",
    AUTH_AFFILIATION_HEADER: "X-Primary",
    GC_INSTRUCTOR_DEPTS: "LLC",
    GC_INSTRUCTOR_AFFILIATIONS: "faculty",
    GC_INSTRUCTORS: "prof@example.test",
  },
];

// Printable ASCII only, which is all a header can carry here.
const noise = fc.string({ maxLength: 12 });

const identities = fc.oneof(
  { weight: 8, arbitrary: fc.constantFrom("student@example.test", "prof@example.test", "PROF@EXAMPLE.TEST", " prof@example.test ", "second@example.test", "prof@example.test2", "xprof@example.test", "prof@example.test;student@example.test", "student@example.test;prof@example.test", "constructor", "__proto__", "*") },
  { weight: 1, arbitrary: fc.constantFrom("", " ", "   ") },
  { weight: 1, arbitrary: noise }
);
const depts = fc.oneof(
  { weight: 8, arbitrary: fc.constantFrom("LLC", "llc", " LLC ", "LLC2", "XLLC", "LLC;History", "History;llc", "LLC2;History", "LLC,History", "History", "Physics", "L;LC", "constructor", "*") },
  { weight: 1, arbitrary: fc.constantFrom("", " ", ";", " ; ") },
  { weight: 1, arbitrary: noise }
);
const affiliations = fc.oneof(
  { weight: 8, arbitrary: fc.constantFrom("faculty", "FACULTY", "Staff", " STAFF ", "student", "STUDENT", "guest", "GUEST", "student;faculty", "guest;student", "STUDENT;STAFF", "facultyx", "faculty,staff", "faculty staff", "__proto__", "*") },
  { weight: 1, arbitrary: fc.constantFrom("", " ", ";") },
  { weight: 1, arbitrary: noise }
);

const nonBlank = (arb) => arb.filter((value) => value.trim() !== "");
// A value, or the same header sent more than once.
const sent = (arb) => fc.oneof({ weight: 6, arbitrary: arb }, { weight: 1, arbitrary: fc.array(nonBlank(arb), { minLength: 2, maxLength: 3 }) });

const headerSets = fc.record(
  {
    "x-remote-user": sent(identities),
    "x-remote-dept": sent(depts),
    "x-remote-affiliation": sent(affiliations),
    "x-eppn": sent(identities),
    "x-groups": sent(depts),
    "x-primary": sent(affiliations),
    "x-forwarded-user": identities,
    authorization: identities,
  },
  { requiredKeys: [] }
);

// As node hands them over: duplicates joined with ", ".
const asNode = (headers) =>
  Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, Array.isArray(value) ? value.join(", ") : value]));

const canonicalTarget = fc
  .record({
    version: fc.constantFrom("", "", "/v1.2", "/V1", "/v2"),
    resource: fc.constantFrom(...READABLE, ...READABLE, ...INSTRUCTOR_ONLY, "healthz", "nope", "COURSE", "Course", "courses", "word2", "__proto__", "constructor", "toString", "hasOwnProperty", "%63ourse"),
    tail: fc.constantFrom("", "", "/5", "/noun/7", "/spelling", "/"),
    query: fc.constantFrom("", "", "?hash=x", "?spelling=course", "?x=/../stat"),
  })
  .map(({ version, resource, tail, query }) => `${version}/${resource}${tail}${query}`);

// Where a naive reading of req.url and new URL() disagree.
const craftedTarget = fc
  .record({
    allowed: fc.constantFrom(...READABLE, "healthz"),
    denied: fc.constantFrom(...INSTRUCTOR_ONLY, "nope"),
    form: fc.constantFrom(
      (a, d) => `/${a}/../${d}`,
      (a, d) => `/${a}/%2e%2e/${d}/5`,
      (a, d) => `/${a}/.%2E/${d}`,
      (a, d) => `//${a}/${d}/5`,
      (a, d) => `///${a}/${d}`,
      (a, d) => `/\\${a}/${d}`,
      (a, d) => `/${a}\\..\\${d}`,
      (a, d) => `/v1/${a}/../${d}`,
      (a, d) => `/v1/v1/${a}/../../${d}`,
      (a, d) => `/v1${a}/${d}`,
      (a, d) => `/v1/v2/${a}?d=${d}`,
      (a, d) => `/${d}?/${a}`,
      (a, d) => `/${d}#/${a}`,
      (a, d) => `/${d};${a}`,
      (a, d) => `http://${a}/${d}`,
      (a, d) => `/${a}%2f..%2f${d}`
    ),
  })
  .map(({ allowed, denied, form }) => form(allowed, denied));

const webTarget = fc.webPath().map((value) => (value.startsWith("/") ? value : `/${value}`));

const targets = fc.oneof({ weight: 5, arbitrary: canonicalTarget }, { weight: 4, arbitrary: craftedTarget }, { weight: 1, arbitrary: webTarget });

const httpMethods = fc.constantFrom("GET", "GET", "GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS", "TRACE", "PROPFIND");

// ---- Properties ----

describe("classify", () => {
  const table = (method, resource) => {
    if (method !== "GET") return "instructor";
    if (resource === "healthz") return "public";
    return READABLE.includes(resource) ? "identity" : "instructor";
  };

  test("only the fixed table's rows are anything but instructor-only", () => {
    const { classify } = load("auth.js");
    const resource = fc.oneof(fc.constantFrom(...READABLE, ...INSTRUCTOR_ONLY, "healthz", "__proto__", "constructor", "toString", "hasOwnProperty", "valueOf"), fc.string({ maxLength: 16 }));
    const method = fc.oneof(fc.constantFrom("GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS", "get", "__proto__", "constructor"), fc.string({ maxLength: 8 }));
    fc.assert(
      fc.property(method, resource, (m, r) => {
        assert.strictEqual(classify(m, r), table(m, r));
      }),
      { numRuns: 2000 }
    );
  });
});

describe("authorize against the model", () => {
  test("every decision matches, for instructors and non-instructors alike", () => {
    const { loadAuthConfig, authorize } = load("auth.js");
    const { HttpError } = load("errors.js");
    const seen = { instructor: 0, reader: 0, refused401: 0, refused403: 0 };
    const methods = fc.oneof({ weight: 9, arbitrary: httpMethods }, { weight: 1, arbitrary: fc.constantFrom("get", "Get", "post", "", "CONNECT") });
    fc.assert(
      fc.property(fc.constantFrom(...SETTINGS), methods, targets.filter((target) => resourceOf(target) !== null), headerSets, (settings, method, url, raw) => {
        const headers = asNode(raw);
        const expected = modelDecision(settings, method, resourceOf(url), headers);
        const config = loadAuthConfig({ AUTH_MODE: "header", ...settings });
        let actual = "allow";
        try {
          authorize({ method, url, headers }, config);
        } catch (err) {
          assert.ok(err instanceof HttpError, `not an HttpError: ${err && err.stack}`);
          actual = err.status;
        }
        assert.strictEqual(actual, expected, `${method} ${url} ${JSON.stringify(headers)} under ${JSON.stringify(settings)}`);
        if (actual === 401) seen.refused401 += 1;
        else if (actual === 403) seen.refused403 += 1;
        else if (modelInstructor(settings, headers)) seen.instructor += 1;
        else seen.reader += 1;
      }),
      { numRuns: 3000 }
    );
    // A generator that drifted could leave the property checking nothing.
    for (const [outcome, count] of Object.entries(seen)) assert.ok(count > 0, `no run produced ${outcome}: ${JSON.stringify(seen)}`);
  });

  test("a lookalike of a listed value never matches: LLC inside anything longer", () => {
    const { loadAuthConfig, authorize } = load("auth.js");
    const config = loadAuthConfig({ AUTH_MODE: "header", GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS: "faculty" });
    const lookalike = fc
      .tuple(fc.string({ maxLength: 6 }), fc.constantFrom("LLC", "llc", "LlC"), fc.string({ maxLength: 6 }))
      .map(([before, llc, after]) => `${before}${llc}${after}`)
      .filter((value) => !value.includes(";") && clean(value) !== "llc");
    fc.assert(
      fc.property(lookalike, (dept) => {
        const headers = { "x-remote-user": "user@example.test", "x-remote-dept": dept, "x-remote-affiliation": "faculty" };
        assert.throws(() => authorize({ method: "POST", url: "/course", headers }, config), { status: 403 }, dept);
      })
    );
  });

  test("P19: no user header is split, so an instructor's name inside a longer value never matches", () => {
    const { loadAuthConfig, authorize } = load("auth.js");
    const config = loadAuthConfig({ AUTH_MODE: "header", GC_INSTRUCTORS: "prof@example.test" });
    const separated = fc
      .tuple(fc.string({ maxLength: 6 }), fc.constantFrom(";", ",", ", ", " "), fc.boolean())
      .map(([other, separator, first]) => (first ? `prof@example.test${separator}${other}` : `${other}${separator}prof@example.test`))
      .filter((value) => clean(value) !== "prof@example.test");
    fc.assert(
      fc.property(separated, (user) => {
        assert.throws(() => authorize({ method: "POST", url: "/course", headers: { "x-remote-user": user } }, config), { status: 403 }, user);
      })
    );
  });

  test("P20: both `*`, however padded, refuses in every mode; one `*` doesn't", () => {
    const { loadAuthConfig } = load("auth.js");
    const star = fc.tuple(fc.nat(3), fc.nat(3)).map(([before, after]) => `${" ".repeat(before)}*${" ".repeat(after)}`);
    const mode = fc.constantFrom(undefined, "none", "header");
    const withMode = (AUTH_MODE, rest) => (AUTH_MODE === undefined ? rest : { AUTH_MODE, ...rest });
    fc.assert(
      fc.property(mode, star, star, (AUTH_MODE, GC_INSTRUCTOR_DEPTS, GC_INSTRUCTOR_AFFILIATIONS) => {
        assert.throws(() => loadAuthConfig(withMode(AUTH_MODE, { GC_INSTRUCTOR_DEPTS, GC_INSTRUCTOR_AFFILIATIONS })));
        assert.doesNotThrow(() => loadAuthConfig(withMode(AUTH_MODE, { GC_INSTRUCTOR_DEPTS, GC_INSTRUCTOR_AFFILIATIONS: "faculty" })));
        assert.doesNotThrow(() => loadAuthConfig(withMode(AUTH_MODE, { GC_INSTRUCTOR_DEPTS: "LLC", GC_INSTRUCTOR_AFFILIATIONS })));
      })
    );
  });
});

describe("Over HTTP, with a fake route", () => {
  function send(port, method, target, headers) {
    return new Promise((resolve, reject) => {
      const withBody = method === "POST" || method === "PUT";
      const allHeaders = withBody ? { ...headers, "Content-Length": 2 } : headers;
      const req = http.request({ host: "127.0.0.1", port, method, path: target, headers: allHeaders, agent: false }, (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      });
      req.setTimeout(3000, () => req.destroy(new Error(`no response to ${method} ${target}`)));
      req.on("error", reject);
      req.end(withBody ? "{}" : undefined);
    });
  }

  test("no non-instructor reaches a write or an instructor-only read, and each caller gets the model's answer", async (t) => {
    const { createServer } = load("server.js");
    const { loadAuthConfig, authorize } = load("auth.js");
    const calls = [];
    let current = null;
    const server = createServer({
      route: (method, resource) => {
        calls.push([method, resource]);
        return { ok: true };
      },
      auth: (req) => authorize(req, current),
      state: () => "serving",
      log: () => {},
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    t.after(async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    });
    const { port } = server.address();
    const seen = { routed: 0, refused401: 0, refused403: 0, notAllowedMethod: 0 };

    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...SETTINGS), httpMethods, targets, headerSets, async (settings, method, target, raw) => {
        current = loadAuthConfig({ AUTH_MODE: "header", ...settings });
        calls.length = 0;
        const headers = asNode(raw);
        const status = await send(port, method, target, raw);
        const label = `${method} ${target} ${JSON.stringify(headers)} under ${JSON.stringify(settings)}: ${status}, route ${JSON.stringify(calls)}`;
        const resource = resourceOf(target);

        // The safety half, stated without the model's decision, on what the route actually received.
        const instructor = modelInstructor(settings, headers);
        for (const [calledMethod, calledResource] of calls) {
          if (instructor) continue;
          const anonymous = identityOf(settings, headers) === null;
          const readable = calledMethod === "GET" && (calledResource === "healthz" || (!anonymous && READABLE.includes(calledResource)));
          assert.ok(readable, `a non-instructor reached the route: ${label}`);
        }

        if (resource === null) {
          assert.ok(status >= 400, label);
          assert.deepStrictEqual(calls, [], label);
          return;
        }
        // A3 owns GET /healthz's answer (R24); this suite only says it needs no identity.
        if (method === "GET" && resource === "healthz") return;
        const decision = modelDecision(settings, method, resource, headers);
        if (decision !== "allow") {
          assert.strictEqual(status, decision, label);
          assert.deepStrictEqual(calls, [], label);
          if (decision === 401) seen.refused401 += 1;
          else seen.refused403 += 1;
        } else if (["GET", "POST", "PUT", "DELETE"].includes(method)) {
          assert.strictEqual(status, 200, label);
          assert.deepStrictEqual(calls, [[method, resource]], label);
          seen.routed += 1;
        } else {
          assert.strictEqual(status, 405, label);
          assert.deepStrictEqual(calls, [], label);
          seen.notAllowedMethod += 1;
        }
      }),
      // A hung server fails here in bounded time, rather than shrinking through timeouts for minutes.
      { numRuns: 500, interruptAfterTimeLimit: 60000, markInterruptAsFailure: true }
    );
    for (const [outcome, count] of Object.entries(seen)) assert.ok(count > 0, `no run produced ${outcome}: ${JSON.stringify(seen)}`);
  });
});
