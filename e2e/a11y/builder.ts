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
// T6 adds the clause and chip ops (editChip, compose, lock, discard, placeLocked, moveClause,
// reopen, recycle, copy), `captureFull` (capture plus the staged clause, the Copied log, the
// visible basket words and the clipboard) and `tabWalk` (real Tab presses, for tab-order proofs).
// The keyboard path of the clause ops uses the controls D-2 adds: "Move {clause}" on a locked
// tile, then "Place clause here" beside each insertion point or "Edit this clause" in place of
// the Clause button; chips and tokens are buttons, and the chip input is "Edit word, position {n}".
// The pointer path drags with the real mouse (`liveDrag`): the drop zones widen once a clause drag
// starts, so a drop point computed before the drag (as `dragTo` does) can miss.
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

// Course GER2340 (id 1), section T600 (id 1), assignment 105: vocab list vl3 with Recycle on, in
// list order (deterministic), paged 4 / 4 / 6; assessment (text "Export"); six positions, one per
// 5W1H face, the last ending in a period.
export const ASSIGNMENT_105 = {
  ids: { c: 1, s: 1, a: 105 } as BuilderIds,
  id: '105',
  name: 'Mein Alltag (Recycle)',
  position: [
    { description: 'Subjekt (Wer?)', punctuation: 'none', mapping: 'WHO' },
    { description: 'Verb, konjugiert (Was?)', punctuation: 'none', mapping: 'WHAT' },
    { description: 'Temporal (Wann?)', punctuation: 'none', mapping: 'WHEN' },
    { description: 'Kausal (Warum?)', punctuation: 'none', mapping: 'WHY' },
    { description: 'Modal (Wie?)', punctuation: 'none', mapping: 'HOW' },
    { description: 'Lokal (Wo? / Wohin?)', punctuation: 'period', mapping: 'WHERE' },
  ] as SeedPosition[],
};

// vl3 words on the first page of their basket and on later ones, so whether a place op finds its
// word depends on the Recycle presses before it.
export const WORDS_105 = [
  'Studentin', 'Freund', 'Oma', 'Lehrer', // Wer? (page 1: Studentin, Freund; page 2: Oma, Lehrer)
  'fahren', 'arbeiten', 'kochen', 'gehen', // Was? (page 1: fahren, arbeiten; page 2: kochen, gehen)
  'morgen', 'heute', 'wegen des Regens', 'zu Fuß', 'im Park', // Modifiers (pages 1, 1, 2, 2, 3)
] as const;

// The WORDS_105 shown before any Recycle press: the chip scenario places one of these, so its
// edit has a chip to land on.
export const WORDS_105_FIRST_PAGE = ['Studentin', 'Freund', 'fahren', 'arbeiten', 'morgen', 'heute'] as const;

// The Recycle buttons' basket labels ("Recycle Vocab, Wer?"; T7 R16, D-15).
export const RECYCLE_BASKETS = ['Wer?', 'Was?', 'Modifiers'] as const;
export type RecycleBasket = (typeof RECYCLE_BASKETS)[number];

// The WORDS_105 on page 2 of each basket (vl3 in list order, paged 4 / 4 / 6): one Recycle press
// of that basket, from page 1, brings them on screen.
export const WORDS_105_PAGE_2: Record<RecycleBasket, readonly string[]> = {
  'Wer?': ['Oma', 'Lehrer'],
  'Was?': ['kochen', 'gehen'],
  Modifiers: ['wegen des Regens', 'zu Fuß'],
};

// Clause texts: conjunctions and short phrases, synthetic.
export const CLAUSE_TEXTS = ['weil', 'dass', 'die Grammatik', 'schwer ist'] as const;
// Chip edits: inflected forms and articles, and '' (an emptied chip is removed).
export const CHIP_TEXTS = ['die Professorin', 'liest', 'das Buch', ''] as const;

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
export const copyButton = (page: Page) =>
  page.locator('.cs__action-bar').getByRole('button', { name: /^Copy/ });
export const recycleButton = (page: Page, basket: RecycleBasket) =>
  page.getByRole('button', { name: `Recycle Vocab, ${basket}`, exact: true });

// Chips (T6: buttons) and the chip edit input, named "Edit word, position {n}" (n 1-based).
export const chipEditInput = (page: Page, n: number) =>
  page.getByRole('textbox', { name: `Edit word, position ${n + 1}`, exact: true });
