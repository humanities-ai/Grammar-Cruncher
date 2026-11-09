"use strict";

// HTTP plumbing (plan.md "The seam"; R2, R7, P11, P21, P22). createServer returns an unstarted
// node:http Server. Order: auth, state, body, route. No CORS (A6), no healthz (A6), no main() (A6).

const http = require("node:http");
const { HttpError, toResponse, safeCode } = require("./errors");

const BODY_LIMIT = 5000000;
const JSON_TYPE = "application/json; charset=utf-8";
const ROUTED = new Set(["GET", "POST", "PUT", "DELETE"]);
const WITH_BODY = new Set(["POST", "PUT"]);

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

function createServer({ route, auth, state, log }) {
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

  async function handle(req, res) {
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch (e) {
      return fail(res, 400, "Bad request.");
    }
    const seg = url.pathname.split("/").filter(Boolean);
    // Drop the first version segment (v1.1 / v1.2) only. Segments stay undecoded.
    if (seg.length && /^v\d/i.test(seg[0])) seg.shift();
    const [resource, p2, p3] = seg;

    try {
      await auth(req);
    } catch (err) {
      return answerError(req, res, err);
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
      send(res, 200, out);
      emit("info", `${req.method} ${url.pathname} 200`);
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

module.exports = { createServer, HttpError, BODY_LIMIT };
