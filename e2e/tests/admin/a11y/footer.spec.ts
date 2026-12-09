import { test, expect, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY, WIDTHS, key } from '../../../a11y/inventory';

// R35 (docs/specs/title-ii-ada, D-6 B; plan T17; D-38 A puts it in this new file): every admin
// page state, at every width and in both layouts (NotFound renders through NoLayout, C15), has a
// footer with an "Accessibility" link to UF's accessibility hub. A plain same-tab link: if it opened
// a new tab its name would have to say so, so the exact name "Accessibility" rules that out.
// States that save write only to the e2e mock.
const HUB = 'https://accessibility.ufl.edu/';

async function expectAccessibilityLink(page: Page) {
  // An open react-modal dialog (modal-dialog, the dictionary and passage-preview modals) hides the
  // rest of the app from assistive tech (aria-hidden on #root), as a modal should; the footer is
  // then still on the page, just behind the dialog.
  const modalOpen = (await page.locator('#root[aria-hidden="true"]').count()) > 0;
  if (modalOpen) await expect(page.getByRole('dialog')).toHaveCount(1);

  const footer = page.getByRole('contentinfo', { includeHidden: modalOpen });
  await expect(footer, 'exactly one footer (contentinfo) landmark').toHaveCount(1);
  const link = footer.getByRole('link', { name: 'Accessibility', exact: true, includeHidden: modalOpen });
  await expect(link, 'one "Accessibility" link in the footer').toHaveCount(1);
  await expect(link).toBeVisible();
  await expect(link).toHaveText('Accessibility');
  await expect(link).toHaveAttribute('href', HUB);
  await expect(link).not.toHaveAttribute('target', '_blank');
}

test.describe('a11y footer (admin)', () => {
  for (const state of INVENTORY.filter((s) => s.app === 'admin')) {
    for (const width of WIDTHS) {
      const stateKey = key(state, width);
      test(`a11y footer ${stateKey}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await localOnly(page);
        if (state.ruleEngine === 'fixtures') await routeRuleEngine(page);
        else await blockRuleEngine(page);
        await page.goto(state.url);
        if (state.setup) await state.setup(page);
        await state.ready(page);
        await expectAccessibilityLink(page);
      });
    }
  }
});
