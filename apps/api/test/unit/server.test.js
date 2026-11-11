"use strict";

// HTTP plumbing and error mapping (docs/specs/gc-api R2, R7, P11, P21, P22, plan.md "The seam"; task A2).
//
// What this file pins, because plan.md leaves it open and A3 and A6 build on it:
// - createServer({ route, auth, state, log }) returns a node:http Server, not yet listening.
// - route(method, resource, p2, p3, query, body), sync or async; query is the URL's URLSearchParams.
// - auth(req) returns to allow and throws HttpError to refuse. state() returns db.js's state string.
// - log is whatever server.js wants: the fake here is callable and has .info/.warn/.error/.write.
// - toResponse(err) returns { status, MSG }.

const { test, describe } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const util = require("node:util");

const SRC = path.join(__dirname, "..", "..", "src");
const LIMIT = 5000000;
const MEGABYTE = 1000000;
const JSON_TYPE = "application/json; charset=utf-8";
const CANARY = "CANARY" + "-not-a-real-password";
const SQL = `SELECT * FROM words WHERE note = '${CANARY}'`;
const FRAME = "at query (/srv/gc/apps/api/src/repo/words.js:12:7)";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function load(file) {
  const full = path.join(SRC, file);
  assert.ok(fs.existsSync(full), `apps/api/src/${file} must exist (plan.md A2, "The seam")`);
  return require(full);
}

// What mysql2 throws: the SQL and the connection string are on the error, and must stay there.
function dbError(code) {
  const message = `${code}: ${SQL} on mysql://gc_api:${CANARY}@127.0.0.1:3306/gc`;
  const err = new Error(message);
  return Object.assign(err, {
    code,
    errno: 1064,
    sql: SQL,
    sqlState: "42000",
    sqlMessage: message,
    stack: `Error: ${message}\n    ${FRAME}`,
  });
}

function assertNoLeak(text) {
  for (const secret of [CANARY, "SELECT", "mysql://", "words.js", "    at "]) {
    assert.ok(!text.includes(secret), `leaked ${secret}: ${text}`);
  }
}

async function start(t, { route, auth, state } = {}) {
  const { createServer } = load("server.js");
  const calls = [];
  const events = [];
  const lines = [];
  const log = (...args) => lines.push(args);
  Object.assign(log, { info: log, warn: log, error: log, write: log });
  const server = createServer({
    route: (...args) => {
      events.push("route");
      calls.push(args);
      return route ? route(...args) : { ok: true };
    },
    auth: (req) => {
      events.push("auth");
      return auth ? auth(req) : { identity: null };
    },
    state: () => {
      events.push("state");
      return state ? state() : "serving";
    },
    log,
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const { address, port } = server.address();
  assert.strictEqual(address, "127.0.0.1");
  return { port, calls, events, lines };
}

function request(port, method, target, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const allHeaders = { ...headers };
    if (body !== undefined) allHeaders["Content-Length"] = Buffer.byteLength(body);
    const req = http.request({ host: "127.0.0.1", port, method, path: target, headers: allHeaders, agent: false }, (res) => {
      const parts = [];
      res.on("data", (part) => parts.push(part));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(parts).toString("utf8") }));
    });
    // `test` runs with no --test-timeout, so a request nobody answers has to fail here, not hang the suite.
    req.setTimeout(20000, () => req.destroy(new Error(`no response to ${method} ${target} within 20 s`)));
    req.on("error", reject);
    req.end(body);
  });
}

