import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';
import { URLS } from '../../../stack';

// Regression specs for the S6 review of docs/specs/title-ii-ada (T10 focus rings and selected
// marks, T11 DataTable), from .agent/review-title-ii-ada-s6.md "## Findings", admin side:
// - Finding 1, R14: every focus ring has >= 3:1 against the surface it sits on. The list pages'
//   header "Add …" button draws a $blue-40 ring on the $black-60 header (1.12:1).
// - Finding 2, R14: the DataTable's sort buttons, header checkbox (when a caller renders one) and
//   row controls show a ring at least 2 CSS px thick (dataTable.scss draws 0.1rem).
// - Finding 3, R14 with design.md "Colour pair table" (focus ring: `2px solid $blue-40` + `2px`
//   offset): a ring drawn without that offset touches the control's own focus fill, so it needs
//   3:1 against that fill too.
// - Finding 4, R27 (design.md: selected filter = fill + 2px `$black-60` border + check icon): a
//   focused selected filter differs from a focused unselected one by more than colour.
// - Finding 10, R12 (design.md "Focus successor table", admin row delete): a delete confirmed more
//   than 30 s after its dialog opened still moves focus to the next row's first control.
// Finding 9 (vocab list form keys, VocabList.jsx) is T19's and out of scope here.
// The skip link is left out of the ring walks: the review dropped it (its indicator is the link
// appearing), and R15/T13 own it.
// Focus moves by the real Tab key wherever the finding is about the keyboard ring (a scripted
// focus() can reach elements Tab never does, and may not match :focus-visible).
// Data: the e2e mock's seed (apps/admin/mock-backend/seed.js). Finding 10 adds two vocab lists
// named "A11Y S6 …" to the e2e mock only and deletes one. Synthetic data only.

const RUN = Date.now().toString(36).slice(-6).toUpperCase();
const visible = (l: Locator) => expect(l).toBeVisible();
const h1 = (page: Page, name: string) => visible(page.getByRole('heading', { level: 1, name }));
const h2 = (page: Page, name: string) => visible(page.getByRole('heading', { level: 2, name }));
const ROWS = 'tr:visible:has(td), .datalist-card:visible';
const rows = (page: Page) => page.locator(ROWS);
const dataRow = (page: Page, text: string | RegExp) => rows(page).filter({ hasText: text });
const SKIP_LINK = 'Skip to main content';

// The four list pages whose header carries the primary "Add …" action.
const LIST_PAGES = [
  { url: '/admin/vocablist', h1: 'Vocab List Management' },
  { url: '/admin/assignments', h1: 'Assignment Management' },
  { url: '/admin/courses', h1: 'Course Management' },
  { url: '/admin/dictionary', h1: 'Dictionary Management' },
];

test.use({ viewport: { width: 1280, height: 900 } });

test.beforeEach(async ({ page }) => {
  await localOnly(page);
  await blockRuleEngine(page);
});

// What the focused element's ring looks like, read in the page. The ring is the outline when one
// is drawn, else the outermost opaque, non-inset box-shadow layer. A visually hidden radio or
// checkbox draws its ring on its label's ::before. `gap` is the space between the control's edge
// and the ring (outline-offset, or the spread of the shadow layers inside the outermost one);
// `surface` is the nearest opaque background behind the control; `fill` the control's own.
interface Ring {
  desc: string;
  name: string;
  ring: string | null;
  width: number;
  gap: number;
  fill: string;
  surface: string;
  ringVsSurface: number | null;
  ringVsFill: number | null;
  raw: string;
}

