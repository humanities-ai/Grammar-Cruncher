// Proves the T25 detectors on small synthetic pages (docs/specs/title-ii-ada/plan.md "### T25.",
// D-45 A). The recorder only records, so a detector that misses a defect would put a false "P" in
// the audit: every known-bad page here must be an F that names the offending element.
import { expect, test, type Page } from '@playwright/test';
import {
  applyTextSpacing,
  escapeCloses,
  keyboardWalk,
  layoutCheck,
  type Verdict,
} from './probes';

const DESKTOP = { width: 1280, height: 800 };
const ZOOM_400 = { width: 320, height: 256 };

test.use({ viewport: DESKTOP });

const show = (page: Page, body: string, css = '') =>
  page.setContent(
    `<!doctype html><html lang="en"><head><title>Probe page</title><style>
      body { margin: 8px; font: 16px/1.2 sans-serif; }
      :focus-visible { outline: 2px solid rgb(0, 60, 200); outline-offset: 2px; }
      ${css}
    </style></head><body>${body}</body></html>`,
  );

type Result = { verdict: Verdict | 'N/A'; reasons: string[] };

// The reasons are the failure message, so a wrong verdict explains itself.
const expectVerdict = (r: Result, verdict: Verdict | 'N/A') =>
  expect(r.verdict, `reasons: ${JSON.stringify(r.reasons)}`).toBe(verdict);

// A reason may name its element by text, accessible name or id. Ids start with "el-" so that a
// reason's own wording ("trap", "too wide") can't match by accident.
const expectFail = (r: Result, offender: RegExp) => {
  expectVerdict(r, 'F');
  expect(r.reasons.join('\n')).toMatch(offender);
};

const names = (list: { name: string }[]) => list.map((e) => e.name);

// Focus stays inside the dialog while it is open. The listener is on the document, so Tab from the
// document start also lands inside.
const modal = ({ escape, inside = '' }: { escape: boolean; inside?: string }) => `
  <button>Background action</button>
  <div role="dialog" aria-modal="true" aria-label="Edit word" id="el-dialog">
    <button id="save">Save word</button>
    ${inside}
    <button id="cancel">Cancel edit</button>
  </div>
  <script>
    const dlg = document.getElementById('el-dialog');
    const stops = [document.getElementById('save'), document.getElementById('cancel')];
    stops[0].focus();
    document.addEventListener('keydown', (e) => {
      if (!dlg.isConnected) return;
      if (e.key === 'Escape' && ${escape}) dlg.remove();
      if (e.key === 'Tab') {
        e.preventDefault();
        const at = stops.indexOf(document.activeElement);
        const next = at === -1 ? 0 : at + (e.shiftKey ? -1 : 1);
        stops[(next + stops.length) % stops.length].focus();
      }
    });
  </script>`;

const tablist = ({ arrows }: { arrows: boolean }) => `
  <div role="tablist" aria-label="Word types">
    <button role="tab" aria-selected="true" tabindex="0">Nouns</button>
    <button role="tab" aria-selected="false" tabindex="-1">Verbs</button>
    <button role="tab" aria-selected="false" tabindex="-1">Adjectives</button>
  </div>
  <button>After tabs</button>
  <script>
    const tabs = [...document.querySelectorAll('[role=tab]')];
    document.querySelector('[role=tablist]').addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step || !${arrows}) return;
      e.preventDefault();
      const next = (tabs.indexOf(document.activeElement) + step + tabs.length) % tabs.length;
      tabs.forEach((t, i) => {
        t.tabIndex = i === next ? 0 : -1;
        t.setAttribute('aria-selected', String(i === next));
      });
      tabs[next].focus();
    });
  </script>`;

