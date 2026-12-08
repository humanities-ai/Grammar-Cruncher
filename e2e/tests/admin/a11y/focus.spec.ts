import { test, expect, type Locator, type Page } from '@playwright/test';
import * as fc from 'fast-check';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';

// T12 of docs/specs/title-ii-ada/plan.md, "SearchFilter, Search, TabList, modals, PositionCard".
// Written from the spec (requirements.md R10, R11, R12, R16, R17; design.md "Focus successor
// table"), before the product change.
// - R11: DictionaryModal, ModalPreview and ModalDialog keep Tab and Shift+Tab inside while open
//   (real key presses: locator.focus() reaches tabIndex=-1 elements, so it proves nothing about tab
//   order); Escape closes them and focus returns to the control that opened them. Their close
//   buttons have accessible names (R16). ModalDialog: Escape on a row delete deletes nothing, and a
//   later unrelated refetch doesn't pull focus into the table (D-22).
// - R10: the vocab list form's TabList (the same component VocabPreview uses): ArrowRight/ArrowLeft
//   move focus and aria-selected together; roving tabIndex (only the selected tab is 0); each tab's
//   aria-controls names an existing tabpanel; a click selects, and the arrows continue from there.
// - R12 [PROPERTY]: moving a position keeps focus on the same card's same move button ("Move
//   position 2 up" after moving position 3 up), or its other move button when that one is gone.
//   Fast-check sequences of moves on the six default positions check every move, never <body>.
//   Toggling a filter leaves focus on the toggled button (today `key={uuid()}` remounts it). The
//   Positions step heading receives focus when the step opens (the other steps are T13's).
// - R17: the filter toggle has aria-expanded; filter buttons have aria-pressed.
// No test may throw a page error. Data: the e2e mock's seed (apps/admin/mock-backend/seed.js);
// nothing is saved (the assignment form is never published). Synthetic data only.

const RUN = Date.now().toString(36).slice(-6).toUpperCase();
const SEED = Number(process.env.FC_SEED ?? 20261208);

const visible = (l: Locator) => expect(l).toBeVisible();
const h2 = (page: Page, name: string | RegExp) => visible(page.getByRole('heading', { level: 2, name }));
const ROWS = 'tr:visible:has(td), .datalist-card:visible';
const dataRow = (page: Page, text: string | RegExp) => page.locator(ROWS).filter({ hasText: text });

let pageErrors: string[] = [];

test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await localOnly(page);
  await blockRuleEngine(page);
});
test.afterEach(() => {
  expect(pageErrors, 'no page error during the keyboard test').toEqual([]);
});

// What has focus, for failure messages.
const describeActive = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body) return '<body>';
    const name = (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50);
    return `${a.tagName.toLowerCase()}${a.id ? `#${a.id}` : ''} "${name}"`;
  });

// A react-modal dialog is open once its overlay has finished fading in (modal.scss, 150 ms).
async function dialogOpen(page: Page, name: string) {
  const dialog = page.getByRole('dialog', { name });
  await visible(dialog);
  await expect(page.locator('.ReactModal__Overlay')).toHaveCSS('opacity', '1');
  return dialog;
}

// Presses `key` `times` times; after each press, focus must be on an element inside the dialog.
async function expectTabStaysIn(page: Page, dialog: Locator, key: 'Tab' | 'Shift+Tab', times: number) {
  const visited = new Set<string>();
  for (let i = 1; i <= times; i++) {
    await page.keyboard.press(key);
    const inside = await dialog.evaluate((el) => {
      const a = document.activeElement;
      return !!a && a !== document.body && a !== el && el.contains(a);
    });
    const where = await describeActive(page);
    expect(inside, `${key} press ${i} left focus inside the open dialog (focus: ${where})`).toBe(true);
    visited.add(where);
  }
  return visited;
}

// Opens a control from the keyboard: it gets focus, then Enter.
async function pressOn(page: Page, control: Locator, key: 'Enter' | 'Space' = 'Enter') {
  await control.focus();
  await page.keyboard.press(key);
}

