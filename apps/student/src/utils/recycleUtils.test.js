import { readRecycle, basketOrder, pageView, nextPage, basketView } from "./recycleUtils";

// Tests for T3a of docs/specs/vocab-recycle/plan.md: the student side of R10
// and the paging rules R14-R17. Written from the spec, before the module.
// Properties are exhaustive bounded loops (no fast-check): P 1-60 x N 1-50 x
// (list + 25 seeded shuffles). All words are synthetic placeholders.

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

// How the student reads the table (plan.md): null when normalized is OFF,
// otherwise { order, counts: { wer, was, grabBag } } mapped from normalized.
const EMPTY_VOCAB = { nounlist: [], verblist: [], modifierlist: [] };
const isOff = (n) => n.recycle === 0;
const expectedRead = (n) =>
  isOff(n)
    ? null
    : { order: n.recycleorder, counts: { wer: n.recyclenoun, was: n.recycleverb, grabBag: n.recyclemodifier } };
const ON_CASES = R10_CASES.filter(([, , n]) => !isOff(n));
const OFF_CASES = R10_CASES.filter(([, , n]) => isOff(n));

// mulberry32: a tiny seeded PRNG, so every run generates the same cases and a
// failure can be replayed from the seed in its message.
const SEED = 0x5eed2026;
const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const SEEDS = Array.from({ length: 25 }, (_, k) => SEED + k);

const P_MAX = 60;
const N_MAX = 50;
const KEYS = ["wer", "was", "grabBag"];

const range = (n) => Array.from({ length: n }, (_, i) => i);
const makeWords = (n, prefix = "w") =>
  Object.freeze(range(n).map((i) => Object.freeze({ id: `${prefix}-${i}`, spelling: `${prefix}${i}` })));
const pick = (words, indices) => {
  const out = [];
  for (let i = 0; i < indices.length; i += 1) out.push(words[indices[i]]);
  return out;
};
const isPermutation = (arr, n) => {
  if (!Array.isArray(arr) || arr.length !== n) return false;
  const seen = new Array(n).fill(false);
  for (let i = 0; i < arr.length; i += 1) {
    const v = arr[i];
    if (!Number.isInteger(v) || v < 0 || v >= n || seen[v]) return false;
    seen[v] = true;
  }
  return true;
};
const sameIds = (a, b) => a.length === b.length && a.every((w, i) => w === b[i]);
const footerOf = (v) => ({ start: v.start, end: v.end, total: v.total, pages: v.pages });

// Every order the properties run against: list, plus one shuffle per seed.
const ORDER_KINDS = [{ label: "list", order: "list", seed: null }].concat(
  SEEDS.map((seed) => ({ label: `shuffle seed ${seed}`, order: "shuffle", seed }))
);
const orderFor = (kind, p) =>
  kind.order === "list" ? basketOrder(p, "list") : basketOrder(p, "shuffle", mulberry32(kind.seed + p * 7919));

const MAX_REPORTED = 20;
const report = (failures, msg) => {
  if (failures.length < MAX_REPORTED) failures.push(msg);
};

describe("readRecycle: the shared R10 table", () => {
  it.each(R10_CASES)("%s", (name, input, normalized) => {
    expect(readRecycle({ ...input, vocab: EMPTY_VOCAB })).toEqual(expectedRead(normalized));
  });

  it("maps recyclenoun to wer, recycleverb to was and recyclemodifier to grabBag", () => {
    const a = { recycle: 1, recycleorder: "shuffle", recyclenoun: 3, recycleverb: 5, recyclemodifier: 7, vocab: EMPTY_VOCAB };
    expect(readRecycle(a)).toEqual({ order: "shuffle", counts: { wer: 3, was: 5, grabBag: 7 } });
  });

  it("reads digit-string counts as JSON numbers", () => {
    const a = { recycle: "1", recycleorder: "list", recyclenoun: "8", recycleverb: "1", recyclemodifier: "50", vocab: EMPTY_VOCAB };
    const r = readRecycle(a);
    expect(r).toEqual({ order: "list", counts: { wer: 8, was: 1, grabBag: 50 } });
    expect(KEYS.map((k) => typeof r.counts[k])).toEqual(["number", "number", "number"]);
  });
});

