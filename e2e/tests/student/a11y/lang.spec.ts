import { test, expect, type Page } from '@playwright/test';
import * as fc from 'fast-check';
import { URLS } from '../../../stack';
import { localOnly, routeRuleEngine, type RuleEngineRequest } from '../../../a11y/fixtures/rule-engine';
import {
  ASSIGNMENT_201,
  basketWord,
  builderOpsArb,
  chipEditInput,
  chipTexts,
  composeRow,
  currentSentence,
  describeOps,
  openBuilder,
  runKeyboard,
  sentenceSettled,
  stagedTile,
  tokenInput,
  tokenTexts,
  type BuilderOp,
} from '../../../a11y/builder';

// T7 of docs/specs/title-ii-ada/plan.md, R25 (SC 3.1.1, 3.1.2), as a property. After any sequence
// of T5/T6 ops on assignment 201, every element matching a German selector has
// `closest('[lang]').getAttribute('lang') === 'de'`, and every English one `'en'` (plan.md T7):
// - German: `.cs__word-btn`, the chip buttons and inputs, the token buttons and inputs,
//   `#staged-clause-input`, `.cs__clause-text`, `.cs__seg`, `.cs__log-sentence`, `.cs__info-word`,
//   `.cs__paradigm-table td`, `.cs__example-de`, and the "Wer?" and "Was?" text of
//   `.cs__basket-title`.
// - English: `.cs__translation-value`, `.cs__example-en`, `.cs__info-translation`,
//   `.cs__basket-subtitle`.
// Each run checks the random state, then reveals what ops alone leave closed and checks again:
// a selected word's info panel (word, translation, paradigm table), an open chip edit, an open
// token edit, a locked clause. Coverage counters prove every selector matched something.
// The Rule Engine is answered from e2e/a11y/fixtures (synthetic, seed words), and every request is
// counted; nothing but the local stack is reachable. Seed facts: apps/admin/mock-backend/seed.js.

const A = ASSIGNMENT_201;
const SEED = Number(process.env.FC_SEED ?? 20261208);

const GERMAN = [
  '.cs__word-btn',
  '.cs__chip-text',
  '.cs__chip-input',
  '.cs__clause-token-text',
  '.cs__clause-token-input',
  '#staged-clause-input',
  '.cs__clause-text',
  '.cs__seg',
  '.cs__log-sentence',
  '.cs__info-word',
  '.cs__paradigm-table td',
  '.cs__example-de',
];
const ENGLISH = ['.cs__translation-value', '.cs__example-en', '.cs__info-translation', '.cs__basket-subtitle'];
// German basket labels: text inside `.cs__basket-title`, checked at the text node.
const BASKET_LABELS = ['Wer?', 'Was?'];
const BASKET_KEY = '.cs__basket-title "Wer?" / "Was?"';

// Words with fixture answers for word-info, paradigm and translation, so the info panel shows the
// word, its translation and a paradigm table.
const INFO_WORDS = ['Professorin', 'erklären', 'lesen'] as const;

interface LangCheck {
  matched: Record<string, number>;
  wrong: string[];
}

// One pass over the page: how many elements each selector matched, and every one whose nearest
// [lang] isn't the expected language.
function checkLang(page: Page): Promise<LangCheck> {
  return page.evaluate(
    ({ german, english, labels, basketKey }) => {
      const matched: Record<string, number> = {};
      const wrong: string[] = [];
      const langOf = (el: Element | null) => (el ? el.closest('[lang]')?.getAttribute('lang') ?? null : null);
      const short = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
      const check = (sel: string, want: string) => {
        const els = Array.from(document.querySelectorAll(sel));
        matched[sel] = els.length;
        for (const el of els) {
          const got = langOf(el);
          if (got !== want) {
            const text = el instanceof HTMLInputElement ? el.value : el.textContent;
            wrong.push(`${sel} "${short(text)}": nearest [lang] is ${got === null ? 'none' : `"${got}"`}, want "${want}"`);
          }
        }
      };
      german.forEach((s) => check(s, 'de'));
      english.forEach((s) => check(s, 'en'));
      matched[basketKey] = 0;
      for (const title of Array.from(document.querySelectorAll('.cs__basket-title'))) {
        const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const label = labels.find((l) => (n!.textContent ?? '').includes(l));
          if (!label) continue;
          matched[basketKey]++;
          const got = langOf(n.parentElement);
          if (got !== 'de') wrong.push(`${basketKey} "${label}": nearest [lang] is ${got === null ? 'none' : `"${got}"`}, want "de"`);
        }
      }
      return { matched, wrong };
    },
    { german: GERMAN, english: ENGLISH, labels: BASKET_LABELS, basketKey: BASKET_KEY },
  );
}

let requests: RuleEngineRequest[] = [];
let pageErrors: string[] = [];

