'use strict';
// deploy/vm/gc-backup.sh: R16, plan.md Decisions 2 and 3, task D2.1.
// Docker is always a stub, so this proves the script's logic and argv, not the real docker CLI or
// mysqldump (plan.md, "The stub gap and the VM check"). Not provable unprivileged: the `[ -O ]`
// half of the credential refusal, because a test can't create a file some other user owns.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

// The script must not rely on the caller's umask for its 0600/0700 modes.
process.umask(0o022);

const VM_DIR = path.resolve(__dirname, '..');
const SCRIPT = path.join(VM_DIR, 'gc-backup.sh');
const CNF_CANARY = 'CANARY' + '-not-a-real-password';
const API_CANARY = 'CANARY' + '-api-not-a-real-secret';
const API_ENV = 'api' + '.env';
const IMAGE = 'mysql:8.4@sha256:' + 'a'.repeat(64);
const DATE = '2026-11-08';
const TODAY = `gc-daily-${DATE}.sql.gz`;
const TRAILER = `-- Dump completed on ${DATE}\n`;
const ROW = "INSERT INTO word VALUES ('Bär');\n";
const BODY = `-- MySQL dump\n${ROW}${TRAILER}`;
const DAILY_RE = /^gc-daily-\d{4}-\d{2}-\d{2}\.sql\.gz$/;
const PRE_RE = /^gc-preupdate-\d{8}T\d{6}Z-[0-9a-f]{7,64}\.sql\.gz$/;
const DECOYS = [
  'gc-manual.sql.gz',
  'gc-daily-latest.sql.gz',
  'gc-daily-2020-01-01-copy.sql.gz',
  'gc-daily-2020-01-01.sql',
  'gc-preupdate-nope.sql.gz',
  'notes.txt',
];
const PS_ARGV = [
  'ps',
  '--filter', 'label=com.docker.compose.project=tdp-db',
  '--filter', 'label=com.docker.compose.service=mysql',
  '--filter', 'status=running',
  '--format', '{{.Image}}',
];
const REAL_RM = spawnSync('sh', ['-c', 'command -v rm'], { encoding: 'utf8' }).stdout.trim();

// Answers only Decision 3's two calls. Anything else is logged as unknown and exits 99.
const DOCKER_STUB = `#!${process.execPath}
const fs = require('fs');
const path = require('path');
const root = path.dirname(__dirname);
const sc = JSON.parse(fs.readFileSync(path.join(root, 'scenario.json'), 'utf8'));
const argv = process.argv.slice(2);
const isPs = JSON.stringify(argv) === ${JSON.stringify(JSON.stringify(PS_ARGV))};
const known = isPs || argv[0] === 'run';
fs.appendFileSync(path.join(root, 'docker.log'), JSON.stringify({ argv, env: process.env, known }) + '\\n');
process.stdout.on('error', () => {});
if (isPs) {
  process.exitCode = sc.psExit;
  process.stdout.write(sc.psLines.map((line) => line + '\\n').join(''));
} else if (argv[0] === 'run') {
  if (sc.runStderr) fs.writeSync(2, sc.runStderr);
  process.exitCode = sc.runExit;
  process.stdout.write(sc.body);
} else {
  process.exitCode = 99;
}
`;

// B15: fails silently for retention targets, so any warning has to come from the script.
const RM_STUB = `#!${process.execPath}
const path = require('path');
const { spawnSync } = require('child_process');
const args = process.argv.slice(2);
if (args.some((arg) => /^gc-(daily|preupdate)-/.test(path.basename(arg)))) process.exit(1);
process.exit(spawnSync(${JSON.stringify(REAL_RM)}, args, { stdio: 'inherit' }).status);
`;

function writeExec(file, text) {
  fs.writeFileSync(file, text, { mode: 0o755 });
}

function setScenario(box, scenario = {}) {
  const full = { psLines: [IMAGE], psExit: 0, body: BODY, runExit: 0, ...scenario };
  fs.writeFileSync(path.join(box.root, 'scenario.json'), JSON.stringify(full));
}

function setup(t, scenario) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gc-backup-test-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const box = {
    root,
    bin: path.join(root, 'bin'),
    envDir: path.join(root, 'env'),
    backupDir: path.join(root, 'backups'),
    cnf: path.join(root, 'env', 'backup.cnf'),
    marker: path.join(root, 'sourced-marker'),
  };
  fs.mkdirSync(box.bin);
  fs.mkdirSync(box.envDir, { mode: 0o700 });
  writeExec(path.join(box.bin, 'docker'), DOCKER_STUB);
  // The $(touch ...) lines prove neither file is ever sourced.
  fs.writeFileSync(
    box.cnf,
    `[client]\nhost=mysql\nuser=gc_backup\npassword=${CNF_CANARY}\nssl-ca=$(touch ${box.marker})\n`,
    { mode: 0o600 },
  );
  fs.writeFileSync(
    path.join(box.envDir, API_ENV),
    `GC_API_EXAMPLE=${API_CANARY}\nGC_API_HOOK=$(touch ${box.marker})\n`,
    { mode: 0o600 },
  );
  setScenario(box, scenario);
  return box;
}

