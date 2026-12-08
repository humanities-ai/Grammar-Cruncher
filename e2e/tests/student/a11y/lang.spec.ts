import { test, expect, type Page } from '@playwright/test';
import * as fc from 'fast-check';
import { NO_RULE_ENGINE, URLS } from '../../../stack';
import { WORD_INFO, localOnly, routeRuleEngine, type RuleEngineRequest } from '../../../a11y/fixtures/rule-engine';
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
//
// Review fix (S5 finding 4): German that still inherited `en` on T7's branch. Each fragment is
// checked twice: by a class the fix adds (the markup below), and at the text itself, so the test
// is red today for the language and not only for a missing class.
// - The Perfekt form ("hat erklärt"): `<span className="cs__paradigm-perfekt-form" lang="de">`
//   in `.cs__paradigm-perfekt`, beside the `.cs__paradigm-label` "Perfekt".
// - The lemma in each paradigm title ("Conjugation — erklären", "Declension — Professorin"):
//   `<span className="cs__paradigm-lemma" lang="de">{paradigm.lemma}</span>`; the English
//   "Conjugation —" / "Declension —" stays `en`.
// - The quoted query in the Example Sentences heading: `<span className="cs__examples-query-text"
//   lang="de">{query}</span>` inside `.cs__examples-query`; its English ` — for "…"` stays `en`. It
//   shows while examples are still answering for the previous sentence; each run holds one
//   /examples response to reach that state.
// - The Lemma value in Word Info: `<span className="cs__info-feature-val cs__info-lemma" lang="de">`.
//   It shows only when a token's lemma differs from its text; each run selects "jeden Tag", whose
//   word-info answer (synthetic, below) has "jeden" with lemma "jeder".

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
  // Review fix (S5 finding 4): the markup the fix adds.
  '.cs__paradigm-perfekt-form',
  '.cs__paradigm-lemma',
  '.cs__examples-query-text',
  '.cs__info-lemma',
];
const ENGLISH = [
  '.cs__translation-value',
  '.cs__example-en',
  '.cs__info-translation',
  '.cs__basket-subtitle',
  // The English around the German fragments above: only the fragment is German.
  '.cs__paradigm-title',
  '.cs__examples-query',
];
// German text checked at the text node (nearest [lang] of its parent): each key names the
// fragment, and is counted like a selector.
const FRAGMENTS = {
  perfekt: '.cs__paradigm-perfekt: the Perfekt form',
  title: '.cs__paradigm-title: the lemma',
  query: '.cs__examples-query: the quoted query',
  lemma: '.cs__info-feature "Lemma": its value',
};

// A modifier with two tokens; its synthetic word-info answer gives the first a lemma that differs
// from its text, so Word Info shows a "Lemma" row.
const LEMMA_WORD = 'jeden Tag';
const LEMMA_WORD_INFO = {
  spelling: LEMMA_WORD,
  tokens: [
    { text: 'jeden', lemma: 'jeder', pos: 'Determiner', features: { Case: 'Accusative', Gender: 'Masculine', Number: 'Singular' } },
    { text: 'Tag', lemma: 'Tag', pos: 'Noun', features: { Case: 'Accusative', Gender: 'Masculine', Number: 'Singular' } },
  ],
};
const EXAMPLES_URL = new RegExp('^' + NO_RULE_ENGINE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/examples');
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
    ({ german, english, labels, basketKey, fragments }) => {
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
      // German text nodes: every non-blank text node under `root` that `english` doesn't claim.
      const textCheck = (key: string, root: Element, english: (el: Element, text: string) => boolean) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const text = (n.textContent ?? '').trim();
          if (!text || english(n.parentElement!, text)) continue;
          matched[key]++;
          const got = langOf(n.parentElement);
          if (got !== 'de') wrong.push(`${key} "${short(text)}": nearest [lang] is ${got === null ? 'none' : `"${got}"`}, want "de"`);
        }
      };
      for (const key of Object.values(fragments)) matched[key] = 0;
      document.querySelectorAll('.cs__paradigm-perfekt').forEach((el) =>
        textCheck(fragments.perfekt, el, (parent) => !!parent.closest('.cs__paradigm-label')),
      );
      document.querySelectorAll('.cs__paradigm-title').forEach((el) =>
        textCheck(fragments.title, el, (_p, text) => /^(Conjugation|Declension)\s*—?$/.test(text)),
      );
      document.querySelectorAll('.cs__examples-query').forEach((el) =>
        textCheck(fragments.query, el, (_p, text) => /^[\s—–"“”„]*(for)?[\s—–"“”„]*$/.test(text)),
      );
      for (const row of Array.from(document.querySelectorAll('.cs__info-feature'))) {
        const k = row.querySelector('.cs__info-feature-key');
        if ((k?.textContent ?? '').trim() !== 'Lemma') continue;
        row.querySelectorAll('.cs__info-feature-val').forEach((el) => textCheck(fragments.lemma, el, () => false));
      }
      return { matched, wrong };
    },
    { german: GERMAN, english: ENGLISH, labels: BASKET_LABELS, basketKey: BASKET_KEY, fragments: FRAGMENTS },
  );
}

let requests: RuleEngineRequest[] = [];
let pageErrors: string[] = [];
// While set, /examples responses wait for it (the route answers them once it resolves).
let examplesHeld: Promise<void> | null = null;

// Copy writes the clipboard; without the permission its rejected promise raises CRA's dev overlay,
// which covers the page.
test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URLS.student });
  await localOnly(page);
  requests = await routeRuleEngine(page, {
    'word-info': (q) => ({ json: q === LEMMA_WORD ? LEMMA_WORD_INFO : WORD_INFO[q] ?? { spelling: q, tokens: [] } }),
  });
  // Registered last, so tried first: holds an /examples response while `examplesHeld` is set, then
  // hands it to the fixture route above.
  examplesHeld = null;
  await page.route(EXAMPLES_URL, async (route) => {
    if (examplesHeld) await examplesHeld;
    await route.fallback();
  });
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

          // Word Info with a "Lemma" row (the lemma differs from the token's text).
          await basketWord(page, LEMMA_WORD).focus();
          await page.keyboard.press('Enter');
          await expect(page.locator('.cs__info-feature-key', { hasText: /^Lemma$/ })).toHaveCount(1);
          await checkAt('word info, lemma');

          // Examples still answering for the previous sentence: the heading quotes that query.
          await settle(page);
          const before = (await currentSentence(page).innerText()).trim();
          let release = () => {};
          examplesHeld = new Promise<void>((r) => (release = r));
          try {
            await runKeyboard(page, [{ kind: 'place', word: 'heute', pos: A.position.length - 1, key: 'Enter' }]);
            await expect(currentSentence(page)).not.toHaveText(before);
            await expect(page.locator('.cs__examples-query')).toContainText(`"${before}"`);
            await checkAt('examples for the previous sentence');
          } finally {
            examplesHeld = null;
            release();
          }
          await settle(page);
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
    for (const sel of [...GERMAN, ...ENGLISH, BASKET_KEY, ...Object.values(FRAGMENTS)]) {
      expect(total[sel] ?? 0, `elements matching ${sel} across the runs (${summary})`).toBeGreaterThan(0);
    }
    expect(requests.length, 'the Rule Engine was answered from fixtures').toBeGreaterThan(0);
    expect(pageErrors, `uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
