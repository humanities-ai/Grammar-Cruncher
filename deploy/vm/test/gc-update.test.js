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
//   healthLater    { afterReads, health }            these statuses win once that many reads have happened
//   running        { web: ["<ref>", ...], ... }      one ref per container; `up` replaces them
//   stopped        { web: ["<ref>", ...], ... }      containers that exist but aren't running: `ps` omits
//                                                    them, inspect and `image rm`'s in-use refusal still
//                                                    see them, and `up` starts that service afresh
//   afterUp       { nth, running }                  what the nth `up` leaves instead, per service named
//   localImages    ["<repo> <digest>", ...]          image store; `pull` and `rm` adjust it
//   extraImageRows ["<repo> <digest>", ...]          printed by every `image ls`, whichever repo it named
//   fail           { <kind>: true | [nth, ...] | "argv substring" }  force a failure of that kind
//   blockAt        { kind, nth, applyServices, stopServices }  log the call; for `up`, apply those services
//                                                    and stop these; write world.blockMarker; hang until killed
//   upNoise        "<text>"                          every `up` writes this to stdout and stderr, pass or fail
//   upExit         { nth, code }                     the nth `up` exits with that code and changes nothing
//   diskFullAfterUp true                             a successful `up` fills the disk (world.setDiskFull)
// Kinds: imagetools buildxVersion ps inspectImage inspectHealth pull imageInspect up imageLs imageRm
// backup. `nth` counts calls of that kind across the whole log, so across ticks. `image ls` must name
// one of the three repositories: anything else is an unknown call, which fails the run.
//
// The call log (world.calls()) is one ordered list across docker and the fake tools. Each entry is
// { tool, kind, argv, envHasCanary, previousDigests, currentDigests, badRevision }, and `up` adds
// `override` and `rollback`: the text of digests.override.yml and digests.rollback.yml at that moment.
// Every world.run() checks violations().
//
// newWorld's stateTools option also puts fake mktemp, sync and mv on PATH, logged in the same list.
// world.setDiskFull(true) makes each new temp file a symlink to /dev/full, so the script's own write to
// it gets a real ENOSPC from the kernel. A moved symlink lands as an empty file, which is what a real
// full disk leaves, so a write_atomic that carries on after a failed write truncates the state file.
// world.failMvTo(name) makes moves onto that state file fail.
// world.fakeTool(tool, body) puts one more sh tool on PATH, logged the same way, and replaces any there already.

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
// Resolved in the fake world's system dirs, not the caller's PATH: Claude Code puts an rm stand-in first on its
// PATH, and inside the fake world that stand-in exits 126 (repo D-3).
const REAL_TOOL = Object.fromEntries(
  ["mktemp", "mv", "rm"].map((tool) => [
    tool,
    spawnSync("sh", ["-c", `command -v ${tool}`], { encoding: "utf8", env: { ...process.env, PATH: "/usr/local/bin:/usr/bin:/bin" } }).stdout.trim(),
  ])
);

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
  const REPO = new RegExp(`^${registry}/gc-(web|api|rules)$`);
  const OVERRIDE = path.join(cfg.stateDir, "digests.override.yml");
  const HEALTH = "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}";
  const LABEL = '{{index .Config.Labels "org.opencontainers.image.revision"}}';
  const LS = "{{.Repository}} {{.Digest}}";
  const SERVICE = /^label=com\.docker\.compose\.service=(web|api|rules)$/;
  const GRAMMAR = [
    ["imagetools", ["buildx", "imagetools", "inspect", BY_TAG, "--format", "{{.Manifest.Digest}}"]],
    ["buildxVersion", ["buildx", "version"]],
    ["ps", ["ps", "--filter", "label=com.docker.compose.project=gc", "--filter", SERVICE, "--format", "{{.ID}}"]],
    ["inspectImage", ["inspect", "--format", "{{.Config.Image}}", /^\S+$/]],
    ["inspectHealth", ["inspect", "--format", HEALTH, /^\S+$/]],
    ["pull", ["pull", "-q", BY_DIGEST]],
    ["imageInspect", ["image", "inspect", "--format", LABEL, BY_DIGEST]],
    ["up", ["compose", "-p", "gc", "-f", cfg.composeFile, "-f", OVERRIDE, "up", "-d", "web", "api", "rules"]],
    ["imageLs", ["image", "ls", "--digests", "--format", LS, REPO]],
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
  log(kind, kind === "up" ? { override: overrideText, rollback: state("digests.rollback.yml") } : {});
  if (kind === "unknown") finish(99, "", `stub docker: unknown call: ${argv.join(" ")}\n`);

  const applyUp = (services, stopServices = []) => {
    for (const svc of services) {
      scenario.running[svc] = [overrideImages[svc]];
      delete scenario.stopped[svc];
    }
    for (const svc of stopServices) {
      scenario.stopped[svc] = [...(scenario.stopped[svc] || []), ...scenario.running[svc]];
      scenario.running[svc] = [];
    }
    const after = scenario.afterUp;
    if (after && after.nth === ordinal("up")) Object.assign(scenario.running, after.running);
    const tmp = `${cfg.scenarioFile}.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(scenario));
    fs.renameSync(tmp, cfg.scenarioFile);
  };
  const block = scenario.blockAt;
  if (block && block.kind === kind && (block.nth || 1) === ordinal(kind)) {
    if (kind === "up" && (block.applyServices || block.stopServices)) applyUp(block.applyServices || [], block.stopServices);
    fs.writeFileSync(cfg.blockMarker, String(process.pid));
    setInterval(() => {}, 1000);
    return;
  }

  // A container's ID derives from its image, so `up` changes it, as a real recreate does.
  const containers = () =>
    ["running", "stopped"].flatMap((state) =>
      Object.entries(scenario[state]).flatMap(([svc, refs]) =>
        refs.map((image, i) => ({
          svc,
          image,
          state,
          id: crypto.createHash("sha256").update(`${state}:${svc}:${i}:${image}`).digest("hex").slice(0, 12),
        }))
      )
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
  if (kind === "up" && scenario.upNoise) {
    fs.writeSync(1, scenario.upNoise);
    fs.writeSync(2, scenario.upNoise);
  }
  if (kind === "up" && scenario.upExit && scenario.upExit.nth === ordinal(kind)) finish(scenario.upExit.code);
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
      const svc = argv[4].split("=").pop();
      finish(0, lines(containers().filter((c) => c.svc === svc && c.state === "running").map((c) => c.id)));
      break;
    }
    case "inspectImage":
      finish(0, `${container(argv[3]).image}\n`);
      break;
    case "inspectHealth": {
      const { image } = container(argv[3]);
      const late = scenario.healthLater;
      const health = { ...scenario.health, ...(late && ordinal(kind) > late.afterReads ? late.health : {}) };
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
      if (scenario.diskFullAfterUp) fs.writeFileSync(cfg.diskFullMarker, "");
      finish(0);
      break;
    case "imageLs":
      finish(0, lines([...localRows().filter((r) => r.startsWith(`${argv[5]} `)), ...(scenario.extraImageRows || [])]));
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
    if (argv[0] === "ps" && (argv.includes("-a") || argv.includes("--all"))) add("ps must list running containers only");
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
  const scenario = { remote, running, stopped: {}, labels: {}, health: {}, localImages: [], fail: {} };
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
// the pin file), scenario (a function that adjusts the scenario before the first run), stateTools
// (fake mktemp, sync and mv: see the top of this file).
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
  const diskFullMarker = path.join(root, "disk-full");
  const failMvFile = path.join(root, "fail-mv");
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
      diskFullMarker,
      effectsLog: path.join(root, "effects.jsonl"),
      registry: REGISTRY,
      canary: CANARY,
    };
    fs.writeFileSync(file, `#!${process.execPath}\n(${stubMain.toString()})(${JSON.stringify(cfg)});\n`, { mode: 0o755 });
  };
  for (const tool of ["docker", "mysql", "zcat", "gunzip"]) fake(path.join(bin, tool), tool);
  fake(backupCmd, "backup");
  // sh, not node: a run makes many of these calls. The paths hold nothing JSON needs to escape.
  const shellFake = (tool, body) =>
    fs.writeFileSync(
      path.join(bin, tool),
      `#!/bin/sh
args=
for a in "$@"; do args="$args\${args:+,}\\"$a\\""; done
printf '{"tool":"${tool}","kind":"${tool}","argv":[%s]}\\n' "$args" >>'${callLog}'
${body}
`,
      { mode: 0o755 }
    );
  if (opts.stateTools) {
    shellFake(
      "mktemp",
      `tmp=$('${REAL_TOOL.mktemp}' "$@") || exit $?
if [ -e '${diskFullMarker}' ]; then rm -f "$tmp"; ln -s /dev/full "$tmp"; fi
printf '%s\\n' "$tmp"`
    );
    shellFake("sync", "exit 0");
    shellFake(
      "mv",
      `for a in "$@"; do src=$dest; dest=$a; done
if [ "$(basename "$dest")" = "$(cat '${failMvFile}' 2>/dev/null)" ]; then exit 1; fi
if [ -L "$src" ]; then rm -f "$src"; : >"$dest"; exit 0; fi
exec '${REAL_TOOL.mv}' "$@"`
    );
  }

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
    fakeBackup: (file) => fake(file, "backup"),
    setDiskFull: (on) => (on ? fs.writeFileSync(diskFullMarker, "") : fs.rmSync(diskFullMarker, { force: true })),
    failMvTo: (name) => (name ? fs.writeFileSync(failMvFile, name) : fs.rmSync(failMvFile, { force: true })),
    fakeTool: shellFake,
    // Names only: a temp file left behind by a failed write is a symlink to /dev/full, which never ends if read.
    stateNames: () => fs.readdirSync(stateDir).sort(),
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
    run: ({ env, script = SCRIPT } = {}) => {
      assert.ok(fs.existsSync(SCRIPT), "deploy/vm/gc-update.sh does not exist yet");
      const r = spawnSync(script, [], { env: world.env(env), cwd: root, encoding: "utf8", timeout: 60000 });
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
  const ps = ["ps", "--filter", "label=com.docker.compose.project=gc", "--filter", "label=com.docker.compose.service=web", "--format", "{{.ID}}"];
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

test("gc-update: harness: health can change after some reads, and an up can leave other containers", (t) => {
  const a = refsOf("A");
  const b = refsOf("B");
  const w = newWorld(t, {
    current: "A",
    releases: ["B"],
    scenario: (s) => {
      s.health[release("A").web] = "starting";
      s.healthLater = { afterReads: 1, health: { [release("A").web]: "healthy" } };
      s.afterUp = { nth: 1, running: { api: [a.api, b.api], rules: [] } };
    },
  });
  const ps = ["ps", "--filter", "label=com.docker.compose.project=gc", "--filter", "label=com.docker.compose.service=web", "--format", "{{.ID}}"];
  const id = w.docker(...ps).stdout.trim();
  const health = ["inspect", "--format", "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}", id];
  assert.strictEqual(w.docker(...health).stdout, "starting\n");
  assert.strictEqual(w.docker(...health).stdout, "healthy\n");
  fs.writeFileSync(w.state("digests.override.yml"), `services:\n${SERVICES.map((s) => `  ${s}: { image: "${b[s]}" }\n`).join("")}`);
  const up = ["compose", "-p", "gc", "-f", w.composeFile, "-f", w.state("digests.override.yml"), "up", "-d", "web", "api", "rules"];
  assert.strictEqual(w.docker(...up).status, 0);
  assert.deepStrictEqual(w.scenario().running, { web: [b.web], api: [a.api, b.api], rules: [] });
  assert.strictEqual(w.docker(...up).status, 0);
  assert.deepStrictEqual(w.scenario().running, perService((s) => [b[s]]), "only the nth up is affected");
});

test("gc-update: harness: image ls must name one of the three repositories, and stray rows come back with it", (t) => {
  const stray = `ghcr.io/other-org/ecs-api sha256:${"e".repeat(64)}`;
  const w = newWorld(t, { current: "A", scenario: (s) => (s.extraImageRows = [stray]) });
  const ls = ["image", "ls", "--digests", "--format", "{{.Repository}} {{.Digest}}"];
  assert.deepStrictEqual(w.docker(...ls, repoOf("web")).stdout.split("\n").filter(Boolean), [`${repoOf("web")} ${release("A").web}`, stray]);
  for (const args of [ls, [...ls, "ghcr.io/other-org/ecs-api"], [...ls, `${repoOf("web")}-extra`]]) {
    assert.strictEqual(w.docker(...args).status, 99, args.join(" "));
    assert.strictEqual(w.calls().at(-1).kind, "unknown");
  }
  assert.notDeepStrictEqual(violations(w.calls()), [], "an unknown call fails the run");
});

test("gc-update: harness: a stopped container is hidden from ps, known to inspect, in use for rm, and up restarts it", (t) => {
  const a = refsOf("A");
  const w = newWorld(t, {
    current: "A",
    scenario: (s) => {
      s.running.web = [];
      s.stopped.web = [a.web];
    },
  });
  const ps = ["--filter", "label=com.docker.compose.project=gc", "--filter", "label=com.docker.compose.service=web", "--format", "{{.ID}}"];
  assert.strictEqual(w.docker("ps", ...ps).stdout, "", "ps lists running containers only");
  assert.strictEqual(w.docker("ps", "-a", ...ps).status, 99, "ps -a isn't in the contract");
  assert.strictEqual(w.calls().at(-1).kind, "unknown");
  assert.notDeepStrictEqual(violations(w.calls()), [], "an unknown call fails the run");
  const stoppedId = hex("sha256", `stopped:web:0:${a.web}`).slice(0, 12);
  assert.strictEqual(w.docker("inspect", "--format", "{{.Config.Image}}", stoppedId).stdout, `${a.web}\n`);
  assert.strictEqual(w.docker("image", "rm", a.web).status, 1, "a stopped container still holds its image");
  fs.writeFileSync(w.state("digests.override.yml"), `services:\n${SERVICES.map((s) => `  ${s}: { image: "${a[s]}" }\n`).join("")}`);
  assert.strictEqual(w.docker("compose", "-p", "gc", "-f", w.composeFile, "-f", w.state("digests.override.yml"), "up", "-d", "web", "api", "rules").status, 0);
  assert.deepStrictEqual(w.scenario().running.web, [a.web]);
  assert.deepStrictEqual(w.scenario().stopped, {});
  assert.match(w.docker("ps", ...ps).stdout, /^[0-9a-f]{12}\n$/);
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
    docker("ps", "-a", "--filter", "label=com.docker.compose.project=gc"),
    docker("ps", "--all", "--filter", "label=com.docker.compose.project=gc"),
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

test("gc-update: harness: the disk-full switch is a real ENOSPC, and a moved temp file lands as an empty file", (t) => {
  const w = newWorld(t, { current: "A", stateTools: true });
  const sh = (script) => spawnSync("bash", ["-c", script], { env: w.env(), encoding: "utf8" });
  const write = `tmp=$(mktemp '${w.state(".tmp.XXXXXX")}') && printf x >"$tmp"`;
  assert.strictEqual(sh(write).status, 0, "room on the disk: a normal write");
  w.setDiskFull(true);
  const full = sh(write);
  assert.notStrictEqual(full.status, 0);
  assert.match(full.stderr, /No space left on device/);
  const failed = w.stateNames().find((n) => fs.lstatSync(w.state(n)).isSymbolicLink());
  assert.ok(failed, "the failed write's temp file is the symlink");
  assert.strictEqual(sh(`mv -f '${w.state(failed)}' '${w.state("previous.digests")}'`).status, 0);
  assert.strictEqual(fs.readFileSync(w.state("previous.digests"), "utf8"), "", "what a real full disk would install");
  w.setDiskFull(false);
  w.failMvTo("previous.digests");
  fs.writeFileSync(w.state("source"), "text");
  assert.strictEqual(sh(`mv '${w.state("source")}' '${w.state("previous.digests")}'`).status, 1);
  assert.strictEqual(sh(`mv '${w.state("source")}' '${w.state("other")}'`).status, 0, "only that destination fails");
  assert.strictEqual(fs.readFileSync(w.state("other"), "utf8"), "text");
  assert.strictEqual(sh("sync x").status, 0);
  assert.deepStrictEqual(w.callsOf("sync").map((c) => c.argv), [["x"]]);
  assert.strictEqual(w.callsOf("mv").length, 3);
});

test("gc-update: harness: fakeTool runs its body, logs the call, and replaces a state tool", (t) => {
  const w = newWorld(t, { stateTools: true });
  w.fakeTool("sync", 'if [ $# -gt 0 ]; then exit 3; fi\nexit 0');
  assert.strictEqual(w.tool("sync", "x").status, 3);
  assert.strictEqual(w.tool("sync").status, 0);
  assert.deepStrictEqual(w.callsOf("sync").map((c) => c.argv), [["x"], []], "a call with no operand can be told apart");
  w.fakeTool("rm", `case "$*" in *keep*) exit 1;; esac\nexec '${REAL_TOOL.rm}' "$@"`);
  fs.writeFileSync(w.state("keep"), "text");
  fs.writeFileSync(w.state("gone"), "text");
  assert.strictEqual(w.tool("rm", "-f", w.state("keep")).status, 1);
  assert.strictEqual(w.tool("rm", "-f", w.state("gone")).status, 0);
  assert.deepStrictEqual(w.stateNames(), ["keep"]);
  assert.deepStrictEqual(w.callsOf("rm").map((c) => c.argv), [["-f", w.state("keep")], ["-f", w.state("gone")]]);
});

test("gc-update: harness: up can write noise, exit with a chosen code, fill the disk, and logs the rollback file", (t) => {
  const b = refsOf("B");
  const w = newWorld(t, {
    current: "A",
    releases: ["B"],
    scenario: (s) => Object.assign(s, { upNoise: "noisy\n", upExit: { nth: 1, code: 17 }, diskFullAfterUp: true }),
  });
  fs.writeFileSync(w.state("digests.override.yml"), `services:\n${SERVICES.map((s) => `  ${s}: { image: "${b[s]}" }\n`).join("")}`);
  const up = ["compose", "-p", "gc", "-f", w.composeFile, "-f", w.state("digests.override.yml"), "up", "-d", "web", "api", "rules"];
  const first = w.docker(...up);
  assert.deepStrictEqual([first.status, first.stdout, first.stderr], [17, "noisy\n", "noisy\n"]);
  assert.deepStrictEqual(w.scenario().running.web, [refsOf("A").web], "the failed up changed nothing");
  assert.ok(!fs.existsSync(path.join(w.root, "disk-full")), "a failed up doesn't fill the disk");
  fs.writeFileSync(w.state("digests.rollback.yml"), "rollback text");
  assert.strictEqual(w.docker(...up).status, 0);
  assert.deepStrictEqual(w.scenario().running.web, [b.web]);
  assert.ok(fs.existsSync(path.join(w.root, "disk-full")));
  assert.deepStrictEqual(w.callsOf("up").map((c) => c.rollback), [null, "rollback text"]);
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

// --- Update and rollback (R10, R11, R12, R15). -------------------------------------------------

const stateFile = (w, name) => (fs.existsSync(w.state(name)) ? fs.readFileSync(w.state(name), "utf8") : null);
const expectState = (w, { current = null, previous = null, bad = null }) => {
  const digests = (name) => (name ? digestsFile(name) : null);
  assert.strictEqual(stateFile(w, "current.digests"), digests(current), "current.digests");
  assert.strictEqual(stateFile(w, "previous.digests"), digests(previous), "previous.digests");
  assert.strictEqual(stateFile(w, "bad.revision"), bad ? `${revisionOf(bad)}\n` : null, "bad.revision");
};
const overrideRefs = (text) =>
  perService((svc) => {
    const m = new RegExp(`^\\s*${svc}:[\\s{]*image:\\s*["']?([^"'\\s}]+)`, "m").exec(text);
    return m && m[1];
  });
// Each `up` of the run, in order, must have deployed exactly these (release names, or refs by service).
const expectUps = (w, ...expected) => {
  const ups = w.callsOf("up");
  const want = expected.map((e) => (typeof e === "string" ? refsOf(e) : e));
  assert.deepStrictEqual(ups.map((u) => overrideRefs(u.override)), want);
  for (const { override } of ups) {
    assert.strictEqual(override.match(/image:/g).length, SERVICES.length, `only the three services:\n${override}`);
    assert.doesNotMatch(override, /tdp-db|mysql/i);
  }
};
const expectRunning = (w, name) => assert.deepStrictEqual(w.scenario().running, perService((s) => [refsOf(name)[s]]));
const expectBackups = (w, ...names) =>
  assert.deepStrictEqual(w.callsOf("backup").map((c) => c.argv), names.map((n) => ["--pre-update", revisionOf(n)]));
const sortedRefs = (refs) => Object.values(refs).sort();
const expectPulledAndLabelled = (w, refs) => {
  assert.deepStrictEqual(w.callsOf("pull").map((c) => c.argv[2]).sort(), sortedRefs(refs), "pulled by the digests read");
  assert.deepStrictEqual(w.callsOf("imageInspect").map((c) => c.argv[4]).sort(), sortedRefs(refs), "labels read by the digests read");
};
// The order of the phases: the kinds asked for, with repeats next to each other folded into one.
const phases = (w, ...kinds) => w.callsOf(...kinds).map((c) => c.kind).filter((k, i, all) => k !== all[i - 1]);
const unhealthy = (name, svc = "web") => (s) => {
  s.health[release(name)[svc]] = "unhealthy";
};
const setLabels = (s, name, label) => {
  for (const svc of SERVICES) s.labels[release(name)[svc]] = label;
};
const mainAt = (name) => Object.fromEntries(SERVICES.map((s) => [`${repoOf(s)}:main`, release(name)[s]]));
const pointMain = (w, name) => w.setScenario((s) => Object.assign(s.remote, mainAt(name)));
const expectNotUpdated = (r) => assert.doesNotMatch(r.output, /^gc-update: updated/m);
// An unhealthy release fails at once, and a healthy rollback passes its first check.
const quickFailure = { env: { GC_HEALTH_TIMEOUT: "0" } };

test("gc-update: U11 update: pull, labels, dump, previous, up, health, current, in that order", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" } });
  const r = w.run();
  expectEvent(r, "updated", 0);
  assert.match(r.output, new RegExp(`^gc-update: updated(\\s.*)?\\srevision=${revisionOf("B")}(\\s|$)`, "m"));
  assert.deepStrictEqual(phases(w, "imagetools", "pull", "imageInspect", "backup", "up", "inspectHealth"), [
    "imagetools",
    "pull",
    "imageInspect",
    "backup",
    "up",
    "inspectHealth",
  ]);
  assert.deepStrictEqual(lookups(w), lookupsFor("main"));
  expectPulledAndLabelled(w, refsOf("B"));
  expectBackups(w, "B");
  const [backup] = w.callsOf("backup");
  assert.strictEqual(backup.previousDigests, digestsFile("Z"), "the rollback point moves only after the dump succeeds");
  const [up] = w.callsOf("up");
  t.diagnostic(`the override at the moment of up:\n${up.override}`);
  expectUps(w, "B");
  assert.strictEqual(up.previousDigests, digestsFile("A"), "previous is recorded before any container is touched");
  assert.strictEqual(up.currentDigests, digestsFile("A"), "current moves only after health passes");
  assert.strictEqual(new Set(w.callsOf("inspectHealth").map((c) => c.argv[3])).size, SERVICES.length, "every service's health is read");
  expectRunning(w, "B");
  expectState(w, { current: "B", previous: "A" });
  assert.deepStrictEqual(fs.readdirSync(w.stateDir).sort(), ["current.digests", "digests.override.yml", "previous.digests"], "no temp files left");
  const next = w.run();
  expectEvent(next, "noop", 0);
  assert.strictEqual(next.lines.length, 1, next.output);
});

test("gc-update: U12 first run: deploys, writes current, writes no previous", (t) => {
  const w = newWorld(t, { remote: { main: "B" } });
  assert.deepStrictEqual(fs.readdirSync(w.stateDir), []);
  expectEvent(w.run(), "updated", 0);
  assert.strictEqual(w.calls()[0].kind, "imagetools", "no recovery step without current.digests");
  expectBackups(w, "B");
  expectUps(w, "B");
  const [up] = w.callsOf("up");
  assert.strictEqual(up.previousDigests, null);
  assert.strictEqual(up.currentDigests, null);
  expectRunning(w, "B");
  expectState(w, { current: "B" });
  expectEvent(w.run(), "noop", 0);
});

for (const [name, previous] of [["no state files", undefined], ["a leftover previous.digests is not a rollback point", "Z"]]) {
  test(`gc-update: U13 first run unhealthy (${name}): no-rollback-point, bad.revision, one up`, (t) => {
    const w = newWorld(t, { previous, remote: { main: "B" }, scenario: unhealthy("B", "api") });
    const r = w.run();
    expectEvent(r, "no-rollback-point", 1);
    expectNotUpdated(r);
    expectUps(w, "B");
    expectRunning(w, "B");
    expectState(w, { previous, bad: "B" });
    expectEvent(w.run(), "skip-bad-revision", 0);
    expectUps(w, "B");
    expectBackups(w, "B");
  });
}

test("gc-update: U14 a pin deploys an older release by the normal path; removing the pin moves forward", (t) => {
  const w = newWorld(t, { current: "B", previous: "Z", remote: { main: "B", "sha-old": "A" }, tagFile: "GC_TAG=sha-old\n" });
  expectEvent(w.run(), "updated", 0);
  assert.deepStrictEqual(lookups(w), lookupsFor("sha-old"));
  expectPulledAndLabelled(w, refsOf("A"));
  expectBackups(w, "A");
  expectUps(w, "A");
  assert.strictEqual(w.callsOf("up")[0].previousDigests, digestsFile("B"));
  expectRunning(w, "A");
  expectState(w, { current: "A", previous: "B" });
  const stays = w.run();
  expectEvent(stays, "noop", 0);
  assert.match(stays.lines[0], /(^|\s)tag=sha-old(\s|$)/);
  fs.rmSync(w.pinFile);
  expectEvent(w.run(), "updated", 0);
  expectUps(w, "A", "B");
  expectState(w, { current: "B", previous: "A" });
});

test("gc-update: U15 the tag moves after all three reads: the digests read are what gets deployed", (t) => {
  const w = newWorld(t, {
    current: "A",
    remote: { main: "B" },
    releases: ["C"],
    scenario: (s) => (s.moveRemote = { afterReads: SERVICES.length, remote: mainAt("C") }),
  });
  expectEvent(w.run(), "updated", 0);
  assert.strictEqual(w.callsOf("imagetools").length, SERVICES.length, "the tag is read once per service, then never again");
  expectPulledAndLabelled(w, refsOf("B"));
  expectUps(w, "B");
  expectState(w, { current: "B", previous: "A" });
});

test("gc-update: U15 the tag moves after the first read, same revision: the mix read is exactly what gets deployed", (t) => {
  const w = newWorld(t, {
    current: "A",
    remote: { main: "B" },
    releases: ["C"],
    scenario: (s) => {
      setLabels(s, "C", revisionOf("B"));
      s.moveRemote = { afterReads: 1, remote: mainAt("C") };
    },
  });
  expectEvent(w.run(), "updated", 0);
  const firstRead = w.callsOf("imagetools")[0].argv[3];
  const seen = perService((s) => (firstRead === `${repoOf(s)}:main` ? "B" : "C"));
  const refs = perService((s) => refsOf(seen[s])[s]);
  assert.strictEqual(w.callsOf("imagetools").length, SERVICES.length);
  expectPulledAndLabelled(w, refs);
  expectUps(w, refs);
  assert.strictEqual(stateFile(w, "current.digests"), SERVICES.map((s) => `${s} ${release(seen[s])[s]}\n`).join(""));
});

test("gc-update: U15 the tag moves after the first read, new revision: labels disagree, and only the digests read are used", (t) => {
  const w = newWorld(t, {
    current: "A",
    remote: { main: "B" },
    releases: ["C"],
    scenario: (s) => (s.moveRemote = { afterReads: 1, remote: mainAt("C") }),
  });
  const before = w.stateSnapshot();
  expectEvent(w.run(), "label-mismatch", 0);
  const firstRead = w.callsOf("imagetools")[0].argv[3];
  const refs = sortedRefs(perService((s) => refsOf(firstRead === `${repoOf(s)}:main` ? "B" : "C")[s]));
  assert.deepStrictEqual(w.callsOf("pull").map((c) => c.argv[2]).sort(), refs);
  const labelled = w.callsOf("imageInspect").map((c) => c.argv[4]);
  assert.ok(labelled.length >= 2, "at least two labels were needed to find the disagreement");
  for (const ref of labelled) assert.ok(refs.includes(ref), `a label read not by a digest read: ${ref}`);
  assert.deepStrictEqual(w.callsOf("backup", "up"), []);
  assert.deepStrictEqual(w.stateSnapshot(), before);
});

const refusedLabels = [
  ["web disagrees", (s) => (s.labels[release("B").web] = revisionOf("other"))],
  ["api disagrees", (s) => (s.labels[release("B").api] = revisionOf("other"))],
  ["rules disagrees", (s) => (s.labels[release("B").rules] = revisionOf("other"))],
  ["one label is empty", (s) => delete s.labels[release("B").rules]],
  ["all three labels are empty", (s) => setLabels(s, "B", "")],
  ["a label read fails", (s) => (s.fail.imageInspect = [2])],
];
for (const [name, scenario] of refusedLabels) {
  test(`gc-update: U16 label mismatch (${name}): refuses, exit 0, no dump, no up, state unchanged; next tick deploys`, (t) => {
    const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario });
    const before = w.stateSnapshot();
    const r = w.run();
    expectEvent(r, "label-mismatch", 0);
    expectNotUpdated(r);
    assert.deepStrictEqual(w.callsOf("backup", "up"), []);
    assert.deepStrictEqual(w.stateSnapshot(), before);
    w.setScenario((s) => setLabels(s, "B", revisionOf("B")));
    expectEvent(w.run(), "updated", 0);
    expectBackups(w, "B");
    expectUps(w, "B");
    expectState(w, { current: "B", previous: "A" });
  });
}

const FORGED = "gc-update: noop forged-by-a-label";
const malformedLabels = [
  ["a path", () => "../x"],
  ["hex, a newline, then a forged log line", () => `abcdef1\n${FORGED}`],
  ["a forged log line, a newline, then hex", () => `${FORGED}\nabcdef1`],
  ["a flag", () => "--daily"],
  ["command substitution", (m) => `$(touch ${m})`],
  ["a space", () => "abc def1"],
  ["upper case", () => "ABCDEF1"],
  ["six hex characters", () => "abcdef"],
  ["sixty-five hex characters", () => "a".repeat(65)],
];
for (const [name, label] of malformedLabels) {
  test(`gc-update: U16 three agreeing malformed labels (${name}): refused, and their text never reaches the output`, (t) => {
    const marker = path.join(os.tmpdir(), `gc-update-label-${process.pid}-${crypto.randomUUID()}`);
    t.after(() => fs.rmSync(marker, { force: true }));
    const text = label(marker);
    const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario: (s) => setLabels(s, "B", text) });
    const before = w.stateSnapshot();
    const r = w.run();
    expectEvent(r, "label-mismatch", 0);
    assert.ok(!fs.existsSync(marker), "the label was executed");
    for (const line of [text, ...text.split("\n")]) assert.ok(!r.output.includes(line), `the label's text is in the output:\n${r.output}`);
    for (const line of r.lines) assert.match(line, /^gc-update: /, "every line follows the log format");
    assert.deepStrictEqual(w.callsOf("backup", "up"), []);
    assert.deepStrictEqual(w.stateSnapshot(), before);
    w.setScenario((s) => setLabels(s, "B", revisionOf("B")));
    expectEvent(w.run(), "updated", 0);
    expectBackups(w, "B");
    expectUps(w, "B");
  });
}

const pullFailures = [
  ["every pull", true],
  ["the first pull", [1]],
  ["the second pull", [2]],
  ["the third pull", [3]],
];
for (const [name, rule] of pullFailures) {
  test(`gc-update: U17 ${name} failing: pull-failed, exit 0, no labels, no dump, no up, state unchanged`, (t) => {
    const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario: (s) => (s.fail.pull = rule) });
    const before = w.stateSnapshot();
    const r = w.run();
    expectEvent(r, "pull-failed", 0);
    expectNotUpdated(r);
    assert.deepStrictEqual(w.callsOf("imageInspect", "backup", "up"), []);
    assert.deepStrictEqual(w.stateSnapshot(), before);
    expectRunning(w, "A");
    w.setScenario((s) => delete s.fail.pull);
    expectEvent(w.run(), "updated", 0);
    expectUps(w, "B");
  });
}

