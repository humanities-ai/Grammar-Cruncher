'use strict';
// deploy/smoke.sh, the check of a booted stack (plan.md task D4, requirements R6, R7a, R14).
//
//   node --test deploy/vm/test/smoke.test.js
//
// The script is real, and so are jq, grep and deploy/check-bundle.sh. `curl` and `docker` are stubs,
// generated per test. So this proves the script's logic and argv, not that the stack boots: Caddy,
// nginx, the images and the real smoke run stay unproven until the publish workflow runs it.
//
// PATH holds the stub directory and a directory of symlinks to everything else on the real PATH minus
// curl, docker, wget and the like, so a real one can't be reached by name. SM7 refuses absolute paths.
// Each stub logs every call and exits 99 on one it doesn't recognise, which fails the test. Everything
// is inline because `node --test <dir>` runs every .js below the directory.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

process.umask(0o022);

const REPO = path.resolve(__dirname, '..', '..', '..');
const SMOKE = path.join(REPO, 'deploy', 'smoke.sh');
const IDS = Array.from({ length: 15 }, (_, i) => `K${i + 1}`);
const SERVICES = ['web', 'api', 'rules'];
const TAG = 'sha-' + 'c'.repeat(40);
const BASE_URL = 'http://127.0.0.1:18088';
const CANARY = 'CANARY' + '-not-a-real-password';
const PRODUCTION_HOST = 'grammarcruncher' + '.languages.ufl.edu';
const ALL_INTERFACES = ['0', '0', '0', '0'].join('.');
const FORBIDDEN_IN_BUNDLE = 'localhost' + ':3002';
const ID_OF = { web: 'a1'.repeat(6), api: 'b2'.repeat(6), rules: 'c3'.repeat(6), mysql: 'd4'.repeat(6) };
const FIRST_CHUNK = '/admin/static/js/2.first.chunk.js';
const SECOND_CHUNK = '/admin/static/js/main.second.chunk.js';

const JS = 'application/javascript';
const HTML = 'text/html';
const JSON_TYPE = 'application/json';
const WGET_CONNECT = 'Connecting to api:3002 (172.18.0.3:3002)\n';
const wgetStatus = (status) => `${WGET_CONNECT}  HTTP/1.1 ${status}\n  Connection: close\n`;
const WGET_401 = `${wgetStatus('401 Unauthorized')}\nwget: server returned error: HTTP/1.1 401 Unauthorized\n`;
const TOP_HEADER = 'UID PID PPID C STIME TTY TIME CMD\n';
// One process, as docker top shows the image's CMD.
const UVICORN = 'gcrules 12 1 0 12:00 ? 00:00:03 /usr/local/bin/python /usr/local/bin/uvicorn main:app --no-access-log --port 8000\n';

// ---------------------------------------------------------------------------------------- stubs
// Written out with .toString(), so they run as real scripts with no shared helper file.

