// R32 (D-1): admin shows rejected backend requests in the alert banner. See docs/specs/gc-api,
// plan.md task A10 and design.md "Admin's failure signal".
import fs from "fs";
import path from "path";
import { AlertActions } from "../actions/types";
import alertReducer from "../reducers/components/alertReducer";
import { apiParser } from "./httpUtils";

const { UPDATE_ALERT } = AlertActions;

const SESSION_EXPIRED =
  "Your session has expired. Sign in again in a new tab, then retry.";
const GENERIC = "The request failed. Please try again.";
const NO_RESPONSE = "Couldn't reach the server. Please try again.";

const RULE_ENGINE = "http://localhost:8000";

// Required inside the test body, after this check, so a missing module fails on behaviour and
// not as an import crash (plan.md, "Rules for every task"). A fresh copy each time, so the
// backend base follows whichever apiParser branch the test has switched on.
const loadModule = () => {
  expect(fs.existsSync(path.join(__dirname, "backendErrors.js"))).toBe(true);
  jest.resetModules();
  return require("./backendErrors");
};

// The env apiParser reads. Synthetic, so the file doesn't depend on a local env file.
const SYNTHETIC_ENV = {
  REACT_APP_DEV_HARDSET: "true",
  REACT_APP_BASE_API_DEV: "http://localhost:3999",
  REACT_APP_DEV_VERSION: "v1.1",
  REACT_APP_HASH_DEV: "hash=synthetic-test-hash",
  REACT_APP_BASE_API_PROD: "https://backend.invalid/api",
  REACT_APP_VERSION: "v1.2",
};

let savedEnv;
beforeEach(() => {
  savedEnv = {};
  Object.keys(SYNTHETIC_ENV).forEach(key => {
    savedEnv[key] = process.env[key];
    process.env[key] = SYNTHETIC_ENV[key];
  });
});
afterEach(() => {
  Object.keys(savedEnv).forEach(key => {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  });
});

const rejection = (status, statusText, data, url) => ({
  message: `Request failed with status code ${status}`,
  config: { url },
  response: { status, statusText, data },
});

