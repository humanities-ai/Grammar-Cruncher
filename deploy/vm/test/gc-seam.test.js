'use strict';
// The seam between deploy/vm/gc-update.sh and deploy/vm/gc-backup.sh (plan.md task S1).
//
//   node --test deploy/vm/test/gc-seam.test.js
//
// Both scripts are real, and gc-update.sh uses its default GC_BACKUP_CMD, so this proves the
// argument the updater passes is one the backup accepts. Docker is one stub that answers both
// scripts' calls and exits 99 on anything else (which fails the test). That proves the scripts'
// logic and argv, not the real docker CLI, mysqldump or MySQL. No helper files: `node --test <dir>`
// runs every .js in the directory, so the stub lives here.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

process.umask(0o022);

const VM_DIR = path.resolve(__dirname, '..');
const UPDATE = path.join(VM_DIR, 'gc-update.sh');
const REGISTRY = 'ghcr.io/humanities-ai';
const SERVICES = ['web', 'api', 'rules'];
const CANARY = 'CANARY' + '-not-a-real-password';
const API_CANARY = 'CANARY' + '-api-not-a-real-secret';
const API_ENV = 'api' + '.env';
const MYSQL_IMAGE = 'mysql:8.4@sha256:' + 'a'.repeat(64);
const TRAILER = '-- Dump completed on 2026-11-08\n';
const BODY = `-- MySQL dump\nINSERT INTO word VALUES ('Bär');\n${TRAILER}`;
const PRE_RE = /^gc-preupdate-\d{8}T\d{6}Z-([0-9a-f]{7,64})\.sql\.gz$/;
const DAILY_RE = /^gc-daily-\d{4}-\d{2}-\d{2}\.sql\.gz$/;

const hex = (algo, text) => crypto.createHash(algo).update(text).digest('hex');
const repoOf = (svc) => `${REGISTRY}/gc-${svc}`;
const release = (name) => Object.fromEntries(SERVICES.map((s) => [s, `sha256:${hex('sha256', `${name}/${s}`)}`]));
const REVISION = hex('sha1', 'new'); // a full 40-character sha, as the image label carries it
const PS_BACKUP = [
  'ps',
  '--filter', 'label=com.docker.compose.project=tdp-db',
  '--filter', 'label=com.docker.compose.service=mysql',
  '--filter', 'status=running',
  '--format', '{{.Image}}',
];

// Answers the updater's calls (project gc) and the backup's two (project tdp-db), nothing else.
// State lives beside bin/: scenario.json (read), running.json (rewritten by `up`), docker.log.
const DOCKER_STUB = `#!${process.execPath}
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = path.dirname(__dirname);
const rd = (n) => JSON.parse(fs.readFileSync(path.join(root, n), 'utf8'));
const sc = rd('scenario.json');
const argv = process.argv.slice(2);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const idOf = (image) => crypto.createHash('sha256').update(image).digest('hex').slice(0, 12);
const out = (text) => { process.stdout.write(text); process.exit(0); };
const svcOf = (a) => (/^label=com\\.docker\\.compose\\.service=(web|api|rules)$/.exec(a[4] || '') || [])[1];

let kind = 'unknown';
let running = rd('running.json');
if (same(argv, ${JSON.stringify(PS_BACKUP)})) kind = 'backupPs';
else if (argv[0] === 'run') kind = 'backupRun';
else if (argv[0] === 'ps' && argv.length === 7 && argv[1] === '--filter' && argv[2] === 'label=com.docker.compose.project=gc' && argv[3] === '--filter' && svcOf(argv) && argv[5] === '--format' && argv[6] === '{{.ID}}') kind = 'ps';
else if (argv[0] === 'inspect' && argv.length === 4 && argv[1] === '--format') kind = 'inspect';
else if (argv[0] === 'buildx' && argv[1] === 'imagetools' && argv[2] === 'inspect' && argv.length === 6) kind = 'imagetools';
else if (argv[0] === 'pull' && argv[1] === '-q' && argv.length === 3) kind = 'pull';
else if (argv[0] === 'image' && argv[1] === 'inspect' && argv.length === 5) kind = 'imageInspect';
else if (argv[0] === 'image' && argv[1] === 'ls') kind = 'imageLs';
else if (argv[0] === 'compose' && argv[1] === '-p' && argv[2] === 'gc' && argv[3] === '-f' && argv[5] === '-f' && argv[7] === 'up' && argv.length === 12) kind = 'up';

const entry = { kind, argv, env: process.env };
if (kind === 'up') {
  entry.backupDirAtUp = fs.readdirSync(sc.backupDir);
  entry.override = fs.readFileSync(argv[6], 'utf8');
}
fs.appendFileSync(path.join(root, 'docker.log'), JSON.stringify(entry) + '\\n');

if (kind === 'unknown') { process.stderr.write('stub docker: unknown call: ' + argv.join(' ') + '\\n'); process.exit(99); }
if (kind === 'backupPs') out(sc.mysqlImage + '\\n');
if (kind === 'backupRun') {
  if (sc.runExit) { process.stderr.write('mysqldump: Got error: 2002\\n'); process.exit(sc.runExit); }
  out(sc.body);
}
if (kind === 'ps') { const image = running[svcOf(argv)]; out(image ? idOf(image) + '\\n' : ''); }
if (kind === 'inspect') {
  const image = Object.values(running).find((i) => idOf(i) === argv[3]);
  if (!image) { process.stderr.write('No such object\\n'); process.exit(1); }
  out(argv[2].includes('Health') ? 'healthy\\n' : image + '\\n');
}
if (kind === 'imagetools') {
  const svc = /gc-(web|api|rules):/.exec(argv[3])[1];
  out(sc.remote[svc] + '\\n');
}
if (kind === 'pull') out('');
if (kind === 'imageInspect') out(sc.revision + '\\n');
if (kind === 'imageLs') out('');
if (kind === 'up') {
  for (const svc of ['web', 'api', 'rules']) {
    running[svc] = new RegExp('^\\\\s*' + svc + ':[\\\\s{]*image:\\\\s*["\\']?([^"\\'\\\\s}]+)', 'm').exec(entry.override)[1];
  }
  fs.writeFileSync(path.join(root, 'running.json'), JSON.stringify(running));
  out('');
}
`;

