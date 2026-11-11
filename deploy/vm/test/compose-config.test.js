'use strict';
// The composed stack: deploy/compose.yml, deploy/tdp-db/compose.yml, the dev proxy, the Caddyfile and
// the env templates (plan.md task D4, requirements R6, R7, R7a, R8).
//
//   node --test deploy/vm/test/compose-config.test.js
//
// `docker compose config` here is the real CLI, and the only real docker call in this suite. It needs
// no daemon, and DOCKER_HOST points nowhere to prove it. If the CLI is missing the test fails: it never
// skips. So the merged-config assertions are real; what the Caddyfile and comments say is text only,
// and Caddy itself is unproven until the publish workflow's smoke job runs.
//
// The env files in compose.yml don't exist here, so an overlay under mkdtemp swaps them for the real
// templates with `env_file: !override [...]` (plan.md's table). Everything is inline and generated at
// runtime, because `node --test <dir>` runs every .js below the directory.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const DEPLOY = path.resolve(__dirname, '..', '..');
const BASE = path.join(DEPLOY, 'compose.yml');
const TDP = path.join(DEPLOY, 'tdp-db', 'compose.yml');
const DEV_PROXY = path.join(DEPLOY, 'compose.dev-proxy.yml');
const CADDYFILE = path.join(DEPLOY, 'Caddyfile');
const SERVICES = ['api', 'rules', 'web'];
const ALL_INTERFACES = ['0', '0', '0', '0'].join('.');
const MYSQL_IMAGE = 'mysql:8.4@sha256:a81d043930e51745522bd5c430961cf8286f0a23f0a9a2a6e0108f7ea71b0902';
const SMOKE_USER = 'smoke-test@example.invalid';

// Built in JS: the shell guard reads these names as real env files.
const ENV = '.env';
const VM_ENV = {
  api: `/etc/gc/api${ENV}`,
  rules: `/etc/gc/rules${ENV}`,
  mysql: `/etc/tdp/mysql${ENV}`,
};
const template = (name) => path.join(DEPLOY, `${name}${ENV}.example`);

const imageOf = (svc, tag) => `ghcr.io/humanities-ai/gc-${svc}:${tag}`;
const digestRef = (svc, c) => `ghcr.io/humanities-ai/gc-${svc}@sha256:${c.repeat(64)}`;

function mustExist(file) {
  const rel = path.relative(path.dirname(DEPLOY), file);
  assert.ok(fs.existsSync(file), `${rel} must exist (D4 creates it)`);
}

function read(file) {
  mustExist(file);
  return fs.readFileSync(file, 'utf8');
}

function tmpDir(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'compose-config-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// The clean environment keeps a stray GC_TAG or COMPOSE_* from changing what's being tested.
function compose(t, args, { env = {} } = {}) {
  assert.ok(args.includes('config'), 'the only real docker call allowed in tests is `compose ... config`');
  const r = spawnSync('docker', ['compose', ...args], {
    cwd: tmpDir(t),
    encoding: 'utf8',
    timeout: 30000,
    killSignal: 'SIGKILL',
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME || os.homedir(),
      DOCKER_HOST: 'unix:///nonexistent/no-daemon.sock',
      ...env,
    },
  });
  const missing = 'the `docker compose` CLI is required by these tests (no daemon needed) and was not found';
  if (r.error && r.error.code === 'ENOENT') assert.fail(`${missing}: ${r.error.message}`);
  assert.equal(r.error, undefined, `docker compose did not finish: ${r.error}`);
  if (/is not a docker command|unknown shorthand flag/.test(r.stderr)) assert.fail(`${missing}: ${r.stderr}`);
  return r;
}

