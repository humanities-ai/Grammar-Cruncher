"use strict";

// scripts/test-db.sh's two steps added by plan.md A8, on top of A3's (test/unit/test-db-script.test.js, which this
// doesn't change). Runs in `fast`, with no Docker, no MySQL and no network.
//
// CONTRACT FOR scripts/test-db.sh's steps (tests can't be edited once committed)
//   Three steps, in this order, each run even after an earlier one fails, each with its output on stdout and in
//   .agent/logs/test-db-<name>.log at the root:
//     db            npm run test:db -w gc-api            under `timeout … 300`  (A3)
//     differential  npm run test:differential -w gc-api  under `timeout … 240`
//     contract      scripts/contract.sh --target api     under `timeout … 120`, from the root, with DATABASE_URL
//   Evidence: db and differential as A3 (exit 0, `# pass N` with N > 0, and `# fail 0`, `# cancelled 0`,
//   `# skipped 0`, `# todo 0`). contract: exit 0 and a line that is exactly `14 passed, 0 failed`.
//   Last line, green:  `test-db: PASS db=<n> differential=<n> contract=14`
//   Last line, red:    `test-db: FAIL <failed steps, comma-separated, in step order> (logs: .agent/logs/test-db-*.log)`
//   A signal mid-step stops that step, runs no later one, removes the container and volume, and isn't a pass.
//
// Same technique as A3's test: the script is copied into a temp root's scripts/, and run with PATH set to ONE temp
// directory holding stub `docker`, `npm` and `sleep`, a `timeout` that records its arguments and then execs the
// real one, and symlinks to the plain tools the script uses. scripts/contract.sh in the temp root is a stub that
// records its call. No real docker is on that PATH. Stubs stop themselves after STUB_LIFE_MS.
//
// The scenario the stubs read (scenario.json):
//   db, differential   { stdout, exit, hang }   what `npm run test:<name>` does (default: green TAP)
//   contract           { stdout, exit, hang }   what scripts/contract.sh does (default: verify.js's green ending)

const { test, describe } = require("node:test");
const assert = require("node:assert");
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const REPO_ROOT = path.join(__dirname, "..", "..", "..", "..");
const SCRIPT = path.join(REPO_ROOT, "scripts", "test-db.sh");
const STUB_PORT = 49778;
const STUB_LIFE_MS = 40000;
const RUN_LIMIT_MS = 30000;
const TEST_LIMIT_MS = 60000;
const LOGS = "(logs: .agent/logs/test-db-*.log)";

const REAL_TOOLS = [
  "awk", "basename", "bash", "cat", "cut", "date", "dirname", "env", "grep", "head", "ls", "mkdir", "mktemp", "od", "rm",
  "sed", "sh", "sort", "tail", "tee", "tr", "uniq", "wc",
];
const toolPaths = new Map(
  [...REAL_TOOLS, "timeout"].map((tool) => [tool, spawnSync("sh", ["-c", `command -v ${tool}`], { encoding: "utf8", timeout: 10000 }).stdout.trim()])
);

const tap = ({ pass = 3, fail = 0, cancelled = 0, skipped = 0, todo = 0 } = {}) =>
  `TAP version 13\n# tests ${pass + fail}\n# suites 0\n# pass ${pass}\n# fail ${fail}\n# cancelled ${cancelled}\n# skipped ${skipped}\n# todo ${todo}\n# duration_ms 12.5\n`;
const VERIFY_GREEN = "  ok    GET stat\n  ok    GET word\n\n14 passed, 0 failed\n";

