// Tests for deploy/vm/gc-update.sh, from docs/specs/vm-deploy/plan.md ("The updater's contract").
//
//   node --test deploy/vm/test/gc-update.test.js
//
// Docker is always stubbed: no socket, MySQL or network. There are no helper files, because
// `node --test <dir>` runs every .js file below that directory, so the harness lives here.
//
// The scenario the stub reads (scenario.json, rewritten by `compose up` and world.setScenario):
//   remote         { "<repo>:<tag>": "<digest>" }    what `imagetools inspect` prints; absent = rc 1
//   moveRemote     { afterReads, remote }            the tag moves once that many reads have happened
//   labels         { "<digest>": "<revision>" }      the revision label; absent = empty
//   health         { "<digest or ref>": "<status>" } container health; absent = none
//   running        { web: ["<ref>", ...], ... }      one ref per container; `up` replaces them
//   localImages    ["<repo> <digest>", ...]          image store; `pull` and `rm` adjust it
//   extraImageRows ["<repo> <digest>", ...]          printed by every `image ls`, whatever it asked
//   fail           { <kind>: true | [nth, ...] | "argv substring" }  force a failure of that kind
//   blockAt        { kind, nth, applyServices }      log the call, apply those services (`up` only),
//                                                    write world.blockMarker, then hang until killed
// Kinds: imagetools buildxVersion ps inspectImage inspectHealth pull imageInspect up imageLs
// imageLsAll imageRm backup. `nth` counts calls of that kind across the whole log, so across ticks.
//
// The call log (world.calls()) is one ordered list across docker and the fake tools. Each entry is
// { tool, kind, argv, envHasCanary, previousDigests, currentDigests, badRevision }, and `up` adds
// `override`: the text of digests.override.yml at that moment. Every world.run() checks violations().

const { test } = require("node:test");
const assert = require("node:assert");
const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const VM_DIR = path.join(__dirname, "..");
const SCRIPT = path.join(VM_DIR, "gc-update.sh");
const REGISTRY = "ghcr.io/humanities-ai";
const SERVICES = ["web", "api", "rules"];
const CANARY = "CANARY" + "-not-a-real-password";

