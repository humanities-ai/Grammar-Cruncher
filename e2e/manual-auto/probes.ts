// Detectors for the T25 audit (docs/specs/title-ii-ada/plan.md "### T25.", D-45 A). They record,
// never assert. A false P would put an unchecked claim into the ACR, so anything a probe cannot
// decide is "?" with a reason. probes.spec.ts proves them on synthetic pages.
import type { CDPSession, Page } from '@playwright/test';

export type Verdict = 'P' | 'F' | '?';
export interface Result {
  verdict: Verdict | 'N/A';
  reasons: string[];
}
export interface Control {
  role: string;
  name: string;
}
export interface Stop extends Control {
  focusVisible: boolean;
}
export interface Walk extends Result {
  stops: Stop[];
  unreached: Control[];
  wrapped: boolean;
}

const judge = (fails: string[], unsure: string[] = []): Result => ({
  verdict: fails.length ? 'F' : unsure.length ? '?' : 'P',
  reasons: [...new Set([...fails, ...unsure])],
});

// Runs in the page. Everything it needs is inside it, because only its source is sent over.
function installHelpers() {
  const w = window as any;
  if (w.__probe) return;

  const INTERACTIVE = [
    'a[href]', 'area[href]', 'button', 'input:not([type=hidden])', 'select', 'textarea', 'summary',
    '[tabindex]:not([tabindex^="-"])', '[contenteditable]:not([contenteditable="false"])',
    ...['button', 'link', 'checkbox', 'radio', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
      'option', 'combobox', 'textbox', 'searchbox', 'switch', 'slider', 'spinbutton', 'treeitem',
    ].map((r) => `[role=${r}]`),
  ].join(',');

  const style = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo);
  const rendered = (el: Element) => el.getClientRects().length > 0 && style(el).visibility === 'visible';

  // Drawn for a sighted user: rules out opacity 0 and the "visually hidden" patterns.
  const shown = (el: Element) => {
    if (!rendered(el)) return false;
    for (let a: Element | null = el; a && a !== document.documentElement; a = a.parentElement) {
      const s = style(a);
      if (Number(s.opacity) === 0) return false;
      if (s.clip === 'rect(0px, 0px, 0px, 0px)' || s.clipPath.startsWith('inset(50%') || s.clipPath.startsWith('inset(100%')) return false;
      const r = a.getBoundingClientRect();
      if (s.display !== 'inline' && s.overflow !== 'visible' && a !== document.body && (r.width <= 1 || r.height <= 1)) return false;
    }
    return true;
  };

  // react-modal 3.8 sets no aria-modal: it hides the rest of the page and lays a full overlay.
  const isModal = (d: Element) => {
    if (d.getAttribute('aria-modal') === 'true' || d.matches('dialog:modal')) return true;
    if ([...document.body.children].some((c) => !c.contains(d) && (c.getAttribute('aria-hidden') === 'true' || c.hasAttribute('inert')))) return true;
    for (let a = d.parentElement; a && a !== document.body; a = a.parentElement) {
      const r = a.getBoundingClientRect();
      if (style(a).position === 'fixed' && r.width >= innerWidth - 1 && r.height >= innerHeight - 1) return true;
    }
    return false;
  };
  const modal = () =>
    [...document.querySelectorAll('[role=dialog], [role=alertdialog], dialog')]
      .filter((d) => rendered(d) && isModal(d))
      .pop() ?? null;

  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
  const desc = (el: Element) => {
    const id = el.id && !/\d{4,}|[0-9a-f]{8}-/.test(el.id) ? `#${el.id}` : '';
    const cls = [...el.classList].slice(0, 2).map((c) => `.${c}`).join('');
    const text = clean(el.getAttribute('aria-label') || el.textContent || '').slice(0, 40);
    return `<${el.tagName.toLowerCase()}${id}${cls}>${text ? ` "${text}"` : ''}`;
  };

  const ids = new WeakMap<Element, number>();
  const nodes: Element[] = [];
  const idOf = (el: Element) => {
    if (!ids.has(el)) {
      ids.set(el, nodes.length);
      nodes.push(el);
    }
    return ids.get(el)!;
  };

  w.__probe = { INTERACTIVE, rendered, shown, modal, desc, idOf, nodes, clean };
}

