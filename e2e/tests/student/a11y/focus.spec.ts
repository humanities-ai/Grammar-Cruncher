import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY, WIDTHS, type PageState } from '../../../a11y/inventory';

// T3 of docs/specs/title-ii-ada/plan.md, the student shell:
// - R15: the first tabbable element in document order is a "Skip to main content" link, visible
//   when focused, and Enter on it focuses `main#main`. Checked in document order, not with a first
//   Tab after load: R13 puts focus on the h1 at load, so a first Tab moves past the nav.
// - R13: after each navigation (picker Next, an assignment card, Directions Next) focus is on the
//   page's h1, and the h1 has text.
// - R20 (the shell's part): exactly one h1 and one main. The builder still nests ConstructSentence's
//   own `main` inside the shell's until T7 (plan.md T3 and T7), so there this checks one top-level
//   main, which must be `main#main`; T7's spec checks the nested one.
// - R9: at 320 px the mobile nav's "Directions" and back controls are buttons that work with Enter
//   and Space; NotFound stays on its URL, and "Previous Page" is a button that goes back.
// The Rule Engine is never called: every request to it is refused (blockRuleEngine). Seed:
// course GER5006 (id 2), section T700 (id 3), assignment 201.

const A201 = 'Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale';
const BUILDER_201 = '/assignment?c=2&s=3&a=201&bypass=true';
const ROOT_URL = /^https?:\/\/[^/]+\/$/;

function state(name: string): PageState {
  const found = INVENTORY.find((s) => s.app === 'student' && s.name === name);
  if (!found) throw new Error(`inventory.ts has no student state "${name}"`);
  return found;
}

// The shell pages R13, R15 and R20 name, by their inventory states (url and ready).
const PAGES: { label: string; state: PageState; nestedMain?: boolean }[] = [
  { label: 'course picker', state: state('course-picker-empty') },
  { label: 'assignments', state: state('assignments-modules') },
  { label: 'Directions', state: state('directions') },
  { label: 'builder', state: state('builder-empty'), nestedMain: true },
  { label: 'NotFound', state: state('not-found') },
];

async function open(page: Page, width: number, s: PageState) {
  await page.setViewportSize({ width, height: 900 });
  await localOnly(page);
  await blockRuleEngine(page);
  await page.goto(s.url);
  if (s.setup) await s.setup(page);
  await s.ready(page);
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

// The focused element is an h1 inside the main landmark, with text.
async function expectH1Focused(page: Page, after: string) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const el = document.activeElement;
          return {
            tag: el ? el.tagName : null,
            inMain: !!el && !!el.closest('main, [role="main"]'),
            hasText: !!el && (el.textContent ?? '').trim().length > 0,
          };
        }),
      { message: `R13: after ${after}, focus is on the page's h1, which has text` },
    )
    .toEqual({ tag: 'H1', inMain: true, hasText: true });
}

// Records the text of every h1 at the instant it receives focus (a capturing focusin listener,
// installed before any page script runs), which is what a screen reader speaks.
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

function h1TextsAtFocus(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __h1Focus: string[] }).__h1Focus.slice());
}

