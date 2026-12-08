import { test, expect, type Locator, type Page, type Route } from '@playwright/test';
import * as fc from 'fast-check';
import { NO_RULE_ENGINE, URLS } from '../../../stack';
import { EXAMPLES, blockRuleEngine, localOnly, routeRuleEngine, translationFor } from '../../../a11y/fixtures/rule-engine';
import {
  ASSIGNMENT_201,
  basketWord,
  copyButton,
  currentSentence,
  exportButton,
  openBuilder,
  placeButton,
  position,
  sentenceSettled,
} from '../../../a11y/builder';

// T18 of docs/specs/title-ii-ada/plan.md, "Builder: announcements, translation sequence guard,
// failure text". Written from the spec, before the product change.
// - R21: after a word selection, a placement, the translation and the examples arriving, Copy and
//   Export, the role="status" live region says "Word info for {word}", "{word} placed in position
//   {n}", "Translation: …", "3 example sentences ready", "Copied to clipboard" and "Exported
//   gc-export-201.json" (design.md "Announcer"). Focus doesn't move: it stays on the control the
//   student used (after a placement, on the placed chip, the R12 successor), never in the region.
// - R22 [PROPERTY]: fast-check runs of 2 to 5 placements, each a sentence change, so each sends one
//   /translate. The routed /translate responses are held, then released in a random order with
//   random delays. The displayed `.cs__translation-value` and the only "Translation: …"
//   announcement are the last request's. The /translate requests equal the sentence changes (no
//   call added; REVIEW.md #9).
// - R23: with the Rule Engine down, after a placement "Translating…" and "Looking for examples…"
//   give way to visible "Translation unavailable" and "Examples unavailable", and the role="alert"
//   region carries them.
// Announcements are read from a log an init script keeps of every text the page's role="status"
// and role="alert" elements take: the announcer clears a region, then sets it on the next frame,
// and later messages replace earlier ones, so the region's final text alone can't show them all.
// Assignment 201; nothing but the local stack is reachable, and the Rule Engine is answered from
// e2e/a11y/fixtures (or refused). Seed facts: apps/admin/mock-backend/seed.js. Synthetic data only.

const A = ASSIGNMENT_201;
const SEED = Number(process.env.FC_SEED ?? 20261208);
const PRESENT = { timeout: 2_000 };

interface Announcement {
  role: 'status' | 'alert';
  text: string;
}

declare global {
  interface Window {
    __announced: Announcement[];
    __translateDone: number;
  }
}

// Installed before any page script: the announcement log, and a count of finished /translate
// XHRs (bumped a task after axios has handled the response, so its dispatch has run).
async function recordAnnouncements(page: Page) {
  await page.addInitScript(() => {
    window.__announced = [];
    window.__translateDone = 0;
    const last = new WeakMap<Element, string>();
    const scan = () => {
      document.querySelectorAll('[role="status"], [role="alert"]').forEach((el) => {
        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (last.get(el) === text) return;
        last.set(el, text);
        if (text) window.__announced.push({ role: el.getAttribute('role') as 'status' | 'alert', text });
      });
    };
    new MutationObserver(scan).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['role'],
    });
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
      if (/\/translate\?/.test(String(args[1]))) {
        this.addEventListener('loadend', () => setTimeout(() => window.__translateDone++, 0));
      }
      return (open as (...a: unknown[]) => void).apply(this, args);
    } as typeof XMLHttpRequest.prototype.open;
  });
}

const announcedSince = async (page: Page, mark: number, role: Announcement['role']) =>
  (await page.evaluate(() => window.__announced)).slice(mark).filter((a) => a.role === role).map((a) => a.text);
const announcedCount = (page: Page) => page.evaluate(() => window.__announced.length);

async function expectAnnounced(page: Page, mark: number, text: string, role: Announcement['role'] = 'status') {
  await expect
    .poll(() => announcedSince(page, mark, role), {
      message: `R21: the role="${role}" region announced "${text}"`,
      timeout: 5_000,
    })
    .toContain(text);
}

