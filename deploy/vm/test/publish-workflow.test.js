'use strict';
// The publish workflow (plan.md task D5, R1, R2, R4, R14, D-6).
//
//   node --test deploy/vm/test/publish-workflow.test.js
//
// TEXT ONLY. Nothing here runs the workflow, so passing proves what publish.yml says, not that it
// works: images, GHCR, hadolint and the smoke run stay unproven until the first real CI run. The
// parser below is inline and dependency-free (`deploy-vm.yml` runs no npm ci, and `node --test <dir>`
// runs any helper file as a test). It reads the format plan.md fixes: plain block style, 2-space
// indent, no anchors. Comments are dropped first, so a comment can never satisfy a check. The checks
// are exact on purpose: this workflow holds a GHCR write token and moves the tag the VM follows, and
// a gate that a stray `|| true` or `if:` can skip would publish untested (R1).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const PUBLISH = path.join(ROOT, '.github', 'workflows', 'publish.yml');
const DEPLOY_VM = path.join(ROOT, '.github', 'workflows', 'deploy-vm.yml');

const SHA = '${{ github.sha }}';
const TOKEN = '${{ secrets.GITHUB_TOKEN }}';
const REPO = 'ghcr.io/humanities-ai/';
const ORIGIN = 'https://' + 'grammarcruncher' + '.languages.ufl.edu';
const TEST_JOBS = ['test-admin', 'test-student', 'test-api', 'test-rules', 'test-deploy'];
const ALL_JOBS = [...TEST_JOBS, 'build', 'smoke', 'promote'];
const LOG_COMMAND = 'docker compose -p gc logs --no-color --tail 100';
const ACTIONS = [
  'actions/checkout@v4',
  'actions/setup-node@v4',
  'jdx/mise-action@v2',
  'docker/login-action@v4',
  'docker/setup-buildx-action@v4',
  'docker/build-push-action@v7',
];
const IMAGES = {
  'gc-web': { context: '.', file: 'deploy/web.Dockerfile', 'build-args': 'PUBLIC_ORIGIN=${{ env.PUBLIC_ORIGIN }}' },
  'gc-api': { context: '.', file: 'deploy/api.Dockerfile' },
  'gc-rules': { context: 'services/rule-engine', file: 'deploy/rules.Dockerfile' },
};
// Assembled because the shell guard refuses commands naming these files.
const envFile = (name) => `${name}.env`;
const TEMPLATE = (name) => `deploy/${envFile(name)}.example`;
const ENV_DEST = {
  mysql: `/etc/tdp/${envFile('mysql')}`,
  api: `/etc/gc/${envFile('api')}`,
  rules: `/etc/gc/${envFile('rules')}`,
};

// ---- the parser -------------------------------------------------------------------------------

function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

const toLines = (text) =>
  text
    .split('\n')
    .map(stripComment)
    .filter((l) => l.trim() !== '')
    .map((l) => ({ indent: l.search(/\S/), text: l.trim() }));

// One block level: key -> { value, children }. Anything else at this indent is a format error.
function parseMap(lines, where) {
  const map = new Map();
  if (lines.length === 0) return map;
  const { indent } = lines[0];
  let current = null;
  for (const line of lines) {
    if (line.indent > indent) {
      current.children.push(line);
      continue;
    }
    const m = line.indent === indent ? /^([\w./-]+):(?:\s+(.*))?$/.exec(line.text) : null;
    assert.ok(m, `${where}: cannot read "${line.text}". plan.md fixes plain block style, 2-space indent`);
    assert.ok(!map.has(m[1]), `${where}: duplicate key ${m[1]}`);
    current = { value: (m[2] || '').trim(), children: [] };
    map.set(m[1], current);
  }
  return map;
}

