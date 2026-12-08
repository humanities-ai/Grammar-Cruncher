import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY, WIDTHS, key, type PageState } from '../../../a11y/inventory';

// T13 of docs/specs/title-ii-ada/plan.md, `structure.spec.ts` (R15, R20, C11, C19). As the student
// structure.spec.ts (T7), for every admin page state in the inventory, at both widths:
// - R20: exactly one h1, with an accessible name, and exactly one main landmark; no skipped heading
//   level (in document order, each heading assistive technology sees is at most one level deeper
//   than the one before it, the first being the h1's level 1); axe, limited to the structure rules
//   below, reports nothing. No pending.ts entries: these all pass once T13 lands.
// - R15: the first tabbable element in document order is a link named "Skip to main content",
//   reachable from the keyboard (Shift+Tab walks back to it from wherever the page left focus) and
//   visible once focused; Enter on it focuses `#main`, the main landmark with tabindex="-1"
//   (C19: today it targets the unfocusable #gc-header), and the next Tab lands inside main.
//   While a modal is open (modal-dialog, modal-preview, dictionary-modal) R11 keeps Tab inside the
//   dialog and hides the page behind it, so there the skip link is not checked, only R20.
// - NotFound (pages/error/NotFound.jsx, NoLayout) at an unknown URL needs a main and the skip link
//   too: the inventory's `not-found` (/admin/nope) plus /admin/does-not-exist below.
// Key presses are real (Shift+Tab, Enter, Tab): locator.focus() reaches tabindex="-1" elements, so
// it would prove nothing about tab order. No page error is allowed. Rule Engine: as the inventory
// says (fixtures, or refused); nothing but the local stack is reachable. Synthetic data only.

const STRUCTURE_RULES = [
  'landmark-one-main',
  'landmark-no-duplicate-main',
  'landmark-main-is-top-level',
  'page-has-heading-one',
  'heading-order',
  'empty-heading',
  'empty-table-header',
  'skip-link',
];

const ADMIN = INVENTORY.filter((s) => s.app === 'admin');
const MODAL_STATES = new Set(['modal-dialog', 'modal-preview', 'dictionary-modal']);
const MAX_SHIFT_TABS = 150;

async function open(page: Page, state: PageState, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await localOnly(page);
  if (state.ruleEngine === 'fixtures') await routeRuleEngine(page);
  else await blockRuleEngine(page);
  await page.goto(state.url);
  if (state.setup) await state.setup(page);
  await state.ready(page);
}

// The headings assistive technology sees, in document order: h1-h6 and role="heading", minus
// those hidden (display: none, visibility: hidden, or under aria-hidden="true"). With a modal
// open, react-modal hides the page behind it (aria-hidden on the app root), so what is seen is
// the dialog's headings only.
function headings(page: Page): Promise<{ level: number; text: string }[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6, [role="heading"]'))
      .filter((el) => {
        if (el.closest('[aria-hidden="true"]')) return false;
        if (el.getClientRects().length === 0) return false;
        const { visibility } = getComputedStyle(el);
        return visibility !== 'hidden' && visibility !== 'collapse';
      })
      .map((el) => {
        const aria = el.getAttribute('aria-level');
        const level = aria ? Number(aria) : /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : 2;
        return { level, text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) };
      }),
  );
}

// 'SKIP' when the first tabbable element in document order (positive tabIndex first, as the
// browser orders them) is `skip`; otherwise a short description of the element that is first.
function firstTabbableIs(skip: Locator): Promise<string> {
  return skip.evaluate((skipEl) => {
    const selector =
      'a[href], area[href], button, input, select, textarea, iframe, summary, [tabindex], [contenteditable]';
    const tabbable = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((el) => {
      if (el.tabIndex < 0) return false;
      if ((el as HTMLButtonElement).disabled) return false;
      if (el instanceof HTMLInputElement && el.type === 'hidden') return false;
      if (el.closest('[inert]')) return false;
      if (el.getClientRects().length === 0) return false; // display: none, here or above
      const { visibility } = getComputedStyle(el);
      return visibility !== 'hidden' && visibility !== 'collapse';
    });
    const positive = tabbable.filter((el) => el.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex);
    const first = positive[0] ?? tabbable[0];
    if (first === skipEl) return 'SKIP';
    if (!first) return '(nothing is tabbable)';
    const cls = first.getAttribute('class');
    return `<${first.tagName.toLowerCase()}${cls ? ` class="${cls.trim()}"` : ''}> "${(first.textContent ?? '').trim().slice(0, 40)}"`;
  });
}

// Shift+Tab from wherever focus is until the skip link has it. Returns the number of presses, or
// -1 if it never got there.
async function shiftTabTo(page: Page, target: Locator): Promise<number> {
  for (let i = 0; i <= MAX_SHIFT_TABS; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return i;
    await page.keyboard.press('Shift+Tab');
  }
  return -1;
}