test("gc-update: U18 dump failure: dump-failed, exit 1, nothing moved; the next tick dumps again and deploys", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario: (s) => (s.fail.backup = [1]) });
  const before = w.stateSnapshot();
  const r = w.run();
  expectEvent(r, "dump-failed", 1);
  expectNotUpdated(r);
  expectBackups(w, "B");
  assert.deepStrictEqual(w.callsOf("up"), []);
  assert.deepStrictEqual(w.stateSnapshot(), before, "no previous change, no override, no bad.revision");
  expectEvent(w.run(), "updated", 0);
  expectBackups(w, "B", "B");
  expectUps(w, "B");
  expectState(w, { current: "B", previous: "A" });
});

for (const [name, make] of [
  ["a missing file", () => {}],
  ["a file that isn't executable", (file) => fs.writeFileSync(file, "#!/bin/sh\nexit 0\n", { mode: 0o644 })],
]) {
  test(`gc-update: U18 GC_BACKUP_CMD is ${name}: dump-failed, exit 1, nothing moved`, (t) => {
    const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" } });
    const cmd = path.join(w.root, "not-a-backup-command");
    make(cmd);
    const before = w.stateSnapshot();
    expectEvent(w.run({ env: { GC_BACKUP_CMD: cmd } }), "dump-failed", 1);
    assert.deepStrictEqual(w.callsOf("up"), []);
    assert.deepStrictEqual(w.stateSnapshot(), before);
    expectEvent(w.run(), "updated", 0);
    expectUps(w, "B");
  });
}

