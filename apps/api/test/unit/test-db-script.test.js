"use strict";

// scripts/test-db.sh, from docs/specs/gc-api/plan.md, A3's "`scripts/test-db.sh` must do exactly this".
// Runs in `fast`, with no Docker, no MySQL and no network.
//
// Each test copies the script into a temp root's scripts/ and runs it with PATH set to ONE temp directory.
// That directory holds stub `docker`, `npm`, `date` and `sleep`, and symlinks to the plain tools the script
// needs. No real docker is on that PATH, so nothing can fall through to one, and every assertion reads the
// stubs' call log, so a run that used no stub fails. Stubs stop themselves after STUB_LIFE_MS, so none can
// outlive a test. scripts/contract.sh in the temp root is a stub printing `14 passed, 0 failed`, and `npm`
// answers green for anything but `test:db`, so A8's added steps need no change here.
//
// The scenario the stubs read (scenario.json):
//   fail          { <kind>: { code, err } }   that docker call exits with this
//   hang          { <kind>: true }            that call writes hang-<kind>, then waits to be killed
//   slow          { <kind>: ms }              that call writes hang-<kind>, waits this long, then carries on
//   pingFailures  n | "always"                how many readiness pings fail
//   port          "<text>"                    what `docker port` prints
//   leftovers     ["<row>"]                   rows `docker ps` prints under its header
//   suite         { stdout, exit, hang }      what `npm run test:db` does
//   dateStep      n                           `date +%s` jumps n seconds per call
// Kinds: info ps volume-create run ping grant port logs rm volume-rm.
//
// The second half checks the helpers in test/support/ and that test/db fails loudly without a database.

const { test, describe } = require("node:test");
const assert = require("node:assert");
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const REPO_ROOT = path.join(__dirname, "..", "..", "..", "..");
const API_ROOT = path.join(REPO_ROOT, "apps", "api");
const SCRIPT = path.join(REPO_ROOT, "scripts", "test-db.sh");
const CANARY = "CANARY" + "-not-a-real-password";
const STUB_PORT = 49777;
const STUB_LIFE_MS = 40000;
const RUN_LIMIT_MS = 30000;
const TEST_LIMIT_MS = 60000;

const REAL_TOOLS = ["bash", "cat", "cut", "dirname", "grep", "head", "mkdir", "mktemp", "od", "rm", "sed", "sort", "tail", "tee", "timeout", "tr", "wc"];
const toolPaths = new Map(
  REAL_TOOLS.map((tool) => [tool, spawnSync("sh", ["-c", `command -v ${tool}`], { encoding: "utf8", timeout: 10000 }).stdout.trim()])
);

const tap = ({ pass = 3, fail = 0, cancelled = 0, skipped = 0, todo = 0 } = {}) =>
  `TAP version 13\n# tests ${pass + fail}\n# suites 0\n# pass ${pass}\n# fail ${fail}\n# cancelled ${cancelled}\n# skipped ${skipped}\n# todo ${todo}\n# duration_ms 12.5\n`;

