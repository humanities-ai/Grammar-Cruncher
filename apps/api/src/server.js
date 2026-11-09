"use strict";

// HTTP plumbing (plan.md "The seam"; R2, R7, R17, R18, P2, P11, P21, P22, P23). createServer returns an
// unstarted node:http Server. Order: preflight (listed origin only, answered before anything else), auth,
// state, body, route. One JSON log line per response. main() runs only as `node src/server.js`.
// GET /healthz (R24) is answered here from the `health` option, which main() takes from db.js.

const http = require("node:http");
const { HttpError, toResponse, safeCode } = require("./errors");
const { loadAuthConfig, authorize, locate } = require("./auth");
const db = require("./db");

const BODY_LIMIT = 5000000;
const JSON_TYPE = "application/json; charset=utf-8";
const ROUTED = new Set(["GET", "POST", "PUT", "DELETE"]);
const WITH_BODY = new Set(["POST", "PUT"]);
// Read methods carry no identity in the log (R17).
const READS = new Set(["GET", "HEAD", "OPTIONS"]);
const CORS_METHODS = "GET, POST, PUT, DELETE";
const CORS_HEADERS = "Content-Type";

function send(res, status, body, { close = false } = {}) {
  if (res.headersSent || res.writableEnded) return;
  const payload = body === undefined ? "" : JSON.stringify(body);
  const headers = { "Content-Type": JSON_TYPE, "Content-Length": Buffer.byteLength(payload) };
  if (close) headers.Connection = "close";
  res.writeHead(status, headers);
  res.end(payload);
}

const fail = (res, status, MSG, opts) => send(res, status, { MSG }, opts);

// Resolves { body } or { tooLarge: true } or { aborted: true }. Collects Buffers and counts bytes.
function readBody(req) {
  return new Promise((resolve) => {
    const parts = [];
    let size = 0;
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      resolve(result);
    };
    req.on("data", (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > BODY_LIMIT) {
        parts.length = 0;
        finish({ tooLarge: true });
        req.resume();
        return;
      }
      parts.push(chunk);
    });
    req.on("end", () => finish({ buffer: Buffer.concat(parts) }));
    req.on("error", () => finish({ aborted: true }));
    req.on("close", () => finish({ aborted: true }));
  });
}

const asString = (value) => (typeof value === "string" ? value : null);

// The id the log may carry: the path's, never the body's or the query's. word/{pos}/{id} puts it third.
function pathId(where) {
  if (!where) return null;
  return (where.resource === "word" ? where.p3 : where.p2) || null;
}

function createdId(out) {
  if (out === null || typeof out !== "object" || Array.isArray(out)) return null;
  return typeof out.id === "string" || typeof out.id === "number" ? String(out.id) : null;
}

