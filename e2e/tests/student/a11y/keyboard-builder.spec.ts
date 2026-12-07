import { test, expect, type Page } from '@playwright/test';
import * as fc from 'fast-check';
import { localOnly, routeRuleEngine, type RuleEngineRequest } from '../../../a11y/fixtures/rule-engine';
import {
  ASSIGNMENT_201,
  basketWord,
  capture,
  chipTexts,
  describeOps,
  downloadExport,
  notCoveredBy,
  openBuilder,
  oracleExport,
  placeButton,
  requestKey,
  runKeyboard,
  runPointer,
  sentenceSettled,
  wordOp,
  type WordOp,
} from '../../../a11y/builder';

// T5 of docs/specs/title-ii-ada/plan.md, "Builder: place words by keyboard" (D-2 option A: select a
// word, then activate a position's always-rendered place button). Written from the spec, before
// the place button exists.
// - R5: any sequence of word ops (place, remove chip, clear position, Clear All) by keyboard alone
//   leaves the same observable builder as by pointer (plan C4: chips, field, "Current:", export).
// - R6: keyboard placing makes no Rule Engine call a drop wouldn't (C20: a sub-multiset, since a
//   second drag of the same word re-selects it), and one place adds exactly one /translate and one
//   /examples for the new sentence.
// - 2.1.1: the place button is reachable by Shift+Tab alone from the selected word.
// - The place button with nothing selected: aria-disabled="true", and activating it does nothing.
// - R29: the builder hint names a keyboard method ("select") and a pointer method ("drag").
// - R31: the downloaded gc-export-201.json is byte-identical to the pre-T5 export logic's output.
// Assignment 201, Rule Engine answered from e2e/a11y/fixtures (requests counted); nothing but the
// local stack is reachable. Seed facts: apps/admin/mock-backend/seed.js.

const A = ASSIGNMENT_201;
const SEED = Number(process.env.FC_SEED ?? 20261207);

let requests: RuleEngineRequest[] = [];
// Uncaught errors thrown in the page (event handlers included). A handler that throws can leave
// the builder unchanged too, so "nothing changed" alone can't tell a guard from a crash.
let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  await localOnly(page);
  requests = await routeRuleEngine(page);
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});

const placeName = (word: string, n: number) =>
  `Place ${word} in position ${n + 1}, ${A.position[n].description}`;
const disabledName = (n: number) => `Position ${n + 1}, ${A.position[n].description}: select a word first`;

// The requests made since `mark` include each of `wanted` (path?query), at least once per mention.
async function requestsArrived(mark: number, wanted: string[]) {
  await expect
    .poll(() => notCoveredBy(wanted.map(keyToRequest), requests.slice(mark)), {
      message: `Rule Engine requests ${wanted.join(', ')}`,
    })
    .toEqual([]);
}

function keyToRequest(k: string): RuleEngineRequest {
  const at = k.indexOf('?');
  return { path: k.slice(0, at) as RuleEngineRequest['path'], query: k.slice(at + 1) };
}

// A basket word's selection has reached the Rule Engine (selectWord: word-info, paradigm and the
// word's own translation).
const selectionArrived = (mark: number, word: string) =>
  requestsArrived(mark, [`word-info?${word}`, `paradigm?${word}`, `translate?${word}`]);

