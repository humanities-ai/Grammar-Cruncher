import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY } from '../../../a11y/inventory';

// T28 of docs/specs/title-ii-ada/plan.md, "Student forced-colours states" (the WHC row; D-47 A).
// Written from the spec before the product change; the evidence is candidate fix 4 of
// docs/accessibility/manual-results-2026-12-28.md. The cue rules are those of the admin spec (T27).
//
// Under forced colours a state must differ from its plain sibling in a cue that mode keeps: border
// or outline style or width, text-decoration, or a system colour. A cue counts only if
// - it is painted: giving the element its sibling's value changes the element's pixels. So a
//   transparent background over the same Canvas is no cue, though its computed value differs;
// - it is not a palette colour let through by `forced-color-adjust: none`, which would ignore the
//   colours the user chose.
// Border radius, size and box-shadow are never cues: the sort buttons already differ in radius, the
// selected basket word is only 5% larger, and forced colours remove shadows.

const MIN_CHANGED_PIXELS = 20; // less than any 1px edge of these controls
// Of 255. Between the antialiasing of rounded corners, which shifts by up to about 80 in a few
// pixels when only the background's alpha differs, and the closest two system colours here (GrayText and ButtonText, 96).
const MIN_CHANNEL_CHANGE = 80;

type Styles = Record<string, string>;
interface Snapshot {
  light: Styles;
  dark: Styles;
}

const SIDES = ['top', 'right', 'bottom', 'left'];
const line = (name: string) => ({ shape: [`${name}-style`, `${name}-width`], color: `${name}-color`, extra: [] as string[] });
// Drawn lines: a difference in shape counts whatever the colour; one in colour alone must be a system colour.
const LINES = [
  ...SIDES.map((side) => line(`border-${side}`)),
  { ...line('outline'), extra: ['outline-offset'] },
  {
    shape: ['text-decoration-line', 'text-decoration-style', 'text-decoration-thickness'],
    color: 'text-decoration-color',
    extra: [],
  },
];
const FILLS = ['color', 'background-color'];
const PROPS = [...LINES.flatMap((l) => [...l.shape, l.color, ...l.extra]), ...FILLS];

const isDrawn = (s: Styles, l: (typeof LINES)[number]) =>
  !['none', 'hidden'].includes(s[l.shape[0]]) && s[l.shape[1]] !== '0px';

async function open(page: Page, name: string) {
  const state = INVENTORY.find((s) => s.app === 'student' && s.name === name)!;
  if (state.ruleEngine === 'fixtures') await routeRuleEngine(page);
  else await blockRuleEngine(page);
  await page.goto(state.url);
  if (state.setup) await state.setup(page);
  await state.ready(page);
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches), 'setup: forced colours are on').toBe(true);
}

// Setup clicks leave the pointer and focus behind, and both restyle a control.
async function settle(page: Page, target: Locator, focused: boolean) {
  await expect(target, 'setup: exactly one element').toHaveCount(1);
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  if (focused) {
    // After a key press focus() gives keyboard focus (:focus-visible), which forced colours outline in
    // Highlight; after a setup click it wouldn't, and the two sides would differ for that alone.
    await page.keyboard.press('Shift');
    await target.evaluate((el) => (el as HTMLElement).focus());
  }
  const state = await target.evaluate((el) => ({
    hovered: el.matches(':hover'),
    focused: el.matches(':focus-visible'),
  }));
  expect(state, 'setup: the element is in the state under test').toEqual({ hovered: false, focused });
  await finishTransitions(page);
}

const finishTransitions = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));

// The same styles in the light and dark forced palettes: a system colour changes with the palette,
// an author's colour doesn't.
async function snapshot(page: Page, target: Locator, focused: boolean): Promise<Snapshot> {
  await settle(page, target, focused);
  const read = async (colorScheme: 'light' | 'dark') => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme });
    await finishTransitions(page);
    return target.evaluate(
      (el, props) => {
        const cs = getComputedStyle(el);
        return Object.fromEntries([...props, 'forced-color-adjust'].map((p) => [p, cs.getPropertyValue(p)]));
      },
      PROPS,
    );
  };
  const dark = await read('dark');
  return { dark, light: await read('light') };
}

const isSystemColor = (s: Snapshot, prop: string) =>
  s.light['forced-color-adjust'] !== 'none' || s.light[prop] !== s.dark[prop];