const install = (page: Page) => page.evaluate(installHelpers);

// The next Tab goes to the first control, or the first control of an open modal (where a real
// user's focus already is).
export async function focusDocumentStart(page: Page): Promise<void> {
  await install(page);
  await page.evaluate(() => {
    const p = (window as any).__probe;
    const root: Element = p.modal() ?? document.body;
    const mark = document.createElement('span');
    mark.id = '__probe-start';
    mark.tabIndex = -1;
    root.prepend(mark);
    mark.focus();
  });
}
const dropStartMark = (page: Page) =>
  page.evaluate(() => document.getElementById('__probe-start')?.remove());

async function describe(page: Page, cdp: CDPSession, id: number): Promise<Control> {
  const { result } = await cdp.send('Runtime.evaluate', { expression: `window.__probe.nodes[${id}]` });
  const { nodes } = await cdp.send('Accessibility.getPartialAXTree', {
    objectId: result.objectId,
    fetchRelatives: false,
  });
  const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();
  return { role: clean(nodes[0]?.role?.value), name: clean(nodes[0]?.name?.value) };
}

// Outline and box-shadow of everything that could carry a control's focus ring: itself, its
// wrappers, a sibling or label standing in for a hidden input, and their pseudo-elements.
function focusStyles(id: number) {
  const p = (window as any).__probe;
  const el: Element = p.nodes[id];
  if (!el?.isConnected) return null;
  const carriers: Element[] = [el];
  let a = el.parentElement;
  for (let i = 0; i < 3 && a && a !== document.body; i++, a = a.parentElement) carriers.push(a);
  for (const s of [el.previousElementSibling, el.nextElementSibling]) {
    if (s && !s.matches(p.INTERACTIVE)) carriers.push(s);
  }
  carriers.push(...Array.from((el as HTMLInputElement).labels ?? []));
  return carriers.flatMap((c) =>
    [undefined, '::before', '::after'].map((pseudo) => {
      const s = getComputedStyle(c, pseudo);
      const outline =
        s.outlineStyle === 'none' || parseFloat(s.outlineWidth) === 0 || /rgba\(.*, 0\)$/.test(s.outlineColor)
          ? 'none'
          : `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} ${s.outlineOffset}`;
      return {
        key: `${p.idOf(c)}${pseudo ?? ''}`,
        visible: p.shown(c) && (!pseudo || s.content !== 'none'),
        ring: `${outline}|${s.boxShadow}`,
        other: [s.borderColor, s.borderWidth, s.backgroundColor, s.color, s.textDecorationLine].join('|'),
      };
    }),
  );
}
type FocusStyles = NonNullable<ReturnType<typeof focusStyles>>;

function indicator(focused: FocusStyles, rest: FocusStyles): 'ring' | 'other' | 'none' {
  const before = new Map(rest.map((s) => [s.key, s]));
  const changed = (k: 'ring' | 'other') =>
    focused.some((s) => s.visible && before.has(s.key) && before.get(s.key)![k] !== s[k]);
  return changed('ring') ? 'ring' : changed('other') ? 'other' : 'none';
}

// The active element's id, or -1 when focus has left the document.
const activeId = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement || el.id === '__probe-start') return -1;
    return (window as any).__probe.idOf(el) as number;
  });

const openModal = (page: Page) =>
  page.evaluate(() => {
    const p = (window as any).__probe;
    const m = p.modal();
    return m ? { id: p.idOf(m) as number, label: p.desc(m) as string } : null;
  });

const isOpen = (page: Page, id: number) =>
  page.evaluate((i) => {
    const p = (window as any).__probe;
    const el: Element = p.nodes[i];
    return el.isConnected && p.shown(el);
  }, id);

// Waits out a closing animation before calling a popup still open.
async function closesOnEscape(page: Page, id: number): Promise<boolean> {
  await page.keyboard.press('Escape');
  for (let i = 0; i < 10; i++) {
    if (!(await isOpen(page, id))) return true;
    await page.waitForTimeout(100);
  }
  return false;
}

