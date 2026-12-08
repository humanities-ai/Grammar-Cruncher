import { test, expect, type Locator, type Page } from '@playwright/test';
import * as fc from 'fast-check';
import { URLS } from '../../../stack';
import { localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import {
  ASSIGNMENT_105,
  ASSIGNMENT_201,
  CHIP_TEXTS,
  CLAUSE_TEXTS,
  WORDS_105,
  WORDS_105_FIRST_PAGE,
  WORDS_105_PAGE_2,
  basketWord,
  builderOpsArb,
  builderSnapshot,
  chipEditInput,
  chipRemove,
  chipTexts,
  clauseInput,
  clauseSource,
  clearAllButton,
  clearPositionButton,
  composeRow,
  copyButton,
  describeOps,
  describeStops,
  discardButton,
  editThisClauseButton,
  exportButton,
  lockButton,
  moveButton,
  openBuilder,
  placeButton,
  placeClauseButtons,
  placedTiles,
  position,
  runKeyboard,
  stagedTile,
  tabWalk,
  zones,
  type ActivateKey,
  type BuilderOp,
} from '../../../a11y/builder';

// T7 of docs/specs/title-ii-ada/plan.md, "Builder: focus, structure, language, names". Written from
// the spec, before the product change.
// - R12: one test per builder row of design.md's "Focus successor table". After the operation,
//   `document.activeElement` is that row's successor, and never <body>. Each test starts from a
//   random reachable state: a fast-check sequence of T5's and T6's ops (place, remove chip, clear
//   position, Clear All, chip edits, compose, lock, discard, place and move a clause, reopen,
//   Recycle, Copy) on assignment 105, run by keyboard, `numRuns: 5`. The operation under test is
//   then performed by keyboard alone: `focus()` on its control, then Enter or Space (Escape for a
//   cancel). Where a row has branches ("next, else previous, else ..."), every run takes each one.
// - R16, R17 (names and states): the selected word button has aria-pressed="true" and every other
//   "false"; Recycle's accessible name contains "Recycle Vocab"; Export and Copy carry an
//   aria-label containing any visible text (icon-only buttons are named by aria-label, not title).
//
// Successors, as located here (design.md "Focus successor table"):
// - "the chip": the `.cs__chip` element (word button and its remove button); focus on it or inside
//   it counts.
// - "the clause input": `#staged-clause-input` while a clause is staged and unlocked. When the
//   operation leaves nothing staged (Discard staged clause; Delete clause with nothing staged),
//   there is no clause input, and its stand-in is the "Clause" button (`.cs__clause-source`) that
//   opens it (docs/proposals/T7-tests.md, D-14). When a LOCKED clause is staged there is no clause
//   input and no Clause button; the stand-in is that staged tile's Move button (D-16).
// - A clause's "Move" button: `.cs__clause-move`, named "Move {clause text}".
// - R14 (review fix, S5 finding 1): T7 made both side panels (`aside.cs__panel`) focusable, so each
//   one, reached by real Tab presses, shows a focus indicator: an outline at least 2 px wide (or a
//   box-shadow), and the focused panel's edge looks different from the blurred one. At 1280 and 320.
// The Rule Engine is answered from e2e/a11y/fixtures; nothing but the local stack is reachable.
// Seed facts: apps/admin/mock-backend/seed.js. Synthetic data only.

const B = ASSIGNMENT_105;
const A = ASSIGNMENT_201;
const SEED = Number(process.env.FC_SEED ?? 20261208);
const RUNS = 5;
const PRESENT = { timeout: 2_000 };

// Clause texts no random op uses, so "Move {text}" finds exactly the clause a test made.
const OWN = 'obwohl';
const OWN_STAGED = 'sobald';

// The random reachable state: up to three chunks of T5/T6 ops on assignment 105 (Recycle on).
const stateArb = builderOpsArb({
  words: WORDS_105,
  chipWords: WORDS_105_FIRST_PAGE,
  positions: B.position.length,
  recyclePages: WORDS_105_PAGE_2,
  maxChunks: 3,
});
const keyArb = fc.constantFrom<ActivateKey>('Enter', 'Space');
const posArb = fc.integer({ min: 0, max: B.position.length - 1 });
const anyIndex = fc.integer({ min: 0, max: 20 });

test.use({ viewport: { width: 1280, height: 1400 } });

let pageErrors: string[] = [];

// Copy writes the clipboard; without the permission its rejected promise raises CRA's dev overlay,
// which covers the page.
test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URLS.student });
  await localOnly(page);
  await routeRuleEngine(page);
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});