function setup(t, scenario = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gc-seam-test-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const box = {
    root,
    bin: path.join(root, 'bin'),
    envDir: path.join(root, 'env'),
    backupDir: path.join(root, 'backups'),
    stateDir: path.join(root, 'state'),
  };
  for (const dir of [box.bin, box.envDir, box.backupDir, box.stateDir]) fs.mkdirSync(dir, { mode: 0o700 });
  fs.writeFileSync(path.join(box.bin, 'docker'), DOCKER_STUB, { mode: 0o755 });
  fs.writeFileSync(
    path.join(box.envDir, 'backup.cnf'),
    `[client]\nhost=mysql\nuser=gc_backup\npassword=${CANARY}\n`,
    { mode: 0o600 },
  );
  fs.writeFileSync(path.join(box.envDir, API_ENV), `GC_API_EXAMPLE=${API_CANARY}\n`, { mode: 0o600 });
  // A running stack on release "old", and 14 daily dumps already on disk.
  const old = release('old');
  fs.writeFileSync(
    path.join(box.stateDir, 'current.digests'),
    SERVICES.map((s) => `${s} ${old[s]}\n`).join(''),
  );
  fs.writeFileSync(
    path.join(box.root, 'running.json'),
    JSON.stringify(Object.fromEntries(SERVICES.map((s) => [s, `${repoOf(s)}@${old[s]}`]))),
  );
  for (let i = 0; i < 14; i++) {
    const day = String(i + 1).padStart(2, '0');
    fs.writeFileSync(path.join(box.backupDir, `gc-daily-2026-10-${day}.sql.gz`), `fixture ${i}`, { mode: 0o600 });
  }
  fs.writeFileSync(
    path.join(box.root, 'scenario.json'),
    JSON.stringify({
      backupDir: box.backupDir,
      mysqlImage: MYSQL_IMAGE,
      remote: release('new'),
      revision: REVISION,
      body: BODY,
      runExit: 0,
      ...scenario,
    }),
  );
  return box;
}

function runUpdater(box) {
  const r = spawnSync(UPDATE, [], {
    encoding: 'utf8',
    timeout: 60000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: `${box.bin}:${process.env.PATH}`,
      GC_LOCK_FILE: path.join(box.root, 'lock'),
      GC_STATE_DIR: box.stateDir,
      GC_ENV_DIR: box.envDir,
      GC_COMPOSE_FILE: path.join(box.root, 'compose.yml'),
      GC_BACKUP_DIR: box.backupDir,
      GC_HEALTH_TIMEOUT: '10',
      GC_HEALTH_POLL: '0.1',
      // GC_BACKUP_CMD is deliberately unset: the default is the real gc-backup.sh beside the updater.
    },
  });
  assert.equal(r.error, undefined, `could not run the updater: ${r.error}`);
  const logFile = path.join(box.root, 'docker.log');
  const raw = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
  const calls = raw.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  assert.deepEqual(calls.filter((c) => c.kind === 'unknown').map((c) => c.argv), [], 'docker call outside both contracts');
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, calls, raw };
}

