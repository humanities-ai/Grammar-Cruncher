// The R2 axe check (docs/specs/title-ii-ada, D-1). A state fails exactly the rule IDs pending.ts
// records for it, and none for a state it doesn't list: a new failure fails the run, and so does a
// recorded rule that now passes, until its line is removed. No rule is disabled and nothing is
// excluded (R2's "Allowed exclusions" list is empty).
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { PENDING } from './pending';

// WCAG 2.1 A and AA, and nothing else (no best-practice rules).
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

export async function checkA11y(page: Page, stateKey: string): Promise<void> {
  // A fading modal overlay or a button's colour transition gives axe an in-between colour, so the
  // check waits until no CSS transition is running (CSS animations such as spinners don't count).
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => !(a instanceof CSSTransition) || a.playState !== 'running'),
  );
  const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const failing = [...new Set(violations.map((v) => v.id))].sort();
  const expected = [...(PENDING[stateKey] ?? [])].sort();
  const detail = violations
    .map((v) => `  ${v.id}: ${v.nodes.slice(0, 5).map((n) => JSON.stringify(n.target)).join(', ')}`)
    .join('\n');
  expect(
    failing,
    `${stateKey}: the axe rule IDs that fail must equal its pending.ts entry (D-1). ` +
      `Fix a new failure; delete the line of a rule that now passes.\n${detail || '  (no violations)'}`,
  ).toEqual(expected);
}
