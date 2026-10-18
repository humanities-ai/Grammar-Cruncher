import { apiParser, HTTP200Checker } from "./httpUtils";

describe("HTTP200Checker", () => {
  it("accepts any 2xx and rejects everything else", () => {
    [200, 201, 204].forEach((s) => expect(HTTP200Checker(s)).toBe(true));
    [301, 404, 500].forEach((s) => expect(HTTP200Checker(s)).toBe(false));
  });
});

describe("apiParser", () => {
  const REAL = process.env.REACT_APP_DEV_HARDSET;
  beforeEach(() => {
    process.env.REACT_APP_DEV_HARDSET = "true";
  });
  afterEach(() => {
    process.env.REACT_APP_DEV_HARDSET = REAL;
  });

  it("points at the same dev host the mock backend serves", () => {
    expect(apiParser("course")).toContain(process.env.REACT_APP_BASE_API_DEV);
  });

  it("builds the section-assignments url the app actually calls", () => {
    expect(apiParser("assignment-section", { param2: "1" }))
      .toContain("/assignment-section/1?");
  });

  // getSpecificWord is this app's one devParam caller. Without devParam: "&"
  // the url gets two "?" and the dev API rejects it.
  it("produces exactly one ? for getSpecificWord's query-bearing resource", () => {
    const url = apiParser("word", {
      param2: "spelling?spelling=Kind",
      devParam: "&",
    });
    expect((url.match(/\?/g) || []).length).toBe(1);
  });

  it("without devParam the same call is malformed — this is the trap", () => {
    const url = apiParser("word", { param2: "spelling?spelling=Kind" });
    expect((url.match(/\?/g) || []).length).toBe(2);
  });
});
