"use strict";

// Workspace scaffold checks (docs/specs/gc-api, task A1, R25's placeholder part).
// The manifest's scripts come from plan.md A1 step 2; the env variable list from
// design.md, "Shape of the service". Files are read through assertions so a missing
// one fails as a missing file, not as a crash.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const API_DIR = path.join(__dirname, "..", "..");
const MANIFEST = path.join(API_DIR, "package.json");
const ENV_TEMPLATE = path.join(API_DIR, ".env.example");

const EXPECTED_SCRIPTS = {
  start: "node src/server.js",
  migrate: "node bin/migrate.js",
  import: "node bin/import.js",
  export: "node bin/export.js",
  seed: "node bin/seed.js",
  lint: "eslint src bin test --no-error-on-unmatched-pattern",
  test: "node --test test/unit/",
  "test:ci": "node --test test/unit/",
  "test:property": "node --test test/property/",
  "test:db": "node --test --test-reporter=tap --test-concurrency=1 --test-timeout=120000 test/db/",
  "test:differential":
    "node --test --test-reporter=tap --test-concurrency=1 --test-timeout=300000 test/differential/",
};

const DESIGN_VARIABLES = [
  "DATABASE_URL",
  "AUTH_MODE",
  "AUTH_USER_HEADER",
  "AUTH_DEPT_HEADER",
  "AUTH_AFFILIATION_HEADER",
  "GC_INSTRUCTORS",
  "GC_INSTRUCTOR_DEPTS",
  "GC_INSTRUCTOR_AFFILIATIONS",
  "CORS_ORIGINS",
  "PORT",
  "HOST",
];

// A password in a URL has to be one of these, whole, or the template holds a credential.
const PLACEHOLDER_PASSWORD =
  /^(<[^<>]+>|\$\{[A-Z0-9_]+\}|x{3,}|\*{3,}|(change|replace)[-_]?(me|this)|your[-_a-z]*|placeholder|example|password|secret|pass|pwd|dummy)$/i;

// Nothing a real connection could use: loopback, a bare label, a <placeholder>, or a reserved name.
function isPlaceholderHost(host) {
  return (
    /^(localhost|127\.0\.0\.1|\[::1\]|<[^<>]+>)$/i.test(host) ||
    /^[a-z][a-z0-9-]*$/i.test(host) ||
    /(^|\.)example(\.[a-z]+)?$/i.test(host) ||
    /\.(test|invalid|localhost)$/i.test(host)
  );
}

function readManifest() {
  assert.ok(fs.existsSync(MANIFEST), "apps/api/package.json must exist (plan.md A1 step 2)");
  return JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
}

function readTemplate() {
  assert.ok(fs.existsSync(ENV_TEMPLATE), "apps/api/.env.example must exist (design.md, R25)");
  return fs.readFileSync(ENV_TEMPLATE, "utf8");
}