function list(box) {
  return fs.existsSync(box.backupDir) ? fs.readdirSync(box.backupDir).sort() : [];
}

function snapshot(box) {
  const entries = list(box).map((n) => [n, fs.readFileSync(path.join(box.backupDir, n), 'latin1')]);
  return Object.fromEntries(entries);
}

// `names` is newest first by name; mtimes run the other way, so retention by mtime picks wrongly.
function seed(box, names) {
  fs.mkdirSync(box.backupDir, { recursive: true, mode: 0o700 });
  names.forEach((name, i) => {
    const file = path.join(box.backupDir, name);
    fs.writeFileSync(file, `fixture:${name}`, { mode: 0o600 });
    const mtime = 1600000000 + i * 86400;
    fs.utimesSync(file, mtime, mtime);
  });
}

// Newest first, 23 days apart: a calendar cutoff instead of a count can't keep 14 of these.
const dailies = (n) =>
  Array.from({ length: n }, (_, i) => {
    const date = new Date(Date.UTC(2026, 10, 7) - i * 23 * 86400000);
    return `gc-daily-${date.toISOString().slice(0, 10)}.sql.gz`;
  });
const preupdates = (n) =>
  Array.from({ length: n }, (_, i) => {
    const day = String(28 - i).padStart(2, '0');
    return `gc-preupdate-202001${day}T120000Z-${i}abc123.sql.gz`;
  });

// `plantedTemps`: temp files the test put there and checks itself. Any other temp file fails the run.
function run(box, args, env = {}, plantedTemps = []) {
  assert.ok(fs.existsSync(SCRIPT), `${SCRIPT} does not exist`);
  const log = path.join(box.root, 'docker.log');
  fs.rmSync(log, { force: true });
  const r = spawnSync(SCRIPT, args, {
    encoding: 'utf8',
    timeout: 30000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: `${box.bin}:${process.env.PATH}`,
      GC_ENV_DIR: box.envDir,
      GC_BACKUP_DIR: box.backupDir,
      GC_BACKUP_DATE: DATE,
      ...env,
    },
  });
  assert.equal(r.error, undefined, `could not run the script: ${r.error}`);
  const raw = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  const calls = raw.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  // Every run: only Decision 3's two docker calls, and no temp file left behind.
  assert.deepEqual(calls.filter((c) => !c.known).map((c) => c.argv), [], 'docker call outside Decision 3');
  assert.deepEqual(list(box).filter((n) => n.startsWith('.tmp.') && !plantedTemps.includes(n)), [], 'temp file left behind');
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, calls };
}

const runCalls = (r) => r.calls.filter((c) => c.argv[0] === 'run');
const psCalls = (r) => r.calls.filter((c) => c.argv[0] === 'ps');

function runArgv(box, { image = IMAGE, network = 'tdp-db', db = 'gc' } = {}) {
  return [
    'run', '--rm', '--pull', 'never', '--log-driver', 'none', '--network', network,
    '--mount', `type=bind,src=${box.cnf},dst=/run/gc/backup.cnf,readonly`,
    '--entrypoint', 'mysqldump', image,
    '--defaults-extra-file=/run/gc/backup.cnf', '--single-transaction', '--quick', '--no-tablespaces',
    '--set-gtid-purged=OFF', '--default-character-set=utf8mb4', db,
  ];
}

// Success contract: one stdout line, right size, 0600 file, 0700 directory. Returns the file.
function assertOk(box, r, kind) {
  assert.equal(r.status, 0, `expected exit 0, stderr: ${r.stderr}`);
  const lines = r.stdout.split('\n').filter(Boolean);
  assert.equal(lines.length, 1, `expected one stdout line, got: ${r.stdout}`);
  const m = /^gc-backup: ok kind=(\S+) file=(\/\S+) bytes=(\d+)$/.exec(lines[0]);
  assert.ok(m, `bad ok line: ${lines[0]}`);
  assert.equal(m[1], kind);
  assert.equal(path.dirname(m[2]), box.backupDir);
  const st = fs.statSync(m[2]);
  assert.ok(st.size > 0);
  assert.equal(Number(m[3]), st.size);
  assert.equal((st.mode & 0o777).toString(8), '600');
  assert.equal((fs.statSync(box.backupDir).mode & 0o777).toString(8), '700');
  return m[2];
}

// Failure contract: exit 1, one reason on stderr, the directory byte-identical to `before`.
function assertFailed(box, r, before, label) {
  assert.equal(r.status, 1, `${label}: expected exit 1, stderr: ${r.stderr}`);
  assert.doesNotMatch(r.stdout, /gc-backup: ok/, label);
  assert.equal(r.stderr.split('\n').filter(Boolean).length, 1, `${label}: stderr: ${r.stderr}`);
  assert.deepEqual(snapshot(box), before, label);
}