const hex = (algo, text) => crypto.createHash(algo).update(text).digest("hex");
const repoOf = (svc) => `${REGISTRY}/gc-${svc}`;
const perService = (fn) => Object.fromEntries(SERVICES.map((s) => [s, fn(s)]));
// A release is a name; its digests and revision derive from that name, so all are synthetic.
const release = (name) => perService((s) => `sha256:${hex("sha256", `${name}/${s}`)}`);
const refsOf = (name) => perService((s) => `${repoOf(s)}@${release(name)[s]}`);
const revisionOf = (name) => hex("sha1", name);
const digestsFile = (name) => SERVICES.map((s) => `${s} ${release(name)[s]}\n`).join("");
const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Turned into the source of the fake tools with toString(), so it can use nothing but `cfg`.
function stubMain(cfg) {
  const fs = require("fs");
  const path = require("path");
  const crypto = require("crypto");
  const argv = process.argv.slice(2);
  const read = (p) => {
    try {
      return fs.readFileSync(p, "utf8");
    } catch (e) {
      return null;
    }
  };
  const jsonl = (p) => (read(p) || "").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const scenario = JSON.parse(read(cfg.scenarioFile));
  const state = (name) => read(path.join(cfg.stateDir, name));
  const log = (kind, extra) =>
    fs.appendFileSync(
      cfg.callLog,
      JSON.stringify({
        tool: cfg.tool,
        kind,
        argv,
        envHasCanary: Object.values(process.env).some((v) => v.includes(cfg.canary)),
        previousDigests: state("previous.digests"),
        currentDigests: state("current.digests"),
        badRevision: state("bad.revision"),
        ...extra,
      }) + "\n"
    );
  const finish = (status, out, err) => {
    if (out) fs.writeSync(1, out);
    if (err) fs.writeSync(2, err);
    process.exit(status);
  };
  const ordinal = (kind) => jsonl(cfg.callLog).filter((c) => c.kind === kind).length;
  const failing = (kind) => {
    const rule = (scenario.fail || {})[kind];
    if (!rule) return false;
    if (rule === true) return true;
    if (Array.isArray(rule)) return rule.includes(ordinal(kind));
    return argv.join(" ").includes(String(rule));
  };

  if (cfg.tool !== "docker") {
    log(cfg.tool);
    if (failing(cfg.tool)) finish(1, "", "fake tool: forced failure\n");
    if (cfg.tool === "backup") finish(0, "gc-backup: ok kind=pre-update file=/fake/dump.sql.gz bytes=1\n");
    finish(0);
  }

  const registry = cfg.registry.replace(/\./g, "\\.");
  const BY_DIGEST = new RegExp(`^${registry}/gc-(web|api|rules)@sha256:[0-9a-f]{64}$`);
  const BY_TAG = new RegExp(`^${registry}/gc-(web|api|rules):[^:@\\s]+$`);
  const OVERRIDE = path.join(cfg.stateDir, "digests.override.yml");
  const HEALTH = "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}";
  const LABEL = '{{index .Config.Labels "org.opencontainers.image.revision"}}';
  const LS = "{{.Repository}} {{.Digest}}";
  const SERVICE = /^label=com\.docker\.compose\.service=(web|api|rules)$/;
  const GRAMMAR = [
    ["imagetools", ["buildx", "imagetools", "inspect", BY_TAG, "--format", "{{.Manifest.Digest}}"]],
    ["buildxVersion", ["buildx", "version"]],
    ["ps", ["ps", "-a", "--filter", "label=com.docker.compose.project=gc", "--filter", SERVICE, "--format", "{{.ID}}"]],
    ["inspectImage", ["inspect", "--format", "{{.Config.Image}}", /^\S+$/]],
    ["inspectHealth", ["inspect", "--format", HEALTH, /^\S+$/]],
    ["pull", ["pull", "-q", BY_DIGEST]],
    ["imageInspect", ["image", "inspect", "--format", LABEL, BY_DIGEST]],
    ["up", ["compose", "-p", "gc", "-f", cfg.composeFile, "-f", OVERRIDE, "up", "-d", "web", "api", "rules"]],
    ["imageLs", ["image", "ls", "--digests", "--format", LS, /^\S+$/]],
    ["imageLsAll", ["image", "ls", "--digests", "--format", LS]],
    ["imageRm", ["image", "rm", /^\S+@sha256:[0-9a-f]{64}$/]],
  ];
  const matches = (shape) =>
    shape.length === argv.length && shape.every((x, i) => (x instanceof RegExp ? x.test(argv[i]) : x === argv[i]));
  const entry = GRAMMAR.find(([, shape]) => matches(shape));
  const kind = entry ? entry[0] : "unknown";
  const overrideText = kind === "up" ? read(OVERRIDE) : undefined;
  const overrideImages = {};
  for (const svc of kind === "up" ? ["web", "api", "rules"] : []) {
    const m = new RegExp(`^\\s*${svc}:[\\s{]*image:\\s*["']?([^"'\\s}]+)`, "m").exec(overrideText || "");
    if (!m) {
      log("unknown", { reason: `override has no image for ${svc}`, override: overrideText });
      finish(99, "", `stub docker: override has no image for ${svc}\n`);
    }
    overrideImages[svc] = m[1];
  }
  log(kind, kind === "up" ? { override: overrideText } : {});
  if (kind === "unknown") finish(99, "", `stub docker: unknown call: ${argv.join(" ")}\n`);

  const applyUp = (services) => {
    for (const svc of services) scenario.running[svc] = [overrideImages[svc]];
    const tmp = `${cfg.scenarioFile}.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(scenario));
    fs.renameSync(tmp, cfg.scenarioFile);
  };
  const block = scenario.blockAt;
  if (block && block.kind === kind && (block.nth || 1) === ordinal(kind)) {
    if (kind === "up" && block.applyServices) applyUp(block.applyServices);
    fs.writeFileSync(cfg.blockMarker, String(process.pid));
    setInterval(() => {}, 1000);
    return;
  }

  // A container's ID derives from its image, so `up` changes it, as a real recreate does.
  const containers = () =>
    Object.entries(scenario.running).flatMap(([svc, refs]) =>
      refs.map((image, i) => ({
        svc,
        image,
        id: crypto.createHash("sha256").update(`${svc}:${i}:${image}`).digest("hex").slice(0, 12),
      }))
    );
  const container = (id) => {
    const found = containers().find((c) => c.id === id);
    if (!found) finish(1, "", `Error: No such object: ${id}\n`);
    return found;
  };
  const localRows = () => {
    let rows = [...(scenario.localImages || [])];
    for (const e of jsonl(cfg.effectsLog)) {
      const row = e.ref.replace("@", " ");
      rows = rows.filter((r) => r !== row);
      if (e.op === "pull") rows.push(row);
    }
    return rows;
  };
  const isLocal = (ref) => localRows().includes(ref.replace("@", " "));
  const effect = (op, ref) => fs.appendFileSync(cfg.effectsLog, JSON.stringify({ op, ref }) + "\n");
  const lines = (rows) => rows.map((r) => `${r}\n`).join("");
  const refuse = (message) => finish(1, "", `${message}\n`);
  if (failing(kind)) refuse(`ERROR: forced failure of ${kind}`);

  switch (kind) {
    case "imagetools": {
      const move = scenario.moveRemote;
      const moved = move && ordinal(kind) > move.afterReads;
      const remote = moved ? { ...scenario.remote, ...move.remote } : scenario.remote;
      const digest = remote[argv[3]];
      if (digest === undefined) refuse(`ERROR: ${argv[3]}: not found`);
      finish(0, digest); // The real command prints no trailing newline.
      break;
    }
    case "buildxVersion":
      finish(0, "github.com/docker/buildx v0.37.1\n");
      break;
    case "ps": {
      const svc = argv[5].split("=").pop();
      finish(0, lines(containers().filter((c) => c.svc === svc).map((c) => c.id)));
      break;
    }
    case "inspectImage":
      finish(0, `${container(argv[3]).image}\n`);
      break;
    case "inspectHealth": {
      const { image } = container(argv[3]);
      const health = scenario.health || {};
      finish(0, `${health[image.split("@")[1]] || health[image] || "none"}\n`);
      break;
    }
    case "pull":
      effect("pull", argv[2]);
      finish(0, `${argv[2]}\n`);
      break;
    case "imageInspect":
      if (!isLocal(argv[4])) refuse(`Error response from daemon: No such image: ${argv[4]}`);
      finish(0, `${(scenario.labels || {})[argv[4].split("@")[1]] || ""}\n`);
      break;
    case "up":
      applyUp(["web", "api", "rules"]);
      finish(0);
      break;
    case "imageLs":
      finish(0, lines([...localRows().filter((r) => r.startsWith(`${argv[5]} `)), ...(scenario.extraImageRows || [])]));
      break;
    case "imageLsAll":
      finish(0, lines([...localRows(), ...(scenario.extraImageRows || [])]));
      break;
    case "imageRm":
      if (containers().some((c) => c.image === argv[2])) refuse("Error response from daemon: conflict: image is in use");
      if (!isLocal(argv[2])) refuse(`Error response from daemon: No such image: ${argv[2]}`);
      effect("rm", argv[2]);
      finish(0, `Untagged: ${argv[2]}\n`);
      break;
    default:
      finish(99, "", "stub docker: unhandled kind\n");
  }
}

// The checks every run gets (plan.md, "Every run, automatically"). Returns what's wrong, so the
// harness tests can prove each rule fires on a fabricated call.
function violations(calls) {
  const bad = [];
  const FORBIDDEN = ["prune", "down", "stop", "restart", "exec", "system", "network", "--remove-orphans"];
  const BY_DIGEST = /^ghcr\.io\/humanities-ai\/gc-(web|api|rules)@sha256:[0-9a-f]{64}$/;
  for (const { tool, kind, argv, envHasCanary, reason } of calls) {
    const text = argv.join(" ");
    const add = (why) => bad.push(`${why}: ${tool} ${text}`);
    if (envHasCanary) add("credential canary in the environment");
    if (text.includes(CANARY)) add("credential canary on a command line");
    if (["mysql", "zcat", "gunzip"].includes(tool)) add("the updater must never use this tool");
    if (tool === "backup" && !(argv.length === 2 && argv[0] === "--pre-update" && /^[0-9a-f]{7,64}$/.test(argv[1]))) {
      add("bad backup call");
    }
    if (tool !== "docker") continue;
    if (kind === "unknown") add(reason || "unknown docker call");
    if (/tdp-db|mysql/i.test(text)) add("touches tdp-db or mysql");
    for (const word of FORBIDDEN) if (argv.includes(word)) add(`forbidden word ${word}`);
    if (argv[0] === "compose") {
      if (argv[1] !== "-p" || argv[2] !== "gc") add("compose without -p gc");
      if (argv.includes("pull")) add("compose pull");
    }
    if (argv[0] === "pull" && !(argv.length === 3 && argv[1] === "-q" && BY_DIGEST.test(argv[2]))) add("pull not by digest");
    if (argv[0] === "image" && argv[1] === "rm") {
      if (argv.includes("-f") || argv.includes("--force")) add("forced image rm");
      if (!BY_DIGEST.test(argv[argv.length - 1])) add("image rm outside the three repositories");
    }
  }
  return bad;
}

function buildScenario(opts) {
  const remote = {};
  const remoteNames = opts.remote || { main: opts.current || "A" };
  for (const [tag, name] of Object.entries(remoteNames)) {
    for (const svc of SERVICES) remote[`${repoOf(svc)}:${tag}`] = release(name)[svc];
  }
  const runningName = opts.running === undefined ? opts.current : opts.running;
  const running = perService((s) => (runningName ? [refsOf(runningName)[s]] : []));
  const local = [opts.current, opts.previous, runningName].filter(Boolean);
  const names = new Set([...local, ...Object.values(remoteNames), ...(opts.releases || [])]);
  const scenario = { remote, running, labels: {}, health: {}, localImages: [], fail: {} };
  for (const name of names) {
    for (const svc of SERVICES) {
      scenario.labels[release(name)[svc]] = revisionOf(name);
      scenario.health[release(name)[svc]] = "healthy";
    }
  }
  for (const name of new Set(local)) {
    for (const svc of SERVICES) scenario.localImages.push(`${repoOf(svc)} ${release(name)[svc]}`);
  }
  return scenario;
}

// One tick's whole world in a temp dir. opts: current, previous and running (release names; running
// defaults to current), remote ({ tag: name }), releases (more names to seed), tagFile (the text of
// the pin file), scenario (a function that adjusts the scenario before the first run).
function newWorld(t, opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gc-update-"));
  const dir = (name, mode) => {
    const p = path.join(root, name);
    fs.mkdirSync(p, { mode });
    return p;
  };
  const bin = dir("bin");
  const stateDir = dir("state", 0o700);
  const envDir = dir("etc");
  const backupDir = dir("backups");
  const composeFile = path.join(root, "compose.yml");
  const scenarioFile = path.join(root, "scenario.json");
  const callLog = path.join(root, "calls.jsonl");
  const blockMarker = path.join(root, "blocked");
  const backupCmd = path.join(root, "fake-gc-backup");
  const groups = [];
  t.after(() => {
    for (const pid of groups) {
      try {
        process.kill(-pid, "SIGKILL");
      } catch (e) {
        // Already gone.
      }
    }
    fs.rmSync(root, { recursive: true, force: true });
  });

  fs.writeFileSync(composeFile, "services: {}\n");
  // Files neither script may ever read: the canary shows up in a log if one of them does.
  fs.writeFileSync(path.join(envDir, "api.env"), `DATABASE_URL=mysql://gc:${CANARY}@mysql/gc\n`);
  fs.writeFileSync(path.join(envDir, "backup.cnf"), `[client]\npassword=${CANARY}\n`);
  fs.writeFileSync(callLog, "");

  const fake = (file, tool) => {
    const cfg = {
      tool,
      callLog,
      scenarioFile,
      stateDir,
      composeFile,
      blockMarker,
      effectsLog: path.join(root, "effects.jsonl"),
      registry: REGISTRY,
      canary: CANARY,
    };
    fs.writeFileSync(file, `#!${process.execPath}\n(${stubMain.toString()})(${JSON.stringify(cfg)});\n`, { mode: 0o755 });
  };
  for (const tool of ["docker", "mysql", "zcat", "gunzip"]) fake(path.join(bin, tool), tool);
  fake(backupCmd, "backup");

  const pinFile = path.join(envDir, "tag" + ".env");
  const state = (name) => path.join(stateDir, name);
  if (opts.tagFile !== undefined) fs.writeFileSync(pinFile, opts.tagFile);
  if (opts.current) fs.writeFileSync(state("current.digests"), digestsFile(opts.current));
  if (opts.previous) fs.writeFileSync(state("previous.digests"), digestsFile(opts.previous));
  if (opts.badRevision) fs.writeFileSync(state("bad.revision"), `${opts.badRevision}\n`);

  const scenario = buildScenario(opts);
  if (opts.scenario) opts.scenario(scenario);
  fs.writeFileSync(scenarioFile, JSON.stringify(scenario));

  const lockFile = path.join(root, "gc-update.lock");
  const world = {
    root,
    stateDir,
    envDir,
    pinFile,
    lockFile,
    backupCmd,
    composeFile,
    blockMarker,
    state,
    env: (extra = {}) => ({
      PATH: [bin, "/usr/local/bin", "/usr/bin", "/bin"].join(":"),
      HOME: root,
      TMPDIR: root,
      GC_LOCK_FILE: lockFile,
      GC_STATE_DIR: stateDir,
      GC_ENV_DIR: envDir,
      GC_COMPOSE_FILE: composeFile,
      GC_REGISTRY: REGISTRY,
      GC_BACKUP_CMD: backupCmd,
      GC_BACKUP_DIR: backupDir,
      GC_HEALTH_TIMEOUT: "1",
      GC_HEALTH_POLL: "0.1",
      ...extra,
    }),
    calls: () =>
      fs
        .readFileSync(callLog, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l)),
    callsOf: (...kinds) => world.calls().filter((c) => kinds.includes(c.kind)),
    scenario: () => JSON.parse(fs.readFileSync(scenarioFile, "utf8")),
    setScenario: (change) => {
      const next = world.scenario();
      change(next);
      fs.writeFileSync(scenarioFile, JSON.stringify(next));
    },
    // Names, bytes and mtimes in the state dir, and the dir's own mtime, which even a temp file moves.
    stateSnapshot: () => {
      const snap = { "<dir mtime>": fs.statSync(stateDir).mtimeMs };
      for (const name of fs.readdirSync(stateDir).sort()) {
        snap[name] = { bytes: fs.readFileSync(state(name), "utf8"), mtime: fs.statSync(state(name)).mtimeMs };
      }
      return snap;
    },
    // Runs a process in its own group, killed when the test ends. For the lock holder and real kills.
    spawnGroup: (cmd, args = [], options = {}) => {
      const child = spawn(cmd, args, { detached: true, stdio: "ignore", env: world.env(), ...options });
      groups.push(child.pid);
      return child;
    },
    docker: (...args) => spawnSync(path.join(bin, "docker"), args, { env: world.env(), encoding: "utf8" }),
    tool: (name, ...args) => spawnSync(path.join(bin, name), args, { env: world.env(), encoding: "utf8" }),
    run: ({ env } = {}) => {
      assert.ok(fs.existsSync(SCRIPT), "deploy/vm/gc-update.sh does not exist yet");
      const r = spawnSync(SCRIPT, [], { env: world.env(env), cwd: root, encoding: "utf8", timeout: 60000 });
      assert.strictEqual(r.error, undefined, `could not run the script: ${r.error}`);
      const output = r.stdout + r.stderr;
      const result = { status: r.status, output, lines: output.split("\n").filter(Boolean) };
      assert.deepStrictEqual(violations(world.calls()), [], `harness rules broken\n${output}`);
      assert.ok(!output.includes(CANARY), "credential canary in the output");
      return result;
    },
  };
  return world;
}