// Turned into the source of the stubs with toString(), so it can use nothing but `cfg`.
function stubMain(cfg) {
  const fs = require("fs");
  const argv = process.argv.slice(2);
  const scenario = JSON.parse(fs.readFileSync(cfg.scenarioFile, "utf8"));
  setTimeout(() => process.exit(98), cfg.lifeMs).unref();
  const finish = (code, out, err) => {
    if (out) fs.writeSync(1, out);
    if (err) fs.writeSync(2, err);
    process.exit(code);
  };
  const calls = () =>
    fs.existsSync(cfg.callLog)
      ? fs.readFileSync(cfg.callLog, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line))
      : [];
  const log = (kind, extra) =>
    fs.appendFileSync(
      cfg.callLog,
      JSON.stringify({
        tool: cfg.tool,
        kind,
        argv,
        cwd: process.cwd(),
        path: process.env.PATH,
        pid: process.pid,
        env: {
          MYSQL_ROOT_PASSWORD: process.env.MYSQL_ROOT_PASSWORD,
          MYSQL_PWD: process.env.MYSQL_PWD,
          DATABASE_URL: process.env.DATABASE_URL,
          TEST_DB_ADMIN_URL: process.env.TEST_DB_ADMIN_URL,
          TEST_DB_CONTAINER: process.env.TEST_DB_CONTAINER,
        },
        ...extra,
      }) + "\n"
    );
  const hangHere = (kind) => {
    fs.writeFileSync(`${cfg.dir}/hang-${kind}`, String(process.pid));
    setInterval(() => {}, 1000);
  };

  if (cfg.tool === "date") {
    const counter = `${cfg.dir}/date-count`;
    const count = fs.existsSync(counter) ? Number(fs.readFileSync(counter, "utf8")) : 0;
    fs.writeFileSync(counter, String(count + 1));
    finish(0, `${Math.floor(Date.now() / 1000) + count * (scenario.dateStep || 0)}\n`);
  }
  if (cfg.tool === "sleep") finish(0);

  if (cfg.tool === "npm") {
    log("npm");
    const suite = argv[1] === "test:db" ? scenario.suite || {} : {};
    if (suite.stdout) fs.writeSync(1, suite.stdout);
    if (suite.hang) return hangHere("npm");
    if (suite.stdout === undefined) fs.writeSync(1, cfg.greenTap);
    finish(suite.exit || 0);
  }

  const [first, second] = argv;
  let kind = first;
  if (first === "volume") kind = `volume-${second}`;
  if (first === "exec") kind = argv.includes("mysqladmin") ? "ping" : argv.includes("mysql") ? "grant" : "exec";
  const stdin = kind === "grant" ? fs.readFileSync(0, "utf8") : undefined;
  const before = calls();
  log(kind, stdin === undefined ? {} : { stdin });

  if ((scenario.hang || {})[kind]) return hangHere(kind);
  const slowMs = (scenario.slow || {})[kind];
  if (slowMs) {
    fs.writeFileSync(`${cfg.dir}/hang-${kind}`, String(process.pid));
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, slowMs);
  }
  const forced = (scenario.fail || {})[kind];
  if (forced) finish(forced.code === undefined ? 1 : forced.code, "", forced.err || "stub docker: forced failure\n");

  const name = argv[argv.length - 1];
  switch (kind) {
    case "info":
      return finish(0, "Server Version: stub\n");
    case "ps":
      return finish(0, ["CONTAINER ID   IMAGE", ...(scenario.leftovers || [])].join("\n") + "\n");
    case "volume-create":
      return finish(0, `${name}\n`);
    case "run":
      return finish(0, "0123456789ab\n");
    case "ping": {
      const pings = before.filter((c) => c.kind === "ping").length;
      const failing = scenario.pingFailures === "always" || pings < (scenario.pingFailures || 0);
      return failing ? finish(1, "", "mysqladmin: connect to server at '127.0.0.1' failed\n") : finish(0, "mysqld is alive\n");
    }
    case "grant":
      return finish(0);
    case "port":
      return finish(0, scenario.port === undefined ? `3306/tcp -> 127.0.0.1:${cfg.stubPort}\n` : scenario.port);
    case "logs":
      return finish(0, "stub mysqld log line\n");
    case "rm":
      return before.some((c) => c.kind === "run") ? finish(0, `${name}\n`) : finish(1, "", `Error: No such container: ${name}\n`);
    case "volume-rm":
      return before.some((c) => c.kind === "volume-create")
        ? finish(0, `${name}\n`)
        : finish(1, "", `Error response from daemon: get ${name}: no such volume\n`);
    default:
      return finish(99, "", `stub docker: unknown call: ${argv.join(" ")}\n`);
  }
}

function newWorld(t, scenario = {}, { withNode = true } = {}) {
  for (const [tool, where] of toolPaths) assert.ok(where.startsWith("/"), `${tool} must exist on this box to run these tests`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-test-db-script-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.ok(!dir.startsWith(`${REPO_ROOT}${path.sep}`), `temp files must not land in the repo: ${dir}`);

  const root = path.join(dir, "root");
  const bin = path.join(dir, "bin");
  const home = path.join(dir, "home");
  const elsewhere = path.join(dir, "elsewhere");
  for (const d of [path.join(root, "scripts"), bin, home, elsewhere]) fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(SCRIPT, path.join(root, "scripts", "test-db.sh"));
  fs.chmodSync(path.join(root, "scripts", "test-db.sh"), 0o755);
  fs.writeFileSync(path.join(root, "scripts", "contract.sh"), `#!${process.execPath}\nprocess.stdout.write("14 passed, 0 failed\\n");\n`, { mode: 0o755 });

  const scenarioFile = path.join(dir, "scenario.json");
  const callLog = path.join(dir, "calls.jsonl");
  const write = (next) => fs.writeFileSync(scenarioFile, JSON.stringify(next));
  write(scenario);
  for (const tool of ["docker", "npm", "date", "sleep"]) {
    const cfg = { tool, scenarioFile, callLog, dir, stubPort: STUB_PORT, lifeMs: STUB_LIFE_MS, greenTap: tap() };
    fs.writeFileSync(path.join(bin, tool), `#!${process.execPath}\n(${stubMain.toString()})(${JSON.stringify(cfg)});\n`, { mode: 0o755 });
  }
  for (const [tool, where] of toolPaths) fs.symlinkSync(where, path.join(bin, tool));
  if (withNode) fs.symlinkSync(process.execPath, path.join(bin, "node"));

  const baseEnv = { PATH: bin, HOME: home };
  const calls = () =>
    fs.existsSync(callLog)
      ? fs.readFileSync(callLog, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line))
      : [];
  const docker = () => calls().filter((c) => c.tool === "docker");
  const start = (args = [], extraEnv = {}) => {
    const child = spawn(path.join(root, "scripts", "test-db.sh"), args, {
      cwd: elsewhere,
      env: { ...baseEnv, ...extraEnv },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: RUN_LIMIT_MS,
      killSignal: "SIGKILL",
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (part) => (stdout += part));
    child.stderr.on("data", (part) => (stderr += part));
    // After exit, stop waiting for the pipes soon: something still holding them mustn't hang the test.
    const done = new Promise((resolve) => {
      let code;
      let signal;
      const finish = () => {
        const lines = stdout.split("\n").filter(Boolean);
        resolve({ code, signal, stdout, stderr, lines, last: lines[lines.length - 1] || "" });
      };
      child.once("exit", (c, s) => {
        code = c;
        signal = s;
        setTimeout(finish, 3000).unref();
      });
      child.once("close", () => finish());
    });
    t.after(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    });
    return { child, done };
  };
  return {
    dir,
    root,
    bin,
    home,
    calls,
    docker,
    npm: () => calls().filter((c) => c.tool === "npm"),
    kinds: () => docker().map((c) => c.kind),
    start,
    run: (args, extraEnv) => start(args, extraEnv).done,
    logFile: () => path.join(root, ".agent", "logs", "test-db-db.log"),
    runName() {
      const created = docker().find((c) => c.kind === "volume-create");
      assert.ok(created, "no `volume create` was recorded");
      return created.argv[created.argv.length - 1];
    },
    async waitForHang(kind) {
      const marker = path.join(dir, `hang-${kind}`);
      const deadline = Date.now() + 15000;
      while (!fs.existsSync(marker)) {
        assert.ok(Date.now() < deadline, `the stub never reached ${kind}`);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return Number(fs.readFileSync(marker, "utf8"));
    },
  };
}

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return false;
  }
};

