import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY, WIDTHS, key, type PageState } from '../../../a11y/inventory';

// T7 of docs/specs/title-ii-ada/plan.md, `structure.spec.ts` (R20, C11). For every student page
// state in the inventory, at both widths:
// - exactly one h1, with an accessible name, and exactly one main landmark;
// - no skipped heading level: in document order, each heading exposed to assistive technology is
//   at most one level deeper than the one before it, and the first is the h1's level 1;
// - axe, limited to the structure rules below, reports nothing. No pending.ts entries: these all
//   pass once T7 lands (plan.md).
// Plus R20's "paradigm ... tables SHALL have header cells with scope", on the two states that show
// a paradigm table. Rule Engine: as the inventory says (fixtures, or refused); nothing but the
// local stack is reachable.

const STRUCTURE_RULES = [
  'landmark-one-main',
  'landmark-no-duplicate-main',
  'landmark-main-is-top-level',
  'page-has-heading-one',
  'heading-order',
  'empty-heading',
  'empty-table-header',
];

const STUDENT = INVENTORY.filter((s) => s.app === 'student');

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
// those hidden (display: none, visibility: hidden, or under aria-hidden="true").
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

test.describe('a11y structure (student)', () => {
  for (const state of STUDENT) {
    for (const width of WIDTHS) {
      const stateKey = key(state, width);

      test(`a11y structure ${stateKey}`, async ({ page }) => {
        const pageErrors: string[] = [];
        page.on('pageerror', (e) => pageErrors.push(e.message));
        await open(page, state, width);

        const h1 = page.locator('h1, [role="heading"][aria-level="1"]');
        await expect(h1, `${stateKey}: exactly one h1 (R20)`).toHaveCount(1);
        await expect(h1, `${stateKey}: the h1 has an accessible name (R20)`).toHaveAccessibleName(/\S/);
        await expect(page.locator('main, [role="main"]'), `${stateKey}: exactly one main landmark (R20)`).toHaveCount(1);

        const list = await headings(page);
        const skips = list
          .map((h, i) => ({ ...h, prev: i === 0 ? 0 : list[i - 1].level }))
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
        expect(pageErrors, `uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      });
    }
  }

  // R20: paradigm tables have header cells with scope: every th has scope "col" or "row" and text,
  // and each body row starts with a row header (the person or the case).
  for (const name of ['builder-word-selected', 'builder-verb-selected']) {
    const state = STUDENT.find((s) => s.name === name);
    test(`a11y structure: the paradigm table has header cells with scope: ${name}`, async ({ page }) => {
      expect(state, `inventory.ts has the student state "${name}"`).toBeTruthy();
      await open(page, state!, 1280);
      const table = page.locator('.cs__paradigm-table');
      await expect(table, 'one paradigm table').toHaveCount(1);
      const cells = await table.locator('th').evaluateAll((ths) =>
        ths.map((th) => ({ text: (th.textContent ?? '').trim(), scope: th.getAttribute('scope') })),
      );
      expect(cells.length, 'the table has header cells').toBeGreaterThan(0);
      expect(
        cells.filter((c) => !c.text || !['col', 'row'].includes(c.scope ?? '')),
        'every th has text and scope="col" or "row"',
      ).toEqual([]);
      const rowStarts = await table
        .locator('tbody tr')
        .evaluateAll((rows) => rows.map((r) => {
          const first = r.firstElementChild;
          return first ? `${first.tagName.toLowerCase()}[scope=${first.getAttribute('scope')}] ${(first.textContent ?? '').trim()}` : '(empty row)';
        }));
      expect(rowStarts.length, 'the table has body rows').toBeGreaterThan(0);
      expect(
        rowStarts.filter((r) => !r.startsWith('th[scope=row] ')),
        'each body row starts with a th scope="row"',
      ).toEqual([]);
    });
  }
});