for (const svc of SERVICES) {
  test(`gc-update: U19 ${svc} unhealthy: rolls back to current (A, not the older Z), records B as bad, exit 1`, (t) => {
    const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario: unhealthy("B", svc) });
    const r = w.run();
    expectEvent(r, "rolled-back", 1);
    expectNotUpdated(r);
    assert.ok(r.output.includes(revisionOf("B")), `the failed revision is logged (R11):\n${r.output}`);
    expectUps(w, "B", "A");
    const [first, second] = w.callsOf("up");
    assert.strictEqual(first.currentDigests, digestsFile("A"));
    assert.strictEqual(first.badRevision, null);
    assert.strictEqual(second.currentDigests, digestsFile("A"), "current is never written for a failed release");
    assert.strictEqual(second.previousDigests, digestsFile("A"));
    assert.strictEqual(second.badRevision, `${revisionOf("B")}\n`, "bad.revision is written before the rollback");
    expectRunning(w, "A");
    expectState(w, { current: "A", previous: "A", bad: "B" });
  });
}

test("gc-update: U20 none (no healthcheck) counts as failure", (t) => {
  const w = newWorld(t, { current: "A", remote: { main: "B" }, scenario: (s) => delete s.health[release("B").web] });
  const r = w.run();
  expectEvent(r, "rolled-back", 1);
  expectUps(w, "B", "A");
  expectState(w, { current: "A", previous: "A", bad: "B" });
});