// Both names removed, the container first, and after anything that could still be using them.
function assertRemoved(world) {
  const name = world.runName();
  const calls = world.calls();
  const at = (shape) => calls.map((c) => JSON.stringify(c.argv)).lastIndexOf(JSON.stringify(shape));
  const rm = at(["rm", "-f", "-v", name]);
  const volume = at(["volume", "rm", name]);
  assert.ok(rm >= 0, `the container wasn't removed: ${world.kinds()}`);
  assert.ok(volume > rm, `the volume wasn't removed after the container: ${world.kinds()}`);
  const created = calls.findIndex((c) => c.kind === "run");
  if (created >= 0) assert.ok(rm > created, "removal must come after run");
}

// The plan's allow-list, argument for argument. Anything else fails, including an added flag.
function allowedShapes(run) {
  return [
    ["info"],
    ["ps", "-a", "--filter", "label=gc.test-db=1"],
    ["volume", "create", "--label", "gc.test-db=1", "--label", `gc.test-db.run=${run}`, run],
    [
      "run", "-d", "--name", run, "--label", "gc.test-db=1", "--label", `gc.test-db.run=${run}`,
      "-p", "127.0.0.1::3306", "--memory=1g", "--mount", `type=volume,src=${run},dst=/var/lib/mysql`,
      "-e", "MYSQL_ROOT_PASSWORD", "-e", "MYSQL_DATABASE=gc",
      "mysql:8.4", "--performance-schema=OFF", "--skip-log-bin",
    ],
    ["port", run],
    ["exec", "-e", "MYSQL_PWD", run, "mysqladmin", "--protocol=tcp", "-h127.0.0.1", "-uroot", "ping"],
    ["exec", "-i", "-e", "MYSQL_PWD", run, "mysql", "--protocol=tcp", "-h127.0.0.1", "-uroot"],
    ["logs", "--tail", "20", run],
    ["rm", "-f", "-v", run],
    ["volume", "rm", run],
  ].map((shape) => JSON.stringify(shape));
}

function assertDockerCallsAllowed(world) {
  const calls = world.docker();
  assert.ok(calls.length > 0, "no docker call was recorded, so the stub wasn't used");
  const run = calls.some((c) => c.kind === "volume-create") ? world.runName() : null;
  const allowed = run ? allowedShapes(run) : allowedShapes("no-run-yet");
  for (const call of calls) {
    assert.ok(allowed.includes(JSON.stringify(call.argv)), `docker call not on the allowed list: ${JSON.stringify(call.argv)}`);
    if (call.argv[0] === "rm" || (call.argv[0] === "volume" && call.argv[1] === "rm")) {
      assert.strictEqual(call.argv[call.argv.length - 1], run, "every rm names $RUN");
    }
    const flag = call.argv.indexOf("-p");
    if (flag >= 0) assert.ok(call.argv[flag + 1].startsWith("127.0.0.1:"), `-p must start 127.0.0.1: ${call.argv[flag + 1]}`);
  }
}

