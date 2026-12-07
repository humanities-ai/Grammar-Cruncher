import { buildExportPayload } from "./exportUtils";

// Tests for T5 of docs/specs/title-ii-ada/plan.md, R31: the exported
// gc-export-{assignmentId}.json is identical before and after the builder's
// keyboard work (same keys, same key order, same `mapping` grouping, same
// `source`). Written from the spec, before the module.
//
// The oracle below is a verbatim copy of the export logic in
// pages/Assignment/ConstructSentence.jsx as it stood before T5 (handleExport,
// eachSentencePart, posHasWords, clauseText, clausesAt), rewritten as pure
// functions over the same inputs. It must not be "fixed": it is the golden.
// No fast-check in Jest (plan C5): a case table plus 200 cases from a seeded
// generator written here. All words are synthetic placeholders.

// ── Oracle (pre-T5 export logic, as pure functions) ────────────────────────

function oraclePosHasWords(sentence, idx) {
  const d = sentence[idx];
  return d && d.text && d.text.length > 0 && d.text[0] !== "";
}

function oracleClausesAt(clauses, anchor) {
  return clauses.filter(c => c.after === anchor);
}

function oracleClauseText(clause) {
  return clause.tokens.map(t => t.value).join(" ").trim();
}

function oracleEachSentencePart({ sentence, positionList, clauses }, visit) {
  oracleClausesAt(clauses, -1).forEach(c => visit(oracleClauseText(c), c));
  positionList.forEach((pos, idx) => {
    if (oraclePosHasWords(sentence, idx)) {
      const words = sentence[idx].text.join(" ");
      const punc = pos.punctuation === "period" ? "." : pos.punctuation === "comma" ? "," : "";
      visit(words + punc, null);
    }
    oracleClausesAt(clauses, idx).forEach(c => visit(oracleClauseText(c), c));
  });
}

