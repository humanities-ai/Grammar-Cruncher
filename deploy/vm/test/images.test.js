'use strict';
// The three image Dockerfiles, their ignore files and nginx.conf (plan.md task D3, R2, R3, R5).
//
//   node --test deploy/vm/test/images.test.js
//
// TEXT ONLY. Nothing here builds an image or starts nginx, so passing proves what the files say, not
// that they work: images, nginx and hadolint stay unproven until CI. The small parsers below exist
// so that order and per-location behaviour can be asserted, and comments can't satisfy a test.
// They're inline because `node --test <dir>` would run a helper file as a test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const DEPLOY = path.resolve(__dirname, '..', '..');
const ORIGIN = 'https://' + 'grammarcruncher' + '.languages.ufl.edu';
const ALL_INTERFACES = ['0', '0', '0', '0'].join('.');
const HEAP = /\bNODE_OPTIONS=(["'])--openssl-legacy-provider --max-old-space-size=1400\1 /;

function read(name) {
  const file = path.join(DEPLOY, name);
  assert.ok(fs.existsSync(file), `deploy/${name} must exist (D3 creates it)`);
  return fs.readFileSync(file, 'utf8');
}

// Instructions in order: { op, text, stage, index }. Comments dropped, continuations joined.
function parseDockerfile(source) {
  const out = [];
  let pending = '';
  let stage = -1;
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const continued = line.endsWith('\\');
    pending += `${continued ? line.slice(0, -1).trim() : line} `;
    if (continued) continue;
    const m = /^(\S+)\s*(.*)$/.exec(pending.trim());
    pending = '';
    const op = m[1].toUpperCase();
    if (op === 'FROM') stage += 1;
    out.push({ op, text: m[2].trim(), stage, index: out.length });
  }
  return out;
}

function dockerfile(name) {
  const all = parseDockerfile(read(name));
  assert.ok(all.some((i) => i.op === 'FROM'), `deploy/${name} has no FROM`);
  const finalStage = all.filter((i) => i.op === 'FROM').length - 1;
  return { all, finalStage, final: all.filter((i) => i.stage === finalStage) };
}

const ofOp = (list, op) => list.filter((i) => i.op === op);

// Shell-ish words: splits on spaces outside quotes and drops the quotes.
function words(text) {
  const out = [];
  const re = /(?:[^\s"']+|"[^"]*"|'[^']*')+/g;
  for (const m of text.matchAll(re)) out.push(m[0].replace(/["']/g, ''));
  return out;
}

// { KEY: value } from every ENV in the list, in both `K=V K=V` and the legacy `K V` forms.
function envOf(list) {
  const env = {};
  for (const { text } of ofOp(list, 'ENV')) {
    const parts = words(text);
    if (parts[0].includes('=')) {
      for (const p of parts) env[p.slice(0, p.indexOf('='))] = p.slice(p.indexOf('=') + 1);
    } else {
      env[parts[0]] = parts.slice(1).join(' ');
    }
  }
  return env;
}

// One COPY/ADD as { from, sources, dest }, in shell or JSON form, with slashes normalised.
function parseCopy({ text }) {
  let rest = text;
  let from = null;
  for (;;) {
    const m = /^--([a-z]+)(?:=(\S+))?\s+/.exec(rest);
    if (!m) break;
    if (m[1] === 'from') from = m[2];
    rest = rest.slice(m[0].length);
  }
  const parts = rest.startsWith('[') ? JSON.parse(rest) : words(rest);
  const tidy = (p) => p.replace(/^\.\//, '').replace(/\/+$/, '');
  return { from, sources: parts.slice(0, -1).map(tidy), dest: parts[parts.length - 1].replace(/\/+$/, '') };
}

const copies = (list) => [...ofOp(list, 'COPY'), ...ofOp(list, 'ADD')].map(parseCopy);
const contextSources = (list) => [...new Set(copies(list).filter((c) => !c.from).flatMap((c) => c.sources))].sort();

function parseHealthcheck(list, label) {
  const found = ofOp(list, 'HEALTHCHECK');
  assert.equal(found.length, 1, `${label}: the final stage needs exactly one HEALTHCHECK`);
  const m = /^((?:--\S+\s+)*)CMD\s+(.*)$/.exec(found[0].text);
  assert.ok(m, `${label}: HEALTHCHECK must be "<options> CMD <command>": ${found[0].text}`);
  return { options: m[1].trim().split(/\s+/).sort(), command: m[2].trim() };
}

const sorted = (...items) => [...items].sort();
const fromImage = (instr) => instr.text.split(/\s+/)[0];

// Docker reads .dockerignore rules in order; a later match wins.
function ignoreRules(name) {
  return read(name).split('\n').map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('#'));
}

function globMatches(pattern, source) {
  const glob = pattern.replace(/^!/, '').replace(/^\.\//, '').replace(/(\/\*\*)?\/?$/, '');
  const re = glob.replace(/[.+^$()|[\]{}\\]/g, '\\$&').replace(/\*\*/g, '\0').replace(/\*/g, '[^/]*').replace(/\0/g, '.*');
  return new RegExp(`^${re}(/.*)?$`).test(source);
}

// nginx.conf as a tree of { name, args, block }. Comments dropped, quotes respected.
function parseNginx(source) {
  const tokens = [];
  const re = /#[^\n]*|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([{};])|([^\s{};"'#][^\s;{}"']*)/g;
  for (const m of source.matchAll(re)) {
    if (m[0].startsWith('#')) continue;
    if (m[3]) tokens.push({ punct: m[3] });
    else tokens.push({ word: m[1] ?? m[2] ?? m[4] });
  }
  let at = 0;
  function block() {
    const out = [];
    let current = [];
    while (at < tokens.length) {
      const t = tokens[at++];
      if (t.word !== undefined) current.push(t.word);
      else if (t.punct === ';') {
        out.push({ name: current[0], args: current.slice(1), block: null });
        current = [];
      } else if (t.punct === '{') {
        const inner = block();
        out.push({ name: current[0], args: current.slice(1), block: inner });
        current = [];
      } else return out;
    }
    assert.deepEqual(current, [], 'nginx.conf ends in the middle of a directive');
    return out;
  }
  return block();
}

const named = (block, name) => block.filter((d) => d.name === name);
const walk = (block) => block.flatMap((d) => [d, ...(d.block ? walk(d.block) : [])]);

function single(block, name, label) {
  const found = named(block, name);
  assert.equal(found.length, 1, `${label}: expected exactly one "${name}", got ${found.length}`);
  return found[0];
}

function nginxServer() {
  const top = parseNginx(read('nginx.conf'));
  const http = single(top, 'http', 'nginx.conf');
  const server = single(http.block, 'server', 'nginx.conf http');
  return { top, http, server };
}

function location(server, ...args) {
  const label = `location ${args.join(' ')}`;
  const found = named(server.block, 'location').filter((l) => JSON.stringify(l.args) === JSON.stringify(args));
  assert.equal(found.length, 1, `nginx.conf: expected exactly one ${label}`);
  return found[0];
}

const cacheControl = (loc) => named(loc.block, 'add_header')
  .filter((h) => h.args[0].toLowerCase() === 'cache-control')
  .map((h) => h.args[1]);

function assertTryFiles(loc, args) {
  const [directive, ...rest] = named(loc.block, 'try_files');
  assert.ok(directive, `location ${loc.args.join(' ')} needs try_files`);
  assert.equal(rest.length, 0, `location ${loc.args.join(' ')} has several try_files`);
  assert.deepEqual(directive.args, args, `location ${loc.args.join(' ')}: try_files`);
}

function buildRuns(web) {
  // The app a build runs in: named by its own RUN, or by the WORKDIR in force.
  let workdir = '';
  const runs = [];
  for (const i of web.all) {
    if (i.op === 'WORKDIR') workdir = i.text;
    if (i.op === 'RUN' && /react-scripts\s+build/.test(i.text)) {
      const appIn = (text) => (/apps\/(admin|student)/.exec(text) || [])[1];
      runs.push({ ...i, app: appIn(i.text) || appIn(workdir) || null });
    }
  }
  return runs;
}

function bundleCheckRun(web) {
  const found = ofOp(web.all, 'RUN').filter((i) => /check-bundle\.sh/.test(i.text));
  assert.equal(found.length, 1, 'web.Dockerfile must RUN check-bundle.sh exactly once');
  return found[0];
}

test('images: I1 web sets the R3 values exactly, and nothing else that reaches a bundle', () => {
  const web = dockerfile('web.Dockerfile');
  const buildStage = web.all.filter((i) => i.stage >= 0 && i.stage < web.finalStage);
  assert.ok(buildStage.length > 0, 'web.Dockerfile needs a build stage before the final FROM');

  const reachesBundle = Object.fromEntries(Object.entries(envOf(buildStage))
    .filter(([key]) => key.startsWith('REACT_APP_') || key === 'GENERATE_SOURCEMAP')
    .map(([key, value]) => [key, value.replace('${PUBLIC_ORIGIN}', '$PUBLIC_ORIGIN')]));
  assert.deepEqual(reachesBundle, {
    GENERATE_SOURCEMAP: 'false',
    REACT_APP_BASE_API_PROD: '/api',
    REACT_APP_DEV_HARDSET: 'false',
    REACT_APP_RECYCLE_VOCAB: 'true',
    REACT_APP_RULE_ENGINE_URL: '/rules',
    REACT_APP_STUDENT_URL: '$PUBLIC_ORIGIN',
    REACT_APP_VERSION: 'v1.2',
  });

  assert.deepEqual(ofOp(buildStage, 'ENV').filter((i) => /'\$/.test(i.text)), [], 'single quotes would stop $PUBLIC_ORIGIN expanding');

  // ARG is scoped to its stage, and has to come before the ENV that reads it.
  const arg = ofOp(buildStage, 'ARG').find((i) => i.text.startsWith('PUBLIC_ORIGIN'));
  assert.ok(arg, 'the build stage needs ARG PUBLIC_ORIGIN');
  assert.equal(arg.text, `PUBLIC_ORIGIN=${ORIGIN}`);
  const envIndex = ofOp(buildStage, 'ENV').find((i) => /REACT_APP_STUDENT_URL/.test(i.text)).index;
  assert.ok(arg.index < envIndex, 'ARG PUBLIC_ORIGIN must come before the ENV that reads it');

  const anywhere = web.all.filter((i) => /REACT_APP_BASE_API_DEV|REACT_APP_HASH_DEV/.test(i.text));
  assert.deepEqual(anywhere, [], 'the dev URL and token must not appear: localhost:3002 would reach the bundle');
  const notEnv = web.all.filter((i) => i.op !== 'ENV' && /REACT_APP_|GENERATE_SOURCEMAP/.test(i.text));
  assert.deepEqual(notEnv, [], 'the build values live in ENV, not on a RUN or an ARG');
  assert.deepEqual(ofOp(web.final, 'ENV'), [], 'the final stage needs no build values');
});

test('images: I2 web copies no .env, and only the listed sources', () => {
  const web = dockerfile('web.Dockerfile');
  const envFile = web.all.filter((i) => /\.env/.test(i.text));
  assert.deepEqual(envFile, [], 'no instruction may name .env or .env.example (corrections table)');
  assert.deepEqual(contextSources(web.all), sorted(
    'apps/admin/package.json', 'apps/admin/public', 'apps/admin/src',
    'apps/student/package.json', 'apps/student/public', 'apps/student/src',
    'deploy/check-bundle.sh', 'deploy/nginx.conf', 'package-lock.json', 'package.json',
  ), 'COPY sources: a whole-directory copy would carry .env.example in');

  const rules = ignoreRules('web.Dockerfile.dockerignore');
  assert.deepEqual(rules.filter((r) => r.startsWith('!') && /\.env/.test(r)), [], 'no ignore exception may let .env in');
});

test('images: I3 web builds admin before student in separate RUNs, each with the heap ceiling', () => {
  const web = dockerfile('web.Dockerfile');
  const builds = buildRuns(web);
  assert.deepEqual(builds.map((b) => b.app), ['admin', 'student'], 'one build RUN each, admin first');
  assert.equal(builds[0].stage, builds[1].stage, 'both builds belong in one stage');
  assert.ok(builds[0].stage < web.finalStage, 'the builds belong in the build stage');
  for (const build of builds) {
    assert.match(build.text, HEAP, `${build.app} build: NODE_OPTIONS with the heap ceiling, on its own RUN`);
    assert.match(build.text, /node_modules\/\.bin\/react-scripts build\b/, `${build.app} build must call the binary directly`);
    assert.doesNotMatch(build.text, /npm run|npx/, `${build.app} build: the npm scripts override NODE_OPTIONS`);
  }

  // Dev dependencies are the build's toolchain, so nothing may drop them before the install.
  const ci = ofOp(web.all, 'RUN').filter((i) => /\bnpm ci\b/.test(i.text));
  assert.equal(ci.length, 1, 'web.Dockerfile needs exactly one npm ci');
  assert.match(ci[0].text, /\bnpm ci -w gc-admin -w gc-student(\s|$)/);
  assert.doesNotMatch(ci[0].text, /--omit|NODE_ENV/);
  assert.ok(ci[0].index < builds[0].index, 'npm ci must come before the builds');
  const early = web.all.filter((i) => i.index < ci[0].index);
  assert.equal(envOf(early).NODE_ENV, undefined, 'NODE_ENV before npm ci would drop dev dependencies');
  assert.equal(fromImage(ofOp(web.all, 'FROM')[0]), 'node:20.20.2');
});

test('images: I4 check-bundle.sh runs after both builds, in the stage the final image copies from', () => {
  const web = dockerfile('web.Dockerfile');
  const builds = buildRuns(web);
  assert.equal(builds.length, 2, 'web.Dockerfile needs both build RUNs');
  const check = bundleCheckRun(web);
  assert.match(check.text, /(^|[\s/])deploy\/check-bundle\.sh\s+\S*apps\/admin\/build\s+\S*apps\/student\/build\s*$/,
    'RUN deploy/check-bundle.sh apps/admin/build apps/student/build, and nothing after it');
  assert.doesNotMatch(check.text, /\|\||;/, 'nothing may swallow the check\'s exit code');
  assert.ok(check.index > builds[0].index && check.index > builds[1].index, 'the check must follow both builds');
  const finalFrom = web.all.filter((i) => i.op === 'FROM')[web.finalStage];
  assert.ok(check.index < finalFrom.index, 'the check must come before the final FROM');
  assert.equal(check.stage, builds[0].stage, 'the check must run in the stage that built the bundles');

  const copied = ofOp(web.all, 'COPY').find((i) => /deploy\/check-bundle\.sh/.test(i.text));
  assert.ok(copied && copied.index < check.index, 'check-bundle.sh must be copied in before it runs');

  // BuildKit skips a stage nothing depends on, so the final image must copy from the checked stage.
  const buildFrom = web.all.filter((i) => i.op === 'FROM')[check.stage];
  const alias = (/\bAS\s+(\S+)/i.exec(buildFrom.text) || [])[1];
  const fromStage = copies(web.final).filter((c) => c.from);
  assert.ok(fromStage.length > 0, 'the final stage must COPY --from the build stage');
  for (const c of fromStage) {
    assert.ok(c.from === alias || c.from === String(check.stage), `COPY --from=${c.from} isn't the checked stage`);
  }
});

test('images: I5 web runs as nginx on 8080, tests its config and health-checks both apps', () => {
  const web = dockerfile('web.Dockerfile');
  assert.equal(fromImage(web.final[0]), 'nginx:1.27-alpine');

  const fromBuild = copies(web.final).filter((c) => c.from);
  const destOf = (source) => fromBuild.find((c) => c.sources.some((s) => s.endsWith(source)));
  assert.equal(destOf('apps/student/build')?.dest, '/usr/share/nginx/html', 'student at the site root');
  assert.equal(destOf('apps/admin/build')?.dest, '/usr/share/nginx/html/admin', 'admin under /admin');
  const conf = ofOp(web.final, 'COPY').find((i) => /deploy\/nginx\.conf/.test(i.text));
  assert.ok(conf, 'the final stage must COPY deploy/nginx.conf');
  assert.equal(parseCopy(conf).dest, '/etc/nginx/nginx.conf');

  const users = ofOp(web.final, 'USER');
  assert.equal(users.at(-1)?.text, 'nginx', 'the final USER must be nginx');
  const test = ofOp(web.final, 'RUN').find((i) => /^nginx -t\s*$/.test(i.text));
  assert.ok(test, 'the final stage must RUN nginx -t');
  assert.ok(conf.index < test.index, 'nginx -t must test the copied config');
  assert.ok(users.at(-1).index < test.index, 'nginx -t must run as nginx, as the real process does');

  const health = parseHealthcheck(web.final, 'web');
  assert.deepEqual(health.options, sorted('--interval=10s', '--timeout=3s', '--start-period=5s', '--retries=3'));
  assert.equal(health.command.replace(/\s+/g, ' '),
    'wget -q --spider http://127.0.0.1:8080/index.html && wget -q --spider http://127.0.0.1:8080/admin/index.html');
});

test('images: I6 api is production, omits dev dependencies and admin, and runs as node', () => {
  const api = dockerfile('api.Dockerfile');
  assert.equal(fromImage(api.final[0]), 'node:20.20.2-slim');

  const env = envOf(api.final);
  assert.equal(env.NODE_ENV, 'production', 'in the image, so R16 fires even if the env file is wrong');
  assert.equal(env.PORT, '3002');
  assert.equal(env.HOST, ALL_INTERFACES, 'HOST must bind every interface, inside the container only');
  const secrets = Object.keys(env).filter((k) => /KEY|SECRET|PASSWORD|TOKEN|DATABASE_URL/.test(k));
  assert.deepEqual(secrets, [], 'R5: secrets come from the env file at runtime');

  const ci = ofOp(api.final, 'RUN').filter((i) => /\bnpm ci\b/.test(i.text));
  assert.equal(ci.length, 1, 'api.Dockerfile needs exactly one npm ci');
  assert.match(ci[0].text, /\bnpm ci -w gc-api --omit=dev(\s|$)/);

  assert.deepEqual(api.all.filter((i) => /apps\/(admin|student)/.test(i.text)), [], 'nothing from the apps, so seed cannot run here (D-5)');
  assert.deepEqual(contextSources(api.all), sorted(
    'apps/api/bin', 'apps/api/migrations', 'apps/api/package.json', 'apps/api/src', 'package-lock.json', 'package.json',
  ));

  assert.equal(ofOp(api.final, 'USER').at(-1)?.text, 'node');
  const cmds = ofOp(api.final, 'CMD');
  assert.equal(cmds.length, 1, 'api.Dockerfile needs exactly one CMD');
  assert.deepEqual(JSON.parse(cmds[0].text), ['npm', 'start', '-w', 'gc-api']);

  const health = parseHealthcheck(api.final, 'api');
  assert.deepEqual(health.options, sorted('--interval=10s', '--timeout=3s', '--start-period=30s', '--retries=3'));
  const command = health.command.startsWith('[') ? JSON.parse(health.command).join(' ') : health.command;
  assert.match(command, /^node -e\s/, 'slim has no curl');
  assert.match(command, /\bfetch\(\s*["'`]http:\/\/127\.0\.0\.1:3002\/healthz["'`]/);
  assert.match(command, /\.ok\b/, 'the check must read the response');
  assert.match(command, /process\.exit/, 'the check must exit non-zero unless ok');
});

test('images: I7 rules pins hashes, logs no access, runs one process on 8000 as a system user', () => {
  const rules = dockerfile('rules.Dockerfile');
  assert.equal(rules.all.filter((i) => i.op === 'FROM').length, 1, 'rules.Dockerfile is one stage');
  assert.equal(fromImage(rules.final[0]), 'python:3.12.14-slim');

  const install = ofOp(rules.final, 'RUN').filter((i) => /\bpip install\b/.test(i.text));
  assert.equal(install.length, 1, 'rules.Dockerfile needs exactly one pip install');
  assert.match(install[0].text, /\bpip install --no-cache-dir --require-hashes -r requirements\.txt(\s|$)/);
  assert.doesNotMatch(install[0].text, /requirements-dev/);
  assert.deepEqual(contextSources(rules.all), sorted('main.py', 'requirements.txt', 'rules'),
    'main.py and rules/ only: no tests, no .env; the context is services/rule-engine');
  const secrets = Object.keys(envOf(rules.all)).filter((k) => /KEY|SECRET|PASSWORD|TOKEN/.test(k));
  assert.deepEqual(secrets, [], 'R5: API keys come from the env file at runtime');

  const cmds = ofOp(rules.final, 'CMD');
  assert.equal(cmds.length, 1, 'rules.Dockerfile needs exactly one CMD');
  assert.ok(cmds[0].text.startsWith('['), 'CMD must be exec form');
  const command = JSON.parse(cmds[0].text);
  assert.deepEqual(command.slice(0, 2), ['uvicorn', 'main:app']);
  assert.ok(command.includes('--no-access-log'), 'CMD needs --no-access-log');
  assert.deepEqual(command.slice(command.indexOf('--host'), command.indexOf('--host') + 2), ['--host', ALL_INTERFACES]);
  assert.deepEqual(command.slice(command.indexOf('--port'), command.indexOf('--port') + 2), ['--port', '8000']);
  assert.equal(rules.all.filter((i) => /--workers/.test(i.text)).length, 0, 'one process only: no --workers');

  const user = ofOp(rules.final, 'USER').at(-1)?.text;
  assert.ok(user, 'rules.Dockerfile needs a USER');
  assert.doesNotMatch(user, /^\d/, 'USER by name');
  assert.notEqual(user.split(':')[0], 'root');
  const made = ofOp(rules.final, 'RUN').find((i) => /\b(useradd|adduser)\b/.test(i.text) && i.text.includes(user));
  assert.ok(made, `a RUN must create the user ${user}`);
  assert.match(made.text, /\b(useradd|adduser)\b[^&;]*(--system|\s-[a-zA-Z]*r\b)/, 'it must be a system user');

  const health = parseHealthcheck(rules.final, 'rules');
  assert.deepEqual(health.options, sorted('--interval=15s', '--timeout=5s', '--start-period=60s', '--retries=3'));
  const probe = health.command.startsWith('[') ? JSON.parse(health.command).join(' ') : health.command;
  assert.match(probe, /^python -c\s/, 'slim has no curl');
  assert.match(probe, /urllib\.request\.urlopen\(\s*["']http:\/\/127\.0\.0\.1:8000\/healthz["']/);
});

for (const [name, context] of [['web', 'repo root'], ['api', 'repo root'], ['rules', 'services/rule-engine']]) {
  test(`images: I8 ${name}'s ignore file is an allow-list that ends by excluding .env (context ${context})`, () => {
    const image = dockerfile(`${name}.Dockerfile`);
    const rules = ignoreRules(`${name}.Dockerfile.dockerignore`);
    assert.equal(rules[0], '*', 'the first rule must be *');

    // A later rule wins, so these must follow every exception or an exception could undo them.
    const lastException = rules.reduce((last, r, i) => (r.startsWith('!') ? i : last), -1);
    assert.ok(lastException > 0, 'an allow-list needs exceptions');
    for (const required of ['**/node_modules', '**/.env', '**/.env.*']) {
      const at = rules.lastIndexOf(required);
      assert.ok(at > lastException, `${required} must come after the last "!" rule`);
    }
    const exceptions = rules.filter((r) => r.startsWith('!'));
    assert.deepEqual(exceptions.filter((r) => /\.env/.test(r)), [], 'no exception may name .env');

    // Exactly what the COPY lines need: nothing they copy is ignored, and nothing extra is let in.
    const sources = contextSources(image.all);
    for (const source of sources) {
      assert.ok(exceptions.some((r) => globMatches(r, source)), `COPY ${source} has no "!" rule, so the build can't see it`);
    }
    for (const rule of exceptions) {
      assert.ok(sources.some((s) => globMatches(rule, s)), `${rule} matches no COPY source`);
    }
  });
}

test('images: I9 the last USER in every final stage is not root, and no Dockerfile has a LABEL', () => {
  for (const name of ['web', 'api', 'rules']) {
    const image = dockerfile(`${name}.Dockerfile`);
    const users = ofOp(image.final, 'USER');
    assert.ok(users.length > 0, `${name}: the final stage must set USER`);
    const user = users.at(-1).text.split(':')[0];
    assert.ok(!['root', '0', ''].includes(user), `${name}: the final USER is ${user}`);
    assert.deepEqual(ofOp(image.all, 'LABEL'), [], `${name}: the workflow sets the labels`);
  }
});

test('images: I10 nginx.conf follows the location table and runs as a non-root process', () => {
  const { top, http, server } = nginxServer();

  assert.deepEqual(single(top, 'pid', 'main').args, ['/tmp/nginx.pid']);
  assert.ok(named(top, 'events').length === 1, 'a full main config needs events {}');
  assert.equal(single(top, 'error_log', 'main').args[0], '/dev/stderr');
  assert.ok(walk(http.block).some((d) => d.name === 'include' && d.args[0] === '/etc/nginx/mime.types'), 'include mime.types');
  for (const [name, value] of [['access_log', 'off'], ['server_tokens', 'off'], ['absolute_redirect', 'off']]) {
    const found = walk(http.block).filter((d) => d.name === name);
    assert.ok(found.length > 0, `nginx.conf needs ${name} ${value}`);
    assert.deepEqual(found.map((d) => d.args[0]), found.map(() => value), `${name} must be ${value} everywhere`);
  }
  for (const name of ['client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi']) {
    const found = walk(top).filter((d) => d.name === `${name}_temp_path`);
    assert.equal(found.length, 1, `nginx.conf needs ${name}_temp_path: the process isn't root`);
    assert.match(found[0].args[0], /^\/tmp\//, `${name}_temp_path must be under /tmp`);
  }

  assert.deepEqual(single(server.block, 'listen', 'server').args, ['8080']);
  assert.deepEqual(single(server.block, 'root', 'server').args, ['/usr/share/nginx/html']);

  assert.deepEqual(named(server.block, 'location').map((l) => l.args.join(' ')).sort(), sorted(
    '/', '/admin/', '= /admin', '= /admin/index.html', '= /index.html', '~ ^/(admin/)?static/',
  ), 'the table lists six locations, with these modifiers. ^~ on /admin/ would stop the static regex matching');

  // Hashed assets: a missing chunk is a 404, never HTML, and a found one is cached for a year.
  const assets = location(server, '~', '^/(admin/)?static/');
  assertTryFiles(assets, ['$uri', '=404']);
  assert.deepEqual(cacheControl(assets), ['public, max-age=31536000, immutable']);

  // The entry points must always revalidate.
  for (const page of ['/index.html', '/admin/index.html']) {
    assert.deepEqual(cacheControl(location(server, '=', page)), ['no-cache'], `= ${page}`);
  }

  // D-8 (Option B): a bare /admin redirects to /admin/, and the exact match sits before /admin/.
  const bare = location(server, '=', '/admin');
  const returns = named(bare.block, 'return');
  assert.equal(returns.length, 1, 'location = /admin needs exactly one return');
  assert.deepEqual(returns[0].args, ['301', '/admin/'], 'location = /admin redirects to /admin/');
  const locs = named(server.block, 'location');
  assert.ok(
    locs.indexOf(bare) < locs.indexOf(location(server, '/admin/')),
    'location = /admin comes before location /admin/',
  );

  // Each app's fallback goes to its own entry point, with no long cache on the way.
  const admin = location(server, '/admin/');
  assertTryFiles(admin, ['$uri', '/admin/index.html']);
  assert.deepEqual(cacheControl(admin), []);
  const student = location(server, '/');
  assertTryFiles(student, ['$uri', '/index.html']);
  assert.deepEqual(cacheControl(student), []);

  // Routing to the API and the Rule Engine is the proxy's job; a server-level header would be lost anyway.
  assert.deepEqual(walk(top).filter((d) => d.name === 'proxy_pass'), [], 'this image proxies nothing');
  assert.deepEqual(named(server.block, 'add_header'), [], 'locations carry their own headers');
});