// A socket, for what http.request can't do: pace the bytes, send a bad target, see the server close.
// A reset after the response is fine (the server stops reading an oversized body); no response
// parses to status 0 and fails the caller's assertion.
function rawExchange(port, head, { chunks = [], gapMs = 0, timeoutMs = 20000 } = {}) {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    const received = [];
    let timedOut = false;
    let firstByteAt = null;
    const timer = setTimeout(() => {
      timedOut = true;
      socket.destroy();
    }, timeoutMs);
    socket.on("data", (part) => {
      if (firstByteAt === null) firstByteAt = Date.now();
      received.push(part);
    });
    socket.on("error", () => {});
    socket.on("close", () => {
      clearTimeout(timer);
      const closedAfterMs = timedOut || firstByteAt === null ? Infinity : Date.now() - firstByteAt;
      resolve({ ...parseResponse(Buffer.concat(received).toString("utf8")), closedAfterMs });
    });
    socket.on("connect", async () => {
      socket.setNoDelay(true);
      socket.write(head);
      for (const chunk of chunks) {
        if (gapMs) await sleep(gapMs);
        if (!socket.writable) return;
        if (!socket.write(chunk)) {
          await new Promise((done) => {
            socket.once("drain", done);
            socket.once("close", done);
          });
        }
      }
    });
  });
}

function parseResponse(text) {
  const end = text.indexOf("\r\n\r\n");
  if (end === -1) return { status: 0, headers: {}, text };
  const [statusLine, ...rest] = text.slice(0, end).split("\r\n");
  const headers = {};
  for (const line of rest) {
    const colon = line.indexOf(":");
    headers[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim();
  }
  return { status: Number(statusLine.split(" ")[1]), headers, text: text.slice(end + 4) };
}

function assertFailure(res, status) {
  assert.strictEqual(res.status, status, res.text);
  assert.strictEqual(res.headers["content-type"], JSON_TYPE);
  const body = JSON.parse(res.text);
  assert.deepStrictEqual(Object.keys(body), ["MSG"]);
  assert.strictEqual(typeof body.MSG, "string");
  assert.ok(body.MSG.length > 0, "MSG must not be empty");
  return body.MSG;
}

function assertNoCors(res) {
  const cors = Object.keys(res.headers).filter((name) => name.startsWith("access-control-"));
  assert.deepStrictEqual(cors, []);
}

// A valid JSON object of exactly `bytes` bytes.
const objectOfBytes = (bytes) => `{"a":"${"x".repeat(bytes - 8)}"}`;

function inChunks(buffer, size = MEGABYTE) {
  const chunks = [];
  for (let at = 0; at < buffer.length; at += size) chunks.push(buffer.subarray(at, at + size));
  return chunks;
}

describe("R2: version segment and hash", () => {
  for (const [target, resource, p2, p3] of [
    ["/v1.2/course", "course", undefined, undefined],
    ["/v1.1/course", "course", undefined, undefined],
    ["/V1/course/5", "course", "5", undefined],
    ["/v2/word/noun/7", "word", "noun", "7"],
    ["/course/5", "course", "5", undefined],
    ["/course/5/", "course", "5", undefined],
    ["/course//5", "course", "5", undefined],
    ["/course/1/2/3", "course", "1", "2"],
    ["/vocab/vl1", "vocab", "vl1", undefined],
    ["/version/1", "version", "1", undefined],
    ["/v/course", "v", "course", undefined],
    ["/v1/v2/course", "v2", "course", undefined],
    ["/word/a%20b", "word", "a%20b", undefined],
  ]) {
    test(`GET ${target} routes to ${resource}, ${p2}, ${p3}`, async (t) => {
      const { port, calls } = await start(t);
      assert.strictEqual((await request(port, "GET", target)).status, 200);
      assert.strictEqual(calls.length, 1);
      assert.deepStrictEqual(calls[0].slice(0, 4), ["GET", resource, p2, p3]);
    });
  }

  test("a hash changes nothing, and other parameters still arrive decoded", async (t) => {
    const { port, calls } = await start(t, { route: (method, resource, p2, p3, query) => ({ spelling: query.get("spelling") }) });
    const plain = await request(port, "GET", "/v1.2/word/spelling?spelling=sch%C3%B6n");
    const hashed = await request(port, "GET", "/v1.2/word/spelling?hash=not-checked&spelling=sch%C3%B6n");
    assert.strictEqual(plain.status, 200);
    assert.strictEqual(hashed.status, 200);
    assert.deepStrictEqual(JSON.parse(hashed.text), { spelling: "schön" });
    assert.strictEqual(hashed.text, plain.text);
    assert.deepStrictEqual(calls[1].slice(0, 4), calls[0].slice(0, 4));
  });

  test("a missing or empty hash is as good as any other", async (t) => {
    const { port } = await start(t);
    for (const target of ["/course", "/course?hash=", "/course?hash=a&hash=b"]) {
      assert.strictEqual((await request(port, "GET", target)).status, 200, target);
    }
  });
});

describe("Success: 200, as the mock", () => {
  for (const method of ["GET", "POST", "PUT", "DELETE"]) {
    test(`${method} answers 200 with the route's JSON, the mock's Content-Type and a byte Content-Length`, async (t) => {
      const payload = { id: "5", name: "Straße schön 🙂" };
      const { port } = await start(t, { route: () => payload });
      const res = await request(port, method, "/course/5");
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers["content-type"], JSON_TYPE);
      assert.strictEqual(Number(res.headers["content-length"]), Buffer.byteLength(res.text));
      assert.deepStrictEqual(JSON.parse(res.text), payload);
    });
  }

  test("an async route works, and an empty array is an answer (R4)", async (t) => {
    const { port } = await start(t, { route: async () => [] });
    const res = await request(port, "GET", "/assignment-student/103");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.text, "[]");
  });
});