// ── Assignment form, as far as the Positions step (as in e2e/a11y/inventory.ts) ──────────────

async function pick(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
const radio = (page: Page, value: string) =>
  page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) }).click();
const nextButton = (page: Page) => page.getByRole('button', { name: 'Next', exact: true });

// Course GER2340, Module 1, Section T600, and its one vocab list (Nominative Case Vocab).
async function assignmentTo(page: Page, step: 3 | 4, type: 'vocab list' | 'passage') {
  await page.goto('/admin/assignments/add');
  await h2(page, 'General Info: Step 1 of 5');
  await page.getByLabel('* Name:').fill(`A11Y Assignment ${RUN}`);
  await pick(page, '* Select Course:', 'GER2340');
  await pick(page, '* Select Module:', 'Module 1: Nouns');
  await pick(page, '* Select Section:', 'T600');
  await radio(page, type);
  await radio(page, 'practice');
  await nextButton(page).click();
  await h2(page, 'Directions: Step 2 of 5');
  await page.getByLabel('* Directions:').fill('Synthetic directions for an accessibility check.');
  await nextButton(page).click();
  if (step === 3) return;
  const row = dataRow(page, /Nominative Case Vocab/);
  await row.locator('label.label--checkbox').click();
  await expect(row.getByRole('checkbox')).toBeChecked();
  // Into the Positions step from the keyboard.
  await pressOn(page, nextButton(page));
  await h2(page, 'Add Positions: Step 4 of 5');
}

// The six default positions (assignmentsReducer DEFAULT_POSITIONS). Position n is the nth card.
const cards = (page: Page) =>
  page.locator('article').filter({ has: page.getByRole('heading', { name: /^position \d+$/i }) });
const card = (page: Page, n: number) => cards(page).nth(n - 1);
const helpText = (c: Locator) => c.getByRole('textbox', { name: /Help Text/ });
const moveButton = (scope: Page | Locator, n: number, dir: 'up' | 'down') =>
  scope.getByRole('button', { name: `Move position ${n} ${dir}`, exact: true });
const helpTexts = async (page: Page) => {
  const out: string[] = [];
  for (let i = 1; i <= (await cards(page).count()); i++) out.push(await helpText(card(page, i)).inputValue());
  return out;
};

// design.md "Focus successor table", admin position move: the same card's same button, or its
// other move button when that one is now gone (position 1 has no "up", the last no "down").
function successor(from: number, dir: 'up' | 'down', total: number) {
  const to = dir === 'up' ? from - 1 : from + 1;
  if (dir === 'up') return { to, name: to === 1 ? `Move position 1 down` : `Move position ${to} up` };
  return { to, name: to === total ? `Move position ${total} up` : `Move position ${to} down` };
}

// One move from the keyboard, checked against the model: the card's content moved, and focus is
// on the successor button inside the moved card.
async function moveAndCheck(page: Page, order: string[], from: number, dir: 'up' | 'down', key: 'Enter' | 'Space') {
  const total = order.length;
  const button = moveButton(card(page, from), from, dir);
  await expect(button, `card ${from} has a "Move position ${from} ${dir}" button`).toBeVisible();
  await pressOn(page, button, key);

  const { to, name } = successor(from, dir, total);
  const moved = order.splice(from - 1, 1)[0];
  order.splice(to - 1, 0, moved);
  await expect(helpText(card(page, to)), `position ${from} moved ${dir} to ${to}`).toHaveValue(moved);
  const successorButton = moveButton(card(page, to), to, name.endsWith(' up') ? 'up' : 'down');
  await expect(successorButton, `after moving position ${from} ${dir}, focus is on "${name}" in the moved card`).toBeFocused();
  expect(await helpTexts(page)).toEqual(order);
}

