// Loading inventory states and writing the audit's evidence.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { blockRuleEngine, localOnly, routeRuleEngine } from '../a11y/fixtures/rule-engine';
import { INVENTORY, type PageState } from '../a11y/inventory';
import { ROOT, URLS } from '../stack';
import type { Verdict } from './probes';

export const OUT = join(ROOT, 'e2e/test-results/manual-auto');
export const PARTS = join(OUT, 'parts');

export const DESKTOP = { width: 1280, height: 900 };
export const ZOOM_200 = { width: 640, height: 400 };
export const ZOOM_400 = { width: 320, height: 256 };

export const COLUMNS = ['kbd', '200', '400', 'spacing', 'whc', 'aria'] as const;
export type Column = (typeof COLUMNS)[number];

export interface Cell {
  verdict: Verdict | 'needs review' | string;
  reasons: string[];
  evidence: string[];
  notes: string[];
}

const git = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
export const commit = () =>
  git('rev-parse', 'HEAD') + (git('status', '--porcelain', '--untracked-files=no') ? ' (modified)' : '');

export const find = (app: PageState['app'], name: string): PageState => {
  const state = INVENTORY.find((s) => s.app === app && s.name === name);
  if (!state) throw new Error(`no inventory state ${app}/${name}`);
  return state;
};

export function save(file: string, data: string | Buffer): string {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, file), data);
  return file;
}

export async function shot(page: Page, file: string, options: Parameters<Page['screenshot']>[0] = { fullPage: true }) {
  // A full-page capture of a scrolled page paints fixed elements (a parked skip link) mid-page.
  if (options.fullPage) await page.evaluate(() => window.scrollTo(0, 0));
  return save(file, await page.screenshot({ animations: 'disabled', ...options }));
}

// A part is removed before it is recorded, so a state that fails leaves a hole the summary
// reports, not an older run's row.
export function clearPart(id: string) {
  rmSync(join(PARTS, `${id}.json`), { force: true });
}
export function writePart(id: string, data: object) {
  mkdirSync(PARTS, { recursive: true });
  writeFileSync(join(PARTS, `${id}.json`), JSON.stringify({ commit: commit(), ...data }, null, 2));
}

async function open(context: BrowserContext, state: PageState, viewport: typeof DESKTOP, forcedColors: boolean) {
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  if (forcedColors) await page.emulateMedia({ forcedColors: 'active' });
  await localOnly(page);
  if (state.ruleEngine === 'fixtures') await routeRuleEngine(page);
  else await blockRuleEngine(page);
  const base = URLS[state.app];
  try {
    await page.goto(base + state.url);
    if (state.setup) await state.setup(page);
    await state.ready(page);
  } catch (error) {
    await page.close();
    throw error;
  }
  return page;
}

// Reaches a state as the axe specs do. Some setups cannot run in a zoomed window (drags, rows
// that become cards), so those are set up at 1280 and then resized.
export async function load(
  context: BrowserContext,
  state: PageState,
  viewport = DESKTOP,
  { forcedColors = false } = {},
): Promise<{ page: Page; notes: string[] }> {
  try {
    return { page: await open(context, state, viewport, forcedColors), notes: [] };
  } catch (error) {
    if (viewport.width >= DESKTOP.width) throw error;
    const page = await open(context, state, DESKTOP, forcedColors);
    await page.setViewportSize(viewport);
    await page.waitForTimeout(500);
    const why = String((error as Error).message).split('\n')[0].replace(/\x1b\[[0-9;]*m/g, '');
    return {
      page,
      notes: [`setup failed at ${viewport.width}x${viewport.height}, so set up at 1280x900 then resized (${why})`],
    };
  }
}