// Turned into the stubs' source with toString(), so it can use nothing but `cfg`.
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
  const log = (kind) =>
    fs.appendFileSync(
      cfg.callLog,
      JSON.stringify({
        tool: cfg.tool,
        kind,
        argv,
        cwd: process.cwd(),
        pid: process.pid,
        env: {
          DATABASE_URL: process.env.DATABASE_URL,
          TEST_DB_ADMIN_URL: process.env.TEST_DB_ADMIN_URL,
          TEST_DB_CONTAINER: process.env.TEST_DB_CONTAINER,
        },
      }) + "\n"
    );
  const play = (kind, step, green) => {
    log(kind);
    const s = step || {};
    if (s.stdout !== undefined) fs.writeSync(1, s.stdout);
    if (s.hang) {
      fs.writeFileSync(`${cfg.dir}/hang-${kind}`, String(process.pid));
      setInterval(() => {}, 1000);
      return;
    }
    if (s.stdout === undefined) fs.writeSync(1, green);
    finish(s.exit || 0);
  };

  if (cfg.tool === "sleep") finish(0);
  if (cfg.tool === "npm") {
    const name = String(argv[1] || "").replace(/^test:/, "");
    return play(`npm-${name}`, scenario[name], cfg.greenTap[name] || cfg.greenTap.other);
  }
  if (cfg.tool === "contract") return play("contract", scenario.contract, cfg.verifyGreen);

  // docker: everything succeeds.
  let kind = argv[0];
  if (argv[0] === "volume") kind = `volume-${argv[1]}`;
  if (argv[0] === "exec") kind = argv.includes("mysqladmin") ? "ping" : "grant";
  if (kind === "grant") fs.readFileSync(0, "utf8");
  log(kind);
  const name = argv[argv.length - 1];
  switch (kind) {
    case "ps":
      return finish(0, "CONTAINER ID   IMAGE\n");
    case "port":
      return finish(0, `3306/tcp -> 127.0.0.1:${cfg.stubPort}\n`);
    case "info":
    case "run":
    case "ping":
    case "grant":
    case "logs":
      return finish(0, "\n");
    case "volume-create":
    case "rm":
    case "volume-rm":
      return finish(0, `${name}\n`);
    default:
      return finish(99, "", `stub docker: unknown call: ${argv.join(" ")}\n`);
  }
}