// The input of the pointer path, as it is today (unlabelled until T6).
export const chipInput = (page: Page, n: number) => position(page, n).locator('.cs__chip-input');

// Clauses. The staging row (`.cs__compose`) replaces the Clause button while a clause is staged.
export const clauseSource = (page: Page) => page.locator('.cs__clause-source');
export const composeRow = (page: Page) => page.locator('.cs__compose');
export const clauseInput = (page: Page) => page.locator('.cs__compose .cs__clause-input');
export const lockButton = (page: Page) => page.locator('.cs__compose .cs__clause-lock');
// Discard (editing) or Delete (locked): the staged clause's X.
export const discardButton = (page: Page) => page.locator('.cs__compose .cs__clause-remove');
export const stagedTile = (page: Page) => page.locator('.cs__compose .cs__clause--locked');
export const tokenTexts = (page: Page) => page.locator('.cs__compose .cs__clause-token-text');
export const tokenInput = (page: Page) => page.locator('.cs__compose .cs__clause-token-input');
export const stagedSlots = (page: Page) => page.locator('.cs__compose .cs__slot');
export const placedTiles = (page: Page) => page.locator('.cs__field .cs__clause--locked');
// The always-rendered, aria-hidden insertion points: zone k is anchor k - 1.
export const zones = (page: Page) => page.locator('.cs__field .cs__zone');
// D-2: "Move {clause text}" on a locked tile, staged or placed.
export const moveButton = (tile: Locator) => tile.getByRole('button', { name: /^Move\b/ });
// While a clause is moving: one "Place clause here" beside each insertion point, in field order
// (button k is anchor k - 1), and "Edit this clause" in place of the Clause button. Names are
// matched as containing the visible label (2.5.3), so a fuller aria-label still matches.
export const placeClauseButtons = (page: Page) => page.getByRole('button', { name: /Place clause here/ });
export const editThisClauseButton = (page: Page) => page.getByRole('button', { name: /Edit this clause/ });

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

// T6. Each is skipped on both paths when its target doesn't exist (no chip there, no staged or
// placed clause, no Recycle button on this assignment, a staged clause that is already locked).
export type ClauseOp =
  // Open chip `i` (modulo) of the `pos`-th (modulo) position that has chips, replace its text
  // (empty removes it), Enter commits. Relative to the filled positions, so it rarely misses.
  | { kind: 'editChip'; pos: number; i: number; text: string; key: ActivateKey }
  // Open a clause if none is staged, type `text` at the caret, Enter commits it as a token.
  | { kind: 'compose'; text: string; key: ActivateKey }
  | { kind: 'lock'; key: ActivateKey }
  // The staged clause's X, locked or not.
  | { kind: 'discard'; key: ActivateKey }
  // The locked staged clause into insertion point `anchor` (-1 = before position 1).
  | { kind: 'placeLocked'; anchor: number; key: ActivateKey }
  // Placed clause `i` (modulo, in field order) to insertion point `anchor`.
  | { kind: 'moveClause'; i: number; anchor: number; key: ActivateKey }
  // Placed clause `i` (modulo) back into the staging row; only while nothing is staged.
  | { kind: 'reopen'; i: number; key: ActivateKey }
  | { kind: 'recycle'; basket: RecycleBasket; key: ActivateKey }
  | { kind: 'copy'; key: ActivateKey };

export type BuilderOp = WordOp | ClauseOp;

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

