import { test, expect, type Locator, type Page, type Route } from '@playwright/test';
import { WORD_INFO, blockRuleEngine, localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY, WIDTHS, key, type PageState } from '../../../a11y/inventory';
import { NO_RULE_ENGINE, PORTS } from '../../../stack';

// T19 of docs/specs/title-ii-ada/plan.md, "Admin form fields: labels, errors in code, language".
// Written from the spec (requirements.md R17, R18, R21, R24, R25; design.md "Forms", "Language
// (R25)", "Announcer"; decisions D-21, D-25, D-29 B), before the product change.
// - R24: Next on the assignment form's General Info with a course text that matches no course
//   (forms/assignments/index.js:107-137) marks the course field aria-invalid="true", with an
//   aria-describedby that points to visible text about it, and the alert (the #alertmsg banner and
//   the persistent #gc-announcer region) names the step and the field. Once a course is chosen and
//   the form advances, the field is no longer invalid.
// - R18: every visible input, select and textarea on the inventory's admin form states has a label
//   associated in code that shows visible text: label[for] or a wrapping label (el.labels), or
//   aria-labelledby pointing to visible text. A placeholder, title or aria-label alone doesn't count
//   (design.md names no aria-label exception). Radio and checkbox inputs hidden under a styled
//   label (opacity 0) still need the association. One narrow allowance: a DataTable row-select
//   checkbox (T11) whose label text names the item shown in a visible cell of its own row; the row
//   is its visible label.
// - R17: with nothing selected, the disabled-looking Edit link and Delete button on courses,
//   modules and sections carry aria-disabled="true" (or `disabled` on the button), and neither a
//   pointer click nor the keyboard (real Tab to reach, then Enter, and Space on the button) does
//   anything: the URL stays, no dialog opens, no page error.
// - R25: German on the dictionary pages is marked lang="de" on its nearest [lang] ancestor: the
//   word's spelling on its view page (one seeded word per part of speech; exhaustive over the POS
//   the seed has, not random), the noun forms on the view page (the word's GET answered with
//   synthetic forms by page.route, mock only: the seed has none), the add form's Rule Engine
//   paradigm preview (fixtures), the dictionary list's spellings, and the vocab list form's
//   spelling column. The article's GET also gets synthetic forms: without them its view throws.
// - R21: a dictionary bulk-add lookup (Rule Engine fixtures, one word made to fail) announces each
//   row's result through #gc-announcer (body-level, D-29 B): one announcement per row naming the
//   word and the status the row shows, each left in the region for at least a frame (announce()
//   clears, then sets the text on the next frame, so two calls in one frame lose the first).
// Journal items for T19 (moab journal title-ii-ada):
// - S6 review finding 9: the vocab list form keys rows by position, so after Remove by keyboard
//   focus lands on the next word's Remove button and a second Enter deletes it too. After Enter on
//   Remove, exactly one word is gone and focus is neither on <body> nor on a Remove button.
// - D-25 follow-up (R23): the Assignments and Vocab List pages answered with an empty list (GET
//   routed to [], mock only) say "No results", as Dictionary.jsx does, instead of "Loading..."
//   forever.
// S11 review-fix round ("review F<n>" in the titles; .agent/review-title-ii-ada-s11.md): F1 a course
// chosen after a failed Next is no longer marked invalid (R24); F3 each bulk-import row's Import
// result is announced once, failures through the alert region (R21); F4 no visible field error
// without its field (R24); F5 a lookup's announcements end with the page and with a newer lookup
// (R21); F6 a failed list GET on Assignments and Vocab List leaves no "Loading..." (R23).
// Key presses are real where tab order matters (locator.focus() reaches tabindex="-1" elements);
// focus() is used only to put focus on a tabbable starting point. Where a test asserts that nothing
// happened it waits two frames plus a margin first, and asserts no page error. Region and banner
// text is read from its own element: the announcer repeats visible text, so unscoped getByText
// would match twice. Synthetic data only; nothing here saves (the vocab list add states POST an
// empty list to the e2e mock, as the inventory already does).

const ADMIN = INVENTORY.filter((s) => s.app === 'admin');

// The inventory's states that show form fields (plan.md T19 "R18"), in inventory order.
const FORM_STATES = [
  'dictionary-edit',
  'dictionary-add',
  'dictionary-add-noun',
  'dictionary-add-verb',
  'dictionary-add-modifier',
  'dictionary-add-article',
  'dictionary-add-preposition',
  'dictionary-add-pronoun',
  'dictionary-bulk',
  'dictionary-bulk-looked-up',
  'courses-add',
  'courses-edit',
  'modules-add',
  'modules-edit',
  'sections-add',
  'sections-edit',
  'vocablist-config',
  'vocablist-edit',
  'vocablist-add-step-1',
  'vocablist-add-step-2',
  'vocablist-add-step-3',
  'assignments-edit',
  'assignments-add-step-1',
  'assignments-add-step-2',
  'assignments-add-step-3-vocab',
  'assignments-add-step-3-vocab-preview',
  'assignments-add-step-3-passage',
  'assignments-add-step-3-free-form',
  'assignments-add-step-4',
  'assignments-add-step-5',
  'assignments-add-step-5-published',
];

const visible = (l: Locator) => expect(l).toBeVisible();
const h1 = (page: Page, name: string | RegExp) => visible(page.getByRole('heading', { level: 1, name }));
const h2 = (page: Page, name: string | RegExp) => visible(page.getByRole('heading', { level: 2, name }));
const ROWS = 'tr:visible:has(td), .datalist-card:visible';
const dataRow = (page: Page, text: string | RegExp) => page.locator(ROWS).filter({ hasText: text });
const isMock = (url: URL) => url.port === String(PORTS.mock);

let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await localOnly(page);
});

const noPageError = () => expect(pageErrors, `no page error: ${pageErrors.join(' | ')}`).toEqual([]);

// Lets anything pending land: the announcer and React both work on the next frame.
async function settle(page: Page) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await page.waitForTimeout(400);
}

const describeActive = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body) return '<body>';
    const name = (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50);
    return `${a.tagName.toLowerCase()}${a.id ? `#${a.id}` : ''} "${name}"`;
  });

async function openState(page: Page, state: PageState, width: number) {
  await page.setViewportSize({ width, height: 900 });
  if (state.ruleEngine === 'fixtures') await routeRuleEngine(page);
  else await blockRuleEngine(page);
  await page.goto(state.url);
  if (state.setup) await state.setup(page);
  await state.ready(page);
}

