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
//
// Review-fix round (S10 review, .agent/review-title-ii-ada-s10.md; decision D-29 B): the regions
// are created once on document.body by utils/announcer.js and survive route remounts, and the
// announcer speaks only when `state.alert` changes, never on mount. Pinned here:
// - F1: after a save (or a warning), leaving the page with a nav link doesn't announce the old
//   text again in any region on the next page.
// - F2b: with GET /course slowed by 300 ms (page.route; mock only), one save is one "Success: …"
//   announcement across the whole flow, and the same #gc-announcer (and alert twin) element is in
//   the document before the save and after the redirect.
// - F4: two identical failed saves are two announcements in the assertive region, and focus stays
//   on Submit throughout.
// Where a test asserts that something did not happen, it waits two animation frames (the
// announcer sets text on the next frame) plus a short margin first, and asserts no page error.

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

const regionLog = (page: Page) => page.evaluate(() => window.__regionLog.slice());

// Announcements: log entries whose text arrived as a change to a region (not pre-filled at insertion).
const announced = (entries: RegionEntry[], pattern: RegExp, role?: 'status' | 'alert') =>
  entries.filter((e) => !e.prefilled && pattern.test(e.text) && (role === undefined || e.role === role));

const describeLog = (entries: RegionEntry[]) =>
  JSON.stringify(entries.map((e) => `node${e.node} ${e.role} ${e.path}: ${e.text}`));

// Lets any pending announcement land: the announcer sets text on the next animation frame.
async function settle(page: Page) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await page.waitForTimeout(500);
}

// A nav link from the keyboard (1280 px: the desktop nav is visible).
async function navTo(page: Page, text: string) {
  await press(page, page.getByRole('navigation').getByRole('link', { name: text, exact: true }));
}

// Tags both region elements with a JS property, so a later check can tell whether they're the same nodes.
async function tagRegions(page: Page, tag: string) {
  await statusRegion(page).evaluate((el, t) => {
    (el as unknown as { __a11yKeep?: string }).__a11yKeep = t;
  }, tag);
  await alertRegion(page).evaluate((el, t) => {
    (el as unknown as { __a11yKeep?: string }).__a11yKeep = t;
  }, tag);
}
const regionTag = (region: Locator) =>
  region.evaluate((el) => (el as unknown as { __a11yKeep?: string }).__a11yKeep ?? null);