export async function keyboardWalk(page: Page, { maxStops = 200 } = {}): Promise<Walk> {
  await install(page);
  // A transition would leave the ring half drawn when it is read.
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  const cdp = await page.context().newCDPSession(page);
  const fails: string[] = [];
  const unsure: string[] = [];
  const modal = await openModal(page);

  await focusDocumentStart(page);
  // Read before anything is focused; elements that appear later are read after the walk.
  const restBefore = new Map<number, FocusStyles>();
  const initial: number[] = await page.evaluate(() => {
    const p = (window as any).__probe;
    return [...document.querySelectorAll(p.INTERACTIVE)].map((el) => p.idOf(el));
  });
  for (const id of initial) {
    const s = await page.evaluate(focusStyles, id);
    if (s) restBefore.set(id, s);
  }

  // A popup's controls are gone once focus leaves it, so each is read again as focus moves on.
  const restAfter = new Map<number, FocusStyles>();
  const readRest = async (id?: number) => {
    const s = id === undefined ? null : await page.evaluate(focusStyles, id);
    if (s) restAfter.set(id!, s);
  };
  const order: number[] = [];
  const stops: (Control & { focused: FocusStyles | null })[] = [];
  const label = async (id: number) => page.evaluate((i) => (window as any).__probe.desc((window as any).__probe.nodes[i]) as string, id);
  let wrapped = false;
  let trapped = false;
  let cut = false;
  let stuck = 0;
  for (let first = true; ; first = false) {
    await page.keyboard.press('Tab');
    if (first) await dropStartMark(page);
    const id = await activeId(page);
    if (id === -1) {
      wrapped = true;
      break;
    }
    const at = order.indexOf(id);
    if (at !== -1 && at === order.length - 1) {
      // A date input takes several Tabs to leave; a modal with one control keeps focus on it.
      if (++stuck < 4) continue;
      if (modal && order.length === 1) wrapped = true;
      else {
        trapped = true;
        fails.push(`focus trap: Tab does not leave ${await label(id)}`);
      }
      break;
    }
    stuck = 0;
    await readRest(order[order.length - 1]);
    if (at === 0) {
      wrapped = true;
      break;
    }
    if (at > 0) {
      trapped = true;
      const loop = await Promise.all(order.slice(at).map(label));
      fails.push(`focus trap: Tab cycles without returning to the start: ${loop.join(' -> ')}`);
      break;
    }
    if (order.length === maxStops) {
      cut = true;
      unsure.push(`walk stopped at ${maxStops} stops before focus wrapped`);
      break;
    }
    order.push(id);
    stops.push({ ...(await describe(page, cdp, id)), focused: await page.evaluate(focusStyles, id) });
  }

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const result: Stop[] = [];
  for (const [i, stop] of stops.entries()) {
    const rest = restBefore.get(order[i]) ?? restAfter.get(order[i]) ?? (await page.evaluate(focusStyles, order[i]));
    const seen = stop.focused && rest ? indicator(stop.focused, rest) : null;
    const who = `${stop.role} "${stop.name}" ${(await label(order[i])).split(' "')[0]}`;
    if (seen === 'none') fails.push(`no visible focus indicator: ${who}`);
    if (seen === 'other') unsure.push(`focus changes only colour or border, not outline or box-shadow: ${who}`);
    if (seen === null) unsure.push(`focus indicator not read, the element was replaced: ${who}`);
    result.push({ role: stop.role, name: stop.name, focusVisible: seen === 'ring' });
  }

  const unreached: Control[] = [];
  if (!cut) {
    for (const id of await unreachedIds(page, order, modal?.id)) {
      const control = await describe(page, cdp, id);
      unreached.push(control);
      fails.push(`unreached by keyboard: ${control.role} "${control.name}" ${(await label(id)).split(' "')[0]}`);
    }
  }

  for (const what of await pointerOnly(page)) {
    unsure.push(`has a pointer cursor but is not a control, so a keyboard equivalent cannot be checked: ${what}`);
  }

  if (modal && wrapped && !trapped && (await isOpen(page, modal.id))) {
    // The style reads above blurred it, and a dialog only hears keys from inside.
    await page.evaluate((i) => (window as any).__probe.nodes[i]?.focus(), order[0] ?? modal.id);
    if (!(await closesOnEscape(page, modal.id))) {
      fails.push(`focus is held in a dialog that Escape does not close: ${modal.label}`);
    }
  }
  await cdp.detach();
  return { ...judge(fails, unsure), stops: result, unreached, wrapped };
}