const combobox = ({ escape }: { escape: boolean }) => `
  <input id="cb" role="combobox" aria-label="Find word" aria-expanded="true"
         aria-controls="el-list" aria-autocomplete="list">
  <ul role="listbox" id="el-list" aria-label="Suggestions">
    <li role="option" id="o0" aria-selected="false">Hund</li>
    <li role="option" id="o1" aria-selected="false">Katze</li>
  </ul>
  <script>
    const cb = document.getElementById('cb');
    const list = document.getElementById('el-list');
    const options = [...list.children];
    let at = -1;
    cb.focus();
    cb.addEventListener('keydown', (e) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) {
        e.preventDefault();
        at = (at + step + options.length) % options.length;
        options.forEach((o, i) => o.setAttribute('aria-selected', String(i === at)));
        cb.setAttribute('aria-activedescendant', options[at].id);
      }
      if (e.key === 'Escape' && ${escape}) {
        list.hidden = true;
        cb.setAttribute('aria-expanded', 'false');
        cb.removeAttribute('aria-activedescendant');
      }
    });
  </script>`;

test.describe('keyboardWalk', () => {
  test('good: native controls are all reached, in order, and focus wraps', async ({ page }) => {
    await show(
      page,
      `<a href="#x">Home</a>
       <label>Spelling <input></label>
       <button>Save</button>`,
    );
    const r = await keyboardWalk(page);
    expectVerdict(r, 'P');
    expect(r.stops).toEqual([
      { role: 'link', name: 'Home', focusVisible: true },
      { role: 'textbox', name: 'Spelling', focusVisible: true },
      { role: 'button', name: 'Save', focusVisible: true },
    ]);
    expect(r.unreached).toEqual([]);
    expect(r.wrapped).toBe(true);
  });

  test('good: starts at the document start even when a later control has focus', async ({
    page,
  }) => {
    await show(page, '<button>First</button><button>Second</button><button>Third</button>');
    await page.getByRole('button', { name: 'Third' }).focus();
    const r = await keyboardWalk(page);
    expectVerdict(r, 'P');
    expect(names(r.stops)).toEqual(['First', 'Second', 'Third']);
  });

  test('good: hidden and disabled controls are not reported as unreached', async ({ page }) => {
    await show(
      page,
      `<button>Usable</button>
       <button disabled>Disabled one</button>
       <button style="display: none">Hidden one</button>`,
    );
    const r = await keyboardWalk(page);
    expectVerdict(r, 'P');
    expect(names(r.stops)).toEqual(['Usable']);
    expect(r.unreached).toEqual([]);
  });

  test('bad: a div with role=button and no tabindex is unreached', async ({ page }) => {
    await show(
      page,
      '<button>Before</button><div role="button">Delete row</div><button>After</button>',
    );
    const r = await keyboardWalk(page);
    expectFail(r, /Delete row/);
    expect(r.unreached).toEqual([{ role: 'button', name: 'Delete row' }]);
    expect(names(r.stops)).toEqual(['Before', 'After']);
  });

  test('bad: a native button with tabindex=-1 outside any composite is unreached', async ({
    page,
  }) => {
    await show(page, '<button>Before</button><button tabindex="-1">Skipped action</button>');
    const r = await keyboardWalk(page);
    expectFail(r, /Skipped action/);
    expect(r.unreached).toEqual([{ role: 'button', name: 'Skipped action' }]);
  });

  test('bad: outline none with no replacement has no visible focus', async ({ page }) => {
    await show(
      page,
      '<button>Ringed</button><button id="el-bare">Ringless</button>',
      '#el-bare:focus { outline: none; }',
    );
    const r = await keyboardWalk(page);
    expectFail(r, /Ringless|el-bare/);
    expect(r.stops).toEqual([
      { role: 'button', name: 'Ringed', focusVisible: true },
      { role: 'button', name: 'Ringless', focusVisible: false },
    ]);
    expect(r.unreached).toEqual([]);
  });

  test('good: a box-shadow-only focus ring is visible focus', async ({ page }) => {
    await show(
      page,
      '<button>Shadow ring</button>',
      'button:focus-visible { outline: none; box-shadow: 0 0 0 3px rgb(0, 60, 200); }',
    );
    const r = await keyboardWalk(page);
    expectVerdict(r, 'P');
    expect(r.stops).toEqual([{ role: 'button', name: 'Shadow ring', focusVisible: true }]);
  });

  test('bad: a box-shadow that is there without focus too is not an indicator', async ({
    page,
  }) => {
    await show(
      page,
      '<button id="el-card">Raised card</button>',
      '#el-card { box-shadow: 0 2px 6px rgb(0, 0, 0); } #el-card:focus { outline: none; }',
    );
    const r = await keyboardWalk(page);
    expectFail(r, /Raised card|el-card/);
    expect(r.stops[0]).toEqual({ role: 'button', name: 'Raised card', focusVisible: false });
  });

  test('bad: a keydown handler that swallows Tab is a trap', async ({ page }) => {
    await show(
      page,
      `<button>Before</button>
       <input id="el-trap" aria-label="Sticky field">
       <button>Past the field</button>
       <script>
         document.getElementById('el-trap').addEventListener('keydown', (e) => {
           if (e.key === 'Tab') e.preventDefault();
         });
       </script>`,
    );
    const r = await keyboardWalk(page);
    expectFail(r, /Sticky field|el-trap/);
    expect(r.wrapped).toBe(false);
    expect(names(r.unreached)).toContain('Past the field');
  });

  test('bad: focus cycling between two controls outside a dialog is a trap', async ({ page }) => {
    await show(
      page,
      `<button>Before</button>
       <button id="a">Loop one</button><button id="b">Loop two</button>
       <button>Past the pair</button>
       <script>
         const a = document.getElementById('a');
         const b = document.getElementById('b');
         b.addEventListener('keydown', (e) => {
           if (e.key === 'Tab') { e.preventDefault(); a.focus(); }
         });
       </script>`,
    );
    const r = await keyboardWalk(page);
    expectFail(r, /Loop one|Loop two/);
    expect(r.wrapped).toBe(false);
    expect(names(r.unreached)).toContain('Past the pair');
  });

  test('a walk cut short by maxStops is never a P', async ({ page }) => {
    await show(page, [1, 2, 3, 4, 5].map((n) => `<button>Button ${n}</button>`).join(''));
    const r = await keyboardWalk(page, { maxStops: 3 });
    expect(names(r.stops)).toEqual(['Button 1', 'Button 2', 'Button 3']);
    expect(r.wrapped).toBe(false);
    expect(r.verdict).not.toBe('P');
  });

  test('good: a modal that contains focus and closes on Escape is not a trap', async ({
    page,
  }) => {
    await show(page, modal({ escape: true }));
    const r = await keyboardWalk(page);
    expectVerdict(r, 'P');
    expect(new Set(names(r.stops))).toEqual(new Set(['Save word', 'Cancel edit']));
    expect(r.unreached).toEqual([]);
  });

  test('bad: a modal that contains focus and ignores Escape is a trap', async ({ page }) => {
    await show(page, modal({ escape: false }));
    expectFail(await keyboardWalk(page), /Edit word|el-dialog/);
  });

  test('bad: an unreachable control inside a well-behaved modal is still reported', async ({
    page,
  }) => {
    await show(page, modal({ escape: true, inside: '<div role="button">Delete word</div>' }));
    const r = await keyboardWalk(page);
    expectFail(r, /Delete word/);
    expect(r.unreached).toEqual([{ role: 'button', name: 'Delete word' }]);
  });

  test('good: the unchecked radios of a group are not unreached', async ({ page }) => {
    await show(
      page,
      `<fieldset><legend>Gender</legend>
         <label><input type="radio" name="g" checked> Masculine</label>
         <label><input type="radio" name="g"> Feminine</label>
         <label><input type="radio" name="g"> Neuter</label>
       </fieldset>
       <button>Next</button>`,
    );
    const r = await keyboardWalk(page);
    expectVerdict(r, 'P');
    expect(names(r.stops)).toEqual(['Masculine', 'Next']);
    expect(r.unreached).toEqual([]);
  });

  test('good: roving-tabindex tabs reached by arrow keys are not unreached', async ({ page }) => {
    await show(page, tablist({ arrows: true }));
    const r = await keyboardWalk(page);
    expectVerdict(r, 'P');
    expect(r.unreached).toEqual([]);
  });

  test('bad: tabindex=-1 tabs that no arrow key reaches are unreached', async ({ page }) => {
    await show(page, tablist({ arrows: false }));
    const r = await keyboardWalk(page);
    expectFail(r, /Verbs/);
    expect(r.unreached).toEqual([
      { role: 'tab', name: 'Verbs' },
      { role: 'tab', name: 'Adjectives' },
    ]);
  });

  test('good: listbox options reached through aria-activedescendant are not unreached', async ({
    page,
  }) => {
    await show(page, combobox({ escape: true }));
    const r = await keyboardWalk(page);
    expectVerdict(r, 'P');
    expect(r.unreached).toEqual([]);
  });
});