// Word ops plus every clause and chip op. Weighted so that sequences of up to ten ops often get as
// far as a placed clause (compose, then lock, then placeLocked) and then move or reopen it;
// Clear All and discard, which undo everything, are rare.
export function builderOpArb({
  words = WORDS_201 as readonly string[],
  positions = 4,
}: { words?: readonly string[]; positions?: number } = {}): fc.Arbitrary<BuilderOp> {
  const pos = fc.integer({ min: 0, max: positions - 1 });
  const anchor = fc.integer({ min: -1, max: positions - 1 });
  const index = fc.integer({ min: 0, max: 3 });
  const rec = <T>(arbitrary: fc.Arbitrary<T>, weight: number) => ({ arbitrary, weight });
  return fc.oneof(
    rec(placeOp(words, positions), 4),
    rec(fc.record({ kind: fc.constant('removeChip' as const), pos, i: index, key: activateKey }), 1),
    rec(fc.record({ kind: fc.constant('clearPosition' as const), pos, key: activateKey }), 1),
    rec(fc.record({ kind: fc.constant('clearAll' as const), key: activateKey }), 1),
    rec(
      fc.record({
        kind: fc.constant('editChip' as const),
        pos,
        i: index,
        text: fc.constantFrom(...CHIP_TEXTS),
        key: activateKey,
      }),
      2,
    ),
    rec(fc.record({ kind: fc.constant('compose' as const), text: fc.constantFrom(...CLAUSE_TEXTS), key: activateKey }), 3),
    rec(fc.record({ kind: fc.constant('lock' as const), key: activateKey }), 3),
    rec(fc.record({ kind: fc.constant('discard' as const), key: activateKey }), 1),
    rec(fc.record({ kind: fc.constant('placeLocked' as const), anchor, key: activateKey }), 3),
    rec(fc.record({ kind: fc.constant('moveClause' as const), i: index, anchor, key: activateKey }), 2),
    rec(fc.record({ kind: fc.constant('reopen' as const), i: index, key: activateKey }), 1),
    rec(fc.record({ kind: fc.constant('recycle' as const), basket: fc.constantFrom(...RECYCLE_BASKETS), key: activateKey }), 2),
    rec(fc.record({ kind: fc.constant('copy' as const), key: activateKey }), 1),
  );
}

// Op sequences for the extended property. Single ops alone almost never chain compose, lock and
// placeLocked in order, or edit a chip that exists, in 15 runs; so a sequence is 1-5 chunks, each
// either a single op or a short scenario: compose (one or two tokens), lock and place a clause,
// then perhaps move or reopen one; or place a word and edit a chip; or, given `recyclePages`
// (assignment 105), Recycle a basket and place a word only its next page shows. Shrinking still
// works chunk by chunk.
export function builderOpsArb({
  words = WORDS_201 as readonly string[],
  positions = 4,
  maxChunks = 5,
  chipWords = words,
  recyclePages,
}: {
  words?: readonly string[];
  positions?: number;
  maxChunks?: number;
  chipWords?: readonly string[];
  recyclePages?: Record<RecycleBasket, readonly string[]>;
} = {}): fc.Arbitrary<BuilderOp[]> {
  const single = builderOpArb({ words, positions }).map((op): BuilderOp[] => [op]);
  const text = fc.constantFrom(...CLAUSE_TEXTS);
  const clauseScenario = fc
    .record({
      texts: fc.array(text, { minLength: 1, maxLength: 2 }),
      anchor: fc.integer({ min: -1, max: positions - 1 }),
      key: activateKey,
      // Then, most of the time, move a placed clause (half; a move to where it already is changes
      // nothing, so it gets the larger share) or reopen one (a quarter).
      then: fc.oneof(
        { arbitrary: fc.constant(null), weight: 1 },
        {
          arbitrary: fc.record({
            kind: fc.constant('moveClause' as const),
            i: fc.integer({ min: 0, max: 3 }),
            anchor: fc.integer({ min: -1, max: positions - 1 }),
            key: activateKey,
          }),
          weight: 2,
        },
        {
          arbitrary: fc.record({ kind: fc.constant('reopen' as const), i: fc.integer({ min: 0, max: 3 }), key: activateKey }),
          weight: 1,
        },
      ),
    })
    .map(({ texts, anchor, key, then }): BuilderOp[] => [
      ...texts.map((t): BuilderOp => ({ kind: 'compose', text: t, key })),
      { kind: 'lock', key },
      { kind: 'placeLocked', anchor, key },
      ...(then ? [then] : []),
    ]);
  const chipScenario = fc
    .record({
      place: placeOp(chipWords, positions),
      i: fc.integer({ min: 0, max: 3 }),
      text: fc.constantFrom(...CHIP_TEXTS),
      // Then, half the time, Copy (a Copy on an empty sentence does nothing).
      copy: fc.boolean(),
    })
    .map(({ place, i, text, copy }): BuilderOp[] => [
      place,
      { kind: 'editChip', pos: 0, i, text, key: place.key },
      ...(copy ? [{ kind: 'copy', key: place.key } as BuilderOp] : []),
    ]);
  // Recycle, then place a word from that basket's next page (from page 1; an earlier press of the
  // same basket can page past it, and the place op is then skipped on both paths alike).
  const recycleScenario = recyclePages
    ? fc
        .record({
          basket: fc.constantFrom(...RECYCLE_BASKETS),
          w: fc.integer({ min: 0, max: 1 }),
          pos: fc.integer({ min: 0, max: positions - 1 }),
          key: activateKey,
        })
        .map(({ basket, w, pos, key }): BuilderOp[] => {
          const next = recyclePages[basket];
          return [
            { kind: 'recycle', basket, key },
            { kind: 'place', word: next[w % next.length], pos, key },
          ];
        })
    : null;
  const chunk = fc.oneof(
    { arbitrary: single, weight: 3 },
    { arbitrary: clauseScenario, weight: 2 },
    { arbitrary: chipScenario, weight: 2 },
    ...(recycleScenario ? [{ arbitrary: recycleScenario, weight: 2 }] : []),
  );
  return fc.array(chunk, { minLength: 1, maxLength: maxChunks }).map((chunks) => chunks.flat());
}