async function readRing(): Promise<Ring | null> {
  const parse = (s: string) => (s.match(/[\d.]+/g) || []).map(Number);
  const opaque = (s: string) => {
    const v = parse(s);
    return v.length >= 3 && (v[3] === undefined || v[3] >= 0.99);
  };
  const lum = (s: string) => {
    const [r, g, b] = parse(s).slice(0, 3).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const x = lum(a);
    const y = lum(b);
    return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100;
  };

  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body || el === document.documentElement) return null;
  const name = ((el.getAttribute('aria-label') || el.textContent || '') as string).replace(/\s+/g, ' ').trim();
  const desc = `${el.tagName.toLowerCase()} "${name.slice(0, 40)}"`;

  let target: Element = el;
  let pseudo: string | null = null;
  if (el.matches('input[type=radio], input[type=checkbox]') && el.id) {
    const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (label) {
      target = label;
      pseudo = '::before';
    }
  }
  // Read the settled ring, not a frame of its transition (or of the control's fill changing).
  const settle = Promise.all(
    [el, target].flatMap((t) => t.getAnimations({ subtree: true })).map((a) => a.finished.catch(() => undefined)),
  );
  await Promise.race([settle, new Promise((resolve) => setTimeout(resolve, 2_000))]);
  const cs = getComputedStyle(target, pseudo);

  let ring: string | null = null;
  let width = 0;
  let gap = 0;
  if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) {
    ring = cs.outlineColor;
    width = parseFloat(cs.outlineWidth);
    gap = parseFloat(cs.outlineOffset) || 0;
  } else if (cs.boxShadow && cs.boxShadow !== 'none') {
    const layers = cs.boxShadow
      .split(/,(?![^(]*\))/)
      .map((s) => s.trim())
      .filter((s) => !/\binset\b/.test(s))
      .map((s) => {
        const colour = (s.match(/rgba?\([^)]*\)/) || [''])[0];
        const [x = 0, y = 0, blur = 0, spread = 0] = (s.replace(colour, '').match(/-?[\d.]+px/g) || []).map((v) => parseFloat(v));
        // How far the layer reaches past the control's edge: its spread, plus its offset when the
        // ring is drawn side by side (a grouped input and button ring three sides each).
        return { colour, blur, extent: spread + Math.max(Math.abs(x), Math.abs(y)) };
      })
      .filter((l) => l.colour && opaque(l.colour) && l.blur === 0 && l.extent > 0)
      .sort((a, b) => a.extent - b.extent);
    if (layers.length) {
      const outer = layers[layers.length - 1];
      ring = outer.colour;
      // A narrower layer under the outermost one is a gap between the control and the ring.
      gap = Math.max(0, ...layers.filter((l) => l.extent < outer.extent).map((l) => l.extent));
      width = outer.extent - gap;
    }
  }

  let surface = 'rgb(255, 255, 255)';
  for (let p: Element | null = pseudo ? target : target.parentElement; p; p = p.parentElement) {
    const bg = getComputedStyle(p).backgroundColor;
    if (opaque(bg)) {
      surface = bg;
      break;
    }
  }
  const fill = cs.backgroundColor;
  return {
    desc,
    name,
    ring,
    width,
    gap,
    fill,
    surface,
    ringVsSurface: ring ? contrast(ring, surface) : null,
    ringVsFill: ring && opaque(fill) ? contrast(ring, fill) : null,
    raw: `box-shadow: ${cs.boxShadow}; outline: ${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor} offset ${cs.outlineOffset}`,
  };
}

// Every distinct Tab stop on the page, from the top, with its ring.
async function tabWalk(page: Page, url: string, heading: string, max = 40): Promise<Ring[]> {
  await page.goto(url);
  await h1(page, heading);
  // Let the page's lists land so the walk reaches their controls.
  await page.waitForTimeout(500);
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  const seen = new Set<string>();
  const out: Ring[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    // Rings may transition in.
    await page.waitForTimeout(150);
    const r = await page.evaluate(readRing);
    if (!r || seen.has(r.desc)) continue;
    seen.add(r.desc);
    out.push(r);
  }
  return out;
}

// Puts focus on `loc` with the keyboard: focus its predecessor in the tab order, then Tab.
async function keyboardFocus(page: Page, loc: Locator) {
  await loc.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(loc, 'reached by Tab').toBeFocused();
  await page.waitForTimeout(150);
}

const fmt = (url: string, r: Ring) =>
  `${url} ${r.desc}: ${r.ring ? `ring ${r.ring} ${r.width}px (gap ${r.gap}px)` : 'no ring'} on surface ${r.surface} = ${r.ringVsSurface}:1, fill ${r.fill} = ${r.ringVsFill}:1${r.ring ? '' : ` [${r.raw}]`}`;