test("the harness: docker on this PATH is only ever the stub, and the PATH is one temp directory", (t) => {
  const world = newWorld(t);
  assert.ok(!REAL_TOOLS.includes("docker"));
  assert.ok(!fs.lstatSync(path.join(world.bin, "docker")).isSymbolicLink(), "docker must be a stub file");
  assert.ok(fs.readFileSync(path.join(world.bin, "docker"), "utf8").startsWith(`#!${process.execPath}\n`));
  const found = spawnSync(path.join(world.bin, "bash"), ["-c", "command -v docker; docker volume-is-not-a-real-kind"], {
    env: { PATH: world.bin, HOME: world.home },
    encoding: "utf8",
    timeout: RUN_LIMIT_MS,
  });
  assert.strictEqual(found.stdout.trim(), path.join(world.bin, "docker"));
  assert.strictEqual(found.status, 99, "the stub refuses a call it doesn't know");
  assert.deepStrictEqual(world.kinds(), ["volume-is-not-a-real-kind"], "the stub logged the call");
});

test("the script in the repo is executable", () => {
  assert.ok(fs.existsSync(SCRIPT), "scripts/test-db.sh must exist (plan.md A3)");
  assert.ok(fs.statSync(SCRIPT).mode & 0o100, "scripts/test-db.sh must be executable");
});

describe("arguments", { concurrency: 4 }, () => {
  for (const args of [["--skip"], ["x"], [""], ["a", "b"]]) {
    test(`${JSON.stringify(args)} exits 2 and touches nothing`, { timeout: TEST_LIMIT_MS }, async (t) => {
      const world = newWorld(t);
      const { code, stdout } = await world.run(args);
      assert.strictEqual(code, 2, stdout);
      assert.deepStrictEqual(world.calls(), [], "not one docker or npm call");
    });
  }
});

describe("Docker isn't available", { concurrency: 4 }, () => {
  const denied = "permission denied while trying to connect to the Docker daemon socket\nsecond line of the error\n";

  test("exit 3, the exact message and the error's first line, and no `run`", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { fail: { info: { code: 1, err: denied } } });
    const { code, stdout, lines } = await world.run();
    assert.strictEqual(code, 3, stdout);
    assert.ok(lines.includes("test-db: FAIL: Docker isn't available. Nothing was tested."), stdout);
    assert.ok(lines.includes("permission denied while trying to connect to the Docker daemon socket"), stdout);
    assert.ok(!stdout.includes("second line of the error"), "only the first line of the error");
    assert.deepStrictEqual(world.kinds(), ["info"], "nothing beyond `docker info`");
    assert.deepStrictEqual(world.npm(), [], "no suite runs");
  });

  test("no variable turns it into a skip", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { fail: { info: { code: 1, err: denied } } });
    const skips = {};
    for (const name of ["SKIP", "SKIP_DB", "SKIP_TEST_DB", "TEST_DB_SKIP", "GC_SKIP_DB", "NO_DOCKER", "CI"]) skips[name] = "1";
    const { code } = await world.run([], skips);
    assert.strictEqual(code, 3);
    const code2 = fs.readFileSync(SCRIPT, "utf8").split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");
    assert.ok(!/\$\{?[A-Z_]*SKIP/i.test(code2), "the script reads no skip variable");
  });

  test("docker missing altogether is exit 3 too", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    fs.rmSync(path.join(world.bin, "docker"));
    const { code, stdout } = await world.run();
    assert.strictEqual(code, 3, stdout);
    assert.ok(stdout.includes("test-db: FAIL: Docker isn't available. Nothing was tested."));
  });
});

