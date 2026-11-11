'use strict';
// The runbook, deploy/README.md (plan.md task D6, R12, R16, R17, design "Production actions").
//
//   node --test deploy/vm/test/runbook.test.js
//
// TEXT ONLY. Nobody has run a command in this runbook; passing proves what it says, not that it works.
// It will be followed as root on production, so the checks are scoped: each looks inside the one
// section that must carry it, found by its `## ` heading, so a word elsewhere can't satisfy it.
//
// The level-2 headings, exactly these twelve, in this order, and no other `## ` heading:
//   ## Overview
//   ## VM bootstrap
//   ## tdp-db
//   ## Env files
//   ## Registry and timers
//   ## Routing table for the Shibboleth dev
//   ## Content
//   ## Pre-cutover testing
//   ## Cutover checklist
//   ## Rollback and pinning
//   ## Restore
//   ## Seeing a real error
// Matching ignores backticks, a leading "N. " and one trailing parenthetical ("## Restore (R12, R16)").
// A section runs to the next `## ` heading, so `###` subsections belong to it. Lines inside ``` or ~~~
// fences are never headings. "Code" below means fenced blocks plus inline `spans`; a "docker command"
// is one segment of a code line (backslash continuations joined, split on | && || ;) starting with
// `docker` or `sudo docker`. The restore pipeline, the no-tty rule and the no-seed rule read fenced
// blocks only, so prose like "never `-t`" or "never `npm run seed`" is fine.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const README = path.resolve(__dirname, '..', '..', 'README.md');
const HEADINGS = ['Overview', 'VM bootstrap', 'tdp-db', 'Env files', 'Registry and timers',
  'Routing table for the Shibboleth dev', 'Content', 'Pre-cutover testing', 'Cutover checklist',
  'Rollback and pinning', 'Restore', 'Seeing a real error'];
const PATHS = ['/api/*', '/rules/*', '/admin/*', '/*', '/Shibboleth.sso/*'];

function readme() {
  assert.ok(fs.existsSync(README), `deploy/README.md must exist at ${README} (D6 writes it)`);
  return fs.readFileSync(README, 'utf8');
}

function parse(text) {
  const lines = text.split('\n');
  const heads = [];
  const code = []; // [lineIndex, codeText, fenced]
  let fence = null;
  lines.forEach((line, i) => {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f && (!fence || line.trim().startsWith(fence))) { fence = fence ? null : f[1]; return; }
    if (fence) { code.push([i, line, true]); return; }
    for (const m of line.matchAll(/`([^`\n]+)`/g)) code.push([i, m[1], false]);
    const h = line.match(/^##\s+(.*?)\s*#*\s*$/);
    if (h) heads.push({ title: h[1].replace(/`/g, '').replace(/^\d+\.\s+/, '').trim(), line: i });
  });
  heads.forEach((h, k) => { h.end = k + 1 < heads.length ? heads[k + 1].line : lines.length; });
  return { lines, heads, code };
}

const matches = (title, want) => title === want || (title.startsWith(`${want} (`) && title.endsWith(')'));

function section(doc, want) {
  const h = doc.heads.find((x) => matches(x.title, want));
  assert.ok(h, `no "## ${want}" section`);
  const text = doc.lines.slice(h.line, h.end).join('\n'); // the heading line counts, e.g. "(R17)"
  const inside = doc.code.filter(([i]) => i > h.line && i < h.end);
  const code = inside.map(([, c]) => c).join('\n');
  const fenced = inside.filter(([, , f]) => f).map(([, c]) => c).join('\n');
  return { text, code, fenced };
}

function dockerCommands(code) {
  return code.replace(/\\\n\s*/g, ' ').split('\n')
    .flatMap((l) => l.split(/\s*(?:&&|\|\||\||;)\s*/))
    .map((s) => s.trim()).filter((s) => /^(sudo\s+)?docker\b/.test(s));
}

const has = (hay, needle) => (needle instanceof RegExp ? needle.test(hay) : hay.includes(needle));

test('runbook: RB1 deploy/README.md has the twelve section headings, in order, and no others', () => {
  const doc = parse(readme());
  const titles = doc.heads.map((h) => h.title);
  assert.equal(titles.length, HEADINGS.length, `expected 12 "## " headings, got: ${JSON.stringify(titles)}`);
  titles.forEach((t, k) => assert.ok(matches(t, HEADINGS[k]), `heading ${k + 1} is "${t}", expected "${HEADINGS[k]}"`));
});