// Controls no Tab stop covered, after giving each composite widget its arrow keys.
async function unreachedIds(page: Page, order: number[], modalId?: number): Promise<number[]> {
  const COMPOSITE = '[role=tablist], [role=radiogroup], [role=menu], [role=menubar], [role=listbox], [role=grid], [role=treegrid], [role=tree], [role=toolbar]';
  const candidates = await page.evaluate(
    ({ order, modalId }) => {
      const p = (window as any).__probe;
      const scope: Element = modalId === undefined ? document.body : p.nodes[modalId];
      const reached = order.map((i) => p.nodes[i] as HTMLInputElement);
      return [...scope.querySelectorAll(p.INTERACTIVE)]
        .filter((el) => {
          if (reached.includes(el as HTMLInputElement)) return false;
          // ARIA 1.1 combobox: the role sits on a wrapper and the input inside takes the focus.
          if (el.matches('[role=combobox]:not([tabindex]):not(input, select, button)') && reached.some((o) => el.contains(o) && o.matches('input, textarea'))) return false;
          if (!p.rendered(el) || el.matches(':disabled') || el.closest('[aria-disabled="true"], [inert], [aria-hidden="true"]')) return false;
          const r = el as HTMLInputElement;
          return !(r.type === 'radio' && r.name && reached.some((o) => o.type === 'radio' && o.name === r.name && o.form === r.form));
        })
        .map((el) => p.idOf(el) as number);
    },
    { order, modalId },
  );

  const covered = new Set<number>();
  const groups = await page.evaluate(
    ({ candidates, order, COMPOSITE }) => {
      const p = (window as any).__probe;
      const containers = new Set<Element>(
        candidates.map((i) => (p.nodes[i] as Element).closest(COMPOSITE)).filter(Boolean) as Element[],
      );
      return [...containers].map((box) => {
        const entries = order.filter((i) => {
          const el: Element = p.nodes[i];
          if (box.contains(el) || el.contains(box)) return true;
          const controls = `${el.getAttribute('aria-controls') ?? ''} ${el.getAttribute('aria-owns') ?? ''}`.split(/\s+/);
          if (controls.some((id) => id && document.getElementById(id)?.contains(box))) return true;
          return el.matches('[role=combobox], input') && el.parentElement === box.parentElement;
        });
        return { entries: entries.slice(0, 2), size: box.querySelectorAll(p.INTERACTIVE).length };
      });
    },
    { candidates, order, COMPOSITE },
  );
  for (const { entries, size } of groups) {
    for (const entry of entries) {
      await page.evaluate((i) => (window as any).__probe.nodes[i].focus(), entry);
      for (const key of ['ArrowDown', 'ArrowRight']) {
        for (let n = 0; n <= Math.min(size, 60); n++) {
          await page.keyboard.press(key);
          const hit = await page.evaluate(() => {
            const p = (window as any).__probe;
            const el = document.activeElement;
            if (!el) return [];
            const active = document.getElementById(el.getAttribute('aria-activedescendant') ?? '');
            return [el, active].filter(Boolean).map((e) => p.idOf(e) as number);
          });
          hit.forEach((i: number) => covered.add(i));
        }
      }
    }
  }

  return page.evaluate(
    ({ candidates, covered }) => {
      const p = (window as any).__probe;
      const text = (el: Element) => `${el.tagName}|${el.getAttribute('role')}|${el.getAttribute('aria-label')}|${el.textContent}`;
      const got = new Set(covered.map((i) => text(p.nodes[i])));
      // Arrow keys can re-render a list, so a replaced node is matched by what it said.
      return candidates.filter((i) => !covered.includes(i) && (p.nodes[i].isConnected || !got.has(text(p.nodes[i]))));
    },
    { candidates, covered: [...covered] },
  );
}

// Clickable-looking elements that no role or tag makes a control: the accessibility tree does not
// say whether they act, so they cannot be passed or failed here.
const pointerOnly = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const p = (window as any).__probe;
    const scope: Element = p.modal() ?? document.body;
    const control = `${p.INTERACTIVE}, label, [tabindex]`;
    return [...scope.querySelectorAll('*')]
      .filter(
        (el) =>
          getComputedStyle(el).cursor === 'pointer' &&
          getComputedStyle(el.parentElement!).cursor !== 'pointer' &&
          !el.closest(control) &&
          !el.querySelector(control) &&
          p.shown(el),
      )
      .map((el) => p.desc(el).split(' "')[0] as string);
  });