// The directory holds exactly `expected`; whatever predates the run is byte-identical.
function assertHolds(box, before, expected) {
  assert.deepEqual(list(box), [...expected].sort());
  const now = snapshot(box);
  for (const name of expected) {
    if (name in before) assert.equal(now[name], before[name], `${name} changed`);
  }
}

const gunzip = (file) => {
  const r = spawnSync('gzip', ['-dc', file], { maxBuffer: 16 * 1024 * 1024 });
  assert.equal(r.status, 0, `gzip -dc ${file} failed`);
  return r.stdout.toString('utf8');
};

test('gc-backup: B1 --daily writes a gzip of the body, reports it, 0600 in a created 0700 directory', (t) => {
  const body = `-- MySQL dump\n${ROW.repeat(20000)}${TRAILER}`;
  const box = setup(t, { body });
  const file = assertOk(box, run(box, ['--daily']), 'daily');
  assert.equal(file, path.join(box.backupDir, TODAY));
  assert.equal(gunzip(file), body);
  assert.deepEqual(list(box), [TODAY]);
});

test('gc-backup: B1 an existing, too-open backup directory ends up 0700', (t) => {
  const box = setup(t);
  fs.mkdirSync(box.backupDir);
  fs.chmodSync(box.backupDir, 0o755);
  assertOk(box, run(box, ['--daily']), 'daily');
});

test('gc-backup: B1 names use UTC, whatever the local timezone', (t) => {
  const box = setup(t);
  for (const TZ of ['XXX-14', 'XXX+12']) {
    const start = new Date();
    const r = run(box, ['--daily'], { TZ, GC_BACKUP_DATE: undefined });
    const end = new Date();
    const name = path.basename(assertOk(box, r, 'daily'));
    const allowed = [start, end].map((d) => `gc-daily-${d.toISOString().slice(0, 10)}.sql.gz`);
    assert.ok(allowed.includes(name), `TZ=${TZ}: ${name} is not one of ${allowed}`);

    const pre = run(box, ['--pre-update', 'abc1234'], { TZ, GC_BACKUP_DATE: undefined });
    const m = /^gc-preupdate-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z-/.exec(
      path.basename(assertOk(box, pre, 'pre-update')),
    );
    assert.ok(m);
    const stamp = Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]);
    assert.ok(Math.abs(stamp - Date.now()) < 120000, `TZ=${TZ}: stamp is not UTC now: ${m[0]}`);
  }
});

test('gc-backup: B2 docker run has the exact argv of Decision 3', (t) => {
  const box = setup(t);
  const [call] = runCalls(run(box, ['--daily']));
  assert.ok(call, 'docker run was not called');
  assert.deepEqual(call.argv, runArgv(box));
  assert.ok(!call.argv.includes('-t') && !call.argv.includes('-it'), 'a TTY corrupts the dump');

  const [other] = runCalls(run(box, ['--daily'], { GC_DB_NETWORK: 'other-net', GC_DB_NAME: 'gc_other' }));
  assert.deepEqual(other.argv, runArgv(box, { network: 'other-net', db: 'gc_other' }));
});

test('gc-backup: B3 --daily keeps exactly the 14 newest daily by name; other files untouched', (t) => {
  const box = setup(t);
  const others = [...preupdates(7), ...DECOYS];
  seed(box, dailies(20));
  seed(box, others);
  const before = snapshot(box);
  assertOk(box, run(box, ['--daily']), 'daily');
  assertHolds(box, before, [TODAY, ...dailies(13), ...others]);
  assert.equal(list(box).filter((n) => DAILY_RE.test(n)).length, 14);
});

test('gc-backup: B4 fewer than 14 daily: nothing deleted', (t) => {
  const box = setup(t);
  seed(box, dailies(5));
  const before = snapshot(box);
  assertOk(box, run(box, ['--daily']), 'daily');
  assertHolds(box, before, [TODAY, ...dailies(5)]);
});

test('gc-backup: B5 a same-date rerun replaces the file and leaves the count alone', (t) => {
  const box = setup(t);
  seed(box, dailies(13));
  const before = snapshot(box);
  assertOk(box, run(box, ['--daily']), 'daily');
  const second = `-- second run\n${ROW}${TRAILER}`;
  setScenario(box, { body: second });
  const file = assertOk(box, run(box, ['--daily']), 'daily');
  assert.equal(path.basename(file), TODAY);
  assert.equal(gunzip(file), second);
  assertHolds(box, before, [TODAY, ...dailies(13)]);
});

test('gc-backup: B6 --pre-update keeps the newest 5 pre-update and never touches daily', (t) => {
  const box = setup(t);
  seed(box, dailies(14));
  seed(box, preupdates(7));
  seed(box, DECOYS);
  const before = snapshot(box);
  const file = assertOk(box, run(box, ['--pre-update', 'abc1234']), 'pre-update');
  const name = path.basename(file);
  assert.match(name, /^gc-preupdate-\d{8}T\d{6}Z-abc1234\.sql\.gz$/);
  assert.equal(gunzip(file), BODY);
  assertHolds(box, before, [name, ...preupdates(4), ...dailies(14), ...DECOYS]);
});