function composeOk(t, args, opts) {
  const r = compose(t, args, opts);
  assert.equal(r.status, 0, `docker compose ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout;
}

// { service: template name } as a compose overlay, written where it is cleaned up.
function overlay(t, map) {
  const lines = ['services:'];
  for (const [service, name] of Object.entries(map)) {
    mustExist(template(name));
    lines.push(`  ${service}:`, `    env_file: !override [${JSON.stringify(template(name))}]`);
  }
  const file = path.join(tmpDir(t), 'overlay.yml');
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}

function configJson(t, files, map, opts) {
  files.forEach(mustExist);
  const args = [...files, overlay(t, map)].flatMap((f) => ['-f', f]);
  const out = composeOk(t, [...args, 'config', '--format', 'json'], opts);
  return JSON.parse(out);
}

const VM_OVERLAY = { api: 'api', rules: 'rules' };
const gcConfig = (t, opts) => configJson(t, [BASE], VM_OVERLAY, opts);
const tdpConfig = (t) => configJson(t, [TDP], { mysql: 'mysql' });

// Keys compose actually carries. It prints `command: null` and the like for what isn't set.
const setKeys = (service) => Object.keys(service).filter((k) => service[k] !== null).sort();
const networksOf = (service) => Object.keys(service.networks || {}).sort();

const sorted = (...items) => [...items].sort();
const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean).sort();

const stripComments = (text) => text.split('\n')
  .filter((l) => !/^\s*#/.test(l))
  .map((l) => l.replace(/\s+#.*$/, ''))
  .join('\n');

// The indented block of one service, comments dropped, so that a comment can't satisfy a test.
function serviceBlock(text, name) {
  const all = stripComments(text).split('\n');
  const start = all.findIndex((l) => new RegExp(`^\\s+${name}:(\\s|$)`).test(l));
  assert.notEqual(start, -1, `no service named ${name} in the file`);
  const indent = (l) => /^\s*/.exec(l)[0].length;
  const out = [all[start]];
  for (const l of all.slice(start + 1)) {
    if (l.trim() !== '' && indent(l) <= indent(all[start])) break;
    out.push(l);
  }
  return out.join('\n');
}

const envFilePaths = (block) => {
  const at = block.indexOf('env_file:');
  return at === -1 ? [] : block.slice(at).match(/\/etc\/\S*?\.env\b/g) || [];
};

// `KEY=VALUE` lines of a template: { active, commented, firstLine }. A commented assignment counts
// for the secret check, since a value pasted into a comment is committed just the same.
function parseTemplate(name) {
  const text = read(template(name));
  const active = {};
  const commented = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '') continue;
    const c = /^#\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (c) commented[c[1]] = c[2].trim();
    if (line.startsWith('#')) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    assert.ok(m, `${name} template: not a KEY=VALUE line: ${line}`);
    assert.ok(!(m[1] in active), `${name} template sets ${m[1]} twice`);
    active[m[1]] = m[2];
  }
  const comments = text.split('\n').filter((l) => l.trim().startsWith('#')).join('\n');
  return { text, active, commented, comments, firstLine: text.split('\n')[0] };
}

const isSecretName = (key) => /PASSWORD|PASSWD|SECRET|TOKEN|CREDENTIAL|_KEY$|API_?KEY/i.test(key);

test('compose: C1 merged config is project gc with web, api, rules and nothing that opens or replaces them', (t) => {
  const config = gcConfig(t);
  assert.equal(config.name, 'gc', 'top-level name: manual commands must reach the project the updater\'s -p gc does');
  assert.deepEqual(Object.keys(config.services).sort(), SERVICES, 'exactly web, api, rules; no mysql (R7a)');
  assert.deepEqual(Object.keys(config).filter((k) => !['name', 'services', 'networks'].includes(k)), [],
    'no top-level volumes, secrets or configs');

  for (const svc of SERVICES) {
    const service = config.services[svc];
    assert.equal(service.image, imageOf(svc, 'main'), `${svc}: image`);
    assert.equal(service.restart, 'unless-stopped', `${svc}: restart`);
    for (const key of ['ports', 'build', 'pull_policy', 'depends_on', 'healthcheck', 'network_mode']) {
      assert.equal(service[key], undefined, `${svc} must not have ${key}`);
    }
    // An allow-list: network_mode: host, expose, pid, privileged or user would each undo this seam
    // without touching `ports`. A new key is a deliberate change to this test.
    const allowed = svc === 'web' ? ['image', 'networks', 'restart'] : ['environment', 'image', 'networks', 'restart'];
    assert.deepEqual(setKeys(service), allowed, `${svc}: keys compose sees`);
  }
});

test('compose: C2 only api is on tdp-db, and both networks have exact names', (t) => {
  const config = gcConfig(t);
  assert.deepEqual(networksOf(config.services.api), ['gc', 'tdp-db'], 'api must be on gc and tdp-db');
  assert.deepEqual(networksOf(config.services.web), ['gc'], 'R7a: web must not reach the database network');
  assert.deepEqual(networksOf(config.services.rules), ['gc'], 'R7a: rules must not reach the database network');

  assert.deepEqual(Object.keys(config.networks).sort(), ['gc', 'tdp-db']);
  assert.equal(config.networks.gc.name, 'gc', 'the proxy joins it by this name; without name: compose says gc_gc');
  assert.ok(!config.networks.gc.external, 'this project creates gc');
  assert.ok(!config.networks.gc.internal, 'rules needs outbound access to DeepL, Claude and Wiktionary');
  assert.equal(config.networks['tdp-db'].external, true, 'tdp-db belongs to its own project');
  assert.equal(config.networks['tdp-db'].name, 'tdp-db');
});

test('compose: C3 text: env_file paths exact, never optional, GC_TAG on each image', (t) => {
  const raw = read(BASE);
  assert.doesNotMatch(raw, /required/i, 'a missing file would start api without AUTH_MODE: it must stay a hard error');

  const text = stripComments(raw);
  assert.deepEqual(envFilePaths(serviceBlock(raw, 'api')), [VM_ENV.api]);
  assert.deepEqual(envFilePaths(serviceBlock(raw, 'rules')), [VM_ENV.rules]);
  assert.doesNotMatch(serviceBlock(raw, 'web'), /env_file/, 'web takes no env file');
  assert.doesNotMatch(text, /^\s*environment:/m, 'an environment key would override the VM\'s env file');

  assert.equal(text.split('${GC_TAG:-main}').length - 1, 3, '${GC_TAG:-main} exactly three times, outside comments');
  for (const svc of SERVICES) {
    const expected = `image: ${imageOf(svc, '${GC_TAG:-main}')}`;
    assert.ok(serviceBlock(raw, svc).includes(expected), `${svc}: expected "${expected}"`);
  }

  // The real CLI, each service alone: a missing env file refuses, so api can't start without AUTH_MODE.
  for (const [missing, covered] of [['api', 'rules'], ['rules', 'api']]) {
    assert.ok(!fs.existsSync(VM_ENV[missing]), `run this on a box without ${VM_ENV[missing]}: the check needs it missing`);
    const r = compose(t, ['-f', BASE, '-f', overlay(t, { [covered]: covered }), 'config', '--format', 'json']);
    assert.notEqual(r.status, 0, `compose config must fail when ${VM_ENV[missing]} is missing`);
    assert.ok(r.stderr.includes(VM_ENV[missing]), `the error must name ${VM_ENV[missing]}: ${r.stderr}`);
  }
});

test('compose: C4 api environment comes from the template, exactly', (t) => {
  // Exact, so no header-name override or other active variable can creep in beside AUTH_MODE.
  assert.deepEqual(gcConfig(t).services.api.environment, {
    AUTH_MODE: 'header',
    CORS_ORIGINS: '',
    DATABASE_URL: 'mysql://gc_api:CHANGE_ME@mysql:3306/gc',
    GC_INSTRUCTORS: '',
    GC_INSTRUCTOR_AFFILIATIONS: 'faculty;staff',
    GC_INSTRUCTOR_DEPTS: '*',
    NODE_ENV: 'production',
  });
});

test('compose: C5 rules environment comes from the template, exactly', (t) => {
  // CORS_ORIGINS present and "" (unset refuses to start); the keys present and empty.
  assert.deepEqual(gcConfig(t).services.rules.environment, {
    ANTHROPIC_API_KEY: '',
    CORS_ORIGINS: '',
    DEEPL_API_KEY: '',
    RULES_ENV: 'production',
  });
});

test('compose: C6 every secret-named value in the three templates is empty or CHANGE_ME', () => {
  const api = parseTemplate('api');
  const rules = parseTemplate('rules');
  const mysql = parseTemplate('mysql');
  const checked = [];
  for (const [name, parsed] of [['api', api], ['rules', rules], ['mysql', mysql]]) {
    for (const [key, value] of [...Object.entries(parsed.active), ...Object.entries(parsed.commented)]) {
      if (!isSecretName(key)) continue;
      checked.push(key);
      assert.ok(value === '' || value === 'CHANGE_ME', `${name} template: ${key} must be empty or CHANGE_ME`);
    }
  }
  for (const key of ['ANTHROPIC_API_KEY', 'DEEPL_API_KEY', 'MYSQL_ROOT_PASSWORD']) {
    assert.ok(checked.includes(key), `${key} must be in a template, so this check isn't empty`);
  }
  // Not secret-named, but it holds one.
  assert.equal(api.active.DATABASE_URL, 'mysql://gc_api:CHANGE_ME@mysql:3306/gc');
  assert.deepEqual(mysql.active, { MYSQL_ROOT_PASSWORD: 'CHANGE_ME' });
});

