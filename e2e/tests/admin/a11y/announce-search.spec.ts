import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';
import { URLS } from '../../../stack';

// T12 of docs/specs/title-ii-ada/plan.md, "SearchFilter, Search, TabList, modals, PositionCard".
// Written from the spec, before the product change.
// - R21: a dictionary search announces "{n} results" through a polite live region (role="status"
//   or aria-live="polite"), without moving focus. n is the number of words the search shows.
// - R23: a search with no match shows and announces "No results" instead of spinning forever
//   ("Loading..." today, pages/dictionary/Dictionary.jsx).
// - R21: moving position 3 up on the assignment form's Positions step announces "Moved to position
//   2 of 6" (the six default positions).
// - R16/R18: the search box has an accessible name from a label (visible, aria-labelledby or
//   aria-label), not from its placeholder alone; on the dictionary page and in DictionaryModal.
// Announcements are read from a log an init script keeps of every text the page's live regions
// take: the announcer clears a region, then sets it on the next frame, and later messages replace
// earlier ones, so a region's final text alone can't show them all (as in
// e2e/tests/student/a11y/announce.spec.ts). Visible text is looked up inside `main`, on elements
// with a real size: announcer regions repeat the text but are visually hidden (1×1 px).
// Data: the e2e mock's seed (apps/admin/mock-backend/seed.js); nothing is saved. Synthetic data only.

const RUN = Date.now().toString(36).slice(-6).toUpperCase();
// A seed-based query (Fuse fuzzy search, utils/searchFilterUtils.js findMatch) that matches several
// words but none exactly (an exact match redirects to the word), and one that matches nothing.
const SOME_QUERY = 'Tisc';
const NO_MATCH_QUERY = 'Xylophonquartett';
const PAGE_SIZE = 20; // components/Pagination numDisplayedItems

interface Announcement {
  polite: boolean;
  text: string;
}

declare global {
  interface Window {
    __announced: Announcement[];
  }
}

const visible = (l: Locator) => expect(l).toBeVisible();
const h2 = (page: Page, name: string | RegExp) => visible(page.getByRole('heading', { level: 2, name }));
const ROWS = 'tr:visible:has(td), .datalist-card:visible';
const dataRow = (page: Page, text: string | RegExp) => page.locator(ROWS).filter({ hasText: text });

async function recordAnnouncements(page: Page) {
  await page.addInitScript(() => {
    window.__announced = [];
    const last = new WeakMap<Element, string>();
    const scan = () => {
      document.querySelectorAll('[role="status"], [role="alert"], [aria-live]').forEach((el) => {
        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (last.get(el) === text) return;
        last.set(el, text);
        const live = el.getAttribute('aria-live');
        const polite = live ? live === 'polite' : el.getAttribute('role') === 'status';
        if (text) window.__announced.push({ polite, text });
      });
    };
    new MutationObserver(scan).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['role', 'aria-live'],
    });
  });
}

const announced = (page: Page) => page.evaluate(() => window.__announced);
const clearAnnounced = (page: Page) => page.evaluate(() => (window.__announced = []));

async function expectAnnounced(page: Page, pattern: RegExp, { polite }: { polite?: boolean } = {}) {
  await expect
    .poll(
      async () =>
        (await announced(page)).some((a) => pattern.test(a.text) && (polite === undefined || a.polite === polite)),
      { message: `a${polite ? ' polite' : 'n'} live region announced ${pattern}`, timeout: 5_000 },
    )
    .toBe(true);
}

// Visible text inside `main`: an element whose own text matches and which has a real size (not a
// visually hidden 1×1 announcer region).
const visibleTextIn = (scope: Locator, pattern: RegExp) =>
  scope.evaluate(
    (root, src) => {
      const re = new RegExp(src, 'i');
      return Array.from(root.querySelectorAll<HTMLElement>('*')).some((el) => {
        const own = Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent)
          .join(' ');
        if (!re.test(own.replace(/\s+/g, ' '))) return false;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none';
      });
    },
    pattern.source,
  );

test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ page }) => {
  await localOnly(page);
  await blockRuleEngine(page);
  await recordAnnouncements(page);
});

// The seed's spellings, to count the words a search shows.
async function spellings(page: Page): Promise<Set<string>> {
  const res = await page.request.get(`${URLS.mock}/v1.1/word?hash=x`);
  expect(res.ok()).toBe(true);
  const { words } = (await res.json()) as { words: { spelling: string }[] };
  return new Set(words.map((w) => w.spelling));
}

async function shownWords(page: Page, known: Set<string>) {
  const names = await page.getByRole('main').getByRole('link').allInnerTexts();
  return names.map((n) => n.trim()).filter((n) => known.has(n));
}

const searchBox = (scope: Page | Locator) => scope.getByPlaceholder('Search dictionary for...');

async function openDictionary(page: Page) {
  await page.goto('/admin/dictionary');
  await visible(page.getByRole('main').getByRole('link', { name: 'Hund', exact: true }));
}