// cors is { origins: [exact strings] }. Absent or empty means none; `*` is not a wildcard.
function createServer({ route, auth, state, log, cors, health }) {
  const origins = new Set(
    cors && Array.isArray(cors.origins) ? cors.origins.filter((o) => typeof o === "string" && o !== "" && o !== "*") : []
  );

  const emit = (level, text) => {
    try {
      const fn = log && typeof log[level] === "function" ? log[level] : log;
      if (typeof fn === "function") fn.call(log, text);
    } catch (e) {
      // logging must never take a request down
    }
  };

  const logError = (req, err) => {
    const code = safeCode(err);
    emit("error", `${req.method} error code=${code || "none"}`);
  };

  // One line per response, at finish. Only these six fields; never a body, header value or query string.
  function writeLog(req, res, ctx) {
    const where = ctx.where;
    emit(
      "info",
      JSON.stringify({
        time: new Date().toISOString(),
        identity: READS.has(req.method) ? null : ctx.identity,
        method: req.method,
        resource: (where && where.resource) || null,
        id: req.method === "POST" ? ctx.created : pathId(where),
        status: res.statusCode,
      })
    );
  }

  async function handle(req, res) {
    // The same locate() that auth uses, so both judge one resource.
    const ctx = { identity: null, created: null, where: locate(req.url) };
    res.once("finish", () => writeLog(req, res, ctx));

    if (origins.size > 0) {
      const origin = asString(req.headers.origin);
      const listed = origin !== null && origins.has(origin);
      if (ROUTED.has(req.method)) {
        res.setHeader("Vary", "Origin");
        if (listed) res.setHeader("Access-Control-Allow-Origin", origin);
      } else if (req.method === "OPTIONS" && listed) {
        const asked = asString(req.headers["access-control-request-method"]);
        if (asked !== null && asked.trim() !== "") {
          // A preflight carries no identity and reaches nothing but this answer.
          res.writeHead(204, {
            Vary: "Origin",
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Methods": CORS_METHODS,
            "Access-Control-Allow-Headers": CORS_HEADERS,
            "Access-Control-Max-Age": "600",
          });
          return res.end();
        }
      }
    }

    if (!ctx.where) return fail(res, 400, "Bad request.");
    const { url, resource, p2, p3 } = ctx.where;

    try {
      const out = await auth(req);
      ctx.identity = out && typeof out.identity === "string" ? out.identity : null;
    } catch (err) {
      if (err && typeof err.identity === "string") ctx.identity = err.identity;
      return answerError(req, res, err);
    }

    // R24: GET /healthz needs no identity (auth let it through) and answers before the state gate, with
    // { ok: false } and not { MSG } when the database isn't ready. HEAD and POST never reach here: auth refused them.
    if (req.method === "GET" && resource === "healthz" && typeof health === "function") {
      const report = health();
      return send(res, report && report.ok === true ? 200 : 503, report && report.ok === true ? { ok: true, schema: report.schema } : { ok: false });
    }

    if (!ROUTED.has(req.method)) return fail(res, 405, `${req.method} not supported.`);
    if (state() !== "serving") return fail(res, 503, "The service is temporarily unavailable.");

    let body = {};
    if (WITH_BODY.has(req.method)) {
      const read = await readBody(req);
      if (read.aborted) return;
      if (read.tooLarge) {
        fail(res, 413, "Request body too large.", { close: true });
        // Stop waiting on a client that is still sending.
        const socket = req.socket;
        setTimeout(() => socket.destroy(), 1500).unref();
        return;
      }
      const text = read.buffer.toString("utf8");
      if (text.trim() !== "") {
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch (e) {
          return fail(res, 400, "Invalid JSON body.");
        }
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
          return fail(res, 400, "Body must be a JSON object.");
        }
        body = parsed;
      }
    }

    try {
      const out = await route(req.method, resource, p2, p3, url.searchParams, body);
      if (req.method === "POST") ctx.created = createdId(out);
      send(res, 200, out);
    } catch (err) {
      answerError(req, res, err);
    }
  }

  function answerError(req, res, err) {
    const { status, MSG } = toResponse(err);
    if (!(err instanceof HttpError)) logError(req, err);
    fail(res, status, MSG);
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      try {
        logError(req, err);
        fail(res, 500, toResponse(err).MSG);
      } catch (e) {
        // the socket is gone; nothing to answer
      }
    });
  });
}

// Settings come from the process environment only (P1). State and /healthz come from db.js (A3). The route
// is still a stub that answers 503 until A4 replaces it with the real router.
function main(settings = process.env) {
  let config;
  let port;
  const host = (settings.HOST || "").trim() || "127.0.0.1";
  try {
    config = loadAuthConfig(settings);
    const rawPort = (settings.PORT || "").trim();
    port = rawPort === "" ? 3002 : Number(rawPort);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("gc-api refuses to start: PORT is not a valid port.");
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = 1;
    return null;
  }
  const origins = (settings.CORS_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const log = {
    info: (line) => process.stdout.write(`${line}\n`),
    error: (line) => process.stderr.write(`${line}\n`),
  };
  const server = createServer({
    route: () => {
      throw new HttpError(503, "The service is temporarily unavailable.");
    }, // A3: the router
    auth: (req) => authorize(req, config),
    state: db.state,
    health: db.health,
    log,
    cors: { origins },
  });
  server.listen(port, host, () => process.stderr.write(`gc-api listening on ${host}:${port}\n`));
  // Starts at once, in the background: the server listens (and answers 503) while the database is away.
  db.start();
  return server;
}

if (require.main === module) main();

module.exports = { createServer, main, HttpError, BODY_LIMIT };
