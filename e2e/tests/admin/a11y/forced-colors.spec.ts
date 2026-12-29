import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY } from '../../../a11y/inventory';

// T27 of docs/specs/title-ii-ada/plan.md, "Admin forced-colours states" (the WHC row; D-47 A).
// Written from the spec before the product change; the evidence is candidate fix 4 of
// docs/accessibility/manual-results-2026-12-28.md.
//
// Under forced colours a state must differ from its plain sibling in a cue that mode keeps: border
// or outline style or width, text-decoration, or a system colour. A cue counts only if
// - it is painted: giving the element its sibling's value changes the element's pixels. So a
//   transparent background over the same Canvas is no cue, though its computed value differs;
// - it is not a palette colour let through by `forced-color-adjust: none`, which would ignore the
//   colours the user chose.
// Border radius, size and box-shadow are never cues: the page buttons already differ in radius, and
// forced colours remove shadows.

const MIN_CHANGED_PIXELS = 20; // less than any 1px edge of these controls
// Of 255. Between the antialiasing of rounded corners, which shifts by up to about 80 in a few
// pixels when only the background's alpha differs, and the closest two system colours here (GrayText and ButtonText, 96).
const MIN_CHANNEL_CHANGE = 80;

type Pseudo = '::before' | null;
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
  const state = INVENTORY.find((s) => s.app === 'admin' && s.name === name)!;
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
    // A label shows the focus of its radio.
    await target.evaluate((el) => ((el as HTMLLabelElement).control ?? (el as HTMLElement)).focus());
  }
  const state = await target.evaluate((el) => ({
    hovered: el.matches(':hover'),
    focused: ((el as HTMLLabelElement).control ?? el).matches(':focus-visible'),
  }));
  expect(state, 'setup: the element is in the state under test').toEqual({ hovered: false, focused });
  await finishTransitions(page);
}

const finishTransitions = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));

