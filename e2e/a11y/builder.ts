// Builder helpers for the keyboard specs (docs/specs/title-ii-ada plan.md "Shared test
// infrastructure", `e2e/a11y/builder.ts`). T5 creates it with the word ops; T6 extends it with
// clause and chip ops; T7 and T18 read it.
//
// - `openBuilder` loads an assignment's builder (`bypass=true` skips Directions).
// - Ops are plain data, so fast-check can generate, shrink and print them. `runKeyboard` performs
//   them with `locator.focus()` then `keyboard.press(...)` only; `runPointer` with `dragTo` and
//   `click`. An op whose target doesn't exist (no chip at that index, an empty position) is skipped
//   on both paths alike, so the same op list is always valid.
// - `capture` reads what the student can observe (plan.md C4: Playwright can't read the Redux
//   store): chip texts per position, the sentence field's segments and clause tiles, the log's
//   "Current:" sentence, and the downloaded export JSON (null while Export is disabled).
// - `oracleExport` is a verbatim copy of the export logic as it stood before T5
//   (ConstructSentence.jsx `handleExport`, `eachSentencePart`, `posHasWords`, `clauseText`), the
//   golden for R31. Don't "fix" it.
// Seed facts: apps/admin/mock-backend/seed.js. Synthetic data only.
import { readFileSync } from 'node:fs';
import { expect, type Locator, type Page } from '@playwright/test';
import * as fc from 'fast-check';
import { EXAMPLES, translationFor, type RuleEngineRequest } from './fixtures/rule-engine';

// ── Seed facts ──────────────────────────────────────────────────────────────────────────────

export interface BuilderIds {
  c: string | number;
  s: string | number;
  a: string | number;
}

export interface SeedPosition {
  description: string;
  punctuation: string;
  mapping?: string | null;
}

// Course GER5006 (id 2), section T700 (id 3), assignment 201: vocab list vl1, assessment (text
// "Export" button), four positions, two of them WHO, the last ending in a period.
export const ASSIGNMENT_201 = {
  ids: { c: 2, s: 3, a: 201 } as BuilderIds,
  id: '201',
  name: 'Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale',
  position: [
    { description: 'Subjekt (Wer?)', punctuation: 'none', mapping: 'WHO' },
    { description: 'Verb (Was?)', punctuation: 'none', mapping: 'WHAT' },
    { description: 'Objekt (Wen/Was?)', punctuation: 'none', mapping: 'WHO' },
    { description: 'Adverbiale Bestimmung', punctuation: 'period', mapping: 'WHEN' },
  ] as SeedPosition[],
};

// Words from vl1's three baskets, each unique by exact name inside `.cs__baskets`. Fixture answers
// exist for some; the rest get the fixture route's deterministic defaults.
export const WORDS_201 = [
  'Professorin', 'Kind', 'Buch', 'Grammatik', // Wer?
  'erklären', 'lesen', 'schreiben', // Was?
  'heute', 'oft', 'in der Bibliothek', 'jeden Tag', // Modifiers
] as const;

// ── Locators ────────────────────────────────────────────────────────────────────────────────

// The elements the ops act on are rendered synchronously, so a missing one is missing, not slow.
const PRESENT = { timeout: 2_000 };

export const basketWord = (page: Page, spelling: string) =>
  page.locator('.cs__baskets').getByRole('button', { name: spelling, exact: true });
export const position = (page: Page, n: number) => page.locator('.cs__positions .cs__position').nth(n);
export const positionSlot = (page: Page, n: number) => position(page, n).locator('.cs__position-slot');
export const placeButton = (page: Page, n: number) => position(page, n).locator('.cs__place-btn');
export const chipTexts = (page: Page, n: number) => position(page, n).locator('.cs__chip-text');
export const chipRemove = (page: Page, n: number) => position(page, n).locator('.cs__chip-remove');
export const clearPositionButton = (page: Page, n: number) => position(page, n).locator('.cs__position-clear');
export const clearAllButton = (page: Page) =>
  page.locator('.cs__action-bar').getByRole('button', { name: 'Clear All' });
// Assessment: a text "Export" button; practice: icon-only, named by its title "Export as ECS …".
export const exportButton = (page: Page) =>
  page.locator('.cs__action-bar').getByRole('button', { name: /^Export/ });
export const currentSentence = (page: Page) => page.locator('.cs__log-current .cs__log-sentence');

export async function openBuilder(page: Page, { c, s, a }: BuilderIds): Promise<void> {
  await page.goto(`/assignment?c=${c}&s=${s}&a=${a}&bypass=true`);
  await expect(page.locator('.cs__baskets').getByRole('button').first()).toBeVisible();
  await expect(page.locator('.cs__positions .cs__position').first()).toBeVisible();
}

// ── Ops ─────────────────────────────────────────────────────────────────────────────────────