function parseTemplate(text) {
  const vars = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    assert.ok(match, `not a NAME=value line in the env template: ${line}`);
    const value = match[2].replace(/\s+#.*$/, "").trim();
    vars.set(match[1], value.replace(/^(["'])(.*)\1$/, "$2"));
  }
  return vars;
}

function listOf(value, separator) {
  return (value || "")
    .split(separator)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

test("manifest: the workspace is named gc-api", () => {
  assert.strictEqual(readManifest().name, "gc-api");
});

test("manifest: scripts are exactly the plan's set", () => {
  assert.deepStrictEqual(readManifest().scripts, EXPECTED_SCRIPTS);
});

test("env template: holds every variable design.md names", () => {
  const vars = parseTemplate(readTemplate());
  const missing = DESIGN_VARIABLES.filter((name) => !vars.has(name));
  assert.deepStrictEqual(missing, [], "uncommented NAME=value lines are missing for these");
});

test("env template: any password in a URL is a placeholder, comments included", () => {
  const text = readTemplate();
  const found = [...text.matchAll(/[a-z][a-z0-9+.-]*:\/\/[^\s:/@]*:([^\s@]*)@/gi)].map((m) => m[1]);
  const real = found.filter((password) => password !== "" && !PLACEHOLDER_PASSWORD.test(password));
  assert.deepStrictEqual(
    real,
    [],
    `use a placeholder password such as change-me or <password>; matched against ${PLACEHOLDER_PASSWORD}`
  );
});

test("env template: DATABASE_URL is empty or a mysql URL on a host nothing can reach", () => {
  const url = parseTemplate(readTemplate()).get("DATABASE_URL") || "";
  if (url === "") return;
  const match = /^mysql:\/\/(?:[^@\s]*@)?(\[[^\]]+\]|<[^<>]+>|[^/:?#\s]+)(?::[^/?#\s]+)?(?:[/?#]\S*)?$/.exec(url);
  assert.ok(match, "DATABASE_URL must be a mysql:// URL");
  assert.ok(
    isPlaceholderHost(match[1]),
    `DATABASE_URL host ${match[1]} must be loopback, a bare name, a <placeholder> or a reserved name`
  );
});

test("env template: HOST stays on loopback, and PORT and AUTH_MODE are legal", () => {
  const vars = parseTemplate(readTemplate());
  // AGENTS.md "Never": no service binds 0.0.0.0 or ::. plan.md P2: the default is 127.0.0.1.
  assert.match(vars.get("HOST") || "", /^(|127\.0\.0\.1|localhost)$/, "HOST");
  assert.match(vars.get("PORT") || "", /^\d*$/, "PORT");
  // R13, R16.
  assert.match(vars.get("AUTH_MODE") || "", /^(|none|header)$/, "AUTH_MODE");
});

test("env template: the three auth header settings hold header names", () => {
  const vars = parseTemplate(readTemplate());
  for (const name of ["AUTH_USER_HEADER", "AUTH_DEPT_HEADER", "AUTH_AFFILIATION_HEADER"]) {
    assert.match(vars.get(name) || "", /^([A-Za-z][A-Za-z0-9-]*)?$/, name);
  }
});

test("env template: CORS origins are local or reserved, never a wildcard", () => {
  const origins = listOf(parseTemplate(readTemplate()).get("CORS_ORIGINS"), ",");
  const real = origins.filter(
    (origin) =>
      !/^https?:\/\/(localhost|127\.0\.0\.1|([a-z0-9-]+\.)*example(\.[a-z]+)?)(:\d+)?$/i.test(origin)
  );
  assert.deepStrictEqual(real, [], "CORS_ORIGINS may list only localhost, 127.0.0.1 or example.* origins");
});

test("env template: instructor settings name nobody real and don't open write access to everyone", () => {
  const vars = parseTemplate(readTemplate());
  const people = listOf(vars.get("GC_INSTRUCTORS"), ";");
  const real = people.filter((entry) => !/^<[^<>]+>$|@([a-z0-9-]+\.)*example(\.[a-z]+)?$/i.test(entry));
  assert.deepStrictEqual(real, [], "GC_INSTRUCTORS must be empty, a <placeholder> or @example.* addresses");
  // R14: both set to * refuses to start, because every student would be an instructor.
  const both = [vars.get("GC_INSTRUCTOR_DEPTS"), vars.get("GC_INSTRUCTOR_AFFILIATIONS")];
  assert.notDeepStrictEqual(both, ["*", "*"], "GC_INSTRUCTOR_DEPTS and _AFFILIATIONS can't both be *");
});

test("env template: no value looks like a token or names UF's hosts", () => {
  const offenders = [];
  for (const [name, value] of parseTemplate(readTemplate())) {
    const token = /\b(sk-[A-Za-z0-9_-]{8,}|AKIA[0-9A-Z]{12,})\b|^[A-Za-z0-9+/=_-]{32,}$/.test(value);
    if (token || /ufl\.edu/i.test(value)) offenders.push(name);
  }
  assert.deepStrictEqual(offenders, [], "these hold what looks like a real value");
});