// The extended property's sequences, on assignment 105 (Recycle on).
export const builderOps105 = builderOpsArb({
  words: WORDS_105,
  chipWords: WORDS_105_FIRST_PAGE,
  positions: ASSIGNMENT_105.position.length,
  recyclePages: WORDS_105_PAGE_2,
});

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

// The `nth` (modulo) position that has chips, or null when none has (editChip is then skipped).
async function filledPosition(page: Page, nth: number): Promise<number | null> {
  const filled = await page
    .locator('.cs__positions .cs__position')
    .evaluateAll((els) => els.map((el, i) => (el.querySelector('.cs__chip-text') ? i : -1)).filter((i) => i >= 0));
  return filled.length ? filled[nth % filled.length] : null;
}

// A paged-out basket word (Recycle) isn't rendered; the place op is then skipped on both paths.
const wordShown = async (page: Page, word: string) => (await basketWord(page, word).count()) > 0;

// Replaces the focused input's text by typing: select all, then type (or delete, for '').
async function retype(page: Page, text: string) {
  await page.keyboard.press('ControlOrMeta+a');
  if (text) await page.keyboard.type(text);
  else await page.keyboard.press('Delete');
}

// While a clause is moving: activate "Place clause here" at insertion point `anchor`.
async function placeClauseByKeyboard(page: Page, anchor: number, key: ActivateKey) {
  const buttons = placeClauseButtons(page);
  const points = await zones(page).count();
  await expect(buttons, `"Place clause here": one per insertion point (${points})`).toHaveCount(points, PRESENT);
  await focusAndPress(page, buttons.nth(anchor + 1), key, `"Place clause here", insertion point ${anchor + 1} of ${points}`);
  await expect(buttons, 'placing the clause ends moving mode').toHaveCount(0, PRESENT);
}

// What an op can change that the student sees: chips, the field, the staging row, the basket
// words on screen and the Copied log. Cheap (one evaluate, no export download), for counting which
// ops took effect. The field keeps its always-rendered insertion zones (as "|"), so a clause moved
// to another anchor counts even when no word sits between the two (it changes the export).
export async function builderSnapshot(page: Page): Promise<string> {
  return page.evaluate(() => {
    const squash = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
    const t = (sel: string) => Array.from(document.querySelectorAll(sel)).map(squash);
    const row = document.querySelector<HTMLElement>('.cs__compose');
    const input = document.querySelector<HTMLInputElement>('.cs__compose .cs__clause-input');
    return JSON.stringify([
      Array.from(document.querySelectorAll('.cs__positions .cs__position')).map((p) =>
        Array.from(p.querySelectorAll('.cs__chip-text')).map((c) => (c.textContent ?? '').trim()),
      ),
      Array.from(document.querySelectorAll('.cs__field .cs__zone, .cs__field .cs__seg, .cs__field .cs__clause-text')).map(
        (e) => (e.classList.contains('cs__zone') ? '|' : squash(e)),
      ),
      row ? [row.innerText, input ? input.value : null, !!row.querySelector('.cs__clause--locked')] : null,
      t('.cs__baskets .cs__word-btn'),
      t('.cs__log-history .cs__log-entry .cs__log-sentence'),
    ]);
  });
}

export interface RunOptions {
  // Called after each op with whether it changed `builderSnapshot` (false for a skipped op).
  onOp?: (op: BuilderOp, changed: boolean) => void;
}

