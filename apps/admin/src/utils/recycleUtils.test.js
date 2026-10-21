// Vocab Recycle, admin side (docs/specs/vocab-recycle, task T5a).
// Requirements: R0 (the flag and the flag-off request body), R3 (count validation),
// R4 (the save payload), R5 (the edit form), R6 (round trip) and R10 (the shared rule).
// Every value here is synthetic.
import {
  recycleAvailable,
  normalizeRecycle,
  recyclePayload,
  recycleBodyFields,
  recycleFormFromAssignment,
  recycleCountError,
} from "./recycleUtils";

// R10 (vocab-recycle plan.md). Identical in mock-backend/test/server.test.js,
// apps/admin/src/utils/recycleUtils.test.js and apps/student/src/utils/recycleUtils.test.js.
const OFF = { recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null };
const on = (recycleorder, recyclenoun, recycleverb, recyclemodifier) =>
  ({ recycle: 1, recycleorder, recyclenoun, recycleverb, recyclemodifier });
const R10_CASES = [
  // [name, input, normalized]
  ["on: list, three counts",           { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: 8 }, on("list", 8, 8, 8)],
  ["on: true reads as 1, bounds 1/50", { recycle: true, recycleorder: "shuffle", recyclenoun: 1, recycleverb: null, recyclemodifier: 50 }, on("shuffle", 1, null, 50)],
  ["on: missing counts read as null",  { recycle: 1, recycleorder: "list", recyclenoun: 4 }, on("list", 4, null, null)],
  ["on: only modifiers page",          { recycle: 1, recycleorder: "shuffle", recyclenoun: null, recycleverb: null, recyclemodifier: 6 }, on("shuffle", null, null, 6)],
  ["on: seed 105",                     { recycle: 1, recycleorder: "list", recyclenoun: 4, recycleverb: 4, recyclemodifier: 6 }, on("list", 4, 4, 6)],
  ["off: empty",                       {}, OFF],
  ["off: the off form",                { ...OFF }, OFF],
  ["off: recycle 0, rest valid",       { recycle: 0, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: 8 }, OFF],
  ["off: recycle false",               { recycle: false, recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: recycle 2",                   { recycle: 2, recycleorder: "list", recyclenoun: 8 }, OFF],
  ["on: recycle \"1\" reads as 1",     { recycle: "1", recycleorder: "list", recyclenoun: 8 }, on("list", 8, null, null)],
  ["on: digit strings read as numbers", { recycle: 1, recycleorder: "shuffle", recyclenoun: "8", recycleverb: "50", recyclemodifier: null }, on("shuffle", 8, 50, null)],
  ["off: recycle \"true\"",            { recycle: "true", recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: recycle \"0\"",               { recycle: "0", recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: unknown order",               { recycle: 1, recycleorder: "random", recyclenoun: 8 }, OFF],
  ["off: order is case-sensitive",     { recycle: 1, recycleorder: "List", recyclenoun: 8 }, OFF],
  ["off: null order",                  { recycle: 1, recycleorder: null, recyclenoun: 8 }, OFF],
  ["off: missing order",               { recycle: 1, recyclenoun: 8 }, OFF],
  ["off: all counts null",             { recycle: 1, recycleorder: "list", recyclenoun: null, recycleverb: null, recyclemodifier: null }, OFF],
  ["off: all counts missing",          { recycle: 1, recycleorder: "shuffle" }, OFF],
  ["off: count 0",                     { recycle: 1, recycleorder: "list", recyclenoun: 0, recycleverb: 8, recyclemodifier: 8 }, OFF],
  ["off: count 51",                    { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 51, recyclemodifier: 8 }, OFF],
  ["off: count -1",                    { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: -1 }, OFF],
  ["off: count 2.5",                   { recycle: 1, recycleorder: "list", recyclenoun: 2.5 }, OFF],
  ["off: count \"51\"",                { recycle: 1, recycleorder: "list", recyclenoun: "51" }, OFF],
  ["off: count \"0\"",                 { recycle: 1, recycleorder: "list", recyclenoun: "0" }, OFF],
  ["off: count \"8.0\"",               { recycle: 1, recycleorder: "list", recyclenoun: "8.0" }, OFF],
  ["off: count \" 8\"",                { recycle: 1, recycleorder: "list", recyclenoun: " 8" }, OFF],
  ["off: count \"+8\"",                { recycle: 1, recycleorder: "list", recyclenoun: "+8" }, OFF],
  ["off: count true",                  { recycle: 1, recycleorder: "list", recycleverb: true }, OFF],
  ["off: count \"\"",                  { recycle: 1, recycleorder: "list", recyclenoun: 8, recyclemodifier: "" }, OFF],
];

const RECYCLE_KEYS = ["recycle", "recycleorder", "recyclenoun", "recycleverb", "recyclemodifier"];

// The form defaults from R2 / R5: unchecked, list order, three 8s.
const FORM_DEFAULTS = {
  recycle: [],
  recycleOrderSelection: ["list"],
  recycleCounts: { noun: "8", verb: "8", modifier: "8" },
};

// The exact R3 alert strings (plan.md, T5a).
const NOUN_MSG = "Wer? (nouns) must be a whole number from 1 to 50, or blank.";
const VERB_MSG = "Was? (verbs) must be a whole number from 1 to 50, or blank.";
const MOD_MSG = "Modifiers must be a whole number from 1 to 50, or blank.";
const NONE_MSG = "Enter a number from 1 to 50 for at least one basket, or uncheck Recycle Vocab.";

// A wizard form as the reducer holds it (typeSelection is assignmentTypeSelection).
const form = (overrides) => ({
  typeSelection: ["vocab list"],
  recycle: ["on"],
  recycleOrderSelection: ["list"],
  recycleCounts: { noun: "8", verb: "8", modifier: "8" },
  ...overrides,
});

const deepFreeze = (o) => {
  Object.keys(o).forEach((k) => {
    if (o[k] && typeof o[k] === "object") deepFreeze(o[k]);
  });
  return Object.freeze(o);
};

// ---------------------------------------------------------------- R0: the flag

describe("recycleAvailable (R0)", () => {
  const FLAGS = [undefined, "", "true", "false"];
  const NODE_ENVS = ["development", "test", "production"];
  const HARDSETS = ["true", "false"];

  const buildEnv = (flag, nodeEnv, hardset) => {
    const env = { NODE_ENV: nodeEnv, REACT_APP_DEV_HARDSET: hardset };
    if (flag !== undefined) env.REACT_APP_RECYCLE_VOCAB = flag;
    return env;
  };

  // The expected value, written from R0's text: an explicit "true" or "false" wins;
  // otherwise Recycle is available exactly when the build talks to the dev API.
  const expected = (flag, nodeEnv, hardset) => {
    if (flag === "true") return true;
    if (flag === "false") return false;
    return nodeEnv === "development" || hardset === "true";
  };

  FLAGS.forEach((flag) => {
    NODE_ENVS.forEach((nodeEnv) => {
      HARDSETS.forEach((hardset) => {
        const label = flag === undefined ? "unset" : JSON.stringify(flag);
        const want = expected(flag, nodeEnv, hardset);
        it(`flag ${label}, NODE_ENV ${nodeEnv}, DEV_HARDSET "${hardset}" -> ${want ? "on" : "off"}`, () => {
          expect(recycleAvailable(buildEnv(flag, nodeEnv, hardset))).toBe(want);
        });
      });
    });
  });

  it("dev stack: development, flag unset -> on", () => {
    expect(recycleAvailable({ NODE_ENV: "development" })).toBe(true);
    expect(recycleAvailable({ NODE_ENV: "development", REACT_APP_DEV_HARDSET: "false" })).toBe(true);
  });

  it("production build: production, DEV_HARDSET \"false\", flag unset -> off", () => {
    expect(recycleAvailable({ NODE_ENV: "production", REACT_APP_DEV_HARDSET: "false" })).toBe(false);
  });

  it("explicit false wins: development, flag \"false\" -> off", () => {
    expect(recycleAvailable({ NODE_ENV: "development", REACT_APP_RECYCLE_VOCAB: "false" })).toBe(false);
    expect(recycleAvailable({
      NODE_ENV: "development", REACT_APP_DEV_HARDSET: "true", REACT_APP_RECYCLE_VOCAB: "false",
    })).toBe(false);
  });

  it("explicit true turns it on in a production build", () => {
    expect(recycleAvailable({
      NODE_ENV: "production", REACT_APP_DEV_HARDSET: "false", REACT_APP_RECYCLE_VOCAB: "true",
    })).toBe(true);
  });

  it("returns a boolean, not a truthy value", () => {
    expect(typeof recycleAvailable({ NODE_ENV: "development" })).toBe("boolean");
    expect(typeof recycleAvailable({ NODE_ENV: "production" })).toBe("boolean");
  });

  describe("defaults to process.env", () => {
    const REAL = process.env.REACT_APP_RECYCLE_VOCAB;
    afterEach(() => {
      if (REAL === undefined) delete process.env.REACT_APP_RECYCLE_VOCAB;
      else process.env.REACT_APP_RECYCLE_VOCAB = REAL;
    });

    it("reads REACT_APP_RECYCLE_VOCAB from process.env when no env is passed", () => {
      process.env.REACT_APP_RECYCLE_VOCAB = "false";
      expect(recycleAvailable()).toBe(false);
      process.env.REACT_APP_RECYCLE_VOCAB = "true";
      expect(recycleAvailable()).toBe(true);
    });
  });
});

// ------------------------------------------------- R0: the flag-off request body

describe("recycleBodyFields (R0, R4)", () => {
  const OFF_ENVS = [
    ["production build", { NODE_ENV: "production", REACT_APP_DEV_HARDSET: "false" }],
    ["explicit false on the dev stack", { NODE_ENV: "development", REACT_APP_RECYCLE_VOCAB: "false" }],
    ["test env, DEV_HARDSET \"false\"", { NODE_ENV: "test", REACT_APP_DEV_HARDSET: "false" }],
  ];
  const ON_ENV = { NODE_ENV: "development" };

  // Today's handleSubmit `obj` (apps/admin/src/forms/assignments/index.js), with synthetic values.
  const todaysObj = () => ({
    name: "Synthetic Assignment",
    moduleid: "m9",
    sectionid: "9",
    grade: "practice",
    type: "vocab list",
    published: 1,
    start: 1700000000000,
    due: null,
    vocabid: "vl9",
    passage: "",
    position: [
      { description: "Wer? (Who?)", punctuation: "none", mapping: "WHO" },
      { description: "Was? (What?)", punctuation: "none", mapping: "WHAT" },
    ],
    directions: "Synthetic directions.",
  });

  const FORMS = [
    ["Recycle checked with valid counts", form({ recycleOrderSelection: ["shuffle"], recycleCounts: { noun: "5", verb: "", modifier: "6" } })],
    ["Recycle unchecked", form({ recycle: [] })],
    ["a passage assignment", form({ typeSelection: ["passage"] })],
    ["the reducer defaults", { typeSelection: [], ...FORM_DEFAULTS }],
  ];

  OFF_ENVS.forEach(([envName, env]) => {
    FORMS.forEach(([formName, f]) => {
      it(`is {} when Recycle is unavailable (${envName}; ${formName})`, () => {
        expect(recycleBodyFields(f, env)).toStrictEqual({});
      });
    });

    it(`leaves today's POST/PUT body exactly as it is (${envName})`, () => {
      const today = todaysObj();
      const fields = recycleBodyFields(FORMS[0][1], env);
      expect(fields).toStrictEqual({});
      const body = { ...todaysObj(), ...fields };
      expect(body).toStrictEqual(today);
      expect(Object.keys(body)).toEqual(Object.keys(today));
      expect(Object.keys(body).filter((k) => k.indexOf("recycle") === 0)).toEqual([]);
    });
  });

  it("is recyclePayload(form) when Recycle is available", () => {
    FORMS.forEach(([, f]) => {
      expect(recycleBodyFields(f, ON_ENV)).toStrictEqual(recyclePayload(f));
    });
    expect(recycleBodyFields(FORMS[0][1], ON_ENV)).toStrictEqual(on("shuffle", 5, null, 6));
    expect(recycleBodyFields(FORMS[1][1], ON_ENV)).toStrictEqual(OFF);
    expect(recycleBodyFields(FORMS[2][1], ON_ENV)).toStrictEqual(OFF);
  });

  it("with the flag on, adds the five keys after today's keys without reordering them", () => {
    const today = todaysObj();
    const body = { ...todaysObj(), ...recycleBodyFields(FORMS[0][1], ON_ENV) };
    expect(Object.keys(body)).toEqual(Object.keys(today).concat(RECYCLE_KEYS));
    Object.keys(today).forEach((k) => expect(body[k]).toStrictEqual(today[k]));
  });

  describe("defaults to process.env", () => {
    const REAL = process.env.REACT_APP_RECYCLE_VOCAB;
    afterEach(() => {
      if (REAL === undefined) delete process.env.REACT_APP_RECYCLE_VOCAB;
      else process.env.REACT_APP_RECYCLE_VOCAB = REAL;
    });

    it("reads the flag from process.env when no env is passed", () => {
      process.env.REACT_APP_RECYCLE_VOCAB = "false";
      expect(recycleBodyFields(FORMS[0][1])).toStrictEqual({});
      process.env.REACT_APP_RECYCLE_VOCAB = "true";
      expect(recycleBodyFields(FORMS[0][1])).toStrictEqual(on("shuffle", 5, null, 6));
    });
  });
});

// ------------------------------------------------------------- R10: the rule

describe("normalizeRecycle (R10, the shared table)", () => {
  R10_CASES.forEach(([name, input, normalized]) => {
    it(name, () => {
      const frozen = deepFreeze(JSON.parse(JSON.stringify(input)));
      expect(normalizeRecycle(frozen)).toStrictEqual(normalized);
    });
  });

  it("returns only the five fields, ignoring the rest of the assignment", () => {
    const assignment = {
      id: "900",
      name: "Synthetic Assignment",
      type: "vocab list",
      vocabid: "vl9",
      published: 1,
      ...R10_CASES[4][1],
    };
    expect(normalizeRecycle(assignment)).toStrictEqual(on("list", 4, 4, 6));
    expect(Object.keys(normalizeRecycle({ id: "901", name: "x" })).sort()).toEqual([...RECYCLE_KEYS].sort());
  });
});

// ---------------------------------------------------------- R4: the save payload

describe("recyclePayload (R4)", () => {
  it("sends the five fields, blanks as null and digit strings as numbers", () => {
    expect(recyclePayload(form({
      recycleOrderSelection: ["shuffle"],
      recycleCounts: { noun: "5", verb: "", modifier: "6" },
    }))).toStrictEqual(on("shuffle", 5, null, 6));
    expect(recyclePayload(form())).toStrictEqual(on("list", 8, 8, 8));
    expect(recyclePayload(form({
      recycleCounts: { noun: "", verb: "", modifier: "50" },
    }))).toStrictEqual(on("list", null, null, 50));
    expect(recyclePayload(form({
      recycleCounts: { noun: "1", verb: "49", modifier: "" },
    }))).toStrictEqual(on("list", 1, 49, null));
  });

  it("sends the off form when Recycle Vocab is unchecked, even with valid counts", () => {
    expect(recyclePayload(form({ recycle: [] }))).toStrictEqual(OFF);
    expect(recyclePayload(form({
      recycle: [], recycleOrderSelection: ["shuffle"], recycleCounts: { noun: "4", verb: "4", modifier: "6" },
    }))).toStrictEqual(OFF);
  });

  ["passage", "free form"].forEach((type) => {
    it(`sends the off form for a ${type} assignment, even when checked with valid counts`, () => {
      expect(recyclePayload(form({ typeSelection: [type] }))).toStrictEqual(OFF);
      expect(recyclePayload(form({
        typeSelection: [type], recycleOrderSelection: ["shuffle"], recycleCounts: { noun: "4", verb: "", modifier: "6" },
      }))).toStrictEqual(OFF);
    });
  });

  it("sends the off form when no type is selected yet", () => {
    expect(recyclePayload(form({ typeSelection: [] }))).toStrictEqual(OFF);
  });

  it("goes through normalizeRecycle, so it is always valid or the off form", () => {
    expect(recyclePayload(form({ recycleCounts: { noun: "", verb: "", modifier: "" } }))).toStrictEqual(OFF);
    expect(recyclePayload(form({ recycleCounts: { noun: "0", verb: "8", modifier: "8" } }))).toStrictEqual(OFF);
    expect(recyclePayload(form({ recycleCounts: { noun: "8", verb: "51", modifier: "8" } }))).toStrictEqual(OFF);
    expect(recyclePayload(form({ recycleCounts: { noun: "8", verb: "8", modifier: "2.5" } }))).toStrictEqual(OFF);
    expect(recyclePayload(form({ recycleOrderSelection: [] }))).toStrictEqual(OFF);
    expect(recyclePayload(form({ recycleOrderSelection: ["random"] }))).toStrictEqual(OFF);
  });

  it("does not mutate the form", () => {
    const f = deepFreeze(form({ recycleCounts: { noun: "5", verb: "", modifier: "6" } }));
    expect(recyclePayload(f)).toStrictEqual(on("list", 5, null, 6));
  });
});

// ------------------------------------------------------------ R5: the edit form

describe("recycleFormFromAssignment (R5)", () => {
  const assignmentWith = (fields) => ({
    id: "900",
    name: "Synthetic Assignment",
    type: "vocab list",
    vocabid: "vl9",
    published: 1,
    ...fields,
  });

  it("shows seed 105's saved settings", () => {
    expect(recycleFormFromAssignment(assignmentWith(on("list", 4, 4, 6)))).toStrictEqual({
      recycle: ["on"],
      recycleOrderSelection: ["list"],
      recycleCounts: { noun: "4", verb: "4", modifier: "6" },
    });
  });

  it("turns null counts into blank strings", () => {
    expect(recycleFormFromAssignment(assignmentWith(on("shuffle", null, 1, 50)))).toStrictEqual({
      recycle: ["on"],
      recycleOrderSelection: ["shuffle"],
      recycleCounts: { noun: "", verb: "1", modifier: "50" },
    });
  });

  it("reads digit strings from the backend (decision 11)", () => {
    expect(recycleFormFromAssignment(assignmentWith({
      recycle: "1", recycleorder: "shuffle", recyclenoun: "8", recycleverb: null, recyclemodifier: "50",
    }))).toStrictEqual({
      recycle: ["on"],
      recycleOrderSelection: ["shuffle"],
      recycleCounts: { noun: "8", verb: "", modifier: "50" },
    });
  });

  it("an assignment saved before this change (no recycle fields) shows unchecked plus the defaults", () => {
    expect(recycleFormFromAssignment(assignmentWith({}))).toStrictEqual(FORM_DEFAULTS);
  });

  R10_CASES.forEach(([name, input, normalized]) => {
    it(`follows R10 for "${name}"`, () => {
      const result = recycleFormFromAssignment(assignmentWith(input));
      if (normalized.recycle === 0) {
        expect(result).toStrictEqual(FORM_DEFAULTS);
      } else {
        const str = (n) => (n === null ? "" : String(n));
        expect(result).toStrictEqual({
          recycle: ["on"],
          recycleOrderSelection: [normalized.recycleorder],
          recycleCounts: {
            noun: str(normalized.recyclenoun),
            verb: str(normalized.recycleverb),
            modifier: str(normalized.recyclemodifier),
          },
        });
      }
    });
  });
});

// ------------------------------------------------------------ R3: validation

describe("recycleCountError (R3)", () => {
  const counts = (noun, verb, modifier) => ({ noun, verb, modifier });
  const INVALID = ["0", "51", "2.5", "-1", "abc", "1e1"];
  const BASKETS = [
    ["noun", NOUN_MSG],
    ["verb", VERB_MSG],
    ["modifier", MOD_MSG],
  ];

  BASKETS.forEach(([basket, msg]) => {
    INVALID.forEach((bad) => {
      it(`${basket} ${JSON.stringify(bad)} gives the ${basket} message`, () => {
        const c = counts("8", "8", "8");
        c[basket] = bad;
        expect(recycleCountError(["on"], c)).toBe(msg);
      });
    });
  });

  it("all three blank gives the at-least-one message", () => {
    expect(recycleCountError(["on"], counts("", "", ""))).toBe(NONE_MSG);
  });

  it("whitespace-only counts are blank, so all three blank-after-trim is the at-least-one message", () => {
    expect(recycleCountError(["on"], counts(" ", "", "   "))).toBe(NONE_MSG);
  });

  it("checks noun, then verb, then modifier, and returns the first failure", () => {
    expect(recycleCountError(["on"], counts("0", "51", "abc"))).toBe(NOUN_MSG);
    expect(recycleCountError(["on"], counts("8", "51", "abc"))).toBe(VERB_MSG);
    expect(recycleCountError(["on"], counts("", "51", "abc"))).toBe(VERB_MSG);
    expect(recycleCountError(["on"], counts("", "", "abc"))).toBe(MOD_MSG);
    expect(recycleCountError(["on"], counts("abc", "", ""))).toBe(NOUN_MSG);
  });

  [" 8 ", "50", "1"].forEach((good) => {
    BASKETS.forEach(([basket]) => {
      it(`${JSON.stringify(good)} in ${basket} with two blanks is valid`, () => {
        const c = counts("", "", "");
        c[basket] = good;
        expect(recycleCountError(["on"], c)).toBeNull();
      });
    });
  });

  it("the defaults (three 8s) are valid", () => {
    expect(recycleCountError(["on"], counts("8", "8", "8"))).toBeNull();
    expect(recycleCountError(FORM_DEFAULTS.recycle.concat("on"), FORM_DEFAULTS.recycleCounts)).toBeNull();
  });

  it("is null whenever Recycle Vocab is unchecked, whatever the counts hold", () => {
    expect(recycleCountError([], counts("abc", "0", "51"))).toBeNull();
    expect(recycleCountError([], counts("", "", ""))).toBeNull();
    expect(recycleCountError([], counts("2.5", "-1", "1e1"))).toBeNull();
  });
});

// ------------------------------------------------------- R6 [PROPERTY]: round trip

describe("R6 [PROPERTY]: save -> load into the edit form -> save again sends the same five values", () => {
  const VALUES = [null, 1, 2, 8, 49, 50];
  const ORDERS = ["list", "shuffle"];
  const str = (n) => (n === null ? "" : String(n));
  const asDigitStrings = (fields) => ({
    recycle: String(fields.recycle),
    recycleorder: fields.recycleorder,
    recyclenoun: fields.recyclenoun === null ? null : String(fields.recyclenoun),
    recycleverb: fields.recycleverb === null ? null : String(fields.recycleverb),
    recyclemodifier: fields.recyclemodifier === null ? null : String(fields.recyclemodifier),
  });
  const savedAssignment = (fields) => ({
    id: "900", name: "Synthetic Assignment", type: "vocab list", vocabid: "vl9", published: 1, ...fields,
  });

  it("holds for every count triple in {null,1,2,8,49,50}^3 except all-null, x both orders (430 cases)", () => {
    let cases = 0;
    ORDERS.forEach((order) => {
      VALUES.forEach((n) => {
        VALUES.forEach((v) => {
          VALUES.forEach((m) => {
            if (n === null && v === null && m === null) return;
            cases += 1;
            const tag = `${order} ${n}/${v}/${m}`;

            // First save, from the wizard.
            const first = recyclePayload(form({
              recycleOrderSelection: [order],
              recycleCounts: { noun: str(n), verb: str(v), modifier: str(m) },
            }));
            expect([tag, first]).toStrictEqual([tag, on(order, n, v, m)]);

            // The backend stores it (R10), as numbers or as digit strings (decision 11).
            const stored = [
              normalizeRecycle(first),
              asDigitStrings(first),
              JSON.parse(JSON.stringify(normalizeRecycle(first))),
            ];
            stored.forEach((fields) => {
              // Edit Assignment loads it; the instructor saves without touching anything.
              const loaded = recycleFormFromAssignment(savedAssignment(fields));
              expect([tag, recycleCountError(loaded.recycle, loaded.recycleCounts)]).toEqual([tag, null]);
              const second = recyclePayload({ typeSelection: ["vocab list"], ...loaded });
              expect([tag, second]).toStrictEqual([tag, first]);
            });
          });
        });
      });
    });
    expect(cases).toBe(430);
  });

  it("the off form round-trips to the off form", () => {
    [
      form({ recycle: [] }),
      form({ typeSelection: ["passage"] }),
      form({ typeSelection: ["free form"] }),
      { typeSelection: ["vocab list"], ...FORM_DEFAULTS },
    ].forEach((f) => {
      const first = recyclePayload(f);
      expect(first).toStrictEqual(OFF);
      const loaded = recycleFormFromAssignment(savedAssignment(normalizeRecycle(first)));
      expect(loaded).toStrictEqual(FORM_DEFAULTS);
      expect(recyclePayload({ typeSelection: f.typeSelection, ...loaded })).toStrictEqual(OFF);
    });
  });
});