// Copy writes the clipboard; without the permission its rejected promise raises CRA's dev overlay,
// which covers the page.
test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URLS.student });
  await localOnly(page);
  requests = await routeRuleEngine(page);
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});

// The Rule Engine's answers for the current sentence are on screen (translation and examples).
async function settle(page: Page) {
  const current = (await currentSentence(page).innerText()).trim();
  if (current && current !== '—') await sentenceSettled(page);
}

test.describe('a11y lang (builder)', () => {
  test('R25: German text is lang="de" and English text lang="en", after any ops (property)', async ({ page }) => {
    // Ten runs, each with up to four chunks of ops and four checks.
    test.setTimeout(20 * 60_000);
    const total: Record<string, number> = {};
    const stages: Record<string, number> = {};
    let randomState = 0;

    const arb = fc.tuple(
      builderOpsArb({ maxChunks: 4 }),
      fc.record({ info: fc.constantFrom(...INFO_WORDS), pos: fc.integer({ min: 0, max: A.position.length - 1 }) }),
    );
    await fc.assert(
      fc.asyncProperty(arb, async ([ops, { info, pos }]: [BuilderOp[], { info: string; pos: number }]) => {
        const context = `seed ${SEED}, ops ${describeOps(ops)}, info word ${info}, position ${pos + 1}`;
        const checkAt = async (stage: string) => {
          const { matched, wrong } = await checkLang(page);
          for (const [sel, n] of Object.entries(matched)) total[sel] = (total[sel] ?? 0) + n;
          stages[stage] = (stages[stage] ?? 0) + 1;
          expect(wrong, `${context}\nR25 at "${stage}": elements in the wrong language`).toEqual([]);
        };
        try {
          await openBuilder(page, A.ids);
          let changed = 0;
          await runKeyboard(page, ops, { onOp: (_op, c) => void (c && changed++) });
          if (changed > 0) randomState++;
          await settle(page);
          await checkAt('after the ops');

          // The info panel: word, translation and paradigm table (fixtures).
          await basketWord(page, info).focus();
          await page.keyboard.press('Enter');
          await expect(page.locator('.cs__info-word').first()).toHaveText(info);
          await expect(page.locator('.cs__info-translation')).toHaveCount(1);
          await expect(page.locator('.cs__paradigm-table')).toHaveCount(1);
          await checkAt('word info');

          // An open chip edit (a word is placed first when no position has one).
          if ((await page.locator('.cs__positions .cs__chip-text').count()) === 0) {
            await runKeyboard(page, [{ kind: 'place', word: info, pos, key: 'Enter' }]);
          }
          await settle(page);
          const filled = await page
            .locator('.cs__positions .cs__position')
            .evaluateAll((els) => els.findIndex((el) => !!el.querySelector('.cs__chip-text')));
          await chipTexts(page, filled).first().focus();
          await page.keyboard.press('Enter');
          await expect(chipEditInput(page, filled)).toBeFocused();
          await checkAt('chip edit');
          await page.keyboard.press('Escape');
          await expect(chipEditInput(page, filled)).toHaveCount(0);

          // An open token edit in an unlocked staged clause.
          if ((await stagedTile(page).count()) > 0) {
            await runKeyboard(page, [{ kind: 'placeLocked', anchor: -1, key: 'Enter' }]);
          }
          if ((await tokenTexts(page).count()) === 0) {
            await runKeyboard(page, [{ kind: 'compose', text: 'weil', key: 'Enter' }]);
          }
          await tokenTexts(page).first().focus();
          await page.keyboard.press('Enter');
          await expect(tokenInput(page)).toBeFocused();
          await checkAt('token edit');
          await page.keyboard.press('Escape');
          await expect(tokenInput(page)).toHaveCount(0);

          // A locked clause.
          await runKeyboard(page, [{ kind: 'lock', key: 'Enter' }]);
          await expect(composeRow(page).locator('.cs__clause-text')).toHaveCount(1);
          await checkAt('locked clause');
        } catch (e) {
          if (e instanceof Error && !e.message.startsWith(context)) e.message = `${context}\n${e.message}`;
          throw e;
        }
      }),
      { numRuns: 10, seed: SEED, endOnFailure: true },
    );

    const summary = `seed ${SEED}: random states ${randomState}/10; matches ${JSON.stringify(total)}; checks ${JSON.stringify(stages)}; Rule Engine requests ${requests.length}`;
    test.info().annotations.push({ type: 'coverage', description: summary });
    console.log(`R25 coverage: ${summary}`);
    expect(randomState, `runs whose ops changed the builder (${summary})`).toBeGreaterThan(0);
    for (const sel of [...GERMAN, ...ENGLISH, BASKET_KEY]) {
      expect(total[sel] ?? 0, `elements matching ${sel} across the runs (${summary})`).toBeGreaterThan(0);
    }
    expect(requests.length, 'the Rule Engine was answered from fixtures').toBeGreaterThan(0);
    expect(pageErrors, `uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