test.describe('a11y focus (admin)', () => {
  // ── R11 modals ─────────────────────────────────────────────────────────────────────────────

  test('a11y R11 ModalPreview: named close button, Tab and Shift+Tab stay inside, Escape closes and returns focus to Preview', async ({ page }) => {
    await assignmentTo(page, 3, 'passage');
    await page.getByLabel('* Passage:').fill('{Satz 1} Der Hund liest ein Buch .');
    const opener = page.getByRole('button', { name: 'Preview' });
    await pressOn(page, opener);
    const dialog = await dialogOpen(page, 'preview passage');

    await expect.soft(dialog.getByRole('button', { name: /close/i }), 'R16: the close button has a name').toBeVisible();
    await expectTabStaysIn(page, dialog, 'Tab', 4);
    await expectTabStaysIn(page, dialog, 'Shift+Tab', 4);

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(opener, 'focus returns to the Preview button').toBeFocused();
  });

  test('a11y R11 DictionaryModal: named close button, Tab and Shift+Tab stay inside, Escape closes and returns focus to Add Word', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/admin/vocablist');
    await dataRow(page, /Komplexe Sätze Vocab/).getByRole('button', { name: /^Edit\b/ }).click();
    await h2(page, 'Vocab List: Komplexe Sätze Vocab');
    const opener = page.getByRole('main').getByRole('button', { name: 'Add Word' });
    await pressOn(page, opener);
    const dialog = await dialogOpen(page, 'choose word from dictionary');
    await visible(dialog.getByRole('button', { name: 'Hund', exact: true }));

    await expect.soft(dialog.getByRole('button', { name: /close/i }), 'R16: the close button has a name').toBeVisible();
    // More presses than the dialog has tab stops (search, filters, 20 words, pagination), so the
    // cycle wraps at least once in each direction.
    const forward = await expectTabStaysIn(page, dialog, 'Tab', 45);
    expect(forward.size, 'Tab moves between several controls in the dialog').toBeGreaterThan(3);
    await expectTabStaysIn(page, dialog, 'Shift+Tab', 45);

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(opener, 'focus returns to the Add Word button').toBeFocused();
  });

  test('a11y R11 ModalDialog: a row delete dialog keeps Tab inside; Escape cancels, deletes nothing, returns focus, and a later refetch leaves focus alone', async ({ page }) => {
    const deletes: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'DELETE') deletes.push(r.url());
    });
    await page.goto('/admin/assignments');
    const row = dataRow(page, /Accusative Case Practice/);
    await visible(row);
    const opener = row.getByRole('button', { name: /\bdelete\b/i });
    await pressOn(page, opener);
    const dialog = page.getByRole('dialog');
    await visible(dialog);
    await expect(page.locator('.ReactModal__Overlay')).toHaveCSS('opacity', '1');

    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
    await expectTabStaysIn(page, dialog, 'Tab', 5);
    await expectTabStaysIn(page, dialog, 'Shift+Tab', 5);

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(opener, 'focus returns to the row Delete button').toBeFocused();
    await page.waitForTimeout(500);
    expect(deletes, 'Escape deletes nothing').toEqual([]);
    await expect(row).toHaveCount(1);

    // An unrelated refetch of the list (a filter that hides the row) must not move focus into the
    // table as if the delete had happened (D-22, design.md "Admin row delete").
    await page.getByRole('button', { name: 'Filter menu', exact: true }).click();
    await page.getByRole('button', { name: 'Assignment Type' }).click();
    await page.locator('.filter').getByRole('button', { name: 'vocab list', exact: true }).click();
    await expect(row).toHaveCount(0);
    await page.waitForTimeout(500);
    const inTable = await page.evaluate(() => !!document.activeElement?.closest('tr, .datalist-card'));
    expect(inTable, `focus is not pulled into the table`).toBe(false);
    expect(deletes).toEqual([]);
  });

  // ── R10 TabList ────────────────────────────────────────────────────────────────────────────

  test('a11y R10 TabList: arrows move focus and selection together, roving tabIndex, aria-controls, click selects', async ({ page }) => {
    await page.goto('/admin/vocablist');
    await dataRow(page, /Komplexe Sätze Vocab/).getByRole('button', { name: /^Edit\b/ }).click();
    await h2(page, 'Vocab List: Komplexe Sätze Vocab');
    const tablist = page.getByRole('tablist');
    const tab = (name: string) => tablist.getByRole('tab', { name, exact: true });
    const names = ['Noun', 'Verb', 'Modifier'];
    await expect(tablist.getByRole('tab')).toHaveCount(3);

    // Exactly the selected tab is in the tab order, and its panel is the one shown.
    async function selectedIs(name: string) {
      for (const n of names) {
        await expect(tab(n), `${n} aria-selected`).toHaveAttribute('aria-selected', String(n === name));
        await expect(tab(n), `${n} tabindex (roving)`).toHaveAttribute('tabindex', n === name ? '0' : '-1');
      }
      await expect(page.getByRole('tabpanel', { name })).toBeVisible();
    }

    // aria-controls names an existing tabpanel, labelled by its tab. Soft, so the keyboard checks
    // below still run and report when it is missing.
    for (const n of names) {
      const controls = await tab(n).getAttribute('aria-controls');
      expect.soft(controls, `${n} has aria-controls`).toBeTruthy();
      if (!controls) continue;
      const panel = page.locator(`[id="${controls}"]`);
      await expect(panel, `${n}'s aria-controls points at one element`).toHaveCount(1);
      await expect(panel).toHaveAttribute('role', 'tabpanel');
      const tabId = await tab(n).getAttribute('id');
      await expect(panel).toHaveAttribute('aria-labelledby', tabId ?? '');
    }

    await selectedIs('Noun');
    await tab('Noun').focus();
    await page.keyboard.press('ArrowRight');
    await expect(tab('Verb'), 'ArrowRight moves focus to Verb').toBeFocused();
    await selectedIs('Verb');
    await page.keyboard.press('ArrowRight');
    await expect(tab('Modifier'), 'ArrowRight moves focus to Modifier').toBeFocused();
    await selectedIs('Modifier');
    await page.keyboard.press('ArrowLeft');
    await expect(tab('Verb'), 'ArrowLeft moves focus back to Verb').toBeFocused();
    await selectedIs('Verb');

    // Tab leaves the tablist (only one tab is in the tab order).
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('role')), 'Tab leaves the tablist').not.toBe('tab');

    // A click selects, and the arrows continue from the clicked tab.
    await tab('Modifier').click();
    await selectedIs('Modifier');
    await page.keyboard.press('ArrowLeft');
    await expect(tab('Verb'), 'ArrowLeft after clicking Modifier moves to Verb').toBeFocused();
    await selectedIs('Verb');
    await tab('Noun').click();
    await selectedIs('Noun');
    await page.keyboard.press('ArrowRight');
    await expect(tab('Verb'), 'ArrowRight after clicking Noun moves to Verb').toBeFocused();
    await selectedIs('Verb');
  });

  // ── R12 position moves and the Positions step heading ───────────────────────────────────────

  test('a11y R12 Positions step: its heading receives focus when the step opens', async ({ page }) => {
    await assignmentTo(page, 4, 'vocab list');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Add Positions: Step 4 of 5' }),
      'the step heading has focus',
    ).toBeFocused();
  });

  test('a11y R12 position moves: focus stays on the moved card\'s button, or its other move button when that one is gone', async ({ page }) => {
    await assignmentTo(page, 4, 'vocab list');
    await expect(cards(page)).toHaveCount(6);
    const order = await helpTexts(page);
    expect(order[2]).toBe('Wann? (When?)');

    // Position 3 up: "Move position 2 up" on the same card (now position 2).
    await moveAndCheck(page, order, 3, 'up', 'Enter');
    // Position 2 up: it becomes position 1, which has no "up", so "Move position 1 down".
    await moveAndCheck(page, order, 2, 'up', 'Space');
    // Position 5 down: it becomes position 6, which has no "down", so "Move position 6 up".
    await moveAndCheck(page, order, 5, 'down', 'Enter');
    // Position 4 down: "Move position 5 down".
    await moveAndCheck(page, order, 4, 'down', 'Space');
  });

  test('a11y R12 [PROPERTY] position moves: every move in a random sequence keeps focus on its successor, never <body>', async ({ page }) => {
    test.setTimeout(240_000);
    await assignmentTo(page, 4, 'vocab list');
    await expect(cards(page)).toHaveCount(6);

    const move = fc
      .record({
        from: fc.integer({ min: 1, max: 6 }),
        dir: fc.constantFrom<'up' | 'down'>('up', 'down'),
        key: fc.constantFrom<'Enter' | 'Space'>('Enter', 'Space'),
      })
      .map((m) => ({ ...m, dir: m.from === 1 ? 'down' : m.from === 6 ? 'up' : m.dir }) as const);

    await fc.assert(
      fc.asyncProperty(fc.array(move, { minLength: 1, maxLength: 5 }), async (moves) => {
        // The page carries over between runs; the model starts from what it shows now.
        const order = await helpTexts(page);
        for (const m of moves) await moveAndCheck(page, order, m.from, m.dir, m.key);
      }),
      { numRuns: 6, seed: SEED, endOnFailure: true, verbose: true },
    );
  });

  // ── R12 / R17 filters ──────────────────────────────────────────────────────────────────────

  for (const { page: listName, url, ready, category, value } of [
    { page: 'assignments', url: '/admin/assignments', ready: /Accusative Case Practice/, category: 'Assignment Type', value: 'vocab list' },
    { page: 'dictionary', url: '/admin/dictionary', ready: null, category: 'Part of Speech', value: 'noun' },
  ]) {
    test(`a11y R12 R17 filters on ${listName}: toggling keeps focus on the toggled button; aria-expanded and aria-pressed follow`, async ({ page }) => {
      await page.goto(url);
      if (ready) await visible(dataRow(page, ready));
      else await visible(page.getByRole('main').getByRole('link', { name: 'Hund', exact: true }));

      // The filter menu toggle: a disclosure with aria-expanded; focus stays on it.
      const toggle = page.getByRole('button', { name: 'Filter menu', exact: true });
      await expect.soft(toggle, 'R17: the filter toggle exposes aria-expanded').toHaveAttribute('aria-expanded', 'false');
      await pressOn(page, toggle);
      await visible(page.getByRole('button', { name: 'Close filter menu' }));
      await expect.soft(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(toggle, 'focus stays on the filter toggle').toBeFocused();

      // The category accordion button: focus stays on it when it opens and closes.
      const accordion = page.getByRole('button', { name: category, exact: true });
      await pressOn(page, accordion);
      await expect(accordion).toHaveAttribute('aria-expanded', 'true');
      await expect(accordion, `focus stays on "${category}" after it opens`).toBeFocused();

      // A filter button: aria-pressed follows, and focus stays on it both ways.
      const filterBtn = page.locator('.filter').getByRole('button', { name: value, exact: true });
      await expect(filterBtn, 'R17: filter buttons expose aria-pressed').toHaveAttribute('aria-pressed', 'false');
      await pressOn(page, filterBtn);
      await expect(filterBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(filterBtn, `focus stays on "${value}" after it is applied`).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(filterBtn).toHaveAttribute('aria-pressed', 'false');
      await expect(filterBtn, `focus stays on "${value}" after it is removed`).toBeFocused();

      // Closing the accordion again from the keyboard keeps focus too.
      await pressOn(page, accordion);
      await expect(accordion).toHaveAttribute('aria-expanded', 'false');
      await expect(accordion, `focus stays on "${category}" after it closes`).toBeFocused();
    });
  }
});