// The key that activates a control on the keyboard path. The pointer path ignores it.
export type ActivateKey = 'Enter' | 'Space';

export type WordOp =
  // Select `word` (a basket button), then place it in position `pos` (0-based).
  | { kind: 'place'; word: string; pos: number; key: ActivateKey }
  // Remove chip `i` (taken modulo the chips in that position) from position `pos`.
  | { kind: 'removeChip'; pos: number; i: number; key: ActivateKey }
  | { kind: 'clearPosition'; pos: number; key: ActivateKey }
  | { kind: 'clearAll'; key: ActivateKey };

export type BuilderOp = WordOp;

const activateKey: fc.Arbitrary<ActivateKey> = fc.constantFrom<ActivateKey>('Enter', 'Space');

export function placeOp(words: readonly string[] = WORDS_201, positions = 4): fc.Arbitrary<WordOp> {
  return fc.record({
    kind: fc.constant('place' as const),
    word: fc.constantFrom(...words),
    pos: fc.integer({ min: 0, max: positions - 1 }),
    key: activateKey,
  });
}

// One of place, removeChip, clearPosition and clearAll. Place is weighted up: nothing else does
// anything on an empty builder.
export function wordOpArb(words: readonly string[] = WORDS_201, positions = 4): fc.Arbitrary<WordOp> {
  const pos = fc.integer({ min: 0, max: positions - 1 });
  return fc.oneof(
    { arbitrary: placeOp(words, positions), weight: 4 },
    {
      arbitrary: fc.record({
        kind: fc.constant('removeChip' as const),
        pos,
        i: fc.integer({ min: 0, max: 3 }),
        key: activateKey,
      }),
      weight: 2,
    },
    { arbitrary: fc.record({ kind: fc.constant('clearPosition' as const), pos, key: activateKey }), weight: 1 },
    { arbitrary: fc.record({ kind: fc.constant('clearAll' as const), key: activateKey }), weight: 1 },
  );
}

export const wordOp = wordOpArb();

export const describeOps = (ops: readonly BuilderOp[]) => JSON.stringify(ops);

// Focus by script (never a click), check focus landed, then press. The place, chip and clear
// controls are the keyboard path under test; a missing one fails here, by assertion.
async function focusAndPress(page: Page, target: Locator, key: ActivateKey, what: string) {
  await expect(target, `${what}: exactly one such control`).toHaveCount(1, PRESENT);
  await target.focus();
  await expect(target, `${what}: focused`).toBeFocused(PRESENT);
  await page.keyboard.press(key);
}

// The chip an op names, or null when that position has none (the op is skipped on both paths).
async function chipIndex(page: Page, pos: number, i: number): Promise<number | null> {
  const count = await chipRemove(page, pos).count();
  return count === 0 ? null : i % count;
}

export async function runKeyboard(page: Page, ops: readonly BuilderOp[]): Promise<void> {
  for (const op of ops) {
    switch (op.kind) {
      case 'place':
        await focusAndPress(page, basketWord(page, op.word), op.key, `select "${op.word}"`);
        await focusAndPress(page, placeButton(page, op.pos), op.key, `place button, position ${op.pos + 1}`);
        break;
      case 'removeChip': {
        const i = await chipIndex(page, op.pos, op.i);
        if (i === null) break;
        await focusAndPress(page, chipRemove(page, op.pos).nth(i), op.key, `remove chip ${i}, position ${op.pos + 1}`);
        break;
      }
      case 'clearPosition':
        if ((await clearPositionButton(page, op.pos).count()) === 0) break;
        await focusAndPress(page, clearPositionButton(page, op.pos), op.key, `clear position ${op.pos + 1}`);
        break;
      case 'clearAll':
        await focusAndPress(page, clearAllButton(page), op.key, 'Clear All');
        break;
    }
  }
}

export async function runPointer(page: Page, ops: readonly BuilderOp[]): Promise<void> {
  for (const op of ops) {
    switch (op.kind) {
      case 'place':
        await basketWord(page, op.word).dragTo(positionSlot(page, op.pos));
        break;
      case 'removeChip': {
        const i = await chipIndex(page, op.pos, op.i);
        if (i === null) break;
        await chipRemove(page, op.pos).nth(i).click();
        break;
      }
      case 'clearPosition':
        if ((await clearPositionButton(page, op.pos).count()) === 0) break;
        await clearPositionButton(page, op.pos).click();
        break;
      case 'clearAll':
        await clearAllButton(page).click();
        break;
    }
  }
}

// ── Capture ─────────────────────────────────────────────────────────────────────────────────

export interface Capture {
  positions: string[][];
  field: string[];
  current: string;
  exported: object | null;
}

export interface ExportFile {
  filename: string;
  text: string;
}