// Focus is on `el` (or inside it), not on <body> and not in a live region.
async function expectFocusStays(page: Page, el: Locator, what: string, { within = false } = {}) {
  await expect(el, `${what}: exists, once`).toHaveCount(1, PRESENT);
  const where = await el.evaluate((target, inside) => {
    const a = document.activeElement;
    if (!a || a === document.body || a === document.documentElement) return 'focus is on <body>';
    if (a.closest('[role="status"], [role="alert"]')) return 'focus is in a live region';
    if (inside ? target.contains(a) : a === target) return 'ok';
    const label = (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50);
    return `focus is on <${a.tagName.toLowerCase()} class="${a.getAttribute('class') ?? ''}"> "${label}"`;
  }, within);
  expect(where, `R21: focus unchanged: still on ${what}`).toBe('ok');
}

// Focus by script, check it landed, press. Only ever on the control the step starts from.
async function press(page: Page, target: Locator, key: string, what: string) {
  await expect(target, `${what}: exactly one such control`).toHaveCount(1, PRESENT);
  await target.focus();
  await expect(target, `${what}: focused before the key press`).toBeFocused(PRESENT);
  await page.keyboard.press(key);
}

const translationValue = (page: Page) => page.locator('.cs__translation-value');
const examplesPanel = (page: Page) => page.locator('.cs__examples');
const lastChip = (page: Page, pos: number) => position(page, pos).locator('.cs__chip').last();

