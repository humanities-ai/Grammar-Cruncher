import { test, expect, type Locator, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY, WIDTHS, type PageState } from '../../../a11y/inventory';

// T4 of docs/specs/title-ii-ada/plan.md, review regressions for states axe can't judge:
// - R26 (design.md "Colour pair table", row "5W1H badge"): the `.cs__position-mapping` badge on an
//   empty position slot meets 4.5:1, measured from the rendered colour against the background that
//   is really behind it (its own translucent tint composited over the slot). axe reports this pair
//   only as "incomplete" (the slot's ::after gradient), so the axe gate never sees it.
// - R27: the selected word (`.cs__word-btn--selected`) keeps its non-colour cue, the 2 px inset,
//   while focused and while hovered, the states it is in right after a click, Enter or Space
//   selects it. An unselected word in the same state has no such inset, so the inset is the cue.
// The Rule Engine is never called: refused, or answered from e2e/a11y/fixtures (inventory decides).

function state(name: string): PageState {
  const found = INVENTORY.find((s) => s.app === 'student' && s.name === name);
  if (!found) throw new Error(`inventory.ts has no student state "${name}"`);
  return found;
}

async function open(page: Page, width: number, s: PageState) {
  await page.setViewportSize({ width, height: 900 });
  await localOnly(page);
  if (s.ruleEngine === 'fixtures') await routeRuleEngine(page);
  else await blockRuleEngine(page);
  await page.goto(s.url);
  if (s.setup) await s.setup(page);
  await s.ready(page);
}

// The inset box-shadows of an element, as their spread in px (Chrome's computed form is
// "<colour> <x> <y> <blur> <spread> inset", comma-separated outside parentheses).
function insetSpreads(boxShadow: string): number[] {
  if (!boxShadow || boxShadow === 'none') return [];
  return boxShadow
    .split(/,(?![^(]*\))/)
    .filter((s) => /\binset\b/.test(s))
    .map((s) => {
      const px = s.replace(/rgba?\([^)]*\)/g, '').match(/-?[\d.]+px/g) || [];
      return px.length >= 4 ? parseFloat(px[3]) : 0;
    });
}

async function cue(button: Locator) {
  return button.evaluate((el) => ({
    focused: document.activeElement === el,
    hovered: el.matches(':hover'),
    boxShadow: getComputedStyle(el).boxShadow,
  }));
}

test.describe('a11y states (student)', () => {
  for (const width of WIDTHS) {
    test(`a11y 5W1H badge on an empty position slot meets 4.5:1 as rendered (R26) @${width}`, async ({ page }) => {
      await open(page, width, state('builder-empty'));
      const badges = page.locator('.cs__position-slot:not(.cs__position-slot--filled) .cs__position-mapping');
      await expect(badges.first()).toBeVisible();
      // WCAG 2.x contrast of each badge's text colour against its effective background: its own
      // background and each ancestor's, composited from the first opaque one up. Background images
      // are not composited (none sits behind the badge text).
      const measured = await badges.evaluateAll((els) => {
        const rgba = (s: string): number[] => {
          const n = (s.match(/[\d.]+/g) || []).map(Number);
          return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n.length > 3 ? n[3] : 1];
        };
        const over = (top: number[], bottom: number[]): number[] =>
          [0, 1, 2].map((i) => top[3] * top[i] + (1 - top[3]) * bottom[i]).concat(1);
        const lum = (c: number[]) => {
          const f = (v: number) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
        };
        return els.map((el) => {
          const layers: number[][] = [];
          for (let node: Element | null = el; node; node = node.parentElement) {
            const bg = rgba(getComputedStyle(node).backgroundColor);
            if (bg[3] > 0) layers.push(bg);
            if (bg[3] >= 1) break;
          }
          let behind = [255, 255, 255, 1]; // the canvas, if nothing is opaque
          for (let i = layers.length - 1; i >= 0; i--) behind = over(layers[i], behind);
          const cs = getComputedStyle(el);
          const fg = over(rgba(cs.color), behind);
          const [hi, lo] = [lum(fg), lum(behind)].sort((x, y) => y - x);
          return {
            text: (el.textContent || '').trim(),
            color: cs.color,
            behind: `rgb(${behind.slice(0, 3).map((v) => Math.round(v * 100) / 100).join(', ')})`,
            fontSize: cs.fontSize,
            ratio: (hi + 0.05) / (lo + 0.05),
          };
        });
      });

      expect(measured.length, 'the builder shows a 5W1H badge on each empty position').toBeGreaterThan(0);
      const failing = measured.filter((m) => m.ratio < 4.5).map((m) => ({ ...m, ratio: Math.round(m.ratio * 1000) / 1000 }));
      expect(failing, 'R26: every empty-slot 5W1H badge has text contrast >= 4.5:1 against what is behind it').toEqual([]);
    });

    test(`a11y selected word keeps its 2px inset cue while focused and while hovered (R27) @${width}`, async ({
      page,
    }) => {
      await open(page, width, state('builder-word-selected'));
      const selected = page.locator('.cs__word-btn--selected');
      await expect(selected).toHaveCount(1);
      const unselected = page
        .locator('.cs__word-btn:not(.cs__word-btn--selected)')
        .filter({ visible: true })
        .first();
      await expect(unselected).toBeVisible();

      // At rest (neither focused nor hovered): the cue the selected state is meant to carry.
      await page.mouse.move(0, 0);
      await selected.evaluate((el) => (el as HTMLElement).blur());
      const rest = await cue(selected);
      expect(rest.focused || rest.hovered, 'at rest: neither focused nor hovered').toBe(false);
      expect(Math.max(0, ...insetSpreads(rest.boxShadow)), `R27: selected word at rest has a 2px inset (${rest.boxShadow})`).toBeGreaterThanOrEqual(2);

      // Focused, pointer away.
      await selected.focus();
      const focused = await cue(selected);
      expect(focused.focused && !focused.hovered, 'focused, not hovered').toBe(true);
      expect(
        Math.max(0, ...insetSpreads(focused.boxShadow)),
        `R27: selected word keeps its 2px inset while focused (${focused.boxShadow})`,
      ).toBeGreaterThanOrEqual(2);

      // Hovered, not focused.
      await selected.evaluate((el) => (el as HTMLElement).blur());
      await selected.hover();
      const hovered = await cue(selected);
      expect(hovered.hovered && !hovered.focused, 'hovered, not focused').toBe(true);
      expect(
        Math.max(0, ...insetSpreads(hovered.boxShadow)),
        `R27: selected word keeps its 2px inset while hovered (${hovered.boxShadow})`,
      ).toBeGreaterThanOrEqual(2);

      // The inset is a selection cue: an unselected word in the same states has none that wide.
      await page.mouse.move(0, 0);
      await unselected.focus();
      const otherFocused = await cue(unselected);
      expect(otherFocused.focused, 'the unselected word is focused').toBe(true);
      expect(
        Math.max(0, ...insetSpreads(otherFocused.boxShadow)),
        `an unselected focused word has no 2px inset (${otherFocused.boxShadow})`,
      ).toBeLessThan(2);
      await unselected.evaluate((el) => (el as HTMLElement).blur());
      await unselected.hover();
      const otherHovered = await cue(unselected);
      expect(otherHovered.hovered, 'the unselected word is hovered').toBe(true);
      expect(
        Math.max(0, ...insetSpreads(otherHovered.boxShadow)),
        `an unselected hovered word has no 2px inset (${otherHovered.boxShadow})`,
      ).toBeLessThan(2);
    });
  }
});
