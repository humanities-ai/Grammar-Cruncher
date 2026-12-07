import { test, expect, type Page } from '@playwright/test';
import * as fc from 'fast-check';
import { URLS } from '../../../stack';
import { localOnly, routeRuleEngine, type RuleEngineRequest } from '../../../a11y/fixtures/rule-engine';
import {
  ASSIGNMENT_105,
  ASSIGNMENT_201,
  builderOps105,
  CHIP_TEXTS,
  capture,
  captureFull,
  captureStaged,
  chipEditInput,
  chipInput,
  chipTexts,
  clauseInput,
  clearAllButton,
  currentSentence,
  describeOps,
  describeStops,
  editThisClauseButton,
  lockButton,
  moveButton,
  openBuilder,
  oracleExport,
  placeClauseButtons,
  placedTiles,
  requestKey,
  resetClipboard,
  runKeyboard,
  runPointer,
  sentenceSettled,
  stagedSlots,
  stagedTile,
  tabWalk,
  tokenInput,
  tokenTexts,
  type BuilderOp,
  type Capture,
  type OracleClause,
} from '../../../a11y/builder';

// T6 of docs/specs/title-ii-ada/plan.md, "Builder: clauses, chips and tokens by keyboard" (D-2
// option A: a locked clause gets a "Move" mode). Written from the spec, before the controls exist.
// - R5 (extended): any sequence of word, chip, clause, Recycle and Copy ops by keyboard alone leaves
//   the same observable builder as by pointer: chips, field, "Current:", export, staged clause,
//   Copied log, visible basket words and clipboard. On assignment 105 (Recycle on).
// - R7: "Move {clause}" then "Place clause here" places or moves a clause exactly as a drop on that
//   insertion point; "Edit this clause" reopens it as a drop on Edit Clause does; Escape in moving
//   mode changes nothing (design "State machine": clauseMoving never changes the sentence).
// - R8: chips and staged tokens are buttons reached by Tab; Enter opens them ("Edit word, position
//   {n}" for a chip), Enter commits, Escape restores the old text, changes nothing and sends no
//   /translate (C2).
// - §7 pins (R30, R33), each by pointer and by keyboard: a slot mousedown with a draft pending, a
//   token mousedown with a draft pending, and the lock button folding a draft and a token edit.
// - R29 (T6's part): the clause hints name "Lock clause" and "Move", not only the checkmark or a drag.
// Tab order is proven with real Tab presses (tabWalk); `focus()` is used only to start a walk or to
// run an op whose tab order another test proves. Rule Engine answered from e2e/a11y/fixtures and
// counted; nothing but the local stack is reachable. Seed facts: apps/admin/mock-backend/seed.js.

const A = ASSIGNMENT_201;
const B = ASSIGNMENT_105;
const SEED = Number(process.env.FC_SEED ?? 20261207);
// The chip edits' replacement texts; none is a seed word, so one in a position means an edit landed.
const EDITED = new Set<string>(CHIP_TEXTS.filter(Boolean));

// Tall enough that the field, the positions and the baskets are all on screen, so pointer drags
// don't scroll mid-drag.
test.use({ viewport: { width: 1280, height: 1400 } });

let requests: RuleEngineRequest[] = [];
// Uncaught errors thrown in the page (event handlers included). A handler that throws can leave
// the builder unchanged too, so "nothing changed" alone can't tell a guard from a crash.
let pageErrors: string[] = [];

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URLS.student });
  await localOnly(page);
  requests = await routeRuleEngine(page);
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});

