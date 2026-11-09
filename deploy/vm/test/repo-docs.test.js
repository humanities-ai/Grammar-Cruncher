'use strict';
// The repo docs after vm-deploy (plan.md task D7, D-7 in decisions.md, "Corrections to the spec").
//
//   node --test deploy/vm/test/repo-docs.test.js
//
// TEXT ONLY. These read AGENTS.md, README.md, bitbucket-pipelines.yml and docs/specs/vm-deploy/design.md.
// Each check looks inside the one section that must carry it, found by its heading, so a word elsewhere
// can't satisfy it. A section runs from its heading to the next heading of the same or a higher level;
// lines inside ``` or ~~~ fences are never headings. Text is compared after curly quotes become straight
// and runs of whitespace become one space, so re-wrapping a paragraph changes nothing.
//
// Where plan.md gives exact text (the AGENTS.md Layout row, the `## Never` bullets, the Bitbucket
// comment) the check is on that text, whole. Elsewhere it's on the key phrases. The `## Never` checks
// also prove nothing safety-related was lost: `.kit/deny-commands` is still named, the requests rule is
// still there, and the host-bind bullet still opens with the old "Never bind" rule, unchanged.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const ANY_ADDR = ['0', '0', '0', '0'].join('.');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function norm(s) {
  return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
}

// The lines of the section whose heading is `level` hashes and whose title (backticks dropped) starts
// with `title`, heading line excluded. Fails as an assertion, never a harness error, if it's missing.
function section(md, level, title, file) {
  const lines = md.split('\n');
  let fence = null;
  let start = -1;
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = /^\s*(```|~~~)/.exec(line);
    if (f) {
      if (fence === null) fence = f[1];
      else if (f[1] === fence) fence = null;
      if (start >= 0) out.push(line);
      continue;
    }
    const h = fence === null && /^(#{1,6}) (.*)$/.exec(line);
    if (h) {
      if (start >= 0 && h[1].length <= level) break;
      if (start < 0 && h[1].length === level && h[2].replace(/`/g, '').trim().startsWith(title)) {
        start = i;
        continue;
      }
    }
    if (start >= 0) out.push(line);
  }
  assert.ok(start >= 0, `${file}: no "${'#'.repeat(level)} ${title}" heading`);
  return out;
}

// Top-level `- ` bullets of a section, each joined with its indented continuation lines.
function bullets(lines) {
  const out = [];
  let open = false;
  for (const line of lines) {
    if (/^- /.test(line)) {
      out.push(line.slice(2));
      open = true;
    } else if (open && /^\s+\S/.test(line)) out[out.length - 1] += ' ' + line;
    else open = false;
  }
  return out.map(norm);
}

function includesAll(text, phrases, where) {
  for (const p of phrases) assert.ok(text.includes(p), `${where} should contain: ${p}\n--- it reads:\n${text}`);
}

test('repo-docs: RD1 AGENTS.md Layout table has the deploy/ row, right after scripts/', () => {
  const rows = section(read('AGENTS.md'), 2, 'Layout', 'AGENTS.md').filter((l) => l.startsWith('|')).map(norm);
  const scripts = rows.findIndex((r) => r.startsWith('| `scripts/` |'));
  assert.ok(scripts >= 0, 'AGENTS.md Layout table: no `scripts/` row');
  const want = norm('| `deploy/` | How production will run: three image Dockerfiles, compose files, the dev proxy, ' +
    'env templates, the VM updater and backup (`vm/`). Runbook: its `README.md`. |');
  assert.ok(rows.some((r) => r.startsWith('| `deploy/` |')), `AGENTS.md Layout table: no \`deploy/\` row\n${rows.join('\n')}`);
  assert.equal(rows[scripts + 1], want, 'AGENTS.md Layout: the row after `scripts/` should be the deploy/ row, exactly');
});

