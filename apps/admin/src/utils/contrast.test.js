// Tests for T10 of docs/specs/title-ii-ada/plan.md: the admin colour pair table (R26; design.md
// "Colour pair table"; R14's 3:1 focus ring; R27's selected-state border). Written from the spec,
// before the token change, on the model of the student's T4 test (apps/student/src/utils/
// contrast.test.js). Admin keeps its own drifted copy of the tokens, so this reads admin's file.
//
// Reads styles/abstracts/variables.scss, parses every `$name: rgb(r, g, b);` token, and checks
// each PAIRS row against the WCAG 2.x relative-luminance contrast ratio. A later token edit that
// breaks a pair fails `npm test`.
//
// Rows hold the tokens the fix is meant to use (design.md "Proposed" column): the focus ring is
// `2px solid $blue-40` (the new `$blue-40: rgb(31, 100, 150)`), the checked radio is a `$orange-40`
// fill with a `$black-60` border, the selected filter button keeps a `$black-60` border. The
// backgrounds are admin's real light surfaces: `.main__container` and `.modal` are `$white-60`;
// `.form-container`, the DataTable, cards and the unselected radio and filter buttons are `$white-70`;
// the search filter panel (`.filter`) is `$white-50`. `#fff` appears where design.md says "on white".
//
// Not covered here, on purpose (see the T10 hand-off): the focus ring on admin's dark surfaces
// (the nav, `$black-40`/`$black-30`; `.header` and `.card--dark`), where `$blue-40` cannot reach
// 3:1 and design.md leaves the ring colour to the implementer; and the `.disabled-btn` text, which
// T10 fixes by token only if that keeps an inoperable control looking inactive (plan.md T10).

const fs = require("fs");
const path = require("path");

const STYLES = path.join(__dirname, "..", "styles");
const VARIABLES = path.join(STYLES, "abstracts", "variables.scss");