const expectEvent = (r, event, status) => {
  assert.strictEqual(r.status, status, `expected exit ${status} and ${event}, got ${r.status}:\n${r.output}`);
  assert.match(r.output, new RegExp(`^gc-update: ${event}(\\s|$)`, "m"));
};
const expectNoDeploy = (world) => assert.deepStrictEqual(world.callsOf("pull", "imageInspect", "backup", "up", "imageRm"), []);
const lookups = (world) => world.callsOf("imagetools").map((c) => c.argv[3]).sort();
const lookupsFor = (tag) => SERVICES.map((s) => `${repoOf(s)}:${tag}`).sort();

// --- The harness itself. These pass with no script, so a red U test can't be a broken stub. ------

test("gc-update: harness: the stub answers the contract's calls and exits 99 on anything else", (t) => {
  const w = newWorld(t, { current: "A", remote: { main: "B" } });
  const web = refsOf("B").web;
  const lookup = w.docker("buildx", "imagetools", "inspect", `${repoOf("web")}:main`, "--format", "{{.Manifest.Digest}}");
  assert.strictEqual(lookup.stdout, release("B").web, "the digest has no trailing newline");
  assert.strictEqual(w.docker("buildx", "version").status, 0);
  const ps = ["ps", "-a", "--filter", "label=com.docker.compose.project=gc", "--filter", "label=com.docker.compose.service=web", "--format", "{{.ID}}"];
  const id = w.docker(...ps).stdout.trim();
  assert.match(id, /^[0-9a-f]{12}$/);
  assert.strictEqual(w.docker("inspect", "--format", "{{.Config.Image}}", id).stdout, `${refsOf("A").web}\n`);
  const health = "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}";
  assert.strictEqual(w.docker("inspect", "--format", health, id).stdout, "healthy\n");
  const label = ["image", "inspect", "--format", '{{index .Config.Labels "org.opencontainers.image.revision"}}', web];
  assert.strictEqual(w.docker(...label).status, 1, "an image that was not pulled has no labels");
  assert.strictEqual(w.docker("pull", "-q", web).status, 0);
  assert.strictEqual(w.docker(...label).stdout, `${revisionOf("B")}\n`);
  const ls = ["image", "ls", "--digests", "--format", "{{.Repository}} {{.Digest}}", repoOf("web")];
  assert.ok(w.docker(...ls).stdout.split("\n").includes(`${repoOf("web")} ${release("B").web}`));
  assert.strictEqual(w.docker("image", "rm", refsOf("A").web).status, 1, "an image in use is refused");
  assert.strictEqual(w.docker("image", "rm", web).status, 0);
  assert.ok(!w.docker(...ls).stdout.includes(release("B").web));
  assert.strictEqual(w.docker("system", "prune").status, 99);
  assert.strictEqual(w.calls().at(-1).kind, "unknown");
  assert.strictEqual(w.docker("pull", "-q", `${repoOf("web")}:main`).status, 99, "pull by tag isn't in the contract");
});