function newWorld(t, scenario = {}) {
  for (const [tool, where] of toolPaths) assert.ok(where.startsWith("/"), `${tool} must exist on this box to run these tests`);
  assert.ok(fs.existsSync(SCRIPT), "scripts/test-db.sh must exist (plan.md A3)");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-test-db-steps-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.ok(!dir.startsWith(`${REPO_ROOT}${path.sep}`), `temp files must not land in the repo: ${dir}`);

  const root = path.join(dir, "root");
  const bin = path.join(dir, "bin");
  const home = path.join(dir, "home");
  const elsewhere = path.join(dir, "elsewhere");
  for (const d of [path.join(root, "scripts"), bin, home, elsewhere]) fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(SCRIPT, path.join(root, "scripts", "test-db.sh"));
  fs.chmodSync(path.join(root, "scripts", "test-db.sh"), 0o755);

  const scenarioFile = path.join(dir, "scenario.json");
  const callLog = path.join(dir, "calls.jsonl");
  const timeoutLog = path.join(dir, "timeout.log");
  fs.writeFileSync(scenarioFile, JSON.stringify(scenario));
  const cfgFor = (tool) => ({
    tool,
    scenarioFile,
    callLog,
    dir,
    stubPort: STUB_PORT,
    lifeMs: STUB_LIFE_MS,
    greenTap: { db: tap({ pass: 3 }), differential: tap({ pass: 5 }), other: tap() },
    verifyGreen: VERIFY_GREEN,
  });
  const stub = (tool) => `#!${process.execPath}\n(${stubMain.toString()})(${JSON.stringify(cfgFor(tool))});\n`;
  for (const tool of ["docker", "npm", "sleep"]) fs.writeFileSync(path.join(bin, tool), stub(tool), { mode: 0o755 });
  fs.writeFileSync(path.join(root, "scripts", "contract.sh"), stub("contract"), { mode: 0o755 });
  // Records one line per call: the arguments, tab-separated. Then becomes the real timeout.
  fs.writeFileSync(
    path.join(bin, "timeout"),
    `#!${toolPaths.get("bash")}\n{ printf 'CALL'; printf '\\t%s' "$@"; printf '\\n'; } >>'${timeoutLog}'\nexec '${toolPaths.get("timeout")}' "$@"\n`,
    { mode: 0o755 }
  );
  for (const tool of REAL_TOOLS) fs.symlinkSync(toolPaths.get(tool), path.join(bin, tool));
  fs.symlinkSync(process.execPath, path.join(bin, "node"));

  const calls = () =>
    fs.existsSync(callLog)
      ? fs.readFileSync(callLog, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line))
      : [];
  const start = () => {
    const child = spawn(path.join(root, "scripts", "test-db.sh"), [], {
      cwd: elsewhere,
      env: { PATH: bin, HOME: home },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: RUN_LIMIT_MS,
      killSignal: "SIGKILL",
    });
    let stdout = "";
    child.stdout.on("data", (part) => (stdout += part));
    child.stderr.on("data", (part) => (stdout += part));
    const done = new Promise((resolve) => {
      let code;
      const finish = () => {
        const lines = stdout.split("\n").filter(Boolean);
        resolve({ code, stdout, lines, last: lines[lines.length - 1] || "" });
      };
      child.once("exit", (c) => {
        code = c;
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
    root,
    calls,
    kinds: () => calls().map((c) => c.kind),
    timeouts: () =>
      fs.existsSync(timeoutLog)
        ? fs.readFileSync(timeoutLog, "utf8").split("\n").filter(Boolean).map((line) => line.split("\t").slice(1))
        : [],
    start,
    run: () => start().done,
    log: (name) => path.join(root, ".agent", "logs", `test-db-${name}.log`),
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

// The container and the volume both removed, after every step that ran.
function assertRemoved(world) {
  const calls = world.calls();
  const run = calls.find((c) => c.kind === "volume-create").argv.slice(-1)[0];
  const rm = calls.findIndex((c) => c.kind === "rm" && c.argv[c.argv.length - 1] === run);
  const volume = calls.findIndex((c) => c.kind === "volume-rm" && c.argv[c.argv.length - 1] === run);
  assert.ok(rm >= 0 && volume > rm, `container then volume removed: ${world.kinds()}`);
  const lastStep = Math.max(...calls.map((c, i) => (/^npm-|^contract$/.test(c.kind) ? i : -1)));
  assert.ok(rm > lastStep, "removal comes after the last step");
}

// timeout's own arguments: [-k D] [-s SIG] [--foreground] DURATION COMMAND...
function splitTimeout(args) {
  let i = 0;
  while (i < args.length && args[i].startsWith("-")) {
    if (["-k", "-s", "--kill-after", "--signal"].includes(args[i])) i += 2;
    else i += 1;
  }
  return { limit: args[i], command: args.slice(i + 1) };
}

function limitFor(world, matches) {
  const found = world.timeouts().map(splitTimeout).filter((c) => matches(c.command));
  assert.strictEqual(found.length, 1, `exactly one timeout call runs it: ${JSON.stringify(world.timeouts())}`);
  return found[0].limit;
}

const isContract = (cmd) => {
  const at = cmd.findIndex((a) => /(^|\/)contract\.sh$/.test(a));
  return at >= 0 && cmd.slice(at + 1).join(" ") === "--target api";
};

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return false;
  }
};

describe("a green run", { concurrency: 4 }, () => {
  test("exit 0 and the last line `test-db: PASS db=<n> differential=<n> contract=14`", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    const { code, last, stdout } = await world.run();
    assert.strictEqual(code, 0, stdout);
    assert.strictEqual(last, "test-db: PASS db=3 differential=5 contract=14");
    assertRemoved(world);
  });

  test("the three steps in order: test:db, test:differential, then contract.sh --target api, then removal", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    await world.run();
    const steps = world.calls().filter((c) => /^npm-|^contract$/.test(c.kind));
    assert.deepStrictEqual(
      steps.map((c) => [c.kind, c.argv]),
      [
        ["npm-db", ["run", "test:db", "-w", "gc-api"]],
        ["npm-differential", ["run", "test:differential", "-w", "gc-api"]],
        ["contract", ["--target", "api"]],
      ]
    );
    assertRemoved(world);
  });

  test("the time limits: test:db 300 s, test:differential 240 s, contract.sh 120 s", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    await world.run();
    const seconds = (limit) => String(limit).replace(/s$/, "");
    assert.strictEqual(seconds(limitFor(world, (cmd) => cmd.includes("test:db"))), "300");
    assert.strictEqual(seconds(limitFor(world, (cmd) => cmd.includes("test:differential"))), "240");
    assert.strictEqual(seconds(limitFor(world, isContract)), "120");
  });

  test("differential gets what test:db gets, contract gets DATABASE_URL, and both run from the root", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    await world.run();
    const by = (kind) => world.calls().find((c) => c.kind === kind);
    const db = by("npm-db");
    assert.match(db.env.DATABASE_URL, new RegExp(`^mysql://gc_api:[0-9a-f]{32}@127\\.0\\.0\\.1:${STUB_PORT}/gc$`));
    const differential = by("npm-differential");
    const contract = by("contract");
    assert.ok(differential && contract, `both ran: ${world.kinds()}`);
    assert.deepStrictEqual(differential.env, db.env, "differential gets DATABASE_URL, TEST_DB_ADMIN_URL and TEST_DB_CONTAINER");
    assert.strictEqual(contract.env.DATABASE_URL, db.env.DATABASE_URL, "contract.sh --target api gets gc_api's DATABASE_URL (P5)");
    for (const step of [differential, contract]) {
      assert.strictEqual(fs.realpathSync(step.cwd), fs.realpathSync(world.root), `${step.kind} runs from the root`);
    }
  });

  test("each step's output is on stdout and in .agent/logs/test-db-<step>.log; the contract log ends `14 passed, 0 failed`", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t);
    const { stdout } = await world.run();
    for (const name of ["differential", "contract"]) assert.ok(fs.existsSync(world.log(name)), `.agent/logs/test-db-${name}.log is written`);
    assert.ok(fs.readFileSync(world.log("differential"), "utf8").includes("# pass 5"), "test-db-differential.log");
    const contractLog = fs.readFileSync(world.log("contract"), "utf8").split("\n").filter(Boolean);
    assert.strictEqual(contractLog[contractLog.length - 1], "14 passed, 0 failed", "test-db-contract.log");
    assert.ok(stdout.includes("# pass 5"), "differential's output on stdout");
    assert.ok(stdout.includes("14 passed, 0 failed"), "contract's output on stdout");
  });
});

