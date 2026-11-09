'use strict';
// deploy/check-bundle.sh, the gate that stops a built bundle from naming a forbidden URL
// (plan.md task D3, requirements R3).
//
//   node --test deploy/vm/test/check-bundle.test.js
//
// These run the real script against trees generated under mkdtemp. No fixture is committed, because
// `node --test <dir>` runs every .js below the directory. The URLs below are only bytes in
// those trees: nothing here contacts any host.
//
// The spec doesn't say which stream the lines go to, so they're read from stdout and stderr together.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const SCRIPT = path.resolve(__dirname, '..', '..', 'check-bundle.sh');
const ORIGIN_HOST = 'grammarcruncher' + '.languages.ufl.edu';
const API = `${ORIGIN_HOST}/api`;
const SUBMISSION = `${ORIGIN_HOST}/submission`;
const MOCK = 'localhost' + ':3002';
const RULES = 'localhost' + ':8000';
const CLEAN_JS = 'var base="/api",rules="/rules";console.log(base,rules);';

function tmpRoot(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'check-bundle-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

// files: { 'relative/path': string or Buffer }. Returns the absolute path of the tree.
function tree(root, name, files) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [rel, body] of Object.entries(files)) {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  }
  return dir;
}

const bundle = (files) => ({ 'index.html': '<!doctype html><title>GC</title>', ...files });

function run(args, cwd) {
  assert.ok(fs.existsSync(SCRIPT), `deploy/check-bundle.sh must exist at ${SCRIPT} (D3 creates it)`);
  const r = spawnSync(SCRIPT, args, { encoding: 'utf8', cwd });
  assert.equal(r.error, undefined, `could not start check-bundle.sh: ${r.error}`);
  const output = `${r.stdout}${r.stderr}`;
  return { status: r.status, output, lines: output.split('\n').filter((l) => l !== '') };
}

// Each hit line as { file, string }, with the file resolved against cwd so that a relative argument
// and an absolute one name the same path. A line that isn't a hit line fails the test.
function hits(result, cwd) {
  return result.lines.map((line) => {
    const m = /^check-bundle: (.+): (\S+)$/.exec(line);
    assert.ok(m, `not a "check-bundle: <file>: <string>" line: ${line}`);
    return { file: path.resolve(cwd, m[1]), string: m[2] };
  });
}

function assertOk(result, count) {
  assert.equal(result.status, 0, `expected exit 0, got ${result.status}: ${result.output}`);
  assert.deepEqual(result.lines, [`check-bundle: ok files=${count}`]);
}

function assertHits(result, cwd, expected) {
  const order = (a, b) => `${a.file} ${a.string}`.localeCompare(`${b.file} ${b.string}`);
  assert.equal(result.status, 1, `expected exit 1, got ${result.status}: ${result.output}`);
  assert.deepEqual(hits(result, cwd).sort(order), [...expected].sort(order));
}

function assertRefused(result, label) {
  assert.equal(result.status, 2, `${label}: expected exit 2, got ${result.status}: ${result.output}`);
  assert.ok(result.output.trim() !== '', `${label}: exit 2 must print a reason`);
  assert.doesNotMatch(result.output, /check-bundle: ok/, `${label}: must not claim ok`);
}

test('check-bundle: CB1 clean trees exit 0 with one line counting every regular file', (t) => {
  const root = tmpRoot(t);
  const student = tree(root, 'student', bundle({
    'static/js/main.1a2b.js': CLEAN_JS,
    'static/css/main.3c4d.css': 'body{margin:0}',
  }));
  const admin = tree(root, 'admin', bundle({ 'static/js/main.5e6f.chunk.js': CLEAN_JS }));
  assertOk(run([admin, student], root), 5);
  assertOk(run([admin], root), 2);
});

const STRINGS = [
  ['CB2', API, `var a="https://${API}/word";`],
  ['CB3', SUBMISSION, `fetch("https://${SUBMISSION}/send");`],
  ['CB4', MOCK, `var a={REACT_APP_BASE_API_DEV:"http://${MOCK}"};`],
  ['CB5', RULES, `var a=e.url||"http://${RULES}";`],
];

for (const [id, string, js] of STRINGS) {
  test(`check-bundle: ${id} ${string} in a .js exits 1, naming the file and the string`, (t) => {
    const root = tmpRoot(t);
    const dir = tree(root, 'bundle', bundle({
      'static/js/clean.js': CLEAN_JS,
      'static/js/main.9f8e.chunk.js': `${CLEAN_JS}${js}${CLEAN_JS}`,
    }));
    assertHits(run([dir], root), root, [
      { file: path.join(dir, 'static/js/main.9f8e.chunk.js'), string },
    ]);
  });
}

