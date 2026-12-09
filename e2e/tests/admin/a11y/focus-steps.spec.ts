import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';

// T13 of docs/specs/title-ii-ada/plan.md, "Admin shell: live region, route and step focus,
// structure". Written from the spec (requirements.md R13; design.md "Focus successor table":
// "Admin form step change → the step heading (<h2 tabIndex="-1">)"), before the product change.
// - R13, route change: after each admin route change (dashboard → a list page → its add page, for
//   courses, assignments, vocab lists and the dictionary), focus is on the page's one h1, which
//   shows the new page's title. A screen reader speaks the h1 when it takes focus, so the h1 must
//   already hold the new title at the focus event (recorded by a capturing focusin listener), not
//   only once the page settles. Both widths: at 320 px the nav sits behind the Menu button.
// - R13, step change: in the assignment, dictionary and vocab list forms, each step change (Next,
//   and Back where the form has it) focuses an h2 with tabindex="-1" whose text names the step.
//   The Positions step is T12's (already focused there); it is walked through as a regression pin.
// Step changes are driven from the keyboard (focus the tabbable Next/Back/Continue button, Enter).
// No test may throw a page error. Data: the e2e mock's seed (apps/admin/mock-backend/seed.js); the
// vocab list walk POSTs one empty list to the e2e mock (reseeded each suite start). Nothing else
// is saved. Synthetic data only.
// Review-fix round (S10 review F3, .agent/review-title-ii-ada-s10.md): the NotFound page is a route
// too. Loading an unknown /admin URL, and coming Back to it after its Home link, focuses its h1,
// which carries tabindex="-1", as the student NotFound does (apps/student/src/pages/NotFound.jsx).
// Proven from the keyboard: Tab from the focused h1 reaches the page's Home link, the next tabbable
// after it, where a page left focused on <body> would reach the skip link first.

const RUN = Date.now().toString(36).slice(-6).toUpperCase();

const visible = (l: Locator) => expect(l).toBeVisible();
const h1 = (page: Page, name: string | RegExp) => visible(page.getByRole('heading', { level: 1, name }));
const ROWS = 'tr:visible:has(td), .datalist-card:visible';
const dataRow = (page: Page, text: string | RegExp) => page.locator(ROWS).filter({ hasText: text });

let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await localOnly(page);
  await blockRuleEngine(page);
});
test.afterEach(() => {
  expect(pageErrors, 'no page error').toEqual([]);
});

// What has focus: tag, tabindex and text.
const active = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body) return { tag: 'BODY', tabindex: null as string | null, text: '' };
    return {
      tag: a.tagName,
      tabindex: a.getAttribute('tabindex'),
      text: (a.textContent ?? '').replace(/\s+/g, ' ').trim(),
    };
  });

async function expectH1Focused(page: Page, title: string, after: string) {
  await expect
    .poll(async () => {
      const a = await active(page);
      return { tag: a.tag, text: a.text };
    }, { message: `R13: after ${after}, focus is on the page h1 "${title}"` })
    .toEqual({ tag: 'H1', text: title });
  await expect(page.locator('h1, [role="heading"][aria-level="1"]'), 'one h1').toHaveCount(1);
  const atFocus = await page.evaluate(() => (window as unknown as { __h1Focus: string[] }).__h1Focus.slice());
  expect(
    atFocus[atFocus.length - 1]?.replace(/\s+/g, ' ').trim(),
    `R13: after ${after}, the h1 already said "${title}" when it took focus (texts at each h1 focus: ${JSON.stringify(atFocus)})`,
  ).toBe(title);
}

async function expectStepHeadingFocused(page: Page, name: RegExp, after: string) {
  await expect
    .poll(() => active(page), {
      message: `R13: after ${after}, focus is on the step heading, an h2 with tabindex="-1" naming the step (${name})`,
    })
    .toEqual({ tag: 'H2', tabindex: '-1', text: expect.stringMatching(name) });
}

// Records the text of every h1 at the instant it receives focus, before any page script runs.
async function recordH1Focus(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __h1Focus: string[] };
    w.__h1Focus = [];
    document.addEventListener(
      'focusin',
      (e) => {
        const t = e.target as HTMLElement | null;
        if (t && t.tagName === 'H1') w.__h1Focus.push(t.textContent ?? '');
      },
      true,
    );
  });
}

