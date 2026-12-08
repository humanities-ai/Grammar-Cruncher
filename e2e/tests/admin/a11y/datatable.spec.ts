import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';
import { WIDTHS } from '../../../a11y/inventory';
import { URLS } from '../../../stack';

// T11 of docs/specs/title-ii-ada/plan.md, the admin DataTable (components/DataTable):
// - R19: native table semantics (no role="grid"); each `th`'s accessible name is its visible
//   column text, with no aria-label override; sort state is `aria-sort` on the `th`, and the sort
//   control is a `button` inside it; every id is unique in the DOM at every width (C11: axe no
//   longer checks duplicate ids, so this does).
// - R16: every row control's name names the item it acts on ("Edit Komplexe Sätze Vocab", not
//   "Edit row"), keeps its verb (Preview is not "Config row"), and contains its visible label.
// - R12 (design.md "Focus successor table", admin row delete): after a confirmed delete and the
//   refetch, focus is on the next row's first control, else the previous row's, else the page h1;
//   never <body>.
// Pages: the four list pages plan.md names (assignments; vocablist; courses after a course is
// chosen; dictionary after a search), plus the two other DataTable states the inventory reaches:
// the vocab list form (View/Remove rows of German words) and the assignment form's Vocab step,
// the one caller with the "select" add-on, whose checkboxes are where the desktop table and the
// mobile cards share ids today. Courses and Dictionary render no DataTable (Courses.jsx is an
// AutoComplete with Edit/Delete; Dictionary.jsx a list of word links), so only the page-wide
// checks (no grid, unique ids) apply to them; the per-table checks would be vacuous there.
// Not covered here: the DataTable `lang` column prop (R25). No page passes it until T19, and no
// route reaches a DataTable with it without a product edit, so the reviewer checks it by reading.
// Data: the seed's own lists and assignments (apps/admin/mock-backend/seed.js). The R12 test adds
// vocab lists named "A11Y Del …" to the e2e mock only, and deletes them.

const RUN = Date.now().toString(36).slice(-6).toUpperCase();
const A201 = 'Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const visible = (l: Locator) => expect(l).toBeVisible();
const h1 = (page: Page, name: string) => visible(page.getByRole('heading', { level: 1, name }));
const h2 = (page: Page, name: string) => visible(page.getByRole('heading', { level: 2, name }));

// DataTable renders a desktop table and mobile cards and lets CSS hide one (as in inventory.ts),
// so a data row is whichever of the two is visible at this width. Header rows hold no `td`.
const ROWS = 'tr:visible:has(td), .datalist-card:visible';
const rows = (page: Page) => page.locator(ROWS);
const dataRow = (page: Page, text: string | RegExp) => rows(page).filter({ hasText: text });

async function pick(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
const radio = (page: Page, value: string) =>
  page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) }).click();
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();

interface ListPage {
  name: string;
  url: string;
  open: (page: Page) => Promise<void>;
  // The row controls' verbs, one control each per row. Absent: the page has no DataTable.
  verbs?: string[];
  // A column whose sort button the sort test presses (its visible header text).
  sortBy?: string;
}