test('runbook: RB2 the routing table has all five paths, primary-affiliation and 401, no eduPersonAffiliation', () => {
  const s = section(parse(readme()), 'Routing table for the Shibboleth dev');
  const rows = new Map();
  for (const line of s.text.split('\n').filter((l) => l.trim().startsWith('|'))) {
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    rows.set(cells[0].replace(/`/g, ''), line);
  }
  for (const p of PATHS) assert.ok(rows.has(p), `routing table has no row for ${p}`);
  assert.match(rows.get('/api/*'), /api:3002/);
  assert.match(rows.get('/api/*'), /\b401\b/, 'the /api/* row must say 401 with no session');
  assert.match(rows.get('/rules/*'), /rules:8000/);
  assert.match(rows.get('/admin/*'), /web:8080/);
  assert.match(rows.get('/*'), /web:8080/);
  for (const needle of ['primary-affiliation', 'X-Remote-User', 'X-Remote-Dept', 'X-Remote-Affiliation',
    /re-?resolv/i, /access log/i]) {
    assert.ok(has(s.text, needle), `routing section must mention ${needle}`);
  }
  assert.doesNotMatch(s.text, /eduPersonAffiliation/, 'the corrected table uses primary-affiliation');
});

test('runbook: RB3 the restore section: --pull never, --log-driver none, scratch first, LOCK TABLES, timer, no tty', () => {
  const s = section(parse(readme()), 'Restore');
  const cmds = dockerCommands(s.fenced);
  const restore = cmds.find((c) => /\bdocker run\b/.test(c) && /--entrypoint mysql\b/.test(c));
  assert.ok(restore, 'no `docker run … --entrypoint mysql …` command in a fenced block of the restore section');
  for (const flag of [/(^|\s)-i(\s|$)/, '--rm', '--pull never', '--log-driver none', '--network tdp-db',
    'admin.cnf', 'readonly', '--defaults-extra-file=']) {
    assert.ok(has(restore, flag), `the restore docker run lacks ${flag}: ${restore}`);
  }
  assert.match(s.fenced.replace(/\\\n\s*/g, ' '), /gzip -dc .*\|\s*(sudo\s+)?docker run/, 'gzip -dc <dump> | docker run …');
  for (const c of cmds) {
    const tty = c.split(/\s+/).filter((t) => /^-[A-Za-z]*t[A-Za-z]*$/.test(t) || /^--tty\b/.test(t));
    assert.deepEqual(tty, [], `never allocate a tty in the restore: ${c}`);
  }
  for (const needle of ['LOCK TABLES', 'gc_api', '/etc/tdp/admin.cnf', 'schema_migrations', '/healthz',
    'DROP DATABASE gc_restore', 'gc-update.timer', 'VM check 5']) {
    assert.ok(s.text.includes(needle), `restore section must mention ${needle}`);
  }
  const at = (re) => { const m = s.text.match(re); assert.ok(m, `restore section lacks ${re}`); return m.index; };
  const scratch = at(/CREATE DATABASE gc_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin/);
  const stopTimer = at(/systemctl stop gc-update\.timer/);
  const stopApi = at(/docker compose -p gc stop api/);
  const drop = at(/DROP DATABASE gc\b/);
  assert.ok(scratch < drop, 'the scratch restore comes before dropping gc');
  assert.ok(stopTimer < drop && stopApi < drop, 'stop gc-update.timer and api before dropping gc');
  assert.match(s.text.slice(drop), /gc-update\.service/, 'run gc-update.service after the restore into gc');
  assert.match(s.text.slice(drop), /systemctl start gc-update\.timer/, 'restart the timer last');
});

test('runbook: RB4 the content section imports, and says never to seed', () => {
  const doc = parse(readme());
  const s = section(doc, 'Content');
  const imp = dockerCommands(s.code).find((c) => c.includes('npm run import'));
  assert.ok(imp, 'no docker command running `npm run import` in the content section');
  for (const part of ['docker compose -p gc -f /opt/gc/deploy/compose.yml -f /var/lib/gc/digests.override.yml run --rm --no-deps', ':/tmp/snapshot.json:ro',
    'npm run import -w gc-api -- /tmp/snapshot.json']) {
    assert.ok(imp.includes(part), `the import command lacks ${part}: ${imp}`);
  }
  assert.ok(s.text.split('\n').some((l) => /never/i.test(l) && /\bseed\b/i.test(l)), 'say never to seed');
  assert.match(s.text, /empty/i, 'say that starting empty is the alternative');
  assert.match(s.text, /VM check 10/);
  const seeding = doc.code.filter(([, c, f]) => f && /\brun\s+seed\b|\bseed\.js\b/.test(c)).map(([, c]) => c);
  assert.deepEqual(seeding, [], 'no fenced command anywhere in the runbook runs seed');
});

test('runbook: RB5 the VM check, bad.revision, GC_TAG=, R17, the $ warning, read:packages and the rest', () => {
  const doc = parse(readme());
  const required = {
    'Overview': [/x86-64|amd64/, /agent/i],
    'VM bootstrap': ['git archive', 'sudo tar -x -C /opt/gc', 'unattended-upgrades', 'daemon.json', 'log-opts',
      'max-size', 'compose.yml'],
    'tdp-db': ['gc_api', 'gc_backup', '/etc/gc/backup.cnf', /ECS/, /digest/],
    'Env files': ['deploy/*.env.example', '0600', '$', /single-quot/i, /URL-encod/i, 'DATABASE_URL', /DeepL/,
      /Anthropic/, /rotate/i],
    'Registry and timers': ['docker login ghcr.io', 'read:packages', 'VM check', 'systemd-run --wait --pipe',
      'imagetools inspect', 'image ls --digests', 'org.opencontainers.image.revision', 'gc-backup.sh --pre-update',
      'com.docker.compose.oneoff=False', 'systemd-analyze verify', 'gc-update.timer', 'gc-backup.timer'],
    'Pre-cutover testing': ['R17', /hosts/i, /Shibboleth/, /DNS/],
    'Cutover checklist': ['bitbucket-pipelines.yml', /DNS/, /snapshot/i],
    'Rollback and pinning': ['GC_TAG=sha-', 'bad.revision', 'systemctl stop gc-update.timer',
      'systemctl start gc-update.service'],
    'Seeing a real error': ['up -d web api rules', 'mysqldump', '/dev/null', /secret/i],
  };
  const missing = [];
  for (const [name, needles] of Object.entries(required)) {
    const s = section(doc, name);
    for (const n of needles) if (!has(s.text, n)) missing.push(`${name}: ${n}`);
  }
  assert.deepEqual(missing, [], 'sections lack required content');
});

// Placeholders: empty, <…>, … or ... . Other keys, tokens and secrets may also say CHANGE_ME.
const placeholder = (v, strict) => v === '' || /^<[^>]*>$/.test(v) || /^(…|\.\.\.)/.test(v) || (!strict && v === 'CHANGE_ME');
const ASSIGN = /\b([A-Za-z_]*(?:password|passwd|token|secret|api_key))\s*=\s*['"]?(<[^>\n]*>|[^\s`'",;)]*)/gi;
const TOKENS = [/gh[pousr]_[A-Za-z0-9]{20,}/, /github_pat_\w{20,}/, /sk-ant-[\w-]{10,}/, /\bAKIA[0-9A-Z]{16}\b/,
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bBearer\s+[\w.~+/-]{20,}/];

function secrets(text) {
  const found = [];
  for (const m of text.matchAll(ASSIGN)) {
    if (!placeholder(m[2], /pass/i.test(m[1]))) found.push(m[0]);
  }
  for (const m of text.matchAll(/IDENTIFIED\s+(?:WITH\s+\S+\s+)?BY\s+(['"])(.*?)\1/gi)) {
    if (!placeholder(m[2], true)) found.push(m[0]);
  }
  for (const m of text.matchAll(/\bmysql\w*\b[^\n]*?\s-p(\S+)/g)) if (!placeholder(m[1], true)) found.push(m[0]);
  for (const re of TOKENS) { const m = text.match(re); if (m) found.push(m[0]); }
  for (const m of text.matchAll(/[A-Za-z0-9_+-]{32,}/g)) {
    if (/[A-Z]/.test(m[0]) && /[a-z]/.test(m[0]) && /[0-9]/.test(m[0])) found.push(m[0]);
  }
  return found;
}

test('runbook: RB6 no secret values: password= only with a placeholder, and nothing that looks like a token', () => {
  const text = readme();
  // The scanner itself, on synthetic values, so a regex that never matches can't pass RB6.
  const canary = 'CANARY' + '-not-a-real-password';
  assert.equal(secrets(`password=${canary}`).length, 1);
  assert.equal(secrets(`MYSQL_PASSWORD='${canary}'`).length, 1);
  assert.equal(secrets(`IDENTIFIED BY '${canary}'`).length, 1);
  assert.equal(secrets('gh' + 'p_' + 'A'.repeat(36)).length, 1);
  assert.equal(secrets('x'.repeat(16) + 'Y'.repeat(16) + '7').length, 1);
  assert.deepEqual(secrets('password=<admin password>\npassword=…\n`password=` line\nDEEPL_API_KEY=CHANGE_ME'), []);
  assert.deepEqual(secrets(text), [], 'deploy/README.md holds what looks like a secret value');
});
