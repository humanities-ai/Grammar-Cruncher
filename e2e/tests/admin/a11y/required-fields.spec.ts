import { test, expect, type CDPSession, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';

// T21 of docs/specs/title-ii-ada/plan.md, "Admin required fields: marked invalid, with a visible
// message" (requirements.md R24; decisions D-34 C, D-36 B). Written from the spec before the product
// change.
// - When Next or Submit is blocked because a native-`required` field is blank, every such field
//   carries aria-invalid="true" and an aria-describedby to a visible message, the accessibility tree
//   reports the field invalid, and the message reads "<Label> is required." (plan.md T21; asserted
//   here as: it names the field's label and says "required"). The browser bubble stays.
// - Typing or choosing a valid value clears aria-invalid and removes the message, and the step
//   advances or the form submits as before.
// - Covered: the review's "probe C4" (.agent/review/ship-title-ii-ada-s11/zz-review-s11-codex.spec.ts:
//   add assignment, General Info, Course blank, Next), a single-page form (add course, Name blank,
//   Submit), a text area (add assignment, Directions blank, Next), and two General Info fields blank
//   at once.
// - T19's R24 path (course text that matches no course, forms.spec.ts) keeps exactly one visible
//   message for the course field, alone and after a blank-course failure.
// Real clicks and key presses; locators as ready signals. The one save writes to the e2e mock only,
// under a per-run synthetic name of at most 12 characters (the course name's maxLength).

const RUN = Date.now().toString(36).slice(-6);

let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await localOnly(page);
  await blockRuleEngine(page);
  await page.setViewportSize({ width: 1280, height: 900 });
});

const noPageError = () => expect(pageErrors, `no page error: ${pageErrors.join(' | ')}`).toEqual([]);

const h1 = (page: Page, name: string | RegExp) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
const h2 = (page: Page, name: string | RegExp) => expect(page.getByRole('heading', { level: 2, name })).toBeVisible();

const courseField = (page: Page) => page.getByLabel('* Select Course:', { exact: true });
const nameField = (page: Page) => page.getByLabel('* Name:', { exact: true });

// Two frames plus a margin, for checks that something did *not* happen.
async function settle(page: Page) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await page.waitForTimeout(300);
}

// The text of the visible elements the field's aria-describedby names, or a reason it has none.
function describedByText(field: Locator): Promise<string> {
  return field.evaluate((el) => {
    const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    if (!ids.length) return '(no aria-describedby)';
    const parts: string[] = [];
    for (const id of ids) {
      const ref = document.getElementById(id);
      if (!ref) return `(aria-describedby names #${id}, which isn't in the document)`;
      const r = ref.getBoundingClientRect();
      const cs = getComputedStyle(ref);
      if (ref.getClientRects().length === 0 || cs.visibility === 'hidden' || cs.opacity === '0' || r.width <= 1 || r.height <= 1) {
        return `(#${id} isn't visible)`;
      }
      parts.push((ref.textContent ?? '').replace(/\s+/g, ' ').trim());
    }
    return parts.join(' ');
  });
}

// The "invalid" property the accessibility tree (Chromium, through CDP) reports for the one text
// field whose accessible name matches `name`.
interface AXNode {
  ignored?: boolean;
  role?: { value?: string };
  name?: { value?: string };
  properties?: { name: string; value: { value?: unknown } }[];
}
async function axInvalid(page: Page, name: RegExp): Promise<string> {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  try {
    const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: AXNode[] };
    const hits = nodes.filter(
      (n) => !n.ignored && ['textbox', 'combobox', 'searchbox'].includes(n.role?.value ?? '') && name.test(n.name?.value ?? ''),
    );
    if (hits.length !== 1) return `(${hits.length} text fields named ${name} in the AX tree)`;
    const invalid = hits[0].properties?.find((p) => p.name === 'invalid')?.value.value;
    return invalid === undefined ? '(no invalid property)' : String(invalid);
  } finally {
    await cdp.detach();
  }
}