function curlMain() {
  const fs = require('fs');
  const path = require('path');
  const root = path.dirname(__dirname);
  const sc = JSON.parse(fs.readFileSync(path.join(root, 'scenario.json'), 'utf8'));
  const argv = process.argv.slice(2);
  const LONG_VALUE = new Set(['--output', '--write-out', '--max-time', '--connect-timeout', '--header', '--dump-header',
    '--user-agent', '--request', '--retry', '--retry-delay', '--retry-max-time', '--url', '--data', '--data-urlencode',
    '--referer', '--cookie', '--cookie-jar', '--user', '--noproxy', '--resolve', '--proxy']);
  const SHORT_VALUE = 'owmHDAXdebcux';
  const o = { flags: new Set(), headers: [], urls: [], data: [] };
  const set = (name, value) => {
    if (name === '-o' || name === '--output') o.output = value;
    else if (name === '-w' || name === '--write-out') o.writeOut = value;
    else if (name === '-D' || name === '--dump-header') o.dump = value;
    else if (name === '-H' || name === '--header') o.headers.push(value);
    else if (name === '--url') o.urls.push(value);
    else if (['-d', '--data', '--data-urlencode'].includes(name)) o.data.push(value);
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const name = eq > 0 ? a.slice(0, eq) : a;
      if (LONG_VALUE.has(name)) set(name, eq > 0 ? a.slice(eq + 1) : argv[++i]);
      else o.flags.add(name);
    } else if (a.startsWith('-') && a.length > 1) {
      for (let j = 1; j < a.length; j++) {
        if (SHORT_VALUE.includes(a[j])) {
          set(`-${a[j]}`, a.slice(j + 1) !== '' ? a.slice(j + 1) : argv[++i]);
          break;
        }
        o.flags.add(`-${a[j]}`);
      }
    } else o.urls.push(a);
  }

  const raw = o.urls[0] || '';
  let url = null;
  try { url = new URL(/^[a-z]+:\/\//.test(raw) ? raw : `http://${raw}`); } catch (e) { url = null; }
  let target = url ? `${url.pathname}${url.search}` : '';
  if (o.flags.has('-G') || o.flags.has('--get')) target += `?${o.data.join('&')}`;
  const hostPort = url ? `${url.hostname}:${url.port || '80'}` : '';

  let kind = 'unexpected';
  let response = { exit: 6 };
  if (hostPort === sc.proxy) {
    kind = 'proxy';
    response = sc.proxyDown ? { exit: 7 } : sc.http[target] || { status: 404, type: 'text/html', body: '<html>404 Not Found</html>' };
  } else if (url && url.hostname === '127.0.0.1' && sc.direct[url.port]) {
    kind = 'direct';
    response = sc.direct[url.port];
  }
  fs.appendFileSync(path.join(root, 'curl.log'), `${JSON.stringify({ kind, argv, hostPort, target, headers: o.headers, port: url ? url.port : '' })}\n`);

  const stdout = (text) => fs.writeSync(1, text);
  const status = response.status || 0;
  const writeOut = () => {
    if (o.writeOut === undefined) return;
    const vars = { http_code: String(status).padStart(3, '0'), response_code: String(status), content_type: response.type || '', url_effective: raw };
    stdout(o.writeOut
      .replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t')
      .replace(/%\{(\w+)\}/g, (_, name) => (name in vars ? vars[name] : '')));
  };
  if (response.exit !== undefined) {
    process.stderr.write(`curl: (${response.exit}) stub transfer failure\n`);
    writeOut();
    process.exit(response.exit);
  }
  const head = `HTTP/1.1 ${status} STUB\r\ncontent-type: ${response.type || ''}\r\n\r\n`;
  if (o.dump === '-') stdout(head);
  else if (o.dump) fs.writeFileSync(o.dump, head);
  const failOnError = o.flags.has('-f') || o.flags.has('--fail');
  const withBody = !o.flags.has('-I') && !o.flags.has('--head') && !(failOnError && status >= 400);
  const shown = `${o.flags.has('-i') || o.flags.has('-I') || o.flags.has('--head') ? head : ''}${withBody ? response.body || '' : ''}`;
  if (o.output && o.output !== '-') fs.writeFileSync(o.output, shown);
  else stdout(shown);
  writeOut();
  process.exit(status >= 400 && (failOnError || o.flags.has('--fail-with-body')) ? 22 : 0);
}

function dockerMain() {
  const fs = require('fs');
  const path = require('path');
  const root = path.dirname(__dirname);
  const sc = JSON.parse(fs.readFileSync(path.join(root, 'scenario.json'), 'utf8'));
  const argv = process.argv.slice(2);
  let parent = null;
  try { parent = fs.readFileSync(`/proc/${process.ppid}/comm`, 'utf8').trim(); } catch (e) { parent = null; }
  const log = (kind, extra = {}) => fs.appendFileSync(path.join(root, 'docker.log'), `${JSON.stringify({ kind, argv, parent, ...extra })}\n`);
  const out = (text) => { fs.writeSync(1, text); process.exit(0); };
  const fail = (code, message) => { process.stderr.write(`${message}\n`); process.exit(code); };
  const unknown = () => { log('unknown'); fail(99, `stub docker: unknown call: ${argv.join(' ')}`); };
  const broken = (kind) => {
    if (sc.fail[kind] !== undefined) fail(sc.fail[kind], `stub docker: ${kind} failed (Cannot connect to the Docker daemon)`);
  };
  const serviceOfId = (id) => Object.keys(sc.containers).find((s) => sc.containers[s].id === id);
  const refOf = (svc) => `ghcr.io/humanities-ai/gc-${svc}:${sc.tag}`;
  const serviceOfRef = (ref) => ['web', 'api', 'rules'].find((s) => refOf(s) === ref);
  const createdFile = path.join(root, 'created.json');
  const created = () => (fs.existsSync(createdFile) ? JSON.parse(fs.readFileSync(createdFile, 'utf8')) : []);

  // inspect: container and image views, with a small Go template subset.
  const containerView = (svc) => ({
    Id: `${sc.containers[svc].id}${'0'.repeat(52)}`,
    Name: `/gc-${svc}-1`,
    Image: `sha256:${'e'.repeat(64)}`,
    Config: {
      User: (sc.imageUser || {})[svc] || '',
      Image: refOf(svc),
      Labels: { 'com.docker.compose.project': 'gc', 'com.docker.compose.service': svc },
    },
    HostConfig: { PortBindings: sc.containers[svc].bindings },
    NetworkSettings: { Ports: { [`${{ web: 8080, api: 3002, rules: 8000 }[svc]}/tcp`]: null } },
    State: { Status: 'running', Running: true, Health: { Status: 'healthy' } },
  });
  const imageView = (svc) => ({ Id: `sha256:${'f'.repeat(64)}`, RepoTags: [refOf(svc)], Config: { User: sc.imageUser[svc], Labels: {} } });
  const goValue = (v) => {
    if (v === undefined) return '<no value>';
    if (v === null) return 'map[]';
    if (typeof v === 'object') {
      const entries = Object.entries(v).map(([k, x]) => `${k}:${goValue(x)}`);
      return `map[${entries.join(' ')}]`;
    }
    return String(v);
  };
  const render = (template, view) => {
    const lookup = (dotted) => dotted.split('.').filter(Boolean).reduce((acc, key) => (acc == null ? undefined : acc[key]), view);
    const text = template
      .replace(/\{\{\s*json\s+(\.[\w.]*)\s*\}\}/g, (_, p) => JSON.stringify(lookup(p) === undefined ? null : lookup(p)))
      .replace(/\{\{\s*len\s+(\.[\w.]*)\s*\}\}/g, (_, p) => String(Object.keys(lookup(p) || {}).length))
      .replace(/\{\{\s*(\.[\w.]*)\s*\}\}/g, (_, p) => goValue(lookup(p)));
    return text.includes('{{') ? null : text;
  };
  function inspect(args, scope) {
    let format = null;
    const targets = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '--format' || a === '-f') format = args[++i];
      else if (a.startsWith('--format=')) format = a.slice('--format='.length);
      else if (a === '--type') i += 1;
      else if (a.startsWith('--type=')) continue;
      else if (a.startsWith('-')) unknown();
      else targets.push(a);
    }
    log('inspect', { targets, format });
    broken('inspect');
    const views = targets.map((target) => {
      const asContainer = scope !== 'image' ? serviceOfId(target) : undefined;
      if (asContainer && asContainer !== 'mysql') return containerView(asContainer);
      const asImage = scope !== 'container' ? serviceOfRef(target) : undefined;
      if (asImage) return imageView(asImage);
      return fail(1, `Error: No such object: ${target}`);
    });
    if (format === null) out(`${JSON.stringify(views, null, 2)}\n`);
    const rendered = views.map((view) => render(format, view));
    if (rendered.includes(null)) unknown();
    out(rendered.map((text) => `${text}\n`).join(''));
  }

  const sub = argv[0];
  if (sub === 'ps') {
    const filters = [];
    let format = null;
    let quiet = false;
    for (let i = 1; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--filter' || a === '-f') filters.push(argv[++i]);
      else if (a.startsWith('--filter=')) filters.push(a.slice('--filter='.length));
      else if (a === '--format') format = argv[++i];
      else if (a.startsWith('--format=')) format = a.slice('--format='.length);
      else if (a === '-q' || a === '--quiet') quiet = true;
      else if (['-a', '--all', '--no-trunc'].includes(a)) continue;
      else unknown();
    }
    const service = (filters.map((f) => /^label=com\.docker\.compose\.service=(.+)$/.exec(f)).find(Boolean) || [])[1];
    if (!filters.includes('label=com.docker.compose.project=gc') || !service) unknown();
    if (!quiet && !['{{.ID}}', '{{ .ID }}'].includes(format)) unknown();
    log('ps', { service });
    broken('ps');
    broken(`ps:${service}`);
    out(sc.containers[service] ? `${sc.containers[service].id}\n` : '');
  }
  if (sub === 'inspect') inspect(argv.slice(1), 'any');
  if ((sub === 'image' || sub === 'container') && argv[1] === 'inspect') inspect(argv.slice(2), sub);
  if (sub === 'top') {
    log('top', { target: argv[1] });
    broken('top');
    const svc = serviceOfId(argv[1]);
    if (!svc) fail(1, `Error: No such container: ${argv[1]}`);
    out(svc === 'rules' ? sc.top : 'UID PID PPID C STIME TTY TIME CMD\nnginx 1 0 0 12:00 ? 00:00:00 nginx\n');
  }
  if (sub === 'exec') {
    let i = 1;
    for (; i < argv.length && argv[i].startsWith('-'); i++) {
      if (['-e', '--env', '-u', '--user', '-w', '--workdir'].includes(argv[i])) i += 1;
    }
    const target = argv[i];
    const command = argv.slice(i + 1);
    log('exec', { target, command });
    broken('exec');
    if (command[0] !== 'wget') unknown();
    if (!serviceOfId(target)) fail(1, `Error: No such container: ${target}`);
    const wget = sc.wget;
    if (wget.stdout) fs.writeSync(1, wget.stdout);
    process.stderr.write(wget.stderr || '');
    process.exit(wget.exit);
  }
  if (sub === 'run') {
    const args = argv.slice(1);
    const at = args.findIndex((a) => a.startsWith('ghcr.io/'));
    const flags = at === -1 ? args : args.slice(0, at);
    const after = at === -1 ? [] : args.slice(at + 1);
    const svc = at === -1 ? undefined : serviceOfRef(args[at]);
    const entry = (() => {
      const i = flags.indexOf('--entrypoint');
      if (i !== -1) return flags[i + 1];
      const eq = flags.find((a) => a.startsWith('--entrypoint='));
      return eq ? eq.slice('--entrypoint='.length) : null;
    })();
    const isK13 = entry === 'sh';
    log('run', { svc, flags, after, entry, purpose: isK13 ? 'K13' : 'K14' });
    broken('run');
    if (flags.some((a) => a.startsWith('--env-file'))) unknown();
    if (!svc) fail(125, `Unable to find image '${args[at]}' locally`);
    if (isK13) {
      if (!['api', 'rules'].includes(svc)) unknown();
      if (JSON.stringify(after) !== JSON.stringify(['-c', 'test ! -e .env'])) unknown();
      process.exit(sc.k13[svc]);
    }
    if (svc !== 'rules' || entry !== null || after.length > 0) unknown();
    const production = flags.includes('RULES_ENV=production') || flags.includes('--env=RULES_ENV=production');
    const corsGiven = flags.some((a) => a.includes('CORS_ORIGINS'));
    // Anything but production with CORS unset starts the server, which runs until the timeout.
    if (!production || corsGiven) process.exit(124);
    process.stderr.write(sc.k14.stderr);
    process.exit(sc.k14.exit);
  }
  if (sub === 'create') {
    const args = argv.slice(1);
    const nameAt = args.indexOf('--name');
    const name = nameAt === -1 ? null : args[nameAt + 1];
    const ref = args.find((a) => a.startsWith('ghcr.io/'));
    log('create', { ref, name });
    broken('create');
    if (serviceOfRef(ref) !== 'web') fail(1, `Unable to find image '${ref}' locally`);
    const id = 'e5'.repeat(32);
    fs.writeFileSync(createdFile, JSON.stringify([...created(), id, ...(name ? [name] : [])]));
    out(`${id}\n`);
  }
  if (sub === 'cp') {
    const [src, dest] = argv.slice(1).filter((a) => !a.startsWith('-'));
    const [id, inside] = (src || '').split(/:(.*)/s);
    log('cp', { id, inside, dest });
    broken('cp');
    if (!created().includes(id)) fail(1, `Error: No such container: ${id}`);
    if (!/^\/usr\/share\/nginx\/html\/?(\.)?$/.test(inside || '')) fail(1, `Could not find the file ${inside} in container ${id}`);
    // docker cp's own rule: a missing DEST takes the contents, an existing one gets html/ inside it,
    // unless SRC ends in "/." .
    const destExists = fs.existsSync(dest);
    const into = !destExists || inside.endsWith('/.') ? dest : path.join(dest, 'html');
    for (const [rel, body] of Object.entries(sc.bundle)) {
      const file = path.join(into, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, body);
    }
    process.exit(0);
  }
  if (sub === 'rm') {
    const ids = argv.slice(1).filter((a) => !a.startsWith('-'));
    log('rm', { ids });
    const known = created();
    if (ids.some((id) => !known.includes(id))) fail(1, 'Error: No such container');
    fs.writeFileSync(createdFile, JSON.stringify(known.filter((id) => !ids.includes(id))));
    out(`${ids.join('\n')}\n`);
  }
  if (sub === 'compose' && argv.includes('config') && argv.includes('--images')) {
    // Decision 1's check, if the script runs it as well. Answered by the same rule as the real CLI;
    // the real CLI's answer is pinned by compose: C7.
    log('composeImages');
    const refs = [];
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === '-f' && fs.existsSync(argv[i + 1])) refs.push(...(fs.readFileSync(argv[i + 1], 'utf8').match(/ghcr\.io\/\S+@sha256:[0-9a-f]{64}/g) || []));
    }
    out(`${(refs.length > 0 ? refs : ['web', 'api', 'rules'].map(refOf)).join('\n')}\n`);
  }
  unknown();
}