// ── Live-region log (as announce.spec.ts), with the frame each text arrived in ────────────────

interface RegionEntry {
  node: number;
  role: string | null;
  text: string;
  frame: number;
}

declare global {
  interface Window {
    __formsRegionLog: RegionEntry[];
  }
}

// Logs every non-empty text `#gc-announcer` and any `.main__announcer` take, from before any page
// script, with a frame counter (a requestAnimationFrame loop registered before the app's own
// callbacks, so a text set in frame N is logged with N).
async function recordRegions(page: Page) {
  await page.addInitScript(() => {
    window.__formsRegionLog = [];
    let frame = 0;
    const tick = () => {
      frame += 1;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    let counter = 0;
    const ids = new WeakMap<Element, number>();
    const last = new WeakMap<Element, string>();
    const scan = () => {
      document.querySelectorAll('#gc-announcer, .main__announcer').forEach((el) => {
        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (!ids.has(el)) {
          counter += 1;
          ids.set(el, counter);
          last.set(el, '');
        }
        if (last.get(el) === text) return;
        last.set(el, text);
        if (text) window.__formsRegionLog.push({ node: ids.get(el)!, role: el.getAttribute('role'), text, frame });
      });
    };
    new MutationObserver(scan).observe(document, { subtree: true, childList: true, characterData: true });
  });
}

const regionLog = (page: Page) => page.evaluate(() => window.__formsRegionLog.slice());

// ── R18: label check ──────────────────────────────────────────────────────────────────────────

// For every visible input, select and textarea (not hidden by aria-hidden, display or
// visibility; an opacity-0 radio or checkbox under its styled label counts as visible), returns a
// description of each one with no label in code that shows visible text.
function unlabelledFields(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image']);

    // Rendered and not visually hidden: has a box, isn't visibility:hidden, and no ancestor clips
    // it to a 1 px box or moves it off-screen (the sr-only patterns: utils.scss .hidden,
    // announcer.js HIDDEN).
    const shown = (el: Element): boolean => {
      for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) {
        if (n.getClientRects().length === 0) return false;
        const cs = getComputedStyle(n);
        if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
        if (cs.opacity === '0' && n === el) return false;
        const r = n.getBoundingClientRect();
        const tiny = r.width <= 1 || r.height <= 1;
        if (tiny && (cs.overflow === 'hidden' || cs.clip !== 'auto' || cs.clipPath !== 'none')) return false;
        if (r.right + window.scrollX <= 0 || r.bottom + window.scrollY <= 0) return false;
      }
      return true;
    };

    // The visible text inside `root`, not counting form controls' own content.
    const visibleText = (root: Element): string => {
      const out: string[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        const parent = t.parentElement;
        if (!parent || !(t.textContent ?? '').trim()) continue;
        if (parent.closest('input, select, textarea, option, [aria-hidden="true"]')) continue;
        if (!shown(parent)) continue;
        const range = document.createRange();
        range.selectNodeContents(t);
        const r = range.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1) continue;
        out.push((t.textContent ?? '').trim());
      }
      return out.join(' ').replace(/\s+/g, ' ').trim();
    };
    const meaningful = (s: string) => /[A-Za-z0-9ÄÖÜäöüß]/.test(s);

    const describe = (el: HTMLElement) => {
      const attrs = ['type', 'name', 'id', 'placeholder', 'aria-label', 'title']
        .map((a) => (el.getAttribute(a) ? `${a}="${el.getAttribute(a)}"` : ''))
        .filter(Boolean)
        .join(' ');
      return `<${el.tagName.toLowerCase()}${attrs ? ` ${attrs}` : ''}>`;
    };

    const fields = Array.from(document.querySelectorAll<HTMLElement>('input, select, textarea')).filter((el) => {
      if (el instanceof HTMLInputElement && SKIP_TYPES.has(el.type)) return false;
      if (el.closest('[aria-hidden="true"]')) return false;
      if (el.getClientRects().length === 0) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.visibility !== 'collapse';
    });

    const problems: string[] = [];
    for (const el of fields) {
      const field = el as HTMLInputElement;
      let ok = false;
      const seen: string[] = [];

      const labelledby = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
      if (labelledby.length) {
        const text = labelledby
          .map((id) => document.getElementById(id))
          .map((ref) => (ref ? visibleText(ref) : ''))
          .join(' ')
          .trim();
        seen.push(`aria-labelledby → "${text}"`);
        if (meaningful(text)) ok = true;
      }

      const labels = Array.from(field.labels ?? []);
      for (const label of labels) {
        const text = visibleText(label);
        seen.push(`label → "${text}"`);
        if (meaningful(text)) ok = true;
      }

      // DataTable row-select allowance: the (visually hidden) label names an item a visible cell
      // of the same row shows.
      if (!ok && (field.type === 'checkbox' || field.type === 'radio')) {
        const row = el.closest('tr');
        const full = labels.map((l) => (l.textContent ?? '').trim()).join(' ');
        if (row && full) {
          const cells = Array.from(row.querySelectorAll('td'))
            .filter((td) => !td.contains(el))
            .map((td) => visibleText(td))
            .filter((t) => meaningful(t));
          if (cells.some((t) => full.includes(t))) ok = true;
        }
      }

      if (!ok) problems.push(`${describe(el)}${seen.length ? ` (${seen.join('; ')})` : ' (no label, no aria-labelledby)'}`);
    }
    return problems;
  });
}

// ── R25: lang check ───────────────────────────────────────────────────────────────────────────