describe("a green run", { concurrency: 4 }, () => {
  test("exit 0, last line `test-db: PASS db=<n>`, the log written, and both names removed last", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    const { code, stdout, last } = await world.run();
    assert.strictEqual(code, 0, stdout);
    assert.match(last, /^test-db: PASS db=3( [a-z]+=\d+)*$/);
    assert.match(world.runName(), /^gc-test-db-\d+-[0-9a-f]{8}$/);
    assertRemoved(world);
    assertDockerCallsAllowed(world);
    assert.ok(fs.readFileSync(world.logFile(), "utf8").includes("# pass 3"), "the step's output is in .agent/logs/test-db-db.log");
    assert.ok(stdout.includes("# pass 3"), "and on stdout, as tee would");
  });

  test("the order: info, leftovers, volume, run, ready, port, grants, the suite, then removal", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    await world.run();
    const seen = world.calls().map((c) => c.kind);
    const first = (kind) => seen.indexOf(kind);
    assert.deepStrictEqual(seen.slice(0, 7), ["info", "ps", "volume-create", "run", "ping", "port", "grant"]);
    assert.ok(first("npm") > first("grant"));
    assert.ok(first("rm") > seen.lastIndexOf("npm"));
    assert.strictEqual(seen.filter((k) => k === "run").length, 1);
  });

  test("the container: image, memory, loopback port, named volume, password by name, server args, labels", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    await world.run();
    const run = world.runName();
    const { argv } = world.docker().find((c) => c.kind === "run");
    const after = (flag) => argv[argv.indexOf(flag) + 1];
    assert.strictEqual(after("--name"), run);
    assert.strictEqual(after("-p"), "127.0.0.1::3306");
    assert.ok(argv.includes("--memory=1g"));
    assert.strictEqual(after("--mount"), `type=volume,src=${run},dst=/var/lib/mysql`);
    assert.ok(argv.includes("MYSQL_ROOT_PASSWORD"), "by name");
    assert.ok(argv.includes("MYSQL_DATABASE=gc"));
    assert.ok(argv.includes("gc.test-db=1"));
    assert.ok(argv.includes(`gc.test-db.run=${run}`));
    const image = argv.indexOf("mysql:8.4");
    assert.ok(image > 0, "mysql:8.4");
    assert.deepStrictEqual(argv.slice(image + 1), ["--performance-schema=OFF", "--skip-log-bin"]);
    const volume = world.docker().find((c) => c.kind === "volume-create").argv;
    assert.ok(volume.includes("gc.test-db=1") && volume.includes(`gc.test-db.run=${run}`), "the volume has both labels");
  });

  test("what the suite is given: gc_api and root URLs on the published port, the container, and the repo root as cwd", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    await world.run();
    const [npm] = world.npm();
    assert.deepStrictEqual(npm.argv, ["run", "test:db", "-w", "gc-api"]);
    assert.strictEqual(fs.realpathSync(npm.cwd), fs.realpathSync(world.root), "the root comes from BASH_SOURCE, not the caller's cwd");
    assert.match(npm.env.DATABASE_URL, new RegExp(`^mysql://gc_api:[0-9a-f]{32}@127\\.0\\.0\\.1:${STUB_PORT}/gc$`));
    assert.match(npm.env.TEST_DB_ADMIN_URL, new RegExp(`^mysql://root:[0-9a-f]{32}@127\\.0\\.0\\.1:${STUB_PORT}/gc$`));
    assert.strictEqual(npm.env.TEST_DB_CONTAINER, world.runName());
    assert.strictEqual(npm.env.MYSQL_ROOT_PASSWORD, undefined, "the suite gets URLs, not a loose password");
    assert.strictEqual(npm.env.MYSQL_PWD, undefined);
  });

  test("gc_api gets design.md's exact grants on gc.*, on stdin", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    await world.run();
    const grant = world.docker().find((c) => c.kind === "grant");
    const password = new URL(world.npm()[0].env.DATABASE_URL).password;
    assert.strictEqual(
      grant.stdin,
      `CREATE USER 'gc_api'@'%' IDENTIFIED BY '${password}';\n` +
        "GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON gc.* TO 'gc_api'@'%';\n"
    );
    assert.ok(grant.argv.includes("-i"));
  });

  test("two runs share no name and no password", { timeout: TEST_LIMIT_MS }, async (t) => {
    const a = newWorld(t);
    const b = newWorld(t);
    await a.run();
    await b.run();
    assert.notStrictEqual(a.runName(), b.runName());
    assert.notStrictEqual(a.npm()[0].env.DATABASE_URL, b.npm()[0].env.DATABASE_URL);
    assert.notStrictEqual(a.npm()[0].env.TEST_DB_ADMIN_URL, b.npm()[0].env.TEST_DB_ADMIN_URL);
  });

  test("a suite with more than one digit reports its real count", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { suite: { stdout: tap({ pass: 41 }) } });
    const { code, last } = await world.run();
    assert.strictEqual(code, 0);
    assert.match(last, /^test-db: PASS db=41( [a-z]+=\d+)*$/);
  });
});

describe("a suite that isn't green fails, and still cleans up", { concurrency: 4 }, () => {
  const cases = [
    ["a failing test, exit 1", { stdout: tap({ pass: 2, fail: 1 }), exit: 1 }],
    ["exit 1 with a clean summary", { stdout: tap(), exit: 1 }],
    ["# pass 0 and exit 0: an empty directory", { stdout: tap({ pass: 0 }) }],
    ["# skipped 1 and exit 0", { stdout: tap({ skipped: 1 }) }],
    ["# todo 1 and exit 0", { stdout: tap({ todo: 1 }) }],
    ["# cancelled 1 and exit 0", { stdout: tap({ cancelled: 1 }) }],
    ["# fail 1 and exit 0", { stdout: tap({ fail: 1 }) }],
    ["exit 0 with no output at all", { stdout: "" }],
    ["exit 0 with no TAP summary", { stdout: "ok 1 - something\n" }],
    ["# pass only, with no other summary line", { stdout: "# pass 3\n" }],
    ["a clean summary, then a second one that fails", { stdout: tap() + tap({ pass: 1, fail: 1 }) }],
  ];
  for (const [name, suite] of cases) {
    test(name, { timeout: TEST_LIMIT_MS }, async (t) => {
      const world = newWorld(t, { suite });
      const { code, stdout, last } = await world.run();
      assert.notStrictEqual(code, 0, stdout);
      assert.match(last, /^test-db: FAIL db\b.*\(logs: \.agent\/logs\/test-db-\*\.log\)$/);
      assert.ok(!stdout.includes("test-db: PASS"), stdout);
      assertRemoved(world);
      assertDockerCallsAllowed(world);
    });
  }
});

