import { test, expect, type Page } from '@playwright/test';
import { blockRuleEngine, localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import { INVENTORY, key, type PageState } from '../../../a11y/inventory';

// T14 of docs/specs/title-ii-ada/plan.md, R28 (WCAG 1.4.4, 1.4.10, 1.4.12): T8's student
// visual.spec.ts, over the admin inventory. For every admin page state, reached exactly as
// axe.spec.ts reaches it (same url, setup, ready and Rule Engine mode):
// - reflow at 320 px: nothing scrolls horizontally, neither the document nor any element inside it.
//   The one exception is a data table, which may scroll inside its own container: that container
//   is `overflow-x: auto` (or `scroll`), only table content passes its edge, it is not the page's
//   own scroller, and it fits the viewport. Admin's h1 sits in the Header, outside `main`, so "the
//   page's own scroller" here is any box that holds the h1, the `main` landmark or a dialog (or is
//   one): the react-modal overlay and content scroll, and a too-wide dialog scrolling there is the
//   dialog scrolling sideways, not a table in its own container. No `overflow: hidden` box cuts
//   off text sideways either (content lost is not reflow);
// - text spacing at 320 px: with the WCAG 1.4.12 overrides injected, no element with text has
//   `scrollHeight > clientHeight` (clipped, or spilling over what follows) unless it scrolls.
//   Admin has open popups the student inventory doesn't (an AutoComplete suggestion list): a box
//   that clips nothing and overflows only by an absolutely positioned layer inside it is a popup
//   drawn over the page by design, and is not counted;
// - 200% text at 1280 px: the root font size doubled (10 px to 20 px, as a user's text-size
//   setting does to the app's `62.5%` root), and the reflow and clipping checks above hold at
//   1280 px.
// The overrides go in after `ready`, so every state is the one axe checks. Visually hidden text
// (the live regions, `.hidden`: clipped to nothing or a 1-2 px box) is not rendered text and is
// skipped. scrollWidth/scrollHeight and clientWidth/clientHeight are integers rounded from
// fractional layout, so 1 px of difference is rounding, not overflow.

const ADMIN = INVENTORY.filter((s) => s.app === 'admin');

// WCAG 1.4.12's four metrics, as the WCAG text-spacing bookmarklet applies them.
const TEXT_SPACING = `
  * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
  p { margin-bottom: 2em !important; }
`;

async function open(page: Page, state: PageState, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await localOnly(page);
  if (state.ruleEngine === 'fixtures') await routeRuleEngine(page);
  else await blockRuleEngine(page);
  await page.goto(state.url);
  if (state.setup) await state.setup(page);
  await state.ready(page);
}

// Shared in-page helpers (page.evaluate functions can't close over Node scope), installed once per
// measurement as window.__r28.
const HELPERS = `
  window.__r28 = (() => {
    const describe = (el) => {
      const id = el.id ? '#' + el.id : '';
      const cls = typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\\s+/).join('.') : '';
      const text = (el.innerText ?? el.textContent ?? '').replace(/\\s+/g, ' ').trim().slice(0, 40);
      return el.tagName.toLowerCase() + id + cls + (text ? ' "' + text + '"' : '');
    };
    // Visually hidden: clipped to nothing (the sr-only pattern) on itself or an ancestor, or a
    // box of 2 px or less, or display: none.
    const hidden = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 2 || r.height <= 2) return true;
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return true;
        if (cs.position === 'absolute' || cs.position === 'fixed') {
          if (cs.clip && cs.clip !== 'auto') return true;
          if (cs.clipPath && cs.clipPath !== 'none') return true;
        }
      }
      return false;
    };
    // For messages: the innermost shown elements under \`root\` whose right edge passes \`edge\`
    // (any size, since a zero-height box widens its container too), up to \`max\`.
    const innermostPast = (root, edge) => {
      const past = new Set(Array.from(root.querySelectorAll('*'))
        .filter((el) => el.getBoundingClientRect().right > edge));
      return Array.from(past).filter((el) => !Array.from(el.children).some((c) => past.has(c)));
    };
    // The page's own scroller: a box that holds the h1, the main landmark or a dialog, or is one.
    const pageScroller = (box) => {
      for (const sel of ['h1', 'main', '[role="main"]', '[role="dialog"]', '[role="alertdialog"]', '[aria-modal="true"]']) {
        for (const el of Array.from(document.querySelectorAll(sel))) {
          if (box === el || box.contains(el)) return true;
        }
      }
      return false;
    };
    // A table's own scroll container: it scrolls only because of table content (everything that
    // passes its edge is inside a table it holds), and it is not the page's own scroller.
    const ownTableScroller = (box, edge) => {
      if (pageScroller(box)) return false;
      const past = innermostPast(box, edge);
      return past.length > 0 && past.every((el) => {
        const t = el.closest('table');
        return t !== null && box.contains(t);
      });
    };
    const pastEdge = (root, edge, max) => {
      const out = [];
      for (const el of innermostPast(root, edge)) {
        const r = el.getBoundingClientRect();
        out.push(describe(el) + ' (left ' + Math.round(r.left) + ', right ' + (Math.round(r.right * 10) / 10) +
          ', ' + Math.round(r.width) + 'x' + Math.round(r.height) + ', position ' + getComputedStyle(el).position + ')');
        if (out.length >= max) break;
      }
      return out;
    };
    // For messages: text that passes \`edge\` while its element's box does not (a long word, a
    // nowrap run), named by the element that holds it, up to \`max\`.
    const textPastEdge = (root, edge, max) => {
      const out = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let n = walker.nextNode(); n && out.length < max; n = walker.nextNode()) {
        if (!n.textContent.trim() || !n.parentElement || hidden(n.parentElement)) continue;
        range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        if (r.width === 0 || r.right <= edge || n.parentElement.getBoundingClientRect().right > edge) continue;
        out.push('text of ' + describe(n.parentElement) + ' (text right ' + (Math.round(r.right * 10) / 10) + ')');
      }
      return out;
    };
    const contentEdge = (box) => box.getBoundingClientRect().left + box.clientLeft + box.clientWidth;
    // Overflow below a box that clips nothing (overflow-y: visible) and comes only from layers taken
    // out of flow inside it (a position: absolute or fixed descendant, such as AutoComplete's open
    // suggestion list) is a popup drawn over the page by design, not text spilling over what follows.
    const onlyLayersBelow = (box) => {
      if (getComputedStyle(box).overflowY !== 'visible') return false;
      const bottom = box.getBoundingClientRect().top + box.clientTop + box.clientHeight + 1;
      const past = new Set(Array.from(box.querySelectorAll('*'))
        .filter((el) => el.getBoundingClientRect().bottom > bottom));
      const innermost = Array.from(past).filter((el) => !Array.from(el.children).some((c) => past.has(c)));
      const layered = (el) => {
        for (let n = el; n && n !== box; n = n.parentElement) {
          const p = getComputedStyle(n).position;
          if (p === 'absolute' || p === 'fixed') return true;
        }
        return false;
      };
      return innermost.length > 0 && innermost.every(layered);
    };
    return { describe, hidden, pastEdge, textPastEdge, pageScroller, ownTableScroller, contentEdge, onlyLayersBelow };
  })();
`;

// Two animation frames: an injected style has been applied and laid out.
const settle = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function withTextSpacing(page: Page) {
  await page.addStyleTag({ content: TEXT_SPACING });
  await settle(page);
}

// Doubles the root font size the page computes (the app sets 62.5%, so 10 px becomes 20 px).
async function withDoubleText(page: Page): Promise<{ before: number; after: number }> {
  const before = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  await page.addStyleTag({ content: `html { font-size: ${before * 2}px !important; }` });
  await settle(page);
  const after = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  return { before, after };
}

interface Reflow {
  viewport: number;
  documentScrollWidth: number;
  problems: string[];
  pastRightEdge: string[];
}

// Horizontal checks (1.4.10): every scroller, every clipping box with text, and every table; and,
// for the message, the innermost elements that pass the viewport's right edge.
async function reflow(page: Page): Promise<Reflow> {
  await page.addScriptTag({ content: HELPERS });
  return page.evaluate(() => {
    const { describe, hidden, pastEdge, textPastEdge, pageScroller, ownTableScroller, contentEdge } = (window as any).__r28 as {
      describe: (el: Element) => string;
      hidden: (el: Element) => boolean;
      pastEdge: (root: Element, edge: number, max: number) => string[];
      textPastEdge: (root: Element, edge: number, max: number) => string[];
      pageScroller: (box: Element) => boolean;
      ownTableScroller: (box: Element, edge: number) => boolean;
      contentEdge: (box: Element) => number;
    };
    const vw = document.documentElement.clientWidth;
    const scrolls = (v: string) => v === 'auto' || v === 'scroll';
    const clips = (v: string) => v === 'hidden' || v === 'clip';

    const shown = (Array.from(document.body.querySelectorAll('*')).filter(
      (el) => el instanceof HTMLElement,
    ) as HTMLElement[]).filter((el) => !hidden(el));

    const problems: string[] = [];
    for (const el of shown) {
      const over = el.scrollWidth - el.clientWidth;
      if (over <= 1) continue;
      const cs = getComputedStyle(el);
      const edge = contentEdge(el) + 1;
      if (scrolls(cs.overflowX)) {
        if (!ownTableScroller(el, edge)) {
          const wide = pastEdge(el, edge, 6).map((d) => `\n      wider than it: ${d}`).join('');
          problems.push(
            `scrolls sideways (scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}, overflow-x: ${cs.overflowX}) and is not a data table's own container: ${describe(el)}${wide}`,
          );
        }
      } else if (clips(cs.overflowX) && (el.innerText ?? '').trim()) {
        const cut = pastEdge(el, edge, 4).map((d) => `\n      cut off: ${d}`).join('');
        problems.push(`cuts off ${over}px of content sideways (overflow-x: ${cs.overflowX}): ${describe(el)}${cut}`);
      }
    }

    // A table wider than the room it has scrolls inside its own container (overflow-x: auto, not
    // the page's scroller), which fits the viewport.
    for (const table of Array.from(document.querySelectorAll('table')).filter((t) => !hidden(t))) {
      const parent = table.parentElement;
      if (!parent || table.getBoundingClientRect().right <= contentEdge(parent) + 1) continue;
      let box: Element | null = parent;
      while (box && box !== document.body && !scrolls(getComputedStyle(box).overflowX)) box = box.parentElement;
      if (!box || box === document.body || pageScroller(box)) {
        problems.push(`table overflows the room it has and has no overflow-x: auto container of its own: ${describe(table)}`);
      } else {
        const r = box.getBoundingClientRect();
        if (r.right > vw + 1 || r.left < -1) problems.push(`a table's scroll container passes the viewport: ${describe(box)}`);
      }
    }

    // Where a too-wide document comes from (for the message): the innermost elements past the
    // viewport's right edge, by any fraction of a pixel, up to 10, then text that passes it while
    // its element does not, up to 5.
    const doc = document.documentElement.scrollWidth;
    const pastRightEdge = doc > vw ? [...pastEdge(document.body, vw, 10), ...textPastEdge(document.body, vw, 5)] : [];

    return { viewport: vw, documentScrollWidth: doc, problems, pastRightEdge };
  });
}

// Vertical check (1.4.12, 1.4.4): no element with text overflows its own box unless it scrolls.
// Only the innermost offenders are listed (an ancestor overflowing because of them adds nothing).
async function clippedText(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: HELPERS });
  return page.evaluate(() => {
    const { describe, hidden, onlyLayersBelow } = (window as any).__r28 as {
      describe: (el: Element) => string;
      hidden: (el: Element) => boolean;
      onlyLayersBelow: (box: Element) => boolean;
    };
    const flagged: HTMLElement[] = [];
    for (const node of Array.from(document.body.querySelectorAll('*'))) {
      if (!(node instanceof HTMLElement) || hidden(node)) continue;
      const cs = getComputedStyle(node);
      if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') continue; // it scrolls: nothing lost
      if (!(node.innerText ?? '').trim()) continue;
      if (node.scrollHeight > node.clientHeight + 1 && !onlyLayersBelow(node)) flagged.push(node);
    }
    return flagged
      .filter((el) => !flagged.some((other) => other !== el && el.contains(other)))
      .map((el) => {
        const cs = getComputedStyle(el);
        return `${describe(el)}: scrollHeight ${el.scrollHeight} > clientHeight ${el.clientHeight} (overflow-y: ${cs.overflowY}, height: ${cs.height})`;
      });
  });
}