// For each text node under `root` (or each element matched) whose text contains `word` as a whole
// word, the nearest [lang]'s lang. Returns the ones that aren't "de".
function notGermanTextNodes(scope: Locator, word: string): Promise<string[]> {
  return scope.evaluate((root, w) => {
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^\\p{L}])${esc}($|[^\\p{L}])`, 'iu');
    const out: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const text = (t.textContent ?? '').trim();
      if (!re.test(text)) continue;
      const parent = t.parentElement!;
      if (parent.closest('[aria-hidden="true"], script, style')) continue;
      if (parent.getClientRects().length === 0) continue;
      const lang = parent.closest('[lang]')?.getAttribute('lang') ?? '(none)';
      if (lang !== 'de') out.push(`"${text.slice(0, 50)}" in <${parent.tagName.toLowerCase()}> has lang "${lang}"`);
    }
    return out;
  }, word);
}

// Each element's nearest [lang]'s lang, for those that aren't "de".
function notGermanElements(elements: Locator): Promise<string[]> {
  return elements.evaluateAll((els) =>
    els
      .map((el) => ({ text: (el.textContent ?? '').trim(), lang: el.closest('[lang]')?.getAttribute('lang') ?? '(none)' }))
      .filter((e) => e.lang !== 'de')
      .map((e) => `"${e.text.slice(0, 50)}" has lang "${e.lang}"`),
  );
}

// Answers the word's GET (mock only) with synthetic case forms (and any `extra` fields) added to
// its `pos` entries. The seed's words carry none, and the article view (PartOfSpeech/Article.jsx)
// reads `props.singular.length` and capitalizes gender, case, number, person and proximity
// unguarded, so a seeded article without them can't render at all.
async function withForms(
  page: Page,
  spelling: string,
  pos: 'noun' | 'article',
  singular: Record<string, string>,
  plural: Record<string, string>,
  extra: Record<string, string | number> = {},
) {
  await page.route(
    (url) => isMock(url) && /\/word\/spelling$/.test(url.pathname) && url.searchParams.get('spelling') === spelling,
    async (route: Route) => {
      const response = await route.fetch();
      const body = await response.json();
      body[pos] = body[pos].map((w: Record<string, unknown>) => ({ ...w, ...extra, singular, plural }));
      return route.fulfill({ response, json: body });
    },
  );
}

// Opens a word's view page from the dictionary list: a search whose best (fuzzy) match is the word
// itself redirects to it (true for each seeded word used here).
async function openWordView(page: Page, spelling: string) {
  await page.goto('/admin/dictionary');
  await h1(page, 'Dictionary Management');
  const main = page.getByRole('main');
  await main.getByRole('textbox', { name: 'Search dictionary for...' }).fill(spelling);
  await main.getByRole('button', { name: 'Search', exact: true }).click();
  await h1(page, 'View Word');
  await visible(page.getByRole('heading', { level: 2, name: new RegExp(`^${spelling}$`, 'i') }));
}

// ── R17: the disabled-looking Edit link and Delete button ─────────────────────────────────────

async function pick(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await expect(page.getByLabel(label, { exact: true })).toHaveValue(option);
}

// Nothing happened since `url`: same URL, no dialog, no page error.
async function expectInert(page: Page, url: string, what: string) {
  await settle(page);
  expect(page.url(), `R17: ${what}: the URL doesn't change`).toBe(url);
  await expect(page.getByRole('dialog'), `R17: ${what}: no dialog opens`).toHaveCount(0);
  await expect(page.locator('.ReactModal__Content'), `R17: ${what}: no modal opens`).toHaveCount(0);
  noPageError();
}

// Tabs forward from the page h1 until `control` has focus. Returns the presses, or -1.
async function tabTo(page: Page, control: Locator, max = 20): Promise<number> {
  await page.locator('#page-title').focus();
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press('Tab');
    if (await control.evaluate((el) => el === document.activeElement)) return i;
  }
  return -1;
}

async function expectDisabledInert(page: Page, scope: Locator, label: string) {
  const edit = scope.getByRole('link', { name: 'Edit', exact: true }).or(scope.getByRole('button', { name: 'Edit', exact: true }));
  const del = scope.getByRole('button', { name: 'Delete', exact: true });
  await expect(edit, `${label}: one Edit control`).toHaveCount(1);
  await expect(del, `${label}: one Delete control`).toHaveCount(1);
  const url = page.url();

  // State in code.
  const editDisabled = await edit.evaluate((el) =>
    el.getAttribute('aria-disabled') === 'true' || (el instanceof HTMLButtonElement && el.disabled),
  );
  expect(editDisabled, `R17: ${label}: the disabled-looking Edit has aria-disabled="true" (or disabled)`).toBe(true);
  const delDisabled = await del.evaluate((el) =>
    el.getAttribute('aria-disabled') === 'true' || (el as HTMLButtonElement).disabled,
  );
  expect(delDisabled, `R17: ${label}: the disabled-looking Delete has aria-disabled="true" (or disabled)`).toBe(true);

  // Pointer: a real mouse click at each control's centre.
  for (const [name, control] of [['Edit', edit], ['Delete', del]] as const) {
    const box = await control.boundingBox();
    expect(box, `${label}: ${name} has a box to click`).not.toBeNull();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expectInert(page, url, `${label}: clicking the disabled ${name}`);
  }

  // Keyboard: Tab reaches each control that is focusable, then Enter (and Space on the button).
  for (const [name, control, keys] of [
    ['Edit', edit, ['Enter']],
    ['Delete', del, ['Enter', 'Space']],
  ] as const) {
    const focusable = await control.evaluate(
      (el) => (el as HTMLElement).tabIndex >= 0 && !(el instanceof HTMLButtonElement && el.disabled),
    );
    if (!focusable) continue; // a natively disabled button can't be reached or activated at all
    const presses = await tabTo(page, control);
    expect(presses, `R17: ${label}: Tab reaches the disabled ${name} (it stays focusable with aria-disabled)`).toBeGreaterThan(0);
    for (const k of keys) {
      await expect(control, `${label}: ${name} has focus before ${k}`).toBeFocused();
      await page.keyboard.press(k);
      await expectInert(page, url, `${label}: ${k} on the disabled ${name}`);
    }
  }
}

// ── R24 helpers ───────────────────────────────────────────────────────────────────────────────

// The visible text of the elements an aria-describedby names, or a reason it has none.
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
      if (ref.getClientRects().length === 0 || cs.visibility === 'hidden' || r.width <= 1 || r.height <= 1) {
        return `(#${id} isn't visible)`;
      }
      parts.push((ref.textContent ?? '').replace(/\s+/g, ' ').trim());
    }
    return parts.join(' ');
  });
}

// General Info filled so that Next validates natively but raises the "no course" warning: the
// course text matches no course, so no course object is chosen and module and section never
// render. The box is left with Tab, not Escape (Escape opens the full list today: T20).
async function fillGeneralInfoWithNoCourse(page: Page) {
  await page.getByLabel('* Name:').fill('A11Y Assignment invalid');
  const course = page.getByLabel('* Select Course:', { exact: true });
  await course.fill('GER9999');
  await page.keyboard.press('Tab');
  await expect(course).not.toBeFocused();
  await expect(page.locator('.react-autosuggest__suggestions-list')).toHaveCount(0);
  for (const value of ['vocab list', 'practice']) {
    await page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) }).click();
  }
}

