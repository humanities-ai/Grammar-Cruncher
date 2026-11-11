"use strict";

// The mock backend and gc-api side by side, for test/differential (plan.md A8; R8, R22). Not a test file: no
// script runs test/support by itself.
//
//   startMock({ data, dir, port })  the real apps/admin/mock-backend/server.js on 127.0.0.1, per P3: `data` (the
//                         mock's own format, for example one makeSeed() object) is written to <dir>/data.json and
//                         the server is started with --data on that file and **no --reset**, so it loads exactly
//                         that. On a free port unless `port` is given. Resolves once it says it is listening;
//                         rejects (with its output) if it exits first. Returns { port, call, stop, alive, output }.
//                         The caller stops it: stop() is safe to call twice.
//   loadApi(url, snapshot, dir)    clears gc-api's database and imports `snapshot` with `node bin/import.js
//                         --replace`, as an operator would. Asserts exit 0.
//   seedSnapshot(seed, dir)        gc-api's own src/snapshot.js fromMockSeed(seed), run in a child process (src/
//                         requires db.js, which must not keep this process alive), so gc-api gets the SAME seed
//                         object as the mock (P3: seeding twice gives different start and due).
//   toMockData(snapshot)  a canonical snapshot (test/support/snapshots.js) in the mock's data.json format.
//   emptyMockData()       a mock dataset with nothing in it and no counters (the mock's `|| 1`).
//   EMPTY_SNAPSHOT        the same for gc-api.
//   httpCall(port)        (method, target, body) => { status, body, text } over plain HTTP.

const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { API_ROOT, apiEnv, freePort, request } = require("./db");

const REPO_ROOT = path.join(API_ROOT, "..", "..");
const MOCK_SERVER = path.join(REPO_ROOT, "apps", "admin", "mock-backend", "server.js");
const START_LIMIT_MS = 15000;
const TOOL_LIMIT_MS = 90000;
const FORMAT = "gc-snapshot/1";

const EMPTY_SNAPSHOT = Object.freeze({
  format: FORMAT,
  word: { words: [] },
  course: [],
  module: [],
  section: [],
  vocab: [],
  assignments: [],
  counters: {},
});

const emptyMockData = () => ({ words: [], courses: [], modules: [], sections: [], vocab: [], assignments: [], counters: {} });

function httpCall(port) {
  return async function call(method, target, body) {
    const options = {};
    if (body !== undefined) {
      options.body = JSON.stringify(body);
      options.headers = { "Content-Type": "application/json" };
    }
    const res = await request(port, method, target, options);
    return { status: res.status, body: res.json, text: res.text };
  };
}

async function startMock({ data, dir, port }) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "data.json");
  fs.writeFileSync(file, JSON.stringify(data));
  const listenOn = port || (await freePort());
  const child = spawn(process.execPath, [MOCK_SERVER, "--host", "127.0.0.1", "--port", String(listenOn), "--data", file], {
    cwd: dir,
    env: { PATH: process.env.PATH || "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const output = { out: "", err: "" };
  child.stdout.on("data", (part) => (output.out += part));
  child.stderr.on("data", (part) => (output.err += part));
  let gone = false;
  const exited = new Promise((resolve) => child.once("close", (code, signal) => {
    gone = true;
    resolve({ code, signal });
  }));

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`the mock backend didn't start within ${START_LIMIT_MS} ms:\n${output.out}${output.err}`));
    }, START_LIMIT_MS);
    const check = () => {
      if (/listening on http:\/\//.test(output.out)) {
        clearTimeout(timer);
        child.stdout.off("data", check);
        resolve();
      }
    };
    child.stdout.on("data", check);
    exited.then(({ code, signal }) => {
      clearTimeout(timer);
      reject(Object.assign(new Error(`the mock backend exited (${code === null ? signal : code}) before listening:\n${output.out}${output.err}`), { output }));
    });
  });

  // It loaded our file, not a fresh seed: P3 depends on that.
  assert.match(output.out, /\[mock-backend\] loaded data\.json/, `the mock must load the --data file, not reseed:\n${output.out}`);

  return {
    port: listenOn,
    file,
    output,
    call: httpCall(listenOn),
    alive: () => !gone,
    async stop() {
      if (!gone) child.kill("SIGKILL");
      await exited;
    },
  };
}

function runTool(args, env, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: API_ROOT, env: apiEnv(env), stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (part) => (out += part));
    child.stderr.on("data", (part) => (err += part));
    const timer = setTimeout(() => child.kill("SIGKILL"), TOOL_LIMIT_MS);
    child.once("error", reject);
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, out, err, label });
    });
  });
}

async function loadApi(url, snapshot, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "snapshot.json");
  fs.writeFileSync(file, JSON.stringify(snapshot));
  const res = await runTool(["bin/import.js", "--replace", file], { DATABASE_URL: url }, "import");
  assert.strictEqual(res.code, 0, `node bin/import.js --replace answered ${res.code === null ? res.signal : res.code}:\n${res.out}${res.err}`);
}

async function seedSnapshot(seed, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const input = path.join(dir, "seed.json");
  const output = path.join(dir, "seed-snapshot.json");
  fs.writeFileSync(input, JSON.stringify(seed));
  const code =
    'const fs = require("fs"); const s = require("./src/snapshot.js");' +
    "const seed = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));" +
    "fs.writeFileSync(process.argv[2], JSON.stringify(s.fromMockSeed(seed))); process.exit(0);";
  const res = await runTool(["-e", code, input, output], {}, "fromMockSeed");
  assert.strictEqual(res.code, 0, `src/snapshot.js fromMockSeed(seed) failed:\n${res.out}${res.err}`);
  return JSON.parse(fs.readFileSync(output, "utf8"));
}

// Canonical snapshot (each section as its GET returns it) to what the mock keeps in data.json.
function toMockData(snap) {
  const ref = (x) => (x ? x.id : null);
  return JSON.parse(
    JSON.stringify({
      words: snap.word.words,
      courses: snap.course.map((c) => ({ id: c.id, name: c.name })),
      modules: snap.module.map((m) => ({ id: m.id, name: m.name, courseid: m.courseid })),
      sections: snap.section.map((s) => ({ id: s.id, name: s.name, courseid: s.courseid })),
      vocab: snap.vocab.map((v) => ({
        id: v.id,
        name: v.name,
        moduleids: v.module.map((m) => m.id),
        nounlist: v.nounlist,
        verblist: v.verblist,
        modifierlist: v.modifierlist,
      })),
      assignments: snap.assignments.map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        grade: a.grade,
        published: a.published,
        start: a.start,
        due: a.due,
        moduleid: ref(a.module),
        sectionid: ref(a.section),
        vocabid: a.vocabid,
        recycle: a.recycle,
        recycleorder: a.recycleorder,
        recyclenoun: a.recyclenoun,
        recycleverb: a.recycleverb,
        recyclemodifier: a.recyclemodifier,
        directions: a.directions,
        passage: a.passage,
        position: a.position,
      })),
      counters: snap.counters || {},
    })
  );
}

module.exports = { EMPTY_SNAPSHOT, MOCK_SERVER, REPO_ROOT, emptyMockData, httpCall, loadApi, seedSnapshot, startMock, toMockData };