let pageErrors: string[] = [];
const noPageErrors = () => expect(pageErrors, `uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);

test.use({ viewport: { width: 1280, height: 1400 } });

test.beforeEach(async ({ page, context }) => {
  // Copy writes the clipboard; without the permission its rejected promise raises CRA's overlay.
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URLS.student });
  await recordAnnouncements(page);
  await localOnly(page);
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});

test.describe('a11y announce (student)', () => {
  // ── R21 ──────────────────────────────────────────────────────────────────────────────────────

  test.describe('R21: results are announced without moving focus', () => {
    test.beforeEach(async ({ page }) => {
      await routeRuleEngine(page);
    });

    test('R21: a word selection announces "Word info for {word}"; focus stays on the word', async ({ page }) => {
      await openBuilder(page, A.ids);
      for (const [word, key] of [
        ['Professorin', 'Enter'],
        ['erklären', 'Space'],
      ] as const) {
        const mark = await announcedCount(page);
        await press(page, basketWord(page, word), key, `the word "${word}"`);
        await expectAnnounced(page, mark, `Word info for ${word}`);
        await expectFocusStays(page, basketWord(page, word), `the word button "${word}"`);
      }
      noPageErrors();
    });

    test('R21: a placement announces "{word} placed in position {n}", then "Translation: …" and "3 example sentences ready"; focus stays on the placed chip', async ({
      page,
    }) => {
      await openBuilder(page, A.ids);
      for (const [word, pos] of [
        ['Professorin', 0],
        ['erklären', 1],
      ] as const) {
        await press(page, basketWord(page, word), 'Enter', `the word "${word}"`);
        const mark = await announcedCount(page);
        await press(page, placeButton(page, pos), 'Enter', `the place button, position ${pos + 1}`);
        await expectAnnounced(page, mark, `${word} placed in position ${pos + 1}`);

        const sentence = (await currentSentence(page).innerText()).trim();
        await sentenceSettled(page);
        await expectAnnounced(page, mark, `Translation: ${translationFor(sentence)}`);
        await expectAnnounced(page, mark, `${EXAMPLES.length} example sentences ready`);
        await expectFocusStays(page, lastChip(page, pos), `the placed chip "${word}" (position ${pos + 1})`, { within: true });
      }
      noPageErrors();
    });

    test('R21: Copy announces "Copied to clipboard"; focus stays on Copy', async ({ page }) => {
      await openBuilder(page, A.ids);
      await press(page, basketWord(page, 'Professorin'), 'Enter', 'the word "Professorin"');
      await press(page, placeButton(page, 0), 'Enter', 'the place button, position 1');
      await sentenceSettled(page);

      const mark = await announcedCount(page);
      await press(page, copyButton(page), 'Enter', 'Copy');
      await expect(page.locator('.cs__log-history .cs__log-entry'), 'Copy logged the sentence').toHaveCount(1, PRESENT);
      await expectAnnounced(page, mark, 'Copied to clipboard');
      await expectFocusStays(page, copyButton(page), 'Copy');
      noPageErrors();
    });

    test('R21: Export announces "Exported gc-export-201.json"; focus stays on Export', async ({ page }) => {
      await openBuilder(page, A.ids);
      await press(page, basketWord(page, 'Professorin'), 'Enter', 'the word "Professorin"');
      await press(page, placeButton(page, 0), 'Enter', 'the place button, position 1');
      await sentenceSettled(page);

      const mark = await announcedCount(page);
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        press(page, exportButton(page), 'Enter', 'Export'),
      ]);
      expect(download.suggestedFilename()).toBe(`gc-export-${A.id}.json`);
      await expectAnnounced(page, mark, `Exported gc-export-${A.id}.json`);
      await expectFocusStays(page, exportButton(page), 'Export');
      noPageErrors();
    });
  });

  // ── R22 ──────────────────────────────────────────────────────────────────────────────────────

  test.describe('R22: only the latest translation is shown and announced', () => {
    test.describe.configure({ timeout: 10 * 60_000 });

    const WORD = 'Professorin';
    const CORS = { 'access-control-allow-origin': '*' };
    const TRANSLATE = new RegExp('^' + NO_RULE_ENGINE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/translate\\?');
    // Each held response is unique to its request, so a stale one is recognisable.
    const heldAnswer = (i: number, text: string) => `EN ${i + 1}: ${text}`;

    interface Held {
      text: string;
      // Lets the response go; resolves once it has been handed to the browser.
      release: () => Promise<void>;
    }

    const caseArb = fc.integer({ min: 2, max: 5 }).chain((n) =>
      fc.record({
        n: fc.constant(n),
        // The order the held responses are released in: a permutation of 0..n-1.
        order: fc.shuffledSubarray(
          Array.from({ length: n }, (_, i) => i),
          { minLength: n, maxLength: n },
        ),
        delays: fc.array(fc.integer({ min: 0, max: 80 }), { minLength: n, maxLength: n }),
        positions: fc.array(fc.integer({ min: 0, max: A.position.length - 1 }), { minLength: n, maxLength: n }),
      }),
    );

    test('R22: whatever order 2-5 /translate responses arrive in, the displayed and announced translation is the last request\'s, and /translate requests equal sentence changes', async ({
      page,
    }) => {
      await routeRuleEngine(page);
      let holding = false;
      let held: Held[] = [];
      let translateRequests = 0;
      // Registered last, so tried first: /translate only. The word's own translation (selectWord)
      // goes on to the fixture route; every later one is held until the test releases it.
      await page.route(TRANSLATE, async (route: Route) => {
        translateRequests++;
        if (!holding) return route.fallback();
        const i = held.length;
        const text = new URL(route.request().url()).searchParams.get('text') ?? '';
        let open!: () => void;
        let sent!: () => void;
        const gate = new Promise<void>((resolve) => (open = resolve));
        const fulfilled = new Promise<void>((resolve) => (sent = resolve));
        held.push({ text, release: () => (open(), fulfilled) });
        await gate;
        try {
          await route.fulfill({
            status: 200,
            headers: CORS,
            contentType: 'application/json',
            body: JSON.stringify({ translation: heldAnswer(i, text), error: null }),
          });
        } finally {
          sent();
        }
      });

      // Coverage: runs whose last response to arrive was a stale one (today's bug shows there), and
      // runs whose last response was the latest request's.
      const cov: Record<string, number> = {};
      const hit = (k: string) => (cov[k] = (cov[k] ?? 0) + 1);

      await fc.assert(
        fc.asyncProperty(caseArb, async ({ n, order, delays, positions }) => {
          const context = `seed ${SEED}, n ${n}, positions ${JSON.stringify(positions)}, release order ${JSON.stringify(order)}, delays ${JSON.stringify(delays)}`;
          holding = false;
          held = [];
          translateRequests = 0;
          try {
            await openBuilder(page, A.ids);
            await press(page, basketWord(page, WORD), 'Enter', `the word "${WORD}"`);
            // The selection's own /translate (the word, not the sentence) has come and gone.
            await expect.poll(() => translateRequests, { message: `${context}: the word's /translate` }).toBe(1);
            await expect.poll(() => page.evaluate(() => window.__translateDone), { message: `${context}: word translate done` }).toBe(1);
            holding = true;
            const mark = await announcedCount(page);

            // n placements of the selected word (it stays selected), each a sentence change.
            let sentenceChanges = 0;
            let sentence = (await currentSentence(page).innerText()).trim();
            for (const [k, pos] of positions.entries()) {
              await press(page, placeButton(page, pos), 'Enter', `${context}: place ${k + 1}, position ${pos + 1}`);
              await expect(currentSentence(page), `${context}: place ${k + 1} changed the sentence`).not.toHaveText(sentence, PRESENT);
              sentence = (await currentSentence(page).innerText()).trim();
              sentenceChanges++;
              await expect.poll(() => held.length, { message: `${context}: /translate for place ${k + 1}` }).toBe(k + 1);
            }
            expect(held[n - 1].text, `${context}: the last request is for the final sentence`).toBe(sentence);

            // Release in the generated order, each after its random delay and once the one before
            // it has been handed to the browser, so they arrive in that order.
            for (const i of order) {
              await new Promise((resolve) => setTimeout(resolve, delays[i]));
              await held[i].release();
            }
            hit(order[n - 1] === n - 1 ? 'latestLast' : 'staleLast');

            // Every response has been handled by the page (axios, dispatch, render), and two
            // frames have passed for the announcer.
            await expect
              .poll(() => page.evaluate(() => window.__translateDone), { message: `${context}: all responses handled` })
              .toBe(1 + n);
            await page.evaluate(
              () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
            );

            const latest = heldAnswer(n - 1, held[n - 1].text);
            expect
              .soft(await translationValue(page).innerText(), `R22: ${context}: the displayed translation is the last request's`)
              .toBe(latest);
            const announced = (await announcedSince(page, mark, 'status')).filter((t) => t.startsWith('Translation:'));
            expect
              .soft(announced, `R22: ${context}: the only translation announced is the last request's`)
              .toEqual([`Translation: ${latest}`]);
            // No call added: one /translate per sentence change (the word's own is not one).
            expect(translateRequests - 1, `R22: ${context}: /translate requests vs sentence changes`).toBe(sentenceChanges);
            expect(sentenceChanges).toBe(n);
          } finally {
            holding = false;
            for (const h of held) void h.release();
          }
        }),
        { numRuns: 10, seed: SEED, endOnFailure: true },
      );

      const summary = `seed ${SEED}: ${JSON.stringify(cov)}`;
      test.info().annotations.push({ type: 'coverage', description: summary });
      expect(cov.staleLast ?? 0, `runs whose last response to arrive was stale (${summary})`).toBeGreaterThan(0);
      expect(cov.latestLast ?? 0, `runs whose last response to arrive was the latest (${summary})`).toBeGreaterThan(0);
      noPageErrors();
    });
  });

  // ── R23 ──────────────────────────────────────────────────────────────────────────────────────

  test('R23: with the Rule Engine down, "Translating…" and "Looking for examples…" give way to visible, announced errors', async ({
    page,
  }) => {
    const refused = await blockRuleEngine(page);
    await openBuilder(page, A.ids);
    await press(page, basketWord(page, 'Professorin'), 'Enter', 'the word "Professorin"');
    const mark = await announcedCount(page);
    await press(page, placeButton(page, 0), 'Enter', 'the place button, position 1');
    await expect(position(page, 0).locator('.cs__chip-text')).toHaveText(['Professorin'], PRESENT);
    await expect
      .poll(() => refused.filter((u) => /\/translate\?text=Professorin$/.test(u)).length, {
        message: 'the sentence translation was attempted and refused',
      })
      .toBeGreaterThan(1); // the word's own, then the sentence's
    await expect.poll(() => refused.filter((u) => /\/examples\?/.test(u)).length).toBeGreaterThan(0);

    await expect(translationValue(page), 'R23: the translation error replaces "Translating…"').toContainText(
      'Translation unavailable',
      { timeout: 5_000 },
    );
    await expect(translationValue(page)).not.toContainText('Translating');
    await expect(translationValue(page)).toBeVisible();
    await expect(examplesPanel(page), 'R23: the examples error replaces "Looking for examples…"').toContainText(
      'Examples unavailable',
      { timeout: 5_000 },
    );
    await expect(examplesPanel(page)).not.toContainText('Looking for examples');
    await expect(examplesPanel(page).getByText('Examples unavailable')).toBeVisible();

    for (const text of ['Translation unavailable', 'Examples unavailable']) {
      await expect
        .poll(async () => (await announcedSince(page, mark, 'alert')).some((t) => t.includes(text)), {
          message: `R23: the role="alert" region carried "${text}"`,
          timeout: 5_000,
        })
        .toBe(true);
    }
    noPageErrors();
  });
});