test("gc-update: harness: compose up reads the override, changes what's running, and snapshots state", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", releases: ["B"], scenario: (s) => (s.fail.up = [1]) });
  const up = ["compose", "-p", "gc", "-f", w.composeFile, "-f", w.state("digests.override.yml"), "up", "-d", "web", "api", "rules"];
  assert.strictEqual(w.docker(...up).status, 99, "no override file");
  assert.strictEqual(w.calls().at(-1).kind, "unknown");
  const b = refsOf("B");
  const yaml = `services:\n  web:   { image: "${b.web}" }\n  api:   { image: "${b.api}" }\n  rules:\n    image: ${b.rules}\n`;
  fs.writeFileSync(w.state("digests.override.yml"), yaml);
  assert.strictEqual(w.docker(...up).status, 1, "fail.up = [1] fails the first real up only");
  assert.deepStrictEqual(w.scenario().running.web, [refsOf("A").web], "a failed up changes nothing");
  assert.strictEqual(w.docker(...up).status, 0);
  assert.deepStrictEqual(w.scenario().running, perService((s) => [b[s]]));
  const last = w.callsOf("up").at(-1);
  assert.strictEqual(last.override, yaml);
  assert.strictEqual(last.previousDigests, digestsFile("Z"));
  assert.strictEqual(last.currentDigests, digestsFile("A"));
});