const list = (items: string[]) => (items.length ? `\n  ${items.join('\n  ')}` : ' none');

function reflowMessage(label: string, r: Reflow) {
  return `R28 ${label}: document scrollWidth ${r.documentScrollWidth} in a ${r.viewport} px viewport.\nProblems:${list(r.problems)}\nPast the right edge:${list(r.pastRightEdge)}`;
}

test.describe('a11y visual (admin)', () => {
  for (const state of ADMIN) {
    const at320 = key(state, 320);
    const at1280 = key(state, 1280);

    test(`a11y visual reflow ${at320}`, async ({ page }) => {
      await open(page, state, 320);
      const r = await reflow(page);
      expect(r.viewport, 'the viewport is 320 CSS px wide').toBe(320);
      const message = reflowMessage(`reflow ${at320}`, r);
      expect(r.documentScrollWidth, message).toBeLessThanOrEqual(r.viewport);
      expect(r.problems, message).toEqual([]);
    });

    test(`a11y visual text spacing ${at320}`, async ({ page }) => {
      await open(page, state, 320);
      await withTextSpacing(page);
      const lineHeight = await page.evaluate(() => {
        const cs = getComputedStyle(document.querySelector('h1') ?? document.body);
        return parseFloat(cs.lineHeight) / parseFloat(cs.fontSize);
      });
      expect(lineHeight, 'the text-spacing overrides are applied (line-height 1.5)').toBeCloseTo(1.5, 1);
      const clipped = await clippedText(page);
      expect(clipped, `R28 text spacing ${at320}: text clipped or overlapping:${list(clipped)}`).toEqual([]);
    });

    test(`a11y visual 200% text ${at1280}`, async ({ page }) => {
      await open(page, state, 1280);
      const { before, after } = await withDoubleText(page);
      expect(after, `the root font size doubled (${before}px to ${after}px)`).toBeCloseTo(before * 2, 1);
      const r = await reflow(page);
      const clipped = await clippedText(page);
      const message = reflowMessage(`200% text ${at1280}`, r);
      expect(r.documentScrollWidth, message).toBeLessThanOrEqual(r.viewport);
      expect(r.problems, message).toEqual([]);
      expect(clipped, `R28 200% text ${at1280}: text clipped or overlapping:${list(clipped)}`).toEqual([]);
    });
  }
});