const noPageErrors = () => expect(pageErrors, `uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);

// ── Coverage ─────────────────────────────────────────────────────────────────────────────────
// What the passing runs exercised, so a property can't pass without doing its job: how many runs
// started from a state the random ops had changed, and how often each branch of the row ran.

type Coverage = Record<string, number>;
const hit = (cov: Coverage, what: string) => (cov[what] = (cov[what] ?? 0) + 1);

function expectCovered(cov: Coverage, branches: string[]) {
  const summary = `seed ${SEED}: ${JSON.stringify(cov)}`;
  test.info().annotations.push({ type: 'coverage', description: summary });
  console.log(`${test.info().title} coverage: ${summary}`);
  expect(cov.randomState ?? 0, `runs that started from a state the random ops changed (${summary})`).toBeGreaterThan(0);
  for (const b of branches) expect(cov[b] ?? 0, `runs that took the "${b}" branch (${summary})`).toBeGreaterThan(0);
}

// ── Helpers ──────────────────────────────────────────────────────────────────────────────────

// Loads assignment 105 and runs the random ops by keyboard. Counts the run when they changed the
// builder.
async function fromRandomState(page: Page, ops: BuilderOp[], cov: Coverage) {
  await openBuilder(page, B.ids);
  let changed = 0;
  await runKeyboard(page, ops, { onOp: (_op, c) => void (c && changed++) });
  if (changed > 0) hit(cov, 'randomState');
}

// One property: `numRuns: 5`, no shrinking (a failing run reports its ops as they were).
async function property<T>(arb: fc.Arbitrary<[BuilderOp[], T]>, body: (ops: BuilderOp[], v: T) => Promise<void>) {
  await fc.assert(
    fc.asyncProperty(arb, async ([ops, v]) => {
      const context = `seed ${SEED}, ops ${describeOps(ops)}, params ${JSON.stringify(v)}`;
      try {
        await body(ops, v);
      } catch (e) {
        if (e instanceof Error && !e.message.startsWith(context)) e.message = `${context}\n${e.message}`;
        throw e;
      }
    }),
    { numRuns: RUNS, seed: SEED, endOnFailure: true },
  );
}

// Focus by script, check it landed, press. Only ever on the control the operation starts from.
async function press(page: Page, target: Locator, key: string, what: string) {
  await expect(target, `${what}: exactly one such control`).toHaveCount(1, PRESENT);
  await target.focus();
  await expect(target, `${what}: focused before the key press`).toBeFocused(PRESENT);
  await page.keyboard.press(key);
}

// R12: focus is on `successor` (or inside it, `within`), and not on <body>.
async function expectFocus(page: Page, successor: Locator, op: string, name: string, { within = false } = {}) {
  await expect(successor, `${op}: the successor (${name}) exists, once`).toHaveCount(1, PRESENT);
  await expect
    .poll(
      () =>
        successor.evaluate((el, inside) => {
          const a = document.activeElement;
          if (!a || a === document.body || a === document.documentElement) return 'focus is on <body>';
          if (inside ? el.contains(a) : a === el) return 'ok';
          const label = (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50);
          return `focus is on <${a.tagName.toLowerCase()} class="${a.getAttribute('class') ?? ''}"> "${label}"`;
        }, within),
      { message: `R12: after ${op}, focus is on ${name}, never <body>`, timeout: 3_000 },
    )
    .toBe('ok');
}

const chip = (page: Page, pos: number, i: number) => position(page, pos).locator('.cs__chip').nth(i);
const wordButtons = (page: Page) => page.locator('.cs__baskets .cs__word-btn');
const firstBasketFirstWord = (page: Page) => page.locator('.cs__baskets .cs__basket').first().locator('.cs__word-btn').first();
const ownMove = (page: Page, text: string) => page.getByRole('button', { name: `Move ${text}`, exact: true });
const tileRemove = (tile: Locator) => tile.locator('.cs__clause-remove');

// Selects the `k`-th (modulo) basket word on screen and places it in `pos`, by keyboard.
async function placeAny(page: Page, pos: number, k: number, key: ActivateKey) {
  const n = await wordButtons(page).count();
  expect(n, 'basket words on screen').toBeGreaterThan(0);
  const before = await chipTexts(page, pos).count();
  await press(page, wordButtons(page).nth(k % n), key, 'a basket word');
  await press(page, placeButton(page, pos), key, `place button, position ${pos + 1}`);
  await expect(chipTexts(page, pos), `a chip was placed in position ${pos + 1}`).toHaveCount(before + 1, PRESENT);
}

async function ensureChips(page: Page, pos: number, n: number, k: number, key: ActivateKey) {
  for (let j = 0; (await chipTexts(page, pos).count()) < n; j++) await placeAny(page, pos, k + j, key);
}

// Leaves the staging row empty: a locked clause is placed, an unlocked one with text is locked
// and placed, an empty one is discarded.
async function freeStaging(page: Page) {
  await runKeyboard(page, [
    { kind: 'lock', key: 'Enter' },
    { kind: 'placeLocked', anchor: -1, key: 'Enter' },
    { kind: 'discard', key: 'Enter' },
  ]);
  await expect(composeRow(page), 'the staging row is free').toHaveCount(0, PRESENT);
}

// A clause composed from `texts`, locked, left staged.
async function lockedStaged(page: Page, texts: string[], key: ActivateKey) {
  await runKeyboard(page, [...texts.map((text): BuilderOp => ({ kind: 'compose', text, key })), { kind: 'lock', key }]);
  await expect(stagedTile(page), 'a locked staged clause').toHaveCount(1, PRESENT);
}

// A clause `text` placed at `anchor`, by keyboard.
async function placedClause(page: Page, text: string, anchor: number, key: ActivateKey) {
  await lockedStaged(page, [text], key);
  await runKeyboard(page, [{ kind: 'placeLocked', anchor, key }]);
  await expect(ownMove(page, text), `clause "${text}" is placed`).toHaveCount(1, PRESENT);
}

// Removes chips by pointer (not under test) until `pos` holds `n`.
async function trimChips(page: Page, pos: number, n: number) {
  while ((await chipTexts(page, pos).count()) > n) await chipRemove(page, pos).first().click();
}

// The keyboard chip edit: open chip `i` of `pos` (Enter or Space on the chip), retype, then a key.
async function editChip(page: Page, pos: number, i: number, text: string, key: ActivateKey, end: 'Enter' | 'Escape') {
  await press(page, chipTexts(page, pos).nth(i), key, `chip ${i + 1}, position ${pos + 1}`);
  const input = chipEditInput(page, pos);
  await expect(input, `"Edit word, position ${pos + 1}" is open and focused`).toBeFocused(PRESENT);
  await page.keyboard.press('ControlOrMeta+a');
  if (text) await page.keyboard.type(text);
  else await page.keyboard.press('Delete');
  await page.keyboard.press(end);
  await expect(input, `${end} closes the chip edit`).toHaveCount(0, PRESENT);
}

// A chip-removing operation ("Remove chip", or a chip edit that empties it), checked on each branch
// of its successor: next chip, else previous, else the position's place button.
async function removalBranches(
  page: Page,
  pos: number,
  i: number,
  k: number,
  key: ActivateKey,
  label: string,
  remove: (chipIndex: number) => Promise<void>,
  cov: Coverage,
) {
  await ensureChips(page, pos, 3, k, key);
  const n = await chipTexts(page, pos).count();

  const mid = i % (n - 1); // not the last chip, so a next one exists
  const after = (await chipTexts(page, pos).allTextContents()).map((t) => t.trim());
  await remove(mid);
  await expect(chipTexts(page, pos)).toHaveText(after.filter((_, j) => j !== mid), PRESENT);
  await expectFocus(page, chip(page, pos, mid), `${label} on chip ${mid + 1} of ${n}`, 'the next chip', { within: true });
  hit(cov, 'next');

  const last = n - 2;
  await remove(last);
  await expect(chipTexts(page, pos)).toHaveCount(n - 2, PRESENT);
  await expectFocus(page, chip(page, pos, last - 1), `${label} on the last chip`, 'the previous chip', { within: true });
  hit(cov, 'previous');

  await trimChips(page, pos, 1);
  await remove(0);
  await expect(chipTexts(page, pos)).toHaveCount(0, PRESENT);
  await expectFocus(page, placeButton(page, pos), `${label} on the only chip`, `position ${pos + 1}'s place button`);
  hit(cov, 'placeButton');
}