describe("alertForRejection", () => {
  const backendUrl = () => apiParser("course");

  it("400 with MSG shows the MSG", () => {
    const { alertForRejection } = loadModule();
    const error = rejection(400, "Bad Request", { MSG: "Name is too long." }, backendUrl());
    expect(alertForRejection(error)).toEqual({
      message: "Name is too long.",
      type: "error",
      status: 400,
      statusText: "Bad Request",
    });
  });

  it("401 without MSG says the session expired", () => {
    const { alertForRejection } = loadModule();
    const error = rejection(401, "Unauthorized", {}, backendUrl());
    expect(alertForRejection(error)).toEqual({
      message: SESSION_EXPIRED,
      type: "error",
      status: 401,
      statusText: "Unauthorized",
    });
  });

  it("401 with MSG still says the session expired: the session text wins", () => {
    const { alertForRejection } = loadModule();
    const error = rejection(401, "Unauthorized", { MSG: "No identity header." }, backendUrl());
    expect(alertForRejection(error)).toEqual({
      message: SESSION_EXPIRED,
      type: "error",
      status: 401,
      statusText: "Unauthorized",
    });
  });

  it("401 from a proxy with an HTML body says the session expired", () => {
    const { alertForRejection } = loadModule();
    const error = rejection(401, "Unauthorized", "<html><body>Sign in</body></html>", backendUrl());
    expect(alertForRejection(error).message).toBe(SESSION_EXPIRED);
  });

  it("403 with MSG shows the MSG", () => {
    const { alertForRejection } = loadModule();
    const error = rejection(403, "Forbidden", { MSG: "Not an instructor." }, backendUrl());
    expect(alertForRejection(error)).toEqual({
      message: "Not an instructor.",
      type: "error",
      status: 403,
      statusText: "Forbidden",
    });
  });

  it("403 without MSG is the generic message, not the session one", () => {
    const { alertForRejection } = loadModule();
    const error = rejection(403, "Forbidden", {}, backendUrl());
    expect(alertForRejection(error)).toEqual({
      message: GENERIC,
      type: "error",
      status: 403,
      statusText: "Forbidden",
    });
  });

  it("500 with MSG shows the MSG", () => {
    const { alertForRejection } = loadModule();
    const error = rejection(500, "Internal Server Error", { MSG: "Database unavailable." }, backendUrl());
    expect(alertForRejection(error)).toEqual({
      message: "Database unavailable.",
      type: "error",
      status: 500,
      statusText: "Internal Server Error",
    });
  });

  it("500 without MSG is the generic message", () => {
    const { alertForRejection } = loadModule();
    const error = rejection(500, "Internal Server Error", {}, backendUrl());
    expect(alertForRejection(error)).toEqual({
      message: GENERIC,
      type: "error",
      status: 500,
      statusText: "Internal Server Error",
    });
  });

  it("an HTML body is the generic message, and the markup never reaches the banner", () => {
    const { alertForRejection } = loadModule();
    const html = "<html><body><h1>502 Bad Gateway</h1></body></html>";
    const error = rejection(502, "Bad Gateway", html, backendUrl());
    expect(alertForRejection(error)).toEqual({
      message: GENERIC,
      type: "error",
      status: 502,
      statusText: "Bad Gateway",
    });
  });

  // The banner renders {message} as a React child, so an object would throw during render,
  // and an empty string would render no banner at all.
  [
    ["an object", { code: 7 }],
    ["a number", 42],
    ["an array", ["Bad"]],
    ["true", true],
    ["null", null],
    ["an empty string", ""],
  ].forEach(([label, MSG]) => {
    it(`a MSG that is ${label} is the generic message`, () => {
      const { alertForRejection } = loadModule();
      const error = rejection(400, "Bad Request", { MSG }, backendUrl());
      expect(alertForRejection(error)).toEqual({
        message: GENERIC,
        type: "error",
        status: 400,
        statusText: "Bad Request",
      });
    });
  });

  [["undefined", undefined], ["null", null], ["empty", ""]].forEach(([label, data]) => {
    it(`a body that is ${label} is the generic message`, () => {
      const { alertForRejection } = loadModule();
      const error = rejection(500, "Internal Server Error", data, backendUrl());
      expect(alertForRejection(error).message).toBe(GENERIC);
    });
  });

  it("a network error with no response says the server couldn't be reached", () => {
    const { alertForRejection } = loadModule();
    const error = new Error("Network Error");
    error.config = { url: backendUrl() };
    const alert = alertForRejection(error);
    expect(alert.message).toBe(NO_RESPONSE);
    expect(alert.type).toBe("error");
    expect(alert.status).toBeUndefined();
    expect(alert.statusText).toBeUndefined();
  });
});

