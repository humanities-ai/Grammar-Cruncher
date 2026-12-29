import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY } from '../../../a11y/inventory';

// T26 of docs/specs/title-ii-ada/plan.md, "Admin date picker: focus rings and input names"
// (requirements.md R14, R16; SC 2.4.7, 1.3.1, 2.5.3; D-47 A). Written from the spec before the
// product change; the evidence is docs/accessibility/manual-results-2026-12-28.md, candidate fixes
// 1 and 3.
// - The two date inputs are named "Start Date" and "End Date", not their shared placeholder.
// - Each input, each month button and every calendar day, reached by real key presses, draws a ring:
//   a visible outline of at least 2px or a box-shadow it doesn't have unfocused. A colour or border
//   change alone is not a ring, nor is a shadow that focus removes.
// - The ring is painted, not only computed: it shows on all four sides within 4px of the element's
//   edge, 2px thick and at 3:1 (R14), so one clipped by an overflow: hidden ancestor, covered by a
//   neighbour or transparent fails.

const STATE = INVENTORY.find((s) => s.app === 'admin' && s.name === 'assignments-add-step-5-published')!;

// August 2026 starts on a Saturday and needs six rows, so its days touch every edge of the
// calendar's clipping container. A set date also keeps the layout the same on every run.
const TODAY = new Date('2026-08-12T12:00:00');
const DAYS_IN_MONTH = 31;

const REACH = 4; // CSS px either side of the element's edge in which the ring must show

test.beforeEach(async ({ page }) => {
  await localOnly(page);
  await blockRuleEngine(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  // Not setFixedTime: a frozen clock never lets react-dates' 200 ms key throttle expire.
  await page.clock.install({ time: TODAY });
  await page.goto(STATE.url);
  if (STATE.setup) await STATE.setup(page);
  await STATE.ready(page);
});

// Found by the visible label, so the ring tests don't depend on the accessible name under test.
const dateInput = (page: Page, label: string) =>
  page.locator('label.datepicker__label', { hasText: `${label}:` }).locator('input');
const monthButton = (page: Page, direction: 'backward' | 'forward') =>
  page.getByRole('button', { name: new RegExp(`^Move ${direction} to switch to the `) });
const day = (page: Page, n: number) => page.getByRole('button', { name: new RegExp(`\\bAugust ${n}, 2026`) });

// Presses Tab until `target` has focus.
async function tabTo(page: Page, target: Locator, what: string) {
  for (let i = 0; i < 10; i += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluateAll((els) => els.includes(document.activeElement as HTMLElement))) return;
  }
  throw new Error(`setup: ten Tab presses did not reach ${what}`);
}

async function openStartCalendar(page: Page) {
  await tabTo(page, dateInput(page, 'Start Date'), 'the Start Date input');
  await expect(day(page, 1), 'setup: focusing the input opens the calendar on August 2026').toBeVisible();
}

interface RingStyle {
  outline: string;
  outlineStyle: string;
  outlineWidth: number;
  outlineColor: string;
  boxShadow: string;
}

const ringStyle = (target: Locator): Promise<RingStyle> =>
  target.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      outline: cs.outline,
      outlineStyle: cs.outlineStyle,
      outlineWidth: parseFloat(cs.outlineWidth),
      outlineColor: cs.outlineColor,
      boxShadow: cs.boxShadow,
    };
  });

const transparent = (color: string) => /^(transparent|rgba\([^)]*,\s*0(\.0+)?\))$/.test(color.trim());

// The calendar grows open over 200 ms inside a clipping container. Scrolling a day into view before
// it is full height scrolls that container too, so the day shifts until the opening ends. The day can
// hold still for part of that, so matching reads count only once nothing around it is animating.
async function settledBox(target: Locator) {
  let last: string | null = null;
  let box: Awaited<ReturnType<Locator['boundingBox']>> = null;
  await expect(async () => {
    const before = last;
    box = await target.boundingBox();
    last = JSON.stringify(box);
    const animating = await target.evaluate((el) =>
      document
        .getAnimations()
        .some((a) => a.playState === 'running' && (a.effect as KeyframeEffect | null)?.target?.contains(el)),
    );
    expect(box, 'the element has a box').not.toBeNull();
    expect(animating, 'an element around it is still animating').toBe(false);
    expect(last, 'two reads 100 ms apart match').toBe(before);
  }, 'setup: the element stops moving before it is measured').toPass({ intervals: [100], timeout: 5_000 });
  return box!;
}