// ── R12: the focus successor table, builder rows ───────────────────────────────────────────────

test.describe('a11y focus successors (builder)', () => {
  // Five runs, each loading the builder and running up to three chunks of ops first.
  test.describe.configure({ timeout: 10 * 60_000 });

  test('R12: Place word (button) -> the placed chip in that position', async ({ page }) => {
    const cov: Coverage = {};
    await property(fc.tuple(stateArb, fc.record({ pos: posArb, k: anyIndex, key: keyArb })), async (ops, { pos, k, key }) => {
      await fromRandomState(page, ops, cov);
      await placeAny(page, pos, k, key);
      const n = await chipTexts(page, pos).count();
      await expectFocus(page, chip(page, pos, n - 1), `Place in position ${pos + 1}`, 'the placed chip', { within: true });
      hit(cov, 'placed');
    });
    expectCovered(cov, ['placed']);
    noPageErrors();
  });

  test('R12: Remove chip -> next chip, else previous, else the position\'s place button', async ({ page }) => {
    const cov: Coverage = {};
    await property(
      fc.tuple(stateArb, fc.record({ pos: posArb, i: anyIndex, k: anyIndex, key: keyArb })),
      async (ops, { pos, i, k, key }) => {
        await fromRandomState(page, ops, cov);
        await removalBranches(page, pos, i, k, key, 'Remove chip', (c) =>
          press(page, chipRemove(page, pos).nth(c), key, `remove chip ${c + 1}, position ${pos + 1}`),
        cov);
      },
    );
    expectCovered(cov, ['next', 'previous', 'placeButton']);
    noPageErrors();
  });

  test('R12: Clear position -> that position\'s place button', async ({ page }) => {
    const cov: Coverage = {};
    await property(
      fc.tuple(stateArb, fc.record({ pos: posArb, k: anyIndex, key: keyArb, chips: fc.integer({ min: 1, max: 3 }) })),
      async (ops, { pos, k, key, chips }) => {
        await fromRandomState(page, ops, cov);
        await ensureChips(page, pos, chips, k, key);
        await press(page, clearPositionButton(page, pos), key, `clear position ${pos + 1}`);
        await expect(chipTexts(page, pos), 'the position is empty').toHaveCount(0, PRESENT);
        await expectFocus(page, placeButton(page, pos), `Clear position ${pos + 1}`, 'its place button');
        hit(cov, 'cleared');
      },
    );
    expectCovered(cov, ['cleared']);
    noPageErrors();
  });

  test('R12: Clear All -> the first word button in the first basket', async ({ page }) => {
    const cov: Coverage = {};
    await property(fc.tuple(stateArb, fc.record({ pos: posArb, k: anyIndex, key: keyArb })), async (ops, { pos, k, key }) => {
      await fromRandomState(page, ops, cov);
      await ensureChips(page, pos, 1, k, key);
      await press(page, clearAllButton(page), key, 'Clear All');
      await expect(page.locator('.cs__positions .cs__chip-text'), 'Clear All empties every position').toHaveCount(0, PRESENT);
      await expectFocus(page, firstBasketFirstWord(page), 'Clear All', 'the first word button in the first basket');
      hit(cov, 'cleared');
    });
    expectCovered(cov, ['cleared']);
    noPageErrors();
  });

  test('R12: Chip edit commit -> the chip', async ({ page }) => {
    const cov: Coverage = {};
    const texts = CHIP_TEXTS.filter(Boolean);
    await property(
      fc.tuple(stateArb, fc.record({ pos: posArb, i: anyIndex, k: anyIndex, key: keyArb, text: fc.constantFrom(...texts) })),
      async (ops, { pos, i, k, key, text }) => {
        await fromRandomState(page, ops, cov);
        await ensureChips(page, pos, 1, k, key);
        const c = i % (await chipTexts(page, pos).count());
        await editChip(page, pos, c, text, key, 'Enter');
        await expect(chipTexts(page, pos).nth(c), 'Enter committed the new text').toHaveText(text, PRESENT);
        await expectFocus(page, chip(page, pos, c), `committing a chip edit (position ${pos + 1}, chip ${c + 1})`, 'the chip', {
          within: true,
        });
        hit(cov, 'committed');
      },
    );
    expectCovered(cov, ['committed']);
    noPageErrors();
  });

  test('R12: Chip edit cancel (Escape) -> the chip', async ({ page }) => {
    const cov: Coverage = {};
    const texts = CHIP_TEXTS.filter(Boolean);
    await property(
      fc.tuple(stateArb, fc.record({ pos: posArb, i: anyIndex, k: anyIndex, key: keyArb, text: fc.constantFrom(...texts) })),
      async (ops, { pos, i, k, key, text }) => {
        await fromRandomState(page, ops, cov);
        await ensureChips(page, pos, 1, k, key);
        const c = i % (await chipTexts(page, pos).count());
        const old = (await chipTexts(page, pos).nth(c).innerText()).trim();
        await editChip(page, pos, c, text, key, 'Escape');
        await expect(chipTexts(page, pos).nth(c), 'Escape restored the old text').toHaveText(old, PRESENT);
        await expectFocus(page, chip(page, pos, c), `cancelling a chip edit (position ${pos + 1}, chip ${c + 1})`, 'the chip', {
          within: true,
        });
        hit(cov, 'cancelled');
      },
    );
    expectCovered(cov, ['cancelled']);
    noPageErrors();
  });

  test('R12: Chip edit that empties the chip -> as Remove chip (next, else previous, else the place button)', async ({
    page,
  }) => {
    const cov: Coverage = {};
    await property(
      fc.tuple(stateArb, fc.record({ pos: posArb, i: anyIndex, k: anyIndex, key: keyArb })),
      async (ops, { pos, i, k, key }) => {
        await fromRandomState(page, ops, cov);
        await removalBranches(page, pos, i, k, key, 'an emptying chip edit', (c) => editChip(page, pos, c, '', key, 'Enter'), cov);
      },
    );
    expectCovered(cov, ['next', 'previous', 'placeButton']);
    noPageErrors();
  });

  test('R12: Lock clause -> the new clause\'s "Move" button (by the lock button, and by Enter in the clause input)', async ({
    page,
  }) => {
    const cov: Coverage = {};
    const textsArb = fc.array(fc.constantFrom(...CLAUSE_TEXTS), { minLength: 1, maxLength: 2 });
    await property(
      fc.tuple(stateArb, fc.record({ texts: textsArb, key: keyArb, anchor: fc.integer({ min: -1, max: 5 }) })),
      async (ops, { texts, key, anchor }) => {
        await fromRandomState(page, ops, cov);
        await freeStaging(page);

        await runKeyboard(page, texts.map((text): BuilderOp => ({ kind: 'compose', text, key })));
        await press(page, lockButton(page), key, 'Lock clause');
        await expect(stagedTile(page), 'the staged clause is locked').toHaveCount(1, PRESENT);
        await expectFocus(page, moveButton(stagedTile(page)), 'Lock clause (button)', 'the new clause\'s Move button');
        hit(cov, 'lockButton');

        // Enter on an empty draft locks too (CS handleStagedKeyDown).
        await runKeyboard(page, [{ kind: 'placeLocked', anchor, key }]);
        await runKeyboard(page, texts.map((text): BuilderOp => ({ kind: 'compose', text, key })));
        await press(page, clauseInput(page), 'Enter', 'the clause input, draft empty');
        await expect(stagedTile(page), 'Enter on an empty draft locked the clause').toHaveCount(1, PRESENT);
        await expectFocus(page, moveButton(stagedTile(page)), 'Lock clause (Enter in the clause input)', 'the new clause\'s Move button');
        hit(cov, 'lockEnter');
      },
    );
    expectCovered(cov, ['lockButton', 'lockEnter']);
    noPageErrors();
  });

  test('R12: Discard staged clause -> the clause input (the Clause button, once nothing is staged)', async ({ page }) => {
    const cov: Coverage = {};
    const textsArb = fc.array(fc.constantFrom(...CLAUSE_TEXTS), { minLength: 1, maxLength: 2 });
    await property(fc.tuple(stateArb, fc.record({ texts: textsArb, key: keyArb })), async (ops, { texts, key }) => {
      await fromRandomState(page, ops, cov);
      await freeStaging(page);

      // An unlocked clause: its X ("Discard this clause").
      await runKeyboard(page, texts.map((text): BuilderOp => ({ kind: 'compose', text, key })));
      await press(page, discardButton(page), key, '"Discard this clause"');
      await expect(composeRow(page), 'the staged clause is gone').toHaveCount(0, PRESENT);
      await expectFocus(page, clauseSource(page), 'Discard staged clause (unlocked)', 'the Clause button');
      hit(cov, 'unlocked');

      // A locked staged clause: its X ("Delete this clause") discards it too.
      await lockedStaged(page, texts, key);
      await press(page, discardButton(page), key, 'the locked staged clause\'s X');
      await expect(composeRow(page), 'the staged clause is gone').toHaveCount(0, PRESENT);
      await expectFocus(page, clauseSource(page), 'Discard staged clause (locked)', 'the Clause button');
      hit(cov, 'locked');
    });
    expectCovered(cov, ['unlocked', 'locked']);
    noPageErrors();
  });

  test('R12: Delete clause -> next clause\'s Move button, else previous, else the clause input', async ({ page }) => {
    const cov: Coverage = {};
    let run = 0;
    await property(
      fc.tuple(
        stateArb,
        fc.record({ i: anyIndex, key: keyArb, anchors: fc.array(fc.integer({ min: -1, max: 5 }), { minLength: 3, maxLength: 3 }) }),
      ),
      async (ops, { i, key, anchors }) => {
        // The last delete runs with nothing staged, an unlocked clause staged, or a locked clause
        // staged (D-16), in turn: runs 0..4 take branches 0, 1, 2, 0, 1.
        const staged = (['nothing', 'draft', 'locked'] as const)[run++ % 3];
        const withDraft = staged === 'draft';
        await fromRandomState(page, ops, cov);
        await freeStaging(page);
        for (let j = 0; (await placedTiles(page).count()) < 3; j++) {
          await lockedStaged(page, [CLAUSE_TEXTS[j % CLAUSE_TEXTS.length]], key);
          await runKeyboard(page, [{ kind: 'placeLocked', anchor: anchors[j % anchors.length], key }]);
        }
        const n = await placedTiles(page).count();

        const mid = i % (n - 1);
        await press(page, tileRemove(placedTiles(page).nth(mid)), key, `"Delete this clause" on placed clause ${mid + 1} of ${n}`);
        await expect(placedTiles(page)).toHaveCount(n - 1, PRESENT);
        await expectFocus(page, moveButton(placedTiles(page).nth(mid)), `Delete clause ${mid + 1} of ${n}`, 'the next clause\'s Move button');
        hit(cov, 'next');

        await press(page, tileRemove(placedTiles(page).nth(n - 2)), key, '"Delete this clause" on the last placed clause');
        await expect(placedTiles(page)).toHaveCount(n - 2, PRESENT);
        await expectFocus(page, moveButton(placedTiles(page).nth(n - 3)), 'Delete the last clause', 'the previous clause\'s Move button');
        hit(cov, 'previous');

        while ((await placedTiles(page).count()) > 1) await tileRemove(placedTiles(page).first()).click();
        if (withDraft) await runKeyboard(page, [{ kind: 'compose', text: 'dass', key }]);
        if (staged === 'locked') {
          await lockedStaged(page, [OWN_STAGED], key);
          await expect(clauseInput(page), 'a locked staged clause has no clause input').toHaveCount(0, PRESENT);
          await expect(clauseSource(page), 'nor a Clause button').toHaveCount(0, PRESENT);
        }
        await press(page, tileRemove(placedTiles(page).first()), key, '"Delete this clause" on the only placed clause');
        await expect(placedTiles(page)).toHaveCount(0, PRESENT);
        if (withDraft) {
          await expectFocus(page, clauseInput(page), 'Delete the only clause, a clause staged', 'the clause input');
          hit(cov, 'clauseInput');
        } else if (staged === 'locked') {
          await expect(stagedTile(page), 'the locked clause is still staged').toHaveCount(1, PRESENT);
          await expectFocus(
            page,
            moveButton(stagedTile(page)),
            'Delete the only clause, a locked clause staged (D-16)',
            `the staged clause's Move button ("Move ${OWN_STAGED}")`,
          );
          hit(cov, 'stagedMove');
        } else {
          await expectFocus(page, clauseSource(page), 'Delete the only clause, nothing staged', 'the Clause button');
          hit(cov, 'clauseButton');
        }
      },
    );
    expectCovered(cov, ['next', 'previous', 'clauseInput', 'clauseButton', 'stagedMove']);
    noPageErrors();
  });

  test('R12: Place or move clause -> the placed clause\'s Move button', async ({ page }) => {
    const cov: Coverage = {};
    await property(
      fc.tuple(stateArb, fc.record({ a1: fc.integer({ min: -1, max: 5 }), a2: fc.integer({ min: -1, max: 5 }), key: keyArb })),
      async (ops, { a1, a2, key }) => {
        await fromRandomState(page, ops, cov);
        await freeStaging(page);
        await lockedStaged(page, [OWN], key);

        await press(page, moveButton(stagedTile(page)), key, `"Move ${OWN}" (staged)`);
        await expect(placeClauseButtons(page)).toHaveCount(await zones(page).count(), PRESENT);
        await press(page, placeClauseButtons(page).nth(a1 + 1), key, `"Place clause here" at insertion point ${a1 + 1}`);
        await expect(placeClauseButtons(page), 'placing ends moving mode').toHaveCount(0, PRESENT);
        await expectFocus(page, ownMove(page, OWN), 'Place clause', `"Move ${OWN}" on the placed clause`);
        hit(cov, 'placed');

        await press(page, ownMove(page, OWN), key, `"Move ${OWN}" (placed)`);
        await expect(placeClauseButtons(page)).toHaveCount(await zones(page).count(), PRESENT);
        await press(page, placeClauseButtons(page).nth(a2 + 1), key, `"Place clause here" at insertion point ${a2 + 1}`);
        await expect(placeClauseButtons(page), 'placing ends moving mode').toHaveCount(0, PRESENT);
        await expectFocus(page, ownMove(page, OWN), 'Move clause', `"Move ${OWN}" on the moved clause`);
        hit(cov, 'moved');
      },
    );
    expectCovered(cov, ['placed', 'moved']);
    noPageErrors();
  });

  // D-13: cancelling never changes `sentence`, so the clause is still there, staged or placed.
  test('R12, D-13: Cancel clause move with Escape from a "Place clause here" button -> that clause\'s Move button', async ({
    page,
  }) => {
    const cov: Coverage = {};
    await property(
      fc.tuple(stateArb, fc.record({ p1: anyIndex, p2: anyIndex, anchor: fc.integer({ min: -1, max: 5 }), key: keyArb })),
      async (ops, { p1, p2, anchor, key }) => {
        await fromRandomState(page, ops, cov);
        await freeStaging(page);
        await placedClause(page, OWN, anchor, key);

        await press(page, ownMove(page, OWN), key, `"Move ${OWN}" (placed)`);
        const n = await placeClauseButtons(page).count();
        expect(n, 'moving mode shows "Place clause here"').toBeGreaterThan(0);
        await press(page, placeClauseButtons(page).nth(p1 % n), 'Escape', `"Place clause here" ${(p1 % n) + 1}`);
        await expect(placeClauseButtons(page), 'Escape ends moving mode').toHaveCount(0, PRESENT);
        await expectFocus(page, ownMove(page, OWN), 'Escape (placed clause, from a Place button)', `"Move ${OWN}"`);
        hit(cov, 'placed');

        await lockedStaged(page, [OWN_STAGED], key);
        await press(page, moveButton(stagedTile(page)), key, `"Move ${OWN_STAGED}" (staged)`);
        const m = await placeClauseButtons(page).count();
        expect(m, 'moving mode shows "Place clause here"').toBeGreaterThan(0);
        await press(page, placeClauseButtons(page).nth(p2 % m), 'Escape', `"Place clause here" ${(p2 % m) + 1}`);
        await expect(placeClauseButtons(page), 'Escape ends moving mode').toHaveCount(0, PRESENT);
        await expect(stagedTile(page), 'the clause is still staged').toHaveCount(1, PRESENT);
        await expectFocus(page, moveButton(stagedTile(page)), 'Escape (staged clause, from a Place button)', `"Move ${OWN_STAGED}"`);
        hit(cov, 'staged');
      },
    );
    expectCovered(cov, ['placed', 'staged']);
    noPageErrors();
  });

  test('R12, D-13: Cancel clause move with Escape from the action bar -> that clause\'s Move button', async ({ page }) => {
    const cov: Coverage = {};
    // Clear All and Copy are always enabled; Export only with a sentence.
    const bar = async (page: Page, k: number): Promise<[Locator, string]> => {
      const controls: [Locator, string][] = [
        [clearAllButton(page), 'Clear All'],
        [copyButton(page), 'Copy'],
        [exportButton(page), 'Export'],
      ];
      const [loc, name] = controls[k % 3];
      return (await loc.isDisabled()) ? controls[0] : [loc, name];
    };
    await property(
      fc.tuple(stateArb, fc.record({ b1: anyIndex, b2: anyIndex, anchor: fc.integer({ min: -1, max: 5 }), key: keyArb })),
      async (ops, { b1, b2, anchor, key }) => {
        await fromRandomState(page, ops, cov);
        await freeStaging(page);
        await placedClause(page, OWN, anchor, key);

        await press(page, ownMove(page, OWN), key, `"Move ${OWN}" (placed)`);
        await expect(placeClauseButtons(page).first(), 'moving mode').toBeVisible(PRESENT);
        const [c1, n1] = await bar(page, b1);
        await press(page, c1, 'Escape', `${n1} in the action bar`);
        await expect(placeClauseButtons(page), 'Escape ends moving mode').toHaveCount(0, PRESENT);
        await expectFocus(page, ownMove(page, OWN), `Escape (placed clause, from ${n1})`, `"Move ${OWN}"`);
        hit(cov, 'placed');
        hit(cov, n1);

        await lockedStaged(page, [OWN_STAGED], key);
        await press(page, moveButton(stagedTile(page)), key, `"Move ${OWN_STAGED}" (staged)`);
        await expect(placeClauseButtons(page).first(), 'moving mode').toBeVisible(PRESENT);
        const [c2, n2] = await bar(page, b2);
        await press(page, c2, 'Escape', `${n2} in the action bar`);
        await expect(placeClauseButtons(page), 'Escape ends moving mode').toHaveCount(0, PRESENT);
        await expect(stagedTile(page), 'the clause is still staged').toHaveCount(1, PRESENT);
        await expectFocus(page, moveButton(stagedTile(page)), `Escape (staged clause, from ${n2})`, `"Move ${OWN_STAGED}"`);
        hit(cov, 'staged');
        hit(cov, n2);
      },
    );
    expectCovered(cov, ['placed', 'staged']);
    noPageErrors();
  });

  // Regression pin: reopenClause already focuses #staged-clause-input (T6).
  test('R12: Reopen clause ("Edit this clause") -> the clause input', async ({ page }) => {
    const cov: Coverage = {};
    await property(
      fc.tuple(stateArb, fc.record({ anchor: fc.integer({ min: -1, max: 5 }), key: keyArb })),
      async (ops, { anchor, key }) => {
        await fromRandomState(page, ops, cov);
        await freeStaging(page);
        await placedClause(page, OWN, anchor, key);
        await press(page, ownMove(page, OWN), key, `"Move ${OWN}" (placed)`);
        await press(page, editThisClauseButton(page), key, '"Edit this clause"');
        await expect(ownMove(page, OWN), 'the clause left the sentence').toHaveCount(0, PRESENT);
        await expectFocus(page, clauseInput(page), 'Reopen clause', 'the clause input');
        hit(cov, 'reopened');
      },
    );
    expectCovered(cov, ['reopened']);
    noPageErrors();
  });
});