// Focus by script on a tabbable control, check it landed, press.
async function press(page: Page, control: Locator, key: 'Enter' | 'Space' = 'Enter') {
  await expect(control).toHaveCount(1);
  await control.focus();
  await expect(control).toBeFocused();
  await page.keyboard.press(key);
}

// A nav link from the keyboard. At 320 px the nav is the mobile one, opened with its Menu button.
async function navTo(page: Page, text: string) {
  const link = page.getByRole('navigation').getByRole('link', { name: text, exact: true });
  if (!(await link.isVisible())) {
    await press(page, page.getByRole('button', { name: 'Menu' }));
    await visible(link);
  }
  await press(page, link);
}

async function pick(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
const radio = (page: Page, value: string) =>
  page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) }).click();
const nextButton = (page: Page) => page.getByRole('button', { name: 'Next', exact: true });
const backButton = (page: Page) => page.getByRole('button', { name: 'Back', exact: true });

async function generalInfo(page: Page, type: 'vocab list' | 'passage' | 'free form') {
  await page.getByLabel('* Name:').fill(`A11Y Assignment ${RUN}`);
  await pick(page, '* Select Course:', 'GER2340');
  await pick(page, '* Select Module:', 'Module 1: Nouns');
  await pick(page, '* Select Section:', 'T600');
  await radio(page, type);
  await radio(page, 'practice');
}

