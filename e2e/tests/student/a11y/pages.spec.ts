import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';
import { WIDTHS } from '../../../a11y/inventory';

// T8 of docs/specs/title-ii-ada/plan.md: the student pages outside the builder.
// - R17: the course picker's "Next" exposes aria-disabled="true" until a section is chosen, and is
//   then inoperable (pointer and Enter); once a section is chosen it is enabled and navigates.
// - R17: the assignment list's three sort buttons expose aria-pressed, exactly one true, and the
//   group is a role="group" named by its visible "Sort by" text. Both layouts: the list renders a
//   separate branch at 1024 px and below (Assignments.jsx, `mobile`).
// - R29: Directions' "How to use" instructions name both the keyboard method and the pointer (drag)
//   method, and Directions' headings sit under the page h1 with no skipped level.
// Seed (apps/admin/mock-backend/seed.js): course GER5006 (id 2), section T700 (id 3), assignment
// 201. The Rule Engine is refused and nothing but the local stack is reachable.

const A201 = 'Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale';

async function open(page: Page, url: string, width = 1280) {
  await page.setViewportSize({ width, height: 900 });
  await localOnly(page);
  await blockRuleEngine(page);
  await page.goto(url);
}

// "Next" on the picker: a link today (plan: it stays a Link); a button would do as well.
const pickerNext = (page: Page): Locator =>
  page
    .getByRole('main')
    .getByRole('link', { name: 'Next', exact: true })
    .or(page.getByRole('main').getByRole('button', { name: 'Next', exact: true }));

async function pickerLoaded(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: 'Select Course and Section' })).toBeVisible();
  await expect(page.getByLabel('Course:')).toBeVisible();
}

async function chooseCourse(page: Page) {
  await page.getByLabel('Course:').click();
  await page.getByRole('option', { name: 'GER5006' }).click();
  await expect(page.getByLabel('Course:')).toHaveValue('GER5006');
}

async function chooseSection(page: Page) {
  await page.getByLabel('Section:').click();
  await page.getByRole('option', { name: 'T700' }).click();
  await expect(page.getByLabel('Section:')).toHaveValue('T700');
}