test.describe('a11y review S6 (admin)', () => {
  for (const width of [1280, 1600]) {
    test(`finding 1 R14: every focus ring on the list pages, header "Add …" included, has >= 3:1 against its surface @${width}`, async ({
      page,
    }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width, height: 900 });
      const bad: string[] = [];
      let headerButtons = 0;
      for (const p of LIST_PAGES) {
        const stops = (await tabWalk(page, p.url, p.h1)).filter((r) => r.name !== SKIP_LINK);
        if (stops.some((r) => /^Add\b/.test(r.name))) headerButtons += 1;
        for (const r of stops) {
          if (!r.ring || r.ringVsSurface === null || r.ringVsSurface < 3) bad.push(fmt(p.url, r));
        }
      }
      // The walk reached each page's "Add …" header button, so the check below isn't vacuous.
      expect(headerButtons, 'Tab reached the "Add …" header button on every list page').toBe(LIST_PAGES.length);
      expect(bad, 'R14: focus rings with < 3:1 against the surface around them, or none').toEqual([]);
    });
  }

  test('finding 2 R14: DataTable sort buttons, header checkbox and row controls show a ring at least 2px thick', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const bad: string[] = [];
    const record = async (where: string, loc: Locator) => {
      await keyboardFocus(page, loc);
      const r = (await page.evaluate(readRing))!;
      if (!r.ring || r.width < 2) bad.push(`${where} ${r.desc}: ${r.ring ? `${r.width}px ${r.ring}` : 'no ring'}`);
    };

    // A list page: a sort button and every control of the first row.
    await page.goto('/admin/vocablist');
    await h1(page, 'Vocab List Management');
    const row = dataRow(page, 'Komplexe Sätze Vocab');
    await visible(row);
    await record('/admin/vocablist', page.locator('th').getByRole('button', { name: 'Name' }));
    const controls = row.getByRole('button');
    const n = await controls.count();
    expect(n, 'the row has controls').toBeGreaterThan(0);
    for (let i = 0; i < n; i++) await record('/admin/vocablist row', controls.nth(i));

    // The assignment form's Vocab step: the DataTable with the "select" add-on (nothing saved).
    await page.goto('/admin/assignments/add');
    await h2(page, 'General Info: Step 1 of 5');
    const pick = async (label: string, option: string) => {
      await page.getByLabel(label, { exact: true }).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    };
    const radio = (value: string) => page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) }).click();
    const next = () => page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByLabel('* Name:').fill(`A11Y S6 Assignment ${RUN}`);
    await pick('* Select Course:', 'GER2340');
    await pick('* Select Module:', 'Module 1: Nouns');
    await pick('* Select Section:', 'T600');
    await radio('vocab list');
    await radio('practice');
    await next();
    await h2(page, 'Directions: Step 2 of 5');
    await page.getByLabel('* Directions:').fill('Synthetic directions for an accessibility check.');
    await next();
    await h2(page, 'Add Vocab List: Step 3 of 5');
    await visible(dataRow(page, 'Nominative Case Vocab'));
    await record('/admin/assignments/add Vocab step', page.locator('th').getByRole('button', { name: 'Name' }));
    // A header checkbox (dataTable.scss styles one) is checked whenever a caller renders it; none
    // does today (the Select column's header is text), so the row's own controls stand in.
    const headerCheckboxes = page.locator('th input[type="checkbox"]').filter({ visible: true });
    for (let i = 0; i < (await headerCheckboxes.count()); i++) {
      await record('/admin/assignments/add Vocab step header', headerCheckboxes.nth(i));
    }
    const vocabRow = dataRow(page, 'Nominative Case Vocab');
    const vocabControls = vocabRow.locator('input, button').filter({ visible: true });
    const m = await vocabControls.count();
    expect(m, 'the Vocab step row has controls').toBeGreaterThan(0);
    for (let i = 0; i < m; i++) await record('/admin/assignments/add Vocab step row', vocabControls.nth(i));

    expect(bad, 'R14: DataTable focus rings thinner than 2 CSS px').toEqual([]);
  });

  test('finding 3 R14: a focus ring without the 2px offset has >= 3:1 against the focused control fill it touches', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const bad: string[] = [];
    for (const p of LIST_PAGES.slice(0, 3)) {
      const stops = (await tabWalk(page, p.url, p.h1, 45)).filter((r) => r.name !== SKIP_LINK);
      for (const r of stops) {
        // design.md: the ring sits 2px off the control, so it touches only the surface (finding 1).
        if (!r.ring || r.gap >= 2) continue;
        if (r.ringVsFill !== null && r.ringVsFill < 3) bad.push(fmt(p.url, r));
      }
    }
    expect(bad, 'R14: rings touching their control fill with < 3:1 (design: 2px ring + 2px offset)').toEqual([]);
  });

  test('finding 4 R27: a focused selected filter differs from a focused unselected one by more than colour', async ({
    page,
  }) => {
    // What a sighted user can tell apart without colour: border and outline geometry, ring
    // geometry (box-shadow with its colours removed), text, icons and generated content.
    const look = (loc: Locator) =>
      loc.evaluate((el) => {
        const cs = getComputedStyle(el);
        const noColour = (s: string) => (s === 'none' ? 'none' : s.replace(/rgba?\([^)]*\)/g, '').replace(/\s+/g, ' ').trim());
        const generated = (p: string) => {
          const c = getComputedStyle(el, p).content;
          return c === 'none' || c === 'normal' ? '' : c;
        };
        return JSON.stringify({
          border: ['Top', 'Right', 'Bottom', 'Left']
            .map((s) => `${cs.getPropertyValue(`border-${s.toLowerCase()}-width`)} ${cs.getPropertyValue(`border-${s.toLowerCase()}-style`)}`)
            .join(', '),
          outline: cs.outlineStyle === 'none' ? 'none' : `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineOffset}`,
          shadow: noColour(cs.boxShadow),
          text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
          icons: el.querySelectorAll('svg, img, i').length,
          before: generated('::before'),
          after: generated('::after'),
          decoration: cs.textDecorationLine,
          weight: cs.fontWeight,
        });
      });

    // Assignments: its filter menu has value filters ("Assignment Type": passage, vocab list).
    await page.goto('/admin/assignments');
    await h1(page, 'Assignment Management');
    await visible(dataRow(page, 'Komplexe Sätze'));
    const problems: string[] = [];

    // The Filters toggle: unselected (closed), then selected (open), focused both times.
    const toggle = page.getByRole('button', { name: 'Filter menu', exact: true }).filter({ visible: true });
    await keyboardFocus(page, toggle);
    const closed = await look(toggle);
    await page.keyboard.press('Enter');
    await keyboardFocus(page, toggle);
    const open = await look(toggle);
    if (closed === open) problems.push(`Filters toggle: focused open and closed look the same but for colour: ${open}`);

    // A filter value, focused before and after it is applied (the same button, so only the
    // selection differs).
    const group = page.getByRole('button', { name: 'Assignment Type', exact: true });
    if ((await group.getAttribute('aria-expanded')) !== 'true') await group.click();
    const unselected = page.getByRole('button', { name: 'vocab list', exact: true, pressed: false });
    await keyboardFocus(page, unselected);
    const off = await look(unselected);
    await page.keyboard.press('Enter');
    // Applying a filter may re-render the group; open it again if it closed.
    if ((await group.getAttribute('aria-expanded')) !== 'true') await group.click();
    const selected = page.getByRole('button', { name: 'vocab list', exact: true, pressed: true });
    await keyboardFocus(page, selected);
    const on = await look(selected);
    if (on === off) problems.push(`filter value: focused selected and unselected look the same but for colour: ${on}`);

    expect(problems, 'R27: selection shown by more than colour, under focus').toEqual([]);
  });

  test('finding 10 R12: a row delete confirmed more than 30 s after its dialog opened moves focus to the next row', async ({
    page,
    request,
  }) => {
    const prefix = `A11Y S6 ${RUN}`;
    const [first, second] = [1, 2].map((n) => `${prefix}-${n}`);
    for (const name of [first, second]) {
      const res = await request.post(`${URLS.mock}/v1.1/vocab?hash=x`, { data: { name, module: [] } });
      expect(res.ok(), `POST vocab ${name}`).toBe(true);
    }
    // Only this test's two lists, in creation order. Deletes reach the e2e mock unchanged.
    await page.route(/\/v1\.\d+\/vocab(\?|$)/, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const response = await route.fetch();
      const lists = (await response.json()) as { name: string }[];
      return route.fulfill({ response, json: lists.filter((l) => l.name.startsWith(prefix)) });
    });
    // The page's clock runs in real time; the instructor's 31 s at the dialog is a fast-forward.
    await page.clock.install();
    await page.goto('/admin/vocablist');
    await h1(page, 'Vocab List Management');
    await expect(rows(page)).toHaveCount(2);

    await dataRow(page, first).getByRole('button', { name: /\bdelete\b/i }).click();
    const dialog = page.getByRole('dialog');
    await visible(dialog);
    await page.clock.fastForward(31_000);
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(dataRow(page, first)).toHaveCount(0);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    const focusOnFirstControl = () =>
      dataRow(page, second).evaluate((rowEl) => {
        const tabbable = Array.from(
          rowEl.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
        ).filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0);
        const a = document.activeElement;
        if (tabbable.length && a === tabbable[0]) return 'first control';
        if (!a || a === document.body) return '<body>';
        return `${a.tagName.toLowerCase()} "${(a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 60)}"`;
      });
    await expect
      .poll(focusOnFirstControl, { message: 'R12: focus on the next row\'s first control', timeout: 5_000 })
      .toBe('first control');
  });
});