// Fills Add Assignment's General Info so that Next raises the "no course" warning: every required
// field has a value, so the form validates; the course text matches no course, so no course object
// is chosen (utils/autoCompleteUtils.js updateSearch) and module and section never render.
// The course list is closed by moving on with Tab, as a user would, and is checked closed before
// the radios are clicked. Escape does not close it here: with no suggestion open,
// react-autosuggest 9.4.3 treats Escape as "clear" and refetches for '', and Dropdown.jsx's
// shouldRenderSuggestions is always true, so Escape opens the full course list (its onChange keeps
// "GER9999" in the box). With enough courses from earlier saves, that list covered the radios.
async function fillGeneralInfoWithNoCourse(page: Page) {
  await page.getByLabel('* Name:').fill('A11Y Assignment warning');
  const course = page.getByLabel('* Select Course:', { exact: true });
  await course.fill('GER9999');
  await page.keyboard.press('Tab');
  await expect(course, 'focus left the course box').not.toBeFocused();
  await expect(course, 'the course text is kept').toHaveValue('GER9999');
  await expect(
    page.locator('.react-autosuggest__suggestions-list'),
    'the course suggestion list is closed before the radios are clicked',
  ).toHaveCount(0);
  for (const value of ['vocab list', 'practice']) {
    await page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) }).click();
  }
}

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

    await fillGeneralInfoWithNoCourse(page);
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

  test('a11y R21 (review F1) a saved course success is not announced again after the Dashboard nav link', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/admin/courses/add');
    await expect(page.getByRole('heading', { level: 1, name: 'Add Course' })).toBeVisible();

    saved += 1;
    await page.getByLabel('* Course Name:').fill(`A11YCourse${saved}`);
    await press(page, page.getByRole('button', { name: 'Submit' }));
    await expect(page).toHaveURL(/\/admin\/courses$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Course Management' })).toBeVisible();
    await expectRegionAnnounced(page, 'status', SUCCESS, 'after the save redirect');
    await settle(page);
    const before = (await regionLog(page)).length;

    await navTo(page, 'Dashboard');
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await settle(page);

    const after = (await regionLog(page)).slice(before);
    expect(
      announced(after, SUCCESS),
      `R21: nothing completed on the dashboard, so the old success is not announced again in any region. Entries after the nav link: ${describeLog(after)}`,
    ).toEqual([]);
    expect(pageErrors, 'no page error').toEqual([]);
  });

  test('a11y R21 (review F1) a warning on Add Assignment is not announced again after the Courses nav link', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/admin/assignments/add');
    await expect(page.getByRole('heading', { level: 2, name: 'General Info: Step 1 of 5' })).toBeVisible();

    // As the warning test above: the course text matches no course, so Next raises the warning.
    await fillGeneralInfoWithNoCourse(page);
    await press(page, page.getByRole('button', { name: 'Next', exact: true }));
    await expectRegionAnnounced(page, 'status', WARNING, 'after Next with no course');
    await settle(page);
    const before = (await regionLog(page)).length;

    await navTo(page, 'Courses');
    await expect(page.getByRole('heading', { level: 1, name: 'Course Management' })).toBeVisible();
    await settle(page);

    const after = (await regionLog(page)).slice(before);
    expect(
      announced(after, WARNING),
      `R21: the warning was announced on Add Assignment; the course list does not announce it again. Entries after the nav link: ${describeLog(after)}`,
    ).toEqual([]);
    expect(pageErrors, 'no page error').toEqual([]);
  });

  test('a11y R21 (review F2b) with GET /course slowed by 300 ms, one save is one announcement through the same region node', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    // The four-beat chain waits for the list refetch before redirecting, so a slow GET puts the
    // redirect well after the announcer's next frame. Mock backend only.
    await page.route(
      (url) => url.port === String(PORTS.mock) && /\/course$/.test(url.pathname),
      async (route) => {
        if (route.request().method() === 'GET') await new Promise((resolve) => setTimeout(resolve, 300));
        await route.fallback();
      },
    );
    await page.goto('/admin/courses/add');
    await expect(page.getByRole('heading', { level: 1, name: 'Add Course' })).toBeVisible();
    await expectRegionPair(page);
    await tagRegions(page, 'before-save');

    saved += 1;
    await page.getByLabel('* Course Name:').fill(`A11YCourse${saved}`);
    await press(page, page.getByRole('button', { name: 'Submit' }));

    await expect(page, 'the four-beat write redirects to the course list').toHaveURL(/\/admin\/courses$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Course Management' })).toBeVisible();
    await expectRegionPair(page);
    await expectRegionAnnounced(page, 'status', SUCCESS, 'after the slow save redirect');
    await settle(page);

    expect(
      await regionTag(statusRegion(page)),
      'R21: one persistent region: the #gc-announcer in the document after the redirect is the same element as before the save',
    ).toBe('before-save');
    expect(
      await regionTag(alertRegion(page)),
      'R21: one persistent region: the assertive twin after the redirect is the same element as before the save',
    ).toBe('before-save');

    const log = await regionLog(page);
    expect(
      announced(log, SUCCESS).map((e) => `node${e.node} ${e.role} ${e.path}`),
      `R21: one result, one announcement across the whole flow (each entry is a region that received the text). Log: ${describeLog(log)}`,
    ).toHaveLength(1);
    expect(pageErrors, 'no page error').toEqual([]);
  });

  test('a11y R21 (review F4) two identical failed saves are announced twice in the assertive region; focus stays on Submit', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    let posts = 0;
    await page.route(
      (url) => url.port === String(PORTS.mock) && /\/course$/.test(url.pathname),
      (route) => {
        if (!isMockCoursePost(route)) return route.fallback();
        posts += 1;
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ MSG: FAILURE_MSG }),
        });
      },
    );
    await page.goto('/admin/courses/add');
    await expect(page.getByRole('heading', { level: 1, name: 'Add Course' })).toBeVisible();
    await expectRegionPair(page);

    saved += 1;
    await page.getByLabel('* Course Name:').fill(`A11YCourse${saved}`);
    const submit = page.getByRole('button', { name: 'Submit' });
    const failure = new RegExp(FAILURE_MSG.replace(/\./g, '\\.'));
    const failures = async () => announced(await regionLog(page), failure, 'alert').length;

    await press(page, submit);
    await expectRegionAnnounced(page, 'alert', failure, 'after the first rejected POST');
    await settle(page);
    expect(await failures(), 'the first failed save is announced once').toBe(1);
    await expect(submit, 'R21: the announcement does not move focus: still on Submit').toBeFocused();

    // The user presses Enter again where focus already is: the same request fails the same way.
    await page.keyboard.press('Enter');
    await expect.poll(() => posts, { message: 'a second POST was sent' }).toBe(2);
    await expect
      .poll(failures, {
        message: `R21: a second identical failure is a new result, so the assertive region announces it again (it takes the text a second time)`,
        timeout: 5_000,
      })
      .toBe(2);
    await settle(page);
    const log = await regionLog(page);
    expect(
      announced(log, failure, 'alert'),
      `R21: two failed saves, exactly two announcements. Log: ${describeLog(log)}`,
    ).toHaveLength(2);
    expect(announced(log, failure, 'status'), 'an error is never polite').toEqual([]);
    await expect(page, 'a failed write does not redirect').toHaveURL(/\/admin\/courses\/add$/);
    await expect(submit, 'R21: after the second failure, focus is still on Submit').toBeFocused();
    // No pageerror assertion: as above, the rejected POST is an unhandled rejection by design.
  });
});