// ── S11 review-fix helpers (review F1, F3, F4, F5, F6) ───────────────────────────────────────

// The text of every element an aria-describedby names, visible or not ('' for an id that isn't in
// the document), or '(no aria-describedby)'.
function describedByAny(field: Locator): Promise<string> {
  return field.evaluate((el) => {
    const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    if (!ids.length) return '(no aria-describedby)';
    return ids
      .map((id) => (document.getElementById(id)?.textContent ?? '').replace(/\s+/g, ' ').trim())
      .join(' ');
  });
}

// The visible field-error texts under `scope` (an element whose id ends in "Error", or the element
// holding a "Choose a … from the list" text), and those of them that no field on the page (a
// rendered input, select or textarea) references through aria-describedby, on the error or on an
// ancestor of it.
function fieldErrors(scope: Locator): Promise<{ errors: string[]; orphans: string[] }> {
  return scope.evaluate((root) => {
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return el.getClientRects().length > 0 && cs.visibility !== 'hidden' && r.width > 1 && r.height > 1;
    };
    const found = new Set<Element>();
    root.querySelectorAll('[id$="Error"]').forEach((el) => found.add(el));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (/Choose an? .+ from the list/i.test(t.textContent ?? '') && t.parentElement) found.add(t.parentElement);
    }
    const errors = Array.from(found).filter(shown);
    const referenced = new Set<string>();
    document.querySelectorAll('input, select, textarea').forEach((f) => {
      if (f.getClientRects().length === 0) return;
      (f.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).forEach((id) => referenced.add(id));
    });
    const describe = (el: Element) => `${el.id ? `#${el.id}` : `<${el.tagName.toLowerCase()}>`}: "${(el.textContent ?? '').replace(/\s+/g, ' ').trim()}"`;
    const orphans = errors.filter((el) => {
      for (let n: Element | null = el; n; n = n.parentElement) if (n.id && referenced.has(n.id)) return false;
      return true;
    });
    return { errors: errors.map(describe), orphans: orphans.map(describe) };
  });
}

// `word` as a whole word in `text`.
const namesWord = (text: string, word: string) =>
  new RegExp(`(^|[^\\p{L}\\p{N}])${word}($|[^\\p{L}\\p{N}])`, 'u').test(text);