test('gc-backup: B6 the daily count holds however many pre-update runs happen, even above 14', (t) => {
  for (const daily of [14, 20]) {
    const box = setup(t);
    seed(box, dailies(daily));
    seed(box, preupdates(7));
    const before = snapshot(box);
    for (const digit of [0, 1, 2, 3, 4, 5]) {
      // Ascending revisions: runs in the same second must still sort oldest to newest.
      const file = assertOk(box, run(box, ['--pre-update', `abc123${digit}`]), 'pre-update');
      assert.ok(fs.existsSync(file));
      const names = list(box);
      assert.equal(names.filter((n) => PRE_RE.test(n)).length, 5);
      assert.deepEqual(names.filter((n) => DAILY_RE.test(n)), [...dailies(daily)].sort());
    }
    const now = snapshot(box);
    for (const name of dailies(daily)) assert.equal(now[name], before[name], `${name} changed`);
  }
});

test('gc-backup: B6 revision length bounds: 7 and 64 accepted', (t) => {
  const box = setup(t);
  for (const revision of ['a'.repeat(7), 'b'.repeat(40), 'c'.repeat(64)]) {
    const name = path.basename(assertOk(box, run(box, ['--pre-update', revision]), 'pre-update'));
    assert.ok(name.endsWith(`-${revision}.sql.gz`), name);
  }
});

test('gc-backup: B7 GC_PREUPDATE_KEEP is honoured', (t) => {
  const low = setup(t);
  seed(low, preupdates(7));
  const lowBefore = snapshot(low);
  const lowFile = assertOk(low, run(low, ['--pre-update', 'abc1234'], { GC_PREUPDATE_KEEP: '2' }), 'pre-update');
  assertHolds(low, lowBefore, [path.basename(lowFile), preupdates(7)[0]]);

  const high = setup(t);
  seed(high, preupdates(7));
  const highBefore = snapshot(high);
  const highFile = assertOk(high, run(high, ['--pre-update', 'abc1234'], { GC_PREUPDATE_KEEP: '10' }), 'pre-update');
  assertHolds(high, highBefore, [path.basename(highFile), ...preupdates(7)]);
});

test('gc-backup: B8 docker run fails: exit 1, nothing renamed, no retention, dumps untouched', (t) => {
  // The body is complete, so the trailer check can't hide a missing pipefail.
  for (const runExit of [1, 2, 125]) {
    const box = setup(t, { runExit });
    seed(box, dailies(20));
    seed(box, preupdates(7));
    const before = snapshot(box);
    assertFailed(box, run(box, ['--daily']), before, `--daily, docker exit ${runExit}`);
    assertFailed(box, run(box, ['--pre-update', 'abc1234']), before, `--pre-update, docker exit ${runExit}`);
  }
  const today = setup(t, { runExit: 1 });
  seed(today, [TODAY]);
  assertFailed(today, run(today, ['--daily']), snapshot(today), "today's existing dump survives a failed rerun");
});

test('gc-backup: B9 exit 0 with no trailer as the last line: same as B8', (t) => {
  const bodies = {
    'no trailer': `-- MySQL dump\n${ROW}`,
    'empty body': '',
    'trailer not last': `${TRAILER}${ROW}`,
    'trailer mid-line': `INSERT INTO word VALUES ('${TRAILER.trim()}');\n`,
  };
  for (const [label, body] of Object.entries(bodies)) {
    const box = setup(t, { body });
    seed(box, dailies(20));
    seed(box, preupdates(7));
    const before = snapshot(box);
    assertFailed(box, run(box, ['--daily']), before, `--daily, ${label}`);
    assertFailed(box, run(box, ['--pre-update', 'abc1234']), before, `--pre-update, ${label}`);
  }
});

test('gc-backup: B10 not exactly one running tdp-db mysql: exit 1, no docker run', (t) => {
  const cases = {
    'no line': { psLines: [] },
    'two different images': { psLines: [IMAGE, 'mysql:8.4'] },
    'the same image twice': { psLines: [IMAGE, IMAGE] },
    'docker ps fails': { psExit: 1, psLines: [] },
    'docker ps fails after printing a line': { psExit: 1 },
  };
  for (const [label, scenario] of Object.entries(cases)) {
    const box = setup(t, scenario);
    const r = run(box, ['--daily']);
    assertFailed(box, r, {}, label);
    assert.equal(psCalls(r).length, 1, label);
    assert.equal(runCalls(r).length, 0, label);
  }
});

test('gc-backup: B11 GC_DB_CLIENT_IMAGE overrides discovery: no docker ps', (t) => {
  const box = setup(t, { psLines: [] });
  const r = run(box, ['--daily'], { GC_DB_CLIENT_IMAGE: 'mysql:9.9-fixture' });
  assertOk(box, r, 'daily');
  assert.equal(psCalls(r).length, 0);
  assert.deepEqual(runCalls(r)[0].argv, runArgv(box, { image: 'mysql:9.9-fixture' }));
});