test("gc-update: U20 starting until the deadline counts as failure, after waiting for that deadline", (t) => {
  const seconds = 4;
  const w = newWorld(t, {
    current: "A",
    remote: { main: "B" },
    scenario: (s) => {
      for (const svc of SERVICES) s.health[release("B")[svc]] = "starting";
    },
  });
  const started = Date.now();
  const r = w.run({ env: { GC_HEALTH_TIMEOUT: String(seconds) } });
  expectEvent(r, "rolled-back", 1);
  // A second of slack: a deadline counted in whole seconds (`date +%s`, SECONDS) can land that early.
  assert.ok(Date.now() - started >= (seconds - 1) * 1000, `gave up before GC_HEALTH_TIMEOUT, after ${Date.now() - started} ms`);
  expectUps(w, "B", "A");
  const calls = w.calls();
  const [firstUp, secondUp] = calls.flatMap((c, i) => (c.kind === "up" ? [i] : []));
  const reads = calls.slice(firstUp, secondUp).filter((c) => c.kind === "inspectHealth").map((c) => c.argv[3]);
  assert.ok(new Set(reads).size < reads.length, `it polls: a container's health is read more than once: ${reads}`);
  expectState(w, { current: "A", previous: "A", bad: "B" });
});

test("gc-update: U20 starting, then healthy before the deadline, is a success", (t) => {
  const b = release("B");
  const w = newWorld(t, {
    current: "A",
    remote: { main: "B" },
    scenario: (s) => {
      for (const svc of SERVICES) s.health[b[svc]] = "starting";
      // Whichever service is read first sees `starting`, so a one-shot check can't pass by luck.
      s.healthLater = { afterReads: 1, health: Object.fromEntries(SERVICES.map((svc) => [b[svc], "healthy"])) };
    },
  });
  expectEvent(w.run({ env: { GC_HEALTH_TIMEOUT: "30" } }), "updated", 0);
  expectUps(w, "B");
  expectState(w, { current: "B", previous: "A" });
});

const notWhatWasAsked = [
  ["a healthy container still on the old image", { api: [refsOf("A").api] }],
  ["two healthy containers for one service", { api: [refsOf("B").api, refsOf("B").api] }],
  ["no container for one service", { api: [] }],
];
for (const [name, running] of notWhatWasAsked) {
  test(`gc-update: U20 healthy status isn't enough: ${name} counts as failure`, (t) => {
    const w = newWorld(t, { current: "A", remote: { main: "B" }, scenario: (s) => (s.afterUp = { nth: 1, running }) });
    const r = w.run();
    expectEvent(r, "rolled-back", 1);
    expectUps(w, "B", "A");
    expectRunning(w, "A");
    expectState(w, { current: "A", previous: "A", bad: "B" });
  });
}

test("gc-update: U21 a non-zero up rolls back at once, with no health wait", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario: (s) => (s.fail.up = [1]) });
  const r = w.run();
  expectEvent(r, "rolled-back", 1);
  expectNotUpdated(r);
  expectUps(w, "B", "A");
  const calls = w.calls();
  const [firstUp, secondUp] = calls.flatMap((c, i) => (c.kind === "up" ? [i] : []));
  assert.deepStrictEqual(calls.slice(firstUp + 1, secondUp).map((c) => c.kind), [], "straight from the failed up to the rollback");
  assert.strictEqual(calls[secondUp].badRevision, `${revisionOf("B")}\n`);
  expectRunning(w, "A");
  expectState(w, { current: "A", previous: "A", bad: "B" });
});