// ── R14: the focusable side panels show a focus indicator ──────────────────────────────────────

interface Ring {
  focusVisible: boolean;
  outlineStyle: string;
  outlineWidth: string;
  boxShadow: string;
}

const readRing = (aside: Locator): Promise<Ring> =>
  aside.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      focusVisible: el.matches(':focus-visible'),
      outlineStyle: cs.outlineStyle,
      outlineWidth: cs.outlineWidth,
      boxShadow: cs.boxShadow,
    };
  });

// A screenshot of the band around the panel's top edge (outside and inside it), so an outline
// drawn outside the border box (outline-offset) is in the picture. The edge is scrolled into view
// first; scrolling doesn't move focus.
async function topEdge(page: Page, aside: Locator): Promise<Buffer> {
  const clip = await aside.evaluate((el) => {
    const r0 = el.getBoundingClientRect();
    window.scrollBy(0, r0.top - 40);
    const r = el.getBoundingClientRect();
    const x = Math.max(0, r.left - 8);
    const y = Math.max(0, r.top - 8);
    const width = Math.min(document.documentElement.clientWidth, r.right + 8) - x;
    return { x, y, width, height: 24 };
  });
  return page.screenshot({ clip, animations: 'disabled', caret: 'hide' });
}

for (const width of [1280, 320]) {
  test.describe(`a11y focus indicator (builder) @${width}`, () => {
    test.use({ viewport: { width, height: 1000 } });

    test(`R14: each side panel (aside.cs__panel), reached by Tab, shows a focus indicator @${width}`, async ({ page }) => {
      await openBuilder(page, A.ids);
      const asides = page.locator('aside.cs__panel');
      await expect(asides, 'two side panels: Word Info and Sentence Log').toHaveCount(2);
      const names = ['Word Info', 'Sentence Log'];

      // The starting point only (not under test): Copy, the last action-bar control before the layout.
      await copyButton(page).focus();
      for (const [i, name] of names.entries()) {
        const aside = asides.nth(i);
        if (i > 0) await asides.nth(i - 1).focus();
        const walk = await tabWalk(page, [aside], { max: 150 });
        expect(walk.reached, `${name}: the panel is reached by Tab (stops: ${describeStops(walk)})`).toEqual([0]);
        await expect(aside, `${name}: the panel has focus`).toBeFocused();

        const ring = await readRing(aside);
        const detail = `${name} @${width}: ${JSON.stringify(ring)}`;
        expect(ring.focusVisible, `${detail}: keyboard focus on the panel matches :focus-visible`).toBe(true);
        const outlined = ring.outlineStyle !== 'none' && parseFloat(ring.outlineWidth) >= 2;
        const shadowed = ring.boxShadow !== 'none';
        expect(outlined || shadowed, `R14: ${detail}: an outline at least 2px wide, or a box-shadow`).toBe(true);

        const focused = await topEdge(page, aside);
        await aside.evaluate((el) => (el as HTMLElement).blur());
        await expect(aside, `${name}: blurred`).not.toBeFocused();
        const blurred = await topEdge(page, aside);
        expect(focused.equals(blurred), `R14: ${name} @${width}: the focused panel's edge looks different from the blurred one`).toBe(
          false,
        );
      }
      noPageErrors();
    });
  });
}

