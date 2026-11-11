"use strict";

// Auth (docs/specs/gc-api R13 to R16, P18 to P20, D-2; task A6). Pure: no database, router or server code
// is loaded here. loadAuthConfig(env) reads only the env it is given and throws to refuse to start.
// classify(method, resource) is a fixed table. authorize(req, config) returns { identity } or throws
// HttpError(401 | 403). Every unknown thing is denied.

const { HttpError } = require("./errors");

const MSG_401 = "Sign-in required.";
const MSG_403 = "You don't have permission to do that.";

// Method "GET" only, and only these resources. A Map, so that `__proto__` and `constructor` find nothing.
const READ_TABLE = new Map([
  ["healthz", "public"],
  ["course", "identity"],
  ["word", "identity"],
  ["assignment-student", "identity"],
  ["assignment-section", "identity"],
]);

// The one place a request target becomes a resource. server.js and authorize both call it, so a crafted
// path can't be judged as one route and served as another. new URL normalizes dot segments, backslashes and
// a second leading slash; only the first version segment (v1.1, v1.2) is dropped; segments stay undecoded.
// Returns null when the target can't be parsed.
function locate(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  let url;
  try {
    url = new URL(rawUrl, "http://localhost");
  } catch (e) {
    return null;
  }
  const seg = url.pathname.split("/").filter(Boolean);
  if (seg.length && /^v\d/i.test(seg[0])) seg.shift();
  const [resource, p2, p3] = seg;
  return { url, resource, p2, p3 };
}

function classify(method, resource) {
  if (method !== "GET" || typeof resource !== "string") return "instructor";
  return READ_TABLE.get(resource) || "instructor";
}

const clean = (value) => value.trim().toLowerCase();
const entriesOf = (value) =>
  value
    .split(";")
    .map(clean)
    .filter((entry) => entry !== "");

// `*` is the entire trimmed setting or nothing. Empty means nobody.
function parseList(setting) {
  if (setting.trim() === "*") return { any: true, entries: new Set() };
  return { any: false, entries: new Set(entriesOf(setting)) };
}

const headerName = (value, fallback) => {
  const name = typeof value === "string" ? value.trim() : "";
  return (name || fallback).toLowerCase();
};

function refuse(reason) {
  return new Error(`gc-api refuses to start: ${reason}`);
}

function loadAuthConfig(env) {
  const production = String(env.NODE_ENV === undefined ? "" : env.NODE_ENV).trim().toLowerCase() === "production";
  const rawMode = env.AUTH_MODE;
  let mode;
  if (rawMode === undefined) {
    if (production) throw refuse("NODE_ENV is production and AUTH_MODE is not set; set AUTH_MODE=header.");
    mode = "none";
  } else if (rawMode === "header" || rawMode === "none") {
    if (production && rawMode !== "header") throw refuse("NODE_ENV is production, so AUTH_MODE must be header.");
    mode = rawMode;
  } else {
    throw refuse("AUTH_MODE must be exactly header or none.");
  }

  const deptSetting = env.GC_INSTRUCTOR_DEPTS === undefined ? "" : String(env.GC_INSTRUCTOR_DEPTS);
  const affiliationSetting = env.GC_INSTRUCTOR_AFFILIATIONS === undefined ? "faculty;staff" : String(env.GC_INSTRUCTOR_AFFILIATIONS);
  const depts = parseList(deptSetting);
  const affiliations = parseList(affiliationSetting);
  if (depts.any && affiliations.any) {
    throw refuse("GC_INSTRUCTOR_DEPTS and GC_INSTRUCTOR_AFFILIATIONS are both *, which would make everyone an instructor.");
  }

  return Object.freeze({
    mode,
    userHeader: headerName(env.AUTH_USER_HEADER, "X-Remote-User"),
    deptHeader: headerName(env.AUTH_DEPT_HEADER, "X-Remote-Dept"),
    affiliationHeader: headerName(env.AUTH_AFFILIATION_HEADER, "X-Remote-Affiliation"),
    // A literal `*` here is just a name nobody has; it is not a wildcard.
    instructors: new Set(entriesOf(env.GC_INSTRUCTORS === undefined ? "" : String(env.GC_INSTRUCTORS))),
    depts,
    affiliations,
  });
}

// A header's value, only if it is an own string property; undefined otherwise.
function headerValue(headers, name) {
  if (headers === null || typeof headers !== "object") return undefined;
  if (!Object.prototype.hasOwnProperty.call(headers, name)) return undefined;
  const value = headers[name];
  return typeof value === "string" ? value : undefined;
}

// The header is one whole value for the user and is split on `;` for the attributes. Duplicated headers
// reach us joined with ", ", which matches no entry. A blank header never matches.
function holds(list, value) {
  if (list.any) return true;
  if (value === undefined) return false;
  return entriesOf(value).some((entry) => list.entries.has(entry));
}

function isInstructor(config, headers, identity) {
  if (config.instructors.has(clean(identity))) return true;
  return (
    holds(config.depts, headerValue(headers, config.deptHeader)) &&
    holds(config.affiliations, headerValue(headers, config.affiliationHeader))
  );
}

function authorize(req, config) {
  if (config.mode === "none") return { identity: null };
  const where = locate(req.url);
  const cls = classify(req.method, where ? where.resource : undefined);

  const raw = headerValue(req.headers, config.userHeader);
  const identity = raw !== undefined && raw.trim() !== "" ? raw.trim() : null;

  if (cls === "public") return { identity };
  if (identity === null) throw new HttpError(401, MSG_401);
  if (cls === "identity") return { identity };
  if (isInstructor(config, req.headers, identity)) return { identity };
  // The identity travels on the error so that the write log can say who tried (R17).
  throw Object.assign(new HttpError(403, MSG_403), { identity });
}

module.exports = { loadAuthConfig, classify, authorize, locate };