const RULE_ENGINE_URL = new RegExp('^' + NO_RULE_ENGINE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const CORS = { 'access-control-allow-origin': '*' };

// A word-info answer that makes the bulk page detect a noun (synthetic).
const nounInfo = (q: string) => ({ spelling: q, tokens: [{ text: q, lemma: q, pos: 'Noun', features: { Gender: 'Neuter' } }] });

const fmtLog = (log: RegionEntry[]) => JSON.stringify(log.map((e) => `${e.role}@${e.frame}: ${e.text}`));

// ── Tests ─────────────────────────────────────────────────────────────────────────────────────

test.describe('a11y forms (admin)', () => {
  // R24 ──────────────────────────────────────────────────────────────────────────────────────
  test('a11y R24 Next on General Info with no course: the course field is aria-invalid with a visible description; the alert names the step and field', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await recordRegions(page);
    await page.goto('/admin/assignments/add');
    await h2(page, 'General Info: Step 1 of 5');
    await fillGeneralInfoWithNoCourse(page);
    const course = page.getByLabel('* Select Course:', { exact: true });
    await expect(course, 'R24: the course field is not invalid before any submit').not.toHaveAttribute('aria-invalid', 'true');

    await page.getByRole('button', { name: 'Next', exact: true }).click();
    const banner = page.locator('#alertmsg');
    await expect(banner, 'the warning banner shows').toContainText(/course/i);
    await h2(page, 'General Info: Step 1 of 5');

    await expect(course, 'R24: the invalid course field has aria-invalid="true"').toHaveAttribute('aria-invalid', 'true');
    const described = await describedByText(course);
    expect(described, 'R24: the course field\'s aria-describedby points to visible text about the course').toMatch(/course/i);

    const bannerText = (await banner.innerText()).replace(/\s+/g, ' ');
    expect(bannerText, 'R24: the alert names the step (General Info, step 1)').toMatch(/General Info|Step 1\b/i);
    expect(bannerText, 'R24: the alert names the field (course)').toMatch(/course/i);
    await settle(page);
    const announced = (await regionLog(page)).map((e) => e.text);
    expect(
      announced.filter((t) => /General Info|Step 1\b/i.test(t) && /course/i.test(t)),
      `R24/R21: #gc-announcer announces the step and the field. Region texts: ${JSON.stringify(announced)}`,
    ).toHaveLength(1);
    noPageError();
  });

  test('a11y R24 once a course is chosen and the form advances, the course field is no longer aria-invalid', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await page.goto('/admin/assignments/add');
    await h2(page, 'General Info: Step 1 of 5');
    await fillGeneralInfoWithNoCourse(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('#alertmsg')).toContainText(/course/i);
    const course = page.getByLabel('* Select Course:', { exact: true });
    await expect(course, 'R24: precondition: the course field is invalid').toHaveAttribute('aria-invalid', 'true');

    await course.fill('');
    await pick(page, '* Select Course:', 'GER2340');
    await pick(page, '* Select Module:', 'Module 1: Nouns');
    await pick(page, '* Select Section:', 'T600');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await h2(page, 'Directions: Step 2 of 5');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await h2(page, 'General Info: Step 1 of 5');
    await expect(course).toHaveValue('GER2340');
    await expect(course, 'R24: a corrected field is no longer aria-invalid="true"').not.toHaveAttribute('aria-invalid', 'true');
    noPageError();
  });

  // R18 ──────────────────────────────────────────────────────────────────────────────────────
  for (const name of FORM_STATES) {
    const state = ADMIN.find((s) => s.name === name);
    for (const width of WIDTHS) {
      test(`a11y R18 every field has a visible label in code: ${state ? key(state, width) : `admin/${name}@${width}`}`, async ({
        page,
      }) => {
        expect(state, `inventory state admin/${name} exists`).toBeDefined();
        await openState(page, state!, width);
        const problems = await unlabelledFields(page);
        expect(problems, `R18: fields without a visible label associated in code on ${key(state!, width)}`).toEqual([]);
        noPageError();
      });
    }
  }

  test('a11y R18 the vocab list form\'s Bulk Add textarea has a visible label in code', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await page.goto('/admin/vocablist');
    await h1(page, 'Vocab List Management');
    await dataRow(page, /Komplexe Sätze Vocab/).getByRole('button', { name: 'Edit row: Komplexe Sätze Vocab' }).click();
    await h2(page, 'Vocab List: Komplexe Sätze Vocab');
    await page.getByRole('button', { name: 'Bulk Add', exact: true }).click();
    await visible(page.locator('.bulk-vocab__panel textarea'));
    const problems = await unlabelledFields(page);
    expect(problems, 'R18: fields without a visible label associated in code (vocab list form, Bulk Add open)').toEqual([]);
    noPageError();
  });

  // R17 ──────────────────────────────────────────────────────────────────────────────────────
  test('a11y R17 courses: with no course selected, Edit and Delete are aria-disabled and inert to pointer and keyboard', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await page.goto('/admin/courses');
    await h1(page, 'Course Management');
    await visible(page.getByLabel('Select Course:', { exact: true }));
    await expectDisabledInert(page, page.locator('.courses__btn-group'), 'courses');
  });

  test('a11y R17 modules: with a course but no module selected, Edit and Delete are aria-disabled and inert to pointer and keyboard', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await page.goto('/admin/modules');
    await h1(page, 'Module Management');
    await pick(page, 'Select Course:', 'GER2340');
    await visible(page.getByLabel('Select Module:', { exact: true }));
    await expectDisabledInert(page, page.locator('.courses__btn-group'), 'modules');
  });

  test('a11y R17 sections: with a course but no section selected, Edit and Delete are aria-disabled and inert to pointer and keyboard', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await page.goto('/admin/sections');
    await h1(page, 'Section Management');
    await pick(page, 'Select Course:', 'GER2340');
    await visible(page.getByLabel('Select Section:', { exact: true }));
    await expectDisabledInert(page, page.locator('.courses__btn-group'), 'sections');
  });

  // R25 ──────────────────────────────────────────────────────────────────────────────────────
  // One seeded word per part of speech the seed has (apps/admin/mock-backend/seed.js).
  for (const [pos, spelling] of [
    ['noun', 'Hund'],
    ['verb', 'erklären'],
    ['modifier', 'heute'],
    ['article', 'der'],
  ] as const) {
    test(`a11y R25 dictionary view of the ${pos} "${spelling}": every rendering of the spelling is lang="de"`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await blockRuleEngine(page);
      if (pos === 'article') {
        await withForms(
          page,
          'der',
          'article',
          { nominative: 'der', accusative: 'den', dative: 'dem', genitive: 'des' },
          { nominative: 'die', accusative: 'die', dative: 'den', genitive: 'der' },
          {
            gender: 'masculine',
            grammaticalcase: 'nominative',
            interrogative: '0',
            number: 'singular',
            person: 'third',
            proximity: 'none',
            definite: 1,
            negative: 0,
          },
        );
      }
      await openWordView(page, spelling);
      const main = page.getByRole('main');
      const wrong = await notGermanTextNodes(main, spelling);
      expect(wrong, `R25: text showing "${spelling}" on its view page whose nearest [lang] isn't de`).toEqual([]);
      noPageError();
    });
  }

  test('a11y R25 dictionary view of a noun with forms: the spelling and every case form are lang="de"', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await withForms(
      page,
      'Hund',
      'noun',
      { nominative: 'der Hund', accusative: 'den Hund', dative: 'dem Hund', genitive: 'des Hundes' },
      { nominative: 'die Hunde', accusative: 'die Hunde', dative: 'den Hunden', genitive: 'der Hunde' },
    );
    await openWordView(page, 'Hund');
    const main = page.getByRole('main');
    await visible(main.getByRole('heading', { name: 'Case Singular:' }));
    await visible(main.getByRole('heading', { name: 'Case Plural:' }));

    // The two case tables (rows headed Nominative … Genitive). Their cells show the forms; the
    // view's Edit link builder (PartOfSpeech/Noun.jsx pluralityObj) strips the articles from the
    // same objects during render, so only the noun part is matched here.
    const forms = main
      .locator('table.datalist')
      .filter({ has: page.getByRole('rowheader', { name: 'Nominative' }) })
      .locator('td');
    await expect(forms, 'the eight case forms render').toHaveCount(8);
    await expect(forms.filter({ hasText: /Hundes$/ })).toHaveCount(1);
    expect(await notGermanElements(forms), 'R25: noun case forms whose nearest [lang] isn\'t de').toEqual([]);
    expect(await notGermanTextNodes(main, 'Hund'), 'R25: text showing "Hund" whose nearest [lang] isn\'t de').toEqual([]);
    noPageError();
  });

  for (const [pos, spelling, table] of [
    ['Noun', 'Hund', 'Declension'],
    ['Verb', 'lesen', 'Conjugation'],
  ] as const) {
    test(`a11y R25 dictionary add: the Rule Engine ${table.toLowerCase()} preview for "${spelling}" is lang="de"`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const calls = await routeRuleEngine(page);
      await page.goto('/admin/dictionary/add');
      await h1(page, 'Add Word');
      await page.getByLabel('* Word:').fill(spelling);
      await page.getByRole('button', { name: 'Look Up', exact: true }).click();
      await expect.poll(() => calls.filter((c) => c.path === 'paradigm').length, { message: 'the paradigm lookup ran' }).toBe(1);
      await page.locator('label.radio-label', { hasText: new RegExp(`^${pos}$`) }).click();
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      const preview = page.locator('.admin-paradigm');
      await visible(preview.getByText(new RegExp(`^${table} — `)));

      const formCells = preview.locator('td:not(.admin-paradigm__label)');
      expect(await formCells.count(), 'the preview shows forms').toBeGreaterThan(3);
      expect(await notGermanElements(formCells.filter({ hasText: /\S/ })), `R25: ${table.toLowerCase()} forms whose nearest [lang] isn't de`).toEqual([]);
      expect(await notGermanTextNodes(preview, spelling), `R25: the previewed lemma "${spelling}" is lang de`).toEqual([]);
      noPageError();
    });
  }

  test('a11y R25 the dictionary list\'s spellings are lang="de"', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await page.goto('/admin/dictionary');
    await h1(page, 'Dictionary Management');
    const links = page.locator('.wordlist__container a');
    await visible(links.filter({ hasText: /^Hund$/ }));
    expect(await links.count()).toBeGreaterThan(5);
    expect(await notGermanElements(links), 'R25: dictionary list spellings whose nearest [lang] isn\'t de').toEqual([]);
    noPageError();
  });

  for (const width of WIDTHS) {
    test(`a11y R25 the vocab list form's spelling column is lang="de" @${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await blockRuleEngine(page);
      await page.goto('/admin/vocablist');
      await h1(page, 'Vocab List Management');
      await dataRow(page, /Komplexe Sätze Vocab/).getByRole('button', { name: 'Edit row: Komplexe Sätze Vocab' }).click();
      await h2(page, 'Vocab List: Komplexe Sätze Vocab');
      const panel = page.getByRole('tabpanel', { name: 'Noun' });
      await visible(dataRow(page, /Professorin/));
      // The spelling column: desktop table cells (not the action cells) or the mobile cards' values.
      const cells = panel.locator('tr:visible td.datatable__cell:not(.datatable__addon-container), .datalist-card:visible dd');
      expect(await cells.count(), 'the noun list shows spellings').toBeGreaterThan(1);
      await expect(cells.filter({ hasText: /^Professorin$/ })).toHaveCount(1);
      expect(await notGermanElements(cells), 'R25: vocab list spellings whose nearest [lang] isn\'t de').toEqual([]);
      noPageError();
    });
  }

  // R21 ──────────────────────────────────────────────────────────────────────────────────────
  // D-41 A (S11 review X5): a failed lookup is an error, so it goes to the alert region, not #gc-announcer.
  test('a11y R21 a dictionary bulk-add lookup announces each row\'s result once: Ready rows through #gc-announcer, failed rows through the alert region', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    // Quarkel's word-info fails (synthetic), so one row ends "Analysis failed".
    await routeRuleEngine(page, {
      'word-info': (q) => (q === 'Quarkel' ? { status: 500, json: { detail: 'synthetic failure' } } : { json: WORD_INFO[q] ?? { spelling: q, tokens: [] } }),
    });
    await recordRegions(page);
    await page.goto('/admin/dictionary/bulk');
    await h1(page, 'Bulk Import Words');
    await page.getByLabel('Words (one per line):').fill('Hund\nlesen\nQuarkel');
    await settle(page);
    const before = (await regionLog(page)).length;
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();

    const rows = ['Hund', 'lesen', 'Quarkel'];
    const status: Record<string, string> = {};
    for (const word of rows) {
      const row = page.locator('tr').filter({ has: page.locator('td', { hasText: new RegExp(`^${word}$`) }) });
      const last = row.locator('td').last();
      await expect(last, `${word}: the row has a final status`).toHaveText(/^(Ready|Analysis failed)$/);
      status[word] = (await last.innerText()).trim();
    }
    expect(status.Quarkel, 'precondition: the failing word shows the failure').toBe('Analysis failed');
    await settle(page);

    const log = (await regionLog(page)).slice(before);
    const regionTexts = JSON.stringify(log.map((e) => `${e.role}@${e.frame}: ${e.text}`));
    for (const word of rows) {
      const re = new RegExp(`(^|[^\\p{L}])${word}($|[^\\p{L}])`, 'u');
      const failed = status[word] === 'Analysis failed';
      const role = failed ? 'alert' : 'status';
      const region = failed ? 'the alert region' : '#gc-announcer';
      const mentions = (r: string) => log.filter((e) => e.role === r && re.test(e.text) && e.text.toLowerCase().includes(status[word].toLowerCase()));
      const hits = mentions(role);
      expect(hits, `R21: ${region} announces "${word}" with its result "${status[word]}" exactly once. Region texts: ${regionTexts}`).toHaveLength(1);
      if (failed) {
        expect(mentions('status'), `R21 (D-41 A): the failed "${word}" is not also announced through #gc-announcer. Region texts: ${regionTexts}`).toEqual([]);
      }
      const next = log.find((e) => e.node === hits[0].node && log.indexOf(e) > log.indexOf(hits[0]));
      expect(
        !next || next.frame > hits[0].frame,
        `R21: the announcement for "${word}" stays in the region for at least a frame (it was replaced in the same frame by "${next?.text}")`,
      ).toBe(true);
    }
    noPageError();
  });

  // Journal: S6 review finding 9 ────────────────────────────────────────────────────────────
  test('a11y R12 vocab list form: Remove by keyboard removes exactly one word and focus does not land on another Remove button', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await page.goto('/admin/vocablist');
    await h1(page, 'Vocab List Management');
    await dataRow(page, /Komplexe Sätze Vocab/).getByRole('button', { name: 'Edit row: Komplexe Sätze Vocab' }).click();
    await h2(page, 'Vocab List: Komplexe Sätze Vocab');
    const panel = page.getByRole('tabpanel', { name: 'Noun' });
    const removes = panel.getByRole('button', { name: /^Remove row: / });
    await expect(removes.first()).toBeVisible();
    const before = await removes.evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? '').replace(/^Remove row: /, '')));
    expect(before.length, 'the noun list has several words').toBeGreaterThan(2);
    const [first, ...rest] = before;

    await removes.first().focus();
    await expect(removes.first()).toBeFocused();
    await page.keyboard.press('Enter');
    await settle(page);

    const after = await removes.evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? '').replace(/^Remove row: /, '')));
    expect(after, `exactly one word (${first}) is removed`).toEqual(rest);
    const active = await describeActive(page);
    const onRemove = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return 'body';
      const name = a.getAttribute('aria-label') || a.textContent || '';
      return /^\s*Remove\b/.test(name) ? 'remove' : 'other';
    });
    expect(onRemove, `focus after Remove is not on <body> (focus: ${active})`).not.toBe('body');
    expect(onRemove, `focus after Remove is not on another word's Remove button, where a second Enter would delete it (focus: ${active})`).toBe('other');
    expect(
      await page.getByRole('main').evaluate((m) => m.contains(document.activeElement)),
      `focus after Remove stays in main (focus: ${active})`,
    ).toBe(true);
    noPageError();
  });

  // Journal: D-25 follow-up (R23) ────────────────────────────────────────────────────────────
  for (const [page_, path, title] of [
    ['Assignments', '/assignment-admin', 'Assignment Management'],
    ['Vocab List', '/vocab', 'Vocab List Management'],
  ] as const) {
    test(`a11y R23 the ${page_} page with an empty list says "No results", not "Loading..."`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await blockRuleEngine(page);
      const listUrl = (url: URL) => isMock(url) && url.pathname.endsWith(path);
      await page.route(listUrl, (route) =>
        route.request().method() === 'GET'
          ? route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' })
          : route.fallback(),
      );
      const answered = page.waitForResponse((r) => listUrl(new URL(r.url())) && r.request().method() === 'GET');
      await page.goto(page_ === 'Assignments' ? '/admin/assignments' : '/admin/vocablist');
      await h1(page, title);
      await answered;
      await settle(page);
      const main = page.getByRole('main');
      await expect(main.getByText(/No results/i), 'R23: the empty list says "No results"').toBeVisible();
      await expect(main.getByText(/Loading/i), 'R23: no endless "Loading..."').toHaveCount(0);
      await expect(main.locator('.loader:visible'), 'R23: no spinner').toHaveCount(0);
      noPageError();
    });
  }

  // ── S11 review-fix round (.agent/review-title-ii-ada-s11.md) ─────────────────────────────────
  // R24, review F1: the second R24 test goes Next → Back, which resets the marks on the way. Here
  // the user fixes the course and stays on the step.
  test('a11y R24 review F1: after a failed Next, choosing a real course without pressing Next again clears aria-invalid and the "matches no course" description', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await page.goto('/admin/assignments/add');
    await h2(page, 'General Info: Step 1 of 5');
    await fillGeneralInfoWithNoCourse(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('#alertmsg')).toContainText(/course/i);
    const course = page.getByLabel('* Select Course:', { exact: true });
    await expect(course, 'R24: precondition: the course field is invalid').toHaveAttribute('aria-invalid', 'true');
    expect(await describedByAny(course), 'precondition: the course field is described by the "matches no course" message').toMatch(
      /matches no course/i,
    );

    await course.fill('');
    await pick(page, '* Select Course:', 'GER2340');
    // The course object is chosen (its modules render), and the form is still on step 1.
    await visible(page.getByLabel('* Select Module:', { exact: true }));
    await h2(page, 'General Info: Step 1 of 5');
    await settle(page);

    await expect(course, 'R24: a course chosen from the list is no longer aria-invalid="true"').not.toHaveAttribute('aria-invalid', 'true');
    expect(
      await describedByAny(course),
      'R24: the corrected course field is no longer described by "The text entered matches no course"',
    ).not.toMatch(/matches no course/i);
    noPageError();
  });

  // Review F4 (R24, Low): module and section errors render although their fields don't.
  test('a11y R24 review F4: with no course chosen, every visible field error on General Info is referenced by a field on the page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await blockRuleEngine(page);
    await page.goto('/admin/assignments/add');
    await h2(page, 'General Info: Step 1 of 5');
    await fillGeneralInfoWithNoCourse(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('#alertmsg')).toContainText(/course/i);
    await h2(page, 'General Info: Step 1 of 5');
    await expect(page.getByLabel('* Select Course:', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('* Select Module:', { exact: true }), 'precondition: no module field without a course').toHaveCount(0);
    await expect(page.getByLabel('* Select Section:', { exact: true }), 'precondition: no section field without a course').toHaveCount(0);
    await settle(page);

    const { errors, orphans } = await fieldErrors(page.getByRole('main'));
    expect(errors.length, `the course error is found (errors: ${JSON.stringify(errors)})`).toBeGreaterThan(0);
    expect(orphans, 'R24: visible field errors that no field on the page references (their field is not rendered)').toEqual([]);
    noPageError();
  });

  // R21 "a bulk-import row", review F3: the Import step's row results. Writes go to the e2e mock
  // (scratch data); the words carry a per-run suffix so a reused mock doesn't already hold them.
  test('a11y R21 review F3: a dictionary bulk import announces each row\'s result once: added rows through #gc-announcer, a failed row through the alert region', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const run = Date.now().toString(36).slice(-5);
    const [okA, bad, okB] = [`Zz${run}a`, `Zz${run}x`, `Zz${run}b`];
    const words = [okA, bad, okB];
    await routeRuleEngine(page, { 'word-info': (q) => ({ json: nounInfo(q) }) });
    // The failing word's POST answers 500 (mock only; synthetic message that names no word).
    const posted: string[] = [];
    await page.route(
      (url) => isMock(url) && /\/word\/noun$/.test(url.pathname),
      (route) => {
        const req = route.request();
        if (req.method() !== 'POST') return route.fallback();
        const spelling = (req.postDataJSON() as { spelling: string }).spelling;
        posted.push(spelling);
        if (spelling !== bad) return route.fallback();
        return route.fulfill({ status: 500, headers: CORS, contentType: 'application/json', body: JSON.stringify({ MSG: 'Synthetic error' }) });
      },
    );
    await recordRegions(page);
    await page.goto('/admin/dictionary/bulk');
    await h1(page, 'Bulk Import Words');
    await page.getByLabel('Words (one per line):').fill(words.join('\n'));
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
    const statuses = page.locator('td.bulk-import__status');
    await expect(statuses).toHaveText(['Ready', 'Ready', 'Ready']);
    // Sync: the lookup's own row announcements (already shipped) have all landed.
    await expect
      .poll(async () => {
        const texts = (await regionLog(page)).map((e) => e.text);
        return words.filter((w) => texts.some((t) => namesWord(t, w) && /Ready/.test(t)));
      }, { message: 'the lookup announced every row' })
      .toEqual(words);
    await settle(page);
    const before = (await regionLog(page)).length;

    await page.getByRole('button', { name: 'Import 3 Words', exact: true }).click();
    await expect(statuses).toHaveText([/Added/, /Synthetic error/, /Added/]);
    await visible(page.locator('p', { hasText: 'Import complete.' }));
    expect(posted, 'each row was POSTed once, the failing one answered 500').toEqual(words);
    const shown = await statuses.allInnerTexts();
    // The row's status without its leading ✓/✗ glyph ("Added", "Synthetic error").
    const core = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase();
    const expected = { [okA]: ['status'], [bad]: ['alert'], [okB]: ['status'] };
    const summarize = (log: RegionEntry[]) =>
      Object.fromEntries(
        words.map((w, i) => [w, log.filter((e) => namesWord(e.text, w) && e.text.toLowerCase().includes(core(shown[i]))).map((e) => e.role)]),
      );

    await expect
      .poll(async () => summarize((await regionLog(page)).slice(before)), {
        message: `R21: each imported row's result ("<word>" with its status ${JSON.stringify(shown)}) reaches the region by role (status = #gc-announcer, alert = the assertive region)`,
        timeout: 10_000,
      })
      .toEqual(expected);
    // Absence over time: no duplicate arrives once every row has been announced (rows are spaced
    // ANNOUNCE_GAP_MS = 150 ms apart; 1 s covers several more).
    await page.waitForTimeout(1000);
    const log = (await regionLog(page)).slice(before);
    expect(summarize(log), `R21: each imported row is announced exactly once, in the right region. Region texts after Import: ${fmtLog(log)}`).toEqual(
      expected,
    );
    noPageError();
  });

  // Review F5 (a): the lookup resolves after the user left the page.
  test('a11y R21 review F5a: leaving Bulk Add during a lookup: none of that lookup\'s rows is announced afterwards', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const held: Route[] = [];
    await page.route(RULE_ENGINE_URL, (route) => {
      held.push(route);
    });
    await recordRegions(page);
    await page.goto('/admin/dictionary/bulk');
    await h1(page, 'Bulk Import Words');
    const words = ['Zzlefta', 'Zzleftb'];
    await page.getByLabel('Words (one per line):').fill(words.join('\n'));
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
    await expect.poll(() => held.length, { message: 'word-info and paradigm for both words are held' }).toBe(4);
    await expect(page.locator('td.bulk-import__status')).toHaveText(['Analyzing…', 'Analyzing…']);

    await page.getByRole('link', { name: /Back to Dictionary/ }).click();
    await h1(page, 'Dictionary Management');
    for (const route of held) {
      const url = new URL(route.request().url());
      const q = url.searchParams.get('spelling') ?? '';
      const json = url.pathname === '/word-info' ? nounInfo(q) : { type: 'unsupported' };
      await route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(json) });
    }
    await settle(page);
    // Absence over time: two rows would be announced within 2 × 150 ms of the lookup resolving.
    await page.waitForTimeout(1000);
    await h1(page, 'Dictionary Management');
    const log = await regionLog(page);
    expect(
      log.filter((e) => words.some((w) => namesWord(e.text, w))).map((e) => e.text),
      `R21: a Bulk Add row is announced after leaving the page. Region texts: ${fmtLog(log)}`,
    ).toEqual([]);
    noPageError();
  });

  // Review F5 (b): a second Analyze while the first batch is still being announced.
  test('a11y R21 review F5b: a second Analyze while the first batch is being announced: no first-batch word is announced after the second table shows', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await routeRuleEngine(page);
    await recordRegions(page);
    await page.goto('/admin/dictionary/bulk');
    await h1(page, 'Bulk Import Words');
    const first = Array.from({ length: 20 }, (_, i) => `Zzalt${String.fromCharCode(97 + i)}`);
    const textarea = page.getByLabel('Words (one per line):');
    await textarea.fill(first.join('\n'));
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
    const statuses = page.locator('td.bulk-import__status');
    await expect(statuses).toHaveText(first.map(() => 'Ready'));

    await textarea.fill('Hund');
    const beforeSecond = await regionLog(page);
    expect(
      beforeSecond.some((e) => namesWord(e.text, first[first.length - 1])),
      'precondition: the first batch is still being announced when the second Analyze starts',
    ).toBe(false);
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
    await expect(statuses).toHaveText(['Ready']);
    await expect(page.locator('td', { hasText: /^Hund$/ })).toHaveCount(1);
    const mark = (await regionLog(page)).length;
    // Absence over time: the first batch's queue (20 rows × 150 ms ≈ 3 s) would have drained.
    await page.waitForTimeout(3500);
    const log = await regionLog(page);
    const stale = log.slice(mark).filter((e) => first.some((w) => namesWord(e.text, w)));
    expect(
      stale.map((e) => e.text),
      `R21: first-batch rows announced after the second lookup's table shows. Region texts since: ${fmtLog(log.slice(mark))}`,
    ).toEqual([]);
    expect(
      log.slice(beforeSecond.length).filter((e) => namesWord(e.text, 'Hund') && /Ready/.test(e.text)),
      `R21: the second lookup's row is announced once. Region texts: ${fmtLog(log.slice(beforeSecond.length))}`,
    ).toHaveLength(1);
    noPageError();
  });

  // R23, review F6: a failed list GET (not an empty one) leaves no endless "Loading...".
  for (const [page_, path, title] of [
    ['Assignments', '/assignment-admin', 'Assignment Management'],
    ['Vocab List', '/vocab', 'Vocab List Management'],
  ] as const) {
    test(`a11y R23 review F6: the ${page_} page whose list GET fails shows the error banner and no endless "Loading..."`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await blockRuleEngine(page);
      const listUrl = (url: URL) => isMock(url) && url.pathname.endsWith(path);
      await page.route(listUrl, (route) =>
        route.request().method() === 'GET'
          ? route.fulfill({ status: 500, contentType: 'application/json', headers: CORS, body: '{}' })
          : route.fallback(),
      );
      const answered = page.waitForResponse((r) => listUrl(new URL(r.url())) && r.request().method() === 'GET');
      await page.goto(page_ === 'Assignments' ? '/admin/assignments' : '/admin/vocablist');
      await h1(page, title);
      expect((await answered).status(), 'precondition: the list GET answered 500').toBe(500);
      const banner = page.locator('#alertmsg');
      await expect(banner, 'R23: the error banner shows').toBeVisible();
      await expect(banner).toHaveText(/\S/);
      await settle(page);
      const main = page.getByRole('main');
      await expect(main.getByText(/Loading/i), 'R23: no endless "Loading..." after the list request failed').toHaveCount(0);
      await expect(main.locator('.loader:visible'), 'R23: no spinner after the list request failed').toHaveCount(0);
      await expect(banner, 'R23: the banner is still shown').toBeVisible();
      noPageError();
    });
  }
});