test("gc-update: harness: a call can block, and a group kill ends it", async (t) => {
  const w = newWorld(t, {
    current: "A",
    releases: ["B"],
    scenario: (s) => (s.blockAt = { kind: "up", nth: 1, applyServices: ["web"] }),
  });
  const b = refsOf("B");
  fs.writeFileSync(w.state("digests.override.yml"), `services:\n${SERVICES.map((s) => `  ${s}: { image: "${b[s]}" }\n`).join("")}`);
  const up = ["-p", "gc", "-f", w.composeFile, "-f", w.state("digests.override.yml"), "up", "-d", "web", "api", "rules"];
  const child = w.spawnGroup(path.join(w.root, "bin", "docker"), ["compose", ...up]);
  const exited = new Promise((resolve) => child.on("exit", (code, signal) => resolve(signal)));
  for (let i = 0; i < 100 && !fs.existsSync(w.blockMarker); i += 1) await new Promise((r) => setTimeout(r, 50));
  assert.ok(fs.existsSync(w.blockMarker), "the stub wrote its marker");
  assert.strictEqual(w.callsOf("up").length, 1, "the call is logged before it blocks");
  assert.deepStrictEqual(w.scenario().running.web, [b.web], "applyServices applied");
  assert.deepStrictEqual(w.scenario().running.api, [refsOf("A").api], "the others did not");
  process.kill(-child.pid, "SIGKILL");
  assert.strictEqual(await exited, "SIGKILL");
});