test.describe('escapeCloses', () => {
  test('N/A when no dialog or listbox is open', async ({ page }) => {
    await show(
      page,
      `<button>Open</button>
       <div role="dialog" aria-label="Closed dialog" style="display: none">Hidden</div>
       <ul role="listbox" aria-label="Closed list" hidden><li role="option">Hund</li></ul>`,
    );
    expectVerdict(await escapeCloses(page), 'N/A');
  });

  test('good: an ARIA modal that Escape closes', async ({ page }) => {
    await show(page, modal({ escape: true }));
    expectVerdict(await escapeCloses(page), 'P');
  });

  test('good: a native modal dialog', async ({ page }) => {
    await show(
      page,
      `<dialog aria-label="Native dialog"><button>OK</button></dialog>
       <script>document.querySelector('dialog').showModal();</script>`,
    );
    expectVerdict(await escapeCloses(page), 'P');
  });

  test('bad: a dialog that ignores Escape', async ({ page }) => {
    await show(page, modal({ escape: false }));
    expectFail(await escapeCloses(page), /Edit word|el-dialog/);
  });

  test('good: an open listbox that Escape closes', async ({ page }) => {
    await show(page, combobox({ escape: true }));
    expectVerdict(await escapeCloses(page), 'P');
  });

  test('bad: an open listbox that ignores Escape', async ({ page }) => {
    await show(page, combobox({ escape: false }));
    expectFail(await escapeCloses(page), /Suggestions|el-list/);
  });
});

