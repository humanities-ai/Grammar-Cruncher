"use strict";

// HttpError and toResponse (plan.md "The seam"). Nothing of a driver error reaches a body: not its
// message, sqlMessage, sql or stack. The code is for logs only.

class HttpError extends Error {
  constructor(status, MSG) {
    super(MSG);
    this.name = "HttpError";
    this.status = status;
    this.MSG = MSG;
  }
}

const BAD_REQUEST_CODES = new Set(["ER_DATA_TOO_LONG", "ER_NO_REFERENCED_ROW_2"]);
const UNAVAILABLE_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR",
  "PROTOCOL_CONNECTION_LOST",
  "ER_SERVER_SHUTDOWN",
  "ER_ACCESS_DENIED_ERROR",
  "ER_BAD_DB_ERROR",
]);

const MSG_BAD_REQUEST = "That request could not be saved.";
const MSG_UNAVAILABLE = "The service is temporarily unavailable.";
const MSG_INTERNAL = "Something went wrong.";

// err.code as a log-safe token, or null.
function safeCode(err) {
  const code = err !== null && typeof err === "object" ? err.code : undefined;
  return typeof code === "string" && /^[A-Za-z0-9_]{1,64}$/.test(code) ? code : null;
}

function toResponse(err) {
  if (err instanceof HttpError) return { status: err.status, MSG: err.MSG };
  const code = safeCode(err);
  if (code && BAD_REQUEST_CODES.has(code)) return { status: 400, MSG: MSG_BAD_REQUEST };
  if (code && UNAVAILABLE_CODES.has(code)) return { status: 503, MSG: MSG_UNAVAILABLE };
  return { status: 500, MSG: MSG_INTERNAL };
}

module.exports = { HttpError, toResponse, safeCode };