const noPageErrors = () => expect(pageErrors, `uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);

// A request a handler fires leaves within a frame or two. Absence checks wait this long first.
async function quiet(page: Page) {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(300);
}

type Mode = 'pointer' | 'keyboard';
const run = (mode: Mode) => (mode === 'keyboard' ? runKeyboard : runPointer);

// Setup, by pointer (not under test): Professorin in position 1, erklären in position 2.
async function fillTwo(page: Page) {
  await runPointer(page, [
    { kind: 'place', word: 'Professorin', pos: 0, key: 'Enter' },
    { kind: 'place', word: 'erklären', pos: 1, key: 'Enter' },
  ]);
  await sentenceSettled(page);
}

const clauses = (...placed: [string, number][]): OracleClause[] =>
  placed.map(([text, after]) => ({ after, tokens: [{ value: text }] }));

test.describe('a11y keyboard clauses', () => {
  test('R29: the clause hints name the Lock clause button and Move, not only the checkmark or a drag', async ({
    page,
  }) => {
    await openBuilder(page, A.ids);
    const hint = page.locator('.cs__sentence-field .cs__strip-empty');
    await runPointer(page, [{ kind: 'compose', text: 'weil', key: 'Enter' }]);
    await expect(hint).toContainText('Lock clause');
    await expect(hint).not.toContainText(/checkmark/i);
    await runPointer(page, [{ kind: 'lock', key: 'Enter' }]);
    await expect(hint).toContainText('Move');
    await expect(hint).toContainText(/drag/i);
  });

  // ── R7 ──────────────────────────────────────────────────────────────────────────────────────

  // One clause per insertion point, -1 (before position 1) to 3 (after position 4). Positions 3 and
  // 4 are empty, so their clauses follow one another.
  const PLACE_PLAN: [string, number][] = [
    ['weil', -1],
    ['dass', 0],
    ['ob', 1],
    ['wenn', 2],
    ['als', 3],
  ];
  const PLACE_FIELDS = [
    ['[weil]', 'Professorin', 'erklären'],
    ['[weil]', 'Professorin', '[dass]', 'erklären'],
    ['[weil]', 'Professorin', '[dass]', 'erklären', '[ob]'],
    ['[weil]', 'Professorin', '[dass]', 'erklären', '[ob]', '[wenn]'],
    ['[weil]', 'Professorin', '[dass]', 'erklären', '[ob]', '[wenn]', '[als]'],
  ];

  async function placeEachAnchor(page: Page, mode: Mode): Promise<Capture[]> {
    await openBuilder(page, A.ids);
    await fillTwo(page);
    const steps: Capture[] = [];
    for (const [k, [text, anchor]] of PLACE_PLAN.entries()) {
      const key = k % 2 ? 'Space' : 'Enter';
      await run(mode)(page, [
        { kind: 'compose', text, key },
        { kind: 'lock', key },
      ]);
      if (mode === 'keyboard') {
        await expect(moveButton(stagedTile(page)), 'the locked clause\'s Move button').toHaveAccessibleName(`Move ${text}`);
      }
      await run(mode)(page, [{ kind: 'placeLocked', anchor, key }]);
      steps.push(await capture(page));
    }
    return steps;
  }

  test('R7: "Move" then "Place clause here" puts a locked clause at each insertion point, as a drop there does', async ({
    page,
  }) => {
    test.setTimeout(4 * 60_000);
    const ptr = await placeEachAnchor(page, 'pointer');
    expect(
      ptr.map((s) => s.field),
      'pointer (regression pin): each drop lands at its insertion point',
    ).toEqual(PLACE_FIELDS);
    const last = ptr[ptr.length - 1];
    expect(last.exported).toEqual(oracleExport({ id: A.id, name: A.name }, A.position, last.positions, clauses(...PLACE_PLAN)));

    const kb = await placeEachAnchor(page, 'keyboard');
    expect(kb).toEqual(ptr);
    noPageErrors();
  });

  // "weil" and "dass" both after position 1, then "weil" moved to each insertion point in turn.
  // Moving within its own group re-appends it last (handleZoneDrop).
  const MOVE_ANCHORS = [-1, 0, 1, 2, 3];
  const MOVE_FIELDS = [
    ['[weil]', 'Professorin', '[dass]', 'erklären'],
    ['Professorin', '[dass]', '[weil]', 'erklären'],
    ['Professorin', '[dass]', 'erklären', '[weil]'],
    ['Professorin', '[dass]', 'erklären', '[weil]'],
    ['Professorin', '[dass]', 'erklären', '[weil]'],
  ];

  async function moveToEachAnchor(page: Page, mode: Mode): Promise<Capture[]> {
    await openBuilder(page, A.ids);
    await fillTwo(page);
    await runPointer(page, [
      { kind: 'compose', text: 'weil', key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
      { kind: 'placeLocked', anchor: 0, key: 'Enter' },
      { kind: 'compose', text: 'dass', key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
      { kind: 'placeLocked', anchor: 0, key: 'Enter' },
    ]);
    await expect(placedTiles(page).locator('.cs__clause-text')).toHaveText(['weil', 'dass']);
    if (mode === 'keyboard') {
      await expect(moveButton(placedTiles(page).nth(0))).toHaveAccessibleName('Move weil');
      await expect(moveButton(placedTiles(page).nth(1))).toHaveAccessibleName('Move dass');
    }
    const steps: Capture[] = [];
    for (const [k, anchor] of MOVE_ANCHORS.entries()) {
      const i = (await placedTiles(page).locator('.cs__clause-text').allTextContents()).indexOf('weil');
      await run(mode)(page, [{ kind: 'moveClause', i, anchor, key: k % 2 ? 'Space' : 'Enter' }]);
      steps.push(await capture(page));
    }
    return steps;
  }

  test('R7: "Move" then "Place clause here" moves a placed clause to each insertion point, as a drop there does', async ({
    page,
  }) => {
    test.setTimeout(4 * 60_000);
    const ptr = await moveToEachAnchor(page, 'pointer');
    expect(
      ptr.map((s) => s.field),
      'pointer (regression pin): each drop moves "weil" to that insertion point',
    ).toEqual(MOVE_FIELDS);
    const last = ptr[ptr.length - 1];
    expect(last.exported).toEqual(
      oracleExport({ id: A.id, name: A.name }, A.position, last.positions, clauses(['dass', 0], ['weil', 3])),
    );

    const kb = await moveToEachAnchor(page, 'keyboard');
    expect(kb).toEqual(ptr);
    noPageErrors();
  });

  test('R7: "Edit this clause" reopens a placed clause into the clause input with its text intact, as a drop on Edit Clause does', async ({
    page,
  }) => {
    const result: Partial<Record<Mode, Awaited<ReturnType<typeof captureFull>>>> = {};
    for (const mode of ['pointer', 'keyboard'] as const) {
      await openBuilder(page, A.ids);
      await fillTwo(page);
      await runPointer(page, [
        { kind: 'compose', text: 'weil', key: 'Enter' },
        { kind: 'compose', text: 'die Grammatik', key: 'Enter' },
        { kind: 'lock', key: 'Enter' },
        { kind: 'placeLocked', anchor: 1, key: 'Enter' },
      ]);
      await expect(placedTiles(page)).toHaveCount(1);
      await run(mode)(page, [{ kind: 'reopen', i: 0, key: 'Enter' }]);
      await expect(editThisClauseButton(page), 'reopening ends moving mode').toHaveCount(0);
      result[mode] = await captureFull(page);
    }
    const { pointer: ptr, keyboard: kb } = result;
    // Pointer (regression pin): the clause is back in the staging row, unlocked, text intact.
    expect(ptr!.staged).toEqual({ locked: false, tokens: ['weil', 'die Grammatik'], draft: '', caret: 2 });
    expect(ptr!.field).toEqual(['Professorin', 'erklären']);
    expect(kb).toEqual(ptr);
    noPageErrors();
  });

  test('R7: Escape in moving mode leaves moving mode and changes nothing', async ({ page }) => {
    await openBuilder(page, A.ids);
    await fillTwo(page);
    await runPointer(page, [
      { kind: 'compose', text: 'weil', key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
      { kind: 'placeLocked', anchor: 0, key: 'Enter' },
    ]);
    await sentenceSettled(page);

    // A placed clause, nothing staged: moving shows "Place clause here" at all five insertion
    // points and "Edit this clause" in place of the Clause button.
    let before = await captureFull(page);
    let mark = requests.length;
    const placedMove = moveButton(placedTiles(page).first());
    for (const escapeFrom of ['wherever Move leaves focus', 'a "Place clause here" button'] as const) {
      await expect(placedMove, 'the placed clause has one Move button').toHaveCount(1);
      await placedMove.focus();
      await page.keyboard.press('Enter');
      await expect(placeClauseButtons(page), 'moving mode: one "Place clause here" per insertion point').toHaveCount(5);
      await expect(editThisClauseButton(page), 'moving a placed clause: "Edit this clause"').toHaveCount(1);
      if (escapeFrom === 'a "Place clause here" button') await placeClauseButtons(page).nth(3).focus();
      expect(
        await page.evaluate(() => document.activeElement !== null && document.activeElement !== document.body),
        `Escape from ${escapeFrom}: focus is on a control, so the key reaches the builder`,
      ).toBe(true);
      await page.keyboard.press('Escape');
      await expect(placeClauseButtons(page), `Escape from ${escapeFrom} leaves moving mode`).toHaveCount(0);
      await expect(editThisClauseButton(page)).toHaveCount(0);
    }
    await quiet(page);
    expect(await captureFull(page), 'Escape changed the builder').toEqual(before);
    expect(requests.slice(mark).map(requestKey), 'Escape sent requests to the Rule Engine').toEqual([]);

    // A locked staged clause: Escape cancels its move too, and it stays staged.
    await runPointer(page, [
      { kind: 'compose', text: 'dass', key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
    ]);
    before = await captureFull(page);
    mark = requests.length;
    const stagedMove = moveButton(stagedTile(page));
    await expect(stagedMove, 'the locked staged clause has one Move button').toHaveCount(1);
    await stagedMove.focus();
    await page.keyboard.press('Enter');
    await expect(placeClauseButtons(page)).toHaveCount(5);
    await page.keyboard.press('Escape');
    await expect(placeClauseButtons(page), 'Escape leaves moving mode').toHaveCount(0);
    await quiet(page);
    expect(await captureFull(page), 'Escape changed the builder').toEqual(before);
    expect(requests.slice(mark).map(requestKey)).toEqual([]);
    noPageErrors();
  });

  test('R7, 2.1.1: "Move", "Edit this clause" and every "Place clause here" are Tab stops, and keys alone move a clause', async ({
    page,
  }) => {
    await openBuilder(page, A.ids);
    await fillTwo(page);
    await runPointer(page, [
      { kind: 'compose', text: 'weil', key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
      { kind: 'placeLocked', anchor: 0, key: 'Enter' },
      { kind: 'compose', text: 'dass', key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
    ]);

    // Both Move buttons, staged (in the field header) then placed (in the field).
    await clearAllButton(page).focus();
    let walk = await tabWalk(page, [moveButton(stagedTile(page)), moveButton(placedTiles(page).first())]);
    expect(walk.reached, `Tab stops from Clear All: ${describeStops(walk)}`).toEqual([0, 1]);

    // With nothing staged, Enter on the Tab-reached Move, then Tab to every new control.
    await runPointer(page, [{ kind: 'discard', key: 'Enter' }]);
    await clearAllButton(page).focus();
    walk = await tabWalk(page, [moveButton(placedTiles(page).first())]);
    expect(walk.reached, `Tab stops from Clear All: ${describeStops(walk)}`).toEqual([0]);
    await page.keyboard.press('Enter');
    await expect(placeClauseButtons(page)).toHaveCount(5);

    await clearAllButton(page).focus();
    const places = [0, 1, 2, 3, 4].map((k) => placeClauseButtons(page).nth(k));
    walk = await tabWalk(page, [editThisClauseButton(page), ...places]);
    expect(walk.reached, `Tab stops from Clear All in moving mode: ${describeStops(walk)}`).toEqual([0, 1, 2, 3, 4, 5]);

    // Focus is on the last "Place clause here" (after position 4), reached by Tab.
    await page.keyboard.press('Enter');
    await expect(placeClauseButtons(page)).toHaveCount(0);
    expect((await capture(page)).field).toEqual(['Professorin', 'erklären', '[weil]']);
    noPageErrors();
  });

  // ── R8 ──────────────────────────────────────────────────────────────────────────────────────

  // Professorin | erklären | Kind Buch | (empty)
  const CHIP_SETUP: BuilderOp[] = [
    { kind: 'place', word: 'Professorin', pos: 0, key: 'Enter' },
    { kind: 'place', word: 'erklären', pos: 1, key: 'Enter' },
    { kind: 'place', word: 'Kind', pos: 2, key: 'Enter' },
    { kind: 'place', word: 'Buch', pos: 2, key: 'Enter' },
  ];

  test('R8: chips are buttons reached by Tab; Enter opens "Edit word, position {n}" and Enter commits', async ({
    page,
  }) => {
    await openBuilder(page, A.ids);
    await runPointer(page, CHIP_SETUP);
    await sentenceSettled(page);
    const chips = page.locator('.cs__positions .cs__chip-text');
    await expect(chips).toHaveText(['Professorin', 'erklären', 'Kind', 'Buch']);
    for (let k = 0; k < 4; k++) await expect(chips.nth(k), `chip ${k} is a button`).toHaveRole('button');

    await clearAllButton(page).focus();
    const walk = await tabWalk(page, [0, 1, 2, 3].map((k) => chips.nth(k)));
    expect(walk.reached, `Tab stops from Clear All: ${describeStops(walk)}`).toEqual([0, 1, 2, 3]);

    // Focus is on "Buch" (position 3), reached by Tab.
    const mark = requests.length;
    await page.keyboard.press('Enter');
    const input = chipEditInput(page, 2);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('Buch');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('das Buch');
    await page.keyboard.press('Enter');
    await expect(input).toHaveCount(0);
    await expect(chipTexts(page, 2)).toHaveText(['Kind', 'das Buch']);

    const sentence = 'Professorin erklären Kind das Buch';
    await expect(currentSentence(page)).toHaveText(sentence);
    await sentenceSettled(page);
    expect(requests.slice(mark).map(requestKey).sort(), 'one commit: one translate and one examples').toEqual([
      `examples?${sentence}`,
      `translate?${sentence}`,
    ]);
    noPageErrors();
  });

  // C2. The keyboard half opens the chip with Enter on its button; its tab order is proven above.
  for (const mode of ['keyboard', 'pointer'] as const) {
    const pin = mode === 'pointer' ? ' (regression pin)' : '';
    test(`R8 (${mode})${pin}: Escape on a chip edit restores the old text, leaves the sentence unchanged and sends no /translate`, async ({
      page,
    }) => {
      await openBuilder(page, A.ids);
      await runPointer(page, CHIP_SETUP);
      await sentenceSettled(page);
      const before = await capture(page);
      const mark = requests.length;

      const chip = chipTexts(page, 2).first(); // "Kind"
      if (mode === 'keyboard') {
        await chip.focus();
        await expect(chip, '"Kind" is focusable').toBeFocused();
        await page.keyboard.press('Enter');
        const input = chipEditInput(page, 2);
        await expect(input).toBeFocused();
        await expect(input).toHaveValue('Kind');
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.type('der Hund');
      } else {
        await chip.click();
        const input = chipInput(page, 2);
        await expect(input).toBeFocused();
        await expect(input).toHaveValue('Kind');
        await input.fill('der Hund');
      }
      await page.keyboard.press('Escape');
      await expect(chipInput(page, 2), 'Escape closes the edit').toHaveCount(0);
      await expect(chipTexts(page, 2)).toHaveText(['Kind', 'Buch']);

      await quiet(page);
      expect(requests.slice(mark).map(requestKey), 'no /translate (nor anything else) after Escape').toEqual([]);
      expect(await capture(page)).toEqual(before);
      noPageErrors();
    });
  }

  // Two committed tokens, the caret after them.
  const stageTwoTokens = (page: Page) =>
    runPointer(page, [
      { kind: 'compose', text: 'weil', key: 'Enter' },
      { kind: 'compose', text: 'die Grammatik', key: 'Enter' },
    ]);

  test('R8: staged clause tokens are buttons reached by Tab; Enter opens one and Enter commits', async ({ page }) => {
    await openBuilder(page, A.ids);
    await stageTwoTokens(page);
    const tokens = tokenTexts(page);
    await expect(tokens).toHaveText(['weil', 'die Grammatik']);
    for (let k = 0; k < 2; k++) await expect(tokens.nth(k), `token ${k} is a button`).toHaveRole('button');

    await clearAllButton(page).focus();
    const walk = await tabWalk(page, [tokens.nth(0), tokens.nth(1)]);
    expect(walk.reached, `Tab stops from Clear All: ${describeStops(walk)}`).toEqual([0, 1]);

    // Focus is on "die Grammatik", reached by Tab.
    const mark = requests.length;
    await page.keyboard.press('Enter');
    await expect(tokenInput(page)).toBeFocused();
    await expect(tokenInput(page)).toHaveValue('die Grammatik');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('die schwere Grammatik');
    await page.keyboard.press('Enter');
    await expect(tokenInput(page)).toHaveCount(0);
    await expect(tokenTexts(page)).toHaveText(['weil', 'die schwere Grammatik']);
    expect(await captureStaged(page)).toEqual({
      locked: false,
      tokens: ['weil', 'die schwere Grammatik'],
      draft: '',
      caret: 2,
    });

    await quiet(page);
    expect(requests.slice(mark).map(requestKey), 'composing never calls the Rule Engine').toEqual([]);
    noPageErrors();
  });

  test('R8: Escape on a staged token edit restores its text and changes nothing', async ({ page }) => {
    await openBuilder(page, A.ids);
    await stageTwoTokens(page);
    const before = await captureFull(page);
    const mark = requests.length;

    const first = tokenTexts(page).first(); // "weil"; its tab order is proven above
    await first.focus();
    await expect(first, '"weil" is focusable').toBeFocused();
    await page.keyboard.press('Enter');
    await expect(tokenInput(page)).toBeFocused();
    await expect(tokenInput(page)).toHaveValue('weil');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('obwohl');
    await page.keyboard.press('Escape');
    await expect(tokenInput(page), 'Escape closes the edit').toHaveCount(0);
    await expect(tokenTexts(page)).toHaveText(['weil', 'die Grammatik']);

    await quiet(page);
    expect(await captureFull(page)).toEqual(before);
    expect(requests.slice(mark).map(requestKey)).toEqual([]);
    noPageErrors();
  });

  // ── §7 pins (R30, R33) ──────────────────────────────────────────────────────────────────────

  // Tokens "weil" and "sie", the caret moved back to 0 (ArrowLeft on an empty draft), and the
  // draft "dass" typed there but not committed.
  async function draftBeforeTwoTokens(page: Page, mode: Mode) {
    await openBuilder(page, A.ids);
    await run(mode)(page, [
      { kind: 'compose', text: 'weil', key: 'Enter' },
      { kind: 'compose', text: 'sie', key: 'Enter' },
    ]);
    await clauseInput(page).focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => captureStaged(page)).toEqual({ locked: false, tokens: ['weil', 'sie'], draft: '', caret: 0 });
    await page.keyboard.type('dass');
    await expect.poll(() => captureStaged(page)).toEqual({ locked: false, tokens: ['weil', 'sie'], draft: 'dass', caret: 0 });
  }

  test('§7 pin (pointer): with a draft pending, mousedown on a slot after the caret commits it once and puts the caret at index + 1', async ({
    page,
  }) => {
    await draftBeforeTwoTokens(page, 'pointer');
    // Slots render everywhere but at the caret: slot 1 (between "weil" and "sie") and slot 2.
    await expect(stagedSlots(page)).toHaveCount(2);
    const mark = requests.length;
    await stagedSlots(page).nth(0).click(); // slot 1
    await expect
      .poll(() => captureStaged(page))
      .toEqual({ locked: false, tokens: ['dass', 'weil', 'sie'], draft: '', caret: 2 });
    await expect(clauseInput(page)).toBeFocused();
    await quiet(page);
    expect(requests.slice(mark).map(requestKey)).toEqual([]);
    noPageErrors();
  });

  test('§7 pin (keyboard): with a draft pending, Enter commits it once at the caret and ArrowRight reaches the slot the mousedown would', async ({
    page,
  }) => {
    await draftBeforeTwoTokens(page, 'keyboard');
    const mark = requests.length;
    await page.keyboard.press('Enter');
    await expect
      .poll(() => captureStaged(page))
      .toEqual({ locked: false, tokens: ['dass', 'weil', 'sie'], draft: '', caret: 1 });
    await page.keyboard.press('ArrowRight');
    // The state the pointer pin reaches with a mousedown on slot 1.
    await expect
      .poll(() => captureStaged(page))
      .toEqual({ locked: false, tokens: ['dass', 'weil', 'sie'], draft: '', caret: 2 });
    await expect(clauseInput(page)).toBeFocused();
    await quiet(page);
    expect(requests.slice(mark).map(requestKey)).toEqual([]);
    noPageErrors();
  });

  // After the draft commits at 0, "sie" is token 2, not 1: the edit must open on it.
  async function expectEditingSie(page: Page) {
    await expect(tokenInput(page), 'the token being edited').toBeFocused();
    await expect(tokenInput(page)).toHaveValue('sie');
    await expect(tokenTexts(page)).toHaveText(['dass', 'weil']);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('ist');
    await page.keyboard.press('Enter');
    await expect(tokenInput(page)).toHaveCount(0);
    await expect.poll(async () => (await captureStaged(page)) as unknown).toMatchObject({
      locked: false,
      tokens: ['dass', 'weil', 'ist'],
      draft: '',
    });
  }

  test('§7 pin (pointer): with a draft pending, mousedown on a token edits that token after the draft commits', async ({
    page,
  }) => {
    await draftBeforeTwoTokens(page, 'pointer');
    await tokenTexts(page).filter({ hasText: /^sie$/ }).click();
    await expectEditingSie(page);
    noPageErrors();
  });

  test('§7 pin (keyboard): with a draft pending, Tab to a token and Enter edits that token after the draft commits', async ({
    page,
  }) => {
    await draftBeforeTwoTokens(page, 'keyboard');
    // From the clause input; leaving it commits the draft (blur).
    const walk = await tabWalk(page, [tokenTexts(page).filter({ hasText: /^sie$/ })]);
    expect(walk.reached, `Tab stops from the clause input: ${describeStops(walk)}`).toEqual([0]);
    await page.keyboard.press('Enter');
    await expectEditingSie(page);
    noPageErrors();
  });

  test('§7 pin (pointer): the lock button folds a pending draft, and an in-flight token edit, into one lock', async ({
    page,
  }) => {
    // A draft: "weil", then "sie ist" typed and not committed.
    await openBuilder(page, A.ids);
    await runPointer(page, [{ kind: 'compose', text: 'weil', key: 'Enter' }]);
    await clauseInput(page).fill('sie ist');
    await lockButton(page).click();
    await expect.poll(() => captureStaged(page)).toEqual({ locked: true, text: 'weil sie ist' });

    // A token edit in flight: "weil sie", the draft "dass" pending at the end; mousedown on "sie"
    // commits the draft and opens "sie", typed over with "er"; then the lock.
    await openBuilder(page, A.ids);
    await runPointer(page, [
      { kind: 'compose', text: 'weil', key: 'Enter' },
      { kind: 'compose', text: 'sie', key: 'Enter' },
    ]);
    await clauseInput(page).fill('dass');
    await tokenTexts(page).filter({ hasText: /^sie$/ }).click();
    await expect(tokenInput(page)).toHaveValue('sie');
    await tokenInput(page).fill('er');
    await lockButton(page).click();
    await expect.poll(() => captureStaged(page)).toEqual({ locked: true, text: 'weil er dass' });
    noPageErrors();
  });

  test('§7 pin (keyboard): Shift+Tab to the lock button and Enter lock a pending draft, and a token edit, the same way', async ({
    page,
  }) => {
    // A draft: leaving the input for the lock button commits it, and Enter locks.
    await openBuilder(page, A.ids);
    await runKeyboard(page, [{ kind: 'compose', text: 'weil', key: 'Enter' }]);
    await clauseInput(page).focus();
    await page.keyboard.type('sie ist');
    let walk = await tabWalk(page, [lockButton(page)], { key: 'Shift+Tab' });
    expect(walk.reached, `Shift+Tab stops from the clause input: ${describeStops(walk)}`).toEqual([0]);
    await page.keyboard.press('Enter');
    await expect.poll(() => captureStaged(page)).toEqual({ locked: true, text: 'weil sie ist' });

    // A token edit: "weil sie", the draft "dass" pending; Shift+Tab to "sie" (commits the draft),
    // Enter opens it, type "er", Shift+Tab to the lock button, Enter.
    await openBuilder(page, A.ids);
    await runKeyboard(page, [
      { kind: 'compose', text: 'weil', key: 'Enter' },
      { kind: 'compose', text: 'sie', key: 'Enter' },
    ]);
    await clauseInput(page).focus();
    await page.keyboard.type('dass');
    walk = await tabWalk(page, [tokenTexts(page).filter({ hasText: /^sie$/ })], { key: 'Shift+Tab' });
    expect(walk.reached, `Shift+Tab stops from the clause input: ${describeStops(walk)}`).toEqual([0]);
    await page.keyboard.press('Enter');
    await expect(tokenInput(page)).toBeFocused();
    await expect(tokenInput(page)).toHaveValue('sie');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('er');
    walk = await tabWalk(page, [lockButton(page)], { key: 'Shift+Tab' });
    expect(walk.reached, `Shift+Tab stops from the token input: ${describeStops(walk)}`).toEqual([0]);
    await page.keyboard.press('Enter');
    await expect.poll(() => captureStaged(page)).toEqual({ locked: true, text: 'weil er dass' });
    noPageErrors();
  });

  // ── R5, extended ────────────────────────────────────────────────────────────────────────────

  test('R5: clause, chip, Recycle and Copy ops by keyboard leave the same builder as by pointer (property)', async ({
    page,
  }) => {
    // 15 runs, each loading the builder twice and running 1-5 chunks of ops on each path. The
    // limit stops a long shrink; a property interrupted before its 15 runs fails.
    test.setTimeout(30 * 60_000);
    // What the passing runs exercised (pointer captures), so a property whose clause and chip ops
    // were all skipped can't pass.
    const covered = { placedClause: 0, editedChip: 0, staged: 0, copied: 0, recycled: 0 };
    await openBuilder(page, B.ids);
    const firstPage = (await captureFull(page)).baskets;
    await fc.assert(
      fc.asyncProperty(builderOps105, async (ops: BuilderOp[]) => {
        const context = `seed ${SEED}, ops ${describeOps(ops)}`;
        try {
          await openBuilder(page, B.ids);
          await resetClipboard(page);
          await runKeyboard(page, ops);
          const kb = await captureFull(page, { clipboard: true });

          await openBuilder(page, B.ids);
          await resetClipboard(page);
          await runPointer(page, ops);
          const ptr = await captureFull(page, { clipboard: true });

          expect(kb, context).toEqual(ptr);

          if (ptr.field.some((f) => f.startsWith('['))) covered.placedClause++;
          if (ptr.positions.flat().some((w) => EDITED.has(w))) covered.editedChip++;
          if (ptr.staged) covered.staged++;
          if (ptr.log.length) covered.copied++;
          if (ptr.baskets.join('|') !== firstPage.join('|')) covered.recycled++;
        } catch (e) {
          if (e instanceof Error && !e.message.startsWith(context)) e.message = `${context}\n${e.message}`;
          throw e;
        }
      }),
      { numRuns: 15, seed: SEED, plugins: [fc.interruptAfterTimeLimit(25 * 60_000, { failOnInterrupt: true })] },
    );
    test.info().annotations.push({ type: 'coverage', description: `seed ${SEED}: ${JSON.stringify(covered)}` });
    expect(covered.placedClause, `runs ending with a placed clause (${JSON.stringify(covered)})`).toBeGreaterThan(0);
    expect(covered.editedChip, `runs ending with an edited chip (${JSON.stringify(covered)})`).toBeGreaterThan(0);
  });
});
