import { test, expect, type Page, type Route } from '@playwright/test';
import { URLS } from '../../stack';

// R32 (D-1): a rejected backend request shows the alert banner, doesn't navigate, and keeps what
// the instructor typed. Both Bulk Adds keep their per-row errors alongside it. Every rejection is
// a page.route fulfilment, so the mock's data doesn't change. Spellings and messages are synthetic.

const SESSION_EXPIRED = 'Your session has expired. Sign in again in a new tab, then retry.';
const FORBIDDEN_MSG = 'Instructors only: this account cannot change content.';

// A proxy's 401 may not be JSON (R32), and a 403 from gc-api carries MSG.
const REJECTIONS = [
  {
    status: 401,
    contentType: 'text/html',
    body: '<html><body><h1>Sign in</h1></body></html>',
    banner: SESSION_EXPIRED,
    // What BulkAddWords.jsx's row says when there's no MSG to read.
    dictionaryRow: '✗ Server error',
  },
  {
    status: 403,
    contentType: 'application/json',
    body: JSON.stringify({ MSG: FORBIDDEN_MSG }),
    banner: FORBIDDEN_MSG,
    dictionaryRow: `✗ ${FORBIDDEN_MSG}`,
  },
];
type Rejection = (typeof REJECTIONS)[number];

// The mock's URL for one resource, whatever the API version segment and hash say.
const onMock = (resource: string) => (url: URL) =>
  url.origin === URLS.mock && url.pathname.replace(/^\/v[^/]+/, '') === resource;

// Cross-origin, so the browser hides the response from axios without this header.
const CORS = { 'access-control-allow-origin': '*' };

const fulfilJson = (route: Route, status: number, json: unknown) =>
  route.fulfill({
    status,
    headers: CORS,
    contentType: 'application/json',
    body: JSON.stringify(json),
  });

// Rejects one method on one mock resource and lets everything else through. Returns the count of
// requests it rejected.
async function rejectOnMock(page: Page, method: string, resource: string, rejection: Rejection) {
  const rejected = { count: 0 };
  await page.route(onMock(resource), async (route) => {
    if (route.request().method() !== method) return route.fallback();
    rejected.count += 1;
    await route.fulfill({
      status: rejection.status,
      headers: CORS,
      contentType: rejection.contentType,
      body: rejection.body,
    });
  });
  return rejected;
}

const banner = (page: Page) => page.locator('#alertmsg .alert--error .alert__message');

test.describe('admin failure signal', () => {
  // Registered first, so it runs last: nothing but the local stack is reachable from these tests.
  test.beforeEach(async ({ page }) => {
    await page.route('**/*', (route) => {
      const { hostname } = new URL(route.request().url());
      return hostname === 'localhost' || hostname === '127.0.0.1' ? route.fallback() : route.abort();
    });
  });

  for (const rejection of REJECTIONS) {
    test(`a ${rejection.status} on a single write shows the banner, stays put and keeps the typed value`, async ({
      page,
    }) => {
      const courseName = `E2EFAIL${rejection.status}`;
      const rejected = await rejectOnMock(page, 'POST', '/course', rejection);

      await page.goto('/admin/courses/add');
      await page.getByLabel('Course Name:').fill(courseName);

      // Counted from here: a redirect or a reload would each show up as a navigation.
      let navigations = 0;
      page.on('framenavigated', (frame) => {
        if (frame === page.mainFrame()) navigations += 1;
      });
      await page.getByRole('button', { name: 'Submit' }).click();

      await expect(banner(page)).toHaveText(`Error: ${rejection.banner}`);
      expect(rejected.count).toBe(1);

      // A chain that wrongly carried on would refetch and then redirect. Give it time to.
      await page.waitForTimeout(1000);
      expect(navigations).toBe(0);
      await expect(page).toHaveURL(/\/admin\/courses\/add$/);
      await expect(page.getByLabel('Course Name:')).toHaveValue(courseName);
      await expect(banner(page)).toHaveText(`Error: ${rejection.banner}`);
    });

    test(`the dictionary's Bulk Add shows a ${rejection.status} on each row and in the banner`, async ({
      page,
    }) => {
      // The e2e stack has no Rule Engine, so its answers come from here. /paradigm is a real
      // failure on purpose: Rule Engine rejections stay silent (R32), and the row still gets Ready.
      await page.route(/\/word-info\?/, (route) =>
        fulfilJson(route, 200, {
          tokens: [{ pos: 'Noun', features: { Gender: 'Neuter' } }],
        }),
      );
      await page.route(/\/paradigm\?/, (route) => fulfilJson(route, 503, { MSG: 'Paradigm down' }));
      const rejected = await rejectOnMock(page, 'POST', '/word/noun', rejection);
      const words = ['Zzglorpa', 'Zzglorpb'];

      await page.goto('/admin/dictionary/bulk');
      await page.getByLabel('Words (one per line):').fill(words.join('\n'));
      await page.getByRole('button', { name: 'Analyze' }).click();

      const statuses = page.locator('td.bulk-import__status');
      await expect(statuses).toHaveText(['Ready', 'Ready']);
      await expect(banner(page)).toHaveCount(0);

      await page.getByRole('button', { name: 'Import 2 Words' }).click();

      await expect(statuses).toHaveText([rejection.dictionaryRow, rejection.dictionaryRow]);
      await expect(page.locator('td.bulk-import__status--failed')).toHaveCount(2);
      await expect(banner(page)).toHaveText(`Error: ${rejection.banner}`);
      expect(rejected.count).toBe(words.length);
      await expect(page).toHaveURL(/\/admin\/dictionary\/bulk$/);
    });

    test(`the vocab list's Bulk Add shows a ${rejection.status} on each row and in the banner`, async ({
      page,
    }) => {
      // This Bulk Add only looks words up, so the request it can lose is a GET.
      const rejected = await rejectOnMock(page, 'GET', '/word/spelling', rejection);
      const words = ['Zzglorpa', 'Zzglorpb'];

      await page.goto('/admin/vocablist');
      await page
        .getByRole('row', { name: /Komplexe Sätze Vocab/ })
        .getByRole('button', { name: 'Edit row' })
        .click();
      await expect(page).toHaveURL(/\/admin\/vocablist\/edit$/);

      await page.getByRole('button', { name: 'Bulk Add', exact: true }).click();
      const input = page.locator('.bulk-vocab__panel textarea');
      await input.fill(words.join('\n'));
      await page.getByRole('button', { name: 'Add Words' }).click();

      await expect(page.locator('.bulk-vocab__result--error')).toHaveText(
        words.map((word) => `${word} — lookup failed`),
      );
      await expect(banner(page)).toHaveText(`Error: ${rejection.banner}`);
      expect(rejected.count).toBe(words.length);
      await expect(page).toHaveURL(/\/admin\/vocablist\/edit$/);
      await expect(input).toHaveValue(words.join('\n'));
    });
  }
});