// The properties in which `state` differs from `plain` by a cue forced colours keep.
function cueProps(state: Snapshot, plain: Snapshot): string[] {
  const colorDiffers = (prop: string) =>
    state.light[prop] !== plain.light[prop] && isSystemColor(state, prop) && isSystemColor(plain, prop);
  const lines = LINES.flatMap((l) => {
    const drawn = isDrawn(state.light, l);
    if (!drawn && !isDrawn(plain.light, l)) return [];
    const shapeDiffers = drawn !== isDrawn(plain.light, l) || l.shape.some((p) => state.light[p] !== plain.light[p]);
    if (shapeDiffers) return [...l.shape, l.color, ...l.extra];
    // Chromium reports the author's text-decoration-color, not the forced one, so that colour alone is no cue.
    return l.color !== 'text-decoration-color' && colorDiffers(l.color) ? [l.color] : [];
  });
  return [...lines, ...FILLS.filter(colorDiffers)];
}

// How many pixels change when `target`, drawn as `state`, takes the plain sibling's value for `props`.
async function changedPixels(page: Page, target: Locator, state: Snapshot, plain: Snapshot, props: string[]) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const box = (await target.boundingBox())!;
  const clip = {
    x: Math.round(box.x) - 5,
    y: Math.round(box.y) - 5,
    width: Math.round(box.width) + 10,
    height: Math.round(box.height) + 10,
  };
  const shoot = async (styles: Styles) => {
    const css = Object.entries(styles).map(([p, v]) => `${p}: ${v} !important;`).join(' ');
    await target.evaluate(
      (el, rule) => {
        el.setAttribute('data-forced-colors-test', '');
        const style = document.createElement('style');
        style.id = 'forced-colors-test';
        // Both pictures opt out of forcing, so each value is painted exactly as it was read.
        style.textContent = `[data-forced-colors-test] { ${rule} forced-color-adjust: none !important; box-shadow: none !important; transition: none !important; }`;
        document.head.append(style);
      },
      css,
    );
    const png = (await page.screenshot({ clip, animations: 'disabled', scale: 'css' })).toString('base64');
    await target.evaluate((el) => {
      el.removeAttribute('data-forced-colors-test');
      document.getElementById('forced-colors-test')!.remove();
    });
    return png;
  };
  const own = Object.fromEntries(PROPS.map((p) => [p, state.light[p]]));
  const swapped = { ...own, ...Object.fromEntries(props.map((p) => [p, plain.light[p]])) };
  const images = [await shoot(own), await shoot(swapped)];
  return page.evaluate(
    async ({ pngs, minChange }) => {
      const [a, b] = await Promise.all(
        pngs.map(async (b64) => {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(bitmap, 0, 0);
          return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
        }),
      );
      let changed = 0;
      for (let i = 0; i < a.length; i += 4) {
        if ([0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) >= minChange)) changed += 1;
      }
      return changed;
    },
    { pngs: images, minChange: MIN_CHANNEL_CHANGE },
  );
}

// Why `target` can't be told from `plain` (read earlier, in the same focus state), or null.
// `notCues`: properties in which the two differ whatever their state.
async function problem(page: Page, target: Locator, focused: boolean, plain: Snapshot, notCues: string[] = []): Promise<string | null> {
  const state = await snapshot(page, target, focused);
  const props = cueProps(state, plain).filter((p) => !notCues.includes(p));
  const changed = props.length ? await changedPixels(page, target, state, plain, props) : 0;
  if (changed >= MIN_CHANGED_PIXELS) return null;
  const s = state.light;
  const drawn = `border ${s['border-top-width']} ${s['border-top-style']} ${s['border-top-color']}, background ${s['background-color']}, color ${s.color}, outline ${s['outline-style']}, text-decoration ${s['text-decoration-line']}`;
  return `looks like its plain sibling (computed cues: ${props.join(', ') || 'none'}; ${changed} pixels differ; it has ${drawn})`;
}

