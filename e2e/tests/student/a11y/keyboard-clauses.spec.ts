import { test, expect, type Locator, type Page } from '@playwright/test';
import * as fc from 'fast-check';
import { URLS } from '../../../stack';
import { localOnly, routeRuleEngine, type RuleEngineRequest } from '../../../a11y/fixtures/rule-engine';
import {
  ASSIGNMENT_105,
  ASSIGNMENT_201,
  basketWord,
  builderOps105,
  CHIP_TEXTS,
  capture,
  captureFull,
  captureStaged,
  chipEditInput,
  chipInput,
  chipTexts,
  clauseInput,
  clauseSource,
  clearAllButton,
  composeRow,
  copyButton,
  currentSentence,
  describeOps,
  describeStops,
  discardButton,
  editThisClauseButton,
  exportButton,
  liveDrag,
  lockButton,
  moveButton,
  openBuilder,
  oracleExport,
  placeButton,
  placeClauseButtons,
  placedTiles,
  positionSlot,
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
  type FullCapture,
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
// - R29 (T6's part): the clause hints name "Lock clause" and "Move", not only the checkmark or a drag,
//   and "Lock clause" is the lock button's accessible name.
// - Moving mode (design "State machine"; review of S4, findings A-D): a pointer drop on Edit Clause
//   after "Move" still reopens; Escape from the action bar ends moving mode; at most one of a
//   selected word and a moving clause; deleting, discarding or clearing the moving clause ends it.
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

  // R29: "names the button by its label". A screen-reader user looks the button up by the name the
  // hint gives, so the name the hint gives must be the button's accessible name.
  test('R29: the hint\'s "Lock clause" is the lock button\'s accessible name', async ({ page }) => {
    await openBuilder(page, A.ids);
    await runPointer(page, [{ kind: 'compose', text: 'weil', key: 'Enter' }]);
    await expect(page.locator('.cs__sentence-field .cs__strip-empty')).toContainText('Lock clause');
    await expect(lockButton(page), 'the lock button is named as the hint names it').toHaveAccessibleName(/Lock clause/);
    await expect(
      page.getByRole('button', { name: 'Lock clause' }),
      'looking the button up by the hint\'s words finds exactly one',
    ).toHaveCount(1);
    noPageErrors();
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

  // ── Moving mode (design "State machine") ─────────────────────────────────────────────────────

  // Setup, by pointer (not under test): Professorin | erklären, "weil" placed after position 1.
  async function weilPlaced(page: Page) {
    await openBuilder(page, A.ids);
    await fillTwo(page);
    await runPointer(page, [
      { kind: 'compose', text: 'weil', key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
      { kind: 'placeLocked', anchor: 0, key: 'Enter' },
    ]);
    await sentenceSettled(page);
    await expect(placedTiles(page)).toHaveCount(1);
  }

  // Focus a control and press a key on it. The tab order of every control this is used on is
  // proven by the tests above or by T5's.
  async function press(page: Page, target: Locator, key = 'Enter') {
    await expect(target).toHaveCount(1);
    await target.focus();
    await expect(target).toBeFocused();
    await page.keyboard.press(key);
  }

  // "Move" on a placed clause's tile (the first by default) by keyboard: moving mode, one "Place
  // clause here" per insertion point (assignment 201: five).
  async function startMoving(page: Page, tile = placedTiles(page).first()) {
    await press(page, moveButton(tile));
    await expect(placeClauseButtons(page), 'moving mode: one "Place clause here" per insertion point').toHaveCount(5);
  }

  async function expectNotMoving(page: Page, why: string) {
    await expect(placeClauseButtons(page), `${why}: no "Place clause here" remains`).toHaveCount(0);
    await expect(editThisClauseButton(page), `${why}: no "Edit this clause" remains`).toHaveCount(0);
  }

  const fieldOf = async (page: Page) => (await capture(page)).field;

  // A new clause, locked, then moved and placed by keyboard: works after any cancel, so no stale
  // moving id is left behind.
  async function placeFreshClause(page: Page, text: string, anchor: number) {
    await runPointer(page, [
      { kind: 'compose', text, key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
    ]);
    await runKeyboard(page, [{ kind: 'placeLocked', anchor, key: 'Enter' }]);
  }

  // Finding A. A pointer user who clicked the visible "Move" and then drags the clause back onto
  // Edit Clause gets the drop they would get without Move (§7: Edit Clause accepts move-clause; R33).
  test('R7, §7: after "Move" on a placed clause, dragging it onto Edit Clause still reopens it, as the same drop without Move does', async ({
    page,
  }) => {
    const result: Partial<Record<'without Move' | 'after Move', FullCapture>> = {};
    for (const variant of ['without Move', 'after Move'] as const) {
      await weilPlaced(page);
      if (variant === 'after Move') {
        await moveButton(placedTiles(page).first()).click();
        await expect(placeClauseButtons(page), 'a click on "Move" starts moving mode').toHaveCount(5);
      }
      // The Clause button's place: the Clause button, or "Edit this clause" while moving.
      await liveDrag(
        page,
        placedTiles(page).first().locator('.cs__clause-text'),
        clauseSource(page).or(editThisClauseButton(page)),
      );
      await expect(clauseInput(page), `${variant}: the drop on Edit Clause reopens the clause`).toHaveCount(1, {
        timeout: 2_000,
      });
      await expectNotMoving(page, `${variant}, after the drop`);
      result[variant] = await captureFull(page);
    }
    // Without Move (regression pin): back in the staging row, unlocked, text intact.
    expect(result['without Move']!.staged).toEqual({ locked: false, tokens: ['weil'], draft: '', caret: 1 });
    expect(result['without Move']!.field).toEqual(['Professorin', 'erklären']);
    expect(result['after Move']).toEqual(result['without Move']);
    noPageErrors();
  });

  // Finding B. The plan puts the Escape handler on the builder root; Clear All, Export and Copy are
  // builder controls, and the first Tab stops back from the field.
  for (const where of ['Clear All', 'Export', 'Copy'] as const) {
    test(`R7: Escape in moving mode with focus on ${where} leaves moving mode and changes nothing`, async ({ page }) => {
      await weilPlaced(page);
      const before = await captureFull(page);
      const mark = requests.length;
      await startMoving(page);
      const target = where === 'Clear All' ? clearAllButton(page) : where === 'Export' ? exportButton(page) : copyButton(page);
      await expect(target, `${where}: one such control`).toHaveCount(1);
      await target.focus();
      await expect(target, `${where} has focus`).toBeFocused();
      await page.keyboard.press('Escape');
      await expectNotMoving(page, `Escape from ${where}`);
      await quiet(page);
      expect(requests.slice(mark).map(requestKey), 'Move and Escape sent requests to the Rule Engine').toEqual([]);
      expect(await captureFull(page), 'Move and Escape changed the builder').toEqual(before);
      noPageErrors();
    });
  }

  // Finding D: regression pins (they pass on T6's product). "At most one of selectedWord and
  // movingClause" (plan T6), and each way the moving clause can disappear clears moving mode.
  test('state machine (pin): selecting a word ends moving mode, and "Move" deselects the word', async ({ page }) => {
    await weilPlaced(page);
    // A word selected by keyboard, then Move: the word is deselected.
    await press(page, basketWord(page, 'Kind'));
    await expect(placeButton(page, 2), '"Kind" is selected').not.toHaveAttribute('aria-disabled', 'true');
    await startMoving(page);
    await expect(placeButton(page, 2), '"Move" deselects the word').toHaveAttribute('aria-disabled', 'true');

    // Moving, then a word selected by keyboard: moving mode ends and the word is selected.
    await press(page, basketWord(page, 'Kind'));
    await expectNotMoving(page, 'selecting a word by keyboard');
    await expect(placeButton(page, 2), '"Kind" is selected').not.toHaveAttribute('aria-disabled', 'true');

    // Moving, then a word selected by a click.
    await startMoving(page);
    await basketWord(page, 'Buch').click();
    await expectNotMoving(page, 'selecting a word by a click');
    await expect(placeButton(page, 2), '"Buch" is selected').not.toHaveAttribute('aria-disabled', 'true');

    // Moving, then a word dragged into position 3: moving mode ends and the word lands.
    await startMoving(page);
    await liveDrag(page, basketWord(page, 'Buch'), positionSlot(page, 2));
    await expectNotMoving(page, 'dragging a word');
    await expect(chipTexts(page, 2)).toHaveText(['Buch']);
    expect(await fieldOf(page), 'the clause stayed where it was').toEqual(['Professorin', '[weil]', 'erklären', 'Buch']);
    noPageErrors();
  });

  test('state machine (pin): deleting the moving clause ends moving mode; deleting another keeps it', async ({ page }) => {
    await weilPlaced(page);
    await runPointer(page, [
      { kind: 'compose', text: 'dass', key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
      { kind: 'placeLocked', anchor: 1, key: 'Enter' },
    ]);
    await expect(placedTiles(page).locator('.cs__clause-text')).toHaveText(['weil', 'dass']);
    await startMoving(page, placedTiles(page).first()); // "weil"

    await placedTiles(page).nth(1).getByRole('button', { name: 'Delete this clause' }).click();
    await expect(placeClauseButtons(page), 'deleting another clause keeps moving mode').toHaveCount(5);
    await expect(placedTiles(page).locator('.cs__clause-text')).toHaveText(['weil']);

    await placedTiles(page).first().getByRole('button', { name: 'Delete this clause' }).click();
    await expectNotMoving(page, 'deleting the moving clause');
    expect(await fieldOf(page)).toEqual(['Professorin', 'erklären']);

    await placeFreshClause(page, 'ob', 3);
    expect(await fieldOf(page), 'a new clause moves and places normally').toEqual(['Professorin', 'erklären', '[ob]']);
    noPageErrors();
  });

  test('state machine (pin): discarding the moving staged clause ends moving mode', async ({ page }) => {
    await openBuilder(page, A.ids);
    await fillTwo(page);
    await runPointer(page, [
      { kind: 'compose', text: 'dass', key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
    ]);
    await press(page, moveButton(stagedTile(page)));
    await expect(placeClauseButtons(page)).toHaveCount(5);
    await press(page, discardButton(page));
    await expect(composeRow(page), 'the staged clause is gone').toHaveCount(0);
    await expectNotMoving(page, 'discarding the moving staged clause');
    expect(await fieldOf(page)).toEqual(['Professorin', 'erklären']);

    await placeFreshClause(page, 'ob', -1);
    expect(await fieldOf(page), 'a new clause moves and places normally').toEqual(['[ob]', 'Professorin', 'erklären']);
    noPageErrors();
  });

  test('state machine (pin): Clear All on the moving clause ends moving mode', async ({ page }) => {
    await weilPlaced(page);
    await startMoving(page);
    await press(page, clearAllButton(page));
    await expectNotMoving(page, 'Clear All');
    await expect(placedTiles(page)).toHaveCount(0);
    expect(await fieldOf(page)).toEqual([]);

    await placeFreshClause(page, 'ob', -1);
    expect(await fieldOf(page), 'a new clause moves and places normally').toEqual(['[ob]']);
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
    // What the passing runs exercised, so a property whose clause, chip and Recycle ops were all
    // skipped can't pass. The end states come from the pointer captures; `moved`, `reopened` and
    // `recycledOp` count runs where that keyboard op changed the builder (`builderSnapshot`).
    const covered = {
      placedClause: 0,
      editedChip: 0,
      staged: 0,
      copied: 0,
      recycled: 0,
      recycledOp: 0,
      moved: 0,
      reopened: 0,
    };
    // Keyboard ops that changed the builder, by kind, over the passing runs.
    const effective: Record<string, number> = {};
    const started = Date.now();
    await openBuilder(page, B.ids);
    const firstPage = (await captureFull(page)).baskets;
    await fc.assert(
      fc.asyncProperty(builderOps105, async (ops: BuilderOp[]) => {
        const context = `seed ${SEED}, ops ${describeOps(ops)}`;
        const took: string[] = [];
        try {
          await openBuilder(page, B.ids);
          await resetClipboard(page);
          await runKeyboard(page, ops, { onOp: (op, changed) => changed && took.push(op.kind) });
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
          if (took.includes('recycle')) covered.recycledOp++;
          if (took.includes('moveClause')) covered.moved++;
          if (took.includes('reopen')) covered.reopened++;
          for (const kind of took) effective[kind] = (effective[kind] ?? 0) + 1;
        } catch (e) {
          if (e instanceof Error && !e.message.startsWith(context)) e.message = `${context}\n${e.message}`;
          throw e;
        }
      }),
      { numRuns: 15, seed: SEED, plugins: [fc.interruptAfterTimeLimit(25 * 60_000, { failOnInterrupt: true })] },
    );
    const summary = `seed ${SEED}, ${Math.round((Date.now() - started) / 1000)} s: runs ${JSON.stringify(covered)}; effective keyboard ops ${JSON.stringify(effective)}`;
    test.info().annotations.push({ type: 'coverage', description: summary });
    console.log(`R5 extended coverage: ${summary}`);
    expect(covered.placedClause, `runs ending with a placed clause (${summary})`).toBeGreaterThan(0);
    expect(covered.editedChip, `runs ending with an edited chip (${summary})`).toBeGreaterThan(0);
    expect(covered.staged, `runs ending with a staged clause (${summary})`).toBeGreaterThan(0);
    expect(covered.copied, `runs ending with a Copied log entry (${summary})`).toBeGreaterThan(0);
    expect(covered.recycled, `runs ending on another basket page (${summary})`).toBeGreaterThan(0);
    expect(covered.recycledOp, `runs where Recycle paged a basket (${summary})`).toBeGreaterThan(0);
    expect(covered.moved, `runs where Move + "Place clause here" moved a placed clause (${summary})`).toBeGreaterThan(1);
    expect(covered.reopened, `runs where "Edit this clause" reopened a clause (${summary})`).toBeGreaterThan(1);
  });
});