// Why the focused `target` has no ring, or null. `rest` is its style from before it had focus.
// `onFill`: the ring lies on a coloured fill that focus may partly cover, so the commonest unfocused
// colour is not what it borders. It is measured instead against the pixel directly inside it and the
// one outside it, past the element's own 1px border if that shows there.
async function ringProblem(page: Page, target: Locator, rest: RingStyle, { onFill = false } = {}): Promise<string | null> {
  await expect(target, 'setup: the element has focus').toBeFocused();
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await target.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));

  const now = await ringStyle(target);
  const outline = !['none', 'hidden'].includes(now.outlineStyle) && now.outlineWidth >= 2 && !transparent(now.outlineColor);
  const shadowColors = now.boxShadow.match(/rgba?\([^)]*\)/g) ?? [];
  const shadow = now.boxShadow !== 'none' && now.boxShadow !== rest.boxShadow && shadowColors.some((c) => !transparent(c));
  if (!outline && !shadow) {
    return `no focus ring (outline "${now.outline}"; box-shadow "${now.boxShadow}", unfocused "${rest.boxShadow}")`;
  }

  // The same focused element with and without its ring: the pixels that differ are the ring itself.
  const box = await settledBox(target);
  const clip = {
    x: Math.round(box.x) - REACH,
    y: Math.round(box.y) - REACH,
    width: Math.round(box.width) + 2 * REACH,
    height: Math.round(box.height) + 2 * REACH,
  };
  const shoot = async () => (await page.screenshot({ clip, animations: 'disabled', scale: 'css' })).toString('base64');
  const withRing = await shoot();
  await target.evaluate((el, r) => {
    (el as HTMLElement).style.setProperty('outline', r.outline, 'important');
    (el as HTMLElement).style.setProperty('box-shadow', r.boxShadow, 'important');
  }, rest);
  const withoutRing = await shoot();
  await target.evaluate((el) => {
    (el as HTMLElement).style.removeProperty('outline');
    (el as HTMLElement).style.removeProperty('box-shadow');
  });

  const missing = await page.evaluate(
    async ({ images, reach, bothSides }) => {
      const [on, off] = await Promise.all(
        images.map(async (b64) => {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(bitmap, 0, 0);
          return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        }),
      );
      const w = on.width;
      const h = on.height;
      const at = (img: ImageData, x: number, y: number) => Array.from(img.data.slice((y * w + x) * 4, (y * w + x) * 4 + 3));
      const luminance = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const contrast = (a: number[], b: number[]) => {
        const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p);
        return (hi + 0.05) / (lo + 0.05);
      };
      // `depth` runs inwards from the clip's edge; `along` runs along the side.
      const sides: Record<string, { length: number; point: (along: number, depth: number) => [number, number] }> = {
        top: { length: w, point: (a, d) => [a, d] },
        bottom: { length: w, point: (a, d) => [a, h - 1 - d] },
        left: { length: h, point: (a, d) => [d, a] },
        right: { length: h, point: (a, d) => [w - 1 - d, a] },
      };
      const bad: string[] = [];
      for (const [side, { length, point }] of Object.entries(sides)) {
        // The middle half only: rounded corners bend the ring away from a side's ends.
        const from = Math.ceil(length / 4);
        const to = Math.floor((length * 3) / 4);
        const counts = new Map<string, number>();
        for (let a = from; a < to; a += 1) {
          for (let d = 0; d < 2 * reach; d += 1) {
            const k = at(off, ...point(a, d)).join();
            counts.set(k, (counts.get(k) ?? 0) + 1);
          }
        }
        const background = [...counts].sort((p, q) => q[1] - p[1])[0][0].split(',').map(Number);
        let ringed = 0;
        for (let a = from; a < to; a += 1) {
          if (bothSides) {
            const now = Array.from({ length: 2 * reach }, (_, d) => at(on, ...point(a, d)));
            const painted = now.map((rgb, d) => rgb.join() !== at(off, ...point(a, d)).join());
            const isRing = (d: number) =>
              painted[d] && painted[d + 1] && now[d].join() === now[d + 1].join() &&
              Math.max(contrast(now[d], now[d - 1]), contrast(now[d], now[d - 2])) >= 3 && contrast(now[d + 1], now[d + 2]) >= 3;
            if (now.some((_, d) => d >= 2 && d + 2 < now.length && isRing(d))) ringed += 1;
            continue;
          }
          let thick = 0;
          for (let d = 0; d < 2 * reach; d += 1) {
            const ring = at(on, ...point(a, d));
            if (ring.join() !== at(off, ...point(a, d)).join() && contrast(ring, background) >= 3) thick += 1;
          }
          if (thick >= 2) ringed += 1;
        }
        // The slack is for the calendar's pointer, which may cross an input's bottom edge.
        const share = ringed / (to - from);
        if (share < 0.85) bad.push(`${side} (${Math.round(share * 100)}%)`);
      }
      return bad;
    },
    { images: [withRing, withoutRing], reach: REACH, bothSides: onFill },
  );
  return missing.length ? `focus ring not painted 2px thick at 3:1 on: ${missing.join(', ')} (outline "${now.outline}"; box-shadow "${now.boxShadow}")` : null;
}