describe("Request bodies", () => {
  test("POST and PUT parse the JSON, with no Content-Type needed", async (t) => {
    const { port, calls } = await start(t);
    for (const method of ["POST", "PUT"]) {
      const res = await request(port, method, "/course/5", { body: '{"name":"Straße 🙂"}' });
      assert.strictEqual(res.status, 200);
      assert.deepStrictEqual(calls.at(-1)[5], { name: "Straße 🙂" });
    }
  });

  for (const [name, body] of [
    ["no body", undefined],
    ["an empty body", ""],
    ["a whitespace body", " \r\n\t "],
  ]) {
    test(`POST with ${name} reaches the route as {}`, async (t) => {
      const { port, calls } = await start(t);
      assert.strictEqual((await request(port, "POST", "/course", { body })).status, 200);
      assert.deepStrictEqual(calls[0][5], {});
    });
  }

  test("GET and DELETE don't read a body: the route gets {}, even if the bytes aren't JSON", async (t) => {
    const { port, calls } = await start(t);
    for (const method of ["GET", "DELETE"]) {
      assert.strictEqual((await request(port, method, "/course/5", { body: "{not json" })).status, 200);
      assert.deepStrictEqual(calls.at(-1)[5], {});
    }
  });

  test("bytes split inside a character arrive whole", async (t) => {
    const { port, calls } = await start(t);
    const bytes = Buffer.from('{"name":"schön Straße 🙂"}');
    const head = `POST /course HTTP/1.1\r\nHost: test\r\nContent-Length: ${bytes.length}\r\nConnection: close\r\n\r\n`;
    const res = await rawExchange(port, head, { chunks: inChunks(bytes, 1), gapMs: 2 });
    assert.strictEqual(res.status, 200, res.text);
    assert.deepStrictEqual(calls[0][5], { name: "schön Straße 🙂" });
  });

  for (const method of ["POST", "PUT"]) {
    for (const body of ["{", "not json", '{"a":1,}', "{'a':1}"]) {
      test(`R7: ${method} with invalid JSON ${body} is 400, and the route isn't called`, async (t) => {
        const { port, calls } = await start(t);
        assertFailure(await request(port, method, "/course/5", { body }), 400);
        assert.strictEqual(calls.length, 0);
      });
    }
    for (const body of ["[1]", "[]", "null", "5", '"text"', "true"]) {
      test(`R7, P11: ${method} with the non-object body ${body} is 400, and the route isn't called`, async (t) => {
        const { port, calls } = await start(t);
        assertFailure(await request(port, method, "/course/5", { body }), 400);
        assert.strictEqual(calls.length, 0);
      });
    }
  }
});

