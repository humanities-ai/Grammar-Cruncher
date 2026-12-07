// Tests for T4 of docs/specs/title-ii-ada/plan.md: the student colour pair table (R26; design.md
// "Colour pair table"; R14's 3:1 focus ring). Written from the spec, before the token change.
//
// Reads styles/abstracts/variables.scss, parses every `$name: rgb(r, g, b);` token, and checks
// each PAIRS row against the WCAG 2.x relative-luminance contrast ratio. A later token edit that
// breaks a pair fails `npm test`.
//
// Rows hold the tokens the fix is meant to use (design.md "Proposed" column and T4's
// implementation notes): muted text `$black-80` becomes `$black-60`, small blue text and the focus
// ring use the new `$blue-40: rgb(31, 100, 150)`, the 5W1H badge uses `$orange-30`. Backgrounds
// are the real surfaces in styles/pages/constructSentence.scss: `.cs__panel` and `.cs__chip` and
// the empty `.cs__position-slot` are `$white-60`; `.cs__strip`, `.cs__basket`, a filled slot and the
// clause-source / Recycle buttons are `$white-70`; their hover and armed states are `$blue-60`.
// `#fff` appears only where design.md says "on white".

const fs = require("fs");
const path = require("path");

const VARIABLES = path.join(__dirname, "..", "styles", "abstracts", "variables.scss");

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
  // design.md "Colour pair table"
  ["muted/status text on the side panel (.cs__log-empty, .cs__info-translation, .cs__info-stub)", "$black-60", "$white-60", "text", 4.5],
  ["muted text on white", "$black-60", "#fff", "text", 4.5],
  ["small blue text and links on white", "$blue-40", "#fff", "text", 4.5],
  ["focus ring on white", "$blue-40", "#fff", "ui", 3],
  ["focus ring on $white-60", "$blue-40", "$white-60", "ui", 3],
  ["focus ring on $blue-60", "$blue-40", "$blue-60", "ui", 3],
  ["chip remove x on the chip (.cs__chip-remove)", "$black-60", "$white-60", "ui", 3],
  ["5W1H badge on an empty position slot (.cs__position-mapping)", "$orange-30", "$white-60", "text", 4.5],

  // The same tokens on the other real surfaces they sit on
  ["focus ring on $white-70 (strips, baskets, buttons)", "$blue-40", "$white-70", "ui", 3],
  ["5W1H badge on a filled or drag-over position slot", "$orange-30", "$white-70", "text", 4.5],

  // Pairs the axe probe flagged (e2e/a11y/pending.ts color-contrast lines owned by T4)
  ["empty-state text in a strip (.cs__strip-empty)", "$black-60", "$white-70", "text", 4.5],
  ["clause source tile label (.cs__clause-source)", "$blue-40", "$white-70", "text", 4.5],
  ["clause source tile label when hovered or armed (.cs__clause-source--target)", "$blue-40", "$blue-60", "text", 4.5],
  ["Recycle button label (.cs__recycle-btn)", "$blue-40", "$white-70", "text", 4.5],
  ["Recycle button label when hovered (.cs__recycle-btn:hover)", "$blue-40", "$blue-60", "text", 4.5],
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
});

describe("student variables.scss colour tokens", () => {
  it("parses at least 30 rgb() colour tokens, so an empty parse cannot pass", () => {
    expect(Object.keys(TOKENS).length).toBeGreaterThanOrEqual(30);
  });
});

describe("student colour pair table (R26)", () => {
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

// Review of S2 (R26): the badge rows above assert the token the fix is meant to use, but nothing
// tied them to the rule that paints the badge, so they passed while `.cs__position-mapping` still
// used another token. This reads the badge's real `color` and translucent `background: rgba(...)`
// from styles/pages/constructSentence.scss, composites the tint over each `.cs__position-slot`
// background it sits on (the slot, `&--filled` and `&--dragover`), and checks the text against that.
// Still a pure token computation: every colour comes from variables.scss.
const CONSTRUCT_SENTENCE = path.join(__dirname, "..", "styles", "pages", "constructSentence.scss");

describe("5W1H badge as styled in constructSentence.scss (R26)", () => {
  const scss = fs.readFileSync(CONSTRUCT_SENTENCE, "utf8");
  const badgeRule = (scss.match(/^\.cs__position-mapping\s*\{([^}]*)\}/m) || [])[1] || "";
  const slotStart = scss.search(/^\.cs__position-slot\s*\{/m);
  const slotRule = slotStart < 0 ? "" : scss.slice(slotStart);

  // `background: rgba($token, a)` or a plain `background: $token` (alpha 1).
  function badgeTint() {
    const m = badgeRule.match(/^\s*background(?:-color)?\s*:\s*rgba\(\s*(\$[a-z0-9-]+)\s*,\s*([\d.]+)\s*\)\s*;/im);
    if (m) return { token: m[1], alpha: Number(m[2]) };
    const plain = badgeRule.match(/^\s*background(?:-color)?\s*:\s*(\$[a-z0-9-]+)\s*;/im);
    return plain ? { token: plain[1], alpha: 1 } : null;
  }

  // The slot's own background (its first top-level declaration, two-space indent) and its modifiers'.
  const SLOT_BACKGROUNDS = [
    ["empty position slot (.cs__position-slot)", (slotRule.match(/^ {2}background(?:-color)?\s*:\s*(\$[a-z0-9-]+)\s*;/m) || [])[1]],
    ["filled position slot (&--filled)", (slotRule.match(/&--filled\s*\{[^}]*?background(?:-color)?\s*:\s*(\$[a-z0-9-]+)\s*;/) || [])[1]],
    ["drag-over position slot (&--dragover)", (slotRule.match(/&--dragover\s*\{[^}]*?background(?:-color)?\s*:\s*(\$[a-z0-9-]+)\s*;/) || [])[1]],
  ];

  it("finds the badge rule, its colour token, its tint and the slot backgrounds", () => {
    expect(badgeRule).not.toBe("");
    expect(badgeRule).toMatch(/^\s*color\s*:\s*\$[a-z0-9-]+\s*;/m);
    expect(badgeTint()).not.toBeNull();
    SLOT_BACKGROUNDS.forEach(([use, token]) => expect({ use, token: token || null }).toEqual({ use, token: expect.stringMatching(/^\$/) }));
  });

  it.each(SLOT_BACKGROUNDS)("badge text on its tint over the %s (%s) >= 4.5:1", (use, slotToken) => {
    const fgToken = (badgeRule.match(/^\s*color\s*:\s*(\$[a-z0-9-]+)\s*;/m) || [])[1];
    const tint = badgeTint();
    const fg = resolve(fgToken);
    const slot = resolve(slotToken);
    const tintRgb = tint && resolve(tint.token);
    expect({ fgToken, defined: fg !== null }).toEqual({ fgToken, defined: true });
    expect({ slotToken, defined: slot !== null }).toEqual({ slotToken, defined: true });
    expect({ tint, defined: tintRgb !== null && tintRgb !== undefined }).toEqual({ tint, defined: true });

    const behind = [0, 1, 2].map((i) => tint.alpha * tintRgb[i] + (1 - tint.alpha) * slot[i]);
    const raw = contrast(fg, behind);
    const ratio = Math.round(raw * 1000) / 1000;
    expect({ use, fgToken, tint, slotToken, ratio, meets: raw >= 4.5 }).toEqual({
      use,
      fgToken,
      tint,
      slotToken,
      ratio,
      meets: true,
    });
  });
});
