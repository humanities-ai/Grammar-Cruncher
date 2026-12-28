// The checklist rows outside the per-state tables that evidence can be gathered for: M8, M10, M11,
// M2-M4 and C1-C9. Only M8 is observable as P or F; the rest is left for review.
import { test, type BrowserContext, type Page } from '@playwright/test';
import { clearPart, find, load, save, shot, writePart } from './lib';
import { focusDocumentStart, keyboardWalk } from './probes';

export const M10 = [
  ['student', 'course-picker-empty'],
  ['student', 'builder-empty'],
  ['student', 'builder-clause-moving'],
  ['admin', 'dictionary-add'],
  ['admin', 'assignments-add-step-4'],
  ['admin', 'modal-dialog'],
] as const;
export const M11 = [
  ['student', 'builder-filled'],
  ['student', 'builder-clause-moving'],
  ['admin', 'dictionary-filters'],
  ['admin', 'courses-selected'],
] as const;
// Names and states are judged from the ARIA snapshot each state records.
export const NAMING = {
  M2: ['student-directions', 'student-builder-filled', 'admin-dictionary', 'admin-vocablist', 'admin-assignments'],
  M3: ['admin-dictionary', 'admin-vocablist', 'admin-assignments'],
  M4: ['student-builder-empty'],
};

// One image per state: every Tab stop cropped with the ground around its ring.
export async function focusSheet(context: BrowserContext, app: 'student' | 'admin', name: string, file: string) {
  const state = find(app, name);
  const first = await load(context, state);
  const { stops } = await keyboardWalk(first.page);
  await first.page.close();
  const { page } = await load(context, state);
  await focusDocumentStart(page);
  const crops: string[] = [];
  for (const [i, stop] of stops.entries()) {
    await page.keyboard.press('Tab');
    if (i === 0) await page.evaluate(() => document.getElementById('__probe-start')?.remove());
    await page.waitForTimeout(350);
    const box = await page.evaluate(() => {
      const el = document.activeElement!;
      // A visually hidden input is ringed on its label or wrapper.
      let r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) r = el.parentElement!.getBoundingClientRect();
      const x = Math.max(0, r.left - 14);
      const y = Math.max(0, r.top - 14);
      return { x, y, width: Math.min(innerWidth, r.right + 14) - x, height: Math.min(innerHeight, r.bottom + 14) - y };
    });
    const label = `${i + 1}. ${stop.role} "${stop.name}"`.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const img =
      box.width > 0 && box.height > 0
        ? `<img src="data:image/png;base64,${(await page.screenshot({ clip: box })).toString('base64')}">`
        : '<b>off screen</b>';
    crops.push(`<figure>${img}<figcaption>${label}</figcaption></figure>`);
  }
  await page.setContent(
    `<style>body{margin:8px;background:#888;font:12px sans-serif;display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start}
      figure{margin:0;padding:4px;background:#ddd;max-width:620px}img{max-width:100%;display:block}</style>${crops.join('')}`,
  );
  await shot(page, file);
  await page.close();
  return { stops: stops.length, file };
}

const onState = async (
  context: BrowserContext,
  app: 'student' | 'admin',
  name: string,
  act: (page: Page) => Promise<void>,
) => {
  const { page } = await load(context, find(app, name));
  await act(page);
  await page.close();
};

const selectFilter = async (page: Page) => {
  // Each list orders its filter groups differently, and only some hold buttons.
  const button = page.locator('.filter-btn').first();
  for (const header of await page.locator('.filter__accordion-btn').all()) {
    if (await button.isVisible()) break;
    if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  }
  // Some lists filter by dropdown only and have no button to select.
  if (!(await button.isVisible())) return false;
  await button.click();
  await page.locator('.filter-btn--selected').first().waitFor();
  return true;
};