test("gc-update: U21 a non-zero up on a first run: no-rollback-point, one up", (t) => {
  const w = newWorld(t, { remote: { main: "B" }, scenario: (s) => (s.fail.up = true) });
  const r = w.run();
  expectEvent(r, "no-rollback-point", 1);
  expectUps(w, "B");
  expectState(w, { bad: "B" });
});

// D-1, Trevor's decision on 2026-11-08: a success never clears bad.revision. This test used to assert
// the opposite. The file keeps its content until the next failure overwrites it.
test("gc-update: U22 a bad revision is skipped; a newer one deploys and leaves the file alone; the next failure overwrites it", (t) => {
  const w = newWorld(t, {
    current: "A",
    previous: "Z",
    remote: { main: "B" },
    releases: ["C", "D"],
    scenario: (s) => {
      unhealthy("B")(s);
      unhealthy("D")(s);
    },
  });
  expectEvent(w.run(), "rolled-back", 1);
  expectState(w, { current: "A", previous: "A", bad: "B" });
  const before = w.stateSnapshot();
  const callsBefore = w.calls().length;
  const skip = w.run();
  expectEvent(skip, "skip-bad-revision", 0);
  assert.match(skip.lines.find((l) => l.startsWith("gc-update: skip-bad-revision")), /bad\.revision/, "says what to delete to retry");
  assert.deepStrictEqual(w.calls().slice(callsBefore).filter((c) => ["backup", "up"].includes(c.kind)), []);
  assert.deepStrictEqual(w.stateSnapshot(), before);
  expectRunning(w, "A");
  pointMain(w, "C");
  expectEvent(w.run(), "updated", 0);
  expectBackups(w, "B", "C");
  expectUps(w, "B", "A", "C");
  expectRunning(w, "C");
  expectState(w, { current: "C", previous: "A", bad: "B" });
  pointMain(w, "D");
  expectEvent(w.run(quickFailure), "rolled-back", 1);
  expectRunning(w, "C");
  expectState(w, { current: "C", previous: "C", bad: "D" });
});

test("gc-update: U22 D-1: after pin then unpin, the known-bad revision is skipped, not deployed a second time", (t) => {
  const w = newWorld(t, { current: "A", remote: { main: "B", "sha-c": "C" }, scenario: unhealthy("B") });
  expectEvent(w.run(quickFailure), "rolled-back", 1);
  fs.writeFileSync(w.pinFile, "GC_TAG=sha-c\n");
  expectEvent(w.run(), "updated", 0);
  expectRunning(w, "C");
  expectState(w, { current: "C", previous: "A", bad: "B" });
  fs.rmSync(w.pinFile);
  expectEvent(w.run(), "skip-bad-revision", 0);
  expectBackups(w, "B", "C");
  expectUps(w, "B", "A", "C");
  expectRunning(w, "C");
  expectState(w, { current: "C", previous: "A", bad: "B" });
});

test("gc-update: U22 a pinned revision that is bad is skipped too; deleting bad.revision retries it", (t) => {
  const w = newWorld(t, { current: "A", badRevision: revisionOf("B"), remote: { main: "A", "sha-b": "B" }, tagFile: "GC_TAG=sha-b\n" });
  const before = w.stateSnapshot();
  const skip = w.run();
  expectEvent(skip, "skip-bad-revision", 0);
  assert.match(skip.lines.find((l) => l.startsWith("gc-update: skip-bad-revision")), /bad\.revision/, "says what to delete to retry");
  assert.deepStrictEqual(w.callsOf("backup", "up"), []);
  assert.deepStrictEqual(w.stateSnapshot(), before);
  fs.rmSync(w.state("bad.revision"));
  expectEvent(w.run(), "updated", 0);
  expectUps(w, "B");
  expectState(w, { current: "B", previous: "A" });
});

const rollbackUpFails = (s) => {
  unhealthy("B")(s);
  s.fail.up = [2];
};
const rollbackPaths = [
  ["after a health failure", "rolled-back", unhealthy("B")],
  ["after a non-zero up", "rolled-back", (s) => (s.fail.up = [1])],
  ["when the rollback fails too", "rollback-failed", rollbackUpFails],
];
for (const [name, event, scenario] of rollbackPaths) {
  test(`gc-update: U23 no restore ${name}: one dump, and no mysql, zcat or gunzip (R12)`, (t) => {
    const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario });
    expectEvent(w.run(), event, 1);
    expectBackups(w, "B");
    assert.deepStrictEqual([...new Set(w.calls().map((c) => c.tool))].sort(), ["backup", "docker"]);
  });
}

const failedRollbacks = [
  ["the old release is unhealthy too", (s) => {
    unhealthy("B")(s);
    unhealthy("A")(s);
  }],
  ["the rollback's up fails", rollbackUpFails],
  ["both ups fail", (s) => (s.fail.up = [1, 2])],
];
for (const [name, scenario] of failedRollbacks) {
  test(`gc-update: U24 rollback fails (${name}): rollback-failed, exit 1, current unchanged, no more ups`, (t) => {
    const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario });
    const r = w.run();
    expectEvent(r, "rollback-failed", 1);
    assert.doesNotMatch(r.output, /^gc-update: (rolled-back|updated)/m);
    expectUps(w, "B", "A");
    expectState(w, { current: "A", previous: "A", bad: "B" });
  });
}

// --- Interrupted runs (R13, R15). --------------------------------------------------------------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const lockIsFree = (w) => new Promise((resolve) => spawn("flock", ["-n", w.lockFile, "true"]).on("exit", (code) => resolve(code === 0)));
const expectLogFormat = (r) => {
  for (const line of r.lines) assert.match(line, /^gc-update: /, `every line follows the log format:\n${r.output}`);
};
const eventsOf = (r) => r.lines.map((line) => line.split(" ")[1]);
const webOnB = (s) => {
  s.running.web = [refsOf("B").web];
};

// A real crash: the script runs on its own process group until the stub blocks at scenario.blockAt,
// then the whole group gets SIGKILL from here. Killing only the script would leave the stub holding
// the lock's fd. world.spawnGroup kills the group when the test ends, whatever happened. Returns the
// killed run's output.
const killAtBlock = async (w) => {
  assert.ok(fs.existsSync(SCRIPT), "deploy/vm/gc-update.sh does not exist yet");
  const outFile = path.join(w.root, "killed-run.out");
  const out = fs.openSync(outFile, "w");
  const child = w.spawnGroup(SCRIPT, [], { cwd: w.root, stdio: ["ignore", out, out] });
  fs.closeSync(out);
  let ended = null;
  const exited = new Promise((resolve) =>
    child.on("exit", (code, signal) => {
      ended = { code, signal };
      resolve();
    })
  );
  for (let i = 0; i < 800 && !ended && !fs.existsSync(w.blockMarker); i += 1) await sleep(25);
  const output = () => fs.readFileSync(outFile, "utf8");
  assert.ok(fs.existsSync(w.blockMarker), `the run never reached the blocked call, ended ${JSON.stringify(ended)}:\n${output()}`);
  process.kill(-child.pid, "SIGKILL");
  await exited;
  assert.strictEqual(ended.signal, "SIGKILL", output());
  let free = false;
  for (let i = 0; i < 200 && !free; i += 1) {
    free = await lockIsFree(w);
    if (!free) await sleep(25);
  }
  assert.ok(free, "the killed group still holds the lock");
  assert.deepStrictEqual(violations(w.calls()), [], `harness rules broken\n${output()}`);
  return output();
};

// What one tick that re-applies `current` must have done: `from` is the call count when it started.
const expectReapplied = (w, r, name, from = 0) => {
  expectEvent(r, "reapplied", 0);
  const events = eventsOf(r);
  assert.ok(events.includes("reapplying-current") && events.indexOf("reapplying-current") < events.indexOf("reapplied"), r.output);
  expectLogFormat(r);
  const tick = w.calls().slice(from);
  const notAllowed = ["imagetools", "buildxVersion", "pull", "imageInspect", "backup", "imageLs", "imageRm"];
  assert.deepStrictEqual(tick.filter((c) => notAllowed.includes(c.kind)).map((c) => c.kind), [], "recovery reads no registry, pulls, dumps and prunes nothing");
  const upAt = tick.findIndex((c) => c.kind === "up");
  assert.ok(upAt > 0 && tick.slice(0, upAt).some((c) => c.kind === "ps"), "it looked at what is running, then ran up");
  assert.deepStrictEqual(tick.filter((c) => c.kind === "up").map((c) => overrideRefs(c.override)), [refsOf(name)], "one up, from current.digests");
  assert.strictEqual(new Set(tick.slice(upAt).filter((c) => c.kind === "inspectHealth").map((c) => c.argv[3])).size, SERVICES.length, "it waited for every service's health");
  expectRunning(w, name);
};

test("gc-update: U25 running isn't current (web new, api old): re-applies current, no dump, no pull, state byte-identical", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", badRevision: revisionOf("Y"), remote: { main: "B" }, scenario: webOnB });
  expectReapplied(w, w.run(), "A");
  expectState(w, { current: "A", previous: "Z", bad: "Y" });
});