describe("P22: the 5,000,000-byte limit", () => {
  const keepAlive = (extra) => `POST /course HTTP/1.1\r\nHost: test\r\nConnection: keep-alive\r\n${extra}\r\n\r\n`;

  function assertRefused(res, calls) {
    assertFailure(res, 413);
    // Under node:http's 5 s keepAliveTimeout, which would close an idle connection anyway and hide a miss.
    assert.ok(res.closedAfterMs < 3000, `the server must close the connection after a 413; took ${res.closedAfterMs} ms`);
    assert.strictEqual(calls.length, 0);
  }

  test("exactly 5,000,000 bytes is accepted", async (t) => {
    const { port, calls } = await start(t);
    const res = await request(port, "POST", "/course", { body: objectOfBytes(LIMIT) });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(calls[0][5].a.length, LIMIT - 8);
  });

  test("5,000,001 bytes is 413, the connection closes, and the server still answers others", async (t) => {
    const { port, calls } = await start(t);
    const bytes = Buffer.from(objectOfBytes(LIMIT + 1));
    const res = await rawExchange(port, keepAlive(`Content-Length: ${bytes.length}`), { chunks: inChunks(bytes) });
    assertRefused(res, calls);
    assert.strictEqual((await request(port, "GET", "/course")).status, 200);
  });

  test("the limit is bytes, not characters: 3,000,000 two-byte characters is 413", async (t) => {
    const { port, calls } = await start(t);
    const bytes = Buffer.from(`{"a":"${"ö".repeat(3000000)}"}`);
    assert.ok(bytes.length > LIMIT);
    const res = await rawExchange(port, keepAlive(`Content-Length: ${bytes.length}`), { chunks: inChunks(bytes) });
    assertRefused(res, calls);
  });

  test("a chunked body with no Content-Length is held to the limit too", async (t) => {
    const { port, calls } = await start(t);
    const framed = inChunks(Buffer.from(objectOfBytes(LIMIT + MEGABYTE))).map((chunk) =>
      Buffer.concat([Buffer.from(`${chunk.length.toString(16)}\r\n`), chunk, Buffer.from("\r\n")])
    );
    framed.push(Buffer.from("0\r\n\r\n"));
    const res = await rawExchange(port, keepAlive("Transfer-Encoding: chunked"), { chunks: framed });
    assertRefused(res, calls);
  });
});

describe("R7: failures are { MSG }", () => {
  for (const [status, MSG] of [
    [400, "Unknown course."],
    [404, "No course 5."],
    [405, "DELETE not supported for stat."],
  ]) {
    test(`a route's HttpError(${status}) is answered with its status and MSG`, async (t) => {
      const { HttpError } = load("errors.js");
      const { port } = await start(t, {
        route: () => {
          throw new HttpError(status, MSG);
        },
      });
      const res = await request(port, "GET", "/course/5");
      assert.strictEqual(assertFailure(res, status), MSG);
    });
  }

  for (const value of ["waiting", "checking", "migrating", "degraded"]) {
    test(`503 while state is ${value}, on reads and writes, without calling the route`, async (t) => {
      const { port, calls } = await start(t, { state: () => value });
      assertFailure(await request(port, "GET", "/course"), 503);
      assertFailure(await request(port, "POST", "/course", { body: "{}" }), 503);
      assert.strictEqual(calls.length, 0);
    });
  }

  for (const [name, route] of [
    [
      "a route that throws",
      () => {
        throw dbError("ER_PARSE_ERROR");
      },
    ],
    ["a route that rejects", () => Promise.reject(dbError("ER_PARSE_ERROR"))],
    [
      "a mock-style error with a status of its own",
      () => {
        throw Object.assign(new Error(SQL), { status: 400 });
      },
    ],
    [
      "a thrown string",
      () => {
        throw SQL;
      },
    ],
  ]) {
    test(`500 with a generic MSG for ${name}: no SQL, stack or connection string in the body`, async (t) => {
      const { port } = await start(t, { route });
      const res = await request(port, "GET", "/course");
      assertFailure(res, 500);
      assertNoLeak(res.text);
    });
  }

  test("the 500's MSG is generic: two different errors get the same one", async (t) => {
    const errors = [dbError("ER_PARSE_ERROR"), new TypeError("Cannot read properties of undefined")];
    const { port } = await start(t, {
      route: () => {
        throw errors.shift();
      },
    });
    const first = assertFailure(await request(port, "GET", "/course"), 500);
    const second = assertFailure(await request(port, "GET", "/course"), 500);
    assert.strictEqual(first, second);
  });

  for (const [code, status] of [
    ["ER_DATA_TOO_LONG", 400],
    ["ER_NO_REFERENCED_ROW_2", 400],
    ["ECONNREFUSED", 503],
    ["PROTOCOL_CONNECTION_LOST", 503],
  ]) {
    test(`a route's ${code} is answered ${status}, with nothing of the error in the body`, async (t) => {
      const { port } = await start(t, {
        route: () => {
          throw dbError(code);
        },
      });
      const res = await request(port, "POST", "/course", { body: "{}" });
      assertFailure(res, status);
      assertNoLeak(res.text);
    });
  }

  test('"The seam": logs carry err.code, and neither SQL nor a stack, on log, stdout or stderr', async (t) => {
    // A code no test name holds, because the runner's own events pass through stdout too.
    const { port, lines } = await start(t, {
      route: () => {
        throw dbError("ER_LOG_PROBE");
      },
    });
    const captured = [];
    const streams = [process.stdout, process.stderr];
    const originals = streams.map((stream) => stream.write);
    streams.forEach((stream, i) => {
      stream.write = function write(chunk, ...rest) {
        captured.push(String(chunk));
        return originals[i].call(stream, chunk, ...rest);
      };
    });
    try {
      assertFailure(await request(port, "GET", "/course"), 500);
      await sleep(50);
    } finally {
      streams.forEach((stream, i) => {
        stream.write = originals[i];
      });
    }
    const output = captured.join("") + util.inspect(lines, { depth: null });
    assertNoLeak(output);
    assert.ok(output.includes("ER_LOG_PROBE"), `err.code must be logged somewhere: ${output}`);
  });
});