// The field is marked the R24 way: aria-invalid="true", a visible description naming its label and
// "required", the same description exposed to AT, and the AX tree reporting it invalid.
async function expectMarkedRequired(page: Page, field: Locator, label: string, axName: RegExp) {
  await expect(field, `R24: the blank required "${label}" field has aria-invalid="true"`).toHaveAttribute('aria-invalid', 'true');
  const described = await describedByText(field);
  expect(described, `R24: "${label}"'s aria-describedby resolves to visible text`).not.toMatch(/^\(/);
  expect(described.toLowerCase(), `R24: the message names the field ("${label}")`).toContain(label.toLowerCase());
  expect(described, 'R24: the message says the field is required').toMatch(/\brequired\b/i);
  await expect(field, 'R24: AT gets the message as the field\'s description').toHaveAccessibleDescription(/\brequired\b/i);
  await expect
    .poll(() => axInvalid(page, axName), { message: `R24: the AX tree reports "${label}" invalid` })
    .toBe('true');
}

// Once valid again: no aria-invalid="true", no visible "required" description, AX not invalid.
async function expectNotMarked(page: Page, field: Locator, label: string, axName: RegExp) {
  await expect(field, `R24: a corrected "${label}" field is no longer aria-invalid="true"`).not.toHaveAttribute('aria-invalid', 'true');
  expect(await describedByText(field), `R24: the corrected "${label}" field has no "required" description`).not.toMatch(
    /\brequired\b/i,
  );
  await expect
    .poll(() => axInvalid(page, axName), { message: `R24: the AX tree no longer reports "${label}" invalid` })
    .toBe('false');
}

// Visible text in `scope` that reads like a "required" message ("… is required."), deepest elements
// only, so a wrapper and its message count once.
function requiredMessages(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) => {
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return el.getClientRects().length > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0' && r.width > 1 && r.height > 1;
    };
    const re = /\brequired\b/i;
    const hits = Array.from(root.querySelectorAll('*')).filter(
      (el) => !el.closest('input, select, textarea, option') && re.test(el.textContent ?? '') && shown(el),
    );
    return hits
      .filter((el) => !hits.some((other) => other !== el && el.contains(other)))
      .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim());
  });
}

// Visible messages in `scope` about the course field: a "required" message naming the course, or
// T19's "Choose a course from the list. The text entered matches no course." Deepest elements only.
function courseMessages(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) => {
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return el.getClientRects().length > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0' && r.width > 1 && r.height > 1;
    };
    const isMsg = (t: string) => (/course/i.test(t) && /\brequired\b/i.test(t)) || /matches no course|choose a course/i.test(t);
    const hits = Array.from(root.querySelectorAll('*')).filter(
      (el) => !el.closest('input, select, textarea, option') && isMsg(el.textContent ?? '') && shown(el),
    );
    return hits
      .filter((el) => !hits.some((other) => other !== el && el.contains(other)))
      .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim());
  });
}

async function chooseRadio(page: Page, value: string) {
  await page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) }).click();
}

// Picks `option` from an AutoComplete by real clicks.
async function pick(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await expect(page.getByLabel(label, { exact: true })).toHaveValue(option);
}

// Types into a field with real key presses.
async function typeInto(page: Page, field: Locator, text: string) {
  await field.click();
  await page.keyboard.type(text);
  await expect(field).toHaveValue(text);
}

async function openAddAssignment(page: Page) {
  await page.goto('/admin/assignments/add');
  await h2(page, 'General Info: Step 1 of 5');
}

const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true });