const interrupted = [
  ["during the first up, only web recreated", { kind: "up", nth: 1, applyServices: ["web"] }, { web: "B", api: "A", rules: "A" }],
  ["in the health wait, everything already new", { kind: "inspectHealth", nth: 1 }, { web: "B", api: "B", rules: "B" }],
];
for (const [name, blockAt, left] of interrupted) {
  test(`gc-update: U26 real SIGKILL ${name}: the next tick re-applies current, the one after updates`, async (t) => {
    const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario: (s) => (s.blockAt = blockAt) });
    assert.doesNotMatch(await killAtBlock(w), /^gc-update: updated/m);
    assert.deepStrictEqual(w.scenario().running, perService((s) => [refsOf(left[s])[s]]), "the kill left this running");
    expectState(w, { current: "A", previous: "A" });
    const from = w.calls().length;
    expectReapplied(w, w.run(), "A", from);
    expectState(w, { current: "A", previous: "A" });
    expectEvent(w.run(), "updated", 0);
    expectBackups(w, "B", "B");
    expectUps(w, "B", "A", "B");
    expectRunning(w, "B");
    expectState(w, { current: "B", previous: "A" });
  });
}

test("gc-update: U27 real SIGKILL during the rollback's up: bad.revision is already there; next tick re-applies, the one after skips", async (t) => {
  const w = newWorld(t, {
    current: "A",
    previous: "Z",
    remote: { main: "B" },
    scenario: (s) => {
      unhealthy("B")(s);
      s.blockAt = { kind: "up", nth: 2, applyServices: ["web"] };
    },
  });
  await killAtBlock(w);
  assert.strictEqual(w.callsOf("up")[1].badRevision, `${revisionOf("B")}\n`, "written before the rollback's up");
  assert.deepStrictEqual(w.scenario().running, { web: [refsOf("A").web], api: [refsOf("B").api], rules: [refsOf("B").rules] });
  expectState(w, { current: "A", previous: "A", bad: "B" });
  const from = w.calls().length;
  expectReapplied(w, w.run(), "A", from);
  expectState(w, { current: "A", previous: "A", bad: "B" });
  expectEvent(w.run(), "skip-bad-revision", 0);
  expectBackups(w, "B");
  expectUps(w, "B", "A", "A");
  expectRunning(w, "A");
  expectState(w, { current: "A", previous: "A", bad: "B" });
});

test("gc-update: U28 recovery with the registry down: re-applies with no buildx call; the next tick is registry-unreachable", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", running: null, remote: { main: "B" }, scenario: (s) => (s.fail.imagetools = true) });
  expectReapplied(w, w.run(), "A");
  expectState(w, { current: "A", previous: "Z" });
  expectEvent(w.run(), "registry-unreachable", 0);
  expectUps(w, "A");
});

const notOnePerService = [
  ["U29 two containers for one service", (s) => (s.running.api = [refsOf("A").api, refsOf("A").api])],
  ["U29 no container for one service", (s) => (s.running.rules = [])],
  ["U30 a running value without @sha256: (a hand-started :main)", (s) => (s.running = perService((svc) => [`${repoOf(svc)}:main`]))],
];
for (const [name, scenario] of notOnePerService) {
  test(`gc-update: ${name} counts as a mismatch: re-applies current`, (t) => {
    const w = newWorld(t, { current: "A", previous: "Z", scenario });
    expectReapplied(w, w.run(), "A");
    expectState(w, { current: "A", previous: "Z" });
  });
}

test("gc-update: U31 re-apply unhealthy: reapply-failed, exit 1, state unchanged; the next tick goes on to the normal check", (t) => {
  const w = newWorld(t, {
    current: "A",
    previous: "Z",
    badRevision: revisionOf("Y"),
    scenario: (s) => {
      webOnB(s);
      unhealthy("A", "api")(s);
    },
  });
  const r = w.run({ env: { GC_HEALTH_TIMEOUT: "0" } });
  expectEvent(r, "reapply-failed", 1);
  assert.doesNotMatch(r.output, /^gc-update: reapplied/m);
  expectUps(w, "A");
  expectBackups(w);
  expectState(w, { current: "A", previous: "Z", bad: "Y" });
  expectEvent(w.run(), "noop", 0);
  expectUps(w, "A");
  expectState(w, { current: "A", previous: "Z", bad: "Y" });
});

test("gc-update: U31 re-apply's up fails: reapply-failed, exit 1, state unchanged; the next tick tries again", (t) => {
  const w = newWorld(t, {
    current: "A",
    previous: "Z",
    remote: { main: "B" },
    scenario: (s) => {
      webOnB(s);
      s.fail.up = [1];
    },
  });
  expectEvent(w.run(), "reapply-failed", 1);
  assert.deepStrictEqual(w.callsOf("imagetools", "pull", "backup"), []);
  expectState(w, { current: "A", previous: "Z" });
  assert.deepStrictEqual(w.scenario().running.web, [refsOf("B").web], "the failed up changed nothing");
  const from = w.calls().length;
  expectReapplied(w, w.run(), "A", from);
  expectState(w, { current: "A", previous: "Z" });
});

// A stopped or created-but-never-started container counts as missing, even on the right digest.
// Mutation: restoring `ps -a` must fail U36. The harness rejects it as an unknown call; with that rule
// lifted, `ps -a` sees the stopped container as a match and the tick logs noop, which U36 also refuses.
test("gc-update: U36 web stopped on the right digest: re-applies current, no dump, no registry call, state byte-identical", (t) => {
  const w = newWorld(t, {
    current: "A",
    previous: "Z",
    badRevision: revisionOf("Y"),
    scenario: (s) => {
      s.running.web = [];
      s.stopped.web = [refsOf("A").web];
    },
  });
  expectReapplied(w, w.run(), "A");
  assert.deepStrictEqual(w.scenario().stopped, {}, "up started it again");
  expectState(w, { current: "A", previous: "Z", bad: "Y" });
});

test("gc-update: U36 real SIGKILL mid-up leaves web stopped on the old digest: the next tick re-applies current", async (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario: (s) => (s.blockAt = { kind: "up", nth: 1, stopServices: ["web"] }) });
  await killAtBlock(w);
  assert.deepStrictEqual(w.scenario().running, { web: [], api: [refsOf("A").api], rules: [refsOf("A").rules] });
  assert.deepStrictEqual(w.scenario().stopped, { web: [refsOf("A").web] });
  expectState(w, { current: "A", previous: "A" });
  const from = w.calls().length;
  expectReapplied(w, w.run(), "A", from);
  assert.deepStrictEqual(w.scenario().stopped, {});
  expectState(w, { current: "A", previous: "A" });
});

// --- Prune (Decision 4). ------------------------------------------------------------------------

const seedLocal = (s, name) => {
  for (const svc of SERVICES) s.localImages.push(`${repoOf(svc)} ${release(name)[svc]}`);
};
const refsList = (...names) => names.flatMap((name) => Object.values(refsOf(name))).sort();
const removed = (w) => w.callsOf("imageRm").map((c) => c.argv[2]).sort();
const expectNoPruneWarning = (r) => assert.doesNotMatch(r.output, /prune-warning/);

test("gc-update: U32 prune removes only digests outside current and previous, from the three repos, last of all", (t) => {
  const w = newWorld(t, {
    current: "A",
    previous: "Z",
    badRevision: revisionOf("Y"),
    remote: { main: "B" },
    releases: ["O"],
    scenario: (s) => seedLocal(s, "O"),
  });
  const r = w.run();
  expectEvent(r, "updated", 0);
  expectNoPruneWarning(r);
  expectLogFormat(r);
  assert.deepStrictEqual(removed(w), refsList("Z", "O"));
  const calls = w.calls();
  const prune = calls.slice(calls.findIndex((c) => c.kind === "imageLs"));
  assert.deepStrictEqual([...new Set(prune.map((c) => c.kind))].sort(), ["imageLs", "imageRm"], "nothing runs after the prune starts");
  assert.deepStrictEqual(prune.filter((c) => c.kind === "imageLs").map((c) => c.argv[5]).sort(), SERVICES.map(repoOf).sort());
  for (const c of prune) {
    assert.strictEqual(c.currentDigests, digestsFile("B"), "current is written before the prune");
    assert.strictEqual(c.previousDigests, digestsFile("A"));
    assert.strictEqual(c.badRevision, `${revisionOf("Y")}\n`, "a success leaves bad.revision alone (D-1)");
  }
  expectState(w, { current: "B", previous: "A", bad: "Y" });
  const store = SERVICES.flatMap((svc) => w.docker("image", "ls", "--digests", "--format", "{{.Repository}} {{.Digest}}", repoOf(svc)).stdout.split("\n").filter(Boolean));
  assert.deepStrictEqual(store.map((row) => row.replace(" ", "@")).sort(), refsList("A", "B"), "only current and previous are left");
});

test("gc-update: U32 a first run has no previous.digests: it keeps the new release and logs no warning", (t) => {
  const w = newWorld(t, { remote: { main: "B" }, releases: ["O"], scenario: (s) => seedLocal(s, "O") });
  const r = w.run();
  expectEvent(r, "updated", 0);
  expectNoPruneWarning(r);
  assert.deepStrictEqual(removed(w), refsList("O"));
  expectState(w, { current: "B" });
});

test("gc-update: U33 ECS, mysql and malformed rows mixed into a repo's listing are never removed", (t) => {
  const digest = (name) => `sha256:${hex("sha256", name)}`;
  const stray = [
    `ghcr.io/other-org/ecs-api ${digest("ecs-api")}`,
    `ghcr.io/humanities-ai/ecs-web ${digest("ecs-web")}`,
    `mysql ${digest("mysql")}`,
    `docker.io/library/mysql ${digest("library-mysql")}`,
    `${repoOf("web")}-extra ${digest("prefix-of-a-repo")}`,
    `${repoOf("web")} <none>`,
    `${repoOf("api")} sha256:abc123`,
    "<none> <none>",
  ];
  const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario: (s) => (s.extraImageRows = stray) });
  const r = w.run();
  expectEvent(r, "updated", 0);
  expectNoPruneWarning(r);
  assert.strictEqual(w.callsOf("imageLs").length, SERVICES.length);
  assert.deepStrictEqual(removed(w), refsList("Z"), "the real stale digests go, the stray rows stay");
});