function oraclePayload({ assignment, sentence, positionList, clauses: placed }) {
  const faces = { WHO: [], WHAT: [], WHERE: [], WHEN: [], HOW: [], WHY: [] };
  positionList.forEach((pos, idx) => {
    if (oraclePosHasWords(sentence, idx) && pos.mapping && Object.prototype.hasOwnProperty.call(faces, pos.mapping)) {
      faces[pos.mapping].push(sentence[idx].text.join(" "));
    }
  });

  const entry = {};
  Object.entries(faces).forEach(([face, parts]) => {
    entry[face] = parts.join(" ");
  });

  const clauses = [];
  oracleEachSentencePart({ sentence, positionList, clauses: placed }, (text, clause) => {
    if (clause && text) clauses.push({ after: clause.after, text });
  });

  return {
    source: "grammar_cruncher",
    assignment_id: assignment.id,
    assignment_name: assignment.name,
    position_schema: positionList.map(p => ({ description: p.description, mapping: p.mapping || null })),
    entry,
    clauses,
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

// The component passes Redux state and props straight in; the builder must
// not write to them. Frozen inputs make any write throw (modules are strict).
function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

const pos = (description, mapping, punctuation = "none") =>
  mapping === undefined ? { description, punctuation } : { description, punctuation, mapping };
const words = (...text) => ({ text });
const clause = (id, after, ...values) => ({
  id: `clause-${id}`,
  after,
  tokens: values.map((value, i) => ({ id: `tok-${id}-${i}`, kind: "text", value })),
});

// Assignment 201's positions (apps/admin/mock-backend/seed.js): two share WHO.
const SEED_201 = [
  pos("Subjekt (Wer?)", "WHO"),
  pos("Verb (Was?)", "WHAT"),
  pos("Objekt (Wen/Was?)", "WHO"),
  pos("Adverbiale Bestimmung", "WHEN", "period"),
];
const A201 = { id: "201", name: "Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale" };

function input(assignment, positionList, sentence, clauses = []) {
  return deepFreeze({
    assignment: { ...assignment, position: positionList },
    sentence,
    positionList,
    clauses,
  });
}

function expectSameExport(args) {
  const expected = oraclePayload(args);
  const actual = buildExportPayload(args);
  expect(actual).toEqual(expected);
  // Key order included: the file is JSON.stringify(payload, null, 2).
  expect(JSON.stringify(actual, null, 2)).toBe(JSON.stringify(expected, null, 2));
  expect(JSON.stringify(actual)).toBe(JSON.stringify(expected));
}

// ── Case table ───────────────────────────────────────────────────────────────

const CASES = [
  ["nothing placed (empty sentence object)", input(A201, SEED_201, {})],
  ["every slot holds the [\"\"] clear sentinel", input(A201, SEED_201, {
    0: words(""), 1: words(""), 2: words(""), 3: words(""),
  })],
  ["cleared slots store text: []", input(A201, SEED_201, { 0: words(), 1: words() })],
  ["a slot whose first word is \"\" counts as empty", input(A201, SEED_201, {
    0: words("", "Professorin"), 1: words("erklären"),
  })],
  ["one word per position", input(A201, SEED_201, {
    0: words("Professorin"), 1: words("erklären"), 2: words("Grammatik"), 3: words("heute"),
  })],
  ["two positions share WHO: joined in position order", input(A201, SEED_201, {
    0: words("die", "Professorin"), 1: words("erklärt"), 2: words("die", "Grammatik"),
  })],
  ["only the second WHO position is filled", input(A201, SEED_201, { 2: words("Kind") })],
  ["several words in one position", input(A201, SEED_201, {
    0: words("die", "Professorin"), 3: words("jeden Tag", "in der Bibliothek"),
  })],
  ["a blank mapping is dropped from entry and null in the schema", input(A201, [
    pos("Subjekt", "WHO"), pos("Siebte Position", ""), pos("Verb", "WHAT"),
  ], { 0: words("Kind"), 1: words("schnell"), 2: words("lesen") })],
  ["an unknown mapping is dropped from entry but kept in the schema", input(A201, [
    pos("Subjekt", "WHO"), pos("Komisch", "WHOM"), pos("Klein", "who"),
  ], { 0: words("Kind"), 1: words("oft"), 2: words("Buch") })],
  ["a missing or null mapping reads as null in the schema", input(A201, [
    pos("Ohne", undefined), pos("Null", null), pos("Verb", "WHAT"),
  ], { 0: words("Kind"), 1: words("Buch"), 2: words("lesen") })],
  ["inherited property names are not faces", input(A201, [
    pos("A", "toString"), pos("B", "hasOwnProperty"), pos("C", "__proto__"), pos("D", "constructor"), pos("E", "HOW"),
  ], { 0: words("eins"), 1: words("zwei"), 2: words("drei"), 3: words("vier"), 4: words("gern") })],
  ["all six faces in order, whatever the position order", input(A201, [
    pos("why", "WHY"), pos("how", "HOW"), pos("when", "WHEN"),
    pos("where", "WHERE"), pos("what", "WHAT"), pos("who", "WHO"),
  ], { 0: words("deshalb"), 1: words("gern"), 2: words("heute"), 3: words("zu Hause"), 4: words("lernen"), 5: words("Kind") })],
  ["punctuation never reaches entry or clauses", input(A201, [
    pos("Subjekt", "WHO", "comma"), pos("Verb", "WHAT", "period"), pos("Rest", "WHEN", "none"),
  ], { 0: words("Kind"), 1: words("lesen"), 2: words("heute") }, [clause(1, 0, "weil"), clause(2, 1, "und", "dann")])],
  ["punctuation characters inside words survive", input(A201, SEED_201, {
    0: words("Kind,"), 1: words("liest."), 2: words("„Buch“", "(neu)"), 3: words("heute?!"),
  })],
  ["characters JSON must escape", input(A201, SEED_201, {
    0: words("Zitat \"hier\""), 1: words("back\\slash"), 2: words("tab\there"), 3: words("zeile\nzwei"),
  })],
  ["a clause anchored before the first position (-1)", input(A201, SEED_201, {
    0: words("Professorin"), 1: words("erklärt"),
  }, [clause(1, -1, "Heute")])],
  ["a clause in the middle", input(A201, SEED_201, {
    0: words("Professorin"), 1: words("erklärt"), 2: words("Grammatik"),
  }, [clause(1, 1, "weil", "sie", "es", "mag")])],
  ["clauses at -1, mid and end, listed out of reading order", input(A201, SEED_201, {
    0: words("Kind"), 1: words("liest"), 3: words("heute"),
  }, [clause(1, 3, "am", "Abend"), clause(2, -1, "Also"), clause(3, 1, "gern")])],
  ["two clauses on one anchor keep their list order", input(A201, SEED_201, {
    0: words("Kind"),
  }, [clause(1, 0, "zweite"), clause(2, 0, "erste")])],
  ["a clause anchored to an empty position still exports", input(A201, SEED_201, {
    0: words("Kind"),
  }, [clause(1, 2, "trotzdem")])],
  ["a clause with no sentence words at all", input(A201, SEED_201, {}, [clause(1, -1, "nur", "das")])],
  ["a clause past the last position is not exported", input(A201, SEED_201, {
    0: words("Kind"),
  }, [clause(1, 7, "weg"), clause(2, -2, "auch weg")])],
  ["an empty or whitespace-only clause is not exported", input(A201, SEED_201, {
    0: words("Kind"),
  }, [clause(1, 0), clause(2, 1, " ", ""), clause(3, 2, "  da  ")])],
  ["clause tokens are joined with spaces and trimmed at the ends only", input(A201, SEED_201, {}, [
    clause(1, -1, "  vorne", "mitte  ", "", "hinten "),
  ])],
  ["a sentence entry past the position list is ignored", input(A201, SEED_201.slice(0, 2), {
    0: words("Kind"), 1: words("liest"), 2: words("Buch"), 3: words("heute"),
  })],
  ["no positions at all", input(A201, [], { 0: words("Kind") }, [clause(1, -1, "allein")])],
  ["numeric assignment id and missing name", input({ id: 105 }, SEED_201, { 1: words("lesen") })],
  ["assignment 101's shape: two WHO positions, second ends in a period", input(
    { id: "101", name: "Nominative Case: der/die/das" },
    [pos("Article", "WHO"), pos("Noun", "WHO", "period")],
    { 0: words("der"), 1: words("Hund") },
  )],
];

describe("buildExportPayload (R31): case table", () => {
  test.each(CASES)("%s", (_name, args) => {
    expectSameExport(args);
  });

  test("the payload's top-level keys, in order", () => {
    const args = CASES[4][1];
    expect(Object.keys(buildExportPayload(args))).toEqual([
      "source", "assignment_id", "assignment_name", "position_schema", "entry", "clauses",
    ]);
    expect(Object.keys(buildExportPayload(args).entry)).toEqual(["WHO", "WHAT", "WHERE", "WHEN", "HOW", "WHY"]);
    expect(buildExportPayload(args).source).toBe("grammar_cruncher");
  });
});

// ── Seeded generator ─────────────────────────────────────────────────────────

const SEED = 20261207;
const GENERATED = 200;

// mulberry32: small, deterministic, good enough to spread cases.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAPPINGS = ["WHO", "WHAT", "WHERE", "WHEN", "HOW", "WHY", "WHO", "WHAT", "", null, undefined, "who", "WHOM", "toString"];
const PUNCTUATION = ["none", "period", "comma", undefined, "semicolon"];
const WORDS = [
  "Professorin", "Kind", "Buch", "Grammatik", "erklären", "lesen", "heute", "oft",
  "in der Bibliothek", "jeden Tag", "schnell", "der", "die", "das", "Schülerin",
  "„Zitat“", "Kind,", "fertig.", "a\"b", "c\\d", " ", "",
];
const TOKENS = ["weil", "dass", "und", "sie", "es", "mag", " ", "", "  dann  ", "ob", "Hund"];

function generateCase(next, n) {
  const pick = arr => arr[Math.floor(next() * arr.length)];
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));

  const count = int(0, 7);
  const positionList = Array.from({ length: count }, (_, i) =>
    pos(`Position ${i + 1}`, pick(MAPPINGS), pick(PUNCTUATION))
  );

  const sentence = {};
  for (let idx = 0; idx < count + 2; idx++) {
    const roll = next();
    if (roll < 0.25) continue;                       // never touched
    if (roll < 0.35) sentence[idx] = words("");      // cleared: the sentinel
    else if (roll < 0.4) sentence[idx] = words();    // cleared: empty array
    else sentence[idx] = words(...Array.from({ length: int(1, 3) }, () => pick(WORDS)));
  }

  const clauses = Array.from({ length: int(0, 4) }, (_, i) =>
    clause(`${n}-${i}`, int(-2, count + 1), ...Array.from({ length: int(0, 4) }, () => pick(TOKENS)))
  );

  const assignment = next() < 0.8 ? { id: String(int(100, 299)), name: `Synthetic ${n}` } : { id: int(1, 9) };
  return input(assignment, positionList, sentence, clauses);
}

describe(`buildExportPayload (R31): ${GENERATED} generated cases, seed ${SEED}`, () => {
  const next = rng(SEED);
  const generated = Array.from({ length: GENERATED }, (_, n) => [n, generateCase(next, n)]);

  test("the generator covers the edge cases it is meant to", () => {
    const all = generated.map(([, args]) => args);
    const some = pred => all.some(pred);
    expect(some(a => a.clauses.some(c => c.after === -1))).toBe(true);
    expect(some(a => a.clauses.some(c => c.after >= 0 && c.after < a.positionList.length))).toBe(true);
    expect(some(a => Object.values(a.sentence).some(d => d.text.length === 1 && d.text[0] === ""))).toBe(true);
    expect(some(a => a.positionList.filter(p => p.mapping === "WHO").length > 1)).toBe(true);
    expect(some(a => a.positionList.some(p => p.mapping === ""))).toBe(true);
    expect(some(a => a.positionList.some(p => p.mapping === "WHOM"))).toBe(true);
  });

  test.each(generated)("generated case %i matches the oracle", (_n, args) => {
    expectSameExport(args);
  });
});