test.describe('a11y focus (student)', () => {
  for (const width of WIDTHS) {
    for (const p of PAGES) {
      test(`a11y skip link is first and focuses main#main: ${p.label} @${width}`, async ({ page }) => {
        await open(page, width, p.state);
        const skip = page.getByRole('link', { name: 'Skip to main content', exact: true });
        await expect(skip, 'R15: one "Skip to main content" link').toHaveCount(1);
        expect(await firstTabbableIs(skip), 'R15: the first tabbable element in document order').toBe('SKIP');

        await skip.focus();
        await expect(skip).toBeFocused();
        await expect(skip, 'R15: the skip link is visible when focused').toBeInViewport();
        const box = await skip.boundingBox();
        expect(box && box.width > 10 && box.height > 10, 'R15: focused skip link is not a 1 px clip').toBe(true);

        await page.keyboard.press('Enter');
        await expect(page.locator('main#main'), 'R15: Enter on the skip link focuses main#main').toBeFocused();
      });

      test(`a11y exactly one h1 and one main: ${p.label} @${width}`, async ({ page }) => {
        await open(page, width, p.state);
        const h1s = page.locator('h1, [role="heading"][aria-level="1"]');
        await expect(h1s, 'R20: exactly one h1').toHaveCount(1);
        await expect(h1s, 'R20: the h1 has text').toHaveText(/\S/);

        if (p.nestedMain) {
          const topLevelMains = await page.evaluate(
            () =>
              Array.from(document.querySelectorAll('main, [role="main"]'))
                .filter((m) => !m.parentElement || !m.parentElement.closest('main, [role="main"]'))
                .map((m) => m.id),
          );
          expect(topLevelMains, 'R20: one top-level main, the shell\'s main#main (T7 owns the nested one)').toEqual([
            'main',
          ]);
        } else {
          await expect(page.locator('main, [role="main"]'), 'R20: exactly one main').toHaveCount(1);
          await expect(page.locator('main#main'), 'R20: the main is main#main').toHaveCount(1);
        }
      });
    }

    test(`a11y focus moves to the h1 after each navigation @${width}`, async ({ page }) => {
      const picker = state('course-picker-filled');
      await open(page, width, picker);

      await page.getByRole('link', { name: 'Next' }).click();
      await expect(page).toHaveURL(/\/assignments\?c=2&s=3$/);
      await state('assignments-modules').ready(page);
      await expectH1Focused(page, 'the course picker\'s Next');

      await page.locator('.assignment__card', { hasText: A201 }).getByRole('link', { name: /Next/ }).click();
      await expect(page).toHaveURL(/\/assignment\?c=2&s=3&a=201$/);
      await state('directions').ready(page);
      await expectH1Focused(page, 'an assignment card');

      await page.getByRole('main').getByRole('button', { name: 'Next' }).first().click();
      await state('builder-empty').ready(page);
      await expectH1Focused(page, 'Directions Next');
    });

    test(`a11y NotFound stays on its URL, and "Previous Page" is a button that goes back @${width}`, async ({
      page,
    }) => {
      await open(page, width, state('course-picker-empty'));

      const navigated: string[] = [];
      page.on('framenavigated', (frame) => {
        if (frame === page.mainFrame()) navigated.push(frame.url());
      });
      await page.goto('/does-not-exist');
      await expect(page.getByRole('heading', { level: 1, name: /that page doesn.t seem to exist/ })).toBeVisible();
      const previous = page.getByRole('button', { name: 'Previous Page' });
      await expect(previous, 'R9: "Previous Page" is a button').toBeVisible();
      expect(page.url(), 'NotFound stays on /does-not-exist').toMatch(/\/does-not-exist$/);
      expect(
        navigated.filter((u) => !/\/does-not-exist$/.test(u)),
        'NotFound navigates nowhere by itself',
      ).toEqual([]);

      await previous.focus();
      await page.keyboard.press('Enter');
      await expect(page, '"Previous Page" goes back to the course picker').toHaveURL(ROOT_URL);
      await state('course-picker-empty').ready(page);
    });

    // R13, review of S2: a screen reader speaks the h1 when it takes focus, so the h1 must already
    // hold the new page's heading at the focus event, not only once the page settles.
    test(`a11y the h1 already shows the page's heading when it takes focus: load of / and picker Next @${width}`, async ({
      page,
    }) => {
      await recordH1Focus(page);
      const picker = state('course-picker-filled');
      // The picker's setup selects a course and section, which moves focus on; the focusin record
      // holds the load-time focus from before that.
      await open(page, width, picker);
      const atLoad = await h1TextsAtFocus(page);
      const settledAtLoad = await page.locator('h1#page-title').textContent();
      expect(atLoad.length, 'R13: the h1 took focus on a fresh load of /').toBeGreaterThan(0);
      expect(atLoad.every((t) => t.trim().length > 0), `R13: h1 text at each focus on load: ${JSON.stringify(atLoad)}`).toBe(true);
      expect(atLoad, 'R13: at load, every focus lands on the settled heading').toEqual(atLoad.map(() => settledAtLoad));

      await page.evaluate(() => ((window as unknown as { __h1Focus: string[] }).__h1Focus = []));
      await page.getByRole('link', { name: 'Next' }).click();
      await expect(page).toHaveURL(/\/assignments\?c=2&s=3$/);
      await state('assignments-modules').ready(page);
      await expectH1Focused(page, 'the course picker\'s Next');
      const afterNext = await h1TextsAtFocus(page);
      const settledAfterNext = await page.locator('h1#page-title').textContent();
      expect(settledAfterNext, 'the assignments page has its own heading').not.toBe(settledAtLoad);
      expect(afterNext.length, 'R13: the h1 took focus after the picker\'s Next').toBeGreaterThan(0);
      expect(afterNext, 'R13: the h1 never takes focus while it still reads the picker\'s heading').not.toContain(
        settledAtLoad,
      );
      expect(afterNext, 'R13: after Next, every focus lands on the assignments heading').toEqual(
        afterNext.map(() => settledAfterNext),
      );
    });

    // R13, delta review of S2: the h1 is one element across MainLayout routes, so after a route
    // change has put focus on it, browser Back or Forward changes the page under a focused h1.
    // Calling focus() on the focused element fires no focus event, and a screen reader stays silent.
    test(`a11y Back and Forward with focus still on the h1 move focus to the new heading @${width}`, async ({
      page,
    }) => {
      await recordH1Focus(page);
      await open(page, width, state('course-picker-filled'));
      await page.getByRole('link', { name: 'Next' }).click();
      await expect(page).toHaveURL(/\/assignments\?c=2&s=3$/);
      await state('assignments-modules').ready(page);
      await expectH1Focused(page, 'the course picker\'s Next');
      const assignmentsHeading = await page.locator('h1#page-title').textContent();

      const clear = () => page.evaluate(() => ((window as unknown as { __h1Focus: string[] }).__h1Focus = []));
      await clear();
      await page.goBack(); // Alt+Left, with focus still on the h1
      await expect(page).toHaveURL(ROOT_URL);
      await state('course-picker-empty').ready(page);
      await expect(page.locator('h1#page-title')).toHaveText('Select Course and Section');
      await expectH1Focused(page, 'browser Back');
      const afterBack = await h1TextsAtFocus(page);
      expect(afterBack.length, 'R13: Back with the h1 focused fires a focus event on it').toBeGreaterThan(0);
      expect(afterBack, 'R13: after Back, every focus lands on the picker heading').toEqual(
        afterBack.map(() => 'Select Course and Section'),
      );

      await clear();
      await page.goForward(); // Alt+Right, with focus still on the h1
      await expect(page).toHaveURL(/\/assignments\?c=2&s=3$/);
      await state('assignments-modules').ready(page);
      await expectH1Focused(page, 'browser Forward');
      const afterForward = await h1TextsAtFocus(page);
      expect(afterForward.length, 'R13: Forward with the h1 focused fires a focus event on it').toBeGreaterThan(0);
      expect(afterForward, 'R13: after Forward, every focus lands on the assignments heading').toEqual(
        afterForward.map(() => assignmentsHeading),
      );
    });

    // R13 (T3 goal "takes focus on every route"), review of S2: NotFound bypasses PageTemplate.
    test(`a11y NotFound's h1 takes focus on load @${width}`, async ({ page }) => {
      await open(page, width, state('not-found'));
      await expect(
        page.getByRole('heading', { level: 1, name: /that page doesn.t seem to exist/ }),
        'R13: loading /does-not-exist focuses the NotFound h1',
      ).toBeFocused();
    });

    test(`a11y NotFound's h1 takes focus when reached by Home then Back @${width}`, async ({ page }) => {
      await open(page, width, state('not-found'));
      await page.getByRole('main').getByRole('link', { name: 'Home' }).click();
      await expect(page).toHaveURL(ROOT_URL);
      await state('course-picker-empty').ready(page);

      await page.goBack(); // popstate: an in-app route change back into NotFound
      await expect(page).toHaveURL(/\/does-not-exist$/);
      await expect(
        page.getByRole('heading', { level: 1, name: /that page doesn.t seem to exist/ }),
        'R13: Back into NotFound focuses its h1, not <body>',
      ).toBeFocused();
    });
  }

  // R9: the mobile nav (Navbar's layout at ≤1024 px) at 320 px.
  for (const key of ['Enter', 'Space'] as const) {
    test(`a11y mobile nav back control is a button that works with ${key} @320`, async ({ page }) => {
      await open(page, 320, state('course-picker-filled'));
      await page.getByRole('link', { name: 'Next' }).click();
      await state('assignments-modules').ready(page);

      const back = page.getByRole('navigation').getByRole('button', { name: /Course and Section/ });
      await expect(back, 'R9: the mobile nav back control is a button').toBeVisible();
      await back.focus();
      await page.keyboard.press(key);
      await expect(page, `R9: ${key} on the back button goes back`).toHaveURL(ROOT_URL);
      await state('course-picker-empty').ready(page);
    });

    test(`a11y mobile nav "Directions" is a button that works with ${key} @320`, async ({ page }) => {
      await open(page, 320, state('builder-empty'));
      await expect(page).toHaveURL(new RegExp(`${BUILDER_201.replace(/[?&]/g, '\\$&')}$`));

      const directions = page.getByRole('navigation').getByRole('button', { name: /Directions/ });
      await expect(directions, 'R9: the mobile nav "Directions" control is a button').toBeVisible();
      await directions.focus();
      await page.keyboard.press(key);
      await state('directions').ready(page);
    });
  }
});