const pruneFailures = [
  ["an image rm fails: the others are still tried", (s) => (s.fail.imageRm = [1]), () => refsList("Z")],
  ["image ls fails", (s) => (s.fail.imageLs = true), () => []],
];
for (const [name, scenario, attempted] of pruneFailures) {
  test(`gc-update: U34 ${name}: exit 0, updated, prune-warning, no rollback, current is new`, (t) => {
    const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario });
    const r = w.run();
    expectEvent(r, "updated", 0);
    expectEvent(r, "prune-warning", 0);
    assert.ok(eventsOf(r).indexOf("updated") < eventsOf(r).indexOf("prune-warning"), r.output);
    expectLogFormat(r);
    assert.deepStrictEqual(removed(w), attempted());
    expectUps(w, "B");
    expectRunning(w, "B");
    expectState(w, { current: "B", previous: "A" });
  });
}

// One world through every tick that must not prune, in one test for runtime. It ends on a successful
// update, so a world with nothing to prune can't pass: what was left stays until then, the failed
// release's image included (Decision 4).
test("gc-update: U35 no prune on re-apply, no-op, rollback or skip; the next successful update prunes what was left", (t) => {
  const w = newWorld(t, {
    current: "A",
    previous: "Z",
    releases: ["B", "C", "O"],
    scenario: (s) => {
      seedLocal(s, "O");
      webOnB(s);
      unhealthy("B")(s);
    },
  });
  const tick = (event, status) => {
    expectEvent(w.run(), event, status);
    assert.deepStrictEqual(w.callsOf("imageLs", "imageRm").map((c) => c.argv.join(" ")), [], `no prune on ${event}`);
  };
  tick("reapplied", 0);
  tick("noop", 0);
  pointMain(w, "B");
  tick("rolled-back", 1);
  tick("skip-bad-revision", 0);
  pointMain(w, "C");
  expectEvent(w.run(), "updated", 0);
  assert.deepStrictEqual(removed(w), refsList("Z", "O", "B"));
  expectState(w, { current: "C", previous: "A", bad: "B" });
});

// --- The review's fixes: full disks, compose's stderr, the rollback file, a symlinked updater. ----

const STATE_FILES = ["bad.revision", "current.digests", "digests.override.yml", "digests.rollback.yml", "previous.digests"];
const stateBytes = (w) => Object.fromEntries(w.stateNames().map((n) => [n, fs.readFileSync(w.state(n), "utf8")]));
// Names first: a temp file left behind may be a symlink to /dev/full, and reading that never ends.
const expectUntouched = (w, before) => {
  assert.deepStrictEqual(w.stateNames(), Object.keys(before).sort(), "no temp file stays behind");
  assert.deepStrictEqual(stateBytes(w), before, "no state file is truncated or changed");
};
const expectOnlyStateFiles = (w) =>
  assert.deepStrictEqual(w.stateNames().filter((n) => !STATE_FILES.includes(n)), [], "no temp file stays behind");

test("gc-update: U37 write_atomic on a real ENOSPC: nothing truncated, no temp file, mv never reached, state-write-failed", (t) => {
  const w = newWorld(t, { stateTools: true, current: "A", previous: "Z", badRevision: revisionOf("Y"), remote: { main: "B" } });
  const before = stateBytes(w);
  w.setDiskFull(true);
  const r = w.run();
  expectUntouched(w, before);
  assert.deepStrictEqual(w.callsOf("mv"), [], "a failed write never reaches mv");
  expectEvent(r, "state-write-failed", 1);
  assert.deepStrictEqual(w.callsOf("up"), []);
});

test("gc-update: U37 write_atomic on success: every state file is a temp file in the state dir, synced, then moved", (t) => {
  const w = newWorld(t, { stateTools: true, current: "A", remote: { main: "B" } });
  expectEvent(w.run(), "updated", 0);
  const tools = w.callsOf("sync", "mv");
  const moved = tools.filter((c) => c.kind === "mv").map((c) => path.basename(c.argv.at(-1)));
  for (const name of ["previous.digests", "digests.override.yml", "current.digests"]) {
    assert.ok(moved.includes(name), `${name} is moved into place, moved: ${moved}`);
  }
  let synced = false;
  for (const c of tools) {
    if (c.kind === "sync") {
      synced = true;
    } else {
      assert.ok(synced, `sync comes before: mv ${c.argv.join(" ")}`);
      assert.strictEqual(path.dirname(c.argv.at(-2)), w.stateDir, "the temp file is on the same filesystem, so mv is atomic");
      synced = false;
    }
  }
});

test("gc-update: U37 a missing state directory is created 0700 on a first run (fresh VM), and the deploy goes through", (t) => {
  const w = newWorld(t, { remote: { main: "B" } });
  fs.rmdirSync(w.stateDir);
  expectEvent(w.run(), "updated", 0);
  assert.strictEqual((fs.statSync(w.stateDir).mode & 0o777).toString(8), "700");
  expectState(w, { current: "B" });
});

// world.run refuses the canary in any output, so these need no canary check of their own.
test("gc-update: U38 a successful up's noise goes nowhere, whatever it holds", (t) => {
  const noise = `failed to read /etc/gc/api.envf: line 4: unterminated quoted value "mysql://gc:${CANARY}@mysql/gc\n`;
  const w = newWorld(t, { current: "A", remote: { main: "B" }, scenario: (s) => (s.upNoise = noise) });
  const r = w.run();
  expectEvent(r, "updated", 0);
  expectLogFormat(r);
});

const failingUps = [
  ["the deploy's up", { current: "A", remote: { main: "B" } }, "rolled-back"],
  ["recovery's up", { current: "A", remote: { main: "A" }, running: "B" }, "reapply-failed"],
];
for (const [name, opts, event] of failingUps) {
  test(`gc-update: U38 ${name} fails: compose-up-failed exit=<n>, no canary, every line in the log format`, (t) => {
    const noise = `unexpected character "$" in variable name "K$Y=${CANARY}"\n`;
    const w = newWorld(t, { ...opts, scenario: (s) => Object.assign(s, { upNoise: noise, upExit: { nth: 1, code: 17 } }) });
    const r = w.run();
    expectEvent(r, event, 1);
    assert.match(r.output, /^gc-update: compose-up-failed(\s.*)?\sexit=17(\s|$)/m);
    expectLogFormat(r);
  });
}

test("gc-update: U39 full disk during a failed update: state-write-failed, and it still rolls back to current by moving the rollback file", (t) => {
  const w = newWorld(t, {
    stateTools: true,
    current: "A",
    previous: "Z",
    badRevision: revisionOf("Y"),
    remote: { main: "B" },
    scenario: (s) => {
      unhealthy("B")(s);
      s.diskFullAfterUp = true;
    },
  });
  const r = w.run(quickFailure);
  expectEvent(r, "state-write-failed", 1);
  expectEvent(r, "rolled-back", 1);
  assert.ok(eventsOf(r).indexOf("state-write-failed") < eventsOf(r).indexOf("rolled-back"), r.output);
  expectUps(w, "B", "A");
  expectRunning(w, "A");
  const calls = w.calls();
  const [firstUp, secondUp] = calls.flatMap((c, i) => (c.kind === "up" ? [i] : []));
  const moves = calls.slice(firstUp, secondUp).filter((c) => c.kind === "mv").map((c) => c.argv.slice(-2));
  assert.deepStrictEqual(moves, [[w.state("digests.rollback.yml"), w.state("digests.override.yml")]], "a rollback needs no new disk space");
  assert.deepStrictEqual(w.stateNames(), ["bad.revision", "current.digests", "digests.override.yml", "previous.digests"]);
  expectState(w, { current: "A", previous: "A", bad: "Y" });
});

test("gc-update: U39 full disk on a first run's failure: state-write-failed, then no-rollback-point, one up", (t) => {
  const w = newWorld(t, {
    stateTools: true,
    remote: { main: "B" },
    scenario: (s) => {
      unhealthy("B")(s);
      s.diskFullAfterUp = true;
    },
  });
  const r = w.run(quickFailure);
  expectEvent(r, "state-write-failed", 1);
  expectEvent(r, "no-rollback-point", 1);
  expectUps(w, "B");
  assert.deepStrictEqual(w.stateNames(), ["digests.override.yml"]);
});

for (const file of ["previous.digests", "digests.rollback.yml", "digests.override.yml"]) {
  test(`gc-update: U40 ${file} can't be written: state-write-failed, exit 1, no up, no temp file, current unchanged`, (t) => {
    const w = newWorld(t, { stateTools: true, current: "A", previous: "Z", remote: { main: "B" } });
    w.failMvTo(file);
    const r = w.run();
    expectEvent(r, "state-write-failed", 1);
    expectNotUpdated(r);
    assert.deepStrictEqual(w.callsOf("up"), []);
    expectOnlyStateFiles(w);
    assert.strictEqual(stateFile(w, "current.digests"), digestsFile("A"));
    expectRunning(w, "A");
  });
}

test("gc-update: U40 current.digests can't be written after a healthy deploy: state-write-failed, no prune; with space back it re-applies, then updates", (t) => {
  const w = newWorld(t, {
    stateTools: true,
    current: "A",
    previous: "Z",
    remote: { main: "B" },
    scenario: (s) => (s.diskFullAfterUp = true),
  });
  const r = w.run();
  expectEvent(r, "state-write-failed", 1);
  expectNotUpdated(r);
  assert.deepStrictEqual(w.callsOf("imageLs", "imageRm"), [], "no prune");
  expectOnlyStateFiles(w);
  expectRunning(w, "B");
  expectState(w, { current: "A", previous: "A" });
  w.setDiskFull(false);
  w.setScenario((s) => delete s.diskFullAfterUp);
  const from = w.calls().length;
  expectReapplied(w, w.run(), "A", from);
  expectState(w, { current: "A", previous: "A" });
  expectEvent(w.run(), "updated", 0);
  expectUps(w, "B", "A", "B");
  expectState(w, { current: "B", previous: "A" });
});