describe("differential isn't green", { concurrency: 4 }, () => {
  const cases = [
    ["a failing test, exit 1", { stdout: tap({ pass: 2, fail: 1 }), exit: 1 }],
    ["# pass 0 and exit 0: an empty directory", { stdout: tap({ pass: 0 }) }],
    ["# skipped 1 and exit 0", { stdout: tap({ skipped: 1 }) }],
    ["# todo 1 and exit 0", { stdout: tap({ todo: 1 }) }],
    ["# cancelled 1 and exit 0", { stdout: tap({ cancelled: 1 }) }],
    ["exit 1 with a clean summary", { stdout: tap(), exit: 1 }],
    ["exit 0 with no output", { stdout: "" }],
  ];
  for (const [name, differential] of cases) {
    test(`${name}: FAIL differential, and contract still runs`, { timeout: TEST_LIMIT_MS }, async (t) => {
      const world = newWorld(t, { differential });
      const { code, last, stdout } = await world.run();
      assert.notStrictEqual(code, 0, stdout);
      assert.strictEqual(last, `test-db: FAIL differential ${LOGS}`);
      assert.ok(world.kinds().includes("contract"), "every step runs, even after one fails");
      assertRemoved(world);
    });
  }
});

describe("contract isn't green", { concurrency: 4 }, () => {
  const cases = [
    ["a failed call, exit 1", { stdout: "\n13 passed, 1 failed\n", exit: 1 }],
    ["a failed call, but exit 0", { stdout: "\n13 passed, 1 failed\n" }],
    ["exit 1 with `14 passed, 0 failed`", { stdout: "\n14 passed, 0 failed\n", exit: 1 }],
    ["exit 0 with no output", { stdout: "" }],
    ["exit 0 with `114 passed, 0 failed`", { stdout: "\n114 passed, 0 failed\n" }],
    ["exit 0 with `14 passed, 0 failed` only inside a longer line", { stdout: "\nexpected 14 passed, 0 failed here\n" }],
  ];
  for (const [name, contract] of cases) {
    test(`${name}: FAIL contract`, { timeout: TEST_LIMIT_MS }, async (t) => {
      const world = newWorld(t, { contract });
      const { code, last, stdout } = await world.run();
      assert.notStrictEqual(code, 0, stdout);
      assert.strictEqual(last, `test-db: FAIL contract ${LOGS}`);
      assert.ok(!stdout.includes("test-db: PASS"));
      assertRemoved(world);
    });
  }
});