// Every open dialog or popup list must close on Escape.
export async function escapeCloses(page: Page): Promise<Result> {
  await install(page);
  const popups = await page.evaluate(() => {
    const p = (window as any).__probe;
    return [...document.querySelectorAll('[role=dialog], [role=alertdialog], dialog[open], [role=listbox], [role=menu]')]
      .filter((el) => p.shown(el))
      .flatMap((el) => {
        const isList = el.matches('[role=listbox], [role=menu]');
        if (isList && ![...el.querySelectorAll('[role=option], [role^=menuitem]')].some((o) => p.rendered(o))) return [];
        // The id an input controls may sit on a wrapper of the list.
        let owner: Element | null = null;
        for (let a: Element | null = el, i = 0; a && i < 3 && !owner; a = a.parentElement, i++) {
          if (!a.id) continue;
          const ref = `[aria-controls~="${CSS.escape(a.id)}"], [aria-owns~="${CSS.escape(a.id)}"]`;
          owner = [...document.querySelectorAll(ref)].find((o) => o.matches('input, button, select, [tabindex]')) ?? document.querySelector(ref);
        }
        const floating = ['absolute', 'fixed'].includes(getComputedStyle(el).position);
        return [{
          id: p.idOf(el) as number,
          owner: owner ? (p.idOf(owner) as number) : null,
          label: p.desc(el) as string,
          unsure: isList && !owner && !floating,
        }];
      })
      .reverse();
  });
  if (!popups.length) return { verdict: 'N/A', reasons: [] };

  const fails: string[] = [];
  const unsure: string[] = [];
  for (const popup of popups) {
    if (!(await isOpen(page, popup.id))) continue;
    if (popup.unsure) {
      unsure.push(`cannot tell whether this list is a popup that Escape should close: ${popup.label}`);
      continue;
    }
    // Escape is pressed where a keyboard user would be: inside the popup or on its owner.
    await page.evaluate(({ id, owner }) => {
      const p = (window as any).__probe;
      const el: HTMLElement = p.nodes[id];
      const from = document.activeElement;
      if (el.contains(from) || (owner !== null && p.nodes[owner].contains(from))) return;
      const target: HTMLElement | null = owner !== null ? p.nodes[owner] : el.querySelector(p.INTERACTIVE);
      target?.focus();
    }, popup);
    if (!(await closesOnEscape(page, popup.id))) fails.push(`Escape does not close ${popup.label}`);
  }
  return judge(fails, unsure);
}

export async function applyTextSpacing(page: Page): Promise<void> {
  await page.addStyleTag({
    content: `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
      p { margin-bottom: 2em !important; }`,
  });
}