// Clicks Export and reads the download; null while Export is disabled (nothing to export).
export async function downloadExport(page: Page): Promise<ExportFile | null> {
  const button = exportButton(page);
  await expect(button, 'one Export button').toHaveCount(1, PRESENT);
  if (await button.isDisabled()) return null;
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const path = await download.path();
  return { filename: download.suggestedFilename(), text: readFileSync(path, 'utf8') };
}

export async function capture(page: Page): Promise<Capture> {
  const positions = await page
    .locator('.cs__positions .cs__position')
    .evaluateAll((els) =>
      els.map((el) => Array.from(el.querySelectorAll('.cs__chip-text')).map((c) => (c.textContent ?? '').trim())),
    );
  // The field's children in reading order, minus the aria-hidden drop zones.
  const field = await page
    .locator('.cs__field')
    .evaluate((el) =>
      Array.from(el.children)
        .filter((c) => !c.classList.contains('cs__zone'))
        .map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()),
    );
  const current = (await currentSentence(page).innerText()).trim();
  const file = await downloadExport(page);
  return { positions, field, current, exported: file ? JSON.parse(file.text) : null };
}

// ── Rule Engine settling and request multisets (R6) ────────────────────────────────────────

// Translation and examples have answered for the current sentence (getTranslation has no
// sequence guard, R22, so a step waits for this before the next one).
export async function sentenceSettled(page: Page): Promise<void> {
  const text = (await currentSentence(page).innerText()).trim();
  await expect(page.locator('.cs__translation-value')).toHaveText(translationFor(text));
  await expect(page.locator('.cs__example')).toHaveCount(EXAMPLES.length);
  await expect(page.locator('.cs__examples-query')).toHaveCount(0);
}

export const requestKey = (r: RuleEngineRequest) => `${r.path}?${r.query}`;

// The requests in `sub` that `sup` doesn't cover, counting duplicates (multiset difference).
export function notCoveredBy(sub: readonly RuleEngineRequest[], sup: readonly RuleEngineRequest[]): string[] {
  const left = new Map<string, number>();
  for (const r of sup) left.set(requestKey(r), (left.get(requestKey(r)) ?? 0) + 1);
  const missing: string[] = [];
  for (const r of sub) {
    const k = requestKey(r);
    const n = left.get(k) ?? 0;
    if (n > 0) left.set(k, n - 1);
    else missing.push(k);
  }
  return missing;
}

// ── R31 golden ──────────────────────────────────────────────────────────────────────────────

interface OracleClause {
  after: number;
  tokens: { value: string }[];
}

// Verbatim copy of the pre-T5 export logic (ConstructSentence.jsx handleExport and its helpers),
// as a pure function. `positions` are the chip texts per position, as `capture()` reads them; a
// position with no chips is an empty slot.
export function oracleExport(
  assignment: { id: unknown; name?: unknown },
  positionList: readonly SeedPosition[],
  positions: readonly (readonly string[])[],
  placed: readonly OracleClause[] = [],
): object {
  const sentence: Record<number, { text: string[] }> = {};
  positions.forEach((words, idx) => {
    sentence[idx] = { text: words.length ? [...words] : [''] };
  });
  const posHasWords = (idx: number) => {
    const d = sentence[idx];
    return d && d.text && d.text.length > 0 && d.text[0] !== '';
  };
  const clausesAt = (anchor: number) => placed.filter((c) => c.after === anchor);
  const clauseText = (clause: OracleClause) => clause.tokens.map((t) => t.value).join(' ').trim();
  const eachSentencePart = (visit: (text: string, clause: OracleClause | null) => void) => {
    clausesAt(-1).forEach((c) => visit(clauseText(c), c));
    positionList.forEach((pos, idx) => {
      if (posHasWords(idx)) {
        const words = sentence[idx].text.join(' ');
        const punc = pos.punctuation === 'period' ? '.' : pos.punctuation === 'comma' ? ',' : '';
        visit(words + punc, null);
      }
      clausesAt(idx).forEach((c) => visit(clauseText(c), c));
    });
  };

  const faces: Record<string, string[]> = { WHO: [], WHAT: [], WHERE: [], WHEN: [], HOW: [], WHY: [] };
  positionList.forEach((pos, idx) => {
    if (posHasWords(idx) && pos.mapping && Object.prototype.hasOwnProperty.call(faces, pos.mapping)) {
      faces[pos.mapping].push(sentence[idx].text.join(' '));
    }
  });

  const entry: Record<string, string> = {};
  Object.entries(faces).forEach(([face, parts]) => {
    entry[face] = parts.join(' ');
  });

  const clauses: { after: number; text: string }[] = [];
  eachSentencePart((text, clause) => {
    if (clause && text) clauses.push({ after: clause.after, text });
  });

  return {
    source: 'grammar_cruncher',
    assignment_id: assignment.id,
    assignment_name: assignment.name,
    position_schema: positionList.map((p) => ({ description: p.description, mapping: p.mapping || null })),
    entry,
    clauses,
  };
}