describe("installBackendErrorAlerts", () => {
  // The two functions the module hands to axios.interceptors.response.use.
  const install = () => {
    const { installBackendErrorAlerts } = loadModule();
    const use = jest.fn();
    const requestUse = jest.fn();
    const store = { dispatch: jest.fn() };
    installBackendErrorAlerts(
      { interceptors: { response: { use }, request: { use: requestUse } } },
      store
    );
    expect(use).toHaveBeenCalledTimes(1);
    expect(requestUse).not.toHaveBeenCalled();
    const [onFulfilled, onRejected] = use.mock.calls[0];
    return { onFulfilled, onRejected, store };
  };

  const expectAlert = (store, payload) => {
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    expect(store.dispatch).toHaveBeenCalledWith({ type: UPDATE_ALERT, payload });
  };

  it("leaves a successful response alone", () => {
    const { onFulfilled, store } = install();
    const response = { status: 200, data: [] };
    // axios accepts undefined here, which passes the response through.
    expect(onFulfilled ? onFulfilled(response) : response).toBe(response);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("a backend URL dispatches UPDATE_ALERT once and rejects with the same error", async () => {
    const { onRejected, store } = install();
    const error = rejection(400, "Bad Request", { MSG: "Name is too long." }, apiParser("course"));
    await expect(onRejected(error)).rejects.toBe(error);
    expectAlert(store, {
      message: "Name is too long.",
      type: "error",
      status: 400,
      statusText: "Bad Request",
    });
  });

  it("the dispatched action puts the message in alert state, where the banner reads it", async () => {
    const { onRejected, store } = install();
    const error = rejection(401, "Unauthorized", {}, apiParser("course"));
    await expect(onRejected(error)).rejects.toBe(error);
    const state = alertReducer(undefined, store.dispatch.mock.calls[0][0]);
    expect(state).toEqual({
      message: SESSION_EXPIRED,
      type: "error",
      status: 401,
      statusText: "Unauthorized",
    });
  });

  it("recognises a backend URL that has its own query string (the devParam form)", async () => {
    const { onRejected, store } = install();
    const url = apiParser("word", { param2: "spelling?spelling=Kind", devParam: "&" });
    const error = rejection(401, "Unauthorized", {}, url);
    await expect(onRejected(error)).rejects.toBe(error);
    expectAlert(store, {
      message: SESSION_EXPIRED,
      type: "error",
      status: 401,
      statusText: "Unauthorized",
    });
  });

  it("recognises the production backend when the dev branch is off", async () => {
    process.env.REACT_APP_DEV_HARDSET = "false";
    const { onRejected, store } = install();
    const url = apiParser("word", { param2: "noun" });
    expect(url.startsWith("https://backend.invalid/api/")).toBe(true);
    const error = rejection(403, "Forbidden", { MSG: "Not an instructor." }, url);
    await expect(onRejected(error)).rejects.toBe(error);
    expectAlert(store, {
      message: "Not an instructor.",
      type: "error",
      status: 403,
      statusText: "Forbidden",
    });
  });

  it("the dev backend isn't treated as the backend when the production branch is on", async () => {
    process.env.REACT_APP_DEV_HARDSET = "false";
    const { onRejected, store } = install();
    const error = rejection(500, "Internal Server Error", {}, "http://localhost:3999/v1.1/course");
    await expect(onRejected(error)).rejects.toBe(error);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("a network error on a backend URL dispatches once and rejects with the same error", async () => {
    const { onRejected, store } = install();
    const error = new Error("Network Error");
    error.config = { url: apiParser("course") };
    await expect(onRejected(error)).rejects.toBe(error);
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    const action = store.dispatch.mock.calls[0][0];
    expect(action.type).toBe(UPDATE_ALERT);
    expect(action.payload.message).toBe(NO_RESPONSE);
    expect(action.payload.type).toBe("error");
  });

  it("a Rule Engine URL dispatches nothing and rejects with the same error", async () => {
    const { onRejected, store } = install();
    const error = rejection(
      500,
      "Internal Server Error",
      { MSG: "Model unavailable." },
      `${RULE_ENGINE}/word-info?spelling=Kind`
    );
    await expect(onRejected(error)).rejects.toBe(error);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("a Rule Engine network error dispatches nothing and rejects with the same error", async () => {
    const { onRejected, store } = install();
    const error = new Error("Network Error");
    error.config = { url: `${RULE_ENGINE}/paradigm?spelling=Kind` };
    await expect(onRejected(error)).rejects.toBe(error);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("a URL that only mentions the backend base isn't under it", async () => {
    const { onRejected, store } = install();
    const spelling = encodeURI(apiParser("course"));
    const error = rejection(500, "Internal Server Error", {}, `${RULE_ENGINE}/word-info?spelling=${spelling}`);
    await expect(onRejected(error)).rejects.toBe(error);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("no config (a cancel) dispatches nothing and rejects with the same error", async () => {
    const { onRejected, store } = install();
    const error = { message: "Request cancelled" };
    await expect(onRejected(error)).rejects.toBe(error);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("a config with no url dispatches nothing and rejects with the same error", async () => {
    const { onRejected, store } = install();
    const error = { message: "Request failed", config: {} };
    await expect(onRejected(error)).rejects.toBe(error);
    expect(store.dispatch).not.toHaveBeenCalled();
  });
});