test("gc-update: U40 recovery can't write the override: reapply-failed reason=state-write, exit 1, no up; it recovers with space back", (t) => {
  const w = newWorld(t, { stateTools: true, current: "A", previous: "Z", badRevision: revisionOf("Y"), remote: { main: "A" }, scenario: webOnB });
  fs.writeFileSync(w.state("digests.override.yml"), "services: {}\n");
  const before = stateBytes(w);
  w.setDiskFull(true);
  const r = w.run();
  expectUntouched(w, before);
  expectEvent(r, "reapply-failed", 1);
  assert.match(r.output, /^gc-update: reapply-failed(\s.*)?\sreason=state-write(\s|$)/m);
  assert.deepStrictEqual(w.callsOf("up"), []);
  w.setDiskFull(false);
  const from = w.calls().length;
  expectReapplied(w, w.run(), "A", from);
  expectState(w, { current: "A", previous: "Z", bad: "Y" });
});

test("gc-update: U41 digests.rollback.yml holds current when up runs, and is gone after a successful update", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" } });
  expectEvent(w.run(), "updated", 0);
  const [{ rollback }] = w.callsOf("up");
  assert.notStrictEqual(rollback, null, "digests.rollback.yml exists before any container is touched");
  assert.deepStrictEqual(overrideRefs(rollback), refsOf("A"));
  assert.strictEqual(rollback.match(/image:/g).length, SERVICES.length, `only the three services:\n${rollback}`);
  assert.deepStrictEqual(w.stateNames(), ["current.digests", "digests.override.yml", "previous.digests"]);
});

test("gc-update: U41 a rollback moves digests.rollback.yml over the override, and the file is gone", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario: unhealthy("B") });
  expectEvent(w.run(quickFailure), "rolled-back", 1);
  const [first, second] = w.callsOf("up");
  assert.notStrictEqual(first.rollback, null, "digests.rollback.yml exists before any container is touched");
  assert.deepStrictEqual(overrideRefs(first.rollback), refsOf("A"));
  assert.strictEqual(second.override, first.rollback, "the rollback's up uses that very file");
  assert.strictEqual(second.rollback, null);
  assert.deepStrictEqual(w.stateNames(), ["bad.revision", "current.digests", "digests.override.yml", "previous.digests"]);
});

test("gc-update: U41 a first run has no rollback point: no file at up, and a stale one left by a crash isn't used", (t) => {
  const fresh = newWorld(t, { remote: { main: "B" } });
  expectEvent(fresh.run(), "updated", 0);
  assert.strictEqual(fresh.callsOf("up")[0].rollback, null);
  const stale = newWorld(t, { remote: { main: "B" }, releases: ["Z"], scenario: unhealthy("B") });
  const z = refsOf("Z");
  fs.writeFileSync(stale.state("digests.rollback.yml"), `services:\n${SERVICES.map((s) => `  ${s}: { image: "${z[s]}" }\n`).join("")}`);
  expectEvent(stale.run(quickFailure), "no-rollback-point", 1);
  expectUps(stale, "B");
});

// failMvTo("digests.override.yml") would fail at step 11. This one matches the source file as well, so only
// step 13's own mv fails: `up` of the bad release has already run, and the temp-file writes all go through.
test("gc-update: U41 only step 13's mv fails: rollback-failed, exit 1, no second up of the bad release, current unchanged", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, scenario: unhealthy("B") });
  w.fakeTool(
    "mv",
    `for a in "$@"; do src=$dest; dest=$a; done
if [ "$(basename -- "$src")" = digests.rollback.yml ] && [ "$(basename -- "$dest")" = digests.override.yml ]; then exit 1; fi
exec '${REAL_TOOL.mv}' "$@"`
  );
  const r = w.run(quickFailure);
  expectEvent(r, "rollback-failed", 1);
  assert.doesNotMatch(r.output, /^gc-update: (rolled-back|updated)/m);
  expectLogFormat(r);
  assert.deepStrictEqual(w.callsOf("mv").at(-1).argv.slice(-2), [w.state("digests.rollback.yml"), w.state("digests.override.yml")], "step 13 tried the mv");
  expectUps(w, "B");
  expectRunning(w, "B");
  expectState(w, { current: "A", previous: "A", bad: "B" });
  const from = w.calls().length;
  expectReapplied(w, w.run(), "A", from);
  expectEvent(w.run(), "skip-bad-revision", 0);
  expectUps(w, "B", "A");
});

// Fails for that one file, with the message real rm prints, which must not reach the log either.
const rmCantRemoveRollback = `for a in "$@"; do
  if [ "$(basename -- "$a")" = digests.rollback.yml ]; then
    echo "rm: cannot remove '$a': Read-only file system" >&2
    exit 1
  fi
done
exec '${REAL_TOOL.rm}' "$@"`;
const triedToRemoveRollback = (w) =>
  assert.ok(w.callsOf("rm").some((c) => c.argv.includes(w.state("digests.rollback.yml"))), "the script tried to remove the rollback file");

test("gc-update: U43 the rollback file can't be removed after a healthy deploy: state-cleanup-warning, updated, exit 0, prune runs, current is new", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" } });
  w.fakeTool("rm", rmCantRemoveRollback);
  const r = w.run();
  expectEvent(r, "updated", 0);
  expectLogFormat(r);
  assert.deepStrictEqual(eventsOf(r), ["state-cleanup-warning", "updated"], r.output);
  triedToRemoveRollback(w);
  assert.deepStrictEqual(removed(w), refsList("Z"), "prune still runs");
  expectRunning(w, "B");
  expectState(w, { current: "B", previous: "A" });
  assert.deepStrictEqual(overrideRefs(stateFile(w, "digests.rollback.yml")), refsOf("A"), "the leftover is still there");
});

test("gc-update: U43 with that leftover the next tick is a noop, and a later failed update rolls back to the new current, not to the leftover", (t) => {
  const w = newWorld(t, { current: "A", previous: "Z", remote: { main: "B" }, releases: ["C"], scenario: unhealthy("C") });
  w.fakeTool("rm", rmCantRemoveRollback);
  expectEvent(w.run(), "updated", 0);
  assert.deepStrictEqual(overrideRefs(stateFile(w, "digests.rollback.yml")), refsOf("A"), "the leftover holds the old release");

  const noop = w.run();
  expectEvent(noop, "noop", 0);
  assert.deepStrictEqual(eventsOf(noop), ["noop"], noop.output);
  expectUps(w, "B");
  expectRunning(w, "B");

  pointMain(w, "C");
  const failed = w.run(quickFailure);
  expectEvent(failed, "rolled-back", 1);
  expectLogFormat(failed);
  expectUps(w, "B", "C", "B");
  expectRunning(w, "B");
  expectState(w, { current: "B", previous: "B", bad: "C" });
});

// Real sync, checked on this box: exit 1 when it can't sync the file, and exit 0 with no operand, because a bare
// sync(2) has no way to report an error. So a fallback to it would forgive every failed fsync.
const syncFailsOnFile = `if [ $# -gt 0 ]; then
  echo "sync: error syncing '$1': Input/output error" >&2
  exit 1
fi
exit 0`;
const syncFailures = [
  ["the rollback point's first write", "previous", { current: "A", previous: "Z", badRevision: revisionOf("Y"), remote: { main: "B" } }],
  ["a first run's deploy override", "override", { remote: { main: "B" } }],
];
for (const [name, step, opts] of syncFailures) {
  test(`gc-update: U44 sync fails on ${name}: no bare sync, mv not reached, no temp file, target unchanged, state-write-failed, no up`, (t) => {
    const w = newWorld(t, { stateTools: true, ...opts });
    fs.writeFileSync(w.state("digests.override.yml"), "services: {}\n");
    w.fakeTool("sync", syncFailsOnFile);
    const before = stateBytes(w);
    const r = w.run();
    assert.deepStrictEqual(w.callsOf("sync").filter((c) => c.argv.length === 0), [], "no fallback to a bare sync");
    assert.deepStrictEqual(w.callsOf("mv"), [], "a file whose fsync failed never reaches mv");
    expectEvent(r, "state-write-failed", 1);
    assert.match(r.output, new RegExp(`^gc-update: state-write-failed step=${step}$`, "m"));
    expectNotUpdated(r);
    expectLogFormat(r);
    expectUntouched(w, before);
    assert.deepStrictEqual(w.callsOf("up"), []);
    const syncs = w.callsOf("sync");
    assert.ok(syncs.length > 0, "sync was called");
    for (const { argv } of syncs) {
      assert.strictEqual(argv.length, 1, `one operand: sync ${argv.join(" ")}`);
      assert.strictEqual(path.dirname(argv[0]), w.stateDir, "it syncs the temp file");
    }
  });
}

test("gc-update: U42 a symlinked updater finds gc-backup.sh beside its real path, not beside the link", (t) => {
  const w = newWorld(t, { current: "A", remote: { main: "B" } });
  assert.ok(fs.existsSync(SCRIPT), "deploy/vm/gc-update.sh does not exist yet");
  const [install, elsewhere] = ["install", "elsewhere"].map((d) => path.join(w.root, d));
  fs.mkdirSync(install);
  fs.mkdirSync(elsewhere);
  fs.copyFileSync(SCRIPT, path.join(install, "gc-update.sh"));
  fs.chmodSync(path.join(install, "gc-update.sh"), 0o755);
  w.fakeBackup(path.join(install, "gc-backup.sh"));
  const link = path.join(elsewhere, "gc-update");
  fs.symlinkSync(path.join(install, "gc-update.sh"), link);
  expectEvent(w.run({ script: link, env: { GC_BACKUP_CMD: undefined } }), "updated", 0);
  expectBackups(w, "B");
});
