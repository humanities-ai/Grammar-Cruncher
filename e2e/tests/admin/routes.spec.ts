import { test, expect, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../a11y/fixtures/rule-engine';

// T24 of docs/specs/title-ii-ada/plan.md (D-39 A). An unknown path under a known admin section
// renders the same NotFound page, in NoLayout, that /admin/nope renders: its heading, exactly one
// main and one contentinfo landmark, the footer's Accessibility link, and no Navbar. Every known
// route renders as before. Each section's <Route path="/admin/<section>"> used to wrap a
// React.Fragment of exact routes, so /admin/<section>/<unknown> matched the section, rendered
// nothing, and never reached the outer Switch's NotFound fallback (S12 review probe S).
// The Rule Engine is refused and nothing but the local stack is reachable. Synthetic data only.

const NOT_FOUND = /that page doesn.t seem to exist/;
const NOT_FOUND_TITLE = '404: Page Not Found - Grammar Cruncher';
const HUB = 'https://accessibility.ufl.edu/';

// Every section prefix in apps/admin/src/routes/index.js, with its index page's heading.
const SECTIONS: { path: string; heading: string }[] = [
  { path: '/admin/dictionary', heading: 'Dictionary Management' },
  { path: '/admin/courses', heading: 'Course Management' },
  { path: '/admin/modules', heading: 'Module Management' },
  { path: '/admin/sections', heading: 'Section Management' },
  { path: '/admin/vocablist', heading: 'Vocab List Management' },
  { path: '/admin/assignments', heading: 'Assignment Management' },
];

// Known routes below a section's index.
const DEEPER: { path: string; heading: string }[] = [
  { path: '/admin/dictionary/add', heading: 'Add Word' },
  { path: '/admin/assignments/add', heading: 'Add Assignment' },
];

async function open(page: Page, url: string): Promise<string[]> {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await localOnly(page);
  await blockRuleEngine(page);
  await page.goto(url);
  return pageErrors;
}

async function expectNotFound(page: Page, url: string, pageErrors: string[]) {
  await expect(
    page.getByRole('heading', { level: 1, name: NOT_FOUND }),
    `${url}: the NotFound heading shows`,
  ).toBeVisible();
  await expect(page, `${url}: NotFound stays on its URL`).toHaveURL(new RegExp(`${url}$`));
  await expect(page, `${url}: NotFound's document title`).toHaveTitle(NOT_FOUND_TITLE);
  await expect(page.locator('h1, [role="heading"][aria-level="1"]'), `${url}: exactly one h1`).toHaveCount(1);
  await expect(page.getByRole('main'), `${url}: exactly one main landmark`).toHaveCount(1);
  await expect(page.getByRole('main'), `${url}: the NotFound heading is inside main`).toContainText(NOT_FOUND);

  // NoLayout: the footer and no Navbar.
  const footer = page.getByRole('contentinfo');
  await expect(footer, `${url}: exactly one contentinfo landmark`).toHaveCount(1);
  const link = footer.getByRole('link', { name: 'Accessibility', exact: true });
  await expect(link, `${url}: one "Accessibility" link in the footer`).toHaveCount(1);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', HUB);
  await expect(page.getByRole('navigation'), `${url}: NoLayout renders no Navbar`).toHaveCount(0);

  expect(pageErrors, `${url}: uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
}

test.describe('admin routes', () => {
  // Today's behaviour, the reference the section sub-paths must match (a regression pin).
  test('an unknown top-level path /admin/nope renders NotFound in NoLayout', async ({ page }) => {
    const errors = await open(page, '/admin/nope');
    await expectNotFound(page, '/admin/nope', errors);
  });

  for (const { path } of SECTIONS) {
    const url = `${path}/nope`;
    test(`an unknown sub-path ${url} renders NotFound in NoLayout`, async ({ page }) => {
      const errors = await open(page, url);
      await expectNotFound(page, url, errors);
    });
  }

  for (const { path, heading } of [...SECTIONS, ...DEEPER]) {
    test(`the known route ${path} still renders its page heading "${heading}"`, async ({ page }) => {
      const errors = await open(page, path);
      await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: NOT_FOUND })).toHaveCount(0);
      await expect(page.getByRole('main'), `${path}: exactly one main landmark`).toHaveCount(1);
      await expect(page.getByRole('contentinfo'), `${path}: exactly one contentinfo landmark`).toHaveCount(1);
      expect(errors, `${path}: uncaught page errors: ${errors.join(' | ')}`).toEqual([]);
    });
  }
});
