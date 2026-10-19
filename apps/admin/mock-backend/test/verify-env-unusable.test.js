

// R4 wording for an app whose .env exists but can't be used and which has no
// .env.example. R4's error (admin) and skip (student) still apply -- there are no
// values to use -- but the message must name the unusable .env, not say "neither".
// The .env is made unusable two ways: as a directory (not a regular file), and as a
// regular file whose read throws EACCES after envSource's stat/access checks pass.
//
// Synthetic temp dirs only; never the real apps' env files. Zero dependencies.
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const VERIFY = path.join(__dirname, "..", "verify.js");

const roots = [];
after(() => roots.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "gc-verify-unusable-"));
  roots.push(d);
  return d;
}
function put(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Object.entries(obj).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
}
const appEnv = (base, hash) => ({
  REACT_APP_BASE_API_DEV: base,
  REACT_APP_DEV_VERSION: "v1.1",
  REACT_APP_HASH_DEV: hash,
});

// Counts requests; every call FAILs its shape check, which these tests don't care about.
async function startServer() {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ url: req.url, origin: req.headers.origin });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end("{}");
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

// Async spawn: the server shares this event loop, so spawnSync would deadlock.
function runVerify(appsDir, nodeArgs = []) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [...nodeArgs, VERIFY, "--apps-dir", appsDir], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", (b) => (stdout += b));
    child.stderr.on("data", (b) => (stderr += b));
    child.on("close", (code) => {
      const all = stdout + stderr;
      const lines = stdout.split("\n");
      resolve({ code, stdout, all, lines, firstResult: lines.findIndex((l) => /^(PASS|FAIL)\s/.test(l)) });
    });
  });
}

// Makes readFileSync throw EACCES for admin's .env only, as a read that loses the race would.
function eaccesPreload(root) {
  const preload = path.join(root, "eacces-preload.js");
  fs.writeFileSync(preload, [
    'const fs = require("fs");',
    "const orig = fs.readFileSync;",
    "fs.readFileSync = function (file, ...rest) {",
    '  if (String(file).endsWith(require("path").join("admin", ".env"))) {',
    "    const e = new Error(\"EACCES: permission denied, open '\" + file + \"'\");",
    '    e.code = "EACCES"; e.errno = -13; e.syscall = "open"; e.path = String(file);',
    "    throw e;",
    "  }",
    "  return orig.call(this, file, ...rest);",
    "};",
  ].join("\n") + "\n");
  return preload;
}

const A = "hash=synthetic-a3";
const S = "hash=synthetic-s3";
const namesUnreadable = (r, app, envFile) =>
  r.all.split("\n").find((l) => l.includes(app) && l.includes(envFile) && /unreadable/i.test(l));

for (const how of ["directory", "read race"]) {
  test(`R4: admin whose .env is unusable (${how}) and who has no .env.example exits 1 before any request, naming that .env as unreadable -- not "neither"`, async () => {
    const srv = await startServer();
    try {
      const root = tmpDir();
      const apps = path.join(root, "apps");
      const envFile = path.join(apps, "admin", ".env");
      if (how === "directory") fs.mkdirSync(envFile, { recursive: true });
      else put(envFile, appEnv(srv.base, A));
      put(path.join(apps, "student", ".env"), appEnv(srv.base, S));
      const r = await runVerify(apps, how === "read race" ? ["--require", eaccesPreload(root)] : []);

      assert.equal(r.code, 1, r.all);
      assert.equal(srv.requests.length, 0, r.all);
      assert.ok(namesUnreadable(r, "admin", envFile), `no line naming admin, ${envFile} and "unreadable":\n${r.all}`);
      assert.doesNotMatch(r.all, /neither/i, `the .env exists; "neither" is false:\n${r.all}`);
      assert.ok(!r.all.includes(A) && !r.all.includes(S), `hash printed (R10):\n${r.all}`);
    } finally { await srv.close(); }
  });
}

test('R4: student whose .env is a directory and who has no .env.example is skipped with a note naming that .env as unreadable -- not "neither"; the 7 admin calls still run', async () => {
  const srv = await startServer();
  try {
    const apps = tmpDir();
    const envFile = path.join(apps, "student", ".env");
    put(path.join(apps, "admin", ".env"), appEnv(srv.base, A));
    fs.mkdirSync(envFile, { recursive: true });
    const r = await runVerify(apps);

    const note = r.lines.findIndex((l) => l.startsWith("note:") && l.includes("student") && /skip/i.test(l)
      && l.includes(envFile) && /unreadable/i.test(l));
    assert.ok(note >= 0 && note < r.firstResult, `no student skip note naming ${envFile} as unreadable before the results:\n${r.all}`);
    assert.doesNotMatch(r.all, /neither/i, `the .env exists; "neither" is false:\n${r.all}`);
    assert.equal(srv.requests.length, 7, r.all);
    assert.ok(srv.requests.every((q) => q.origin === "http://localhost:3000"), r.all);
  } finally { await srv.close(); }
});