test('compose: C6b the templates say where they go, and the traps they carry', () => {
  for (const [name, destination] of [['api', VM_ENV.api], ['rules', VM_ENV.rules], ['mysql', VM_ENV.mysql]]) {
    const { firstLine, comments } = parseTemplate(name);
    assert.ok(firstLine.startsWith('#'), `${name} template must open with a comment`);
    assert.ok(comments.includes(destination), `${name} template: name the destination ${destination}`);
    assert.match(comments, /\broot\b/, `${name} template: copy as root`);
    assert.match(comments, /0600/, `${name} template: mode 0600`);
    assert.match(comments, /never commit/i, `${name} template: never commit the copy`);
  }
  const api = parseTemplate('api').comments;
  assert.match(api, /single[- ]quot/i, 'compose mangles $ in env files: say to single-quote');
  assert.match(api, /URL[- ]encod/i, 'say to URL-encode inside DATABASE_URL');
  for (const header of ['AUTH_USER_HEADER', 'AUTH_DEPT_HEADER', 'AUTH_AFFILIATION_HEADER']) {
    assert.ok(api.includes(header), `api template: ${header} belongs in a comment, since the defaults stand`);
  }

  const rules = parseTemplate('rules').comments;
  assert.match(rules, /CORS_ORIGINS[^\n]*refus|refus[^\n]*CORS_ORIGINS/i, 'say that an unset CORS_ORIGINS refuses to start');
  for (const name of ['ANTHROPIC_MODEL', 'RATE_LIMIT_PER_MIN', 'IDENTITY_HEADER', 'WIKIMEDIA_CONTACT', 'MAX_SPELLING_LEN', 'MAX_TEXT_LEN']) {
    assert.ok(rules.includes(name), `rules template: ${name} belongs in a comment`);
  }
});