test("gc-update: harness: fake backup, the tools that must stay unused, the canary and a moving tag", (t) => {
  const w = newWorld(t, {
    remote: { main: "A" },
    releases: ["B"],
    scenario: (s) => {
      s.fail.backup = [2];
      s.moveRemote = { afterReads: 1, remote: { [`${repoOf("web")}:main`]: release("B").web } };
    },
  });
  assert.match(w.tool("../fake-gc-backup", "--pre-update", "abc1234").stdout, /^gc-backup: ok /);
  assert.strictEqual(w.tool("../fake-gc-backup", "--pre-update", "abc1234").status, 1);
  assert.strictEqual(w.tool("zcat", "x").status, 0);
  assert.deepStrictEqual(w.calls().map((c) => c.tool), ["backup", "backup", "zcat"]);
  const read = ["buildx", "imagetools", "inspect", `${repoOf("web")}:main`, "--format", "{{.Manifest.Digest}}"];
  assert.strictEqual(w.docker(...read).stdout, release("A").web);
  assert.strictEqual(w.docker(...read).stdout, release("B").web);
  spawnSync(path.join(w.root, "bin", "mysql"), [], { env: w.env({ LEAK: CANARY }) });
  assert.strictEqual(w.calls().at(-1).envHasCanary, true);
});

test("gc-update: harness: violations() catches each forbidden call", () => {
  const docker = (...argv) => [{ tool: "docker", kind: "x", argv, envHasCanary: false }];
  const ref = refsOf("A").web;
  const forbidden = [
    docker("image", "prune", "-a"),
    docker("compose", "-p", "gc", "down"),
    docker("stop", "x"),
    docker("restart", "x"),
    docker("exec", "x", "sh"),
    docker("system", "df"),
    docker("network", "ls"),
    docker("compose", "-p", "gc", "pull"),
    docker("compose", "up", "-d"),
    docker("compose", "-p", "other", "up", "-d"),
    docker("compose", "-p", "gc", "up", "-d", "--remove-orphans"),
    docker("ps", "--filter", "label=com.docker.compose.project=tdp-db"),
    docker("run", "mysql:8.4"),
    docker("pull", "-q", `${repoOf("web")}:main`),
    docker("pull", "-q", `ghcr.io/other/ecs@${release("A").web}`),
    docker("image", "rm", "-f", ref),
    docker("image", "rm", "--force", ref),
    docker("image", "rm", `ghcr.io/other/ecs@${release("A").web}`),
    docker("login", CANARY),
    [{ tool: "docker", kind: "unknown", argv: ["whatever"], envHasCanary: false }],
    [{ tool: "docker", kind: "ps", argv: ["ps"], envHasCanary: true }],
    [{ tool: "mysql", kind: "mysql", argv: [], envHasCanary: false }],
    [{ tool: "gunzip", kind: "gunzip", argv: [], envHasCanary: false }],
    [{ tool: "backup", kind: "backup", argv: ["--daily"], envHasCanary: false }],
    [{ tool: "backup", kind: "backup", argv: ["--pre-update", "../x"], envHasCanary: false }],
  ];
  for (const calls of forbidden) assert.notDeepStrictEqual(violations(calls), [], calls[0].argv.join(" "));
  const allowed = [
    ...docker("pull", "-q", ref),
    ...docker("compose", "-p", "gc", "-f", "a", "-f", "b", "up", "-d", "web", "api", "rules"),
    ...docker("image", "rm", ref),
    { tool: "backup", kind: "backup", argv: ["--pre-update", revisionOf("A")], envHasCanary: false },
  ];
  assert.deepStrictEqual(violations(allowed), []);
});

// --- The check path. -------------------------------------------------------------------------

test("gc-update: U1 no-op: one line, exit 0, no pull, no state write", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", badRevision: revisionOf("Y"), remote: { main: "A" } });
  const before = w.stateSnapshot();
  const r = w.run();
  expectEvent(r, "noop", 0);
  assert.strictEqual(r.lines.length, 1, `exactly one line of stdout + stderr:\n${r.output}`);
  assert.deepStrictEqual(lookups(w), lookupsFor("main"));
  expectNoDeploy(w);
  assert.deepStrictEqual(w.stateSnapshot(), before);
});

test("gc-update: U2 lock held: locked, exit 0, zero docker calls", (t) => {
  const w = newWorld(t, { current: "A", remote: { main: "B" } });
  w.spawnGroup("flock", [w.lockFile, "sleep", "30"]);
  const held = () => spawnSync("flock", ["-n", w.lockFile, "true"]).status !== 0;
  for (let i = 0; i < 100 && !held(); i += 1) sleepMs(50);
  assert.ok(held(), "the test's holder has the lock");
  const before = w.stateSnapshot();
  const r = w.run();
  expectEvent(r, "locked", 0);
  assert.deepStrictEqual(w.calls(), []);
  assert.deepStrictEqual(w.stateSnapshot(), before);
});

const notDigest = [
  ["every read fails", (s) => (s.fail.imagetools = true)],
  ["only the first read fails", (s) => (s.fail.imagetools = [1])],
  ["only the second read fails", (s) => (s.fail.imagetools = [2])],
  ["only the third read fails", (s) => (s.fail.imagetools = [3])],
  ["output isn't a digest", (s) => (s.remote[`${repoOf("api")}:main`] = "ERROR: not a digest")],
  ["a digest that is too short", (s) => (s.remote[`${repoOf("rules")}:main`] = "sha256:abc123")],
  ["a digest with more output after it", (s) => (s.remote[`${repoOf("web")}:main`] = `${release("B").web}\nWARNING: more`)],
];
for (const [name, scenario] of notDigest) {
  test(`gc-update: U3 registry unreachable: ${name}: exit 0, no pull, no state change`, (t) => {
    const w = newWorld(t, { current: "A", remote: { main: "B" }, scenario });
    const before = w.stateSnapshot();
    expectEvent(w.run(), "registry-unreachable", 0);
    expectNoDeploy(w);
    assert.deepStrictEqual(w.stateSnapshot(), before);
  });
}