// ── R16, R17: names and states ─────────────────────────────────────────────────────────────────

const pressedStates = (page: Page) =>
  wordButtons(page).evaluateAll((els) => els.map((el) => [(el.textContent ?? '').trim(), el.getAttribute('aria-pressed')]));

test.describe('a11y names (builder)', () => {
  test('R17: the selected word button has aria-pressed="true", every other "false"', async ({ page }) => {
    await openBuilder(page, A.ids);
    const words = (await wordButtons(page).allTextContents()).map((t) => t.trim());
    const expected = (selected: string | null) => words.map((w) => [w, w === selected ? 'true' : 'false']);

    expect(await pressedStates(page), 'nothing selected: every word button aria-pressed="false"').toEqual(expected(null));

    for (const [word, key] of [
      ['Professorin', 'Enter'],
      ['erklären', 'Space'],
      ['heute', 'Enter'],
    ] as const) {
      await press(page, basketWord(page, word), key, `select "${word}"`);
      await expect
        .poll(() => pressedStates(page), { message: `"${word}" selected: it alone is aria-pressed="true"` })
        .toEqual(expected(word));
    }

    await press(page, clearAllButton(page), 'Enter', 'Clear All');
    await expect(page.locator('.cs__info-empty'), 'Clear All deselects').toBeVisible();
    expect(await pressedStates(page), 'after Clear All: every word button aria-pressed="false"').toEqual(expected(null));
    noPageErrors();
  });

  test('R16: each Recycle button\'s accessible name contains "Recycle Vocab" and names its basket', async ({ page }) => {
    await openBuilder(page, ASSIGNMENT_105.ids);
    const baskets = page.locator('.cs__baskets .cs__basket');
    const labels = ['Wer?', 'Was?', 'Modifiers'];
    await expect(page.locator('.cs__recycle-btn'), 'assignment 105 pages all three baskets').toHaveCount(3);
    for (const [i, label] of labels.entries()) {
      const button = baskets.nth(i).locator('.cs__recycle-btn');
      await expect(button, `${label}: the visible label is "Recycle Vocab"`).toHaveText('Recycle Vocab');
      await expect(button, `${label}: the name contains the visible label (2.5.3)`).toHaveAccessibleName(/Recycle Vocab/);
      await expect(button, `${label}: the name identifies the basket`).toHaveAccessibleName(
        new RegExp(label.replace(/[?]/g, '\\?')),
      );
    }
    noPageErrors();
  });

  for (const { label, ids } of [
    { label: 'assessment, text Export (201)', ids: ASSIGNMENT_201.ids },
    { label: 'practice, icon-only Export (101)', ids: { c: 1, s: 1, a: 101 } },
  ]) {
    test(`R16: Export and Copy have an aria-label containing any visible text: ${label}`, async ({ page }) => {
      await openBuilder(page, ids);
      // Action bar, right side: Clear All, Export, Copy.
      const right = page.locator('.cs__action-bar .cs__action-right button');
      await expect(right).toHaveCount(3);
      for (const [i, what] of [
        [1, 'Export'],
        [2, 'Copy'],
      ] as const) {
        const button = right.nth(i);
        const visible = (await button.innerText()).replace(/\s+/g, ' ').trim();
        const aria = await button.getAttribute('aria-label');
        expect(aria?.trim() ?? '', `${what}: named by aria-label, not title (R16)`).not.toBe('');
        expect(aria!.toLowerCase(), `${what}: the aria-label contains the visible text "${visible}" (2.5.3)`).toContain(
          visible.toLowerCase(),
        );
        await expect(button, `${what}: its accessible name is the aria-label`).toHaveAccessibleName(aria!);
        await expect(button, `${what}: the name says what it does`).toHaveAccessibleName(new RegExp(what, 'i'));
      }
      // Exempt: the ECS Switch stays a disabled button (pin).
      await expect(page.locator('.cs__action-bar').getByRole('button', { name: /ECS Switch/ })).toBeDisabled();
      noPageErrors();
    });
  }
});