export async function runKeyboard(page: Page, ops: readonly BuilderOp[], { onOp }: RunOptions = {}): Promise<void> {
  for (const op of ops) {
    const before = onOp ? await builderSnapshot(page) : '';
    await runKeyboardOp(page, op);
    if (onOp) onOp(op, (await builderSnapshot(page)) !== before);
  }
}

async function runKeyboardOp(page: Page, op: BuilderOp): Promise<void> {
  switch (op.kind) {
    case 'place':
      if (!(await wordShown(page, op.word))) break;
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
    case 'editChip': {
      const pos = await filledPosition(page, op.pos);
      if (pos === null) break;
      const i = (await chipIndex(page, pos, op.i)) as number;
      await focusAndPress(page, chipTexts(page, pos).nth(i), op.key, `chip ${i} (a button), position ${pos + 1}`);
      const input = chipEditInput(page, pos);
      await expect(input, `"Edit word, position ${pos + 1}" is open and focused`).toBeFocused(PRESENT);
      await retype(page, op.text);
      await page.keyboard.press('Enter');
      await expect(input, 'Enter commits the chip edit').toHaveCount(0, PRESENT);
      break;
    }
    case 'compose': {
      if ((await stagedTile(page).count()) > 0) break;
      if ((await composeRow(page).count()) === 0) {
        await focusAndPress(page, clauseSource(page), op.key, 'the Clause button');
      }
      const input = clauseInput(page);
      await expect(input, 'the clause input').toHaveCount(1, PRESENT);
      await input.focus();
      await expect(input, 'the clause input: focused').toBeFocused(PRESENT);
      await page.keyboard.type(op.text);
      await page.keyboard.press('Enter');
      await expect(input, 'Enter commits the draft as a token').toHaveValue('', PRESENT);
      break;
    }
    case 'lock': {
      const lock = lockButton(page);
      if ((await lock.count()) === 0 || (await lock.isDisabled())) break;
      await focusAndPress(page, lock, op.key, 'the lock button');
      await expect(stagedTile(page), 'the staged clause is locked').toHaveCount(1, PRESENT);
      break;
    }
    case 'discard':
      if ((await discardButton(page).count()) === 0) break;
      await focusAndPress(page, discardButton(page), op.key, "the staged clause's X");
      await expect(composeRow(page), 'the staged clause is gone').toHaveCount(0, PRESENT);
      break;
    case 'placeLocked': {
      const tile = stagedTile(page);
      if ((await tile.count()) === 0) break;
      await focusAndPress(page, moveButton(tile), op.key, '"Move" on the locked staged clause');
      await placeClauseByKeyboard(page, op.anchor, op.key);
      await expect(stagedTile(page), 'the locked clause left the staging row').toHaveCount(0, PRESENT);
      break;
    }
    case 'moveClause': {
      const tiles = placedTiles(page);
      const n = await tiles.count();
      if (n === 0) break;
      await focusAndPress(page, moveButton(tiles.nth(op.i % n)), op.key, `"Move" on placed clause ${op.i % n}`);
      await placeClauseByKeyboard(page, op.anchor, op.key);
      break;
    }
    case 'reopen': {
      const tiles = placedTiles(page);
      const n = await tiles.count();
      if (n === 0 || (await composeRow(page).count()) > 0) break;
      await focusAndPress(page, moveButton(tiles.nth(op.i % n)), op.key, `"Move" on placed clause ${op.i % n}`);
      await focusAndPress(page, editThisClauseButton(page), op.key, '"Edit this clause"');
      await expect(clauseInput(page), 'the clause is back in the clause input').toHaveCount(1, PRESENT);
      break;
    }
    case 'recycle':
      if ((await recycleButton(page, op.basket).count()) === 0) break;
      await focusAndPress(page, recycleButton(page, op.basket), op.key, `Recycle ${op.basket}`);
      break;
    case 'copy':
      await focusAndPress(page, copyButton(page), op.key, 'Copy');
      break;
  }
}

// Transitions (the zones and slots widen over 80 ms once a drag starts) have finished.
export async function settleTransitions(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => !(a instanceof CSSTransition) || a.playState !== 'running'),
  );
}

