import { test, expect, type Page, type Route } from '@playwright/test';
import { blockRuleEngine, localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import { PORTS } from '../../../stack';

// T22 of docs/specs/title-ii-ada/plan.md, "Admin S11 Low follow-ups (R19, R21, R23; D-35 B, D-36 B)".
// Written from the spec and the S11 delta review's "New findings" (.agent/review-title-ii-ada-s11.md),
// porting its repros (.agent/review/ship-title-ii-ada-s11/: zz-review-s11-delta.spec.ts "repro D2";
// zz-review-s11-codex-delta.spec.ts "repro X1", "repro X2", "repro X3", "probe X4", "repro X5"),
// before the product change.
// - D2 (R21): Import clicked while the lookup's "Ready" lines are still queued: no "Ready" line
//   reaches #gc-announcer after the first "Added", no row is "Ready" after its own "Added", and no
//   two lines are set in the same frame (the first would never be read).
// - X1 (R21): a new Analyze right after "Import complete." doesn't cancel the import's row
//   announcements: all 10 rows are announced "Added", once each, in order.
// - X2 (R21 "WHEN ... a bulk-import row completes"): with the second POST held, the first row's
//   "Added" is announced while the held request is still unanswered.
// - X3 (R23): GET /course refused (500): the assignments are still requested and listed, "No
//   results" isn't shown, and the banner shows the course error.
// - X4 (R19 / React keys): a /vocab answer whose list repeats a noun (the seed's own word, as gc-api
//   allows) gives no duplicate-key warning, and both rows render.
// - X5 (R21 "errors use role alert"): Rule Engine refused: "Analysis failed" reaches the alert
//   region, not #gc-announcer. (Per-row alerts or one assertive summary both satisfy it.)
// Region texts come from a log an init script keeps (as in announce.spec.ts and followups.spec.ts):
// the announcer clears a region and sets it on the next frame, so a region's final text alone
// can't count announcements. Each entry carries the animation frame it landed in.
// The Rule Engine is never started: it is answered from synthetic data (routeRuleEngine) or refused
// (blockRuleEngine). Non-local hosts are aborted (localOnly). Writes go to the e2e mock only (port
// 3102, reseeded each suite start); words carry a per-run suffix so a reused mock doesn't already
// hold them. Synthetic data only.

interface RegionEntry {
  role: string | null;
  text: string;
  t: number;
  frame: number;
}

declare global {
  interface Window {
    __s11Log: RegionEntry[];
    __s11Frame: number;
  }
}

// Logs every text `#gc-announcer` and any `.main__announcer` take, from before any page script.
async function recordRegions(page: Page) {
  await page.addInitScript(() => {
    window.__s11Log = [];
    window.__s11Frame = 0;
    const tick = () => {
      window.__s11Frame += 1;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const last = new WeakMap<Element, string>();
    const scan = () => {
      document.querySelectorAll('#gc-announcer, .main__announcer').forEach((el) => {
        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (last.get(el) === text) return;
        last.set(el, text);
        if (text) {
          window.__s11Log.push({ role: el.getAttribute('role'), text, t: performance.now(), frame: window.__s11Frame });
        }
      });
    };
    new MutationObserver(scan).observe(document, { subtree: true, childList: true, characterData: true });
  });
}

const regionLog = (page: Page) => page.evaluate(() => window.__s11Log.slice());
const fmtLog = (log: RegionEntry[]) => JSON.stringify(log.map((e) => `${e.role}@${e.frame}: ${e.text}`));

// Lets any pending announcement land before a "nothing more happened" check: the announcer sets
// text on the next animation frame. A margin, not a ready signal.
async function settle(page: Page, ms = 500) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await page.waitForTimeout(ms);
}

const isMock = (url: URL) => url.port === String(PORTS.mock);
const CORS = { 'access-control-allow-origin': '*' };
// A word-info answer that makes the bulk page detect a noun (synthetic).
const nounInfo = (q: string) => ({ spelling: q, tokens: [{ text: q, lemma: q, pos: 'Noun', features: { Gender: 'Neuter' } }] });
// Lowercase letters a, b, c, ... as word suffixes.
const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
const runId = () => Date.now().toString(36).slice(-4);

const BULK = '/admin/dictionary/bulk';
const h1 = (page: Page, name: string | RegExp) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

let pageErrors: string[] = [];
let consoleMsgs: string[] = [];

test.describe('a11y s11 follow-ups (admin)', () => {
  test.beforeEach(async ({ page }) => {
    pageErrors = [];
    consoleMsgs = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('console', (m) => consoleMsgs.push(`${m.type()}: ${m.text()}`));
    await localOnly(page);
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  const noPageError = () => expect(pageErrors, `no page error: ${pageErrors.join(' | ')}`).toEqual([]);

  // ── D2 ─────────────────────────────────────────────────────────────────────────────────────
  test('a11y R21 D2: Import while the lookup\'s "Ready" lines are still queued: no "Ready" line after the first "Added"', async ({
    page,
  }) => {
    const run = runId();
    const words = letters(20).map((c) => `Zzd2${run}${c}`);
    await routeRuleEngine(page, { 'word-info': (q) => ({ json: nounInfo(q) }) });
    await recordRegions(page);
    await page.goto(BULK);
    await h1(page, 'Bulk Import Words');
    await page.getByLabel('Words (one per line):').fill(words.join('\n'));
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
    const statuses = page.locator('td.bulk-import__status');
    await expect(statuses).toHaveText(words.map(() => 'Ready'));
    // The 20 "Ready" lines take about 3 s to announce; the user imports at once.
    const atImport = await regionLog(page);
    expect(
      words.filter((w) => atImport.some((e) => e.text === `${w}: Ready`)).length,
      `precondition: the lookup's "Ready" lines are still queued when Import is clicked. Region texts: ${fmtLog(atImport)}`,
    ).toBeLessThan(words.length);
    await page.getByRole('button', { name: `Import ${words.length} Words`, exact: true }).click();
    await expect(statuses).toHaveText(words.map(() => /Added/));
    // Ready signal: every row's "Added" has been announced.
    await expect
      .poll(async () => {
        const texts = (await regionLog(page)).map((e) => e.text);
        return words.filter((w) => texts.includes(`${w}: Added`));
      }, { message: 'every imported row is announced "Added"', timeout: 15_000 })
      .toEqual(words);
    await settle(page, 1000);

    const status = (await regionLog(page)).filter((e) => e.role === 'status');
    const firstAdded = status.findIndex((e) => /: Added$/.test(e.text));
    const readyAfterFirstAdded = status.slice(firstAdded + 1).filter((e) => /: Ready$/.test(e.text)).map((e) => e.text);
    const staleReady = words.flatMap((w) => {
      const added = status.findIndex((e) => e.text === `${w}: Added`);
      return added === -1 ? [] : status.slice(added + 1).filter((e) => e.text === `${w}: Ready`).map((e) => e.text);
    });
    const sameFrame: string[] = [];
    for (let i = 1; i < status.length; i++) {
      if (status[i].frame === status[i - 1].frame) sameFrame.push(`${status[i - 1].text} (overwritten by ${status[i].text})`);
    }
    expect(
      readyAfterFirstAdded,
      `R21 D2: superseded "Ready" lines arrive after the import results start. #gc-announcer: ${fmtLog(status)}`,
    ).toEqual([]);
    expect(staleReady, 'R21 D2: a row announced "Ready" after it was announced "Added"').toEqual([]);
    expect(sameFrame, 'R21 D2: announcements set in the same frame (the first is never read)').toEqual([]);
    noPageError();
  });

  // ── X1 ─────────────────────────────────────────────────────────────────────────────────────
  test('a11y R21 X1: Analyze right after "Import complete.": every import row is still announced (10 of 10)', async ({ page }) => {
    const run = runId();
    const words = letters(10).map((c) => `Zzx1${run}${c}`);
    await routeRuleEngine(page, { 'word-info': (q) => ({ json: nounInfo(q) }) });
    await recordRegions(page);
    await page.goto(BULK);
    await h1(page, 'Bulk Import Words');
    const textarea = page.getByLabel('Words (one per line):');
    await textarea.fill(words.join('\n'));
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
    const statuses = page.locator('td.bulk-import__status');
    await expect(statuses).toHaveText(words.map(() => 'Ready'));
    // Sync: the lookup's own "Ready" lines have all landed, so only the import is in question.
    await expect
      .poll(async () => {
        const texts = (await regionLog(page)).map((e) => e.text);
        return words.filter((w) => texts.includes(`${w}: Ready`));
      }, { message: 'the lookup announced every row', timeout: 10_000 })
      .toEqual(words);
    await settle(page);
    const before = (await regionLog(page)).length;

    await page.getByRole('button', { name: `Import ${words.length} Words`, exact: true }).click();
    await expect(page.getByText('Import complete.')).toBeVisible();
    // Sighted users have seen every "✓ Added"; the user goes straight on to the next batch.
    await textarea.fill('Hund');
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
    await expect(statuses).toHaveText(['Ready']);

    const addedInOrder = (log: RegionEntry[]) =>
      log.filter((e) => e.role === 'status' && words.some((w) => e.text === `${w}: Added`)).map((e) => e.text.replace(/: Added$/, ''));
    await expect
      .poll(async () => [...new Set(addedInOrder((await regionLog(page)).slice(before)))].sort(), {
        message: 'R21 X1: imported rows whose "Added" result reached #gc-announcer',
        timeout: 8_000,
      })
      .toEqual(words);
    // Absence over time: no row is announced twice.
    await settle(page, 1000);
    const log = (await regionLog(page)).slice(before);
    expect(addedInOrder(log), `R21 X1: each imported row is announced "Added" once, in order. Region texts: ${fmtLog(log)}`).toEqual(words);
    noPageError();
  });

  // ── X2 ─────────────────────────────────────────────────────────────────────────────────────
  test('a11y R21 X2: with the second POST held, the first row\'s "Added" is announced before the held request answers', async ({
    page,
  }) => {
    const run = runId();
    const [first, held] = [`Zzx2${run}a`, `Zzx2${run}b`];
    await routeRuleEngine(page, { 'word-info': (q) => ({ json: nounInfo(q) }) });
    const holding: Route[] = [];
    await page.route(
      (url) => isMock(url) && /\/word\/noun$/.test(url.pathname),
      (route) => {
        const req = route.request();
        if (req.method() === 'POST' && (req.postDataJSON() as { spelling: string }).spelling === held) {
          holding.push(route);
          return;
        }
        return route.fallback();
      },
    );
    await recordRegions(page);
    await page.goto(BULK);
    await h1(page, 'Bulk Import Words');
    await page.getByLabel('Words (one per line):').fill([first, held].join('\n'));
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
    const statuses = page.locator('td.bulk-import__status');
    await expect(statuses).toHaveText(['Ready', 'Ready']);
    try {
      await page.getByRole('button', { name: 'Import 2 Words', exact: true }).click();
      await expect(statuses).toHaveText([/Added/, 'Importing…']);
      await expect.poll(() => holding.length, { message: 'the second row\'s POST is held' }).toBe(1);
      await expect
        .poll(async () => (await regionLog(page)).filter((e) => e.role === 'status' && e.text === `${first}: Added`).length, {
          message: `R21 X2: the first row, visibly "Added", is announced while the second row's POST is still unanswered`,
          timeout: 3_000,
        })
        .toBe(1);
      expect(holding.length, 'precondition: the second POST is still unanswered').toBe(1);
    } finally {
      for (const r of holding.splice(0)) {
        await r.fulfill({ status: 500, headers: CORS, contentType: 'application/json', body: JSON.stringify({ MSG: 'Synthetic error' }) });
      }
    }
    noPageError();
  });

  // ── X3 ─────────────────────────────────────────────────────────────────────────────────────
  test('a11y R23 X3: GET /course refused: the assignments still list, and the banner shows the course error', async ({ page }) => {
    await blockRuleEngine(page);
    const asked: string[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (isMock(u)) asked.push(`${r.method()} ${u.pathname}`);
    });
    const COURSE_ERROR = 'Synthetic course error';
    await page.route(
      (url) => isMock(url) && /\/course$/.test(url.pathname),
      (route) =>
        route.request().method() === 'GET'
          ? route.fulfill({ status: 500, headers: CORS, contentType: 'application/json', body: JSON.stringify({ MSG: COURSE_ERROR }) })
          : route.fallback(),
    );
    await page.goto('/admin/assignments');
    await h1(page, 'Assignment Management');
    const banner = page.locator('#alertmsg');
    await expect(banner, 'precondition: the course GET failed and the banner says so').toContainText(COURSE_ERROR);
    // A seeded assignment (apps/admin/mock-backend/seed.js).
    const row = page.locator('tr:visible:has(td), .datalist-card:visible').filter({ hasText: 'Accusative Case Practice' });
    await expect(row, `R23 X3: the seeded assignments are listed although GET /course failed. Mock requests: ${JSON.stringify(asked)}`).toHaveCount(1);
    expect(asked.some((a) => /^GET .*\/assignment-admin$/.test(a)), `R23 X3: the assignments GET is made. Mock requests: ${JSON.stringify(asked)}`).toBe(true);
    await expect(page.getByText('No results', { exact: true }), 'R23 X3: "No results" although the seed holds assignments').toHaveCount(0);
    await expect(banner, 'R23 X3: the banner still shows the course error').toContainText(COURSE_ERROR);
    noPageError();
  });

  // ── X4 ─────────────────────────────────────────────────────────────────────────────────────
  test('a11y R19 X4: a vocab list repeating a noun renders both rows with no duplicate-key warning', async ({ page }) => {
    await blockRuleEngine(page);
    const LIST = 'Komplexe Sätze Vocab';
    let repeated = '';
    // The /vocab answer, with each list's first noun repeated (the seed's own words; gc-api
    // accepts such lists: apps/api/test/db/vocab.test.js).
    await page.route(
      (url) => isMock(url) && /\/vocab$/.test(url.pathname),
      async (route) => {
        if (route.request().method() !== 'GET') return route.fallback();
        const res = await route.fetch();
        const lists = (await res.json()) as { name: string; nounlist?: { spelling: string }[] }[];
        for (const l of lists) {
          if (l.nounlist && l.nounlist.length) {
            l.nounlist.push(l.nounlist[0]);
            if (l.name === LIST) repeated = l.nounlist[0].spelling;
          }
        }
        return route.fulfill({ response: res, json: lists });
      },
    );
    await page.goto('/admin/vocablist');
    await h1(page, 'Vocab List Management');
    const listRow = page.locator('tr:visible:has(td), .datalist-card:visible').filter({ hasText: LIST });
    await listRow.getByRole('button', { name: `Edit row: ${LIST}` }).click();
    await expect(page.getByRole('heading', { level: 2, name: `Vocab List: ${LIST}` })).toBeVisible();
    expect(repeated, `precondition: "${LIST}" has a noun to repeat`).not.toBe('');

    const nouns = page.getByRole('table', { name: 'List of nouns' });
    const repeatedRows = nouns.locator('tr:has(td)').filter({ has: page.locator('td', { hasText: new RegExp(`^${repeated}$`) }) });
    await expect(repeatedRows, `R19 X4: both rows of the repeated noun "${repeated}" render`).toHaveCount(2);
    // Absence over time: React logs the warning during the render that just finished.
    await settle(page);
    const dupKey = consoleMsgs.filter((m) => /Encountered two children with the same key/.test(m));
    expect(
      dupKey.map((m) => m.slice(0, 300)),
      'R19 X4: React "Encountered two children with the same key" warnings',
    ).toEqual([]);
    const dupDataKeys = await page.evaluate(() => {
      const keys = Array.from(document.querySelectorAll('.datatable [data-row-key]')).map((e) => e.getAttribute('data-row-key'));
      return keys.filter((k, i) => keys.indexOf(k) !== i);
    });
    expect(dupDataKeys, 'R19 X4: rows sharing a data-row-key in one table layout').toEqual([]);
    noPageError();
  });

  // ── X5 ─────────────────────────────────────────────────────────────────────────────────────
  test('a11y R21 X5: Rule Engine refused: "Analysis failed" reaches the alert region, not #gc-announcer', async ({ page }) => {
    const refused = await blockRuleEngine(page);
    await recordRegions(page);
    await page.goto(BULK);
    await h1(page, 'Bulk Import Words');
    const run = runId();
    const words = [`Zzx5${run}a`, `Zzx5${run}b`];
    await page.getByLabel('Words (one per line):').fill(words.join('\n'));
    await settle(page);
    const before = (await regionLog(page)).length;
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
    await expect(page.locator('td.bulk-import__status')).toHaveText(['Analysis failed', 'Analysis failed']);
    expect(refused.length, 'precondition: the Rule Engine calls were refused').toBeGreaterThan(0);

    const FAILURE = /Analysis failed|could not be analy[sz]ed/i;
    await expect
      .poll(async () => (await regionLog(page)).slice(before).filter((e) => e.role === 'alert' && FAILURE.test(e.text)).length, {
        message: 'R21 X5: the failed lookup reaches the alert (assertive) region',
        timeout: 5_000,
      })
      .toBeGreaterThan(0);
    // Absence over time: the rows' lines are spaced 150 ms apart.
    await settle(page, 1000);
    const log = (await regionLog(page)).slice(before);
    const polite = log.filter((e) => e.role === 'status' && (FAILURE.test(e.text) || words.some((w) => e.text.includes(w))));
    expect(polite.map((e) => e.text), `R21 X5: failed lookups announced through #gc-announcer (polite). Region texts: ${fmtLog(log)}`).toEqual([]);
    noPageError();
  });
});
