import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';

// Regression spec for review finding N1 of the S6 delta review (.agent/review-title-ii-ada-s6.md),
// R12 (design.md "Focus successor table", admin row delete): a delete the user *cancelled* must not
// move focus later. Before the fix, DataTable's pending-delete record was refreshed by every click
// and key press anywhere, so it never expired: cancelling a delete and then filtering the row out
// pulled focus onto another row's control, as if the delete had happened.
// Run both ways: straight after the cancel, and after the reviewer's 35 s idle (past the 30 s window).
// Data: the e2e mock's seed (apps/admin/mock-backend/seed.js); nothing is written. Synthetic data only.

const visible = (l: Locator) => expect(l).toBeVisible();
const ROWS = 'tr:visible:has(td), .datalist-card:visible';
const rows = (page: Page) => page.locator(ROWS);
const dataRow = (page: Page, text: string | RegExp) => rows(page).filter({ hasText: text });

test.beforeEach(async ({ page }) => {
  await localOnly(page);
  await blockRuleEngine(page);
});

test.describe('a11y review s6 N1: a cancelled delete never moves focus', () => {
  for (const idleMs of [0, 35_000]) {
    test(`a11y R12 N1: cancel a row delete, wait ${idleMs / 1000} s, filter the row out -> focus is not pulled into the table`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('/admin/assignments');
      const row = dataRow(page, /Accusative Case Practice/);
      await visible(row);

      await row.getByRole('button', { name: /^Delete row/ }).click();
      const dialog = page.getByRole('dialog');
      await visible(dialog);
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      if (idleMs) await page.waitForTimeout(idleMs);

      await page.getByRole('button', { name: 'Filter menu' }).click();
      await page.getByRole('button', { name: 'Assignment Type' }).click();
      const vocabFilter = page.locator('.filter button.filter-btn', { hasText: /^vocab list$/ });
      await visible(vocabFilter);
      await vocabFilter.click();
      await expect(row).toHaveCount(0);
      // restoreFocus runs on the rows update; give a pending setTimeout(0) its turn.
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