test('gc-backup: B12 backup.cnf must exist with mode 600 or 400: otherwise exit 1, no docker call', (t) => {
  for (const mode of [0o644, 0o640, 0o660, 0o604, 0o700, 0o500, 0o440]) {
    const box = setup(t);
    fs.chmodSync(box.cnf, mode);
    for (const args of [['--daily'], ['--pre-update', 'abc1234']]) {
      const r = run(box, args);
      assertFailed(box, r, {}, `mode ${mode.toString(8)}, ${args[0]}`);
      assert.equal(r.calls.length, 0, `mode ${mode.toString(8)}, ${args[0]}`);
    }
  }
  const missing = setup(t);
  fs.rmSync(missing.cnf);
  const r = run(missing, ['--daily']);
  assertFailed(missing, r, {}, 'missing backup.cnf');
  assert.equal(r.calls.length, 0);

  const readOnly = setup(t);
  fs.chmodSync(readOnly.cnf, 0o400);
  assertOk(readOnly, run(readOnly, ['--daily']), 'daily');
});

test('gc-backup: B13 no canary in argv, env, stdout or stderr, on good and failed runs', (t) => {
  const cases = [
    ['--daily ok', {}, ['--daily']],
    ['--pre-update ok', {}, ['--pre-update', 'abc1234']],
    ['docker run fails', { runExit: 1 }, ['--daily']],
    ['truncated', { body: ROW }, ['--pre-update', 'abc1234']],
    ['docker ps fails', { psExit: 1 }, ['--daily']],
    ['bad usage', {}, ['--nope']],
  ];
  for (const [label, scenario, args] of cases) {
    const box = setup(t, scenario);
    const r = run(box, args);
    const seen = [r.stdout, r.stderr, JSON.stringify(r.calls)].join('\n');
    for (const canary of [CNF_CANARY, API_CANARY]) {
      assert.ok(!seen.includes(canary), `${label}: a canary leaked`);
    }
    assert.equal(fs.existsSync(box.marker), false, `${label}: a credential file was sourced`);
  }
  const check = setup(t);
  const r = run(check, ['--daily']);
  assert.ok(runCalls(r)[0].env.PATH, 'the stub logged no env, so the env check above proves nothing');
  fs.chmodSync(check.cnf, 0o644);
  const refused = run(check, ['--daily']);
  assert.ok(![refused.stdout, refused.stderr].join('\n').includes(CNF_CANARY), 'refusal leaked the canary');

  const source = fs.readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(source, /MYSQL_PWD/);
  assert.doesNotMatch(source, /--password/);
  assert.ok(!source.includes(API_ENV), `the script must not mention ${API_ENV}`);
  assert.doesNotMatch(source, /\bset\s+-[a-zA-Z]*x|\bset\s+-o\s+xtrace|\bbash\s+-[a-zA-Z]*x/);
});

test('gc-backup: B14 bad usage: exit 2, usage on stderr, no docker call, no default mode', (t) => {
  const badArgs = [
    [],
    ['--weekly'],
    ['daily'],
    ['--pre-update'],
    ['--pre-update', '../x'],
    ['--pre-update', ''],
    ['--pre-update', 'a'.repeat(6)],
    ['--pre-update', 'a'.repeat(65)],
    ['--pre-update', 'ABC1234'],
    ['--pre-update', 'abc1234\n'],
    ['--pre-update', 'abc1234\n../x'],
    ['--pre-update', 'abc1234 '],
    ['--daily', 'extra'],
    ['--pre-update', 'abc1234', 'extra'],
    ['--daily', '--pre-update', 'abc1234'],
  ];
  for (const args of badArgs) {
    const box = setup(t);
    seed(box, dailies(20));
    const before = snapshot(box);
    const r = run(box, args);
    const label = JSON.stringify(args);
    assert.equal(r.status, 2, `${label}: stderr: ${r.stderr}`);
    assert.match(r.stderr, /usage/i, label);
    assert.equal(r.calls.length, 0, label);
    assert.deepEqual(snapshot(box), before, label);
  }
});

test('gc-backup: B15 retention cannot delete: still exit 0, with a warning on stderr', (t) => {
  const cases = [
    ['daily', ['--daily'], dailies(20)],
    ['pre-update', ['--pre-update', 'abc1234'], preupdates(7)],
  ];
  for (const [kind, args, fixtures] of cases) {
    const box = setup(t);
    writeExec(path.join(box.bin, 'rm'), RM_STUB);
    seed(box, fixtures);
    const before = snapshot(box);
    const r = run(box, args);
    const file = assertOk(box, r, kind);
    assert.match(r.stderr, /warn/i, kind);
    assertHolds(box, before, [path.basename(file), ...fixtures]);
  }
});