test('repo-docs: RD2 AGENTS.md Testing names deploy/vm/test/ in its first paragraph', () => {
  const lines = section(read('AGENTS.md'), 3, 'Testing', 'AGENTS.md');
  const blank = lines.findIndex((l, i) => i > 0 && l.trim() === '');
  const first = norm(lines.slice(0, blank < 0 ? lines.length : blank).join(' '));
  includesAll(first, [
    'via `EXTRA_FAST_CMD`), then `node --test deploy/vm/test/` (the deploy scripts against a stubbed `docker`, ' +
      'plus `docker compose config` checks that need the CLI and no daemon)',
  ], 'AGENTS.md Testing, first paragraph');
});

test('repo-docs: RD3 AGENTS.md Deploy names publish.yml, gc-update.timer, the runbook and Bitbucket', () => {
  const body = norm(section(read('AGENTS.md'), 2, 'Deploy', 'AGENTS.md').join('\n'));
  includesAll(body, ['.github/workflows/publish.yml', 'gc-update.timer', 'deploy/README.md', 'bitbucket-pipelines.yml'],
    'AGENTS.md ## Deploy');
  includesAll(body, [
    'Two paths until cutover.',
    '**Today:** `bitbucket-pipelines.yml` (slated for replacement) triggers the `gc-admin-built-files` and ' +
      '`gc-student-built-files` pipelines',
    '**After cutover:** a push to `main` runs `.github/workflows/publish.yml`, which tests, builds `gc-web`, ' +
      '`gc-api` and `gc-rules`, pushes `sha-<sha>` to GHCR, smoke-tests them and moves `main`',
    "the UF VM's `gc-update.timer` polls for that tag",
    'Runbook: `deploy/README.md`.',
    "No preview deploys exist; agents make none, and can't build images, because the sandbox has no Docker socket.",
    "`npm run deploy` in admin points at a `test.sh` that doesn't exist.",
  ], 'AGENTS.md ## Deploy');
  assert.ok(!body.includes('Nothing here builds production'), 'AGENTS.md ## Deploy still says "Nothing here builds production"');
});

test('repo-docs: RD4 AGENTS.md Never keeps its safety rules: D-7 first bullet, host binds, containers', () => {
  const list = bullets(section(read('AGENTS.md'), 2, 'Never', 'AGENTS.md'));
  const d7 = norm('Never send requests to `grammarcruncher.languages.ufl.edu`, and never serve the output of ' +
    '`npm run build` locally: built from `.env.example`, it talks to the production API. Both are in ' +
    '`.kit/deny-commands`. The `gc-web` image is the exception: `deploy/web.Dockerfile` builds with `/api` and ' +
    '`/rules`, so its API and Rule Engine calls go only to the origin that served it (R3, enforced by ' +
    '`deploy/check-bundle.sh`). Booting it locally through `deploy/compose.dev-proxy.yml` on 127.0.0.1 is ' +
    "allowed; agents can't, because the sandbox has no Docker socket.");
  assert.ok(list.length > 0, 'AGENTS.md ## Never has no bullets');
  assert.ok(list[0].includes('`.kit/deny-commands`'), 'AGENTS.md ## Never, first bullet: `.kit/deny-commands` is no longer named');
  assert.equal(list[0], d7, 'AGENTS.md ## Never, first bullet should be the D-7 text, exactly');

  const binds = list.filter((b) => b.includes(ANY_ADDR));
  assert.equal(binds.length, 1, `AGENTS.md ## Never: expected one bullet naming ${ANY_ADDR}, found ${binds.length}`);
  const hostRule = norm('Never bind a service to `' + ANY_ADDR + '` or `::`. Neither app has auth, and dev boxes ' +
    'have public IPs. URLs compiled into the bundle resolve in the viewer\'s browser, and the CORS allow-list is ' +
    '`localhost`-only. Forward ports over SSH to `127.0.0.1` (not `localhost`, which can be `::1`).');
  assert.ok(binds[0].startsWith(hostRule), `AGENTS.md ## Never: the ${ANY_ADDR} bullet no longer opens with the host-bind rule, unchanged\n${binds[0]}`);
  const containers = norm("Inside a container it's required, so the proxy can reach the service on the compose " +
    "network; that isn't a host bind. `deploy/compose.yml` publishes no host port for `web`, `api` or `rules`, " +
    'and `deploy/smoke.sh` checks it.');
  assert.equal(binds[0], hostRule + ' ' + containers, `AGENTS.md ## Never: the ${ANY_ADDR} bullet should end with the container sentences`);
});

