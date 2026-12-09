import { test, expect, type Locator, type Page, type Request, type Route } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';
import { PORTS } from '../../../stack';

// T20 of docs/specs/title-ii-ada/plan.md, "Admin follow-ups: alert announced from the 404,
// AutoComplete Escape" (R10, R21; decisions D-30 B, D-31 A). Written from the spec and the S10
// review (.agent/review-title-ii-ada-s10.md, finding F5; repro "D6 (codex)" in
// .agent/review/ship-title-ii-ada-s10/zz-review-s10-delta.spec.ts), before the product change.
// - F5 (R21, "a backend alert"): a write whose UPDATE_ALERT lands while no MainLayout is mounted
//   (the admin 404, or an unmatched sub-path such as /admin/courses/x) is still announced, and
//   exactly once, through `#gc-announcer`. The journey keeps one document throughout (in-app links,
//   history Back/Forward), so the write's thunk is still running when it lands.
//   For /admin/courses/x only the announcement is asserted: today that path renders a blank page
//   with no layout (T24 makes it the NotFound page later, D-39 A), so nothing about its rendering is.
// - F1 pin (R21): an alert already shown before a route change (a save's success, still on the
//   banner after the redirect to the list) is not announced again on the list, nor after the 404
//   and Home. (An error on Add Course can't serve: CourseForm closes an unsubmitted form's alert
//   when it unmounts, so it is gone before the next page mounts.)
// - Escape (R10/R11 keyboard; the S10 journal's AutoComplete bug): in the add-assignment course
//   field (components/AutoComplete/Dropdown.jsx, react-autosuggest 9.4.3) Escape with no list open
//   leaves no suggestion list rendered, so the radios below stay reachable by pointer; with a list
//   open (typed text, or ArrowDown), Escape closes it.
// Region texts come from a log an init script keeps (as in announce.spec.ts): the announcer clears
// a region and sets it on the next frame, so a region's final text alone can't count announcements.
// Banner text is read inside `#alertmsg` only, since the regions repeat it. Course names fit Add
// Course's maxLength of 12, and must not collide with a name an earlier run or a restarted worker
// saved (CourseForm refuses a duplicate), so `A11Y<run><n>`. Writes go to the e2e mock only (port
// 3102, reseeded each suite start). Synthetic data only.

const SUCCESS = /Success:\s*Course successfully added!/;
const NOT_FOUND = /that page doesn.t seem to exist/;
let saved = 0;
// Five base-36 characters: `A11Y` + RUN + up to two digits fits maxLength 12.
const RUN = Date.now().toString(36).slice(-5).toUpperCase();
const courseName = () => {
  saved += 1;
  return `A11Y${RUN}${saved}`;
};

interface RegionEntry {
  node: number; // which region element (a counter per element)
  id: string;
  role: string | null;
  text: string;
  prefilled: boolean; // the element already held this text the first time it was seen
  path: string;
}

declare global {
  interface Window {
    __followupLog: RegionEntry[];
  }
}

// Logs every text `#gc-announcer` and any `.main__announcer` take, from before any page script.
async function recordRegions(page: Page) {
  await page.addInitScript(() => {
    window.__followupLog = [];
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
          last.set(el, '');
          prefilled = text !== '';
        }
        if (last.get(el) === text) return;
        last.set(el, text);
        if (text) {
          window.__followupLog.push({
            node: ids.get(el)!,
            id: el.id,
            role: el.getAttribute('role'),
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

const regionLog = (page: Page) => page.evaluate(() => window.__followupLog.slice());

// Announcements: log entries whose text arrived as a change to a region (not pre-filled at insertion).
const announced = (entries: RegionEntry[], pattern: RegExp) =>
  entries.filter((e) => !e.prefilled && pattern.test(e.text));

const describeLog = (entries: RegionEntry[]) =>
  JSON.stringify(entries.map((e) => `node${e.node} ${e.id || '-'} ${e.role} ${e.path}${e.prefilled ? ' (prefilled)' : ''}: ${e.text}`));

// Lets any pending announcement land before a "how many" check: the announcer sets text on the
// next animation frame. A margin for asserting that nothing more happened, not a ready signal.
async function settle(page: Page) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await page.waitForTimeout(500);
}

// Focus by script on a tabbable control, check it landed, press.
async function press(page: Page, control: Locator, key: 'Enter' | 'Space' = 'Enter') {
  await expect(control).toHaveCount(1);
  await control.focus();
  await expect(control).toBeFocused();
  await page.keyboard.press(key);
}

const h1 = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });

// A nav link from the keyboard (1280 px: the desktop nav is visible).
async function navTo(page: Page, text: string) {
  await press(page, page.getByRole('navigation').getByRole('link', { name: text, exact: true }));
}

// An in-app route change with no link to press (as the S10 review's D4/D6 did): same document,
// so the store and any running thunk survive.
async function pushRoute(page: Page, path: string) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

const isMockCourse = (url: URL) => url.port === String(PORTS.mock) && /\/course$/.test(url.pathname);
const isCoursePost = (r: Request) => r.method() === 'POST' && isMockCourse(new URL(r.url()));

// Holds every POST /course on the mock until the test calls release(). GETs pass through.
async function holdCoursePost(page: Page) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(isMockCourse, async (route: Route) => {
    if (route.request().method() === 'POST') await gate;
    await route.fallback();
  });
  return () => release();
}

// From the course list, the header's Add Course button, then a name and Submit. Returns once the
// POST has left the browser (it is held by holdCoursePost, so it hasn't been answered).
async function submitNewCourse(page: Page) {
  await press(page, page.getByRole('banner').getByRole('link', { name: 'Add Course', exact: true }));
  await expect(h1(page, 'Add Course')).toBeVisible();
  await page.getByLabel('* Course Name:').fill(courseName());
  const sent = page.waitForRequest(isCoursePost);
  await press(page, page.getByRole('button', { name: 'Submit' }));
  await sent;
}

// The journey's one announcement: across the whole log, exactly one region received the text, and
// it was #gc-announcer (a success is polite).
async function expectAnnouncedOnce(page: Page, pattern: RegExp, what: string) {
  const log = await regionLog(page);
  expect(
    announced(log, pattern).map((e) => e.id || `${e.role} (no id)`),
    `R21: ${what}: the result reaches #gc-announcer exactly once. Log: ${describeLog(log)}`,
  ).toEqual(['gc-announcer']);
}

let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 900 });
  await localOnly(page);
  await blockRuleEngine(page);
  await recordRegions(page);
});

