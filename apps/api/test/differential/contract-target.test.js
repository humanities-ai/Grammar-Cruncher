"use strict";

// `scripts/contract.sh --target api`'s refusals (plan.md A8; R9, P5). Its real pass is the step test-db.sh runs
// after this suite. These run inside test-db.sh too, with --test-concurrency=1, so nothing else in the suite is on
// :3002 meanwhile; only the first needs DATABASE_URL to mean anything, and none needs Docker.
//
// CONTRACT FOR scripts/contract.sh (tests can't be edited once committed)
//   No arguments: today's behaviour, unchanged (not tested here).
//   An argument other than exactly `--target api`: exit 2, before touching any port, Docker or database. That
//     includes `--bogus`, `--target` with no value, `--target nope` and `--target api --bogus`.
//   `--target api`, in this order:
//     1. Anything answering a TCP connect on 127.0.0.1:3002: print what to do, naming 3002, and exit 1. Never
//        reuse it, never send it a request, and leave it running.
//     2. No DATABASE_URL: exit 2, saying to run scripts/test-db.sh (P5). It never starts Docker.
//     3. Seed, start gc-api on 127.0.0.1:3002, run verify.js unchanged (the step after this suite).

const { test } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { MOCK_SERVER, REPO_ROOT, startMock } = require("../support/mock");

const CONTRACT = path.join(REPO_ROOT, "scripts", "contract.sh");
const PORT = 3002;
const RUN_LIMIT_MS = 120000;

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-contract-target-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// Is anything answering a TCP connect on 127.0.0.1:3002?
function held() {
  return new Promise((resolve) => {
    const socket = net.connect(PORT, "127.0.0.1");
    socket.setTimeout(2000);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(false));
  });
}

// A `docker` first on PATH that only records that it was called, so "never starts Docker" can be checked.
function dockerTrap(dir) {
  const bin = path.join(dir, "bin");
  const marker = path.join(dir, "docker-was-called");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(
    path.join(bin, "docker"),
    `#!${process.execPath}\nrequire("fs").appendFileSync(${JSON.stringify(marker)}, process.argv.slice(2).join(" ") + "\\n");\nprocess.exit(1);\n`,
    { mode: 0o755 }
  );
  return { bin, called: () => (fs.existsSync(marker) ? fs.readFileSync(marker, "utf8") : "") };
}

function contract(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(CONTRACT, args, { cwd: REPO_ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let out = "";
    child.stdout.on("data", (part) => (out += part));
    child.stderr.on("data", (part) => (out += part));
    const started = Date.now();
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (e) {
        child.kill("SIGKILL");
      }
    }, RUN_LIMIT_MS);
    child.once("error", reject);
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, out, killed, ms: Date.now() - started });
    });
  });
}

const withoutDb = (extra = {}) => {
  const env = { ...process.env, ...extra };
  for (const name of ["DATABASE_URL", "TEST_DB_ADMIN_URL", "TEST_DB_CONTAINER"]) delete env[name];
  return env;
};

test("the script exists and is executable", () => {
  assert.ok(fs.existsSync(CONTRACT), "scripts/contract.sh must exist");
  assert.ok(fs.statSync(CONTRACT).mode & 0o100, "scripts/contract.sh must be executable");
  assert.ok(fs.existsSync(MOCK_SERVER), "the mock backend must exist");
});

test("R9: --target api fails, naming :3002, when a mock is already there, and never sends it a request", async (t) => {
  const dir = tmpDir(t);
  let mock = null;
  try {
    // The seed, so a script that reused this server would get a real 14 passed: only refusing makes it non-zero.
    const makeSeed = require("../../../admin/mock-backend/seed");
    mock = await startMock({ data: makeSeed(), dir: path.join(dir, "mock"), port: PORT });
  } catch (err) {
    // :3002 was already held by something else. The script must still refuse.
    assert.ok(await held(), `the mock couldn't start on ${PORT}, yet nothing is there: ${err.message}`);
  }
  if (mock) t.after(() => mock.stop());

  const before = mock ? mock.output.out.length : 0;
  const res = await contract(["--target", "api"], { ...process.env });
  assert.ok(!res.killed, `contract.sh --target api didn't finish within ${RUN_LIMIT_MS} ms:\n${res.out}`);
  assert.notStrictEqual(res.code, 0, `it must refuse a server already on :${PORT}, not test it:\n${res.out}`);
  assert.match(res.out, /3002/, `the message names :3002:\n${res.out}`);

  if (mock) {
    assert.strictEqual(res.code, 1, `a held port is exit 1 (plan.md A8):\n${res.out}`);
    const log = mock.output.out.slice(before) + mock.output.err;
    assert.doesNotMatch(log, /\[mock-backend\] (GET|POST|PUT|DELETE|OPTIONS|HEAD|PATCH) /, `the server on :3002 got a request:\n${log}`);
    assert.ok(mock.alive(), "and it is left running");
  }
});

test("P5: --target api with no DATABASE_URL exits 2, says to run scripts/test-db.sh, and starts no Docker", async (t) => {
  assert.ok(!(await held()), `:${PORT} must be free for this case (and for test-db.sh's contract step after this suite)`);
  const trap = dockerTrap(tmpDir(t));
  const res = await contract(["--target", "api"], withoutDb({ PATH: `${trap.bin}:${process.env.PATH || ""}` }));
  assert.ok(!res.killed, `didn't finish:\n${res.out}`);
  assert.strictEqual(res.code, 2, `exit 2 without DATABASE_URL:\n${res.out}`);
  assert.match(res.out, /test-db\.sh/, `says to run scripts/test-db.sh:\n${res.out}`);
  assert.strictEqual(trap.called(), "", "docker must not be called");
  assert.ok(!(await held()), `nothing is left on :${PORT}`);
});

for (const args of [["--bogus"], ["--target"], ["--target", "nope"], ["--target", "api", "--bogus"], ["api"]]) {
  test(`an unknown argument, ${JSON.stringify(args)}, exits 2 and starts nothing`, async (t) => {
    assert.ok(!(await held()), `:${PORT} must be free for this case`);
    const trap = dockerTrap(tmpDir(t));
    const res = await contract(args, withoutDb({ PATH: `${trap.bin}:${process.env.PATH || ""}` }));
    assert.ok(!res.killed, `didn't finish:\n${res.out}`);
    assert.strictEqual(res.code, 2, `exit 2 for ${JSON.stringify(args)}:\n${res.out}`);
    assert.strictEqual(trap.called(), "", "docker must not be called");
    assert.ok(!(await held()), `nothing is left on :${PORT}`);
  });
}