test("gc-update: U3 registry unreachable on a first run: no recovery, no state written", (t) => {
  const w = newWorld(t, { remote: { main: "B" }, scenario: (s) => (s.fail.imagetools = true) });
  expectEvent(w.run(), "registry-unreachable", 0);
  assert.deepStrictEqual(w.callsOf("ps"), [], "there is no current.digests to recover");
  expectNoDeploy(w);
  assert.deepStrictEqual(fs.readdirSync(w.stateDir), []);
});

test("gc-update: U3 a pinned tag that doesn't exist counts as unreachable, and the line names it", (t) => {
  const w = newWorld(t, { current: "A", remote: { main: "B" }, tagFile: "GC_TAG=sha-gone\n" });
  const before = w.stateSnapshot();
  const r = w.run();
  expectEvent(r, "registry-unreachable", 0);
  assert.match(r.output, /^gc-update: registry-unreachable.*sha-gone/m);
  assert.deepStrictEqual(lookups(w).filter((ref) => !ref.endsWith(":sha-gone")), []);
  expectNoDeploy(w);
  assert.deepStrictEqual(w.stateSnapshot(), before);
});

test("gc-update: U4 buildx missing is bad-config, not an outage", (t) => {
  const w = newWorld(t, {
    current: "A",
    remote: { main: "B" },
    scenario: (s) => Object.assign(s.fail, { imagetools: true, buildxVersion: true }),
  });
  const before = w.stateSnapshot();
  expectEvent(w.run(), "bad-config", 1);
  assert.strictEqual(w.callsOf("buildxVersion").length, 1);
  expectNoDeploy(w);
  assert.deepStrictEqual(w.stateSnapshot(), before);
});

for (const [name, rule] of [["every docker ps", true], ["the second docker ps", [2]]]) {
  test(`gc-update: U5 ${name} failing: docker-unavailable, exit 1, never "no containers"`, (t) => {
    const w = newWorld(t, { current: "A", remote: { main: "B" }, scenario: (s) => (s.fail.ps = rule) });
    const before = w.stateSnapshot();
    expectEvent(w.run(), "docker-unavailable", 1);
    assert.deepStrictEqual(w.callsOf("imagetools"), [], "recovery comes before any registry call");
    expectNoDeploy(w);
    assert.deepStrictEqual(w.stateSnapshot(), before);
  });
}

test("gc-update: U6 pin no-op: it stays on the pin however far main moves", (t) => {
  const w = newWorld(t, {
    current: "A",
    remote: { main: "B", "sha-x": "A" },
    tagFile: "# pinned for a synthetic test\n\nGC_TAG=sha-x\n",
  });
  const before = w.stateSnapshot();
  const r = w.run();
  expectEvent(r, "noop", 0);
  assert.strictEqual(r.lines.length, 1, r.output);
  assert.match(r.lines[0], /(^|\s)tag=sha-x(\s|$)/);
  assert.deepStrictEqual(lookups(w), lookupsFor("sha-x"));
  expectNoDeploy(w);
  assert.deepStrictEqual(w.stateSnapshot(), before);
});

const longestPin = `_${"a".repeat(127)}`;
const tagCases = [
  ["ambient GC_TAG with no pin file", undefined, { GC_TAG: "sha-ambient" }, "main"],
  ["no pin file", undefined, {}, "main"],
  ["empty pin file, ambient GC_TAG", "", { GC_TAG: "sha-ambient" }, "main"],
  ["only comments and blank lines, ambient GC_TAG", "# nothing pinned\n\n", { GC_TAG: "sha-ambient" }, "main"],
  ["a pin beats an ambient GC_TAG", "GC_TAG=sha-x\n", { GC_TAG: "sha-ambient" }, "sha-x"],
  ["the longest legal pin, no newline at the end", `GC_TAG=${longestPin}`, {}, longestPin],
];
for (const [name, tagFile, env, expected] of tagCases) {
  test(`gc-update: U7 which tag: ${name}: looks up ${expected.slice(0, 8)}`, (t) => {
    const remote = { main: "A", "sha-ambient": "B", "sha-x": "A", [longestPin]: "A" };
    const w = newWorld(t, { current: "A", remote, tagFile });
    expectEvent(w.run({ env }), "noop", 0);
    assert.deepStrictEqual(lookups(w), lookupsFor(expected));
    expectNoDeploy(w);
  });
}

const malformedPins = [
  ["command substitution", (m) => `GC_TAG=$(touch ${m})\n`],
  ["backticks", (m) => `GC_TAG=\`touch ${m}\`\n`],
  ["a second command", (m) => `GC_TAG=main; touch ${m}\n`],
  ["a bare command", (m) => `touch ${m}\n`],
  ["a path", () => "GC_TAG=../evil\n"],
  ["a leading dot", () => "GC_TAG=.hidden\n"],
  ["129 characters", () => `GC_TAG=${"a".repeat(129)}\n`],
  ["an empty value", () => "GC_TAG=\n"],
  ["two settings", () => "GC_TAG=main\nGC_TAG=sha-x\n"],
  ["some other setting", () => "OTHER=main\n"],
];
for (const [name, text] of malformedPins) {
  test(`gc-update: U8 malformed pin (${name}): bad-config, exit 1, not sourced, nothing done`, (t) => {
    const marker = path.join(os.tmpdir(), `gc-update-pin-${process.pid}-${crypto.randomUUID()}`);
    t.after(() => fs.rmSync(marker, { force: true }));
    const w = newWorld(t, { current: "A", remote: { main: "B" }, tagFile: text(marker) });
    const before = w.stateSnapshot();
    const r = w.run();
    assert.ok(!fs.existsSync(marker), "the pin file was executed");
    expectEvent(r, "bad-config", 1);
    assert.deepStrictEqual(w.calls(), []);
    assert.deepStrictEqual(w.stateSnapshot(), before);
  });
}