test.describe('a11y followups (admin)', () => {
  test('a11y R21 (review F5) a save that completes while the 404 page is shown is announced exactly once', async ({
    page,
  }) => {
    // History: /admin/nope → Home → Courses → Add Course. Submit, then Back three times to the 404
    // while the POST is still held; it is answered there, then the user goes Home.
    const release = await holdCoursePost(page);
    await page.goto('/admin/nope');
    await expect(h1(page, NOT_FOUND)).toBeVisible();
    await press(page, page.getByRole('link', { name: 'Home' }));
    await expect(h1(page, 'Dashboard')).toBeVisible();
    await navTo(page, 'Courses');
    await expect(h1(page, 'Course Management')).toBeVisible();
    await submitNewCourse(page);

    await page.goBack();
    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/nope$/);
    await expect(h1(page, NOT_FOUND)).toBeVisible();
    expect(announced(await regionLog(page), SUCCESS), 'nothing is announced before the POST is answered').toEqual([]);

    const answered = page.waitForResponse((r) => isCoursePost(r.request()));
    release();
    await answered;
    await settle(page);

    await press(page, page.getByRole('link', { name: 'Home' }));
    await expect(h1(page, 'Dashboard')).toBeVisible();
    await expect(page.locator('#alertmsg'), 'the save really completed: its banner shows on the dashboard').toContainText(
      SUCCESS,
    );
    await settle(page);
    await expectAnnouncedOnce(page, SUCCESS, 'answered on the 404, then Home');
    expect(pageErrors, 'no page error').toEqual([]);
  });

  test('a11y R21 (review F5) a save that completes on an unmatched sub-path (/admin/courses/x) is announced exactly once', async ({
    page,
  }) => {
    // History: /admin/courses/x → Dashboard → Courses → Add Course. Submit, then Back three times
    // to /admin/courses/x while the POST is held; it is answered there, then Forward to the
    // Dashboard. Only the announcement is asserted, not what /admin/courses/x renders (T24).
    const release = await holdCoursePost(page);
    await page.goto('/admin/courses/x');
    await expect(page).toHaveURL(/\/admin\/courses\/x$/);
    await pushRoute(page, '/admin');
    await expect(h1(page, 'Dashboard')).toBeVisible();
    await navTo(page, 'Courses');
    await expect(h1(page, 'Course Management')).toBeVisible();
    await submitNewCourse(page);

    await page.goBack();
    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/courses\/x$/);
    await expect(
      h1(page, /^(Dashboard|Course Management|Add Course)$/),
      'none of the journey\'s pages is still shown on /admin/courses/x',
    ).toHaveCount(0);
    expect(announced(await regionLog(page), SUCCESS), 'nothing is announced before the POST is answered').toEqual([]);

    const answered = page.waitForResponse((r) => isCoursePost(r.request()));
    release();
    await answered;
    await settle(page);

    await page.goForward();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(h1(page, 'Dashboard')).toBeVisible();
    await expect(page.locator('#alertmsg'), 'the save really completed: its banner shows on the dashboard').toContainText(
      SUCCESS,
    );
    await settle(page);
    await expectAnnouncedOnce(page, SUCCESS, 'answered on /admin/courses/x, then Forward');
    expect(pageErrors, 'no page error').toEqual([]);
  });

  test('a11y R21 (F1 pin) a success already shown before the redirect is not announced again on the list, the 404 or the dashboard', async ({
    page,
  }) => {
    // The save's UPDATE_ALERT lands on Add Course; the four-beat write then redirects to the course
    // list, which mounts with that same alert still shown. Leaving the list closes it
    // (PageTemplate), so the 404 and the dashboard mount with no message to repeat.
    await page.goto('/admin/courses/add');
    await expect(h1(page, 'Add Course')).toBeVisible();
    await page.getByLabel('* Course Name:').fill(courseName());
    await press(page, page.getByRole('button', { name: 'Submit' }));
    await expect(page, 'the four-beat write redirects to the course list').toHaveURL(/\/admin\/courses$/);
    await expect(h1(page, 'Course Management')).toBeVisible();
    await expect(
      page.locator('#alertmsg'),
      'the alert shown before the route change is still shown on the list (so this pin is not vacuous)',
    ).toContainText(SUCCESS);
    await expect
      .poll(async () => announced(await regionLog(page), SUCCESS).length, {
        message: 'R21: the save is announced',
        timeout: 5_000,
      })
      .toBe(1);
    await settle(page);

    await pushRoute(page, '/admin/nope');
    await expect(h1(page, NOT_FOUND)).toBeVisible();
    await settle(page);
    await press(page, page.getByRole('link', { name: 'Home' }));
    await expect(h1(page, 'Dashboard')).toBeVisible();
    await settle(page);

    await expectAnnouncedOnce(page, SUCCESS, 'save, redirect, 404, Home');
    expect(pageErrors, 'no page error').toEqual([]);
  });

  // ---- Escape in the add-assignment course field (Dropdown.jsx) ----

  const courseField = (page: Page) => page.getByLabel('* Select Course:', { exact: true });
  const suggestionLists = (page: Page) => page.locator('.react-autosuggest__suggestions-list');
  const suggestionOptions = (page: Page) => page.locator('.auto-complete--dropdown').getByRole('option');

  async function openGeneralInfo(page: Page) {
    await page.goto('/admin/assignments/add');
    await expect(page.getByRole('heading', { level: 2, name: 'General Info: Step 1 of 5' })).toBeVisible();
    await page.getByLabel('* Name:').fill('A11Y Assignment escape');
  }

  // What the pointer would hit at the centre of `target`: 'ok' when it is the target or inside it.
  const hitTest = (target: Locator) =>
    target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit) return 'nothing at the centre (off screen?)';
      if (hit === el || el.contains(hit)) return 'ok';
      const cls = typeof hit.className === 'string' ? hit.className.trim().replace(/\s+/g, '.') : '';
      return `covered by <${hit.tagName.toLowerCase()}${cls ? `.${cls}` : ''}> "${(hit.textContent ?? '').trim().slice(0, 40)}"`;
    });

  test('a11y R10 Escape in the course field with no list open renders no suggestion list; the radios below stay clickable', async ({
    page,
  }) => {
    await openGeneralInfo(page);
    const course = courseField(page);
    // Text that matches no course: the field has been typed in, and no list is open.
    await course.fill('GER9999');
    await expect(course).toBeFocused();
    await expect(suggestionLists(page), 'precondition: no suggestion list is open').toHaveCount(0);

    await page.keyboard.press('Escape');
    await settle(page);
    await expect(suggestionLists(page), 'Escape with no list open does not open one').toHaveCount(0);
    await expect(suggestionOptions(page), 'no suggestion option is rendered').toHaveCount(0);

    for (const [value, radioName] of [
      ['vocab list', 'assignment-type'],
      ['practice', 'grade-type'],
    ] as const) {
      const label = page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) });
      await expect(label).toBeVisible();
      await label.scrollIntoViewIfNeeded();
      expect(await hitTest(label), `the "${value}" radio label is reachable by pointer after Escape`).toBe('ok');
      await label.click({ timeout: 5_000 });
      await expect(
        page.locator(`input[type="radio"][name="${radioName}"][value="${value}"]`),
        `clicking "${value}" selects it`,
      ).toBeChecked();
    }
    expect(pageErrors, 'no page error').toEqual([]);
  });

  test('a11y R10 Escape closes the course list opened by typing', async ({ page }) => {
    await openGeneralInfo(page);
    const course = courseField(page);
    await course.fill('GER');
    await expect(suggestionLists(page), 'typing opens the list').toHaveCount(1);
    await expect(suggestionOptions(page).filter({ hasText: 'GER2340' }), 'a seed course is offered').toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(suggestionLists(page), 'Escape closes the open list').toHaveCount(0);
    await expect(suggestionOptions(page)).toHaveCount(0);
    await expect(course, 'Escape does not move focus').toBeFocused();
    expect(pageErrors, 'no page error').toEqual([]);
  });

  test('a11y R10 Escape closes the course list opened with ArrowDown', async ({ page }) => {
    await openGeneralInfo(page);
    const course = courseField(page);
    await course.focus();
    await expect(course).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(suggestionLists(page), 'ArrowDown opens the list').toHaveCount(1);
    await expect(suggestionOptions(page).filter({ hasText: 'GER2340' }), 'a seed course is offered').toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(suggestionLists(page), 'Escape closes the open list').toHaveCount(0);
    await expect(suggestionOptions(page)).toHaveCount(0);
    await expect(course, 'Escape does not move focus').toBeFocused();
    expect(pageErrors, 'no page error').toEqual([]);
  });
});
