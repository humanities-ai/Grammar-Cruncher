import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';

// Regression spec for the N1 follow-up review (.agent/review-title-ii-ada-s6-n1.md, F1), R12 admin
// row delete: a delete the user confirmed but the backend refused (the refetch never comes) must not
// move focus later. Before the fix, its pending record lived 30 s, so filtering the still-listed row
// out pulled focus onto another row's control, as if the delete had happened.
// The DELETE is answered with a synthetic 500 by page.route; nothing is written. Synthetic data only.

const visible = (l: Locator) => expect(l).toBeVisible();
const ROWS = 'tr:visible:has(td), .datalist-card:visible';
const rows = (page: Page) => page.locator(ROWS);
const dataRow = (page: Page, text: string | RegExp) => rows(page).filter({ hasText: text });

test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ page }) => {
  await localOnly(page);
  await blockRuleEngine(page);
});

test('a11y R12 N1-F1: a confirmed delete whose DELETE fails, then the row filtered out -> focus is not pulled into the table', async ({ page }) => {
  await page.route(/\/v1\.\d+\/assignment-admin\//, async (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"synthetic"}' });
  });
  await page.goto('/admin/assignments');
  const row = dataRow(page, /Accusative Case Practice/);
  await visible(row);
  await row.getByRole('button', { name: /^Delete row/ }).click();
  const dialog = page.getByRole('dialog');
  await visible(dialog);
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForTimeout(1000);
  await expect(row).toHaveCount(1); // the delete failed; the row is still listed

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
  expect(active, 'a failed delete must not move focus on a later filter').not.toMatch(/row:/);
});