describe("signals", { concurrency: 4 }, () => {
  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) {
    test(`${signal} mid-suite removes both, stops the suite, and doesn't read as success`, { timeout: TEST_LIMIT_MS }, async (t) => {
      const world = newWorld(t, { suite: { stdout: "partial output\n", hang: true } });
      const { child, done } = world.start();
      const suitePid = await world.waitForHang("npm");
      const sent = Date.now();
      child.kill(signal);
      const { code, last, stdout } = await done;
      assert.ok(Date.now() - sent < 15000, "the trap must not wait for the suite");
      assert.ok(code !== 0 && code !== null, `exit ${code}: ${stdout}`);
      assert.ok(!stdout.includes("test-db: PASS"));
      assert.match(last, /^test-db: FAIL /);
      assertRemoved(world);
      assertDockerCallsAllowed(world);
      assert.ok(!isAlive(suitePid), "the suite must not outlive the script");
    });
  }

  for (const kind of ["ping", "run"]) {
    test(`SIGTERM while \`${kind}\` is stuck removes both at once`, { timeout: TEST_LIMIT_MS }, async (t) => {
      const world = newWorld(t, { hang: { [kind]: true } });
      const { child, done } = world.start();
      const pid = await world.waitForHang(kind);
      const sent = Date.now();
      child.kill("SIGTERM");
      const { code } = await done;
      assert.ok(Date.now() - sent < 8000, "the trap must not wait for the stuck call");
      assert.ok(code !== 0 && code !== null);
      assertRemoved(world);
      assert.deepStrictEqual(world.npm(), [], "no suite runs");
      assert.ok(!isAlive(pid), "the stuck call must not outlive the script");
    });
  }

  // A signal held until a foreground command returns 0 reaches the trap with $? = 0. It still isn't a pass.
  test("SIGTERM during a foreground call that then succeeds still exits non-zero", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { slow: { port: 1500 } });
    const { child, done } = world.start();
    await world.waitForHang("port");
    child.kill("SIGTERM");
    const { code, stdout, last } = await done;
    assert.ok(code !== 0 && code !== null, `exit ${code}: ${stdout}`);
    assert.match(last, /^test-db: FAIL /);
    assert.deepStrictEqual(world.npm(), [], "no suite runs after the signal");
    assertRemoved(world);
  });

  test("stdout closing mid-suite doesn't stop cleanup: only SIGKILL can", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { suite: { stdout: "partial output\n", hang: true } });
    const { child, done } = world.start();
    await world.waitForHang("npm");
    child.stdout.destroy();
    child.kill("SIGTERM");
    const { code } = await done;
    assert.ok(code !== 0 && code !== null);
    assertRemoved(world);
  });
});

describe("Docker failing part way", { concurrency: 4 }, () => {
  test("MySQL never ready: `logs --tail 20`, then a failure, no suite, and both removed", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { pingFailures: "always", dateStep: 61 });
    const { code, stdout, last } = await world.run();
    assert.notStrictEqual(code, 0, stdout);
    assert.ok(stdout.includes("stub mysqld log line"), "prints the container's last log lines");
    const logs = world.docker().find((c) => c.kind === "logs");
    assert.deepStrictEqual(logs && logs.argv, ["logs", "--tail", "20", world.runName()]);
    assert.deepStrictEqual(world.npm(), []);
    assert.match(last, /^test-db: FAIL /);
    assertRemoved(world);
    assertDockerCallsAllowed(world);
  });

  test("readiness polls until MySQL answers over TCP, with the password by name", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { pingFailures: 3 });
    const { code, stdout } = await world.run();
    assert.strictEqual(code, 0, stdout);
    const pings = world.docker().filter((c) => c.kind === "ping");
    assert.strictEqual(pings.length, 4);
    const rootPw = world.docker().find((c) => c.kind === "run").env.MYSQL_ROOT_PASSWORD;
    for (const ping of pings) {
      assert.ok(ping.argv.includes("--protocol=tcp"));
      assert.strictEqual(ping.env.MYSQL_PWD, rootPw);
    }
  });

  test("`volume create` failing: no `run`, and non-zero", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { fail: { "volume-create": {} } });
    const { code, last } = await world.run();
    assert.notStrictEqual(code, 0);
    assert.ok(!world.kinds().includes("run"));
    assert.match(last, /^test-db: FAIL /, "never-created names aren't a cleanup failure");
    assert.ok(!last.includes("cleanup"));
  });

  test("`run` failing: no suite, and both still removed", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { fail: { run: {} } });
    const { code, last } = await world.run();
    assert.notStrictEqual(code, 0);
    assert.deepStrictEqual(world.npm(), []);
    assert.match(last, /^test-db: FAIL /);
    assertRemoved(world);
  });

  test("a port not on 127.0.0.1 is refused before any test runs", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { port: `3306/tcp -> 0.0.0.0:${STUB_PORT}\n` });
    const { code } = await world.run();
    assert.notStrictEqual(code, 0);
    assert.deepStrictEqual(world.npm(), []);
    assertRemoved(world);
  });

  test("grants failing: no suite, and both removed", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { fail: { grant: {} } });
    const { code } = await world.run();
    assert.notStrictEqual(code, 0);
    assert.deepStrictEqual(world.npm(), []);
    assertRemoved(world);
  });

  const left = "Error response from daemon: removal of it is already in progress\n";
  for (const [kind, label] of [["rm", "container"], ["volume-rm", "volume"]]) {
    test(`the ${label} can't be removed: non-zero though the tests passed, and it names what's left`, { timeout: TEST_LIMIT_MS }, async (t) => {
      const world = newWorld(t, { fail: { [kind]: { code: 1, err: left } } });
      const { code, stdout, last } = await world.run();
      assert.notStrictEqual(code, 0, stdout);
      assert.ok(stdout.includes(`${label} ${world.runName()}`), `says which name is left: ${stdout}`);
      assert.ok(!stdout.includes("test-db: PASS"), "and not a PASS line");
      assert.match(last, /^test-db: FAIL /);
    });
  }
});

