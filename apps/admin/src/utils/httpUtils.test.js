import { apiParser, HTTP200Checker, submissionMSG } from "./httpUtils";

describe("HTTP200Checker", () => {
  it("accepts any 2xx and rejects everything else", () => {
    [200, 201, 204].forEach(s => expect(HTTP200Checker(s)).toBe(true));
    [301, 400, 404, 500].forEach(s => expect(HTTP200Checker(s)).toBe(false));
  });
});

describe("apiParser", () => {
  const REAL = process.env.REACT_APP_DEV_HARDSET;
  beforeEach(() => { process.env.REACT_APP_DEV_HARDSET = "true"; });
  afterEach(() => { process.env.REACT_APP_DEV_HARDSET = REAL; });

  it("builds a dev url ending in the auth hash", () => {
    const url = apiParser("word");
    expect(url).toContain("/word?");
    expect(url).toContain(process.env.REACT_APP_HASH_DEV);
  });

  it("appends param2 and param3 as path segments", () => {
    expect(apiParser("word", { param2: "noun", param3: "42" }))
      .toContain("/word/noun/42?");
  });

  it("omits empty params rather than leaving empty segments", () => {
    expect(apiParser("word", { param2: "", param3: "" })).not.toContain("//word");
    expect(apiParser("course")).not.toMatch(/course\/+\?/);
  });

  // The documented devParam trap: when the resource already carries a query
  // string, the hash must be joined with "&". Forgetting it produces two "?"
  // and the dev API rejects the request.
  it("produces exactly one ? when the resource has its own query string", () => {
    const url = apiParser("word", {
      param2: "spelling?spelling=Kind",
      devParam: "&",
    });
    expect((url.match(/\?/g) || []).length).toBe(1);
    expect(url).toContain("spelling=Kind&");
  });

  it("without devParam the same call is malformed — this is the trap", () => {
    const url = apiParser("word", { param2: "spelling?spelling=Kind" });
    expect((url.match(/\?/g) || []).length).toBe(2);
  });

  it("uses the production host when dev is not forced", () => {
    process.env.REACT_APP_DEV_HARDSET = "false";
    const url = apiParser("word");
    expect(url).toContain(process.env.REACT_APP_BASE_API_PROD);
    expect(url).not.toContain(process.env.REACT_APP_HASH_DEV);
  });
});

describe("submissionMSG", () => {
  it("reads MSG off the response body when a write fails", () => {
    const result = submissionMSG("added", "Word", {
      status: 500, statusText: "Server Error", data: { MSG: "boom" },
    });
    expect(result.type).toBe("error");
    expect(result.message).toContain("boom");
  });

  it("reports success without touching MSG", () => {
    const result = submissionMSG("added", "Word", {
      status: 200, statusText: "OK", data: {},
    });
    expect(result.type).toBe("success");
    expect(result.message).toContain("Word successfully added!");
  });
});