// The R15 checks on a page that is ready: skip link first, reachable by keyboard, visible when
// focused, and Enter focuses #main, after which Tab moves into main.
async function expectSkipLink(page: Page, label: string) {
  const skip = page.getByRole('link', { name: 'Skip to main content', exact: true });
  await expect(skip, `${label}: R15: one "Skip to main content" link`).toHaveCount(1);
  expect(await firstTabbableIs(skip), `${label}: R15: the first tabbable element in document order`).toBe('SKIP');
  await expect(skip, `${label}: R15: the skip link targets #main`).toHaveAttribute('href', /#main$/);

  const main = page.locator('#main');
  await expect(main, `${label}: R15: the skip link's target #main exists, once`).toHaveCount(1);
  expect(
    await main.evaluate((el) => el.tagName === 'MAIN' || el.getAttribute('role') === 'main'),
    `${label}: R15/R20: #main is the main landmark`,
  ).toBe(true);
  await expect(main, `${label}: R15: #main can take focus (tabindex="-1")`).toHaveAttribute('tabindex', '-1');

  const presses = await shiftTabTo(page, skip);
  expect(presses, `${label}: R15: Shift+Tab reaches the skip link from the keyboard`).toBeGreaterThanOrEqual(0);
  await expect(skip, `${label}: R15: the focused skip link is visible`).toBeInViewport();
  const box = await skip.boundingBox();
  expect(box && box.width > 10 && box.height > 10, `${label}: R15: the focused skip link is not a 1 px clip`).toBe(true);

  await page.keyboard.press('Enter');
  await expect(main, `${label}: R15: Enter on the skip link focuses #main`).toBeFocused();

  await page.keyboard.press('Tab');
  const after = await main.evaluate((m) => {
    const a = document.activeElement;
    if (!a || a === document.body) return 'focus is on <body>';
    if (m.contains(a)) return 'inside main';
    if (m.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) return 'inside main';
    return `<${a.tagName.toLowerCase()}> "${(a.textContent ?? '').trim().slice(0, 40)}", before main`;
  });
  expect(after, `${label}: R15: after the skip link, Tab continues from main, not the nav`).toBe('inside main');
}

test.describe('a11y structure (admin)', () => {
  for (const state of ADMIN) {
    for (const width of WIDTHS) {
      const stateKey = key(state, width);

      test(`a11y structure ${stateKey}`, async ({ page }) => {
        const pageErrors: string[] = [];
        page.on('pageerror', (e) => pageErrors.push(e.message));
        await open(page, state, width);

        const modal = MODAL_STATES.has(state.name);
        const h1 = page.locator('h1, [role="heading"][aria-level="1"]');
        await expect(h1, `${stateKey}: exactly one h1 (R20)`).toHaveCount(1);
        if (modal) {
          // Behind an open modal the page is aria-hidden, so its h1 has no accessible name there;
          // it still has to have text.
          await expect(h1, `${stateKey}: the h1 has text (R20)`).toHaveText(/\S/);
        } else {
          await expect(h1, `${stateKey}: the h1 has an accessible name (R20)`).toHaveAccessibleName(/\S/);
        }
        await expect(page.locator('main, [role="main"]'), `${stateKey}: exactly one main landmark (R20)`).toHaveCount(1);

        // In a modal state the visible headings are the dialog's, which sit under the page's h1:
        // the first may be an h2.
        const list = await headings(page);
        const skips = list
          .map((h, i) => ({ ...h, prev: i === 0 ? (modal ? 1 : 0) : list[i - 1].level }))
          .filter((h) => h.level > h.prev + 1)
          .map((h) => `h${h.level} "${h.text}" after ${h.prev ? `h${h.prev}` : 'the start of the page'}`);
        expect(
          skips,
          `${stateKey}: no skipped heading level (R20). Headings: ${list.map((h) => `h${h.level} "${h.text}"`).join(', ')}`,
        ).toEqual([]);

        const { violations } = await new AxeBuilder({ page }).withRules(STRUCTURE_RULES).analyze();
        const detail = violations
          .map((v) => `  ${v.id}: ${v.nodes.slice(0, 5).map((n) => JSON.stringify(n.target)).join(', ')}`)
          .join('\n');
        expect(violations.map((v) => v.id), `${stateKey}: axe structure rules\n${detail}`).toEqual([]);

        if (!modal) await expectSkipLink(page, stateKey);
        expect(pageErrors, `uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      });
    }
  }

  // NotFound renders through NoLayout: no Navbar, no MainContainer. It still needs both (R15, R20).
  for (const width of WIDTHS) {
    test(`a11y structure: NotFound at /admin/does-not-exist has one h1, one main and the skip link @${width}`, async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      await page.setViewportSize({ width, height: 900 });
      await localOnly(page);
      await blockRuleEngine(page);
      await page.goto('/admin/does-not-exist');
      await expect(page.getByRole('heading', { level: 1, name: /that page doesn.t seem to exist/ })).toBeVisible();
      await expect(page, 'NotFound stays on its URL').toHaveURL(/\/admin\/does-not-exist$/);

      await expect(page.locator('h1, [role="heading"][aria-level="1"]'), 'R20: exactly one h1').toHaveCount(1);
      await expect(page.locator('main, [role="main"]'), 'R20: exactly one main landmark').toHaveCount(1);
      await expect(page.locator('main, [role="main"]'), 'R20: the h1 is inside main').toContainText(
        /that page doesn.t seem to exist/,
      );
      await expectSkipLink(page, `NotFound @${width}`);
      expect(pageErrors, `uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    });
  }
});
