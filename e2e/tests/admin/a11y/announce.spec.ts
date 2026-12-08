import { test, expect, type Locator, type Page, type Route } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';
import { PORTS } from '../../../stack';

// T13 of docs/specs/title-ii-ada/plan.md, "Admin shell: live region, route and step focus,
// structure". Written from the spec (requirements.md R13, R21; design.md "Announcer", "Admin";
// decisions D-26 A), before the product change.
// - R21: one persistent live region per app. The layout renders `#gc-announcer` (role="status",
//   aria-live="polite", class main__announcer) and an assertive twin (role="alert",
//   class main__announcer). A connected child mirrors `state.alert` into them: errors go to the
//   alert twin, the rest to the status region.
// - After a four-beat save (Add Course → POST → UPDATE_ALERT → refetch → redirect to the list),
//   the status region on the list page holds "Success: Course successfully added!", and it got
//   there as a change to a region that was already in the document (a live region born holding its
//   text is not announced). Focus is on the page h1 (`#page-title`, "Course Management"), not on
//   `#alertmsg`. The banner stays visible for sighted users, without role or aria-live.
// - A warning alert (the assignment form's General Info step advanced with no course chosen)
//   reaches the status region too, and focus doesn't go to `#alertmsg`.
// - An error alert (the course POST answered 500 by page.route, so the axios interceptor in
//   utils/backendErrors.js raises it) reaches the alert twin, not the status region, and focus
//   stays on the Submit button the user pressed.
// Region texts are read from a log an init script keeps: the announcer clears a region, then sets
// it on the next frame, so a region's final text alone can't show how it got there. Banner text is
// looked up inside `#alertmsg` only: the regions repeat it, so an unscoped getByText would match
// two elements. Course names fit Add Course's maxLength of 12 (forms/courses/Course.jsx), so
// `A11YCourse<n>`, not `A11Y Course <n>`. Writes go to the e2e mock only (reseeded each suite
// start). Synthetic data only.

const SUCCESS = /Success:\s*Course successfully added!/;
const WARNING = /Warning:\s*Assignment needs to belong to a course, module, and section\./;
const FAILURE_MSG = 'Synthetic failure for an accessibility check.';
let saved = 0;

interface RegionEntry {
  node: number; // which region element (a counter per element)
  id: string;
  role: string | null;
  live: string | null;
  text: string;
  prefilled: boolean; // the element already held this text the first time it was seen
  path: string;
}

declare global {
  interface Window {
    __regionLog: RegionEntry[];
  }
}

// Logs every text `#gc-announcer` and any `.main__announcer` take, from before any page script.
async function recordRegions(page: Page) {
  await page.addInitScript(() => {
    window.__regionLog = [];
    let counter = 0;
    const ids = new WeakMap<Element, number>();
    const last = new WeakMap<Element, string>();
    const scan = () => {
      document.querySelectorAll('#gc-announcer, .main__announcer').forEach((el) => {
        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        let prefilled = false;
        if (!ids.has(el)) {
          counter += 1;
          ids.set(el, counter);
          (el as unknown as { __regionNode: number }).__regionNode = counter;
          last.set(el, '');
          prefilled = text !== '';
        }
        if (last.get(el) === text) return;
        last.set(el, text);
        if (text) {
          window.__regionLog.push({
            node: ids.get(el)!,
            id: el.id,
            role: el.getAttribute('role'),
            live: el.getAttribute('aria-live'),
            text,
            prefilled,
            path: location.pathname,
          });
        }
      });
    };
    new MutationObserver(scan).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['role', 'aria-live', 'id', 'class'],
    });
  });
}

const statusRegion = (page: Page) => page.locator('#gc-announcer');
const alertRegion = (page: Page) => page.locator('.main__announcer[role="alert"]');

// The region `which` currently in the document holds text matching `pattern`, and that text
// arrived as a change to it (not pre-filled at insertion), as the log shows.
async function regionAnnounced(page: Page, which: 'status' | 'alert', pattern: RegExp) {
  return page.evaluate(
    ({ which, src }) => {
      const re = new RegExp(src);
      const el =
        which === 'status'
          ? document.getElementById('gc-announcer')
          : document.querySelector('.main__announcer[role="alert"]');
      if (!el) return `no ${which} region in the document`;
      const node = (el as unknown as { __regionNode?: number }).__regionNode;
      const now = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!re.test(now)) return `the ${which} region holds "${now}"`;
      const entries = window.__regionLog.filter((e) => e.node === node && re.test(e.text));
      if (!entries.length) return `the ${which} region holds the text, but the log never saw it arrive`;
      if (entries.every((e) => e.prefilled)) {
        return `the ${which} region was inserted already holding "${now}" (not announced: the text must change on a region already in the document)`;
      }
      return 'ok';
    },
    { which, src: pattern.source },
  );
}

async function expectRegionAnnounced(page: Page, which: 'status' | 'alert', pattern: RegExp, what: string) {
  await expect
    .poll(() => regionAnnounced(page, which, pattern), {
      message: `R21: ${what}: the ${which} region announces ${pattern}`,
      timeout: 5_000,
    })
    .toBe('ok');
}

// The two regions exist once each, with the roles and politeness design.md names.
async function expectRegionPair(page: Page) {
  await expect(statusRegion(page), 'R21: exactly one #gc-announcer').toHaveCount(1);
  await expect(statusRegion(page)).toHaveAttribute('role', 'status');
  await expect(statusRegion(page)).toHaveAttribute('aria-live', 'polite');
  await expect(statusRegion(page)).toHaveClass(/\bmain__announcer\b/);
  await expect(alertRegion(page), 'R21: exactly one assertive twin (.main__announcer[role="alert"])').toHaveCount(1);
  await expect(alertRegion(page)).toHaveAttribute('aria-live', 'assertive');
}

