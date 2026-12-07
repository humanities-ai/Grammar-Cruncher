import { test, expect } from '@playwright/test';
import { checkA11y } from '../../../a11y/axe';
import { blockRuleEngine, localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY, WIDTHS, key } from '../../../a11y/inventory';
import { PENDING } from '../../../a11y/pending';

// R2 (docs/specs/title-ii-ada): every admin page state, at every width, fails exactly the axe
// rules pending.ts records for it (D-1). States that save write only to the e2e mock.
test.describe('a11y axe (admin)', () => {
  test('a11y: every pending.ts key is an inventory state key, and state keys are unique', () => {
    const keys = INVENTORY.flatMap((s) => WIDTHS.map((w) => key(s, w)));
    expect(keys.filter((k, i) => keys.indexOf(k) !== i), 'duplicate state keys').toEqual([]);
    expect(Object.keys(PENDING).filter((k) => !keys.includes(k)), 'pending.ts keys with no state').toEqual([]);
  });

  for (const state of INVENTORY.filter((s) => s.app === 'admin')) {
    for (const width of WIDTHS) {
      const stateKey = key(state, width);
      test(`a11y ${stateKey}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await localOnly(page);
        if (state.ruleEngine === 'fixtures') await routeRuleEngine(page);
        else await blockRuleEngine(page);
        await page.goto(state.url);
        if (state.setup) await state.setup(page);
        await state.ready(page);
        await checkA11y(page, stateKey);
      });
    }
  }
});