test('gc-backup: B16 only a read-only ps and one run: no pull, exec, restart, stop or compose', (t) => {
  const cases = [
    [{}, ['--daily']],
    [{}, ['--pre-update', 'abc1234']],
    [{ runExit: 1 }, ['--daily']],
    [{ body: ROW }, ['--pre-update', 'abc1234']],
  ];
  for (const [scenario, args] of cases) {
    const box = setup(t, scenario);
    const r = run(box, args);
    assert.deepEqual(r.calls[0].argv, PS_ARGV);
    assert.deepEqual(r.calls.map((c) => c.argv[0]), ['ps', 'run']);
    const flat = r.calls.flatMap((c) => c.argv);
    for (const word of ['pull', 'exec', 'restart', 'stop', 'compose', 'start', 'kill', 'down', 'up', 'rm']) {
      assert.ok(!flat.includes(word), `docker call contains ${word}`);
    }
    assert.equal(r.calls[1].argv[r.calls[1].argv.indexOf('--pull') + 1], 'never');
  }
});

test('gc-backup: B17 script executable; units as specified, with no host assumptions', () => {
  assert.ok(fs.existsSync(SCRIPT), `${SCRIPT} does not exist`);
  assert.ok(fs.statSync(SCRIPT).mode & 0o100, 'gc-backup.sh is not executable');
  const read = (name) => {
    const file = path.join(VM_DIR, name);
    assert.ok(fs.existsSync(file), `${file} does not exist`);
    return fs.readFileSync(file, 'utf8');
  };
  const values = (text, key) =>
    text.split('\n').filter((l) => l.startsWith(`${key}=`)).map((l) => l.slice(key.length + 1).trim());
  const source = read('gc-backup.sh');
  const service = read('gc-backup.service');
  const timer = read('gc-backup.timer');

  assert.deepEqual(values(service, 'Type'), ['oneshot']);
  assert.deepEqual(values(service, 'ExecStart'), ['/opt/gc/deploy/vm/gc-backup.sh --daily']);
  assert.ok(values(service, 'After').join(' ').split(/\s+/).includes('docker.service'));
  assert.deepEqual(values(service, 'UMask'), ['0077']);

  assert.deepEqual(values(timer, 'OnCalendar'), ['*-*-* 03:15:00']);
  assert.deepEqual(values(timer, 'Persistent'), ['true']);
  assert.deepEqual(values(timer, 'Unit'), ['gc-backup.service']);
  assert.deepEqual(values(timer, 'WantedBy'), ['timers.target']);

  assert.ok(source.includes('/var/backups/gc'), 'default GC_BACKUP_DIR');
  assert.ok(source.includes('/etc/gc'), 'default GC_ENV_DIR');
  const assumptions = /shib|apache|httpd|caddy|MemoryMax|CPUQuota|nproc|meminfo/i;
  for (const [name, text] of Object.entries({ source, service, timer })) {
    assert.doesNotMatch(text, assumptions, name);
  }
});

// B18: the failure line's reason is a fixed label, never text from stderr (plan.md, "Backup hardening").
// Both modes, each run checked whole: the exact line, no canary, and assertFailed's contract.
function expectDumpLabel(t, runExit, runStderr, label) {
  for (const args of [['--daily'], ['--pre-update', 'abc1234']]) {
    const box = setup(t, { runExit, runStderr });
    seed(box, dailies(2));
    const before = snapshot(box);
    const r = run(box, args);
    assert.ok(![r.stdout, r.stderr].join('\n').includes(CNF_CANARY), `${args[0]}: the password reached the output: ${r.stderr}`);
    assert.equal(r.stderr, `gc-backup: dump failed (exit ${runExit}): ${label}\n`, args[0]);
    assertFailed(box, r, before, args[0]);
  }
}

// Each wording in the plan's table. "Can't connect" and "unknown option" are mysqldump 8.0.46's own text
// (real-mysqldump-stderr.sh). The others need a server or a daemon, so they aren't captured from a real one:
// the plan's wording inside the usual message.
const DUMP_LABELS = [
  ['Access denied', 2, "mysqldump: Got error: 1045: Access denied for user 'gc_backup'@'172.18.0.5' (using password: YES) when trying to connect\n", 'access-denied'],
  ["Can't connect", 2, "mysqldump: Got error: 2003: Can't connect to MySQL server on '127.0.0.1:1' (111) when trying to connect\n", 'cannot-connect'],
  ['Unknown MySQL server host', 2, "mysqldump: Got error: 2005: Unknown MySQL server host 'mysql' (-2) when trying to connect\n", 'cannot-connect'],
  ['Unknown database', 2, "mysqldump: Got error: 1049: Unknown database 'gc' when selecting the database\n", 'unknown-database'],
  ['unknown option', 2, "mysqldump: [ERROR] unknown option '--pasword'.\n", 'bad-credentials-file'],
  ['unknown variable', 7, "mysqldump: [ERROR] unknown variable 'pasword=x'.\n", 'bad-credentials-file'],
  ['No such image', 125, 'docker: Error response from daemon: No such image: mysql:8.4.\n', 'image-missing'],
  ['Unable to find image', 125, "Unable to find image 'mysql:8.4' locally\n", 'image-missing'],
  ['network and not found on one line', 125, 'docker: Error response from daemon: network tdp-db not found.\n', 'network-missing'],
  ['anything else', 3, 'mysqldump: Error 2013: Lost connection to server during query\n', 'unrecognised'],
  ['no stderr at all', 1, '', 'unrecognised'],
  ['network alone', 125, 'docker: Error response from daemon: network is unreachable.\n', 'unrecognised'],
  ['not found alone', 125, 'docker: Error response from daemon: volume not found.\n', 'unrecognised'],
  ['network and not found on different lines', 125, 'docker: network is unreachable.\ndocker: volume not found.\n', 'unrecognised'],
];
for (const [name, runExit, runStderr, label] of DUMP_LABELS) {
  test(`gc-backup: B18 stderr with ${name}: dump failed (exit ${runExit}): ${label}`, (t) => {
    expectDumpLabel(t, runExit, runStderr, label);
  });
}