// One directory of symlinks to the real PATH, minus anything that could reach a network or a daemon.
const TOOLS = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-tools-')));
process.on('exit', () => fs.rmSync(TOOLS, { recursive: true, force: true }));
const linked = new Set();
for (const dir of (process.env.PATH || '').split(path.delimiter)) {
  if (!path.isAbsolute(dir) || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
  for (const name of fs.readdirSync(dir)) {
    if (linked.has(name) || /^(docker.*|curl|wget|nc|ncat|netcat|telnet|socat|ssh|scp)$/.test(name)) continue;
    linked.add(name);
    fs.symlinkSync(path.join(dir, name), path.join(TOOLS, name));
  }
}

// --------------------------------------------------------------------------------------- scenario

const ADMIN_HTML = `<!doctype html><html><body><div id="root"></div><script src="${FIRST_CHUNK}"></script><script src="${SECOND_CHUNK}"></script></body></html>`;
const STUDENT_HTML = '<!doctype html><html><body><div id="root"></div><script src="/static/js/main.student.js"></script></body></html>';

function healthy() {
  return {
    tag: TAG,
    proxy: '127.0.0.1:18088',
    proxyDown: false,
    http: {
      '/admin/': { status: 200, type: HTML, body: ADMIN_HTML },
      // SECOND_CHUNK has no route: a script that reads the last chunk rather than the first gets a 404.
      [FIRST_CHUNK]: { status: 200, type: JS, body: 'console.log("gc");' },
      '/': { status: 200, type: HTML, body: STUDENT_HTML },
      '/api/v1.2/assignment-student/201': { status: 200, type: JSON_TYPE, body: '[{"id":201}]' },
      '/rules/healthz': { status: 200, type: JSON_TYPE, body: '{"ok":true}' },
      '/rules/word-info?spelling=Kind': { status: 200, type: JSON_TYPE, body: '{"pos":"Noun"}' },
      '/rules/translate?text=Hallo': { status: 200, type: JSON_TYPE, body: '{"translation":null,"error":"no_key"}' },
    },
    direct: { 3002: { exit: 7 }, 8000: { exit: 7 }, 8080: { exit: 7 } },
    containers: {
      web: { id: ID_OF.web, bindings: {} },
      api: { id: ID_OF.api, bindings: {} },
      rules: { id: ID_OF.rules, bindings: {} },
    },
    imageUser: { web: 'nginx', api: 'node', rules: 'gcrules' },
    wget: { stderr: WGET_401, exit: 1 },
    top: `${TOP_HEADER}${UVICORN}`,
    k13: { api: 0, rules: 0 },
    k14: { exit: 1, stderr: 'rules.settings.SettingsError: CORS_ORIGINS must be set (explicitly empty) when RULES_ENV=production\n' },
    bundle: {
      'index.html': STUDENT_HTML,
      'static/js/main.student.js': 'console.log("student");',
      'admin/index.html': ADMIN_HTML,
      'admin/static/js/2.first.chunk.js': 'console.log("gc");',
    },
    fail: {},
  };
}

// Build a scenario by mutating a healthy one.
const scene = (mutate) => {
  const s = healthy();
  if (mutate) mutate(s);
  return s;
};

// The chosen failure of each check. Everything else about the stack is healthy.

const FAILURES = {
  K1: (s) => { s.http['/admin/'].status = 500; },
  K2: (s) => { Object.assign(s.http[FIRST_CHUNK], { type: HTML, body: '<!doctype html><html><div id="root"></div></html>' }); },
  K3: (s) => { s.http['/'].body = '<!doctype html><html><body>Welcome to nginx</body></html>'; },
  K4: (s) => { Object.assign(s.http['/api/v1.2/assignment-student/201'], { status: 500, body: '{"MSG":"boom"}' }); },
  K5: (s) => { s.http['/rules/healthz'].body = '{"ok":false}'; },
  K6: (s) => { s.http['/rules/word-info?spelling=Kind'].status = 503; },
  K7: (s) => { Object.assign(s.http['/rules/translate?text=Hallo'], { status: 401, body: '{"detail":"identity required"}' }); },
  K8: (s) => { s.direct[3002] = { status: 200, type: JSON_TYPE, body: '[]' }; },
  K9: (s) => { s.containers.mysql = { id: ID_OF.mysql, bindings: {} }; },
  // AUTH_MODE didn't take effect, and a naive search for 401 would find one in the headers.
  K10: (s) => { s.wget = { stderr: `${wgetStatus('200 OK')}  Content-Length: 401\nsaving to '/dev/null'\n`, exit: 0 }; },
  K11: (s) => { s.imageUser.rules = 'root'; },
  K12: (s) => { s.top = `${TOP_HEADER}${UVICORN}${UVICORN}`; },
  K13: (s) => { s.k13.rules = 1; },
  K14: (s) => { s.k14 = { exit: 0, stderr: '' }; },
  K15: (s) => { s.bundle['admin/static/js/2.first.chunk.js'] = `var api="http://${FORBIDDEN_IN_BUNDLE}";`; },
};

const K1_DEPENDENT = ['K2']; // K2 reads K1's HTML, so it may fail with it.

// ------------------------------------------------------------------------------------------ runner

function logOf(root, name) {
  const file = path.join(root, name);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
}

function runSmoke(t, scenario, { env = {}, unset = [], calls = true } = {}) {
  assert.ok(fs.existsSync(SMOKE), 'deploy/smoke.sh must exist (D4 creates it)');
  for (const tool of ['jq', 'grep', 'bash']) {
    assert.ok(fs.existsSync(path.join(TOOLS, tool)), `${tool} is required by deploy/smoke.sh and its tests, and is not on PATH`);
  }
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-test-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(bin, { mode: 0o700 });
  fs.mkdirSync(tmp, { mode: 0o700 });
  fs.writeFileSync(path.join(bin, 'curl'), `#!${process.execPath}\n(${curlMain.toString()})();\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'docker'), `#!${process.execPath}\n(${dockerMain.toString()})();\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(root, 'scenario.json'), JSON.stringify(scenario));

  const fullEnv = {
    PATH: `${bin}${path.delimiter}${TOOLS}`,
    HOME: root,
    TMPDIR: tmp,
    GC_TAG: scenario.tag,
    SMOKE_BASE_URL: BASE_URL,
    DOCKER_HOST: `unix://${path.join(root, 'no-daemon.sock')}`,
    ...env,
  };
  for (const name of unset) delete fullEnv[name];

  const r = spawnSync(SMOKE, [], {
    cwd: REPO,
    encoding: 'utf8',
    timeout: 60000,
    killSignal: 'SIGKILL',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: fullEnv,
  });
  assert.equal(r.error, undefined, `could not run deploy/smoke.sh, or it hung: ${r.error}\n${r.stdout}${r.stderr}`);
  assert.equal(r.signal, null, `deploy/smoke.sh was killed by ${r.signal}`);

  const curl = logOf(root, 'curl.log');
  const docker = logOf(root, 'docker.log');
  const output = `${r.stdout}${r.stderr}`;
  assert.deepEqual(docker.filter((c) => c.kind === 'unknown').map((c) => c.argv), [], `docker call outside the plan's table\n${output}`);
  assert.deepEqual(curl.filter((c) => c.kind === 'unexpected').map((c) => c.argv), [], `curl to something other than the proxy or a checked port\n${output}`);
  if (calls) {
    // If a stub saw nothing, the script reached something else or checked nothing.
    assert.ok(curl.length > 0, `the curl stub was never called\n${output}`);
    assert.ok(docker.length > 0, `the docker stub was never called\n${output}`);
  }
  return { status: r.status, output, curl, docker };
}

// Every id exactly once, and a summary that matches the lines.
function results(run) {
  const lines = run.output.split('\n');
  const ok = lines.flatMap((l) => (/^smoke: ok (K\d+)$/.exec(l) || []).slice(1));
  const fail = lines.flatMap((l) => (/^smoke: FAIL (K\d+) +\S/.exec(l) || []).slice(1));
  assert.deepEqual([...ok, ...fail].sort(), [...IDS].sort(), `each of K1 to K15 needs exactly one result line\n${run.output}`);
  const summaries = lines.filter((l) => l.startsWith('smoke: passed='));
  assert.equal(summaries.length, 1, `one summary line\n${run.output}`);
  const smokeLines = lines.filter((l) => l.startsWith('smoke: '));
  assert.equal(smokeLines.at(-1), summaries[0], 'the summary comes last');
  assert.equal(summaries[0], `smoke: passed=${ok.length} failed=${fail.length}`);
  return { ok, fail };
}

// `id`s must FAIL with exit 1; `may` may fail too, because they depend on it; all the rest must be ok.
function assertFails(run, ids, may = []) {
  const { ok, fail } = results(run);
  assert.equal(run.status, 1, `exit status\n${run.output}`);
  for (const id of ids) assert.ok(fail.includes(id), `${id} must be named FAIL\n${run.output}`);
  const expectedOk = IDS.filter((id) => !ids.includes(id) && !may.includes(id));
  for (const id of expectedOk) assert.ok(ok.includes(id), `${id} must still run and pass\n${run.output}`);
}

function assertAllOk(run) {
  const { ok, fail } = results(run);
  assert.deepEqual(fail, [], `nothing should fail\n${run.output}`);
  assert.equal(ok.length, 15);
  assert.equal(run.status, 0, `exit status\n${run.output}`);
  assert.match(run.output, /^smoke: passed=15 failed=0$/m);
}

const proxied = (run) => run.curl.filter((c) => c.kind === 'proxy').map((c) => c.target);
const direct = (run) => run.curl.filter((c) => c.kind === 'direct').map((c) => c.port);
const dockerCalls = (run, kind) => run.docker.filter((c) => c.kind === kind);

// ------------------------------------------------------------------------------------------- SM1

test('smoke: SM1 a healthy stack: exit 0 and passed=15, having made every check', (t) => {
  const run = runSmoke(t, healthy());
  assertAllOk(run);

  for (const target of Object.keys(healthy().http)) {
    assert.ok(proxied(run).includes(target), `no request for ${target} through the proxy`);
  }
  assert.ok(!proxied(run).includes(SECOND_CHUNK), 'K2 reads the first chunk in the HTML');
  assert.deepEqual([...new Set(direct(run))].sort(), ['3002', '8000', '8080'], 'K8 checks all three ports on 127.0.0.1');
  for (const call of run.curl) {
    assert.deepEqual(call.headers.filter((h) => /remote|authorization|cookie/i.test(h)), [],
      'the proxy sets the identity: a script that sends its own would hide a broken proxy');
  }

  const ps = dockerCalls(run, 'ps').map((c) => c.service);
  for (const service of [...SERVICES, 'mysql']) assert.ok(ps.includes(service), `no docker ps for ${service}`);

  const bindings = dockerCalls(run, 'inspect').filter((c) => /PortBindings/.test(c.format || '') || c.format === null);
  for (const svc of SERVICES) {
    assert.ok(bindings.some((c) => c.targets.includes(ID_OF[svc])), `K8 must inspect ${svc}'s PortBindings, on the container`);
  }

  const [exec, ...moreExec] = dockerCalls(run, 'exec');
  assert.ok(exec, 'K10 must docker exec');
  assert.deepEqual(moreExec, []);
  assert.equal(exec.target, ID_OF.web, 'K10 runs from inside the web container');
  assert.equal(exec.command[0], 'wget');
  assert.ok(exec.command.includes('-S'), 'K10 needs wget -S to see the status line');
  assert.ok(exec.command.includes('http://api:3002/course'), 'K10: the exact URL');
  assert.deepEqual(exec.command.filter((a) => /header|remote/i.test(a)), [], 'K10 sends no identity');

  assert.deepEqual(dockerCalls(run, 'top').map((c) => c.target), [ID_OF.rules], 'K12 looks at rules');

  const k13 = dockerCalls(run, 'run').filter((c) => c.purpose === 'K13');
  assert.deepEqual(k13.map((c) => c.svc).sort(), ['api', 'rules'], 'K13 runs on api and rules');
  const k14 = dockerCalls(run, 'run').filter((c) => c.purpose === 'K14');
  assert.deepEqual(k14.map((c) => c.svc), ['rules'], 'K14 runs once, on rules');
  for (const call of [...k13, ...k14]) {
    assert.ok(call.flags.includes('--rm'), `${call.purpose} needs --rm`);
    assert.equal(call.parent, 'timeout', `${call.purpose} needs a timeout, so a hung start fails instead of blocking`);
  }

  const [created] = dockerCalls(run, 'create');
  assert.ok(created, 'K15 must docker create');
  const [copy] = dockerCalls(run, 'cp');
  assert.ok(copy, 'K15 must docker cp');
  const removed = dockerCalls(run, 'rm').flatMap((c) => c.ids);
  assert.ok(removed.includes(copy.id), 'K15 must docker rm what it created');
});

test('smoke: SM1b with SMOKE_BASE_URL unset the base is http://127.0.0.1:8088', (t) => {
  const run = runSmoke(t, scene((s) => { s.proxy = '127.0.0.1:8088'; }), { unset: ['SMOKE_BASE_URL'] });
  assertAllOk(run);
});

test('smoke: SM1c response bodies never reach the output, healthy or failing', (t) => {
  const tagBodies = (s) => {
    for (const entry of Object.values(s.http)) {
      entry.body = entry.type === JSON_TYPE ? entry.body.replace(/^(\[\{|\{)/, `$1"note":"${CANARY}",`) : `${entry.body}<!-- ${CANARY} -->`;
    }
    s.wget.stderr += `  Set-Cookie: ${CANARY}\n`;
    s.top += `gcrules 13 12 0 12:00 ? 00:00:00 sleep ${CANARY}\n`;
    s.k14.stderr += `${CANARY}\n`;
  };
  const clean = runSmoke(t, scene(tagBodies));
  assertAllOk(clean);
  assert.ok(!clean.output.includes(CANARY), `a body or a command's output was logged\n${clean.output}`);

  const failing = runSmoke(t, scene((s) => {
    for (const id of IDS) FAILURES[id](s);
    tagBodies(s);
  }));
  assert.equal(failing.status, 1);
  assert.ok(!failing.output.includes(CANARY), `a failure logged a body or a command's output\n${failing.output}`);

  // Status 200 with the wrong content: these fail on a later branch, the one that has read the body.
  const wrongContent = runSmoke(t, scene((s) => {
    s.http['/admin/'].body = `<html><script src="${FIRST_CHUNK}"></script></html>`;
    FAILURES.K2(s);
    FAILURES.K3(s);
    s.http['/api/v1.2/assignment-student/201'].body = '{"MSG":"nope"}';
    FAILURES.K5(s);
    s.http['/rules/translate?text=Hallo'].body = '{"translation":"Hello"}';
    tagBodies(s);
  }));
  assertFails(wrongContent, ['K1', 'K3', 'K4', 'K5', 'K7'], ['K2']);
  assert.ok(!wrongContent.output.includes(CANARY), `a failure logged a response body\n${wrongContent.output}`);
});

test('smoke: SM1d a run against a wrong GC_TAG finds no images, so the tag really is used', (t) => {
  // The stack answers, but the images only exist under another tag.
  const run = runSmoke(t, healthy(), { env: { GC_TAG: 'sha-' + 'f'.repeat(40) } });
  assertFails(run, ['K13', 'K14', 'K15'], ['K8', 'K10', 'K11', 'K12']);
});

// ------------------------------------------------------------------------------------------- SM2

for (const id of IDS) {
  test(`smoke: SM2 ${id} failing: exit 1, ${id} named FAIL, every other check still runs`, (t) => {
    const run = runSmoke(t, scene(FAILURES[id]));
    assertFails(run, [id], id === 'K1' ? K1_DEPENDENT : []);
  });
}

test('smoke: SM2b the proxy being down fails K1 to K7, and the docker checks still run', (t) => {
  const run = runSmoke(t, scene((s) => { s.proxyDown = true; }));
  assertFails(run, ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7']);
});

test('smoke: SM2c docker being broken fails K8 to K15: no check passes on an error', (t) => {
  const run = runSmoke(t, scene((s) => {
    s.fail = { ps: 1, inspect: 1, top: 1, exec: 1, run: 125, create: 125 };
  }));
  assertFails(run, ['K8', 'K9', 'K10', 'K11', 'K12', 'K13', 'K14', 'K15']);
});

// [id, label, mutate, may]: each is one way for that check to pass by accident.
const VARIANTS = [
  ['K1', '200 without id="root"', (s) => { s.http['/admin/'].body = `<html><script src="${FIRST_CHUNK}"></script></html>`; }, K1_DEPENDENT],
  ['K1', 'curl timed out', (s) => { s.http['/admin/'] = { exit: 28 }; }, K1_DEPENDENT],
  ['K2', 'the first chunk is a 404', (s) => { s.http[FIRST_CHUNK] = { status: 404, type: 'text/plain', body: 'no' }; }],
  ['K2', 'the HTML names no admin chunk', (s) => { s.http['/admin/'].body = '<!doctype html><html><div id="root"></div></html>'; }],
  ['K3', '500 with the app HTML', (s) => { s.http['/'].status = 500; }],
  ['K5', '503 even though ok is true', (s) => { s.http['/rules/healthz'].status = 503; }],
  ['K5', 'ok is the string "true"', (s) => { s.http['/rules/healthz'].body = '{"ok":"true"}'; }],
  ['K5', 'not JSON', (s) => { s.http['/rules/healthz'].body = '<html>ok</html>'; }],
  ['K6', 'curl timed out', (s) => { s.http['/rules/word-info?spelling=Kind'] = { exit: 28 }; }],
  ['K9', 'docker ps failed: no output proves nothing', (s) => { s.fail['ps:mysql'] = 1; }],
  ['K10', '403 rather than 401', (s) => { s.wget = { stderr: `${wgetStatus('403 Forbidden')}\nwget: server returned error: HTTP/1.1 403 Forbidden\n`, exit: 1 }; }],
  ['K10', 'wget exits 1 on a bad address, with no status line', (s) => { s.wget = { stderr: "wget: bad address 'api:3002'\n", exit: 1 }; }],
  ['K10', 'wget exits 1 on a refused connection', (s) => { s.wget = { stderr: `${WGET_CONNECT}wget: can't connect to remote host (172.18.0.3): Connection refused\n`, exit: 1 }; }],
  ['K10', 'docker exec itself fails', (s) => { s.fail.exec = 126; }],
  ['K10', '502, with a 401 only in a header', (s) => { s.wget = { stderr: `${wgetStatus('502 Bad Gateway')}  X-Upstream-Status: 401\n\nwget: server returned error: HTTP/1.1 502 Bad Gateway\n`, exit: 1 }; }],
  ['K11', 'web runs as root', (s) => { s.imageUser.web = 'root'; }],
  ['K11', 'api has no USER at all', (s) => { s.imageUser.api = ''; }],
  ['K11', 'rules as uid 0', (s) => { s.imageUser.rules = '0'; }],
  ['K11', 'web as root:root', (s) => { s.imageUser.web = 'root:root'; }],
  ['K12', 'no uvicorn running', (s) => { s.top = `${TOP_HEADER}gcrules 12 1 0 12:00 ? 00:00:03 python other.py\n`; }],
  ['K12', 'three uvicorns', (s) => { s.top = `${TOP_HEADER}${UVICORN}${UVICORN}${UVICORN}`; }],
  ['K12', 'docker top failed', (s) => { s.fail.top = 1; }],
  ['K13', '.env in the api image', (s) => { s.k13.api = 1; }],
  ['K13', 'docker could not start rules', (s) => { s.k13.rules = 125; }],
  ['K13', 'the api check timed out', (s) => { s.k13.api = 124; }],
  ['K14', 'docker failed to run it (125): that is not a refusal', (s) => { s.k14 = { exit: 125, stderr: 'docker: Error response from daemon\n' }; }],
  ['K14', 'the timeout expired (124): it started, so it did not refuse', (s) => { s.k14 = { exit: 124, stderr: '' }; }],
  ['K14', 'killed (137): that is not a refusal', (s) => { s.k14 = { exit: 137, stderr: '' }; }],
  ['K14', 'the command was not found (127)', (s) => { s.k14 = { exit: 127, stderr: 'sh: uvicorn: not found\n' }; }],
  ['K15', 'a forbidden string in the student bundle', (s) => { s.bundle['static/js/main.student.js'] = `var u="${FORBIDDEN_IN_BUNDLE}";`; }],
  ['K15', 'no admin/index.html: the check must be told both directories', (s) => { delete s.bundle['admin/index.html']; }],
  ['K15', 'docker cp failed', (s) => { s.fail.cp = 1; }],
];

for (const [id, label, mutate, may] of VARIANTS) {
  test(`smoke: SM2d ${id} fails when ${label}`, (t) => {
    assertFails(runSmoke(t, scene(mutate)), [id], may);
  });
}

test('smoke: SM2e K13 and K14 pass only with the exact command, and K14 only with CORS_ORIGINS unset', (t) => {
  const run = runSmoke(t, healthy());
  const k14 = dockerCalls(run, 'run').find((c) => c.purpose === 'K14');
  assert.ok(k14, 'no K14 docker run');
  assert.ok(k14.flags.includes('RULES_ENV=production') || k14.flags.includes('--env=RULES_ENV=production'));
  assert.deepEqual(k14.flags.filter((a) => /CORS_ORIGINS|env-file/.test(a)), [], 'CORS_ORIGINS stays unset');
  for (const call of dockerCalls(run, 'run').filter((c) => c.purpose === 'K13')) {
    assert.deepEqual(call.after, ['-c', 'test ! -e .env']);
    assert.equal(call.entry, 'sh');
  }
});

test('smoke: SM2f K15 removes its container on the way out, whether the check passed or not', (t) => {
  for (const mutate of [FAILURES.K15, (s) => { s.fail.cp = 1; }, null]) {
    const run = runSmoke(t, scene(mutate));
    assert.equal(dockerCalls(run, 'create').length, 1);
    const removed = dockerCalls(run, 'rm').flatMap((c) => c.ids);
    assert.ok(removed.length > 0, `K15 must docker rm its container\n${run.output}`);
  }
});

for (const [missing, ids] of [['web', ['K8', 'K10']], ['api', ['K8']], ['rules', ['K8', 'K12']]]) {
  test(`smoke: SM2g no ${missing} container fails ${ids.join(' and ')}: an absent container proves nothing`, (t) => {
    const run = runSmoke(t, scene((s) => { delete s.containers[missing]; }));
    // K11 reads the images, or the containers if the script prefers; either is fine here.
    assertFails(run, ids, ['K11']);
  });
}

// ------------------------------------------------------------------------------------------- SM3

const K4_PATH = '/api/v1.2/assignment-student/201';
for (const [label, entry] of [
  ['[]', { body: '[]' }],
  ['{}', { body: '{}' }],
  ['a non-empty object: jq length alone would pass it', { body: '{"MSG":"nope"}' }],
  ['a string: jq length alone would pass it', { body: '"abc"' }],
  ['null', { body: 'null' }],
  ['not JSON', { body: '<html>nginx</html>' }],
  ['a good array under status 500', { status: 500, body: '[{"id":201}]' }],
  ['a curl failure', { exit: 7 }],
]) {
  test(`smoke: SM3 K4 fails on ${label}`, (t) => {
    const run = runSmoke(t, scene((s) => {
      s.http[K4_PATH] = entry.exit ? entry : { status: entry.status || 200, type: JSON_TYPE, body: entry.body };
    }));
    assertFails(run, ['K4']);
  });
}

// ------------------------------------------------------------------------------------------- SM4

const K7_PATH = '/rules/translate?text=Hallo';
for (const [label, entry] of [
  ['a real translation: the production keys reached CI', { status: 200, body: '{"translation":"Hello"}' }],
  ['another error', { status: 200, body: '{"error":"upstream"}' }],
  ['no_key under status 401', { status: 401, body: '{"error":"no_key"}' }],
  ['status 429', { status: 429, body: '{"error":"rate_limited"}' }],
  ['no_key only as a substring', { status: 200, body: '{"translation":"no_key"}' }],
]) {
  test(`smoke: SM4 K7 fails on ${label}`, (t) => {
    const run = runSmoke(t, scene((s) => { s.http[K7_PATH] = { type: JSON_TYPE, ...entry }; }));
    assertFails(run, ['K7']);
  });
}

// ------------------------------------------------------------------------------------------- SM5

const PORTS = [3002, 8000, 8080];
for (const port of PORTS) {
  test(`smoke: SM5a K8 fails when ${port} answers 200`, (t) => {
    const run = runSmoke(t, scene((s) => { s.direct[port] = { status: 200, type: JSON_TYPE, body: '{}' }; }));
    assertFails(run, ['K8']);
  });
}

// api answers every direct request with 401 or 404, which `curl -f` turns into exit 22.
for (const status of [401, 404]) {
  test(`smoke: SM5b K8 fails when 3002 answers ${status}: an answer is an answer`, (t) => {
    const run = runSmoke(t, scene((s) => { s.direct[3002] = { status, type: JSON_TYPE, body: '{"MSG":"no"}' }; }));
    assertFails(run, ['K8']);
  });
}

// Only exit 7 is "refused". Each of these is a curl that errored for another reason.
for (const [code, meaning] of [
  [52, 'empty reply: something is listening'],
  [56, 'connection reset: something is listening'],
  [28, 'timed out: not refused'],
  [2, 'curl was called wrongly'],
]) {
  test(`smoke: SM5c K8 fails when curl to 3002 exits ${code} (${meaning})`, (t) => {
    const run = runSmoke(t, scene((s) => { s.direct[3002] = { exit: code }; }));
    assertFails(run, ['K8']);
  });
}

// curl is refused everywhere, so only PortBindings can catch these: published on another host port.
for (const svc of SERVICES) {
  test(`smoke: SM5d K8 fails when ${svc}'s PortBindings isn't empty, even with every port refusing`, (t) => {
    const run = runSmoke(t, scene((s) => {
      s.containers[svc].bindings = { '9999/tcp': [{ HostIp: '127.0.0.1', HostPort: '19999' }] };
    }));
    assertFails(run, ['K8']);
    assert.deepEqual([...new Set(direct(run))].sort(), ['3002', '8000', '8080'], 'the curl half must still run');
  });
}

test('smoke: SM5e K8 passes when PortBindings is null, which also means empty', (t) => {
  const run = runSmoke(t, scene((s) => {
    for (const svc of SERVICES) s.containers[svc].bindings = null;
  }));
  assertAllOk(run);
});

test('smoke: SM5f K8 fails when docker inspect fails: an empty answer is not an empty PortBindings', (t) => {
  const run = runSmoke(t, scene((s) => { s.fail.inspect = 1; }));
  assertFails(run, ['K8'], ['K11']);
});

// ------------------------------------------------------------------------------------------- SM6

for (const [label, options] of [
  ['unset', { unset: ['GC_TAG'], calls: false }],
  ['empty', { env: { GC_TAG: '' }, calls: false }],
]) {
  test(`smoke: SM6 GC_TAG ${label}: exit 2, before any check runs`, (t) => {
    const run = runSmoke(t, healthy(), options);
    assert.equal(run.status, 2, `exit status\n${run.output}`);
    assert.match(run.output, /GC_TAG/, 'say what is missing');
    assert.deepEqual(run.curl, [], 'no curl call');
    assert.deepEqual(run.docker, [], 'no docker call');
  });
}

// ------------------------------------------------------------------------------------------- SM7

test('smoke: SM7 static: executable, bash, keeps going, no all-interfaces bind, no production host', () => {
  assert.ok(fs.existsSync(SMOKE), 'deploy/smoke.sh must exist (D4 creates it)');
  assert.notEqual(fs.statSync(SMOKE).mode & 0o111, 0, 'deploy/smoke.sh must be executable');
  const text = fs.readFileSync(SMOKE, 'utf8');
  assert.match(text.split('\n')[0], /^#!.*\bbash\b/, 'a bash shebang');
  assert.ok(!text.includes(ALL_INTERFACES), 'no all-interfaces address');
  assert.ok(!text.includes(PRODUCTION_HOST), 'no reference to the production hostname');
  assert.doesNotMatch(text, /grammarcruncher/i, 'no reference to the production hostname');

  const code = text.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(code, /^\s*set -uo pipefail\s*$/m, 'set -uo pipefail');
  assert.doesNotMatch(code, /^\s*set\s+-[a-z]*e/m, 'set -e would stop at the first failed check');

  // Absolute paths or `command -p` would reach the real tools past the stubs.
  assert.doesNotMatch(code, /(^|[\s"'`(=;|&])(\/[\w.-]+)+\/(curl|docker)\b/m, 'no absolute path to curl or docker');
  assert.doesNotMatch(code, /\bcommand\s+-p\b|\benv\s+-i\b/, 'nothing that resets PATH');
});
