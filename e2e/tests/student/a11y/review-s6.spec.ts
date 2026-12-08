import { test, expect, type Locator, type Page, type Route } from '@playwright/test';
import { NO_RULE_ENGINE, URLS } from '../../../stack';
import { EXAMPLES, PARADIGM, WORD_INFO, localOnly, translationFor } from '../../../a11y/fixtures/rule-engine';
import {
  ASSIGNMENT_201,
  basketWord,
  clearPositionButton,
  currentSentence,
  openBuilder,
  placeButton,
  placedTiles,
  runKeyboard,
} from '../../../a11y/builder';

// Regression specs for the S6 review of docs/specs/title-ii-ada (T18, builder announcements),
// from .agent/review-title-ii-ada-s6.md "## Findings", student side:
// - Finding 5, R21: "a word or clause placement" is announced; placing a locked clause is.
// - Finding 6, R22: only the latest request's result is announced per feedback kind; an /examples
//   answer for a sentence the student has since cleared isn't.
// - Finding 7, R22: a slow word-info answer for an earlier selection isn't announced after the
//   current selection's.
// - Finding 8, R23 (plan.md T18: "Examples unavailable" for an empty `examples` with a matching
//   `query`): a failure for the previous sentence doesn't replace "Looking for examples…" while
//   the next sentence's request is in flight.
// Announcements are read from a log an init script keeps of every text the page's role="status"
// and role="alert" elements take (the announcer clears, then sets on the next frame, so the
// region's final text alone can't show them all). Assignment 201; the Rule Engine is answered
// from the synthetic fixtures in e2e/a11y/fixtures, with chosen answers held back or failed;
// nothing but the local stack is reachable.

const A = ASSIGNMENT_201;
const CORS = { 'access-control-allow-origin': '*' };
const RULE_ENGINE = new RegExp('^' + NO_RULE_ENGINE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

type Log = { __s6Announced: string[] };

async function recordAnnouncements(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Log;
    w.__s6Announced = [];
    const last = new WeakMap<Element, string>();
    const scan = () => {
      document.querySelectorAll('[role="status"], [role="alert"]').forEach((el) => {
        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (last.get(el) === text) return;
        last.set(el, text);
        if (text) w.__s6Announced.push(`${el.getAttribute('role')}: ${text}`);
      });
    };
    new MutationObserver(scan).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['role'],
    });
  });
}
const announced = (page: Page) => page.evaluate(() => (window as unknown as Log).__s6Announced.slice());

// A Rule Engine whose answers the test controls: `plan(path, query)` says 'ok' (fixture answer),
// 'fail' (500) or 'hold' (answered when the test calls the held entry's `go`).
type Plan = 'ok' | 'fail' | 'hold';
interface Held {
  path: string;
  query: string;
  go: () => Promise<void>;
}
async function controlledRuleEngine(page: Page, plan: (path: string, query: string) => Plan): Promise<Held[]> {
  const held: Held[] = [];
  const answer = (path: string, q: string) => {
    switch (path) {
      case 'word-info':
        return WORD_INFO[q] ?? { spelling: q, tokens: [] };
      case 'paradigm':
        return PARADIGM[q] ?? { type: 'unsupported' };
      case 'translate':
        return { translation: translationFor(q), error: null };
      default:
        return { examples: EXAMPLES, query: q };
    }
  };
  await page.route(RULE_ENGINE, async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\//, '');
    const q = url.searchParams.get(path === 'word-info' || path === 'paradigm' ? 'spelling' : 'text') ?? '';
    const send = () =>
      route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(answer(path, q)) });
    const p = plan(path, q);
    if (p === 'fail') return route.fulfill({ status: 500, headers: CORS, contentType: 'application/json', body: '{}' });
    if (p === 'hold') {
      await new Promise<void>((resolve) =>
        held.push({
          path,
          query: q,
          go: async () => {
            await send();
            resolve();
          },
        }),
      );
      return;
    }
    return send();
  });
  return held;
}

async function pressOn(page: Page, loc: Locator, key = 'Enter') {
  await loc.focus();
  await page.keyboard.press(key);
}

// The examples panel's own status line (not the announcer, which repeats its text).
const examplesStatus = (page: Page) => page.locator('.cs__examples .cs__log-empty');

test.use({ viewport: { width: 1280, height: 1400 } });

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URLS.student });
  await recordAnnouncements(page);
  await localOnly(page);
});