const PAGES: ListPage[] = [
  {
    name: 'assignments',
    url: '/admin/assignments',
    open: async (page) => {
      await h1(page, 'Assignment Management');
      await visible(dataRow(page, A201));
    },
    verbs: ['Preview', 'Edit', 'Delete'],
    sortBy: 'Name',
  },
  {
    name: 'vocablist',
    url: '/admin/vocablist',
    open: async (page) => {
      await h1(page, 'Vocab List Management');
      await visible(dataRow(page, 'Komplexe Sätze Vocab'));
    },
    verbs: ['Config', 'Edit', 'Delete'],
    sortBy: 'Name',
  },
  {
    name: 'courses (GER2340 chosen)',
    url: '/admin/courses',
    open: async (page) => {
      await h1(page, 'Course Management');
      await pick(page, 'Select Course:', 'GER2340');
      await visible(page.getByRole('main').getByRole('link', { name: 'Edit' }));
    },
  },
  {
    name: 'dictionary (searched)',
    url: '/admin/dictionary',
    open: async (page) => {
      await h1(page, 'Dictionary Management');
      // A partial term: an exact match redirects to the word's page.
      await page.getByRole('textbox', { name: 'Search dictionary for...' }).fill('Hun');
      await visible(page.getByRole('main').getByRole('link', { name: 'Hund', exact: true }));
    },
  },
  {
    name: 'vocablist edit form',
    url: '/admin/vocablist',
    open: async (page) => {
      await h1(page, 'Vocab List Management');
      // Whatever the Edit control is called, it says Edit (its visible label at 320).
      await dataRow(page, 'Komplexe Sätze Vocab').getByRole('button', { name: /\bedit\b/i }).click();
      await h2(page, 'Vocab List: Komplexe Sätze Vocab');
      await visible(dataRow(page, 'Professorin'));
    },
    verbs: ['View', 'Remove'],
    sortBy: 'Spelling',
  },
  {
    // Nothing is saved: the form stops at step 3.
    name: 'assignment form Vocab step',
    url: '/admin/assignments/add',
    open: async (page) => {
      await h2(page, 'General Info: Step 1 of 5');
      await page.getByLabel('* Name:').fill(`A11Y Assignment ${RUN}`);
      await pick(page, '* Select Course:', 'GER2340');
      await pick(page, '* Select Module:', 'Module 1: Nouns');
      await pick(page, '* Select Section:', 'T600');
      await radio(page, 'vocab list');
      await radio(page, 'practice');
      await next(page);
      await h2(page, 'Directions: Step 2 of 5');
      await page.getByLabel('* Directions:').fill('Synthetic directions for an accessibility check.');
      await next(page);
      await h2(page, 'Add Vocab List: Step 3 of 5');
      await visible(dataRow(page, 'Nominative Case Vocab'));
    },
    verbs: ['Select', 'Preview'],
    sortBy: 'Name',
  },
];

async function openPage(page: Page, width: number, p: ListPage) {
  await page.setViewportSize({ width, height: 900 });
  await localOnly(page);
  await blockRuleEngine(page);
  await page.goto(p.url);
  await p.open(page);
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

// The row's item: the text of its first data cell (desktop `td`, mobile `dd`) that holds no
// control, which is the DataTable's first (display) column.
function rowItem(row: Locator): Promise<string> {
  return row.evaluate((el) => {
    const cells = Array.from(el.querySelectorAll('td, dd')).filter(
      (c) => !c.querySelector('button, input, a, select, textarea'),
    );
    return (cells[0]?.textContent ?? '').replace(/\s+/g, ' ').trim();
  });
}

// 'first control' when document.activeElement is the row's first tabbable control; otherwise a
// short description of what has focus ('<body>' when nothing does).
function focusIsFirstControlOf(row: Locator): Promise<string> {
  return row.evaluate((rowEl) => {
    const selector = 'a[href], button, input, select, textarea, [tabindex], [contenteditable]';
    const tabbable = Array.from(rowEl.querySelectorAll<HTMLElement>(selector)).filter(
      (el) =>
        el.tabIndex >= 0 &&
        !(el as HTMLButtonElement).disabled &&
        !(el instanceof HTMLInputElement && el.type === 'hidden') &&
        el.getClientRects().length > 0,
    );
    const active = document.activeElement;
    if (tabbable.length && active === tabbable[0]) return 'first control';
    if (!active || active === document.body) return '<body>';
    return `${active.tagName.toLowerCase()} "${(active.textContent ?? '').trim().slice(0, 60)}" ${
      active.getAttribute('aria-label') ?? ''
    } (first control: ${tabbable[0] ? tabbable[0].outerHTML.slice(0, 120) : 'none'})`;
  });
}

const activeDescription = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return '<body>';
    return `${a.tagName.toLowerCase()} "${(a.textContent ?? '').trim().slice(0, 60)}"`;
  });