const files = (box) => fs.readdirSync(box.backupDir).sort();
const dailies = (box) => files(box).filter((n) => DAILY_RE.test(n));
const preupdates = (box) => files(box).filter((n) => PRE_RE.test(n));
const ups = (r) => r.calls.filter((c) => c.kind === 'up');

test('gc-seam: S1a an update writes one pre-update dump before up, leaving the dailies alone', (t) => {
  const box = setup(t);
  const before = dailies(box);
  const r = runUpdater(box);
  assert.equal(r.status, 0, `stdout: ${r.stdout} stderr: ${r.stderr}`);
  assert.match(r.stdout, /^gc-update: updated revision=[0-9a-f]{40} /m);
  const pre = preupdates(box);
  assert.equal(pre.length, 1);
  assert.deepEqual(dailies(box), before);
  assert.equal(before.length, 14);
  assert.equal(ups(r).length, 1);
  assert.deepEqual(ups(r)[0].backupDirAtUp.filter((n) => PRE_RE.test(n)), pre, 'dump was not on disk when up ran');
  const dump = path.join(box.backupDir, pre[0]);
  assert.equal(require('node:zlib').gunzipSync(fs.readFileSync(dump)).toString('utf8'), BODY);
  assert.equal((fs.statSync(dump).mode & 0o777).toString(8), '600');
  const run = r.calls.find((c) => c.kind === 'backupRun');
  assert.ok(run, 'the backup never called docker run');
  assert.ok(run.argv.includes('--single-transaction'));
  assert.ok(r.calls.findIndex((c) => c.kind === 'backupRun') < r.calls.findIndex((c) => c.kind === 'up'));
});

test('gc-seam: S1b the dump command fails: dump-failed, exit 1, no up', (t) => {
  const box = setup(t, { runExit: 1 });
  const before = files(box);
  const r = runUpdater(box);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^gc-update: dump-failed revision=[0-9a-f]{40}$/m);
  assert.equal(ups(r).length, 0);
  assert.deepEqual(files(box), before, 'a failed dump left or removed files');
});

test('gc-seam: S1c a truncated dump is refused the same way', (t) => {
  const box = setup(t, { body: '-- MySQL dump\nINSERT INTO word VALUES (1);\n' });
  const before = files(box);
  const r = runUpdater(box);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^gc-update: dump-failed revision=[0-9a-f]{40}$/m);
  assert.equal(ups(r).length, 0);
  assert.deepEqual(files(box), before, 'a truncated dump left or removed files');
});

test('gc-seam: S1d the updater passes a full 40-character sha and the backup accepts it', (t) => {
  const box = setup(t);
  assert.match(REVISION, /^[0-9a-f]{40}$/);
  const r = runUpdater(box);
  assert.equal(r.status, 0, `stdout: ${r.stdout} stderr: ${r.stderr}`);
  // Exit 2 from the backup (bad usage) would be dump-failed; instead the file carries the sha.
  assert.doesNotMatch(r.stdout, /dump-failed/);
  const [name] = preupdates(box);
  assert.equal(PRE_RE.exec(name)[1], REVISION);
  assert.equal(r.calls.filter((c) => c.kind === 'backupRun').length, 1);
});

test('gc-seam: S1e the credential canary appears in no log, output or docker environment', (t) => {
  const outputs = [];
  for (const scenario of [{}, { runExit: 1 }, { body: '-- MySQL dump\n' }]) {
    const box = setup(t, scenario);
    const r = runUpdater(box);
    outputs.push(r.stdout, r.stderr, r.raw);
    for (const dir of [box.stateDir, box.backupDir]) {
      for (const name of fs.readdirSync(dir)) {
        outputs.push(fs.readFileSync(path.join(dir, name), 'latin1'));
      }
    }
    // The stub's own view: nothing it was given (argv or env) carries either canary.
    assert.ok(r.calls.length > 0);
  }
  for (const text of outputs) {
    assert.ok(!text.includes(CANARY), 'cnf canary leaked');
    assert.ok(!text.includes(API_CANARY), 'api env canary leaked');
  }
});