describe("failures together", { concurrency: 4 }, () => {
  test("db failing: differential and contract still run, and only db is named", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { db: { stdout: tap({ pass: 1, fail: 1 }), exit: 1 } });
    const { code, last } = await world.run();
    assert.notStrictEqual(code, 0);
    assert.strictEqual(last, `test-db: FAIL db ${LOGS}`);
    assert.ok(world.kinds().includes("npm-differential") && world.kinds().includes("contract"), world.kinds().join(" "));
    assertRemoved(world);
  });

  test("all three failing: `FAIL db,differential,contract`", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, {
      db: { stdout: tap({ pass: 0 }) },
      differential: { stdout: tap({ fail: 1 }), exit: 1 },
      contract: { stdout: "\n0 passed, 14 failed\n", exit: 1 },
    });
    const { code, last } = await world.run();
    assert.notStrictEqual(code, 0);
    assert.strictEqual(last, `test-db: FAIL db,differential,contract ${LOGS}`);
    assertRemoved(world);
  });
});

describe("signals", { concurrency: 4 }, () => {
  test("SIGTERM mid-differential: stopped, no contract step, both removed, not a pass", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { differential: { stdout: "partial\n", hang: true } });
    const { child, done } = world.start();
    const pid = await world.waitForHang("npm-differential");
    child.kill("SIGTERM");
    const { code, last, stdout } = await done;
    assert.ok(code !== 0 && code !== null, `exit ${code}: ${stdout}`);
    assert.match(last, /^test-db: FAIL /);
    assert.ok(!world.kinds().includes("contract"), "no step after the signal");
    assertRemoved(world);
    assert.ok(!isAlive(pid), "the suite must not outlive the script");
  });

  test("SIGTERM mid-contract: stopped, both removed, not a pass", { timeout: TEST_LIMIT_MS }, async (t) => {
    const world = newWorld(t, { contract: { stdout: "partial\n", hang: true } });
    const { child, done } = world.start();
    const pid = await world.waitForHang("contract");
    child.kill("SIGTERM");
    const { code, last, stdout } = await done;
    assert.ok(code !== 0 && code !== null, `exit ${code}: ${stdout}`);
    assert.match(last, /^test-db: FAIL /);
    assertRemoved(world);
    assert.ok(!isAlive(pid), "contract.sh must not outlive the script");
  });
});