test.describe('a11y datatable (admin)', () => {
  for (const p of PAGES) {
    for (const width of WIDTHS) {
      const at = `${p.name} @${width}`;

      test(`a11y datatable: no role=grid on ${at}`, async ({ page }) => {
        await openPage(page, width, p);
        await expect(page.locator('[role="grid"]')).toHaveCount(0);
      });

      test(`a11y datatable: every id is unique on ${at}`, async ({ page }) => {
        await openPage(page, width, p);
        const duplicates = await page.evaluate(() => {
          const counts = new Map<string, number>();
          for (const el of Array.from(document.querySelectorAll('[id]'))) {
            counts.set(el.id, (counts.get(el.id) ?? 0) + 1);
          }
          return Array.from(counts).filter(([, n]) => n > 1).map(([id, n]) => `${id} ×${n}`);
        });
        expect(duplicates, 'ids used more than once').toEqual([]);
      });

      if (!p.verbs) continue;
      const verbs = p.verbs;

      test(`a11y datatable: each th is named by its visible column text on ${at}`, async ({ page }) => {
        await openPage(page, width, p);
        const headers = page.locator('th');
        expect(await headers.count(), 'header cells in the DOM').toBeGreaterThan(0);
        const problems: string[] = [];
        for (const th of await headers.all()) {
          const text = squash(await th.evaluate((el) => (el as HTMLElement).innerText || el.textContent || ''));
          // No override, visible or not: the name comes from the content.
          for (const attr of ['aria-label', 'aria-labelledby']) {
            const value = await th.getAttribute(attr);
            if (value !== null) problems.push(`th "${text}" has ${attr}="${value}"`);
          }
          if (!(await th.isVisible())) continue;
          if (!text) {
            problems.push(`a visible th has no text: ${await th.evaluate((el) => el.outerHTML.slice(0, 120))}`);
            continue;
          }
          const header = { name: text, exact: true };
          const named = await th
            .and(page.getByRole('columnheader', header).or(page.getByRole('rowheader', header)))
            .count();
          if (!named) problems.push(`th "${text}" is not a header named "${text}"`);
        }
        expect(problems, 'header names (R19)').toEqual([]);
      });

      test(`a11y datatable: aria-sort is only on th, and each column header's sort control is a button in it, on ${at}`, async ({ page }) => {
        await openPage(page, width, p);
        const misplaced = await page.evaluate(() =>
          Array.from(document.querySelectorAll('[aria-sort]'))
            .filter((el) => el.tagName !== 'TH')
            .map((el) => el.outerHTML.slice(0, 120)),
        );
        expect(misplaced, 'aria-sort on something other than a th').toEqual([]);
        const sortTh = page.locator('th').filter({ hasText: new RegExp(`^\\s*${esc(p.sortBy!)}\\s*$`, 'i') });
        expect(await sortTh.count(), `th "${p.sortBy}" in the DOM`).toBeGreaterThan(0);
        for (const th of await sortTh.all()) {
          await expect(th.locator('button')).toHaveCount(1);
        }
      });

      if (width === 1280) {
        // At 320 the table is hidden today and the cards have no sort control, so the press is
        // checked where the control is visible.
        test(`a11y datatable: pressing a sort button sets aria-sort on its th on ${at}`, async ({ page }) => {
          await openPage(page, width, p);
          const th = page.locator('th:visible').filter({ hasText: new RegExp(`^\\s*${esc(p.sortBy!)}\\s*$`, 'i') });
          await expect(th).toHaveCount(1);
          const button = th.getByRole('button');
          await expect(button).toHaveAccessibleName(new RegExp(esc(p.sortBy!), 'i'));
          await button.click();
          await expect(th).toHaveAttribute('aria-sort', 'ascending');
          await button.click();
          await expect(th).toHaveAttribute('aria-sort', 'descending');
          const sorted = await page.evaluate(() =>
            Array.from(document.querySelectorAll('th:not([aria-sort="none"])[aria-sort]')).filter(
              (el) => (el as HTMLElement).offsetParent !== null,
            ).length,
          );
          expect(sorted, 'visible headers with aria-sort ascending/descending').toBe(1);
        });
      }

      // The page is settled (open() waited for its rows), so these are one-shot counts, collected
      // into a single list of problems rather than a retrying assertion per control.
      test(`a11y datatable: row controls name their item on ${at}`, async ({ page }) => {
        await openPage(page, width, p);
        const all = await rows(page).all();
        expect(all.length, 'visible data rows').toBeGreaterThan(0);
        const problems: string[] = [];
        for (const row of all) {
          const item = await rowItem(row);
          expect(item, 'row item text').not.toBe('');
          const named = new RegExp(esc(item));
          const roles = ['button', 'checkbox', 'link'] as const;
          for (const verb of verbs) {
            const role = verb === 'Select' ? 'checkbox' : 'button';
            const n = await row.getByRole(role, { name: new RegExp(`\\b${verb}\\b`, 'i') }).count();
            if (n !== 1) problems.push(`row "${item}": ${n} ${role}s named with "${verb}" (want 1)`);
          }
          for (const role of roles) {
            const generic = await row
              .getByRole(role, { name: /^(config|edit|delete|preview|view|remove|select) (row|item)$/i })
              .count();
            if (generic) problems.push(`row "${item}": ${generic} ${role}(s) named "<verb> row/item"`);
            const total = await row.getByRole(role).count();
            const withItem = await row.getByRole(role, { name: named }).count();
            if (withItem !== total) {
              problems.push(`row "${item}": ${total - withItem} of ${total} ${role}(s) don't name the item`);
            }
            // 2.5.3: a control with a visible label keeps that label in its name.
            for (const control of await row.getByRole(role).all()) {
              const label = squash(await control.evaluate((el) => (el as HTMLElement).innerText || ''));
              if (!label) continue;
              const keeps = await control.and(row.getByRole(role, { name: new RegExp(esc(label), 'i') })).count();
              if (!keeps) problems.push(`row "${item}": the ${role} labelled "${label}" lacks it in its name`);
            }
          }
        }
        expect(problems, 'row control names (R16)').toEqual([]);
      });
    }
  }

  for (const width of WIDTHS) {
    test(`a11y datatable: R12 row delete moves focus to the next row, else the previous, else the h1 @${width}`, async ({
      page,
      request,
    }) => {
      const prefix = `A11Y Del ${RUN} ${width}`;
      const [first, middle, last] = [1, 2, 3].map((n) => `${prefix}-${n}`);
      for (const name of [first, middle, last]) {
        const res = await request.post(`${URLS.mock}/v1.1/vocab?hash=x`, { data: { name, module: [] } });
        expect(res.ok(), `POST vocab ${name}`).toBe(true);
      }

      await page.setViewportSize({ width, height: 900 });
      await localOnly(page);
      await blockRuleEngine(page);
      // The page lists only this test's three lists, in the order the mock created them: the
      // mock's own answer to every GET vocab, filtered. Deletes go to the e2e mock unchanged.
      await page.route(/\/v1\.\d+\/vocab(\?|$)/, async (route) => {
        if (route.request().method() !== 'GET') return route.fallback();
        const response = await route.fetch();
        const lists = (await response.json()) as { name: string }[];
        return route.fulfill({ response, json: lists.filter((l) => l.name.startsWith(prefix)) });
      });

      await page.goto('/admin/vocablist');
      await h1(page, 'Vocab List Management');
      await expect(rows(page)).toHaveCount(3);
      await expect(rows(page).nth(0)).toContainText(first);
      await expect(rows(page).nth(1)).toContainText(middle);
      await expect(rows(page).nth(2)).toContainText(last);

      async function deleteRow(name: string, remaining: number) {
        await dataRow(page, name).getByRole('button', { name: /\bdelete\b/i }).click();
        const dialog = page.getByRole('dialog');
        await visible(dialog);
        await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
        // The refetch has landed and the dialog has closed (and returned focus, if it does).
        await expect(dataRow(page, name)).toHaveCount(0);
        await expect(rows(page)).toHaveCount(remaining);
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }

      async function expectFocusOnFirstControl(name: string, why: string) {
        const row = dataRow(page, name);
        await expect.poll(() => focusIsFirstControlOf(row), { message: why }).toBe('first control');
        // Still there once everything has settled: nothing took it back.
        expect(await focusIsFirstControlOf(row), why).toBe('first control');
      }

      // A row with a next row: focus goes to the next row's first control.
      await deleteRow(first, 2);
      await expectFocusOnFirstControl(middle, 'after deleting the first row, the next row\'s first control');

      // The last row: focus goes to the previous row's first control.
      await deleteRow(last, 1);
      await expectFocusOnFirstControl(middle, 'after deleting the last row, the previous row\'s first control');

      // The only row: focus goes to the page h1.
      await deleteRow(middle, 0);
      const heading = page.getByRole('heading', { level: 1, name: 'Vocab List Management' });
      await expect
        .poll(() => heading.evaluate((el) => el === document.activeElement), {
          message: 'after deleting the only row, the page h1',
        })
        .toBe(true);
      expect(await activeDescription(page), 'focus after the last delete').not.toBe('<body>');
    });
  }
});