// Still on the picker: same path, same h1.
async function stillOnPicker(page: Page, how: string) {
  await expect(page, `${how}: no navigation`).toHaveURL(/^http:\/\/[^/]+\/(\?.*)?$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Select Course and Section' }), `${how}: the picker is still shown`).toBeVisible();
}

const SORTS = ['Modules', 'Due Date', 'Start Date'];

async function pressedStates(group: Locator) {
  return Promise.all(
    SORTS.map(async (name) => ({
      name,
      pressed: await group.getByRole('button', { name, exact: true }).getAttribute('aria-pressed'),
    })),
  );
}

test.describe('a11y states (student pages)', () => {
  // ── R17: the picker's Next ─────────────────────────────────────────────────────────────────

  test('a11y picker Next is aria-disabled and inert until a section is chosen (R17)', async ({ page }) => {
    await open(page, '/');
    await pickerLoaded(page);
    const next = pickerNext(page);
    await expect(next, 'one "Next" control on the picker').toHaveCount(1);
    await expect(next, 'nothing chosen: Next has aria-disabled="true"').toHaveAttribute('aria-disabled', 'true');

    // Pointer: a real click on it (force skips Playwright's own aria-disabled wait, not the events).
    await next.click({ force: true });
    await stillOnPicker(page, 'nothing chosen, Next clicked');

    // Keyboard: focus it and press Enter.
    await next.focus();
    await expect(next, 'Next can take focus (aria-disabled, not removed)').toBeFocused();
    await page.keyboard.press('Enter');
    await stillOnPicker(page, 'nothing chosen, Enter on Next');

    // A course alone is not enough.
    await chooseCourse(page);
    await expect(next, 'course chosen, no section: Next still has aria-disabled="true"').toHaveAttribute('aria-disabled', 'true');
    await next.click({ force: true });
    await stillOnPicker(page, 'course only, Next clicked');
    await next.focus();
    await expect(next).toBeFocused();
    await page.keyboard.press('Enter');
    await stillOnPicker(page, 'course only, Enter on Next');
  });

  test('a11y picker Next is enabled and navigates once a section is chosen (R17)', async ({ page }) => {
    await open(page, '/');
    await pickerLoaded(page);
    await chooseCourse(page);
    await chooseSection(page);
    const next = pickerNext(page);
    await expect(next, 'section chosen: Next is not aria-disabled').not.toHaveAttribute('aria-disabled', 'true');
    await next.click();
    await expect(page).toHaveURL(/\/assignments\?c=2&s=3$/);
    await expect(page.getByText(A201)).toBeVisible();
  });

  test('a11y picker Next navigates by Enter once a section is chosen (R17)', async ({ page }) => {
    await open(page, '/');
    await pickerLoaded(page);
    await chooseCourse(page);
    await chooseSection(page);
    const next = pickerNext(page);
    await expect(next).not.toHaveAttribute('aria-disabled', 'true');
    await next.focus();
    await expect(next).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/assignments\?c=2&s=3$/);
    await expect(page.getByText(A201)).toBeVisible();
  });

  // ── R17: the sort buttons ──────────────────────────────────────────────────────────────────

  for (const width of WIDTHS) {
    test(`a11y sort buttons expose aria-pressed in a labelled group (R17) @${width}`, async ({ page }) => {
      await open(page, '/assignments?c=2&s=3', width);
      await expect(page.getByText(A201)).toBeVisible();

      const group = page.getByRole('group', { name: /^Sort by:?$/ });
      await expect(group, 'one role="group" named by its "Sort by" text').toHaveCount(1);
      await expect(group.getByRole('button'), 'the group holds the three sort buttons').toHaveText(SORTS);

      const start = await pressedStates(group);
      expect(start, 'every sort button has aria-pressed; Modules (the default sort) is the pressed one').toEqual([
        { name: 'Modules', pressed: 'true' },
        { name: 'Due Date', pressed: 'false' },
        { name: 'Start Date', pressed: 'false' },
      ]);

      await group.getByRole('button', { name: 'Due Date', exact: true }).click();
      expect(await pressedStates(group), 'after "Due Date": it alone is pressed').toEqual([
        { name: 'Modules', pressed: 'false' },
        { name: 'Due Date', pressed: 'true' },
        { name: 'Start Date', pressed: 'false' },
      ]);

      await group.getByRole('button', { name: 'Start Date', exact: true }).click();
      expect(await pressedStates(group), 'after "Start Date": it alone is pressed').toEqual([
        { name: 'Modules', pressed: 'false' },
        { name: 'Due Date', pressed: 'false' },
        { name: 'Start Date', pressed: 'true' },
      ]);
    });
  }

  // ── R29: Directions ────────────────────────────────────────────────────────────────────────

  test('a11y Directions "How to use" names both the keyboard and the pointer method (R29)', async ({ page }) => {
    await open(page, '/assignment?c=2&s=3&a=201');
    await expect(page.getByRole('heading', { level: 1, name: A201 })).toBeVisible();
    const howTo = page.getByRole('heading', { name: /^How to use/ });
    await expect(howTo, 'a "How to use" heading').toHaveCount(1);

    // The instruction items that follow "How to use", in document order, inside main.
    const items = await howTo.evaluate((heading) => {
      const main = heading.closest('main') ?? document.body;
      return Array.from(main.querySelectorAll('li'))
        .filter((li) => heading.compareDocumentPosition(li) & Node.DOCUMENT_POSITION_FOLLOWING)
        .map((li) => (li.textContent ?? '').replace(/\s+/g, ' ').trim());
    });
    expect(items.length, 'the "How to use" section has instruction items').toBeGreaterThan(0);
    const all = items.join('\n');
    expect(all, `R29: the instructions name the keyboard method. Items:\n${all}`).toMatch(/keyboard/i);
    expect(all, `R29: the instructions name the pointer method. Items:\n${all}`).toMatch(/\b(drag|mouse|pointer)/i);
    // The placing instruction is not drag-only: whichever item says how to drag a word into a
    // position also names the keyboard way, or a neighbouring item does.
    const dragIdx = items.findIndex((t) => /\bdrag/i.test(t));
    if (dragIdx >= 0) {
      const near = items.slice(Math.max(0, dragIdx - 1), dragIdx + 2).join(' ');
      expect(near, `R29: the drag instruction "${items[dragIdx]}" has a keyboard alternative beside it`).toMatch(/keyboard/i);
    }
  });

  test('a11y Directions headings sit under the page h1 with no skipped level (R29, R20)', async ({ page }) => {
    await open(page, '/assignment?c=2&s=3&a=201');
    await expect(page.getByRole('heading', { level: 1, name: A201 })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^How to use/ })).toBeVisible();

    const levels = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('main h1, main h2, main h3, main h4, main h5, main h6, main [role="heading"]'))
        .filter((el) => el.getClientRects().length > 0 && !el.closest('[aria-hidden="true"]'))
        .map((el) => {
          const aria = el.getAttribute('aria-level');
          const level = aria ? Number(aria) : /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : 2;
          return { level, text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) };
        }),
    );
    const shown = levels.map((h) => `h${h.level} "${h.text}"`).join(', ');
    expect(levels.filter((h) => h.level === 1).length, `one h1 in main. Headings: ${shown}`).toBe(1);
    expect(levels[0]?.level, `the h1 comes first. Headings: ${shown}`).toBe(1);
    const rest = levels.slice(1);
    expect(rest.length, `Directions has section headings. Headings: ${shown}`).toBeGreaterThan(0);
    expect(rest.filter((h) => h.level < 2 || h.level > 3), `Directions' headings are h2 or h3. Headings: ${shown}`).toEqual([]);
    const skips = levels.filter((h, i) => i > 0 && h.level > levels[i - 1].level + 1);
    expect(skips, `no skipped heading level. Headings: ${shown}`).toEqual([]);
    const howTo = levels.find((h) => /^How to use/.test(h.text));
    expect(howTo?.level, '"How to use" is an h2').toBe(2);
  });
});
