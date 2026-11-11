"use strict";

// "lint bans string-built SQL in src/repo" (docs/specs/gc-api design.md, Security; plan.md A1 step 4).
// Each snippet is a whole, clean module, so eslint:recommended has nothing else to say about it: a
// rejected one carries exactly the SQL error, and an accepted one no message at all. A parse
// error can't pass as "not flagged".

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const API_DIR = path.join(__dirname, "..", "..");
const ESLINT_CONFIG = path.join(API_DIR, ".eslintrc.json");

const REPO_FILE = "src/repo/x.js";
const DB_FILE = "src/db.js";
const METHODS = ["query", "execute"];

function moduleWith(body) {
  return ['"use strict";', "async function find(conn, id) {", ...body, "}", "module.exports = { find };", ""].join(
    "\n"
  );
}

const STRING_BUILT = {
  "+ concatenation": (method) =>
    moduleWith(["  return conn." + method + '("SELECT * FROM words WHERE id = " + id);']),
  "${} interpolation": (method) =>
    moduleWith(["  return conn." + method + "(`SELECT * FROM words WHERE id = ${id}`);"]),
  "a variable": (method) =>
    moduleWith(['  const sql = "SELECT * FROM words WHERE id = " + id;', "  return conn." + method + "(sql);"]),
  "an object argument": (method) =>
    moduleWith(["  return conn." + method + '({ sql: "SELECT * FROM words WHERE id = ?", values: [id] });']),
};

const PARAMETERIZED = {
  "a string literal": (method) =>
    moduleWith(["  return conn." + method + '("SELECT * FROM words WHERE id = ?", [id]);']),
  "a plain template": (method) =>
    moduleWith(["  return conn." + method + "(`SELECT * FROM words WHERE id = ?`, [id]);"]),
  "a literal with a variable for its values": (method) =>
    moduleWith(["  const values = [id];", "  return conn." + method + '("SELECT * FROM words WHERE id = ?", values);']),
};

async function lintAt(code, filePath) {
  assert.ok(fs.existsSync(ESLINT_CONFIG), "apps/api/.eslintrc.json must exist (plan.md A1 step 4)");
  const { ESLint } = require("eslint");
  const eslint = new ESLint({ cwd: API_DIR });
  const [result] = await eslint.lintText(code, { filePath });
  return result;
}

for (const method of METHODS) {
  for (const [label, build] of Object.entries(STRING_BUILT)) {
    test(`src/repo rejects ${label} in ${method}()`, async () => {
      const result = await lintAt(build(method), REPO_FILE);
      const banned = result.messages.filter((m) => m.ruleId === "no-restricted-syntax");
      assert.strictEqual(banned.length, 1, `expected one SQL error, got ${JSON.stringify(result.messages)}`);
      assert.strictEqual(banned[0].severity, 2, "the ban must be an error, or lint would still pass");
      assert.match(banned[0].message, /SQL must be a string literal/);
      assert.strictEqual(result.errorCount, 1, `unrelated errors: ${JSON.stringify(result.messages)}`);
    });

    test(`src/db.js may use ${label} in ${method}()`, async () => {
      const result = await lintAt(build(method), DB_FILE);
      assert.deepStrictEqual(result.messages, []);
    });
  }

  for (const [label, build] of Object.entries(PARAMETERIZED)) {
    test(`src/repo accepts ${label} in ${method}()`, async () => {
      const result = await lintAt(build(method), REPO_FILE);
      assert.deepStrictEqual(result.messages, []);
    });
  }
}