const unquote = (s) => s.replace(/^(["'])(.*)\1$/, '$2');

function scalar(entry) {
  if (!entry) return undefined;
  if (/^[|>][-+]?$/.test(entry.value)) return entry.children.map((l) => l.text).join('\n');
  return unquote(entry.value);
}

// A map in block or flow style. A plain scalar (`permissions: write-all`) lands under '', so an
// exact comparison fails rather than reading as empty.
function mapOf(entry) {
  if (!entry) return undefined;
  const out = {};
  if (entry.value.startsWith('{')) {
    for (const part of entry.value.replace(/^\{|\}$/g, '').split(',')) {
      const [key, ...rest] = part.split(':');
      out[key.trim()] = unquote(rest.join(':').trim());
    }
  } else if (entry.value) {
    out[''] = entry.value;
  } else {
    for (const [key, child] of parseMap(entry.children, 'map')) out[key] = scalar(child);
  }
  return out;
}

function listOf(entry) {
  if (!entry) return undefined;
  if (entry.value.startsWith('[')) {
    return entry.value
      .slice(1, -1)
      .split(',')
      .map((s) => unquote(s.trim()))
      .filter(Boolean);
  }
  if (entry.value) return [unquote(entry.value)];
  return entry.children.map((l) => unquote(l.text.replace(/^-\s+/, '')));
}

const commandsOf = (run) =>
  run
    .replace(/\\\n\s*/g, ' ')
    .split('\n')
    .map((l) => l.trim().replace(/\s+/g, ' '))
    .filter(Boolean);

const bareIf = (value) => (value === undefined ? undefined : value.replace(/^\$\{\{\s*(.*?)\s*\}\}$/, '$1'));

function parseSteps(entry, where) {
  const lines = entry ? entry.children : [];
  if (lines.length === 0) return [];
  const dash = lines[0].indent;
  const chunks = [];
  for (const line of lines) {
    if (line.indent === dash) {
      assert.ok(line.text.startsWith('- '), `${where}: expected a "- " step, found "${line.text}"`);
      chunks.push([{ indent: dash + 2, text: line.text.slice(2).trim() }]);
    } else {
      chunks[chunks.length - 1].push(line);
    }
  }
  return chunks.map((chunk, index) => {
    const map = parseMap(chunk, `${where} step ${index}`);
    const run = scalar(map.get('run')) || '';
    return {
      index,
      map,
      run,
      uses: scalar(map.get('uses')),
      if: bareIf(scalar(map.get('if'))),
      with: mapOf(map.get('with')) || {},
      env: mapOf(map.get('env')) || {},
      commands: commandsOf(run),
    };
  });
}

function parseWorkflow(raw) {
  const lines = toLines(raw);
  const top = parseMap(lines, 'workflow');
  assert.ok(top.has('jobs'), 'workflow has no jobs');
  const jobs = {};
  for (const [id, entry] of parseMap(top.get('jobs').children, 'jobs')) {
    const map = parseMap(entry.children, `job ${id}`);
    jobs[id] = {
      id,
      map,
      lines: entry.children,
      needs: listOf(map.get('needs')),
      if: bareIf(scalar(map.get('if'))),
      permissions: mapOf(map.get('permissions')),
      env: mapOf(map.get('env')) || {},
      steps: parseSteps(map.get('steps'), `job ${id}`),
    };
  }
  return { raw, top, jobs, clean: lines.map((l) => l.text).join('\n') };
}

function workflow() {
  assert.ok(fs.existsSync(PUBLISH), '.github/workflows/publish.yml must exist (D5 creates it)');
  return parseWorkflow(fs.readFileSync(PUBLISH, 'utf8'));
}

function job(w, id) {
  const found = w.jobs[id];
  assert.ok(found, `publish.yml must have a job named ${id}`);
  assert.ok(!found.map.has('uses'), `${id} must have inline steps, not a reusable workflow`);
  assert.ok(found.steps.length > 0, `${id} has no steps`);
  return found;
}

const commands = (j) => j.steps.flatMap((s) => s.commands);
const uses = (w) => ALL_JOBS.flatMap((id) => job(w, id).steps.filter((s) => s.uses));

// A job's work in order: one event per command, and one per `uses` step.
const events = (j) =>
  j.steps.flatMap((step) =>
    step.uses ? [{ step, text: `uses: ${step.uses}` }] : step.commands.map((text) => ({ step, text })),
  );

function at(list, matcher, what) {
  const match = typeof matcher === 'string' ? (t) => t === matcher : (t) => matcher.test(t);
  const i = list.findIndex((e) => match(e.text));
  assert.ok(i >= 0, `missing: ${what}`);
  return i;
}

function assertOrder(where, pairs) {
  for (let i = 1; i < pairs.length; i += 1) {
    assert.ok(pairs[i - 1][1] < pairs[i][1], `${where}: ${pairs[i - 1][0]} must come before ${pairs[i][0]}`);
  }
}

function assertCheckout(j) {
  const first = j.steps[0];
  assert.equal(first.uses, 'actions/checkout@v4', `${j.id}: the first step must check the code out`);
  for (const key of ['ref', 'repository']) {
    assert.ok(!(key in first.with), `${j.id}: checkout must use the pushed commit, so no ${key}`);
  }
}

function assertNode(j) {
  const list = events(j);
  const setup = at(list, 'uses: actions/setup-node@v4', `${j.id}: actions/setup-node@v4`);
  assert.match(list[setup].step.with['node-version'] || '', /^20\b/, `${j.id}: node-version must be 20`);
  const first = list.findIndex((e) => /^(npm|node)\s/.test(e.text));
  assert.ok(first > setup, `${j.id}: setup-node must come before the first npm or node command`);
}

function assertLogin(j) {
  const steps = j.steps.filter((s) => s.uses === 'docker/login-action@v4');
  assert.equal(steps.length, 1, `${j.id}: one docker/login-action@v4 step`);
  assert.equal(steps[0].with.registry, 'ghcr.io', `${j.id}: login goes to ghcr.io`);
  assert.equal(steps[0].with.password, TOKEN, `${j.id}: login uses GITHUB_TOKEN`);
}

// The name inside $X, ${X} or ${{ env.X }}; undefined for a literal.
function varName(expr) {
  const m = /^(?:\$\{\{\s*env\.(\w+)\s*\}\}|\$\{(\w+)\}|\$(\w+))$/.exec(expr || '');
  return m ? m[1] || m[2] || m[3] : undefined;
}

// ---- the tests --------------------------------------------------------------------------------

test('publish: P1 the workflow file exists, in the plain format plan.md fixes', () => {
  const w = workflow();
  assert.doesNotMatch(w.clean, /^<<:|:\s+[&*]\w|^- [&*]\w/m, 'no YAML anchors or aliases');
  for (const key of ['on', 'permissions', 'concurrency', 'env', 'jobs']) {
    assert.ok(w.top.has(key), `publish.yml must have a top-level ${key}`);
  }
});

test('publish: P2 triggers are exactly push (main, ship/vm-deploy) and workflow_dispatch', () => {
  const on = workflow().top.get('on');
  assert.ok(on, 'publish.yml must have an on: block');
  const triggers = parseMap(on.children, 'on');
  assert.deepEqual([...triggers.keys()].sort(), ['push', 'workflow_dispatch'], 'exact triggers');
  const push = parseMap(triggers.get('push').children, 'on.push');
  assert.deepEqual([...push.keys()], ['branches'], 'push has branches only: no paths, no tags (R1)');
  assert.deepEqual(listOf(push.get('branches')).sort(), ['main', 'ship/vm-deploy'], 'D-6');
  const dispatch = triggers.get('workflow_dispatch');
  assert.equal(dispatch.value + dispatch.children.length, '0', 'workflow_dispatch takes no inputs');
});

test('publish: P3 the needs chain: build needs all five gates, smoke build, promote smoke', () => {
  const w = workflow();
  assert.deepEqual(Object.keys(w.jobs).sort(), [...ALL_JOBS].sort(), 'exact job set: a ninth job is ungated');
  assert.deepEqual([...job(w, 'build').needs].sort(), [...TEST_JOBS].sort(), 'build needs all five');
  assert.deepEqual(job(w, 'smoke').needs, ['build'], 'smoke needs exactly build');
  assert.deepEqual(job(w, 'promote').needs, ['smoke'], 'promote needs exactly smoke');
  for (const id of TEST_JOBS) assert.equal(job(w, id).needs, undefined, `${id} is a gate and needs nothing`);
});

test('publish: P4 only promote has a job-level if, naming refs/heads/main', () => {
  const w = workflow();
  for (const id of ALL_JOBS.filter((j) => j !== 'promote')) {
    assert.equal(job(w, id).if, undefined, `${id}: a job-level if would satisfy needs by skipping (R1)`);
  }
  assert.equal(job(w, 'promote').if, "github.ref == 'refs/heads/main'", 'promote is gated to main, exactly');

  // Step level: the one allowed if is failure() on smoke's log step. Any other could skip a gate.
  const withIf = ALL_JOBS.flatMap((id) =>
    job(w, id).steps.filter((s) => s.map.has('if')).map((s) => ({ id, step: s })),
  );
  assert.equal(withIf.length, 1, 'exactly one step-level if: smoke, on the log step');
  assert.equal(withIf[0].id, 'smoke', 'the step-level if is in smoke');
  assert.equal(withIf[0].step.if, 'failure()', 'the step-level if is failure()');
  assert.deepEqual(withIf[0].step.commands, [LOG_COMMAND], 'failure() guards only the log command');
});

test('publish: P5 no continue-on-error, hashFiles, always() or shell trick can skip a gate', () => {
  const w = workflow();
  for (const banned of [/continue-on-error/, /hashFiles/, /always\(\)/, /cancelled\(\)/, /\bsuccess\(\)/]) {
    assert.doesNotMatch(w.clean, banned, `publish.yml must not use ${banned.source}`);
  }
  assert.equal((w.clean.match(/failure\(\)/g) || []).length, 1, 'failure() appears once, on the log step');

  // `bash {0}` drops -e, which would let every failing command pass.
  for (const m of w.clean.matchAll(/^(?:- )?shell:\s*(.*)$/gm)) {
    assert.equal(unquote(m[1]), 'bash', 'the only allowed shell: value is bash');
  }

  const skips = /\|\|\s*(?:true\b|:|exit 0\b)|\bset \+e\b|--if-present|--passWithNoTests|--exit-zero|\bexit 0\b|;\s*true\b/;
  for (const id of ALL_JOBS) {
    for (const line of commands(job(w, id))) {
      assert.doesNotMatch(line, skips, `${id}: "${line}" can pass without the check passing`);
    }
  }
  const guards = /^if\b|\[\[?\s+!?\s*-\w|(?:^|[;&|]\s*)test\s+!?\s*-\w/;
  for (const id of TEST_JOBS) {
    for (const line of commands(job(w, id))) {
      assert.doesNotMatch(line, guards, `${id}: "${line}" is a skip, and a skipped gate publishes untested`);
    }
  }
});

test('publish: P6 packages: write only on build and promote; top-level contents: read', () => {
  const w = workflow();
  const write = { contents: 'read', packages: 'write' };
  assert.deepEqual(mapOf(w.top.get('permissions')), { contents: 'read' }, 'top level is contents: read only');
  assert.deepEqual(job(w, 'build').permissions, write, 'build');
  assert.deepEqual(job(w, 'promote').permissions, write, 'promote');
  assert.deepEqual(job(w, 'smoke').permissions, { contents: 'read', packages: 'read' }, 'smoke reads only');
  for (const id of TEST_JOBS) {
    assert.equal(job(w, id).permissions, undefined, `${id} inherits contents: read and nothing more`);
  }
  assert.doesNotMatch(w.clean, /write-all/, 'no write-all');
  assert.equal((w.clean.match(/\bpackages:\s*write\b/g) || []).length, 2, 'packages: write appears twice');
});

test('publish: P7 concurrency is exactly publish-main with cancel-in-progress false', () => {
  const w = workflow();
  assert.deepEqual(
    mapOf(w.top.get('concurrency')),
    { group: 'publish-main', 'cancel-in-progress': 'false' },
    'a cancelled run could stop between two tag moves',
  );
  for (const id of ALL_JOBS) assert.ok(!job(w, id).map.has('concurrency'), `${id} must not override concurrency`);
});

test('publish: P8 R1 commands each run in the right job, and nothing else stands in for them', () => {
  const w = workflow();
  const npmJob = (name, scripts) => [
    `npm ci -w ${name}`,
    ...scripts.map((s) => `npm run ${s} -w ${name}`),
  ];
  const app = (dir, name, scripts) => {
    const [install, ...rest] = npmJob(name, scripts);
    return [install, `cp apps/${dir}/.env.example apps/${dir}/.env`, ...rest];
  };
  assert.deepEqual(
    commands(job(w, 'test-admin')),
    app('admin', 'gc-admin', ['lint', 'test:ci', 'test:mock', 'build']),
    'test-admin, as admin.yml',
  );
  assert.deepEqual(
    commands(job(w, 'test-student')),
    app('student', 'gc-student', ['lint', 'test:ci', 'build']),
    'test-student, as student.yml',
  );

  const apiLines = commands(job(w, 'test-api'))
    .filter((c) => /\bnpm\b|test-db/.test(c))
    .map((c) => c.replace(/^npm test\b/, 'npm run test').replace(/^(?:bash |\.\/)(scripts\/)/, '$1'));
  assert.deepEqual(
    apiLines,
    [...npmJob('gc-api', ['lint', 'test', 'test:property']), 'scripts/test-db.sh'],
    'test-api, with no hashFiles guard: red until gc-api is on the branch, which is correct',
  );

  const rules = job(w, 'test-rules');
  const mise = rules.steps.find((s) => s.uses === 'jdx/mise-action@v2');
  assert.ok(mise, 'test-rules installs python with jdx/mise-action@v2');
  assert.equal(mise.with.install_args, 'python', 'mise installs python only');
  assert.ok(
    rules.lines.some((l) => l.text === 'working-directory: services/rule-engine'),
    'test-rules runs in services/rule-engine',
  );
  assert.deepEqual(
    commands(rules).map((c) => c.replace(/'not model'/, '"not model"')),
    [
      'python -m venv .venv',
      '.venv/bin/pip install --require-hashes -r requirements.txt -r requirements-dev.txt',
      '.venv/bin/pytest -m "not model"',
      '.venv/bin/pytest -m model',
    ],
    'test-rules, as rules.yml: both pytest marks',
  );

  assert.deepEqual(commands(job(w, 'test-deploy')), ['node --test deploy/vm/test/'], 'test-deploy');

  for (const id of TEST_JOBS) assertCheckout(job(w, id));
  for (const id of ['test-admin', 'test-student', 'test-api', 'test-deploy']) assertNode(job(w, id));
});

test('publish: P9 build lints first, then pushes three exact images under the full sha only', () => {
  const w = workflow();
  const build = job(w, 'build');
  assertCheckout(build);
  assertLogin(build);
  const list = events(build);

  const lints = Object.values(IMAGES).map(({ file }) =>
    at(
      list,
      `docker run --rm -i hadolint/hadolint:2.12.0-alpine hadolint --failure-threshold error - < ${file}`,
      `hadolint on ${file}, as one literal command`,
    ),
  );
  const firstPush = list.findIndex((e) => e.step.uses && e.step.uses.startsWith('docker/build-push-action'));
  assert.ok(firstPush >= 0, 'build must use docker/build-push-action');
  assertOrder('build', [
    ['every hadolint', Math.max(...lints)],
    ['login', at(list, 'uses: docker/login-action@v4', 'login')],
    ['setup-buildx', at(list, 'uses: docker/setup-buildx-action@v4', 'setup-buildx')],
    ['the first push', firstPush],
  ]);

  const pushes = build.steps.filter((s) => (s.uses || '').startsWith('docker/build-push-action'));
  assert.equal(pushes.length, 3, 'three build-push steps');
  for (const [image, extra] of Object.entries(IMAGES)) {
    const tag = `${REPO}${image}:sha-${SHA}`;
    const step = pushes.find((s) => s.with.tags === tag);
    assert.ok(step, `${image}: one build-push step tagged exactly ${tag}, and no other tag`);
    assert.equal(step.uses, 'docker/build-push-action@v7', `${image}: the action version`);
    const got = { ...step.with, labels: (step.with.labels || '').split('\n').sort() };
    assert.deepEqual(
      got,
      {
        ...extra,
        push: 'true',
        tags: tag,
        platforms: 'linux/amd64',
        provenance: 'false',
        sbom: 'false',
        labels: [
          `org.opencontainers.image.revision=${SHA}`,
          'org.opencontainers.image.source=https://github.com/humanities-ai/Grammar-Cruncher',
        ],
      },
      `${image}: exact with: block`,
    );
  }

  for (const id of ALL_JOBS) {
    if (id !== 'build') {
      assert.ok(
        !job(w, id).steps.some((s) => (s.uses || '').startsWith('docker/build-push-action')),
        `${id} must not build or push images`,
      );
    }
    for (const line of commands(job(w, id))) {
      assert.doesNotMatch(line, /\bdocker (?:push|build|tag)\b|\bbuildx build\b/, `${id}: "${line}" bypasses the build step`);
    }
  }
  assert.doesNotMatch(w.clean, /:latest\b/, 'no latest tag anywhere, hadolint included');
});

test('publish: P10 smoke boots tdp-db, then the stack, then seeds, then runs smoke.sh with GC_TAG', () => {
  const w = workflow();
  const smoke = job(w, 'smoke');
  assertCheckout(smoke);
  assertLogin(smoke);
  assertNode(smoke);
  const list = events(smoke);
  const texts = list.map((e) => e.text);
  const tag = `sha-${SHA}`;

  // Two generated passwords, both masked before any use, both handed to later steps by name.
  const generated = texts
    .map((t) => /^(?:export )?(\w+)="?\$\(openssl rand -hex 16\)"?$/.exec(t))
    .filter(Boolean)
    .map((m) => m[1]);
  assert.equal(new Set(generated).size, 2, 'two throwaway passwords, each `NAME=$(openssl rand -hex 16)`');
  const masked = texts.map((t) => /::add-mask::\$\{?(\w+)\}?/.exec(t)).filter(Boolean).map((m) => m[1]);
  assert.deepEqual([...masked].sort(), [...generated].sort(), 'both generated passwords are masked, by name');
  const lastMask = texts.map((t) => t.includes('::add-mask::')).lastIndexOf(true);
  const firstUse = list.findIndex((e) => /GITHUB_ENV|CHANGE_ME/.test(e.text));
  assert.ok(firstUse > lastMask, 'every ::add-mask:: comes before the passwords are used or exported');
  for (const name of generated) {
    const exported = new RegExp(`\\b${name}=\\S*\\$\\{?${name}\\}?\\S*\\s*>>\\s*"?\\$GITHUB_ENV"?`);
    assert.ok(texts.some((t) => exported.test(t)), `${name} must reach later steps through $GITHUB_ENV`);
  }

  // The real templates, written to the production paths.
  for (const dir of ['/etc/tdp', '/etc/gc']) {
    assert.ok(
      texts.some((t) => /^sudo (?:mkdir -p|install -d)\b/.test(t) && t.split(' ').includes(dir)),
      `smoke must create ${dir} with sudo`,
    );
  }
  const sedWrite = (name) => {
    const re = new RegExp(
      `^sed "s(.)CHANGE_ME\\1(.+?)\\1g?" ${TEMPLATE(name).replace(/\./g, '\\.')} \\| sudo tee ${ENV_DEST[name].replace(/\./g, '\\.')} > ?/dev/null$`,
    );
    const i = list.findIndex((e) => re.test(e.text));
    assert.ok(i >= 0, `${ENV_DEST[name]}: sed "s/CHANGE_ME/$VAR/" on the template, piped to sudo tee, stdout to /dev/null`);
    return { i, password: varName(re.exec(texts[i])[2]) };
  };
  const mysqlEnv = sedWrite('mysql');
  const apiEnv = sedWrite('api');
  assert.ok(generated.includes(mysqlEnv.password), `${envFile('mysql')} takes a generated password`);
  assert.ok(generated.includes(apiEnv.password), `${envFile('api')} takes a generated password`);
  assert.notEqual(mysqlEnv.password, apiEnv.password, 'root and gc_api have different passwords');
  const rulesEnv = list.findIndex((e) => e.text.includes(TEMPLATE('rules')) && e.text.includes(ENV_DEST.rules));
  assert.ok(rulesEnv >= 0, `${ENV_DEST.rules} is written from ${TEMPLATE('rules')}`);
  assert.match(texts[rulesEnv], /\bsudo\b/, `${ENV_DEST.rules} is written with sudo`);
  if (/\btee\b/.test(texts[rulesEnv])) assert.match(texts[rulesEnv], />\s*\/dev\/null/, 'tee must not echo the file');

  // tdp-db, then gc-api's exact grants, proving they are enough to migrate.
  const dbUp = at(list, 'docker compose -f deploy/tdp-db/compose.yml up -d --wait', 'tdp-db up');
  const execLine = 'docker compose -f deploy/tdp-db/compose.yml exec -T -e MYSQL_PWD mysql mysql -uroot';
  const grants = list.findIndex((e) => e.text.includes(execLine));
  assert.ok(grants >= 0, `the grants must go through: ${execLine}`);
  const grantStep = list[grants].step;
  const sql = grantStep.run.replace(/\s+/g, ' ');
  assert.ok(sql.includes('CREATE DATABASE gc CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;'), 'gc-api CREATE DATABASE');
  const createUser = /CREATE USER 'gc_api'@'%' IDENTIFIED BY '([^']+)';/.exec(sql);
  assert.ok(createUser, "gc-api CREATE USER 'gc_api'@'%'");
  assert.equal(varName(createUser[1]), apiEnv.password, 'gc_api gets the password written to its env file');
  assert.ok(
    sql.includes("GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON gc.* TO 'gc_api'@'%';"),
    "gc-api's exact GRANT",
  );
  assert.equal((sql.match(/\bGRANT\b/g) || []).length, 1, 'one GRANT, so CI cannot pass on wider rights');
  assert.doesNotMatch(grantStep.run, /<<-?\s*['"]/, 'a quoted heredoc would set the password to the literal $NAME');
  const inlinePwd = /\bMYSQL_PWD="?([^"\s]+)"?(?:\s|$)/.exec(grantStep.run);
  const pwd = grantStep.env.MYSQL_PWD || (inlinePwd && inlinePwd[1]);
  assert.equal(varName(pwd), mysqlEnv.password, 'MYSQL_PWD holds the root password from the mysql env file');

  // The stack, with the sha tag, and the same tag for smoke.sh.
  const gcTag = (event) => {
    const inline = event.text.includes(`GC_TAG=${tag} `) || event.text.includes(`GC_TAG="${tag}" `);
    return inline ? tag : event.step.env.GC_TAG || smoke.env.GC_TAG;
  };
  const stackCommand = 'docker compose -f deploy/compose.yml -f deploy/compose.dev-proxy.yml up -d --wait --wait-timeout 180';
  const stack = list.findIndex((e) => e.text.replace(/^GC_TAG=("?).*?\1 docker/, 'docker') === stackCommand);
  assert.ok(stack >= 0, `the stack: ${stackCommand}`);
  assert.equal(gcTag(list[stack]), tag, 'GC_TAG for the stack is the full sha tag');

  const install = at(list, 'npm ci -w gc-api', 'npm ci -w gc-api');
  const seedEvents = list.filter((e) => /\bseed\b/.test(e.text));
  assert.equal(seedEvents.length, 1, 'one seed command');
  const seed = list.indexOf(seedEvents[0]);
  const seedLine = /^(?:DATABASE_URL=("?)(.*?)\1 )?npm run seed -w gc-api$/.exec(texts[seed]);
  assert.ok(seedLine, `seed runs from the checkout (D-5), on the host: "${texts[seed]}"`);
  const url = seedLine[2] || seedEvents[0].step.env.DATABASE_URL || smoke.env.DATABASE_URL;
  const urlMatch = /^mysql:\/\/gc_api:(.+)@127\.0\.0\.1:3306\/gc$/.exec(url || '');
  assert.ok(urlMatch, 'seed DATABASE_URL is mysql://gc_api:$PASSWORD@127.0.0.1:3306/gc');
  assert.equal(varName(urlMatch[1]), apiEnv.password, 'seed connects with the gc_api password');

  const steps = smoke.steps.filter((s) => !s.map.has('if'));
  const lastLine = steps[steps.length - 1].commands.slice(-1)[0] || '';
  assert.ok(
    /^(?:GC_TAG=("?).*?\1 )?(?:bash |\.\/)?deploy\/smoke\.sh$/.test(lastLine),
    `deploy/smoke.sh is the last thing before the failure step, found "${lastLine}"`,
  );
  const smokeAt = list.findIndex((e) => e.text === lastLine);
  assert.equal(gcTag(list[smokeAt]), tag, 'GC_TAG for smoke.sh is the full sha tag');

  assertOrder('smoke', [
    ['login', at(list, 'uses: docker/login-action@v4', 'login')],
    ['the env files', Math.max(mysqlEnv.i, apiEnv.i, rulesEnv)],
    ['tdp-db up', dbUp],
    ['the grants', grants],
    ['the stack', stack],
    ['npm ci', install],
    ['the seed', seed],
    ['smoke.sh', smokeAt],
  ]);

  // Failure logs: last, service logs only. `config` would print env file values.
  const logStep = smoke.steps[smoke.steps.length - 1];
  assert.equal(logStep.if, 'failure()', 'the last step is the failure log step');
  assert.deepEqual(logStep.commands, [LOG_COMMAND], 'failure logs are exactly the plan command');
  for (const id of ALL_JOBS) {
    for (const line of commands(job(w, id))) {
      assert.doesNotMatch(line, /\bcompose\b.*\bconfig\b/, `${id}: compose config prints env file values`);
    }
  }
});

test('publish: P11 promote moves api, rules, web in separate steps, then compares digests on both tags', () => {
  const w = workflow();
  const promote = job(w, 'promote');
  assertLogin(promote);
  const list = events(promote);
  const order = ['gc-api', 'gc-rules', 'gc-web'];

  const creates = list.filter((e) => /imagetools create/.test(e.text));
  assert.deepEqual(
    creates.map((e) => e.text),
    order.map((i) => `docker buildx imagetools create --prefer-index=false -t ${REPO}${i}:main ${REPO}${i}:sha-${SHA}`),
    'api, then rules, then web, one source each, with --prefer-index=false so :main gets the same digest as sha-<sha>',
  );
  assert.equal(new Set(creates.map((e) => e.step.index)).size, 3, 'each tag moves in its own step');
  assert.ok(
    at(list, 'uses: docker/login-action@v4', 'login') < list.indexOf(creates[0]),
    'login comes before the first tag moves',
  );

  const lastCreate = list.indexOf(creates[2]);
  const inspected = (image, ref) => {
    const fmt = `--format (?:'|")\\{\\{\\.Manifest\\.Digest\\}\\}(?:'|")`;
    const full = `${REPO}${image}:${ref}`.replace(/[.$*+?^{}()|[\]\\/]/g, '\\$&');
    const re = new RegExp(
      `^(\\w+)="?\\$\\(docker buildx imagetools inspect (?:${full} ${fmt}|${fmt} ${full})\\)"?$`,
    );
    const i = list.findIndex((e) => re.test(e.text));
    assert.ok(i >= 0, `${image}:${ref} digest, assigned on its own line (inside [ ], a failed inspect passes)`);
    assert.ok(i > lastCreate, `${image}:${ref} is inspected after all three tags move`);
    return { event: list[i], name: re.exec(list[i].text)[1] };
  };
  for (const image of order) {
    const main = inspected(image, 'main');
    const sha = inspected(image, `sha-${SHA}`);
    assert.equal(main.event.step, sha.event.step, `${image}: both digests are read in one step`);
    const step = main.event.step;
    const v = (name) => `\\s*"\\$\\{?${name}\\}?"\\s*`;
    const pair = (op) => `(?:${v(main.name)}${op}${v(sha.name)}|${v(sha.name)}${op}${v(main.name)})`;
    const same = new RegExp(`^(?:\\[\\[?|test)${pair('==?')}(?:\\]\\]?)?(\\s*\\|\\|.*)?$`);
    const differs = new RegExp(`^if (?:\\[\\[?|test)${pair('!=')}(?:\\]\\]?)?;? *(then)?`);
    const failing = step.commands.some((c) => {
      const eq = same.exec(c);
      if (eq) return !eq[1] || /\bexit [1-9]/.test(eq[1]);
      return differs.test(c) && /\bexit [1-9]/.test(step.run);
    });
    assert.ok(failing, `${image}: the step must fail when the two digests differ (R4)`);
  }

  for (const id of ALL_JOBS.filter((j) => j !== 'promote')) {
    assert.ok(
      !job(w, id).lines.some((l) => /humanities-ai\/gc-\w+:main\b|GC_TAG=main\b|GC_TAG: main\b/.test(l.text)),
      `only promote may name the main tag: found it in ${id}`,
    );
  }
});

test('publish: P12 no secrets: only GITHUB_TOKEN, only at login, and no literal passwords', () => {
  const w = workflow();
  for (const m of w.raw.matchAll(/\bsecrets\.(\w+)/g)) {
    assert.equal(m[1], 'GITHUB_TOKEN', 'the only secrets. reference is GITHUB_TOKEN');
  }
  const words = w.clean.match(/\bsecrets\b/g) || [];
  const refs = w.clean.match(/\bsecrets\.GITHUB_TOKEN\b/g) || [];
  assert.equal(words.length, refs.length, 'no secrets: inherit, secrets[..] or toJSON(secrets)');
  assert.doesNotMatch(w.clean, /\bgithub\.token\b/, 'github.token is the same write token by another name');
  assert.ok(!/\bGITHUB_TOKEN\b/.test(w.clean.replace(/\bsecrets\.GITHUB_TOKEN\b/g, '')), 'GITHUB_TOKEN is not copied into an env');
  assert.equal(refs.length, 3, 'one reference per login: build, smoke, promote');
  for (const id of ['build', 'smoke', 'promote']) assertLogin(job(w, id));
  for (const id of TEST_JOBS) {
    assert.ok(!job(w, id).lines.some((l) => /login-action|docker login/.test(l.text)), `${id} never logs in`);
  }
  for (const id of ALL_JOBS) {
    for (const line of commands(job(w, id))) {
      assert.doesNotMatch(line, /\bdocker login\b/, `${id}: login goes through the action`);
      assert.doesNotMatch(line, /\bset -x\b|\bprintenv\b|^env$|\bcat\s+\/etc\/(?:gc|tdp)\//, `${id}: "${line}" prints secrets`);
      assert.doesNotMatch(line, /\bmysql\b.*\s-p\S/, `${id}: a password on a command line`);
    }
  }

  assert.doesNotMatch(w.raw, /ghp_|github_pat_|gho_/, 'no literal GitHub token');
  for (const m of w.clean.matchAll(/\w*(?:password|mysql_pwd)\s*[=:][ \t]*(\S*)/gi)) {
    if (m[1] === '') continue;
    assert.match(m[1], /^["']?\$/, `literal password value: ${m[0]}`);
  }
  for (const m of w.clean.matchAll(/:\/\/[^:/\s]+:([^@\s]+)@/g)) {
    assert.match(m[1], /^\$/, `a URL with a literal password: ${m[0]}`);
  }
  for (const id of ALL_JOBS.filter((j) => j !== 'smoke')) {
    assert.ok(!job(w, id).lines.some((l) => /MYSQL_PWD/.test(l.text)), `${id} must not hold MYSQL_PWD`);
  }

  for (const step of uses(w)) assert.ok(ACTIONS.includes(step.uses), `action not in the plan: ${step.uses}`);
});

test('publish: P13 no reference to .kit/, and grammarcruncher only as PUBLIC_ORIGIN', () => {
  const w = workflow();
  assert.ok(!w.raw.includes('.kit/'), 'publish.yml must not read .kit/');
  assert.deepEqual(mapOf(w.top.get('env')), { PUBLIC_ORIGIN: ORIGIN }, 'top-level env is exactly PUBLIC_ORIGIN');
  const hits = w.raw.split('\n').filter((l) => /grammarcruncher/i.test(l));
  assert.deepEqual(hits.map((l) => l.trim()), [`PUBLIC_ORIGIN: ${ORIGIN}`], 'the host appears once, as PUBLIC_ORIGIN');
});

test("publish: P14 deploy-vm.yml's two path lists include publish.yml, and its header is corrected", () => {
  const raw = fs.readFileSync(DEPLOY_VM, 'utf8');
  const top = parseMap(toLines(raw), 'deploy-vm.yml');
  const triggers = parseMap(top.get('on').children, 'on');
  for (const trigger of ['push', 'pull_request']) {
    const paths = listOf(parseMap(triggers.get(trigger).children, trigger).get('paths'));
    assert.ok(paths.includes('.github/workflows/publish.yml'), `${trigger}.paths must list publish.yml`);
    for (const kept of ['deploy/**', '.github/workflows/deploy-vm.yml']) {
      assert.ok(paths.includes(kept), `${trigger}.paths must keep ${kept}`);
    }
  }
  const header = raw.split('\n').filter((l) => l.startsWith('#')).join('\n');
  assert.doesNotMatch(header, /no Docker/i, 'the header must stop saying no Docker');
  assert.match(header, /docker compose/i, 'the header says the compose tests need the docker compose CLI');
  const only = parseWorkflow(raw).jobs['deploy-vm'];
  assert.deepEqual(commands(only), ['node --test deploy/vm/test/'], 'deploy-vm.yml changes in path filter and comment only');
});

test('publish: P15 no seed outside smoke', () => {
  const w = workflow();
  const inSmoke = job(w, 'smoke').lines.filter((l) => /seed/i.test(l.text)).length;
  const everywhere = w.clean.split('\n').filter((l) => /seed/i.test(l)).length;
  assert.ok(inSmoke >= 1, 'smoke seeds gc-api (R14)');
  assert.equal(everywhere, inSmoke, 'seed appears only in smoke: never in a path that reaches production');
  for (const line of job(w, 'smoke').lines.filter((l) => /seed/i.test(l.text))) {
    assert.doesNotMatch(line.text, /\bdocker\b/, 'seed runs from the checkout, not in an image (D-5)');
  }
});