function parseTokens(scss) {
  const tokens = {};
  const re = /^\s*(\$[a-z0-9-]+)\s*:\s*rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)\s*;/gim;
  let m;
  while ((m = re.exec(scss)) !== null) {
    tokens[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return tokens;
}

const TOKENS = parseTokens(fs.readFileSync(VARIABLES, "utf8"));

function parseHex(hex) {
  let h = hex.slice(1);
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

// Returns [r, g, b] for a token name or a #hex literal, or null if the token is not defined.
function resolve(colour) {
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(colour)) return parseHex(colour);
  return Object.prototype.hasOwnProperty.call(TOKENS, colour) ? TOKENS[colour] : null;
}

// WCAG 2.x relative luminance and contrast ratio (the 0.03928 threshold is the one WCAG states).
function luminance([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// WCAG floors per kind: 1.4.3 normal text 4.5, large text 3; 1.4.11 UI components and states 3.
const FLOOR = { text: 4.5, large: 3, ui: 3 };

// [use, fg, bg, kind, min]
const PAIRS = [
  // design.md "Colour pair table", the rows that apply to admin
  ["muted text on white", "$black-60", "#fff", "text", 4.5],
  ["small blue text and links on white", "$blue-40", "#fff", "text", 4.5],
  ["focus ring on white", "$blue-40", "#fff", "ui", 3],
  ["focus ring on $white-60", "$blue-40", "$white-60", "ui", 3],
  ["focus ring on $blue-60", "$blue-40", "$blue-60", "ui", 3],
  ["checked radio fill on white", "$orange-40", "#fff", "ui", 3],
  ["checked radio border on white", "$black-60", "#fff", "ui", 3],
  ["selected filter button border on white", "$black-60", "#fff", "ui", 3],

  // The focus ring on admin's other light surfaces
  ["focus ring on $white-70 (form container, DataTable, cards, buttons)", "$blue-40", "$white-70", "ui", 3],
  ["focus ring on $white-50 (the search filter panel, .filter)", "$blue-40", "$white-50", "ui", 3],

  // The checked radio on the surfaces it sits on: its own $white-70 inset ring, the form container
  // ($white-70) and the main container ($white-60)
  ["checked radio fill on its $white-70 inset ring and the form container", "$orange-40", "$white-70", "ui", 3],
  ["checked radio fill on the main container ($white-60)", "$orange-40", "$white-60", "ui", 3],
  ["checked radio border on the form container ($white-70)", "$black-60", "$white-70", "ui", 3],
  ["checked radio border on the main container ($white-60)", "$black-60", "$white-60", "ui", 3],

  // The selected filter button sits in the search filter panel
  ["selected filter button border on the filter panel (.filter, $white-50)", "$black-60", "$white-50", "ui", 3],
];

describe("contrast helper (WCAG 2.x formula)", () => {
  it("gives 21:1 for black on white and 1:1 for a colour on itself", () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrast([84, 89, 94], [84, 89, 94])).toBeCloseTo(1, 5);
  });

  it("is symmetric and reads #fff / #ffffff alike", () => {
    expect(resolve("#fff")).toEqual([255, 255, 255]);
    expect(resolve("#ffffff")).toEqual([255, 255, 255]);
    expect(contrast([41, 128, 185], [255, 255, 255])).toBeCloseTo(contrast([255, 255, 255], [41, 128, 185]), 10);
  });

  it("matches design.md's published ratios for tokens both apps already share", () => {
    // design.md: $black-60 on white 7.08, $orange-40 fill 5.55, $black-80 on white 2.69 (today)
    expect(contrast([84, 89, 94], [255, 255, 255])).toBeCloseTo(7.08, 2);
    expect(contrast([173, 75, 0], [255, 255, 255])).toBeCloseTo(5.55, 2);
    expect(contrast([155, 158, 161], [255, 255, 255])).toBeCloseTo(2.69, 2);
  });
});

describe("admin variables.scss colour tokens", () => {
  it("parses at least 30 rgb() colour tokens, so an empty parse cannot pass", () => {
    expect(Object.keys(TOKENS).length).toBeGreaterThanOrEqual(30);
  });
});

describe("admin colour pair table (R26)", () => {
  it.each(PAIRS)("%s: %s on %s (%s) >= %d:1", (use, fg, bg, kind, min) => {
    // A row's minimum may never sit below the WCAG floor for its kind.
    expect(FLOOR).toHaveProperty([kind]);
    expect(min).toBeGreaterThanOrEqual(FLOOR[kind]);

    // A missing token fails here, naming it, rather than as a TypeError further down.
    const fgRgb = resolve(fg);
    const bgRgb = resolve(bg);
    expect({ token: fg, defined: fgRgb !== null }).toEqual({ token: fg, defined: true });
    expect({ token: bg, defined: bgRgb !== null }).toEqual({ token: bg, defined: true });

    // Compare the unrounded ratio (4.496 must not round up to a pass); report it to 2 places.
    const raw = contrast(fgRgb, bgRgb);
    const ratio = Math.round(raw * 100) / 100;
    expect({ use, fg, bg, ratio, meetsMin: raw >= min }).toEqual({ use, fg, bg, ratio, meetsMin: true });
  });
});

// The student's S2 review found token rows passing while the rule still painted another token. So,
// as T4's badge check does, this reads the checked radio's real fill from
// styles/components/radioInput.scss: every rule whose selector has both `:checked` and
// `.radio-label`, and every `background`/`background-color` token in it. Each fill must reach 3:1
// against white and against the `$white-70` inset ring and form container it sits on (R26's
// "checked radio"; design.md: `$orange-80` today, 1.78).
const RADIO_INPUT = path.join(STYLES, "components", "radioInput.scss");

function stripComments(scss) {
  return scss.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

// Innermost `selector { declarations }` blocks; the selector is the text since the previous brace.
function flatRules(scss) {
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(scss)) !== null) {
    rules.push({ selector: m[1].trim().replace(/\s+/g, " "), body: m[2] });
  }
  return rules;
}

describe("checked radio fill as styled in radioInput.scss (R26)", () => {
  const rules = flatRules(stripComments(fs.readFileSync(RADIO_INPUT, "utf8"))).filter(
    (r) => /:checked/.test(r.selector) && /\.radio-label/.test(r.selector)
  );
  const fills = [];
  rules.forEach((r) => {
    const re = /^\s*background(?:-color)?\s*:\s*(\$[a-z0-9-]+)/gim;
    let m;
    while ((m = re.exec(r.body)) !== null) fills.push({ selector: r.selector, token: m[1] });
  });

  it("finds a :checked .radio-label rule that sets a background token", () => {
    expect(rules.length).toBeGreaterThan(0);
    expect(fills.length).toBeGreaterThan(0);
  });

  it.each([
    ["white", "#fff"],
    ["its $white-70 inset ring and the form container", "$white-70"],
  ])("every checked fill token >= 3:1 on %s (%s)", (use, bg) => {
    const bgRgb = resolve(bg);
    expect({ bg, defined: bgRgb !== null }).toEqual({ bg, defined: true });
    const results = fills.map(({ selector, token }) => {
      const fg = resolve(token);
      const raw = fg === null ? 0 : contrast(fg, bgRgb);
      return { selector, token, defined: fg !== null, ratio: Math.round(raw * 100) / 100, meets: raw >= 3 };
    });
    expect(results).toEqual(results.map((r) => ({ ...r, defined: true, meets: true })));
  });
});