test.beforeEach(async ({ page }) => {
  await localOnly(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' });
});

const sortButton = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Sort by:' }).getByRole('button', { name, exact: true });
const basketWord = (page: Page, spelling: string) =>
  page.locator('.cs__baskets').getByRole('button', { name: spelling, exact: true });
const navLink = (page: Page, name: string) =>
  page.locator('.nav--desktop').getByRole('link', { name, exact: true });
const nextLink = (page: Page) => page.getByRole('main').getByRole('link', { name: 'Next', exact: true });

const SORTS = ['Modules', 'Due Date', 'Start Date'];

test.describe('a11y forced colours (student)', () => {
  for (const focused of [false, true]) {
    const when = focused ? 'when focused' : 'at rest';

    for (const name of SORTS) {
      test(`a11y WHC assignments: the selected "${name}" sort button differs from itself unselected and from its siblings ${when}`, async ({ page }) => {
        const plain: Record<string, Snapshot> = {};
        const readPlain = async (sort: string) => {
          await expect(sortButton(page, sort), `setup: "${sort}" is not selected`).toHaveAttribute('aria-pressed', 'false');
          plain[sort] = await snapshot(page, sortButton(page, sort), focused);
        };
        await open(page, 'assignments-due');
        await readPlain('Modules');
        await open(page, 'assignments-modules');
        await readPlain('Due Date');
        await readPlain('Start Date');

        if (name !== 'Modules') await sortButton(page, name).click();
        const selected = sortButton(page, name);
        await expect(selected, `setup: "${name}" is selected`).toHaveAttribute('aria-pressed', 'true');
        const problems: Record<string, string | null> = {};
        for (const other of SORTS) {
          // Only the leftmost button draws a left border, selected or not: position, not selection.
          const position = cueProps(plain[name], plain[other]);
          problems[other] = await problem(page, selected, focused, plain[other], position);
        }
        expect(problems, `selected "${name}" against each unselected button`).toEqual({
          Modules: null,
          'Due Date': null,
          'Start Date': null,
        });
      });
    }

    test(`a11y WHC builder-word-selected: the selected basket word differs from itself unselected and from another noun ${when}`, async ({ page }) => {
      const word = basketWord(page, 'Professorin');
      const other = basketWord(page, 'Student');
      await open(page, 'builder-empty');
      await expect(word, 'setup: "Professorin" is not selected').toHaveAttribute('aria-pressed', 'false');
      const unselected = await snapshot(page, word, focused);

      await open(page, 'builder-word-selected');
      await expect(other, 'setup: "Student" is not selected').toHaveAttribute('aria-pressed', 'false');
      const sibling = await snapshot(page, other, focused);
      await expect(word, 'setup: "Professorin" is selected').toHaveAttribute('aria-pressed', 'true');
      expect(await problem(page, word, focused, unselected), 'selected "Professorin" against itself unselected').toBeNull();
      expect(await problem(page, word, focused, sibling), 'selected "Professorin" against "Student"').toBeNull();
    });

    test(`a11y WHC course-picker-empty: the current-page nav link differs from itself on another page and from the site-name link ${when}`, async ({ page }) => {
      const link = navLink(page, 'Select Course');
      await open(page, 'assignments-modules');
      await expect(link, 'setup: another page is current').not.toHaveAttribute('aria-current', 'page');
      const notCurrent = await snapshot(page, link, focused);

      await open(page, 'course-picker-empty');
      const siteName = await snapshot(page, navLink(page, 'Grammar Cruncher'), focused);
      await expect(link, 'setup: "Select Course" is the current page').toHaveAttribute('aria-current', 'page');
      expect(await problem(page, link, focused, notCurrent), 'current "Select Course" against itself on another page').toBeNull();
      expect(await problem(page, link, focused, siteName), 'current "Select Course" against "Grammar Cruncher"').toBeNull();
    });

    // Next against itself: another control could be a button, which forced colours already paint in
    // ButtonText where this link is LinkText.
    test(`a11y WHC course-picker-empty: the unavailable Next differs from the usable Next ${when}`, async ({ page }) => {
      const next = nextLink(page);
      await open(page, 'course-picker-filled');
      await expect(next, 'setup: Next is usable').not.toHaveAttribute('aria-disabled', 'true');
      const usable = await snapshot(page, next, focused);

      await open(page, 'course-picker-empty');
      await expect(next, 'setup: Next is unavailable').toHaveAttribute('aria-disabled', 'true');
      expect(await problem(page, next, focused, usable), 'unavailable Next').toBeNull();
    });
  }
});
