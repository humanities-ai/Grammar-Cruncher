"use strict";

// Helpers for test/db and test/differential, which scripts/test-db.sh runs (plan.md, "The seam"). No
// script runs this directory by itself: the name doesn't end .test.js and test/support isn't a test path.
//
// Nothing here skips. A missing variable throws, so a run without a database fails loudly.
//
//   await freshDatabase({ collation })  a new gc_t_<random> database, created through TEST_DB_ADMIN_URL,
//                       with DATABASE_URL's user (gc_api) granted design.md's exact privilege list on it.
//                       Returns { name, url, user, connect(), admin(), drop() }:
//                         url        DATABASE_URL pointed at this database, so as gc_api
//                         connect()  a mysql2/promise connection as gc_api
//                         admin()    a mysql2/promise connection as root, on this database
//                         drop()     drops it; safe to call twice
//   adminConnection()    a root connection on no particular database
//   requireDbEnv(names)  throws, naming what's missing, unless those variables are set
//   startApi, runMigrate, request, waitForHealth, waitForExit, freePort: spawn and talk to gc-api

const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const mysql = require("mysql2/promise");

const API_ROOT = path.join(__dirname, "..", "..");
const DB_VARIABLES = ["DATABASE_URL", "TEST_DB_ADMIN_URL"];
// design.md, "Production actions", action 1, word for word.
const GRANT_LIST = ["SELECT", "INSERT", "UPDATE", "DELETE", "CREATE", "ALTER", "DROP", "INDEX", "REFERENCES"];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function requireDbEnv(names = DB_VARIABLES) {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`${missing.join(" and ")} not set. These tests need a real MySQL and never skip: run scripts/test-db.sh.`);
  }
}

// mysql2 options from a URL, including the charset the app uses, so what a test sees matches it.
function connectionOptions(url, database) {
  const parsed = new URL(url);
  const options = {
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    charset: "utf8mb4",
  };
  const name = database === undefined ? parsed.pathname.slice(1) : database;
  if (name) options.database = name;
  return options;
}

// A root connection on no particular database, for what outlives one: users, global settings.
function adminConnection() {
  requireDbEnv();
  return mysql.createConnection(connectionOptions(process.env.TEST_DB_ADMIN_URL, null));
}

async function freshDatabase({ collation = "utf8mb4_0900_bin" } = {}) {
  requireDbEnv();
  if (!/^[a-z0-9_]+$/.test(collation)) throw new Error("freshDatabase: not a collation name");
  const name = `gc_t_${crypto.randomBytes(8).toString("hex")}`;
  const user = decodeURIComponent(new URL(process.env.DATABASE_URL).username);

  const root = await mysql.createConnection(connectionOptions(process.env.TEST_DB_ADMIN_URL, null));
  try {
    await root.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE ${collation}`);
    await root.query(`GRANT ${GRANT_LIST.join(", ")} ON \`${name}\`.* TO ?@'%'`, [user]);
  } finally {
    await root.end();
  }

  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${name}`;
  let dropped = false;
  return {
    name,
    url: url.href,
    user,
    connect: () => mysql.createConnection(connectionOptions(url.href)),
    admin: () => mysql.createConnection(connectionOptions(process.env.TEST_DB_ADMIN_URL, name)),
    async drop() {
      if (dropped) return;
      dropped = true;
      const conn = await mysql.createConnection(connectionOptions(process.env.TEST_DB_ADMIN_URL, null));
      try {
        await conn.query(`DROP DATABASE IF EXISTS \`${name}\``);
      } finally {
        await conn.end();
      }
    },
  };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

// A spawned process's environment: explicit, nothing inherited, so the admin URL never reaches gc-api.
function apiEnv(extra) {
  const env = { NODE_ENV: "test", HOST: "127.0.0.1", ...extra };
  for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key];
  return env;
}

function watch(child) {
  const output = { out: "", err: "" };
  child.stdout.on("data", (part) => (output.out += part));
  child.stderr.on("data", (part) => (output.err += part));
  const exited = new Promise((resolve) => child.once("close", (code, signal) => resolve({ code, signal, ...output })));
  return { child, output, exited };
}

// Starts `node src/server.js` on a free port. t.after stops it. `api.alive()` is false once it has exited.
async function startApi(t, env) {
  const port = await freePort();
  const watched = watch(
    spawn(process.execPath, ["src/server.js"], {
      cwd: API_ROOT,
      env: apiEnv({ PORT: String(port), ...env }),
      stdio: ["ignore", "pipe", "pipe"],
    })
  );
  let gone = false;
  watched.exited.then(() => (gone = true));
  const stop = async () => {
    if (!gone) watched.child.kill("SIGKILL");
    await watched.exited;
  };
  t.after(stop);
  return { ...watched, port, stop, alive: () => !gone };
}

// Runs `node bin/migrate.js` to its end. Killed, and reported by signal, after limitMs.
async function runMigrate(env, limitMs = 90000) {
  const watched = watch(
    spawn(process.execPath, ["bin/migrate.js"], { cwd: API_ROOT, env: apiEnv(env), stdio: ["ignore", "pipe", "pipe"] })
  );
  const timer = setTimeout(() => watched.child.kill("SIGKILL"), limitMs);
  const result = await watched.exited;
  clearTimeout(timer);
  return result;
}

function request(port, method, target, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: target, headers, agent: false, timeout: 5000 }, (res) => {
      const parts = [];
      res.on("data", (part) => parts.push(part));
      res.on("end", () => {
        const text = Buffer.concat(parts).toString("utf8");
        let json;
        try {
          json = JSON.parse(text);
        } catch (e) {
          json = undefined;
        }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on("timeout", () => req.destroy(new Error(`${method} ${target}: no answer within 5 s`)));
    req.on("error", reject);
    req.end(body);
  });
}

// Polls /healthz until it answers with this status, or fails saying what it last saw.
async function waitForHealth(api, status, limitMs) {
  const deadline = Date.now() + limitMs;
  let last = "no answer";
  while (Date.now() < deadline) {
    if (!api.alive()) throw new Error(`gc-api exited while waiting for healthz ${status}: ${api.output.err}`);
    try {
      const res = await request(api.port, "GET", "/healthz");
      if (res.status === status) return res;
      last = `${res.status} ${res.text}`;
    } catch (err) {
      last = err.code || err.message;
    }
    await sleep(100);
  }
  throw new Error(`healthz wasn't ${status} within ${limitMs} ms; last saw: ${last}\n${api.output.err}`);
}

function waitForExit(api, limitMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`gc-api still running after ${limitMs} ms\n${api.output.err}`)), limitMs);
    api.exited.then((result) => {
      clearTimeout(timer);
      resolve(result);
    });
  });
}

module.exports = {
  API_ROOT,
  GRANT_LIST,
  adminConnection,
  apiEnv,
  connectionOptions,
  freePort,
  freshDatabase,
  request,
  requireDbEnv,
  runMigrate,
  sleep,
  startApi,
  waitForExit,
  waitForHealth,
};