const DENIED = "mysqldump: Got error: 1045: Access denied for user 'gc_backup'@'172.18.0.5' (using password: YES) when trying to connect\n";
const WARNING = 'mysqldump: [Warning] Using a password on the command line interface can be insecure.\n';
const LATER_LINES = [
  ['a warning first', 2, WARNING + DENIED, 'access-denied'],
  ['thousands of warnings first', 2, WARNING.repeat(5000) + DENIED, 'access-denied'],
];
for (const [name, runExit, runStderr, label] of LATER_LINES) {
  test(`gc-backup: B18 the whole of stderr is searched: ${name} gives ${label}`, (t) => {
    expectDumpLabel(t, runExit, runStderr, label);
  });
}

// The first row of the plan's table that matches wins, wherever its text sits. Every neighbouring pair, with the
// later row's text on the first line, pins the whole order.
const TABLE_ROWS = DUMP_LABELS.filter(([, , , label], i, all) => label !== 'unrecognised' && all.findIndex((row) => row[3] === label) === i);
TABLE_ROWS.slice(1).forEach(([laterName, , laterStderr, laterLabel], i) => {
  const [, runExit, earlierStderr, label] = TABLE_ROWS[i];
  test(`gc-backup: B18 the table's order decides: ${label} wins over ${laterLabel} (${laterName}) on an earlier line`, (t) => {
    expectDumpLabel(t, runExit, laterStderr + earlierStderr, label);
  });
});

// mysqldump 8.0.46 printed these lines for a backup.cnf holding the canary (real-mysqldump-stderr.sh). Filtering
// this text failed twice, so nothing of it may get through. Exits 2 and 9 are what it returned where run; the
// = typo's exit is assumed. The "nothing but the secret" and "after a match" rows are constructed, not captured.
const LEAKS = [
  ['a password line with a space', 2, `mysqldump: [ERROR] unknown option '--password ${CNF_CANARY}'.\n`, 'bad-credentials-file'],
  ['a password line with a colon', 2, `mysqldump: [ERROR] unknown option '--password: ${CNF_CANARY}'.\n`, 'bad-credentials-file'],
  ['a mistyped key with a space', 2, `mysqldump: [ERROR] unknown option '--pasword ${CNF_CANARY}'.\n`, 'bad-credentials-file'],
  ['a prefix of an option', 2, `mysqldump: [ERROR] unknown option '--pass ${CNF_CANARY}'.\n`, 'bad-credentials-file'],
  ['a bare value', 2, `mysqldump: [ERROR] unknown option '--${CNF_CANARY}'.\n`, 'bad-credentials-file'],
  ['a mistyped key with = (exit code not captured)', 2, `mysqldump: [ERROR] unknown variable 'pasword=${CNF_CANARY}'.\n`, 'bad-credentials-file'],
  ['a value in a numeric key', 9, `mysqldump: [ERROR] Unknown suffix 'C' used for variable 'port' (value '${CNF_CANARY}').\nmysqldump: [ERROR] mysqldump: Error while setting value '${CNF_CANARY}' to 'port'.\n`, 'unrecognised'],
  ['an include of the secret, no other error', 2, `mysqldump: Can't get stat of '${CNF_CANARY}' (OS errno 2 - No such file or directory)\n`, 'unrecognised'],
  ['an include of the secret, whole output with no server', 2, `mysqldump: Can't get stat of '${CNF_CANARY}' (OS errno 2 - No such file or directory)\nmysqldump: [ERROR] Stopped processing the 'include' directive in file /run/gc/backup.cnf at line 5.\nmysqldump: Got error: 2003: Can't connect to MySQL server on '127.0.0.1:1' (111) when trying to connect\n`, 'cannot-connect'],
  ['a line that is nothing but the secret', 1, `${CNF_CANARY}\n`, 'unrecognised'],
  ['the secret on a line after a match', 2, `${DENIED}${CNF_CANARY}\n`, 'access-denied'],
];
for (const [name, runExit, runStderr, label] of LEAKS) {
  test(`gc-backup: B18 no stderr text leaks, ${name}: only the label ${label}`, (t) => {
    expectDumpLabel(t, runExit, runStderr, label);
  });
}