function inspectLayout() {
  const p = (window as any).__probe;
  const fails: string[] = [];
  const unsure: string[] = [];
  const html = document.documentElement;
  const vw = html.clientWidth;
  const vh = html.clientHeight;
  const style = (el: Element) => getComputedStyle(el);
  const locks = (axis: 'overflowX' | 'overflowY') => {
    const own = style(html)[axis];
    return ['hidden', 'clip'].includes(own === 'visible' ? style(document.body)[axis] : own);
  };
  const locked = { x: locks('overflowX'), y: locks('overflowY') };
  const scope: Element = p.modal() ?? document.body;
  const name = (el: Element) => p.desc(el) as string;

  // Page-level horizontal scroll. A data table is exempt (WCAG 1.4.10), so take tables out and
  // measure again.
  const wide = () => document.scrollingElement!.scrollWidth > vw + 1;
  if (!locked.x && wide()) {
    const tables = [...document.querySelectorAll<HTMLElement>('table:not([role=presentation]):not([role=none]), [role=table], [role=grid]')];
    const saved = tables.map((t) => t.getAttribute('style'));
    tables.forEach((t) => t.style.setProperty('display', 'none', 'important'));
    if (wide()) {
      const contained = (el: Element) => {
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          if (style(a).overflowX !== 'visible') return true;
        }
        return false;
      };
      const over = [...document.body.querySelectorAll('*')].filter(
        (el) => p.shown(el) && style(el).position !== 'fixed' && el.getBoundingClientRect().right + scrollX > vw + 1 && !contained(el),
      );
      const leaves = over.filter((el) => !over.some((o) => o !== el && el.contains(o)));
      if (!leaves.length) unsure.push('page scrolls horizontally but no element could be named');
      leaves.slice(0, 5).forEach((el) => fails.push(`page scrolls horizontally: ${name(el)}`));
    }
    tables.forEach((t, i) => (saved[i] === null ? t.removeAttribute('style') : t.setAttribute('style', saved[i]!)));
  }

  // Where a text line ends up after every clipping ancestor: cut, gone entirely, or fine.
  const clip = (line: DOMRect, from: Element): { cut?: Element | string; outside?: boolean } => {
    const box = { l: line.left, r: line.right, t: line.top, b: line.bottom };
    const slackY = Math.max(2, (line.bottom - line.top) * 0.2);
    const axis = (lo: 'l' | 't', hi: 'r' | 'b', min: number, max: number, mode: string, slack: number) => {
      if (mode === 'auto' || mode === 'scroll') {
        // Reachable by scrolling: what the outer boxes see is the scroller's window.
        const len = Math.min(box[hi] - box[lo], max - min);
        box[lo] = Math.min(Math.max(box[lo], min), max - len);
        box[hi] = box[lo] + len;
        return 'fits';
      }
      if (mode !== 'hidden' && mode !== 'clip') return 'fits';
      if (max - min <= 1) return 'collapsed';
      if (box[hi] <= min || box[lo] >= max) return 'outside';
      return box[lo] < min - slack || box[hi] > max + slack ? 'cut' : 'fits';
    };
    let a: Element | null = from;
    let fixed = false;
    while (a && a !== document.body && a !== html) {
      const s = style(a);
      if (s.display !== 'inline' && s.display !== 'contents') {
        const r = a.getBoundingClientRect();
        const l = r.left + a.clientLeft;
        const t = r.top + a.clientTop;
        for (const found of [
          axis('l', 'r', l, l + a.clientWidth, s.overflowX, 1.5),
          axis('t', 'b', t, t + a.clientHeight, s.overflowY, slackY),
        ]) {
          if (found === 'collapsed') return {};
          if (found === 'outside') return { outside: true };
          if (found === 'cut') return { cut: a };
        }
      }
      if (s.position === 'fixed') {
        fixed = true;
        break;
      }
      let up: Element | null = a.parentElement;
      // An absolute box escapes the overflow of ancestors that do not contain it.
      if (s.position === 'absolute') {
        while (up && up !== document.body && style(up).position === 'static' && style(up).transform === 'none') up = up.parentElement;
      }
      a = up;
    }
    if (fixed || locked.x) {
      if (box.r <= 0 || box.l >= vw) return { outside: true };
      if (box.l < -1.5 || box.r > vw + 1.5) return { cut: 'the window' };
    } else if (box.r + scrollX <= 0) return { outside: true };
    if (fixed || locked.y) {
      if (box.b <= 0 || box.t >= vh) return { outside: true };
      if (box.t < -slackY || box.b > vh + slackY) return { cut: 'the window' };
    } else if (box.b + scrollY <= 0) return { outside: true };
    return {};
  };

  const still = document.createElement('style');
  still.textContent = '*, *::before, *::after { transition: none !important; }';
  document.head.append(still);
  const scrolled = [...document.querySelectorAll('*')].map((el) => [el, el.scrollLeft, el.scrollTop] as const);
  const home = [scrollX, scrollY] as const;

  // A skip link waits off screen until it has focus; that is not lost text.
  const revealedByFocus = (el: Element, textNode: Node) => {
    const control = el.closest(p.INTERACTIVE) as HTMLElement | null;
    if (!control) return false;
    const before = document.activeElement as HTMLElement | null;
    control.focus();
    const ok = document.activeElement === control && lines(textNode).every((line) => {
      const found = clip(line, el);
      return !found.cut && !found.outside;
    });
    control.blur();
    before?.focus({ preventScroll: true });
    return ok;
  };

  // Elements to hit-test, each with a way to get its current boxes.
  const targets = new Map<Element, Node[]>();
  const clipped = new Set<Element>();
  const lines = (node: Node) => {
    if (node instanceof Element) return [...node.getClientRects()];
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
  };
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement!;
    if (!node.textContent!.trim() || el.closest('script, style, noscript, option, textarea') || !p.shown(el)) continue;
    const found = lines(node).map((line) => clip(line, el));
    const lost = found.filter((f) => f.outside).length;
    // Some lines in view and the rest outside the box is cut-off text, not a hidden block.
    const cutBy = found.find((f) => f.cut)?.cut ?? (lost && lost < found.length ? 'its box' : null);
    if (cutBy) {
      clipped.add(el);
      const by = typeof cutBy === 'string' ? cutBy : name(cutBy).split(' "')[0];
      fails.push(`text is clipped: ${name(el)} by ${by}`);
    } else if (lost) {
      clipped.add(el);
      if (revealedByFocus(el, node)) continue;
      if (!el.closest('[aria-hidden="true"], [inert]')) {
        unsure.push(`text lies wholly outside its clipping box, hidden on purpose or lost: ${name(el)}`);
      }
    }
    if (!clipped.has(el)) targets.set(el, [...(targets.get(el) ?? []), node]);
  }
  for (const el of scope.querySelectorAll('input:not([type=hidden]), select, textarea, button, a[href], [role=button]')) {
    if (!targets.has(el) && !clipped.has(el) && p.shown(el) && !el.textContent!.trim()) targets.set(el, [el]);
  }

  // Does this hit actually hide what is under it, or is it a transparent box?
  const paints = (hit: Element, target: Element, x: number, y: number) => {
    for (const n of hit.childNodes) {
      if (n.nodeType === 3 && n.textContent!.trim() && lines(n).some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) return true;
    }
    for (let a: Element | null = hit; a && !a.contains(target); a = a.parentElement) {
      const s = style(a);
      if (Number(s.opacity) === 0) return false;
      if (s.backgroundImage !== 'none' || !/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor)) return true;
      if (a.matches('img, svg, canvas, video, iframe, input, select, textarea')) return true;
    }
    return false;
  };
  const coverer = (target: Element, x: number, y: number): Element | null => {
    const POPUP = '[role=listbox], [role=menu], [role=tooltip], [role=dialog], [role=alertdialog]';
    for (const hit of document.elementsFromPoint(x, y)) {
      if (target.contains(hit) || hit.contains(target)) return null;
      const label = hit.closest('label');
      if (label && label.control === target) return null;
      // An open popup is meant to lie over the page until dismissed.
      const popup = hit.closest(POPUP);
      if (popup && !popup.contains(target)) return null;
      if (paints(hit, target, x, y)) return hit;
    }
    return null;
  };

  const hitAll = document.createElement('style');
  hitAll.textContent = '*, *::before, *::after { pointer-events: auto !important; }';
  document.head.append(hitAll);
  for (const [el, nodes] of targets) {
    let over: Element | null = null;
    // A sticky bar can cover one scroll position; content is lost only if none shows it.
    for (const block of ['center', 'start', 'end'] as const) {
      el.scrollIntoView({ block, inline: 'nearest', behavior: 'instant' as ScrollBehavior });
      over = null;
      for (const line of nodes.flatMap(lines)) {
        const fractions = nodes[0] === el ? [0.5] : [0.1, 0.5, 0.9];
        for (const f of fractions) {
          const x = line.left + line.width * f;
          const y = line.top + line.height / 2;
          if (x >= 0 && x < vw && y >= 0 && y < vh) over ??= coverer(el, x, y);
        }
      }
      if (!over) break;
    }
    if (over) fails.push(`covered: ${name(el)} by ${name(over).split(' "')[0]}`);
  }
  hitAll.remove();
  still.remove();
  for (const [el, left, top] of scrolled) {
    if (el.scrollLeft !== left) el.scrollLeft = left;
    if (el.scrollTop !== top) el.scrollTop = top;
  }
  window.scrollTo(home[0], home[1]);
  return { fails, unsure };
}

export async function layoutCheck(page: Page): Promise<Result> {
  await install(page);
  const { fails, unsure } = await page.evaluate(inspectLayout);
  return judge(fails, unsure);
}