describe('P21, P22, "The seam": request order', () => {
  const refuse = () => {
    const { HttpError } = load("errors.js");
    throw new HttpError(401, "Sign-in required.");
  };

  test("auth, then state, then route", async (t) => {
    const { port, events } = await start(t);
    assert.strictEqual((await request(port, "POST", "/course", { body: "{}" })).status, 200);
    assert.deepStrictEqual(events, ["auth", "state", "route"]);
  });

  test("auth refusing stops everything, before state and before the body counts", async (t) => {
    const { port, events } = await start(t, { auth: refuse });
    const res = await request(port, "POST", "/course", { body: "{not json" });
    assert.strictEqual(assertFailure(res, 401), "Sign-in required.");
    assert.deepStrictEqual(events, ["auth"]);
  });

  test("not serving wins over a bad body: 503 before it's read", async (t) => {
    const { port, events } = await start(t, { state: () => "degraded" });
    assertFailure(await request(port, "POST", "/course", { body: "{not json" }), 503);
    assert.deepStrictEqual(events, ["auth", "state"]);
  });

  for (const method of ["OPTIONS", "PATCH"]) {
    test(`P21: ${method} goes through auth, then 405 with no CORS headers and no route call`, async (t) => {
      const { port, calls, events } = await start(t);
      const res = await request(port, method, "/course", { headers: { Origin: "http://other.example" } });
      assertFailure(res, 405);
      assertNoCors(res);
      assert.strictEqual(calls.length, 0);
      assert.strictEqual(events[0], "auth");
    });

    test(`P21: ${method} from a caller auth refuses gets the refusal`, async (t) => {
      const { port, calls } = await start(t, { auth: refuse });
      assertFailure(await request(port, method, "/course"), 401);
      assert.strictEqual(calls.length, 0);
    });
  }

  test("P21: HEAD goes through auth, then 405 with no CORS headers, no body and no route call", async (t) => {
    const { port, calls, events } = await start(t);
    const res = await request(port, "HEAD", "/course", { headers: { Origin: "http://other.example" } });
    assert.strictEqual(res.status, 405);
    assert.strictEqual(res.text, "");
    assertNoCors(res);
    assert.strictEqual(calls.length, 0);
    assert.strictEqual(events[0], "auth");
  });

  test("R18: an Origin is never reflected, unlike the mock", async (t) => {
    const { port } = await start(t);
    const res = await request(port, "GET", "/course", { headers: { Origin: "http://other.example" } });
    assert.strictEqual(res.status, 200);
    assertNoCors(res);
  });
});