test.describe('layoutCheck', () => {
  const ORDINARY = `
    <h1>Word list</h1>
    <p>Short text that wraps at any width.</p>
    <div style="overflow: hidden">Fits its box</div>
    <button><span>Save</span></button>`;

  for (const viewport of [DESKTOP, ZOOM_400]) {
    test(`good: an ordinary page at ${viewport.width} px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await show(page, ORDINARY);
      expectVerdict(await layoutCheck(page), 'P');
    });
  }

  test('bad: a fixed-width div scrolls the page at 320 px', async ({ page }) => {
    await page.setViewportSize(ZOOM_400);
    await show(page, '<div id="el-panel" style="width: 900px">Fixed panel</div>');
    expectFail(await layoutCheck(page), /Fixed panel|el-panel/);
  });

  test('bad: overflow-x hidden on the body does not excuse cut-off text', async ({ page }) => {
    await page.setViewportSize(ZOOM_400);
    await show(
      page,
      `<p id="el-cut" style="width: 900px; white-space: nowrap">Endless sentence that runs well past the right edge of a narrow window and cannot be scrolled to</p>`,
      'body { overflow-x: hidden; }',
    );
    expectFail(await layoutCheck(page), /Endless sentence|el-cut/);
  });

  test('good: a wide table inside its own overflow-x auto scroller at 320 px', async ({
    page,
  }) => {
    await page.setViewportSize(ZOOM_400);
    await show(
      page,
      `<div style="overflow-x: auto">
         <table style="width: 900px">
           <tr><th>Spelling</th><th>Gender</th><th>Plural</th></tr>
           <tr><td>Hund</td><td>Masculine</td><td>Hunde</td></tr>
         </table>
       </div>`,
    );
    expectVerdict(await layoutCheck(page), 'P');
  });

  for (const overflow of ['hidden', 'clip']) {
    test(`bad: text cut off sideways by overflow ${overflow}`, async ({ page }) => {
      await show(
        page,
        `<div id="el-narrow" style="width: 80px; white-space: nowrap; overflow: ${overflow}">Nominative singular masculine</div>`,
      );
      expectFail(await layoutCheck(page), /Nominative|el-narrow/);
    });
  }

  test('bad: text cut off at the bottom by a fixed height', async ({ page }) => {
    await show(
      page,
      `<div id="el-short" style="width: 120px; height: 20px; overflow: hidden">Several lines of directions in a box one line tall</div>`,
    );
    expectFail(await layoutCheck(page), /Several lines|el-short/);
  });

  test('bad: text under an overlay', async ({ page }) => {
    await show(
      page,
      `<div style="position: relative; width: 300px">
         <p id="el-under">Lower sentence</p>
         <div style="position: absolute; inset: 0; background: rgb(255, 255, 255)"></div>
       </div>`,
    );
    expectFail(await layoutCheck(page), /Lower sentence|el-under/);
  });

  // 400% zoom leaves a 256 px tall window, so most of every state is below the fold.
  test('bad: text under an overlay below the fold', async ({ page }) => {
    await page.setViewportSize(ZOOM_400);
    await show(
      page,
      `<div style="height: 1500px">Top of page</div>
       <div style="position: relative; width: 280px">
         <p id="el-under">Lower sentence</p>
         <div style="position: absolute; inset: 0; background: rgb(255, 255, 255)"></div>
       </div>`,
    );
    expectFail(await layoutCheck(page), /Lower sentence|el-under/);
  });

  test('good: uncovered text below the fold', async ({ page }) => {
    await page.setViewportSize(ZOOM_400);
    await show(page, '<div style="height: 1500px">Top of page</div><p>Bottom of page</p>');
    expectVerdict(await layoutCheck(page), 'P');
  });

  test('good: a visually hidden label', async ({ page }) => {
    await show(
      page,
      '<label for="q" class="sr-only">Search the dictionary by spelling</label><input id="q">',
      `.sr-only {
        position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0;
        overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap;
      }`,
    );
    expectVerdict(await layoutCheck(page), 'P');
  });
});

test.describe('applyTextSpacing', () => {
  const spacing = (page: Page, selector: string) =>
    page.locator(selector).evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        lineHeight: parseFloat(s.lineHeight),
        letter: parseFloat(s.letterSpacing),
        word: parseFloat(s.wordSpacing),
        paragraph: parseFloat(s.marginBottom),
      };
    });

  test('sets the WCAG 1.4.12 values over the page styles, relative to each font size', async ({
    page,
  }) => {
    await show(
      page,
      '<p id="body">Ein kurzer Satz.</p><p id="large" style="letter-spacing: 0">Ein Titel</p>',
      `#body { font-size: 16px; line-height: 1; margin: 0; word-spacing: 0; }
       #large { font-size: 30px; line-height: 1; margin: 0; }`,
    );
    await applyTextSpacing(page);
    const body = await spacing(page, '#body');
    expect(body.lineHeight).toBeCloseTo(24, 1);
    expect(body.letter).toBeCloseTo(1.92, 1);
    expect(body.word).toBeCloseTo(2.56, 1);
    expect(body.paragraph).toBeCloseTo(32, 1);
    const large = await spacing(page, '#large');
    expect(large.lineHeight).toBeCloseTo(45, 1);
    expect(large.letter).toBeCloseTo(3.6, 1);
    expect(large.word).toBeCloseTo(4.8, 1);
    expect(large.paragraph).toBeCloseTo(60, 1);
  });

  test('bad: a box that only just fits its text clips it once spacing is applied', async ({
    page,
  }) => {
    await show(
      page,
      '<div id="el-tight" style="display: inline-block; white-space: nowrap; overflow: hidden">Snug label text</div>',
    );
    // Sized from the rendered text, so the case doesn't depend on the installed fonts.
    await page.locator('#el-tight').evaluate((el: HTMLElement) => {
      el.style.width = `${Math.ceil(el.getBoundingClientRect().width) + 2}px`;
    });
    expectVerdict(await layoutCheck(page), 'P');
    await applyTextSpacing(page);
    expectFail(await layoutCheck(page), /Snug label|el-tight/);
  });

  test('good: boxes that grow with their text still pass once spacing is applied', async ({
    page,
  }) => {
    await show(page, '<p>Text in a box that grows.</p><button>Save word</button>');
    await applyTextSpacing(page);
    expectVerdict(await layoutCheck(page), 'P');
  });
});