test('check-bundle: CB6 a hit only in a .map or a binary file still fails', (t) => {
  const root = tmpRoot(t);
  const withMap = tree(root, 'map', bundle({
    'static/js/main.js': CLEAN_JS,
    'static/js/main.js.map': `{"version":3,"sourcesContent":["a||\\"http://${RULES}\\""]}`,
  }));
  assertHits(run([withMap], root), root, [
    { file: path.join(withMap, 'static/js/main.js.map'), string: RULES },
  ]);

  const binary = Buffer.concat([Buffer.from([0, 1, 2, 0, 255, 0]), Buffer.from(MOCK), Buffer.from([0, 0, 254])]);
  const withBinary = tree(root, 'binary', bundle({ 'static/media/font.woff2': binary }));
  assertHits(run([withBinary], root), root, [
    { file: path.join(withBinary, 'static/media/font.woff2'), string: MOCK },
  ]);
});

test('check-bundle: CB7 a hit nested in the second argument fails, with one line per hit', (t) => {
  const root = tmpRoot(t);
  const first = tree(root, 'first', bundle({ 'static/js/main.js': CLEAN_JS }));
  const second = tree(root, 'second', bundle({
    'static/js/deep/er still/chunk.js': `var a="https://${API}";`,
  }));
  // Relative, as the Dockerfile passes them.
  assertHits(run(['first', 'second'], root), root, [
    { file: path.join(second, 'static/js/deep/er still/chunk.js'), string: API },
  ]);

  // Hits in both arguments, one file holding two strings, and a dotfile: "every regular file".
  const both = tree(root, 'both', bundle({
    'static/js/two.js': `var a="http://${MOCK}",b="http://${RULES}";`,
    'static/.hidden': `https://${SUBMISSION}/`,
  }));
  const dirty = tree(root, 'dirty', bundle({ 'a.js': `http://${RULES}` }));
  assertHits(run([dirty, both], root), root, [
    { file: path.join(dirty, 'a.js'), string: RULES },
    { file: path.join(both, 'static/js/two.js'), string: MOCK },
    { file: path.join(both, 'static/js/two.js'), string: RULES },
    { file: path.join(both, 'static/.hidden'), string: SUBMISSION },
  ]);
});

test('check-bundle: CB8 no args, a missing directory or no index.html exit 2 with a reason', (t) => {
  const root = tmpRoot(t);
  const good = tree(root, 'good', bundle({ 'static/js/main.js': CLEAN_JS }));
  const missing = path.join(root, 'not-there');
  const noIndex = tree(root, 'no-index', { 'static/js/main.js': CLEAN_JS });
  const empty = tree(root, 'empty', {});
  // apps/ instead of apps/admin/build: an index.html further down doesn't make it a bundle.
  const parent = tree(root, 'parent', { 'build/index.html': '<!doctype html>' });
  const asFile = path.join(good, 'index.html');

  assertRefused(run([], root), 'no args');
  assertRefused(run([missing], root), 'missing directory');
  assertRefused(run([noIndex], root), 'no index.html');
  assertRefused(run([empty], root), 'empty directory');
  assertRefused(run([parent], root), 'index.html only below the top');
  assertRefused(run([asFile], root), 'a file, not a directory');
  assertRefused(run([good, missing], root), 'good, then missing');
  assertRefused(run([missing, good], root), 'missing, then good');
  assertRefused(run([good, noIndex], root), 'good, then no index.html');
});

test('check-bundle: CB9 the bare origin alone passes, and the strings match literally', (t) => {
  const root = tmpRoot(t);
  const dir = tree(root, 'bundle', bundle({
    // REACT_APP_STUDENT_URL legitimately compiles the origin in.
    'static/js/main.js': `var student="https://${ORIGIN_HOST}";window.open(student+"/assignment");`,
    // Fixed strings: the dots are dots, so this isn't the forbidden host.
    'static/js/other.js': `var a="https://${ORIGIN_HOST.replace(/\./g, '-')}/api";`,
  }));
  assertOk(run([dir], root), 3);
});

test('check-bundle: CB10 the script is executable and starts with a shebang', () => {
  assert.ok(fs.existsSync(SCRIPT), `deploy/check-bundle.sh must exist at ${SCRIPT} (D3 creates it)`);
  const { mode } = fs.statSync(SCRIPT);
  assert.equal(mode & 0o100, 0o100, `check-bundle.sh mode is ${(mode & 0o777).toString(8)}; it must be executable`);
  assert.match(fs.readFileSync(SCRIPT, 'utf8'), /^#!\S/, 'check-bundle.sh must start with a shebang');
});