// Stale means older than a day, by mtime. A younger one may belong to a live run beside this one.
const PLANTED_TEMPS = ['.tmp.stale-dump', '.tmp.stale-err', '.tmp.young'];
function plantTemps(box) {
  const now = Date.now() / 1000;
  const aged = { '.tmp.stale-dump': now - 25 * 3600, '.tmp.stale-err': 1600000000, '.tmp.young': now - 23 * 3600 };
  // Old enough to be swept if the name match were loose.
  const others = ['.tmpfile', 'tmp.keep', 'x.tmp.keep', 'gc-manual.sql.gz', 'notes.txt'];
  fs.mkdirSync(box.backupDir, { recursive: true, mode: 0o700 });
  for (const [name, mtime] of Object.entries(aged)) {
    fs.writeFileSync(path.join(box.backupDir, name), `fixture:${name}`);
    fs.utimesSync(path.join(box.backupDir, name), mtime, mtime);
  }
  for (const name of others) {
    fs.writeFileSync(path.join(box.backupDir, name), `fixture:${name}`);
    fs.utimesSync(path.join(box.backupDir, name), 1600000000, 1600000000);
  }
  return ['.tmp.young', ...others];
}

test('gc-backup: B19 a run removes its stale temp files; a younger temp file and everything else stay', (t) => {
  const box = setup(t);
  const survivors = plantTemps(box);
  const before = snapshot(box);
  const file = assertOk(box, run(box, ['--daily'], {}, PLANTED_TEMPS), 'daily');
  assertHolds(box, before, [path.basename(file), ...survivors]);
});

test('gc-backup: B19 the sweep runs at start, so a dump that then fails has still freed the space', (t) => {
  const box = setup(t, { runExit: 1 });
  const survivors = plantTemps(box);
  const before = snapshot(box);
  const r = run(box, ['--pre-update', 'abc1234'], {}, PLANTED_TEMPS);
  assert.equal(r.status, 1, r.stderr);
  assertHolds(box, before, survivors);
});

// A clock error can leave names dated ahead of today, so this run's own file sorts as the oldest.
const futureDailies = (n) =>
  Array.from({ length: n }, (_, i) => `gc-daily-2099-01-${String(i + 1).padStart(2, '0')}.sql.gz`);
const futurePreupdates = (n) =>
  Array.from({ length: n }, (_, i) => `gc-preupdate-209901${String(i + 1).padStart(2, '0')}T000000Z-abc1234.sql.gz`);
const retentionCases = [
  ['--daily, exactly keep', ['--daily'], 'daily', futureDailies(14), 14, {}],
  ['--daily, more than keep', ['--daily'], 'daily', futureDailies(17), 14, {}],
  ['--pre-update, exactly keep', ['--pre-update', 'abc1234'], 'pre-update', futurePreupdates(5), 5, {}],
  ['--pre-update, more than keep', ['--pre-update', 'abc1234'], 'pre-update', futurePreupdates(8), 5, {}],
  ['--pre-update, keep of 1', ['--pre-update', 'abc1234'], 'pre-update', futurePreupdates(3), 1, { GC_PREUPDATE_KEEP: '1' }],
];
for (const [label, args, kind, future, keep, env] of retentionCases) {
  test(`gc-backup: B20 future-dated names, ${label}: the file this run wrote survives, ${keep} total remain`, (t) => {
    const box = setup(t);
    seed(box, future);
    const before = snapshot(box);
    const r = run(box, args, env);
    const reported = /file=(\S+)/.exec(r.stdout);
    assert.ok(reported, `no ok line: ${r.stdout}${r.stderr}`);
    assert.ok(fs.existsSync(reported[1]), `reported ok, but retention already deleted ${path.basename(reported[1])}`);
    const file = assertOk(box, r, kind);
    const newest = [...future].sort().slice(future.length - (keep - 1));
    assertHolds(box, before, [path.basename(file), ...newest]);
  });
}

// Decimal even when zero-padded; zero and anything that isn't a number fall back to 5 (plan.md, "Backup
// hardening"). Twelve older dumps, so each value leaves something to delete and this run's file is the newest.
const KEEP_VALUES = [
  ['08', 8],
  ['09', 9],
  ['010', 10],
  ['0', 5],
  ['00', 5],
  ['000', 5],
  ['abc', 5],
  ['3x', 5],
  ['-1', 5],
  ['', 5],
  // Over 6 characters falls back to 5 (it wrapped negative in $((10#...)) and deleted everything); 6 is honoured,
  // which with 12 older dumps means 13 files remain.
  ['9999999999999999999', 5],
  ['1000000', 5],
  ['999999', 13],
];
for (const [value, keep] of KEEP_VALUES) {
  test(`gc-backup: B21 GC_PREUPDATE_KEEP=${JSON.stringify(value)} keeps ${keep}: exit 0, ok, this run's file survives`, (t) => {
    const box = setup(t);
    seed(box, preupdates(12));
    const before = snapshot(box);
    const file = assertOk(box, run(box, ['--pre-update', 'abc1234'], { GC_PREUPDATE_KEEP: value }), 'pre-update');
    assertHolds(box, before, [path.basename(file), ...preupdates(keep - 1)]);
  });
}