describe("The process survives bad clients", () => {
  test("a target the URL parser rejects gets a failure as { MSG }, and the server keeps answering", async (t) => {
    const { port, calls } = await start(t);
    const res = await rawExchange(port, "GET // HTTP/1.1\r\nHost: test\r\nConnection: close\r\n\r\n");
    assert.ok(res.status >= 400 && res.status < 600, `status ${res.status}`);
    assert.deepStrictEqual(Object.keys(JSON.parse(res.text)), ["MSG"]);
    assert.strictEqual(calls.length, 0);
    assert.strictEqual((await request(port, "GET", "/course")).status, 200);
  });

  test("a client that hangs up mid-body doesn't reach the route or stop the server", async (t) => {
    const { port, calls } = await start(t);
    await new Promise((resolve) => {
      const socket = net.connect(port, "127.0.0.1", () => {
        socket.write('POST /course HTTP/1.1\r\nHost: test\r\nContent-Length: 100\r\n\r\n{"name"');
        setTimeout(() => socket.destroy(), 20);
      });
      socket.on("error", () => {});
      socket.on("close", resolve);
    });
    await sleep(20);
    assert.strictEqual(calls.length, 0);
    assert.strictEqual((await request(port, "GET", "/course")).status, 200);
  });
});

describe('errors.js, "The seam"', () => {
  test("HttpError is an Error, and toResponse passes its status and MSG through", () => {
    const { HttpError, toResponse } = load("errors.js");
    const err = new HttpError(404, "No course 5.");
    assert.ok(err instanceof Error);
    assert.deepStrictEqual(toResponse(err), { status: 404, MSG: "No course 5." });
  });

  for (const [codes, status] of [
    [["ER_DATA_TOO_LONG", "ER_NO_REFERENCED_ROW_2"], 400],
    [
      [
        "ECONNREFUSED",
        "ETIMEDOUT",
        "PROTOCOL_CONNECTION_LOST",
        "ER_SERVER_SHUTDOWN",
        "ER_ACCESS_DENIED_ERROR",
        "ER_BAD_DB_ERROR",
        // "and the like": what a dropped connection throws (P8's forwarder destroys sockets).
        "ECONNRESET",
      ],
      503,
    ],
    [["ER_PARSE_ERROR", "ER_DUP_ENTRY", "ER_BAD_FIELD_ERROR", "SOMETHING_NEW"], 500],
  ]) {
    for (const code of codes) {
      test(`toResponse: ${code} is ${status}, and no part of the error reaches MSG`, () => {
        const { toResponse } = load("errors.js");
        const out = toResponse(dbError(code));
        assert.deepStrictEqual(Object.keys(out).sort(), ["MSG", "status"]);
        assert.strictEqual(out.status, status);
        assert.strictEqual(typeof out.MSG, "string");
        assert.ok(out.MSG.length > 0);
        assertNoLeak(out.MSG);
        assert.ok(!out.MSG.includes(code), `the code is for logs, not the body: ${out.MSG}`);
      });
    }
  }

  for (const [name, value] of [
    ["a plain Error", new Error(SQL)],
    ["a mock-style error with its own status", Object.assign(new Error(SQL), { status: 404 })],
    ["a thrown string", SQL],
    ["null", null],
    ["undefined", undefined],
    ["a plain object", { status: 400, MSG: SQL }],
  ]) {
    test(`toResponse: ${name} is 500 with a generic MSG`, () => {
      const { toResponse } = load("errors.js");
      const out = toResponse(value);
      assert.strictEqual(out.status, 500);
      assert.strictEqual(typeof out.MSG, "string");
      assert.ok(out.MSG.length > 0);
      assertNoLeak(out.MSG);
    });
  }
});