// An HTML5 drag with the real mouse. The drop point is read after the drag has started, once the
// drop targets have widened and the layout has settled; `dragTo` reads it before, so it can drop
// beside a target that moved.
export async function liveDrag(page: Page, source: Locator, target: Locator): Promise<void> {
  await expect(source, 'drag source: exactly one').toHaveCount(1, PRESENT);
  await source.scrollIntoViewIfNeeded();
  const from = await source.boundingBox();
  if (!from) throw new Error('drag source has no layout box');
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 6, y + 6, { steps: 3 }); // starts the drag
  await settleTransitions(page);
  await expect(target, 'drop target: exactly one').toHaveCount(1, PRESENT);
  await target.scrollIntoViewIfNeeded();
  const to = await target.boundingBox();
  if (!to) throw new Error('drop target has no layout box');
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 5 });
  await page.mouse.up();
  await settleTransitions(page);
}

export async function runPointer(page: Page, ops: readonly BuilderOp[]): Promise<void> {
  for (const op of ops) {
    switch (op.kind) {
      case 'place': {
        if (!(await wordShown(page, op.word))) break;
        const before = await chipTexts(page, op.pos).count();
        await liveDrag(page, basketWord(page, op.word), positionSlot(page, op.pos));
        await expect(chipTexts(page, op.pos), `pointer: "${op.word}" dropped on position ${op.pos + 1}`).toHaveCount(
          before + 1,
          PRESENT,
        );
        break;
      }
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
      case 'editChip': {
        const pos = await filledPosition(page, op.pos);
        if (pos === null) break;
        const i = (await chipIndex(page, pos, op.i)) as number;
        await chipTexts(page, pos).nth(i).click();
        const input = chipInput(page, pos);
        await expect(input, `pointer: chip ${i} of position ${pos + 1} is open`).toBeFocused(PRESENT);
        await input.fill(op.text);
        await input.press('Enter');
        await expect(input, 'pointer: Enter commits the chip edit').toHaveCount(0, PRESENT);
        break;
      }
      case 'compose': {
        if ((await stagedTile(page).count()) > 0) break;
        if ((await composeRow(page).count()) === 0) await clauseSource(page).click();
        const input = clauseInput(page);
        await expect(input, 'pointer: the clause input').toHaveCount(1, PRESENT);
        await input.fill(op.text);
        await input.press('Enter');
        await expect(input, 'pointer: Enter commits the draft as a token').toHaveValue('', PRESENT);
        break;
      }
      case 'lock': {
        const lock = lockButton(page);
        if ((await lock.count()) === 0 || (await lock.isDisabled())) break;
        await lock.click();
        await expect(stagedTile(page), 'pointer: the staged clause is locked').toHaveCount(1, PRESENT);
        break;
      }
      case 'discard':
        if ((await discardButton(page).count()) === 0) break;
        await discardButton(page).click();
        await expect(composeRow(page), 'pointer: the staged clause is gone').toHaveCount(0, PRESENT);
        break;
      case 'placeLocked': {
        const tile = stagedTile(page);
        if ((await tile.count()) === 0) break;
        await liveDrag(page, tile.locator('.cs__clause-text'), zones(page).nth(op.anchor + 1));
        await expect(stagedTile(page), 'pointer: the locked clause was dropped into the sentence').toHaveCount(0, PRESENT);
        break;
      }
      case 'moveClause': {
        const tiles = placedTiles(page);
        const n = await tiles.count();
        if (n === 0) break;
        await liveDrag(page, tiles.nth(op.i % n).locator('.cs__clause-text'), zones(page).nth(op.anchor + 1));
        await expect(placedTiles(page), 'pointer: a move keeps every placed clause').toHaveCount(n, PRESENT);
        break;
      }
      case 'reopen': {
        const tiles = placedTiles(page);
        const n = await tiles.count();
        if (n === 0 || (await composeRow(page).count()) > 0) break;
        await liveDrag(page, tiles.nth(op.i % n).locator('.cs__clause-text'), clauseSource(page));
        await expect(clauseInput(page), 'pointer: the clause was dropped back on Edit Clause').toHaveCount(1, PRESENT);
        break;
      }
      case 'recycle':
        if ((await recycleButton(page, op.basket).count()) === 0) break;
        await recycleButton(page, op.basket).click();
        break;
      case 'copy':
        await copyButton(page).click();
        break;
    }
  }
}

// ── Tab order ───────────────────────────────────────────────────────────────────────────────

export interface TabWalk {
  // Indices into `targets`, in the order each first had focus.
  reached: number[];
  // A short description of every stop, for the failure message.
  stops: string[];
}