test.describe('a11y review S6 (student)', () => {
  test('finding 5 R21: placing a locked clause announces the placement', async ({ page }) => {
    await controlledRuleEngine(page, () => 'ok');
    await openBuilder(page, A.ids);
    await runKeyboard(page, [
      { kind: 'place', word: 'Professorin', pos: 0, key: 'Enter' },
      { kind: 'compose', text: 'weil', key: 'Enter' },
      { kind: 'lock', key: 'Enter' },
    ]);
    // Let the word placement's own feedback land first, so it can't be taken for the clause's.
    await expect.poll(async () => (await announced(page)).some((t) => /example sentences ready/.test(t))).toBe(true);
    await page.waitForTimeout(500);
    const mark = (await announced(page)).length;

    await runKeyboard(page, [{ kind: 'placeLocked', anchor: 0, key: 'Enter' }]);
    await expect(placedTiles(page)).toHaveCount(1);
    // The placement's feedback (translation, examples) follows; the placement itself is announced.
    await expect
      .poll(async () => (await announced(page)).slice(mark).some((t) => /example sentences ready/.test(t)), {
        message: 'the new sentence\'s feedback arrived',
      })
      .toBe(true);
    await page.waitForTimeout(500);
    const after = (await announced(page)).slice(mark);
    const placement = after.filter((t) => !/^status: Translation:|example sentences ready/.test(t));
    expect(
      placement.some((t) => /\b(placed|clause)\b/i.test(t)),
      `R21: a clause placement is announced; after placing it: ${JSON.stringify(after)}`,
    ).toBe(true);
  });

  test('finding 6 R22: an examples answer for a sentence since cleared is not announced', async ({ page }) => {
    const held = await controlledRuleEngine(page, (path) => (path === 'examples' ? 'hold' : 'ok'));
    await openBuilder(page, A.ids);
    await pressOn(page, basketWord(page, 'Professorin'));
    await pressOn(page, placeButton(page, 0));
    await expect(currentSentence(page)).toContainText('Professorin');
    await expect.poll(() => held.length).toBe(1);
    await pressOn(page, clearPositionButton(page, 0));
    await expect(page.locator('.cs__log-empty', { hasText: 'Examples appear once' })).toBeVisible();
    await page.waitForTimeout(500);
    const mark = (await announced(page)).length;

    // The answer for "Professorin" arrives after the sentence was cleared.
    await held[0].go();
    await page.waitForTimeout(1_000);
    const after = (await announced(page)).slice(mark);
    expect(after, 'R22: nothing announced for the superseded /examples request').toEqual([]);
  });

  test('finding 7 R22: a slow word-info answer for an earlier selection is not announced after the current one', async ({
    page,
  }) => {
    const held = await controlledRuleEngine(page, (path, q) =>
      path === 'word-info' && q === 'Professorin' ? 'hold' : 'ok',
    );
    await openBuilder(page, A.ids);
    await pressOn(page, basketWord(page, 'Professorin'));
    await expect.poll(() => held.length).toBe(1);
    await pressOn(page, basketWord(page, 'erklären'));
    await expect.poll(async () => (await announced(page)).filter((t) => /Word info for erklären/.test(t)).length).toBe(1);

    await held[0].go();
    await page.waitForTimeout(1_000);
    const wordInfo = (await announced(page)).filter((t) => /Word info for/.test(t));
    expect(wordInfo[wordInfo.length - 1], `R22: the last word-info announcement is the selected word's: ${JSON.stringify(wordInfo)}`).toBe(
      'status: Word info for erklären',
    );
  });

  test('finding 8 R23: a failed examples request for the previous sentence does not replace "Looking for examples…" for the next', async ({
    page,
  }) => {
    let n = 0;
    const held = await controlledRuleEngine(page, (path) => {
      if (path !== 'examples') return 'ok';
      n += 1;
      return n === 1 ? 'fail' : 'hold';
    });
    await openBuilder(page, A.ids);
    await pressOn(page, basketWord(page, 'Professorin'));
    await pressOn(page, placeButton(page, 0));
    // R23 itself: the first request failed, and the pending text gave way.
    await expect(examplesStatus(page)).toHaveText('Examples unavailable');

    await pressOn(page, basketWord(page, 'erklären'));
    await pressOn(page, placeButton(page, 1));
    await expect.poll(() => held.length).toBe(1);
    // The second sentence's request is in flight: its pending text shows, not the old failure.
    await expect(examplesStatus(page), 'R23: pending text while the new request is in flight').toHaveText(
      'Looking for examples…',
    );
    await held[0].go();
  });
});