// The env overlay stands in for /etc/gc/*.env, which exist on the VM but not here. It sets only env_file
// (from the committed templates), so it can't change an image. Whether `config --images` reads env files
// depends on the compose build: Ubuntu's 2.40.3 skips them, GitHub's ubuntu-latest fails on the missing file.
test('compose: C7 a digest override wins on the real compose.yml', (t) => {
  mustExist(BASE);
  assert.ok(!fs.existsSync(path.join(DEPLOY, 'compose.override.yml')), 'compose would auto-load that name for manual commands');
  const envs = overlay(t, VM_OVERLAY);

  // The shape gc-update.sh writes.
  const override = path.join(tmpDir(t), 'digests.override.yml');
  const digests = { web: digestRef('web', 'a'), api: digestRef('api', 'b'), rules: digestRef('rules', 'c') };
  fs.writeFileSync(override, `services:\n${Object.entries(digests).map(([s, ref]) => `  ${s}:\n    image: "${ref}"`).join('\n')}\n`);

  const pinned = 'sha-' + 'd'.repeat(40);
  for (const [label, env] of [['GC_TAG unset', {}], ['GC_TAG set', { GC_TAG: pinned }]]) {
    for (const prefix of [[], ['-p', 'gc']]) {
      const out = composeOk(t, [...prefix, '-f', BASE, '-f', envs, '-f', override, 'config', '--images'], { env });
      assert.deepEqual(lines(out), Object.values(digests).sort(), `${label}, ${prefix.join(' ') || 'no -p'}`);
      assert.doesNotMatch(out, /mysql/i, `${label}: no mysql image`);
    }
  }

  // Without the override the tag decides, which is how a pin by GC_TAG works.
  const tagged = (tag) => SERVICES.map((svc) => imageOf(svc, tag)).sort();
  assert.deepEqual(lines(composeOk(t, ['-f', BASE, '-f', envs, 'config', '--images'])), tagged('main'));
  assert.deepEqual(lines(composeOk(t, ['-f', BASE, '-f', envs, 'config', '--images'], { env: { GC_TAG: pinned } })), tagged(pinned));
  assert.deepEqual(lines(composeOk(t, ['-f', BASE, '-f', envs, 'config', '--services'])), SERVICES);
});