// Presses `key` (Tab or Shift+Tab) from wherever focus is, up to `max` times, until every target
// has had focus. Keys only: `locator.focus()` also reaches tabIndex=-1 elements, so it proves
// nothing about tab order. Targets are resolved once, before the first press.
export async function tabWalk(
  page: Page,
  targets: Locator[],
  { key = 'Tab', max = 40 }: { key?: 'Tab' | 'Shift+Tab'; max?: number } = {},
): Promise<TabWalk> {
  const handles = [];
  for (const [i, target] of targets.entries()) {
    await expect(target, `tab target ${i}: exactly one`).toHaveCount(1, PRESENT);
    handles.push(await target.elementHandle());
  }
  const reached: number[] = [];
  const stops: string[] = [];
  for (let n = 0; n < max && reached.length < targets.length; n++) {
    await page.keyboard.press(key);
    const { at, stop } = await page.evaluate((els) => {
      const el = document.activeElement as HTMLElement | null;
      const label =
        !el || el === document.body
          ? '(body)'
          : (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim() ||
            `<${el.tagName.toLowerCase()} class="${el.className}">`;
      return { at: els.findIndex((e) => e === el), stop: label.length > 50 ? `${label.slice(0, 47)}...` : label };
    }, handles);
    stops.push(stop);
    if (at >= 0 && !reached.includes(at)) reached.push(at);
  }
  for (const h of handles) await h?.dispose();
  return { reached, stops };
}

export const describeStops = (walk: TabWalk) => walk.stops.join(' | ');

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
  // The field's segments and clause tiles in reading order (a clause as "[its text]"). Drop zones,
  // "Place clause here" and a tile's own buttons ("Move …") are controls, not sentence.
  const field = await page.locator('.cs__field').evaluate((el) => {
    const squash = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
    return Array.from(el.querySelectorAll('.cs__seg, .cs__clause')).map((c) =>
      c.classList.contains('cs__clause')
        ? `[${squash(c.querySelector('.cs__clause-text')?.textContent)}]`
        : squash(c.textContent),
    );
  });
  const current = (await currentSentence(page).innerText()).trim();
  const file = await downloadExport(page);
  return { positions, field, current, exported: file ? JSON.parse(file.text) : null };
}

// The staging row: null when nothing is staged; a locked clause's text; or an editable clause's
// tokens, pending draft and caret (the number of tokens before the clause input).
export type StagedCapture =
  | { locked: true; text: string }
  | { locked: false; tokens: string[]; draft: string | null; caret: number };

export async function captureStaged(page: Page): Promise<StagedCapture | null> {
  return page.evaluate(() => {
    const squash = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
    const row = document.querySelector('.cs__compose');
    if (!row) return null;
    const tile = row.querySelector('.cs__clause--locked');
    if (tile) return { locked: true as const, text: squash(tile.querySelector('.cs__clause-text')?.textContent) };
    const input = row.querySelector<HTMLInputElement>('.cs__clause-input');
    const tokens = Array.from(row.querySelectorAll('.cs__clause-token-text'));
    const caret = input
      ? tokens.filter((t) => t.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).length
      : -1;
    return { locked: false as const, tokens: tokens.map((t) => squash(t.textContent)), draft: input ? input.value : null, caret };
  });
}

export interface FullCapture extends Capture {
  staged: StagedCapture | null;
  // The Copied log's sentences, newest first (the times are left out: they differ by run).
  log: string[];
  // The basket words on screen (Recycle pages them).
  baskets: string[];
  // The clipboard's text, when the context may read it.
  clipboard?: string;
}

export async function captureFull(page: Page, { clipboard = false } = {}): Promise<FullCapture> {
  const base = await capture(page);
  const staged = await captureStaged(page);
  const log = (await page.locator('.cs__log-history .cs__log-entry .cs__log-sentence').allTextContents()).map((t) =>
    t.trim(),
  );
  const baskets = (await page.locator('.cs__baskets .cs__word-btn').allTextContents()).map((t) => t.trim());
  const full: FullCapture = { ...base, staged, log, baskets };
  if (clipboard) full.clipboard = await page.evaluate(() => navigator.clipboard.readText());
  return full;
}

// Empties the clipboard, so one path's Copy can't show up in the other path's capture. Needs
// clipboard-write granted for the student origin.
export async function resetClipboard(page: Page): Promise<void> {
  await page.evaluate(() => navigator.clipboard.writeText(''));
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

export interface OracleClause {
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