export function extras() {
  test('M8 mouse press on a clause slot', async ({ context }) => {
    clearPart('M8');
    const { page } = await load(context, find('student', 'builder-staged-clause'));
    const input = page.getByRole('textbox', { name: 'Clause text' });
    const slot = page.locator('.cs__compose .cs__slot').first();
    const read = async () => ({
      tokens: await page.locator('.cs__compose .cs__clause-token-text').allTextContents(),
      draft: await input.inputValue(),
      inputAt: await input.evaluate((el) => [...el.parentElement!.children].indexOf(el)),
    });
    const press = async (file: string) => {
      const box = (await slot.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      const down = await read();
      await page.mouse.move(box.x + box.width / 2, box.y + 150);
      await page.mouse.up();
      return { down, released: await read(), file: await shot(page, file) };
    };
    const same = (a: string[], b: string[]) => a.join('\n') === b.join('\n');

    await input.press('Enter');
    await slot.waitFor();
    const beforeA = await read();
    const a = await press('student-builder-staged-clause-m8a.png');

    await input.fill('denn');
    const beforeB = await read();
    const b = await press('student-builder-staged-clause-m8b.png');
    await page.keyboard.press('Escape');
    const afterEscape = await read();
    await page.getByRole('button', { name: 'Remove denn' }).click({ timeout: 5000 }).catch(() => {});
    const afterRemove = await read();
    await page.close();

    const committed = b.down.tokens.includes('denn');
    writePart('M8', {
      a: {
        verdict: same(a.released.tokens, beforeA.tokens) && a.released.draft === beforeA.draft ? 'P' : 'F',
        observed: { before: beforeA, mousedown: a.down, released: a.released },
        evidence: [a.file],
      },
      b: {
        verdict: committed ? 'F (D-44 C)' : 'P',
        observed: {
          before: beforeB,
          mousedown: b.down,
          released: b.released,
          afterEscape,
          afterRemoveDenn: afterRemove,
        },
        evidence: [b.file],
      },
    });
  });

  for (const [app, name] of M10) {
    test(`M10 focus rings ${app}/${name}`, async ({ context }) => {
      clearPart(`M10-${app}-${name}`);
      const sheet = await focusSheet(context, app, name, `${app}-${name}-m10.png`);
      writePart(`M10-${app}-${name}`, { verdict: 'needs review', stops: sheet.stops, evidence: [sheet.file] });
    });
  }

  for (const [app, name] of M11) {
    test(`M11 grayscale ${app}/${name}`, async ({ context }) => {
      clearPart(`M11-${app}-${name}`);
      const evidence: string[] = [];
      await onState(context, app, name, async (page) => {
        // The filter states open the menu only; a filter state needs a filter chosen.
        if (name === 'dictionary-filters' && !(await selectFilter(page))) throw new Error('no filter button');
        await page.addStyleTag({ content: 'html { filter: grayscale(1); }' });
        evidence.push(await shot(page, `${app}-${name}-m11.png`));
      });
      writePart(`M11-${app}-${name}`, { verdict: 'needs review', evidence });
    });
  }

  const colour = (
    id: string,
    note: string,
    collect: (context: BrowserContext, keep: (file: string) => void, tell: (line: string) => void) => Promise<void>,
  ) =>
    test(`${id} screenshots`, async ({ context }) => {
      clearPart(id);
      const evidence: string[] = [];
      const notes: string[] = [note];
      await collect(context, (file) => evidence.push(file), (line) => notes.push(line));
      writePart(id, { verdict: 'needs review', notes, evidence });
    });

  const element = async (page: Page, selector: string, file: string) => {
    const target = page.locator(selector).first();
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    return shot(page, file, {
      clip: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: box.width + 16, height: box.height + 16 },
    });
  };

  colour('C1', 'student translation and status lines on the pale panel', (context, keep) =>
    onState(context, 'student', 'builder-filled', async (page) => {
      keep(await element(page, '.cs__translation', 'student-builder-filled-c1-translation.png'));
      keep(await element(page, 'aside[aria-labelledby="cs-log-title"]', 'student-builder-filled-c1-log.png'));
    }),
  );
  colour('C2', 'admin list caption, muted text on white', (context, keep) =>
    onState(context, 'admin', 'dictionary', async (page) => {
      keep(await shot(page, 'admin-dictionary-c2.png', { fullPage: false }));
    }),
  );
  colour('C3', 'small blue text and links on white', async (context, keep) => {
    await onState(context, 'student', 'assignments-modules', async (page) => {
      keep(await shot(page, 'student-assignments-modules-c3.png', { fullPage: false }));
    });
    await onState(context, 'admin', 'dashboard', async (page) => {
      keep(await shot(page, 'admin-dashboard-c3.png', { fullPage: false }));
    });
  });
  colour('C4', 'focus ring on white, the pale panel and blue ground', async (context, keep) => {
    for (const [app, name] of [['student', 'builder-empty'], ['admin', 'dashboard']] as const) {
      keep((await focusSheet(context, app, name, `${app}-${name}-c4.png`)).file);
    }
  });
  colour('C5', 'admin checked radio beside unchecked ones', (context, keep) =>
    onState(context, 'admin', 'dictionary-add', async (page) => {
      await page.locator('label.radio-label', { hasText: /^Noun$/ }).click();
      await page.locator('body').click({ position: { x: 1, y: 1 } });
      keep(await shot(page, 'admin-dictionary-add-c5.png', { fullPage: false }));
    }),
  );
  colour('C6', 'student chip remove "x"', (context, keep) =>
    onState(context, 'student', 'builder-filled', async (page) => {
      keep(await element(page, '.cs__chip', 'student-builder-filled-c6.png'));
    }),
  );
  colour('C7', 'student 5W1H badge', (context, keep) =>
    onState(context, 'student', 'builder-empty', async (page) => {
      keep(await element(page, '.cs__positions', 'student-builder-empty-c7.png'));
    }),
  );
  colour('C8', 'admin selected filter button', async (context, keep, tell) => {
    for (const name of ['dictionary-filters', 'vocablist-filters']) {
      await onState(context, 'admin', name, async (page) => {
        if (!(await selectFilter(page))) tell(`${name} has no filter button to select`);
        await page.locator('body').click({ position: { x: 1, y: 1 } });
        keep(await shot(page, `admin-${name}-c8.png`, { fullPage: false }));
      });
    }
  });
  colour('C9', 'student and admin side by side for other colour changes', async (context, keep) => {
    const pages = [
      ['student', 'course-picker-filled'],
      ['student', 'builder-filled'],
      ['admin', 'dashboard'],
      ['admin', 'courses-selected'],
    ] as const;
    for (const [app, name] of pages) {
      await onState(context, app, name, async (page) => {
        keep(await shot(page, `${app}-${name}-c9.png`));
      });
    }
  });
}