const [webA, apiA, rulesA] = SERVICES.map((s) => `${s} ${release("A")[s]}`);
const malformedCurrent = [
  ["empty", ""],
  ["two lines", `${webA}\n${apiA}\n`],
  ["four lines", `${webA}\n${apiA}\n${rulesA}\n${rulesA}\n`],
  ["wrong order", `${apiA}\n${webA}\n${rulesA}\n`],
  ["a short digest", `${webA}\n${apiA}\nrules sha256:abc\n`],
  ["a tag in place of a digest", `web main\n${apiA}\n${rulesA}\n`],
  ["an unknown service", `${webA}\n${apiA}\nworker ${release("A").rules}\n`],
];
for (const [name, bytes] of malformedCurrent) {
  test(`gc-update: U9 malformed current.digests (${name}): bad-config, exit 1, nothing done`, (t) => {
    const w = newWorld(t, { current: "A", remote: { main: "B" } });
    fs.writeFileSync(w.state("current.digests"), bytes);
    const before = w.stateSnapshot();
    expectEvent(w.run(), "bad-config", 1);
    assert.deepStrictEqual(w.calls(), []);
    assert.deepStrictEqual(w.stateSnapshot(), before);
  });
}

// --- Static checks. ----------------------------------------------------------------------------

const readVm = (name) => {
  const file = path.join(VM_DIR, name);
  assert.ok(fs.existsSync(file), `deploy/vm/${name} does not exist yet`);
  return fs.readFileSync(file, "utf8");
};
const unitValues = (text, key) =>
  text
    .split("\n")
    .filter((l) => l.startsWith(`${key}=`))
    .flatMap((l) => l.slice(key.length + 1).trim().split(/\s+/));

test("gc-update: U10 static: the script is executable bash with the contract's defaults", () => {
  const source = readVm("gc-update.sh");
  assert.notStrictEqual(fs.statSync(SCRIPT).mode & 0o111, 0, "executable");
  assert.match(source, /^#!.*\bbash\b/);
  assert.match(source, /^set -euo pipefail\b/m);
  const code = source.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  const defaults = {
    GC_LOCK_FILE: "/run/gc-update.lock",
    GC_STATE_DIR: "/var/lib/gc",
    GC_ENV_DIR: "/etc/gc",
    GC_COMPOSE_FILE: "/opt/gc/deploy/compose.yml",
    GC_REGISTRY: "ghcr.io/humanities-ai",
    GC_HEALTH_TIMEOUT: "120",
    GC_HEALTH_POLL: "5",
  };
  for (const [key, value] of Object.entries(defaults)) {
    assert.ok(code.includes(`\${${key}:-${value}}`) || code.includes(`\${${key}:=${value}}`), `${key} defaults to ${value}`);
  }
  assert.doesNotMatch(code, /^\s*set\s+-[a-z]*x/m, "never set -x");
  for (const word of ["api.env", "backup.cnf", "--remove-orphans", "image prune"]) {
    assert.ok(!code.includes(word), `the script must not mention ${word}`);
  }
});

test("gc-update: U10 static: the service and timer have the contract's fields", () => {
  const service = readVm("gc-update.service");
  const timer = readVm("gc-update.timer");
  assert.deepStrictEqual(unitValues(service, "Type"), ["oneshot"]);
  assert.deepStrictEqual(unitValues(service, "ExecStart"), ["/opt/gc/deploy/vm/gc-update.sh"]);
  assert.deepStrictEqual(unitValues(service, "After").sort(), ["docker.service", "network-online.target"]);
  assert.deepStrictEqual(unitValues(service, "Wants"), ["network-online.target"]);
  assert.deepStrictEqual(unitValues(service, "UMask"), ["0077"]);
  assert.deepStrictEqual(unitValues(service, "TimeoutStartSec"), ["30min"]);
  assert.deepStrictEqual(unitValues(service, "Environment"), ["DOCKER_CONFIG=/root/.docker"]);
  assert.deepStrictEqual(unitValues(timer, "OnCalendar"), ["*:0/5"]);
  assert.deepStrictEqual(unitValues(timer, "Unit"), ["gc-update.service"]);
  assert.deepStrictEqual(unitValues(timer, "WantedBy"), ["timers.target"]);
  assert.deepStrictEqual(unitValues(timer, "Persistent"), [], "no Persistent=");
});

test("gc-update: U10 static: no hardware or proxy assumptions in the script or units", () => {
  for (const name of ["gc-update.sh", "gc-update.service", "gc-update.timer"]) {
    assert.doesNotMatch(readVm(name), /shib|apache|httpd|caddy|MemoryMax|CPUQuota|nproc|meminfo/i, name);
  }
});
