import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';
import { URLS } from '../../../stack';

// Regression spec for the N1 delta review (.agent/review-title-ii-ada-s6-n1.md, R1), R12 admin row
// delete (design.md "Focus successor table"):
// - R1: after a confirmed delete, react-modal returns focus to the row's Delete button while the
//   DELETE is in flight. A key press there (even a lone Shift) must not cancel the focus move: when
//   the refetch lands, focus still goes to the next row's first control.
// - N1 by the other cancel paths: a delete cancelled with Escape, or by clicking the overlay, never
//   moves focus later (review-s6-n1.spec.ts covers the Cancel button).
// Synthetic data only: the e2e mock's seed, plus vocab lists named "A11Y N1 …" created in the e2e mock.

const RUN = Date.now().toString(36).slice(-6).toUpperCase();
const visible = (l: Locator) => expect(l).toBeVisible();
const ROWS = 'tr:visible:has(td), .datalist-card:visible';
const rows = (page: Page) => page.locator(ROWS);
const dataRow = (page: Page, text: string | RegExp) => rows(page).filter({ hasText: text });

const focusIsFirstControlOf = (row: Locator): Promise<string> =>
  row.evaluate((rowEl) => {
    const tabbable = Array.from(
      rowEl.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
    ).filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0);
    const a = document.activeElement;
    if (tabbable.length && a === tabbable[0]) return 'first control';
    if (!a || a === document.body) return '<body>';
    return `${a.tagName.toLowerCase()}#${a.id} "${(a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 60)}"`;
  });

// Three fresh vocab lists, and the page shown only those, so the rows are known.
async function threeLists(page: Page, request: APIRequestContext, tag: string) {
  const prefix = `A11Y N1 ${RUN} ${tag}`;
  const names = [1, 2, 3].map((n) => `${prefix}-${n}`);
  for (const name of names) {
    const res = await request.post(`${URLS.mock}/v1.1/vocab?hash=x`, { data: { name, module: [] } });
    expect(res.ok()).toBe(true);
  }
  await page.route(/\/v1\.\d+\/vocab(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const lists = (await response.json()) as { name: string }[];
    return route.fulfill({ response, json: lists.filter((l) => l.name.startsWith(prefix)) });
  });
  return names;
}

test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ page }) => {
  await localOnly(page);
  await blockRuleEngine(page);
});

test.describe('a11y review s6 N1 keys', () => {
  for (const shift of [false, true]) {
    test(`a11y R12 N1-R1: confirmed delete, ${shift ? 'Shift pressed' : 'no key'} while the DELETE is in flight -> next row first control`, async ({ page, request }) => {
      const [first, second] = await threeLists(page, request, shift ? 'S1' : 'S0');
      // A backend that takes 2 s to answer the DELETE (the production API is remote; the mock answers in ms).
      await page.route(/\/v1\.\d+\/vocab\//, async (route) => {
        if (route.request().method() !== 'DELETE') return route.fallback();
        await new Promise((r) => setTimeout(r, 2000));
        return route.fallback();
      });
      await page.goto('/admin/vocablist');
      await expect(rows(page)).toHaveCount(3);
      const delBtn = dataRow(page, first).getByRole('button', { name: /\bdelete\b/i });
      await delBtn.click();
      const dialog = page.getByRole('dialog');
      await visible(dialog);
      await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      // react-modal has returned focus to the row's Delete button; the DELETE is still pending.
      await expect.poll(() => delBtn.evaluate((el) => el === document.activeElement)).toBe(true);
      if (shift) await page.keyboard.press('Shift');
      await expect(dataRow(page, first)).toHaveCount(0, { timeout: 10_000 });
      await page.waitForTimeout(500);
      expect(await focusIsFirstControlOf(dataRow(page, second)), 'R12 successor after a confirmed delete').toBe('first control');
    });
  }

  for (const how of ['Escape', 'overlay'] as const) {
    test(`a11y R12 N1: cancel a row delete by ${how}, filter the row out -> focus is not pulled into the table`, async ({ page }) => {
      await page.goto('/admin/assignments');
      const row = dataRow(page, /Accusative Case Practice/);
      await visible(row);
      await row.getByRole('button', { name: /^Delete row/ }).click();
      await visible(page.getByRole('dialog'));
      if (how === 'Escape') await page.keyboard.press('Escape');
      else await page.locator('.ReactModal__Overlay').click({ position: { x: 5, y: 5 } });
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await page.getByRole('button', { name: 'Filter menu' }).click();
      await page.getByRole('button', { name: 'Assignment Type' }).click();
      const vocabFilter = page.locator('.filter button.filter-btn', { hasText: /^vocab list$/ });
      await visible(vocabFilter);
      await vocabFilter.click();
      await expect(row).toHaveCount(0);
      await page.waitForTimeout(500);
      const active = await page.evaluate(() => {
        const a = document.activeElement;
        if (!a || a === document.body) return '<body>';
        return (a.getAttribute('aria-label') || a.textContent || a.tagName).trim().slice(0, 60);
      });
      expect(active, 'focus is not pulled onto a row control by a cancelled delete').not.toMatch(/row:/);
    });
  }
});