// The same styles in the light and dark forced palettes: a system colour changes with the palette,
// an author's colour doesn't.
async function snapshot(page: Page, target: Locator, pseudo: Pseudo, focused: boolean): Promise<Snapshot> {
  await settle(page, target, focused);
  const read = async (colorScheme: 'light' | 'dark') => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme });
    await finishTransitions(page);
    return target.evaluate(
      (el, { props, pseudoElement }) => {
        const cs = getComputedStyle(el, pseudoElement);
        return Object.fromEntries([...props, 'forced-color-adjust'].map((p) => [p, cs.getPropertyValue(p)]));
      },
      { props: PROPS, pseudoElement: pseudo },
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
async function changedPixels(page: Page, target: Locator, pseudo: Pseudo, state: Snapshot, plain: Snapshot, props: string[]) {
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
      (el, { rule, pseudoElement }) => {
        el.setAttribute('data-forced-colors-test', '');
        const style = document.createElement('style');
        style.id = 'forced-colors-test';
        // Both pictures opt out of forcing, so each value is painted exactly as it was read.
        style.textContent = `[data-forced-colors-test]${pseudoElement ?? ''} { ${rule} forced-color-adjust: none !important; box-shadow: none !important; transition: none !important; }`;
        document.head.append(style);
      },
      { rule: css, pseudoElement: pseudo },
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
async function problem(page: Page, target: Locator, pseudo: Pseudo, focused: boolean, plain: Snapshot): Promise<string | null> {
  const state = await snapshot(page, target, pseudo, focused);
  const props = cueProps(state, plain);
  const changed = props.length ? await changedPixels(page, target, pseudo, state, plain, props) : 0;
  if (changed >= MIN_CHANGED_PIXELS) return null;
  const s = state.light;
  const drawn = `border ${s['border-top-width']} ${s['border-top-style']} ${s['border-top-color']}, background ${s['background-color']}, color ${s.color}, outline ${s['outline-style']}, text-decoration ${s['text-decoration-line']}`;
  return `looks like its plain sibling (computed cues: ${props.join(', ') || 'none'}; ${changed} pixels differ; it has ${drawn})`;
}

test.beforeEach(async ({ page }) => {
  await localOnly(page);
  await blockRuleEngine(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' });
});

test.describe('a11y forced colours (admin)', () => {
  for (const focused of [false, true]) {
    const when = focused ? 'when focused' : 'at rest';

    test(`a11y WHC dictionary-edit: the checked radio differs from its unchecked siblings ${when}`, async ({ page }) => {
      await open(page, 'dictionary-edit');
      // The input itself is transparent (opacity 0): its label's ::before is the visible radio mark.
      const label = (name: string) =>
        page.locator('label.radio-label', { hasText: new RegExp(`^\\s*${name}\\s*$`) });
      await expect(page.getByRole('radio', { name: 'Noun', exact: true }), 'setup: Noun is the checked radio').toBeChecked();
      for (const name of ['Verb', 'Article']) {
        await expect(page.getByRole('radio', { name, exact: true }), `setup: ${name} is unchecked`).not.toBeChecked();
        // Either drawn part may carry the cue: the mark, or the button-shaped label around it.
        const problems: (string | null)[] = [];
        for (const part of ['::before', null] as const) {
          const plain = await snapshot(page, label(name), part, focused);
          problems.push(await problem(page, label('Noun'), part, focused, plain));
        }
        expect(problems, `the mark and the label of "Noun" against "${name}"`).toContain(null);
      }
    });

    test(`a11y WHC vocablist-edit: the selected tab differs from the unselected tabs ${when}`, async ({ page }) => {
      await open(page, 'vocablist-edit');
      const selected = page.getByRole('tab', { name: 'Noun', selected: true });
      for (const name of ['Verb', 'Modifier']) {
        const plain = await snapshot(page, page.getByRole('tab', { name, selected: false }), null, focused);
        expect(await problem(page, selected, null, focused, plain), `tab "Noun" against "${name}"`).toBeNull();
      }
    });

    // Each control is compared with itself once a course is chosen. Not with each other: forced
    // colours already paint Edit, a link, in LinkText and Delete, a button, in ButtonText.
    for (const [role, name] of [['link', 'Edit'], ['button', 'Delete']] as const) {
      test(`a11y WHC courses: the unavailable ${name} differs from the usable ${name} ${when}`, async ({ page }) => {
        const control = page.getByRole('main').getByRole(role, { name, exact: true });
        await open(page, 'courses-selected');
        await expect(control, `setup: ${name} is usable`).not.toHaveAttribute('aria-disabled', 'true');
        const plain = await snapshot(page, control, null, focused);

        await open(page, 'courses');
        await expect(control, `setup: ${name} is unavailable`).toHaveAttribute('aria-disabled', 'true');
        expect(await problem(page, control, null, focused, plain), `unavailable ${name}`).toBeNull();
      });
    }

    test(`a11y WHC dictionary: the unavailable previous-page button differs from the usable next-page one ${when}`, async ({ page }) => {
      await open(page, 'dictionary');
      const previous = page.getByRole('button', { name: 'Previous page' });
      const next = page.getByRole('button', { name: 'Next page' });
      await expect(previous, 'setup: on page 1, previous is unavailable').toHaveAttribute('aria-disabled', 'true');
      await expect(next, 'setup: on page 1, next is usable').toHaveAttribute('aria-disabled', 'false');
      const plain = await snapshot(page, next, null, focused);
      expect(await problem(page, previous, null, focused, plain), 'unavailable "Previous page"').toBeNull();
    });

    test(`a11y WHC dictionary: on the last page, the unavailable next-page button differs from the usable previous-page one ${when}`, async ({ page }) => {
      await open(page, 'dictionary');
      const previous = page.getByRole('button', { name: 'Previous page' });
      const next = page.getByRole('button', { name: 'Next page' });
      for (let i = 0; i < 20 && (await next.getAttribute('aria-disabled')) !== 'true'; i += 1) await next.click();
      await expect(next, 'setup: on the last page, next is unavailable').toHaveAttribute('aria-disabled', 'true');
      await expect(previous, 'setup: on the last page, previous is usable').toHaveAttribute('aria-disabled', 'false');
      const plain = await snapshot(page, previous, null, focused);
      expect(await problem(page, next, null, focused, plain), 'unavailable "Next page"').toBeNull();
    });
  }
});