describe("readRecycle: no vocab means off (passage and free form)", () => {
  it.each(ON_CASES)("is null for %s when vocab is null", (name, input) => {
    expect(readRecycle({ ...input, vocab: null })).toBeNull();
  });

  it.each(ON_CASES)("is null for %s when vocab is missing", (name, input) => {
    expect(readRecycle({ ...input })).toBeNull();
  });

  it("is null for a passage-shaped assignment even with settings on", () => {
    const passage = {
      ...on("list", 4, 4, 6),
      id: "900",
      type: "passage",
      passage: "Der Hund läuft schnell nach Hause .",
      vocab: null,
    };
    expect(readRecycle(passage)).toBeNull();
  });

  it("is null for a free-form-shaped assignment even with settings on", () => {
    const freeForm = { ...on("shuffle", 8, 8, 8), id: "901", type: "free form", passage: "", vocab: null };
    expect(readRecycle(freeForm)).toBeNull();
  });

  it("is null for a falsy or still-loading assignment", () => {
    expect(readRecycle(null)).toBeNull();
    expect(readRecycle(undefined)).toBeNull();
    // getReducer's initial assignment is [] (the loading gate).
    expect(readRecycle([])).toBeNull();
  });
});

describe("basketOrder", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("is the identity for list, P 0-60", () => {
    for (let p = 0; p <= P_MAX; p += 1) {
      expect(basketOrder(p, "list")).toEqual(range(p));
    }
  });

  it("R15: shuffle is a permutation of 0..P-1, P 0-60 x 25 seeds", () => {
    const failures = [];
    for (let p = 0; p <= P_MAX; p += 1) {
      for (let s = 0; s < SEEDS.length; s += 1) {
        const order = basketOrder(p, "shuffle", mulberry32(SEEDS[s]));
        if (!isPermutation(order, p)) report(failures, `P=${p} seed=${SEEDS[s]}: ${JSON.stringify(order)}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("R15: the same seed gives the same order", () => {
    const failures = [];
    for (let p = 0; p <= P_MAX; p += 1) {
      for (let s = 0; s < SEEDS.length; s += 1) {
        const a = basketOrder(p, "shuffle", mulberry32(SEEDS[s]));
        const b = basketOrder(p, "shuffle", mulberry32(SEEDS[s]));
        if (JSON.stringify(a) !== JSON.stringify(b)) report(failures, `P=${p} seed=${SEEDS[s]}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("R15: shuffle uses the random it is given (orders vary by seed)", () => {
    const orders = SEEDS.map((seed) => basketOrder(10, "shuffle", mulberry32(seed)).join(","));
    expect(new Set(orders).size).toBeGreaterThan(1);
    expect(orders.every((o) => o === range(10).join(","))).toBe(false);
  });

  it("R15: shuffle stays a permutation at the edges of random's [0, 1) range", () => {
    expect(isPermutation(basketOrder(21, "shuffle", () => 0), 21)).toBe(true);
    expect(isPermutation(basketOrder(21, "shuffle", () => 0.9999999999), 21)).toBe(true);
  });

  it("R15: shuffle defaults to Math.random", () => {
    const spy = jest.spyOn(Math, "random").mockImplementation(mulberry32(SEED));
    const order = basketOrder(12, "shuffle");
    expect(spy).toHaveBeenCalled();
    expect(isPermutation(order, 12)).toBe(true);
  });

  it("R15: paging never calls random, so pressing Recycle never reshuffles", () => {
    const words = makeWords(21, "mod");
    const order = Object.freeze(basketOrder(21, "shuffle", mulberry32(SEED)));
    const before = order.slice();
    const spy = jest.spyOn(Math, "random");
    let page = 0;
    const pages = Math.ceil(21 / 6);
    for (let step = 0; step < pages * 3; step += 1) {
      pageView(order, page, 6);
      basketView(words, 6, order, page);
      page = nextPage(page, pages);
    }
    expect(spy).not.toHaveBeenCalled();
    expect(order).toEqual(before);
  });
});

describe("pageView and nextPage", () => {
  it("nextPage steps forward and wraps after the last page", () => {
    expect(nextPage(0, 4)).toBe(1);
    expect(nextPage(1, 4)).toBe(2);
    expect(nextPage(2, 4)).toBe(3);
    expect(nextPage(3, 4)).toBe(0);
    expect(nextPage(0, 1)).toBe(0);
  });

  it("pageView gives a short last page with 1-based, inclusive start and end", () => {
    expect(pageView(range(21), 3, 6)).toEqual({ indices: [18, 19, 20], start: 19, end: 21, total: 21, pages: 4 });
    expect(pageView(range(21), 0, 6)).toEqual({ indices: [0, 1, 2, 3, 4, 5], start: 1, end: 6, total: 21, pages: 4 });
  });

  it("pageView pages through the order's entries, not positions", () => {
    expect(pageView([4, 2, 0, 3, 1], 0, 2)).toEqual({ indices: [4, 2], start: 1, end: 2, total: 5, pages: 3 });
    expect(pageView([4, 2, 0, 3, 1], 1, 2)).toEqual({ indices: [0, 3], start: 3, end: 4, total: 5, pages: 3 });
    expect(pageView([4, 2, 0, 3, 1], 2, 2)).toEqual({ indices: [1], start: 5, end: 5, total: 5, pages: 3 });
  });

  it("pageView does not mutate the order", () => {
    const order = Object.freeze([4, 2, 0, 3, 1]);
    expect(() => pageView(order, 0, 2)).not.toThrow();
    expect(order).toEqual([4, 2, 0, 3, 1]);
  });

  // R14 [PROPERTY], exhaustive: P 1-60 x N 1-50 x (list + 25 shuffle seeds).
  it("R14: first page plus ceil(P/N)-1 presses show every word once, each page holds 1..N, then it wraps", () => {
    const failures = [];
    for (let k = 0; k < ORDER_KINDS.length; k += 1) {
      const kind = ORDER_KINDS[k];
      for (let p = 1; p <= P_MAX; p += 1) {
        const order = orderFor(kind, p);
        const words = makeWords(p);
        for (let n = 1; n <= N_MAX; n += 1) {
          const where = `${kind.label} P=${p} N=${n}`;
          const pages = Math.ceil(p / n);
          const seen = new Array(p).fill(0);
          let page = 0;
          let first = null;
          for (let step = 0; step < pages; step += 1) {
            const v = pageView(order, page, n);
            if (step === 0) first = v.indices;
            if (v.total !== p) report(failures, `${where} page ${page}: total ${v.total}`);
            if (v.pages !== pages) report(failures, `${where} page ${page}: pages ${v.pages}, want ${pages}`);
            if (v.indices.length < 1 || v.indices.length > n) {
              report(failures, `${where} page ${page}: holds ${v.indices.length}`);
            }
            if (v.start !== page * n + 1 || v.end !== v.start + v.indices.length - 1) {
              report(failures, `${where} page ${page}: start ${v.start} end ${v.end}`);
            }
            for (let i = 0; i < v.indices.length; i += 1) {
              const idx = v.indices[i];
              if (Number.isInteger(idx) && idx >= 0 && idx < p) seen[idx] += 1;
              else report(failures, `${where} page ${page}: bad index ${idx}`);
            }
            // basketView agrees with pageView: pages when P > N, identity otherwise (R12, R17).
            const bv = basketView(words, n, order, page);
            if (p > n) {
              if (!sameIds(bv.words, pick(words, v.indices))) report(failures, `${where} page ${page}: basketView words`);
              if (JSON.stringify(bv.footer) !== JSON.stringify(footerOf(v))) {
                report(failures, `${where} page ${page}: footer ${JSON.stringify(bv.footer)}`);
              }
            } else if (bv.words !== words || bv.footer !== null) {
              report(failures, `${where}: P <= N must be identity with no footer`);
            }
            page = nextPage(page, pages);
          }
          if (page !== 0) report(failures, `${where}: next press went to page ${page}, not 0`);
          const again = pageView(order, page, n).indices;
          if (first === null || again.join(",") !== first.join(",")) report(failures, `${where}: wrap did not show the first page`);
          if (seen.some((c) => c !== 1)) report(failures, `${where}: coverage ${seen.join("")}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

describe("basketView", () => {
  const order21 = basketOrder(21, "list");
  const mods21 = makeWords(21, "mod");

  it("R17: a null or undefined N shows every word, same array, no footer, even under shuffle", () => {
    const shuffled = basketOrder(21, "shuffle", mulberry32(SEED));
    for (const count of [null, undefined]) {
      for (const page of [0, 1, 3, 9]) {
        const v = basketView(mods21, count, shuffled, page);
        expect(v.words).toBe(mods21);
        expect(v.footer).toBeNull();
      }
    }
  });

  it("R17: P <= N shows every word in list order with no footer, even under shuffle", () => {
    const six = makeWords(6, "n");
    const shuffled6 = basketOrder(6, "shuffle", mulberry32(SEED));
    expect(basketView(six, 6, shuffled6, 0)).toEqual({ words: six, footer: null });
    expect(basketView(six, 6, shuffled6, 0).words).toBe(six);
    expect(basketView(six, 50, shuffled6, 2).words).toBe(six);
    expect(basketView(six, 50, shuffled6, 2).footer).toBeNull();
  });

  it("R17: an empty basket (P = 0) returns [] and no footer", () => {
    const empty = makeWords(0);
    for (const count of [null, 1, 6, 50]) {
      const v = basketView(empty, count, basketOrder(0, "shuffle", mulberry32(SEED)), 0);
      expect(v.words).toBe(empty);
      expect(v.words).toEqual([]);
      expect(v.footer).toBeNull();
    }
  });

  it("R17: a basket that doesn't page is untouched while the others page", () => {
    const rec = readRecycle({ recycle: 1, recycleorder: "shuffle", recyclenoun: null, recycleverb: 4, recyclemodifier: 50, vocab: EMPTY_VOCAB });
    const baskets = { wer: makeWords(8, "noun"), was: makeWords(9, "verb"), grabBag: mods21 };
    const views = {};
    KEYS.forEach((key, i) => {
      const order = basketOrder(baskets[key].length, rec.order, mulberry32(SEED + i));
      views[key] = basketView(baskets[key], rec.counts[key], order, 0);
    });
    expect(views.wer.words).toBe(baskets.wer);
    expect(views.wer.footer).toBeNull();
    expect(views.grabBag.words).toBe(baskets.grabBag);
    expect(views.grabBag.footer).toBeNull();
    expect(views.was.words).toHaveLength(4);
    expect(views.was.footer).toEqual({ start: 1, end: 4, total: 9, pages: 3 });
  });

  it("R12: a paging basket shows the page's words in its order, with the footer", () => {
    const five = makeWords(5, "v");
    const order = [4, 2, 0, 3, 1];
    expect(basketView(five, 2, order, 0)).toEqual({ words: [five[4], five[2]], footer: { start: 1, end: 2, total: 5, pages: 3 } });
    expect(basketView(five, 2, order, 1)).toEqual({ words: [five[0], five[3]], footer: { start: 3, end: 4, total: 5, pages: 3 } });
    expect(basketView(five, 2, order, 2)).toEqual({ words: [five[1]], footer: { start: 5, end: 5, total: 5, pages: 3 } });
  });

  it("R12: paging does not mutate the words or the order", () => {
    const words = makeWords(21, "mod");
    const order = Object.freeze(basketOrder(21, "shuffle", mulberry32(SEED)));
    const ids = words.map((w) => w.id);
    const orderCopy = order.slice();
    expect(() => basketView(words, 6, order, 2)).not.toThrow();
    expect(words.map((w) => w.id)).toEqual(ids);
    expect(order).toEqual(orderCopy);
  });

  it("takes page modulo the number of pages", () => {
    expect(basketView(mods21, 6, order21, 4)).toEqual(basketView(mods21, 6, order21, 0));
    expect(basketView(mods21, 6, order21, 5)).toEqual(basketView(mods21, 6, order21, 1));
    expect(basketView(mods21, 6, order21, 7)).toEqual(basketView(mods21, 6, order21, 3));
    expect(basketView(mods21, 6, order21, 5).footer).toEqual({ start: 7, end: 12, total: 21, pages: 4 });
  });

  it("R13: vl3's 21 modifiers at N = 6 show 1-6, 7-12, 13-18, 19-21, then wrap to 1-6", () => {
    const pages = 4;
    const seenFooters = [];
    const seenWords = [];
    let page = 0;
    for (let step = 0; step < pages + 1; step += 1) {
      const v = basketView(mods21, 6, order21, page);
      seenFooters.push(v.footer);
      seenWords.push(v.words.map((w) => w.id));
      page = nextPage(page, v.footer.pages);
    }
    expect(seenFooters).toEqual([
      { start: 1, end: 6, total: 21, pages: 4 },
      { start: 7, end: 12, total: 21, pages: 4 },
      { start: 13, end: 18, total: 21, pages: 4 },
      { start: 19, end: 21, total: 21, pages: 4 },
      { start: 1, end: 6, total: 21, pages: 4 },
    ]);
    expect(seenWords.map((ids) => ids.length)).toEqual([6, 6, 6, 3, 6]);
    expect(seenWords[0]).toEqual(["mod-0", "mod-1", "mod-2", "mod-3", "mod-4", "mod-5"]);
    expect(seenWords[3]).toEqual(["mod-18", "mod-19", "mod-20"]);
    expect(seenWords[4]).toEqual(seenWords[0]);
  });

  it("R13: seed 105's other baskets page 4/4 (Wer?, 8 nouns) and 4/4/1 (Was?, 9 verbs)", () => {
    const sizes = (words, n) => {
      const out = [];
      const pages = Math.ceil(words.length / n);
      let page = 0;
      for (let step = 0; step < pages; step += 1) {
        out.push(basketView(words, n, basketOrder(words.length, "list"), page).words.length);
        page = nextPage(page, pages);
      }
      return out;
    };
    expect(sizes(makeWords(8, "noun"), 4)).toEqual([4, 4]);
    expect(sizes(makeWords(9, "verb"), 4)).toEqual([4, 4, 1]);
  });

  // R16 [PROPERTY]: off by R10, or no vocab, means today's baskets for P 0-60.
  it("R16: settings off or no vocab leave every basket untouched with no footer, P 0-60", () => {
    const offAssignments = OFF_CASES.map(([name, input]) => ({ label: name, a: { ...input, vocab: EMPTY_VOCAB } }))
      .concat(ON_CASES.map(([name, input]) => ({ label: `${name}, vocab null`, a: { ...input, vocab: null } })))
      .concat([{ label: "passage", a: { ...on("list", 4, 4, 6), type: "passage", passage: "Ich esse heute .", vocab: null } }]);
    const failures = [];
    for (let c = 0; c < offAssignments.length; c += 1) {
      const { label, a } = offAssignments[c];
      const rec = readRecycle(a);
      if (rec !== null) report(failures, `${label}: readRecycle gave ${JSON.stringify(rec)}`);
      for (let p = 0; p <= P_MAX; p += 1) {
        const words = makeWords(p);
        const orders = [undefined, basketOrder(p, "list"), basketOrder(p, "shuffle", mulberry32(SEED + p))];
        for (let k = 0; k < KEYS.length; k += 1) {
          // What the component does: a basket's N comes from readRecycle, or null.
          const count = rec ? rec.counts[KEYS[k]] : null;
          for (let o = 0; o < orders.length; o += 1) {
            for (const page of [0, 1, 5]) {
              const v = basketView(words, count, orders[o], page);
              if (v.words !== words || v.footer !== null) {
                report(failures, `${label} ${KEYS[k]} P=${p} order#${o} page ${page}: not identity`);
              }
            }
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