test('compose: C8 tdp-db is its own project with the pinned image, on loopback only', (t) => {
  const config = tdpConfig(t);
  assert.equal(config.name, 'tdp-db');
  assert.deepEqual(Object.keys(config.services), ['mysql'], 'the D2 dump relies on a service named mysql');

  const mysql = config.services.mysql;
  assert.equal(mysql.image, MYSQL_IMAGE);
  assert.equal(mysql.restart, 'unless-stopped');
  assert.deepEqual(mysql.command, ['--character-set-server=utf8mb4']);
  assert.deepEqual(mysql.environment, { MYSQL_ROOT_PASSWORD: 'CHANGE_ME' });
  assert.deepEqual(setKeys(mysql),
    sorted('command', 'environment', 'healthcheck', 'image', 'networks', 'ports', 'restart', 'volumes'),
    'mysql: keys compose sees; network_mode: host would publish it on every interface');

  assert.equal(mysql.ports.length, 1, 'one published port');
  const [port] = mysql.ports;
  assert.equal(port.host_ip, '127.0.0.1', 'R7: never on all interfaces');
  assert.equal(String(port.published), '3306');
  assert.equal(port.target, 3306);

  assert.deepEqual(networksOf(mysql), ['tdp-db']);
  assert.deepEqual(Object.keys(config.networks), ['tdp-db']);
  assert.equal(config.networks['tdp-db'].name, 'tdp-db', 'without name: compose says tdp-db_tdp-db');
  assert.ok(!config.networks['tdp-db'].external, 'this project creates the network');

  assert.deepEqual(Object.keys(config.volumes), ['tdp-mysql']);
  assert.equal(config.volumes['tdp-mysql'].name, 'tdp-mysql', 'without name: compose says tdp-db_tdp-mysql');
  assert.equal(mysql.volumes.length, 1, 'the data volume only; no init mount');
  const [volume] = mysql.volumes;
  assert.equal(volume.type, 'volume');
  assert.equal(volume.source, 'tdp-mysql');
  assert.equal(volume.target, '/var/lib/mysql');

  // Over TCP, so it stays false during the image's socket-only init phase.
  assert.equal(mysql.healthcheck.disable, undefined);
  assert.ok(mysql.healthcheck.test.join(' ').includes('mysqladmin ping -h 127.0.0.1 --silent'),
    `healthcheck: ${mysql.healthcheck.test.join(' ')}`);
  assert.ok(['1m0s', '60s', '1m'].includes(mysql.healthcheck.start_period), `start_period: ${mysql.healthcheck.start_period}`);

  const raw = read(TDP);
  assert.doesNotMatch(raw, /required/i, 'env_file must stay a hard error here too');
  assert.deepEqual(envFilePaths(serviceBlock(raw, 'mysql')), [VM_ENV.mysql]);
  assert.doesNotMatch(stripComments(raw), /init/i, 'no init directory and no init mount');
  assert.ok(!fs.existsSync(path.join(DEPLOY, 'tdp-db', 'init')), 'no init directory');
});