// Alert's banner: visible for sighted users, no longer a live region or a focus target.
async function expectBannerQuiet(page: Page, pattern: RegExp) {
  const banner = page.locator('#alertmsg');
  await expect(banner, 'the alert banner is still shown').toBeVisible();
  await expect(banner, 'the banner shows the message').toContainText(pattern);
  await expect(banner, '#alertmsg is not focused').not.toBeFocused();
  expect(await banner.getAttribute('role'), '#alertmsg has no role (the layout region announces)').toBeNull();
  expect(await banner.getAttribute('aria-live'), '#alertmsg has no aria-live').toBeNull();
}

const describeActive = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body) return '<body>';
    const name = (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50);
    return `${a.tagName.toLowerCase()}${a.id ? `#${a.id}` : ''} "${name}"`;
  });

// Focus by script on a tabbable control, check it landed, press.
async function press(page: Page, control: Locator, key: 'Enter' | 'Space' = 'Enter') {
  await expect(control).toHaveCount(1);
  await control.focus();
  await expect(control).toBeFocused();
  await page.keyboard.press(key);
}

const isMockCoursePost = (route: Route) => {
  const url = new URL(route.request().url());
  return url.port === String(PORTS.mock) && /\/course$/.test(url.pathname) && route.request().method() === 'POST';
};

let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await localOnly(page);
  await blockRuleEngine(page);
  await recordRegions(page);
});

test.describe('a11y announce (admin)', () => {
  for (const width of [1280, 320]) {
    test(`a11y R21 a saved course's success alert reaches the status region across the redirect; focus on the h1 @${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/admin/courses/add');
      await expect(page.getByRole('heading', { level: 1, name: 'Add Course' })).toBeVisible();
      await expectRegionPair(page);

      saved += 1;
      await page.getByLabel('* Course Name:').fill(`A11YCourse${saved}`);
      await press(page, page.getByRole('button', { name: 'Submit' }));

      await expect(page, 'the four-beat write redirects to the course list').toHaveURL(/\/admin\/courses$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Course Management' })).toBeVisible();
      await expectRegionPair(page);
      await expectRegionAnnounced(page, 'status', SUCCESS, 'after the save redirect');
      await expect(alertRegion(page), 'a success is not assertive').not.toContainText(SUCCESS);

      const h1 = page.locator('#page-title');
      await expect(h1, 'R13: the page h1 is #page-title').toHaveCount(1);
      await expect(h1).toHaveJSProperty('tagName', 'H1');
      await expect(h1).toHaveText('Course Management');
      await expect
        .poll(() => describeActive(page), { message: 'R13/R21: after the redirect, focus is on the page h1, not #alertmsg' })
        .toBe('h1#page-title "Course Management"');
      await expectBannerQuiet(page, SUCCESS);
      expect(pageErrors, 'no page error').toEqual([]);
    });
  }

  test('a11y R21 a warning alert (General Info advanced with no course) reaches the status region; focus not on #alertmsg', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/admin/assignments/add');
    await expect(page.getByRole('heading', { level: 2, name: 'General Info: Step 1 of 5' })).toBeVisible();
    await expectRegionPair(page);

    // Every required field has a value, so the form validates; the course text matches no course,
    // so no course object is chosen (utils/autoCompleteUtils.js updateSearch) and module and
    // section never render.
    await page.getByLabel('* Name:').fill('A11Y Assignment warning');
    await page.getByLabel('* Select Course:', { exact: true }).fill('GER9999');
    await page.keyboard.press('Escape');
    for (const value of ['vocab list', 'practice']) {
      await page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) }).click();
    }
    const next = page.getByRole('button', { name: 'Next', exact: true });
    await press(page, next);

    await expectRegionAnnounced(page, 'status', WARNING, 'after Next with no course');
    await expect(alertRegion(page), 'a warning is not assertive').not.toContainText(WARNING);
    await expect(page.getByRole('heading', { level: 2, name: 'General Info: Step 1 of 5' })).toBeVisible();
    await expectBannerQuiet(page, WARNING);
    expect(pageErrors, 'no page error').toEqual([]);
  });

  test('a11y R21 an error alert (course POST answered 500) reaches the assertive region; focus stays on Submit', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.route(
      (url) => url.port === String(PORTS.mock) && /\/course$/.test(url.pathname),
      (route) =>
        isMockCoursePost(route)
          ? route.fulfill({
              status: 500,
              contentType: 'application/json',
              headers: { 'access-control-allow-origin': '*' },
              body: JSON.stringify({ MSG: FAILURE_MSG }),
            })
          : route.fallback(),
    );
    await page.goto('/admin/courses/add');
    await expect(page.getByRole('heading', { level: 1, name: 'Add Course' })).toBeVisible();
    await expectRegionPair(page);

    saved += 1;
    await page.getByLabel('* Course Name:').fill(`A11YCourse${saved}`);
    const submit = page.getByRole('button', { name: 'Submit' });
    await press(page, submit);

    const failure = new RegExp(FAILURE_MSG.replace(/\./g, '\\.'));
    await expectRegionAnnounced(page, 'alert', failure, 'after the rejected POST');
    await expect(statusRegion(page), 'an error is not polite').not.toContainText(failure);
    await expect(page, 'a failed write does not redirect').toHaveURL(/\/admin\/courses\/add$/);
    await expect(submit, 'R21: the announcement does not move focus: still on Submit').toBeFocused();
    await expectBannerQuiet(page, failure);
    // No pageerror assertion here: postActions.addCourseName chains .then without a .catch, so
    // the rejected POST is an unhandled rejection by design of the four-beat pattern.
  });
});