test.describe('a11y date picker (admin)', () => {
  for (const name of ['Start Date', 'End Date']) {
    test(`a11y R16 the ${name} input is named "${name}", not its placeholder`, async ({ page }) => {
      await expect(dateInput(page, name), 'setup: one input under the visible label').toHaveCount(1);
      await expect(dateInput(page, name), 'R16: the accessible name').toHaveAccessibleName(name);
      await expect(page.getByRole('textbox', { name, exact: true }), 'R16: exactly one text box has this name').toHaveCount(1);
    });

    test(`a11y R14 Tab to the ${name} input draws a focus ring`, async ({ page }) => {
      const input = dateInput(page, name);
      const rest = await ringStyle(input);
      await tabTo(page, input, `the ${name} input`);
      expect(await ringProblem(page, input, rest), `R14: the focused ${name} input`).toBeNull();
    });
  }

  for (const [direction, which] of [['backward', 'previous'], ['forward', 'next']] as const) {
    test(`a11y R14 Tab to the ${which} month button draws a focus ring`, async ({ page }) => {
      await openStartCalendar(page);
      const button = monthButton(page, direction);
      const rest = await ringStyle(button);
      await tabTo(page, button, `the ${which} month button`);
      expect(await ringProblem(page, button, rest), `R14: the focused ${which} month button`).toBeNull();
    });
  }

  test('a11y R14 every calendar day reached by the arrow keys draws a focus ring', async ({ page }) => {
    await openStartCalendar(page);
    const problems: string[] = [];
    for (let n = 1; n <= DAYS_IN_MONTH; n += 1) {
      const rest = await ringStyle(day(page, n));
      // react-dates drops arrow presses closer together than its 200 ms throttle, so press again
      // only while the day before still has focus.
      await expect(async () => {
        if (!(await day(page, n).evaluate((el) => el === document.activeElement))) {
          await page.keyboard.press(n === 1 ? 'ArrowDown' : 'ArrowRight');
        }
        await expect(day(page, n)).toBeFocused({ timeout: 400 });
      }, `setup: the arrow keys reach August ${n}`).toPass({ timeout: 5_000 });
      const problem = await ringProblem(page, day(page, n), rest);
      if (problem) problems.push(`August ${n}: ${problem}`);
    }
    expect(problems, 'R14: days without a visible focus ring').toEqual([]);
  });

  test('a11y R14 the selected calendar day draws a focus ring that stands out from its fill', async ({ page }) => {
    const input = dateInput(page, 'Start Date');
    const selected = day(page, 19); // mid-month, with a usable day on every side
    await openStartCalendar(page);
    await selected.click();
    await expect(input, 'setup: August 19 is chosen').toHaveValue('08/19/2026');
    await expect(selected, 'setup: choosing a date closes the calendar').toHaveCount(0);
    await page.mouse.move(0, 0); // a hovered day has another fill

    // Not Tab: choosing a date drops focus to the page body.
    await input.focus();
    await expect(selected, 'setup: the calendar reopens on August 2026').toBeVisible();
    const rest = await ringStyle(selected);
    await page.keyboard.press('ArrowDown');
    await expect(selected, 'setup: the arrow key goes to the chosen day').toBeFocused();
    await expect(selected, 'setup: the focused day is the selected one').toHaveAccessibleName(/^Selected\b/);
    expect(await ringProblem(page, selected, rest, { onFill: true }), 'R14: the focused selected day').toBeNull();
  });
});