test.describe('a11y focus-steps (admin)', () => {
  for (const width of [1280, 320]) {
    test(`a11y R13 each route change focuses the page h1: dashboard → list → add @${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await recordH1Focus(page);
      await page.goto('/admin');
      await h1(page, 'Dashboard');
      await expectH1Focused(page, 'Dashboard', 'loading the dashboard');

      const journeys: [string, string, string, string][] = [
        ['Courses', 'Course Management', 'Add Course', 'Add Course'],
        ['Assignments', 'Assignment Management', 'Add Assignment', 'Add Assignment'],
        ['Vocab Lists', 'Vocab List Management', 'Add Vocab List', 'Add Vocab List'],
        ['Dictionary', 'Dictionary Management', 'Add Word', 'Add Word'],
      ];
      for (const [nav, listTitle, addButton, addTitle] of journeys) {
        await navTo(page, nav);
        await h1(page, listTitle);
        await expectH1Focused(page, listTitle, `the "${nav}" nav link`);

        await press(page, page.getByRole('banner').getByRole('link', { name: addButton, exact: true }));
        await h1(page, addTitle);
        await expectH1Focused(page, addTitle, `the "${addButton}" button on ${listTitle}`);

        await navTo(page, 'Dashboard');
        await h1(page, 'Dashboard');
        await expectH1Focused(page, 'Dashboard', `the "Dashboard" nav link from ${addTitle}`);
      }

      // A dashboard Quick Link is a route change too.
      await press(page, page.getByRole('main').getByRole('link', { name: 'Add Assignment', exact: true }));
      await h1(page, 'Add Assignment');
      await expectH1Focused(page, 'Add Assignment', 'the dashboard\'s "Add Assignment" quick link');
    });
  }

  test('a11y R13 assignment form: each step change focuses the step h2 (vocab list type)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/admin/assignments/add');
    await h1(page, 'Add Assignment');
    await visible(page.getByRole('heading', { level: 2, name: 'General Info: Step 1 of 5' }));
    await generalInfo(page, 'vocab list');

    await press(page, nextButton(page));
    await expectStepHeadingFocused(page, /^Directions: Step 2 of 5$/, 'Next from General Info');

    await press(page, backButton(page));
    await expectStepHeadingFocused(page, /^General Info: Step 1 of 5$/, 'Back from Directions');

    await press(page, nextButton(page));
    await expectStepHeadingFocused(page, /^Directions: Step 2 of 5$/, 'Next from General Info again');
    await page.getByLabel('* Directions:').fill('Synthetic directions for an accessibility check.');

    await press(page, nextButton(page));
    await expectStepHeadingFocused(page, /^Add Vocab List: Step 3 of 5$/, 'Next from Directions');
    const row = dataRow(page, /Nominative Case Vocab/);
    await row.locator('label.label--checkbox').click();
    await expect(row.getByRole('checkbox')).toBeChecked();

    // Positions is T12's; a regression pin here.
    await press(page, nextButton(page));
    await expectStepHeadingFocused(page, /^Add Positions: Step 4 of 5$/, 'Next from Add Vocab List');

    await press(page, nextButton(page));
    await expectStepHeadingFocused(page, /^Publish: Step 5 of 5$/, 'Next from Add Positions');

    await press(page, backButton(page));
    await expectStepHeadingFocused(page, /^Add Positions: Step 4 of 5$/, 'Back from Publish');

    await press(page, backButton(page));
    await expectStepHeadingFocused(page, /^Add Vocab List: Step 3 of 5$/, 'Back from Add Positions');
  });

  for (const [type, heading] of [
    ['passage', /^Add Passage: Step 3 of 5$/],
    ['free form', /^Add Free Form: Step 3 of 5$/],
  ] as const) {
    test(`a11y R13 assignment form: the ${type} step 3 focuses its h2`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('/admin/assignments/add');
      await h1(page, 'Add Assignment');
      await generalInfo(page, type);
      await press(page, nextButton(page));
      await expectStepHeadingFocused(page, /^Directions: Step 2 of 5$/, 'Next from General Info');
      await page.getByLabel('* Directions:').fill('Synthetic directions for an accessibility check.');
      await press(page, nextButton(page));
      await expectStepHeadingFocused(page, heading, 'Next from Directions');
    });
  }

  for (const pos of ['Noun', 'Verb', 'Modifier', 'Article', 'Preposition', 'Pronoun']) {
    test(`a11y R13 dictionary form: Next to the ${pos} step and Back each focus the step h2`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('/admin/dictionary/add');
      await h1(page, 'Add Word');
      await page.getByLabel('* Word:').fill('Testwort');
      await radio(page, pos);

      await press(page, nextButton(page));
      await expectStepHeadingFocused(page, new RegExp(`^${pos} Info: Step 2 of 2$`), `Next to the ${pos} step`);

      await press(page, backButton(page));
      await expectStepHeadingFocused(page, /^Word Entry: Step 1 of 2$/, `Back from the ${pos} step`);
    });
  }

  test('a11y R13 vocab list form: "created" and the list step each focus the step h2', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/admin/vocablist/add');
    await h1(page, 'Add Vocab List');
    const name = `A11Y List ${RUN}`;
    await page.getByLabel('* Name:').fill(name);

    await press(page, nextButton(page)); // POSTs the (empty) list to the e2e mock
    await expectStepHeadingFocused(page, /created/i, 'Next from the name step (the list is created)');

    await press(page, page.getByRole('button', { name: 'Continue' }));
    await expectStepHeadingFocused(page, new RegExp(`^Vocab List: ${name}$`), 'Continue');
  });

  const UNKNOWN = '/admin/a11y-unknown-page';
  const NOT_FOUND = /^Hmm, that page doesn.t seem to exist\.$/;

  async function expectNotFoundH1Focused(page: Page, after: string) {
    await expect
      .poll(() => active(page), {
        message: `R13: after ${after}, focus is on the NotFound page's h1 (tabindex="-1"), not <body>`,
      })
      .toEqual({ tag: 'H1', tabindex: '-1', text: expect.stringMatching(NOT_FOUND) });
    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('link', { name: 'Home', exact: true }),
      `R13: after ${after}, Tab from the h1 reaches the Home link (focus really was on the h1)`,
    ).toBeFocused();
  }

  for (const width of [1280, 320]) {
    test(`a11y R13 (review F3) loading an unknown admin URL focuses the NotFound h1 @${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(UNKNOWN);
      await h1(page, NOT_FOUND);
      await expectNotFoundH1Focused(page, `loading ${UNKNOWN}`);
    });

    test(`a11y R13 (review F3) Home then Back to NotFound focuses its h1, not body @${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(UNKNOWN);
      await h1(page, NOT_FOUND);

      await press(page, page.getByRole('link', { name: 'Home', exact: true }));
      await h1(page, 'Dashboard');

      await page.goBack();
      await expect(page, 'Back returns to the unknown URL').toHaveURL(new RegExp(`${UNKNOWN}$`));
      await h1(page, NOT_FOUND);
      await expectNotFoundH1Focused(page, 'Back from the dashboard to NotFound');
    });
  }
});