async function search(page: Page, query: string) {
  await searchBox(page).fill(query);
  const button = page.getByRole('main').getByRole('button', { name: 'Search', exact: true });
  await button.click();
  return button;
}

test.describe('a11y announce-search (admin)', () => {
  test('a11y R21 dictionary search announces "{n} results" politely, without moving focus', async ({ page }) => {
    const known = await spellings(page);
    await openDictionary(page);
    expect((await shownWords(page, known)).length, 'the unsearched list fills its first page').toBe(PAGE_SIZE);

    await clearAnnounced(page);
    const button = await search(page, SOME_QUERY);
    await expect.poll(async () => (await shownWords(page, known)).length).toBeLessThan(PAGE_SIZE);
    const n = (await shownWords(page, known)).length;
    expect(n, `"${SOME_QUERY}" shows several seed words`).toBeGreaterThan(1);

    await expectAnnounced(page, new RegExp(`(^|\\D)${n} results\\b`, 'i'), { polite: true });
    await expect(button, 'the announcement does not move focus').toBeFocused();
  });

  test('a11y R23 dictionary search with no match shows and announces "No results", not a spinner', async ({ page }) => {
    await openDictionary(page);
    await clearAnnounced(page);
    await search(page, NO_MATCH_QUERY);
    const main = page.getByRole('main');

    await expect
      .poll(() => visibleTextIn(main, /\bno results\b/), { message: '"No results" is shown in the page', timeout: 5_000 })
      .toBe(true);
    await expectAnnounced(page, /\bno results\b/i);
    // No endless spinner: nothing in the page still says it is loading.
    await expect.poll(() => visibleTextIn(main, /loading/)).toBe(false);
    await expect(main.locator('.loader:visible')).toHaveCount(0);
  });

  test('a11y R21 moving position 3 up announces "Moved to position 2 of 6"', async ({ page }) => {
    await page.goto('/admin/assignments/add');
    await h2(page, 'General Info: Step 1 of 5');
    await page.getByLabel('* Name:').fill(`A11Y Assignment ${RUN}`);
    for (const [label, option] of [
      ['* Select Course:', 'GER2340'],
      ['* Select Module:', 'Module 1: Nouns'],
      ['* Select Section:', 'T600'],
    ]) {
      await page.getByLabel(label, { exact: true }).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    }
    for (const value of ['vocab list', 'practice']) {
      await page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) }).click();
    }
    const next = page.getByRole('button', { name: 'Next', exact: true });
    await next.click();
    await h2(page, 'Directions: Step 2 of 5');
    await page.getByLabel('* Directions:').fill('Synthetic directions for an accessibility check.');
    await next.click();
    const row = dataRow(page, /Nominative Case Vocab/);
    await row.locator('label.label--checkbox').click();
    await expect(row.getByRole('checkbox')).toBeChecked();
    await next.click();
    await h2(page, 'Add Positions: Step 4 of 5');
    await expect(page.getByRole('heading', { name: /^position \d+$/i })).toHaveCount(6);

    await clearAnnounced(page);
    const up = page.getByRole('button', { name: 'Move position 3 up', exact: true });
    await expect(up).toBeVisible();
    await up.focus();
    await page.keyboard.press('Enter');
    await expectAnnounced(page, /\bmoved to position 2 of 6\b/i, { polite: true });
  });

  test('a11y R16 R18 the dictionary search box is named by a label, not only its placeholder', async ({ page }) => {
    await openDictionary(page);
    await expectLabelled(searchBox(page.getByRole('main')));

    // The same Search component in DictionaryModal (the vocab list form's Add Word).
    await page.goto('/admin/vocablist');
    await dataRow(page, /Komplexe Sätze Vocab/).getByRole('button', { name: /^Edit\b/ }).click();
    await h2(page, 'Vocab List: Komplexe Sätze Vocab');
    await page.getByRole('main').getByRole('button', { name: 'Add Word' }).click();
    const dialog = page.getByRole('dialog', { name: 'choose word from dictionary' });
    await visible(dialog);
    await expectLabelled(searchBox(dialog));
  });
});

async function expectLabelled(input: Locator) {
  await visible(input);
  const source = await input.evaluate((el: HTMLInputElement) => {
    const labelText = Array.from(el.labels ?? [])
      .map((l) => (l.textContent ?? '').trim())
      .join(' ')
      .trim();
    if (labelText) return `label: ${labelText}`;
    const ids = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
    const labelledBy = ids
      .map((id) => (document.getElementById(id)?.textContent ?? '').trim())
      .join(' ')
      .trim();
    if (labelledBy) return `aria-labelledby: ${labelledBy}`;
    const ariaLabel = (el.getAttribute('aria-label') ?? '').trim();
    if (ariaLabel) return `aria-label: ${ariaLabel}`;
    return '';
  });
  expect.soft(source, 'the search box has a label of its own (R18: a placeholder alone is not a label)').not.toBe('');
  await expect(input).toHaveAccessibleName(/search/i);
}