test('repo-docs: RD5 README Deployment names publish.yml and drops "Nothing in this repo builds"', () => {
  const lines = section(read('README.md'), 2, 'Deployment', 'README.md');
  const body = norm(lines.join('\n'));
  assert.ok(!/Nothing in this repo builds/i.test(body), 'README ## Deployment still says "Nothing in this repo builds"');
  includesAll(body, ['publish.yml', 'gc-update.timer', 'deploy/README.md', 'bitbucket-pipelines.yml', 'Today', 'After cutover'],
    'README ## Deployment');
  const today = lines.findIndex((l) => l.includes('Today'));
  const after = lines.findIndex((l) => l.includes('After cutover'));
  const steps = [1, 2, 3, 4].map((n) => lines.findIndex((l) => l.startsWith(`${n}. `)));
  assert.ok(steps.every((i) => i >= 0), 'README ## Deployment: the numbered old-pipeline steps 1 to 4 are gone');
  assert.ok(today < steps[0] && (after < today || after > steps[3]),
    'README ## Deployment: the numbered steps should sit under "Today", not under "After cutover"');
});

test('repo-docs: RD6 bitbucket-pipelines.yml keeps both REPOSITORY lines and points at deploy/README.md', () => {
  const text = read('bitbucket-pipelines.yml');
  const lines = text.split('\n');
  for (const repo of ['gc-admin-built-files', 'gc-student-built-files']) {
    const want = `              REPOSITORY: '${repo}'`;
    assert.equal(lines.filter((l) => l === want).length, 1, `bitbucket-pipelines.yml: the line "${want}" changed or is gone`);
  }
  const comment = norm(lines.filter((l) => /^\s*#/.test(l)).map((l) => l.replace(/^\s*#\s?/, '')).join(' '));
  assert.ok(!comment.includes('Slated for replacement by a new CI/CD pipeline.'), 'bitbucket-pipelines.yml: the old "Slated for replacement" sentence is still there');
  includesAll(comment, ['Replaced at cutover by .github/workflows/publish.yml and deploy/ (see deploy/README.md); ' +
    'remove this file in its own change afterwards.'], 'bitbucket-pipelines.yml comment');
});

test('repo-docs: RD7 design.md carries the corrections to the spec', () => {
  const md = read('docs/specs/vm-deploy/design.md');
  const flat = norm(md);
  assert.ok(!flat.includes('eduPersonAffiliation'), 'design.md still names eduPersonAffiliation');
  assert.ok(!/or seed\b/i.test(flat), 'design.md still says "or seed"');
  assert.ok(!/copy each `?\.env\.example/i.test(flat), 'design.md still says "copy each `.env.example`"');

  const routing = norm(section(md, 3, 'Routing table the production proxy must implement', 'design.md').join('\n'));
  includesAll(routing, ['primary-affiliation'], 'design.md routing table');
  const actions = section(md, 2, 'Production actions', 'design.md');
  const start = actions.findIndex((x) => x.startsWith('5. '));
  const end = actions.findIndex((x) => x.startsWith('6. '));
  assert.ok(start >= 0, 'design.md Production actions: no action 5');
  const five = norm(actions.slice(start, end > start ? end : actions.length).join(' '));
  includesAll(five, ['primary-affiliation'], 'design.md Production actions, action 5');

  const compose = norm(section(md, 2, 'deploy/compose.yml', 'design.md').join('\n'));
  includesAll(compose, ['GC_INSTRUCTOR_DEPTS'], 'design.md compose.yml section (the api env list)');
  const images = norm(section(md, 2, 'Images', 'design.md').join('\n'));
  includesAll(images, ['GENERATE_SOURCEMAP=false'], 'design.md Images section (gc-web build)');
});