describe("the allow-list and the passwords", { concurrency: 4 }, () => {
  test("another run's leftovers are reported and never touched", { timeout: TEST_LIMIT_MS }, async (t) => {
    const other = "gc-test-db-1-deadbeef";
    const world = newWorld(t, { leftovers: [`abc123   mysql:8.4   ${other}`] });
    const { code, stdout } = await world.run();
    assert.strictEqual(code, 0, stdout);
    assert.ok(stdout.includes(other), "warns about it");
    for (const call of world.docker()) assert.ok(!call.argv.join(" ").includes(other), `touched by: ${call.argv.join(" ")}`);
    assertDockerCallsAllowed(world);
  });

  test("the generated passwords are in no argv, no output and no log, and do reach where they should", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    const { stdout, stderr, code } = await world.run();
    assert.strictEqual(code, 0, stdout);
    const rootPw = world.docker().find((c) => c.kind === "run").env.MYSQL_ROOT_PASSWORD;
    const apiPw = new URL(world.npm()[0].env.DATABASE_URL).password;
    assert.match(rootPw, /^[0-9a-f]{32}$/);
    assert.match(apiPw, /^[0-9a-f]{32}$/);
    assert.notStrictEqual(rootPw, apiPw);
    assert.strictEqual(new URL(world.npm()[0].env.TEST_DB_ADMIN_URL).password, rootPw);
    assert.strictEqual(world.docker().find((c) => c.kind === "grant").env.MYSQL_PWD, rootPw);
    const log = fs.readFileSync(world.logFile(), "utf8");
    for (const secret of [rootPw, apiPw]) {
      for (const call of world.calls()) assert.ok(!call.argv.join(" ").includes(secret), `password on a command line: ${call.kind}`);
      assert.ok(!stdout.includes(secret) && !stderr.includes(secret) && !log.includes(secret), "password printed");
    }
  });

  test("a canary already in the environment is neither used nor put on a command line", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    const { code, stdout, stderr } = await world.run([], {
      MYSQL_ROOT_PASSWORD: CANARY,
      MYSQL_PWD: CANARY,
      DATABASE_URL: `mysql://gc_api:${CANARY}@127.0.0.1:3306/gc`,
      TEST_DB_ADMIN_URL: `mysql://root:${CANARY}@127.0.0.1:3306/gc`,
    });
    assert.strictEqual(code, 0, stdout);
    for (const call of world.calls()) assert.ok(!call.argv.join(" ").includes(CANARY), `canary in argv: ${call.kind}`);
    assert.ok(!stdout.includes(CANARY) && !stderr.includes(CANARY));
    assert.notStrictEqual(world.docker().find((c) => c.kind === "run").env.MYSQL_ROOT_PASSWORD, CANARY, "generated per run");
    assert.ok(!world.npm()[0].env.DATABASE_URL.includes(CANARY), "DATABASE_URL is this run's");
    assert.ok(!world.npm()[0].env.TEST_DB_ADMIN_URL.includes(CANARY), "and so is the admin URL");
  });

  test("the text of the script holds nothing the plan forbids", () => {
    const text = fs.readFileSync(SCRIPT, "utf8");
    const code = text.split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");
    for (const banned of [/\bprune\b/, /--privileged/, /--network/, /docker\.sock/, /type=bind/, /--volume\b/, /\bdocker stop\b/, /\bxargs\b/, /0\.0\.0\.0/, /\bsource\b/, /\.env\b/]) {
      assert.ok(!banned.test(code), `banned in scripts/test-db.sh: ${banned}`);
    }
    const trap = code.indexOf("trap cleanup EXIT INT TERM HUP");
    assert.ok(trap >= 0, "the trap, as the plan writes it");
    assert.ok(trap < code.indexOf("docker volume create"), "installed before anything is created");
  });
});

