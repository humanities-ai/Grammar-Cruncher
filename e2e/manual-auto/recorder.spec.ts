// Records the T25 audit evidence for every inventory state (docs/specs/title-ii-ada/plan.md
// "### T25.", D-45 A). App failures are recorded, never asserted. A state that cannot be reached
// or recorded fails the run.
import { expect, test } from '@playwright/test';
import { INVENTORY } from '../a11y/inventory';
import { extras, focusSheet } from './extras';
import { DESKTOP, ZOOM_200, ZOOM_400, clearPart, load, save, shot, writePart, type Cell } from './lib';
import { applyTextSpacing, escapeCloses, focusDocumentStart, keyboardWalk, layoutCheck, type Result } from './probes';
import { report } from './report';

const cell = (r: Result, evidence: string[], notes: string[]): Cell => ({
  verdict: r.verdict,
  reasons: r.reasons,
  evidence,
  notes,
});

for (const state of INVENTORY) {
  const id = `${state.app}-${state.name}`;
  test(`record ${state.app}/${state.name}`, async ({ context }) => {
    clearPart(id);
    const columns: Record<string, Cell> = {};

    {
      const { page } = await load(context, state);
      const loaded = await shot(page, `${id}-kbd.png`);
      const walk = await keyboardWalk(page);
      await page.close();
      // A fresh load: the walk may have closed what Escape has to close.
      const again = await load(context, state);
      const escape = await escapeCloses(again.page);
      await again.page.close();
      const order = save(
        `${id}-focus-order.txt`,
        [
          ...walk.stops.map((s, i) => `${i + 1}. ${s.role} "${s.name}" [ring: ${s.focusVisible ? 'yes' : 'NO'}]`),
          `wrapped: ${walk.wrapped}`,
          ...walk.unreached.map((u) => `unreached: ${u.role} "${u.name}"`),
          `escape: ${escape.verdict}`,
          '',
        ].join('\n'),
      );
      const sheet = walk.stops.every((s) => s.focusVisible)
        ? []
        : [(await focusSheet(context, state.app, state.name, `${id}-kbd-focus.png`)).file];
      const verdicts = [walk.verdict, escape.verdict];
      const verdict = verdicts.includes('F') ? 'F' : verdicts.includes('?') ? '?' : 'P';
      columns.kbd = cell({ verdict, reasons: [...walk.reasons, ...escape.reasons] }, [order, loaded, ...sheet], []);
    }

    for (const [column, viewport] of [['200', ZOOM_200], ['400', ZOOM_400], ['spacing', DESKTOP]] as const) {
      const { page, notes } = await load(context, state, viewport);
      if (column === 'spacing') {
        await applyTextSpacing(page);
        await page.waitForTimeout(300);
      }
      const result = await layoutCheck(page);
      columns[column] = cell(result, [await shot(page, `${id}-${column}.png`)], notes);
      await page.close();
    }

    {
      const { page, notes } = await load(context, state, DESKTOP, { forcedColors: true });
      const evidence = [await shot(page, `${id}-whc.png`)];
      // The first control of the content, not of the header every page shares.
      await focusDocumentStart(page);
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press('Tab');
        if (i === 0) await page.evaluate(() => document.getElementById('__probe-start')?.remove());
        if (await page.evaluate(() => !!document.activeElement?.closest('main, [role=main], [role=dialog]'))) break;
      }
      await page.waitForTimeout(300);
      evidence.push(await shot(page, `${id}-whc-focus.png`, { fullPage: false }));
      columns.whc = { verdict: 'needs review', reasons: [], evidence, notes };
      await page.close();
    }

    {
      const { page, notes } = await load(context, state);
      const file = save(`${id}-aria.txt`, await page.locator('body').ariaSnapshot());
      columns.aria = { verdict: 'needs review', reasons: [], evidence: [file], notes };
      await page.close();
    }

    writePart(id, { columns });
  });
}

extras();

test('summary has every state and checklist entry', async ({ browser }) => {
  expect(report(browser.version()), 'rows with no evidence from this commit').toEqual([]);
});