test.describe('a11y required fields (admin)', () => {
  // Probe C4 ─────────────────────────────────────────────────────────────────────────────────
  test('a11y R24 probe C4: Next on General Info with Course blank marks the course field invalid, with a visible "required" message', async ({
    page,
  }) => {
    await openAddAssignment(page);
    await typeInto(page, nameField(page), `A11Y Assignment ${RUN}`);
    await chooseRadio(page, 'vocab list');
    await chooseRadio(page, 'practice');
    const course = courseField(page);
    await expect(course, 'precondition: the course field is blank').toHaveValue('');
    await expect(course, 'precondition: not invalid before any Next').not.toHaveAttribute('aria-invalid', 'true');

    await next(page).click();
    await expect(course, 'reportValidity still runs: focus goes to the blank course field').toBeFocused();
    await h2(page, 'General Info: Step 1 of 5');
    expect(await course.evaluate((el) => (el as HTMLInputElement).validity.valueMissing), 'the course field fails natively').toBe(true);

    await expectMarkedRequired(page, course, 'Select Course', /Select Course/);
    await expect(nameField(page), 'the filled Name field is not marked').not.toHaveAttribute('aria-invalid', 'true');
    noPageError();
  });

  test('a11y R24 choosing a course clears the course field\'s invalid state and message; with module and section chosen, Next advances', async ({
    page,
  }) => {
    await openAddAssignment(page);
    await typeInto(page, nameField(page), `A11Y Assignment ${RUN}`);
    await chooseRadio(page, 'vocab list');
    await chooseRadio(page, 'practice');
    const course = courseField(page);
    await next(page).click();
    await expect(course).toBeFocused();
    await expect(course, 'precondition: the blank course field is marked invalid').toHaveAttribute('aria-invalid', 'true');

    await pick(page, '* Select Course:', 'GER2340');
    await expectNotMarked(page, course, 'Select Course', /Select Course/);
    expect(await courseMessages(page.locator('form#addAssignment')), 'R24: the course "required" message is gone').toEqual([]);

    await pick(page, '* Select Module:', 'Module 1: Nouns');
    await pick(page, '* Select Section:', 'T600');
    await next(page).click();
    await h2(page, 'Directions: Step 2 of 5');
    noPageError();
  });

  test('a11y R24 Next on General Info with Name and Course blank marks both fields invalid, each with its own visible message', async ({
    page,
  }) => {
    await openAddAssignment(page);
    await chooseRadio(page, 'vocab list');
    await chooseRadio(page, 'practice');
    await next(page).click();
    await expect(nameField(page), 'reportValidity focuses the first blank field').toBeFocused();
    await h2(page, 'General Info: Step 1 of 5');

    await expectMarkedRequired(page, nameField(page), 'Name', /^\*?\s*Name:?$/);
    await expectMarkedRequired(page, courseField(page), 'Select Course', /Select Course/);
    const ids = await Promise.all(
      [nameField(page), courseField(page)].map((f) => f.getAttribute('aria-describedby')),
    );
    expect(ids[0], 'R24: each field points to its own message').not.toBe(ids[1]);

    await typeInto(page, nameField(page), `A11Y Assignment ${RUN}`);
    await expectNotMarked(page, nameField(page), 'Name', /^\*?\s*Name:?$/);
    await expect(courseField(page), 'the still-blank course field stays marked').toHaveAttribute('aria-invalid', 'true');
    noPageError();
  });

  // Single-page form ─────────────────────────────────────────────────────────────────────────
  test('a11y R24 add course: Submit with Course Name blank marks it invalid with a visible message; typing a name clears it and the course saves', async ({
    page,
  }) => {
    await page.goto('/admin/courses/add');
    await h1(page, 'Add Course');
    const name = page.getByLabel('* Course Name:', { exact: true });
    await expect(name).toHaveValue('');
    await expect(name, 'precondition: not invalid before any Submit').not.toHaveAttribute('aria-invalid', 'true');

    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(name, 'reportValidity still runs: focus goes to the blank field').toBeFocused();
    await settle(page);
    await expect(page, 'a blocked Submit stays on the form').toHaveURL(/\/admin\/courses\/add$/);
    await expectMarkedRequired(page, name, 'Course Name', /Course Name/);

    const courseName = `A11Y${RUN}1`;
    await typeInto(page, name, courseName);
    await expectNotMarked(page, name, 'Course Name', /Course Name/);
    expect(await requiredMessages(page.locator('form#addCourse')), 'R24: no "required" message remains on the form').toEqual([]);

    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page, 'the form submits as before: the save redirects to the course list').toHaveURL(/\/admin\/courses$/);
    await h1(page, 'Course Management');
    noPageError();
  });

  // Text area ────────────────────────────────────────────────────────────────────────────────
  test('a11y R24 add assignment Directions: Next with the Directions text area blank marks it invalid with a visible message; typing clears it and the step advances', async ({
    page,
  }) => {
    await openAddAssignment(page);
    await typeInto(page, nameField(page), `A11Y Assignment ${RUN}`);
    await pick(page, '* Select Course:', 'GER2340');
    await pick(page, '* Select Module:', 'Module 1: Nouns');
    await pick(page, '* Select Section:', 'T600');
    await chooseRadio(page, 'vocab list');
    await chooseRadio(page, 'practice');
    await next(page).click();
    await h2(page, 'Directions: Step 2 of 5');

    const directions = page.getByLabel('* Directions:', { exact: true });
    await expect(directions).toHaveJSProperty('tagName', 'TEXTAREA');
    await expect(directions).toHaveValue('');
    await expect(directions, 'precondition: not invalid before Next').not.toHaveAttribute('aria-invalid', 'true');

    await next(page).click();
    await expect(directions, 'reportValidity still runs: focus goes to the blank text area').toBeFocused();
    await h2(page, 'Directions: Step 2 of 5');
    await expectMarkedRequired(page, directions, 'Directions', /Directions/);

    await typeInto(page, directions, 'Bilde Sätze mit dem Hund.');
    await expectNotMarked(page, directions, 'Directions', /Directions/);
    expect(await requiredMessages(page.locator('form#addAssignment')), 'R24: no "required" message remains on the step').toEqual([]);

    await next(page).click();
    await h2(page, 'Add Vocab List: Step 3 of 5');
    noPageError();
  });

  // T19's path ───────────────────────────────────────────────────────────────────────────────
  test('a11y R24 T19 path: course text that matches no course still shows exactly one visible course message, the field\'s own', async ({
    page,
  }) => {
    await openAddAssignment(page);
    await typeInto(page, nameField(page), `A11Y Assignment ${RUN}`);
    const course = courseField(page);
    await typeInto(page, course, 'GER9999');
    await page.keyboard.press('Tab');
    await expect(course).not.toBeFocused();
    await expect(page.locator('.react-autosuggest__suggestions-list')).toHaveCount(0);
    await chooseRadio(page, 'vocab list');
    await chooseRadio(page, 'practice');

    await next(page).click();
    await expect(page.locator('#alertmsg'), 'T19: the warning banner names the course').toContainText(/course/i);
    await h2(page, 'General Info: Step 1 of 5');
    await expect(course, 'T19: the course field is aria-invalid').toHaveAttribute('aria-invalid', 'true');
    await settle(page);

    const messages = await courseMessages(page.locator('form#addAssignment'));
    expect(messages, 'R24: exactly one visible message for the course field (no double message)').toHaveLength(1);
    expect(messages[0], 'it is T19\'s "matches no course" message').toMatch(/matches no course/i);
    expect(await describedByText(course), 'the course field is described by that one message').toBe(messages[0]);
    noPageError();
  });

  test('a11y R24 blank course, then unmatched text: the "required" message gives way to T19\'s, one visible course message', async ({
    page,
  }) => {
    await openAddAssignment(page);
    await typeInto(page, nameField(page), `A11Y Assignment ${RUN}`);
    await chooseRadio(page, 'vocab list');
    await chooseRadio(page, 'practice');
    const course = courseField(page);
    await next(page).click();
    await expect(course).toBeFocused();
    await expectMarkedRequired(page, course, 'Select Course', /Select Course/);

    await page.keyboard.type('GER9999');
    await expect(course).toHaveValue('GER9999');
    await page.keyboard.press('Tab');
    await expect(course).not.toBeFocused();
    await expect(page.locator('.react-autosuggest__suggestions-list')).toHaveCount(0);
    await next(page).click();
    await expect(page.locator('#alertmsg')).toContainText(/course/i);
    await h2(page, 'General Info: Step 1 of 5');
    await expect(course).toHaveAttribute('aria-invalid', 'true');
    await settle(page);

    const messages = await courseMessages(page.locator('form#addAssignment'));
    expect(messages, 'R24: exactly one visible message for the course field (no double message)').toHaveLength(1);
    expect(messages[0], 'the blank-field "required" message is gone; T19\'s message remains').toMatch(/matches no course/i);
    expect(await describedByText(course)).toBe(messages[0]);
    noPageError();
  });
});