describe("the environment", { concurrency: 4 }, () => {
  test("node on PATH: PATH is left alone", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    await world.run();
    assert.strictEqual(world.npm()[0].path, world.bin);
  });

  test("node not on PATH: the mise shims go first", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, {}, { withNode: false });
    const { code, stdout } = await world.run();
    assert.strictEqual(code, 0, stdout);
    assert.strictEqual(world.npm()[0].path, `${path.join(world.home, ".local", "share", "mise", "shims")}:${world.bin}`);
  });

  test("a scratch root's .agent/logs is created, and nothing lands outside the temp root", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    await world.run();
    assert.ok(fs.existsSync(world.logFile()));
    assert.deepStrictEqual(fs.readdirSync(path.join(world.dir, "elsewhere")), [], "nothing in the caller's cwd");
  });
});

describe("test/support and test/db", { concurrency: 4 }, () => {
  const nodeEval = (code, env = {}) =>
    spawnSync(process.execPath, ["-e", code], { cwd: API_ROOT, env, encoding: "utf8", timeout: RUN_LIMIT_MS });

  test("freshDatabase throws, naming the variable, if a variable is missing", () => {
    const code = `require("./test/support/db.js").freshDatabase().then(
      () => { process.stdout.write("connected"); process.exit(0); },
      (err) => { process.stdout.write(err.message); process.exit(7); })`;
    const url = `mysql://gc_api:${CANARY}@127.0.0.1:1/gc`;
    for (const [env, named] of [
      [{}, /DATABASE_URL and TEST_DB_ADMIN_URL/],
      [{ DATABASE_URL: url }, /TEST_DB_ADMIN_URL/],
      [{ TEST_DB_ADMIN_URL: url }, /DATABASE_URL/],
    ]) {
      const out = nodeEval(code, env);
      assert.strictEqual(out.status, 7, out.stdout + out.stderr);
      assert.match(out.stdout, named);
      assert.match(out.stdout, /test-db\.sh/, "says how to run them");
      assert.ok(!out.stdout.includes(CANARY));
    }
  });

  test("the forwarder binds 127.0.0.1, forwards, keeps credentials, and closes and reopens on one port", { timeout: TEST_LIMIT_MS }, async (t) => {
    const { createForwarder } = require("../support/forwarder.js");
    const echo = net.createServer((socket) => {
      socket.on("error", () => {});
      socket.pipe(socket);
    });
    await new Promise((resolve) => echo.listen(0, "127.0.0.1", resolve));
    t.after(() => echo.close());
    const fwd = await createForwarder(`mysql://gc_api:${CANARY}@127.0.0.1:${echo.address().port}/gc_t_x`);
    t.after(() => fwd.close());

    const talk = (port) =>
      new Promise((resolve, reject) => {
        const socket = net.connect(port, "127.0.0.1");
        socket.once("error", reject);
        socket.once("data", (data) => resolve({ socket, data: data.toString() }));
        socket.write("hallo");
      });

    assert.strictEqual(fwd.address().address, "127.0.0.1");
    const url = new URL(fwd.url);
    assert.strictEqual(url.hostname, "127.0.0.1");
    assert.strictEqual(url.username, "gc_api");
    assert.strictEqual(url.password, CANARY);
    assert.strictEqual(url.pathname, "/gc_t_x");
    assert.strictEqual(Number(url.port), fwd.port);
    assert.notStrictEqual(fwd.port, echo.address().port);

    const live = await talk(fwd.port);
    assert.strictEqual(live.data, "hallo");
    const lost = new Promise((resolve) => live.socket.once("close", resolve));
    const port = fwd.port;

    await fwd.close();
    await lost;
    assert.strictEqual(fwd.address(), null);
    assert.strictEqual(fwd.connections(), 0);
    await assert.rejects(talk(port), { code: "ECONNREFUSED" });

    await fwd.open();
    assert.strictEqual(fwd.port, port);
    const again = await talk(port);
    assert.strictEqual(again.data, "hallo");
    again.socket.destroy();
  });

  // A skipped database suite reads as green, so test/db must fail without a database, and must not try one.
  for (const file of ["schema.test.js", "startup.test.js"]) {
    test(`test/db/${file} fails loudly without DATABASE_URL: nothing passes and nothing skips`, { timeout: TEST_LIMIT_MS }, () => {
      const out = spawnSync(process.execPath, ["--test", "--test-reporter=tap", `test/db/${file}`], {
        cwd: API_ROOT,
        env: {},
        encoding: "utf8",
        timeout: 45000,
      });
      assert.strictEqual(out.signal, null, "bounded by a timeout");
      assert.notStrictEqual(out.status, 0, out.stdout);
      assert.match(out.stdout, /^# pass 0$/m);
      assert.match(out.stdout, /^# skipped 0$/m);
      assert.match(out.stdout, /^# todo 0$/m);
      assert.match(out.stdout, /^# fail [1-9]\d*$/m);
      assert.match(out.stdout, /DATABASE_URL/);
      assert.match(out.stdout, /test-db\.sh/);
    });
  }
});