test.describe('a11y keyboard builder', () => {
  test('R29: the builder hint names a keyboard method and a pointer method', async ({ page }) => {
    await openBuilder(page, A.ids);
    const hint = page.locator('.cs__builder-hint');
    await expect(hint).toContainText(/select/i);
    await expect(hint).toContainText(/drag/i);
  });

  test('place button: aria-disabled with nothing selected, and activating it changes nothing', async ({ page }) => {
    await openBuilder(page, A.ids);
    for (let n = 0; n < A.position.length; n++) {
      const button = placeButton(page, n);
      await expect(button, `position ${n + 1} has one place button`).toHaveCount(1);
      await expect(button).toHaveAttribute('aria-disabled', 'true');
      await expect(button).toHaveAccessibleName(disabledName(n));
    }

    const before = await capture(page);
    const mark = requests.length;
    const first = placeButton(page, 0);
    await first.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    // A pointer user can still click it; aria-disabled doesn't stop the click, the handler must.
    await first.click({ force: true });

    expect(await capture(page)).toEqual(before);
    expect(requests.slice(mark).map(requestKey)).toEqual([]);
    await expect(first).toHaveAttribute('aria-disabled', 'true');
    // Nothing changed because the handler declined, not because it threw.
    expect(pageErrors, `uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('2.1.1: Shift+Tab alone reaches every position\'s place button, and Enter on position 1\'s places it', async ({
    page,
  }) => {
    await openBuilder(page, A.ids);
    const word = basketWord(page, 'Professorin');
    await word.focus();
    await page.keyboard.press('Enter');
    await expect(word).toHaveClass(/cs__word-btn--selected/);

    // Positions come before the baskets in DOM order, so the way back is Shift+Tab: it meets the
    // place buttons last position first, and position 1's last. Keys only from here: no focus()
    // and no click (focus() also reaches tabIndex=-1 elements, so it would prove nothing).
    const target = page.getByRole('button', { name: placeName('Professorin', 0), exact: true });
    const stops: string[] = [];
    let reached = false;
    for (let i = 0; i < 30 && !reached; i++) {
      await page.keyboard.press('Shift+Tab');
      stops.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return '(body)';
          return (el.getAttribute('aria-label') || el.textContent || el.tagName).replace(/\s+/g, ' ').trim();
        }),
      );
      reached = (await target.count()) === 1 && (await target.evaluate((el) => el === document.activeElement));
    }
    const shown = stops.map((s) => (s.length > 60 ? `${s.slice(0, 57)}...` : s)).join(' | ');
    expect(reached, `Shift+Tab stops from "Professorin": ${shown}`).toBe(true);
    // Every place button was a Shift+Tab stop on the way, in reverse position order.
    const placeStops = stops.filter((s) => s.startsWith('Place Professorin'));
    const allPlaces = A.position.map((_, n) => placeName('Professorin', n)).reverse();
    expect(placeStops, `place buttons reached by Shift+Tab: ${shown}`).toEqual(allPlaces);
    await expect(page.locator(':focus')).toHaveAccessibleName(placeName('Professorin', 0));

    await page.keyboard.press('Enter');
    await expect(chipTexts(page, 0)).toHaveText(['Professorin']);
    for (let n = 1; n < A.position.length; n++) await expect(chipTexts(page, n)).toHaveCount(0);
  });

  test('R6: keyboard placing makes no Rule Engine call a drop would not, and one place adds one translate and one examples', async ({
    page,
  }) => {
    // Professorin -> 1, erklären -> 2, then erklären again -> 4 without re-selecting it.
    const steps: { word: string; pos: number; reselect: boolean; key: 'Enter' | 'Space' }[] = [
      { word: 'Professorin', pos: 0, reselect: true, key: 'Enter' },
      { word: 'erklären', pos: 1, reselect: true, key: 'Space' },
      { word: 'erklären', pos: 3, reselect: false, key: 'Enter' },
    ];

    // Keyboard.
    await openBuilder(page, A.ids);
    const kbStart = requests.length;
    for (const [i, step] of steps.entries()) {
      if (step.reselect) {
        const mark = requests.length;
        const word = basketWord(page, step.word);
        await word.focus();
        await page.keyboard.press(step.key);
        await selectionArrived(mark, step.word);
      }
      // Every place button names the selected word.
      for (let n = 0; n < A.position.length; n++) {
        await expect(placeButton(page, n)).toHaveAccessibleName(placeName(step.word, n));
        await expect(placeButton(page, n)).not.toHaveAttribute('aria-disabled', 'true');
      }
      const mark = requests.length;
      const button = placeButton(page, step.pos);
      await button.focus();
      await page.keyboard.press(step.key);
      await expect(chipTexts(page, step.pos)).toContainText([step.word]);
      await sentenceSettled(page);
      if (i === 0) {
        // The first place: exactly the new sentence's translation and examples, nothing else.
        expect(requests.slice(mark).map(requestKey).sort()).toEqual(['examples?Professorin', 'translate?Professorin']);
      }
    }
    const kbRequests = requests.slice(kbStart);
    const kb = await capture(page);

    // Pointer: the same placements as drops (each drag selects the word again, C20).
    await openBuilder(page, A.ids);
    const ptrStart = requests.length;
    for (const step of steps) {
      const mark = requests.length;
      await basketWord(page, step.word).dragTo(page.locator('.cs__positions .cs__position-slot').nth(step.pos));
      await selectionArrived(mark, step.word);
      await sentenceSettled(page);
    }
    const ptrRequests = requests.slice(ptrStart);
    const ptr = await capture(page);

    expect(kb).toEqual(ptr);
    expect(kb.current).toBe('Professorin erklären erklären.');
    expect(
      notCoveredBy(kbRequests, ptrRequests),
      `keyboard: ${kbRequests.map(requestKey).join(', ')}\npointer: ${ptrRequests.map(requestKey).join(', ')}`,
    ).toEqual([]);
  });

  test('R5: word ops by keyboard leave the same builder as by pointer (property)', async ({ page }) => {
    // 15 runs, each loading the builder twice and running up to 8 ops on each path.
    test.setTimeout(20 * 60_000);
    await fc.assert(
      fc.asyncProperty(fc.array(wordOp, { minLength: 1, maxLength: 8 }), async (ops: WordOp[]) => {
        await openBuilder(page, A.ids);
        await runKeyboard(page, ops);
        const kb = await capture(page);

        await openBuilder(page, A.ids);
        await runPointer(page, ops);
        const ptr = await capture(page);

        expect(kb, `seed ${SEED}, ops ${describeOps(ops)}`).toEqual(ptr);
      }),
      { numRuns: 15, seed: SEED },
    );
  });

  // R31 end to end. The pointer half pins today's export against the golden, so the golden is
  // proven before the keyboard half relies on it.
  const SEQUENCE: WordOp[] = [
    { kind: 'place', word: 'Professorin', pos: 0, key: 'Enter' },
    { kind: 'place', word: 'erklären', pos: 1, key: 'Space' },
    { kind: 'place', word: 'Kind', pos: 2, key: 'Enter' },
    { kind: 'place', word: 'Buch', pos: 2, key: 'Enter' },
    { kind: 'place', word: 'jeden Tag', pos: 3, key: 'Space' },
    { kind: 'removeChip', pos: 2, i: 0, key: 'Enter' },
    { kind: 'place', word: 'heute', pos: 3, key: 'Enter' },
  ];
  const EXPECTED_POSITIONS = [['Professorin'], ['erklären'], ['Buch'], ['jeden Tag', 'heute']];

  async function expectGoldenExport(page: Page) {
    const { positions } = await capture(page);
    expect(positions).toEqual(EXPECTED_POSITIONS);
    const file = await downloadExport(page);
    expect(file, 'Export is enabled and downloads a file').not.toBeNull();
    expect(file!.filename).toBe(`gc-export-${A.id}.json`);
    const golden = oracleExport({ id: A.id, name: A.name }, A.position, positions);
    expect(JSON.parse(file!.text)).toEqual(golden);
    expect(file!.text).toBe(JSON.stringify(golden, null, 2));
  }

  test('R31: a pointer-built export equals the golden (regression pin)', async ({ page }) => {
    await openBuilder(page, A.ids);
    await runPointer(page, SEQUENCE);
    await expectGoldenExport(page);
  });

  test('R31: a keyboard-built export equals the golden', async ({ page }) => {
    await openBuilder(page, A.ids);
    await runKeyboard(page, SEQUENCE);
    await expectGoldenExport(page);
  });
});

