import { test, expect, type Locator, type Page, type Route } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../a11y/fixtures/rule-engine';
import { PORTS } from '../../stack';

// T23 of docs/specs/title-ii-ada/plan.md, "Admin part-of-speech views: Article blank page, Noun case
// cells" (D-36 B). Written from the plan before the product change.
// - The seeded article "der" (apps/admin/mock-backend/seed.js: id 38; it carries only id, spelling,
//   pos, definition and link, no case forms, gender or case) opens from the dictionary to its view:
//   the "View Word" page with the spelling's heading, and no page error. Today
//   components/PartOfSpeech/Article.jsx reads `props.singular.length` unguarded and the app blanks.
// - A noun view's case cells keep their article ("des Hundes"). The seed's nouns have no case forms,
//   so the word's GET (word/spelling?spelling=Hund, e2e mock only) is answered with the seeded Hund
//   plus synthetic forms that carry the article, the shape PartOfSpeech/Noun.jsx's pluralityObj
//   expects. Today pluralityObj strips the article from the same objects the case tables render, so
//   the cell reads "Hundes".
// - Regression pin (passes today): the view's Edit link carries the article-less forms it carries
//   today ("Hundes"). The edit form renders no case inputs (forms/dictionary/Noun.jsx), so the
//   carried forms are read from the router's location state (react-router keeps it in
//   history.state.state) once the edit form is up.
// Views are opened through the list's search, not by URL: /admin/dictionary/view/<x> opened directly
// redirects to the list (plan.md C22). Synthetic data only; nothing here saves.

const visible = (l: Locator) => expect(l).toBeVisible();
const h1 = (page: Page, name: string | RegExp) => visible(page.getByRole('heading', { level: 1, name }));
const isMock = (url: URL) => url.port === String(PORTS.mock);

const SINGULAR = { nominative: 'der Hund', accusative: 'den Hund', dative: 'dem Hund', genitive: 'des Hundes' };
const PLURAL = { nominative: 'die Hunde', accusative: 'die Hunde', dative: 'den Hunden', genitive: 'der Hunde' };
const strip = (forms: Record<string, string>) =>
  Object.fromEntries(Object.entries(forms).map(([k, v]) => [k, v.slice(v.indexOf(' ') + 1)]));

let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await localOnly(page);
  await blockRuleEngine(page);
  await page.setViewportSize({ width: 1280, height: 900 });
});

const noPageError = () => expect(pageErrors, `no page error: ${pageErrors.join(' | ')}`).toEqual([]);

// The seeded noun's GET answered with synthetic case forms (the seed has none).
async function hundWithForms(page: Page) {
  await page.route(
    (url) => isMock(url) && /\/word\/spelling$/.test(url.pathname) && url.searchParams.get('spelling') === 'Hund',
    async (route: Route) => {
      const response = await route.fetch();
      const body = await response.json();
      expect(body.noun, 'the seed has one noun "Hund"').toHaveLength(1);
      body.noun = body.noun.map((w: Record<string, unknown>) => ({ ...w, singular: { ...SINGULAR }, plural: { ...PLURAL } }));
      return route.fulfill({ response, json: body });
    },
  );
}

// From the dictionary list, a search whose best match is the word itself opens its view.
async function openWordView(page: Page, spelling: string) {
  await page.goto('/admin/dictionary');
  await h1(page, 'Dictionary Management');
  const main = page.getByRole('main');
  await main.getByRole('textbox', { name: 'Search dictionary for...' }).fill(spelling);
  await main.getByRole('button', { name: 'Search', exact: true }).click();
}

// The case table under a "Case Singular:" / "Case Plural:" heading.
const caseTable = (page: Page, which: 'Singular' | 'Plural') =>
  page
    .getByRole('main')
    .locator('div.mb-50')
    .filter({ has: page.getByRole('heading', { level: 4, name: `Case ${which}:`, exact: true }) })
    .locator('table.datalist');
const caseCell = (page: Page, which: 'Singular' | 'Plural', grammaticalCase: string) =>
  caseTable(page, which)
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: grammaticalCase, exact: true }) })
    .getByRole('cell');

test.describe('admin pos views (T23)', () => {
  test('the seeded article "der" opens to its view with its heading and no page error', async ({ page }) => {
    await openWordView(page, 'der');
    // When the view throws, the app blanks: report the page error rather than the missing heading.
    await h1(page, 'View Word').catch((e) => {
      noPageError();
      throw e;
    });
    const main = page.getByRole('main');
    await visible(main.getByRole('heading', { level: 2, name: 'der', exact: true }));
    await visible(main.getByText('the (masculine nominative)', { exact: true }));
    // S14 review finding 1: an article with no case forms (the seed's "der" has none) shows no
    // "Case Singular:" / "Case Plural:" heading over an empty table.
    await expect(main.getByRole('heading', { name: 'Case Singular:', exact: true }), 'no "Case Singular:" heading').toHaveCount(0);
    await expect(main.getByRole('heading', { name: 'Case Plural:', exact: true }), 'no "Case Plural:" heading').toHaveCount(0);
    noPageError();
  });

  test('a noun view\'s genitive singular cell keeps its article ("des Hundes")', async ({ page }) => {
    await hundWithForms(page);
    await openWordView(page, 'Hund');
    await h1(page, 'View Word');
    const main = page.getByRole('main');
    await visible(main.getByRole('heading', { level: 2, name: 'Hund', exact: true }));
    await visible(main.getByRole('heading', { level: 4, name: 'Case Singular:', exact: true }));
    await expect(caseCell(page, 'Singular', 'Genitive')).toHaveText('des Hundes');
    await expect(caseCell(page, 'Plural', 'Genitive')).toHaveText('der Hunde');
    noPageError();
  });

  test('the noun view\'s Edit link still carries the article-less forms (regression pin)', async ({ page }) => {
    await hundWithForms(page);
    await openWordView(page, 'Hund');
    await h1(page, 'View Word');
    await page.getByRole('main').getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(page.getByLabel('* Word:')).toHaveValue('Hund');
    const carried = await page.evaluate(() => {
      const s = (window.history.state || {}).state || {};
      return { pos: s.pos, singular: s.singular, plural: s.plural };
    });
    expect(carried).toEqual({ pos: 'Noun', singular: strip(SINGULAR), plural: strip(PLURAL) });
    expect(carried.singular.genitive).toBe('Hundes');
    noPageError();
  });
});