test('compose: C9 the dev proxy adds one loopback-only service and changes nothing else', (t) => {
  const base = gcConfig(t);
  const config = configJson(t, [BASE, DEV_PROXY], VM_OVERLAY);
  assert.deepEqual(Object.keys(config.services).sort(), [...SERVICES, 'dev-proxy'].sort());
  for (const svc of SERVICES) {
    assert.equal(config.services[svc].ports, undefined, `${svc} must still have no ports (R6)`);
    assert.deepEqual(config.services[svc], base.services[svc], `the dev proxy must not change ${svc}`);
  }

  const proxy = config.services['dev-proxy'];
  assert.equal(proxy.image, 'caddy:2-alpine');
  assert.deepEqual(networksOf(proxy), ['gc'], 'R7a: the proxy must not reach the database network');
  assert.equal(proxy.network_mode, undefined);
  assert.equal(proxy.ports.length, 1);
  assert.equal(proxy.ports[0].host_ip, '127.0.0.1', 'only loopback: this proxy forges identity for anyone who reaches it');
  assert.equal(String(proxy.ports[0].published), '8088');
  assert.equal(proxy.ports[0].target, 8088);

  assert.equal(proxy.volumes.length, 1);
  const [mount] = proxy.volumes;
  assert.equal(mount.source, CADDYFILE);
  assert.equal(mount.target, '/etc/caddy/Caddyfile');
  assert.equal(mount.read_only, true);

  const raw = read(DEV_PROXY);
  assert.match(raw.split('\n')[0], /^#/, 'the file must open with its warning');
  assert.match(raw, /^#.*\bCI\b.*never on the VM/im, 'header comment: CI and local smoke only, never on the VM');
  for (const file of [BASE, TDP, DEV_PROXY, CADDYFILE]) {
    assert.ok(!read(file).includes(ALL_INTERFACES), `${path.basename(file)} must not name all interfaces`);
  }
});

// One Caddy block's directives, whitespace normalised, comments gone.
function caddyBlock(text, opener) {
  const all = stripComments(text).split('\n').map((l) => l.trim().replace(/\s+/g, ' '));
  const head = `${opener} {`.trim(); // an empty opener is the global options block
  const starts = all.flatMap((l, i) => (l === head ? [i] : []));
  assert.equal(starts.length, 1, `the Caddyfile needs exactly one "${head}"`);
  const out = [];
  let depth = 1;
  for (const line of all.slice(starts[0] + 1)) {
    if (line === '') continue;
    if (line.endsWith('{')) depth += 1;
    if (line === '}') depth -= 1;
    if (depth === 0) return out;
    out.push(line);
  }
  return assert.fail(`"${opener} {" never closes`);
}

test('compose: C10 the Caddyfile routes, overwrites the headers, and carries the warning', () => {
  const text = read(CADDYFILE);
  assert.match(text.split('\n')[0], /^#/, 'the file must open with its warning');
  assert.match(text, /^#.*\bCI\b.*never on the VM/im, 'header comment: CI and local smoke only, never on the VM');

  assert.deepEqual(caddyBlock(text, '').sort(), sorted('admin off', 'auto_https off'));

  // request_header <name> <value> overwrites a client's copy. Exact, so a missing header can't pass.
  assert.deepEqual(caddyBlock(text, 'handle_path /api/*').sort(), sorted(
    `request_header X-Remote-User ${SMOKE_USER}`,
    'request_header X-Remote-Dept TEST',
    'request_header X-Remote-Affiliation staff',
    'reverse_proxy api:3002',
  ));
  assert.deepEqual(caddyBlock(text, 'handle_path /rules/*').sort(), sorted(
    `request_header X-Remote-User ${SMOKE_USER}`,
    'reverse_proxy rules:8000',
  ));
  assert.deepEqual(caddyBlock(text, 'handle'), ['reverse_proxy web:8080'], 'web gets no identity and no prefix handling');

  const site = caddyBlock(text, ':8088');
  assert.equal(site.filter((l) => l.startsWith('handle')).length, 3, 'three routes, no more');
  assert.equal(site.filter((l) => l.startsWith('reverse_proxy')).length, 3, 'nothing proxied outside the routes');
  assert.doesNotMatch(stripComments(text), /\bbind\b/, 'the port mapping is what keeps this on loopback');
});
