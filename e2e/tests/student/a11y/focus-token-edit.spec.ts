import { test, expect, type Locator, type Page } from '@playwright/test';
import * as fc from 'fast-check';
import { URLS } from '../../../stack';
import { localOnly, routeRuleEngine } from '../../../a11y/fixtures/rule-engine';
import {
  ASSIGNMENT_105,
  CHIP_TEXTS,
  CLAUSE_TEXTS,
  WORDS_105,
  WORDS_105_FIRST_PAGE,
  WORDS_105_PAGE_2,
  builderOpsArb,
  clauseInput,
  composeRow,
  describeOps,
  openBuilder,
  runKeyboard,
  tokenInput,
  tokenTexts,
  type ActivateKey,
  type BuilderOp,
} from '../../../a11y/builder';

// T18 of docs/specs/title-ii-ada/plan.md, R12 token row (D-17 A, 2026-12-08). Written from the
// spec, before the product change. design.md "Focus successor table":
//   Token edit commit or cancel (a staged clause's token) -> the token's button; if the commit
//   emptied it, the clause input.
// plan.md puts this test in focus-builder.spec.ts; the kit's test guard refuses edits to that
// existing file, so it lives here, with the same method as that file's other R12 rows: each run
// starts from a random reachable state (a fast-check sequence of T5's and T6's ops on assignment
// 105, run by keyboard, `numRuns: 5`), then performs the row's operation by keyboard alone
// (`focus()` on the token, Enter or Space to open it, then Enter or Escape), and checks
// `document.activeElement` is the successor, never <body>. Every run takes each branch: commit,
// cancel, and an emptying commit.
// The Rule Engine is answered from e2e/a11y/fixtures; nothing but the local stack is reachable.
// Seed facts: apps/admin/mock-backend/seed.js. Synthetic data only.

const B = ASSIGNMENT_105;
const SEED = Number(process.env.FC_SEED ?? 20261208);
const RUNS = 5;
const PRESENT = { timeout: 2_000 };

const stateArb = builderOpsArb({
  words: WORDS_105,
  chipWords: WORDS_105_FIRST_PAGE,
  positions: B.position.length,
  recyclePages: WORDS_105_PAGE_2,
  maxChunks: 3,
});
const keyArb = fc.constantFrom<ActivateKey>('Enter', 'Space');
const anyIndex = fc.integer({ min: 0, max: 20 });

test.use({ viewport: { width: 1280, height: 1400 } });

let pageErrors: string[] = [];

// Copy writes the clipboard; without the permission its rejected promise raises CRA's dev overlay.
test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URLS.student });
  await localOnly(page);
  await routeRuleEngine(page);
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});

const noPageErrors = () => expect(pageErrors, `uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);

type Coverage = Record<string, number>;
const hit = (cov: Coverage, what: string) => (cov[what] = (cov[what] ?? 0) + 1);

function expectCovered(cov: Coverage, branches: string[]) {
  const summary = `seed ${SEED}: ${JSON.stringify(cov)}`;
  test.info().annotations.push({ type: 'coverage', description: summary });
  console.log(`${test.info().title} coverage: ${summary}`);
  expect(cov.randomState ?? 0, `runs that started from a state the random ops changed (${summary})`).toBeGreaterThan(0);
  for (const b of branches) expect(cov[b] ?? 0, `runs that took the "${b}" branch (${summary})`).toBeGreaterThan(0);
}

async function fromRandomState(page: Page, ops: BuilderOp[], cov: Coverage) {
  await openBuilder(page, B.ids);
  let changed = 0;
  await runKeyboard(page, ops, { onOp: (_op, c) => void (c && changed++) });
  if (changed > 0) hit(cov, 'randomState');
}

async function property<T>(arb: fc.Arbitrary<[BuilderOp[], T]>, body: (ops: BuilderOp[], v: T) => Promise<void>) {
  await fc.assert(
    fc.asyncProperty(arb, async ([ops, v]) => {
      const context = `seed ${SEED}, ops ${describeOps(ops)}, params ${JSON.stringify(v)}`;
      try {
        await body(ops, v);
      } catch (e) {
        if (e instanceof Error && !e.message.startsWith(context)) e.message = `${context}\n${e.message}`;
        throw e;
      }
    }),
    { numRuns: RUNS, seed: SEED, endOnFailure: true },
  );
}

async function press(page: Page, target: Locator, key: string, what: string) {
  await expect(target, `${what}: exactly one such control`).toHaveCount(1, PRESENT);
  await target.focus();
  await expect(target, `${what}: focused before the key press`).toBeFocused(PRESENT);
  await page.keyboard.press(key);
}

// R12: focus is on `successor`, and not on <body>.
async function expectFocus(page: Page, successor: Locator, op: string, name: string) {
  await expect(successor, `${op}: the successor (${name}) exists, once`).toHaveCount(1, PRESENT);
  await expect
    .poll(
      () =>
        successor.evaluate((el) => {
          const a = document.activeElement;
          if (!a || a === document.body || a === document.documentElement) return 'focus is on <body>';
          if (a === el) return 'ok';
          const label = (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50);
          return `focus is on <${a.tagName.toLowerCase()} class="${a.getAttribute('class') ?? ''}"> "${label}"`;
        }),
      { message: `R12: after ${op}, focus is on ${name}, never <body>`, timeout: 3_000 },
    )
    .toBe('ok');
}

// Leaves the staging row empty: a locked clause is placed, an unlocked one with text is locked
// and placed, an empty one is discarded.
async function freeStaging(page: Page) {
  await runKeyboard(page, [
    { kind: 'lock', key: 'Enter' },
    { kind: 'placeLocked', anchor: -1, key: 'Enter' },
    { kind: 'discard', key: 'Enter' },
  ]);
  await expect(composeRow(page), 'the staging row is free').toHaveCount(0, PRESENT);
}

test.describe('a11y focus successors (builder, token edit)', () => {
  test.describe.configure({ timeout: 10 * 60_000 });

  test('R12, D-17: Token edit commit or cancel (a staged clause\'s token) -> the token\'s button; an emptying commit -> the clause input', async ({
    page,
  }) => {
    const cov: Coverage = {};
    const texts = CHIP_TEXTS.filter(Boolean);
    await property(
      fc.tuple(
        stateArb,
        fc.record({
          tokens: fc.array(fc.constantFrom(...CLAUSE_TEXTS), { minLength: 2, maxLength: 3 }),
          t1: anyIndex,
          t2: anyIndex,
          t3: anyIndex,
          text: fc.constantFrom(...texts),
          key: keyArb,
        }),
      ),
      async (ops, { tokens: initial, t1, t2, t3, text, key }) => {
        const tokens = [...initial];
        await fromRandomState(page, ops, cov);
        await freeStaging(page);
        await runKeyboard(page, tokens.map((t): BuilderOp => ({ kind: 'compose', text: t, key })));
        await expect(tokenTexts(page), "the staged clause's tokens").toHaveText(tokens, PRESENT);

        // Opens token `i` by keyboard and replaces the input's text.
        const openAndType = async (i: number, value: string) => {
          await press(page, tokenTexts(page).nth(i), key, `token ${i + 1} ("${tokens[i]}")`);
          await expect(tokenInput(page), `token ${i + 1}'s edit input is open and focused`).toBeFocused(PRESENT);
          await page.keyboard.press('ControlOrMeta+a');
          if (value) await page.keyboard.type(value);
          else await page.keyboard.press('Delete');
        };

        // Enter commits: focus on that token's button, which shows the new text.
        const c = t1 % tokens.length;
        await openAndType(c, text);
        await page.keyboard.press('Enter');
        await expect(tokenInput(page), 'Enter closes the token edit').toHaveCount(0, PRESENT);
        tokens[c] = text;
        await expect(tokenTexts(page), 'Enter committed the new text').toHaveText(tokens, PRESENT);
        await expectFocus(page, tokenTexts(page).nth(c), `committing token ${c + 1}'s edit (Enter)`, `token ${c + 1}'s button`);
        hit(cov, 'committed');

        // Escape cancels: the old text stays, focus on that token's button.
        const e = t2 % tokens.length;
        await openAndType(e, 'obwohl');
        await page.keyboard.press('Escape');
        await expect(tokenInput(page), 'Escape closes the token edit').toHaveCount(0, PRESENT);
        await expect(tokenTexts(page), 'Escape kept the old text').toHaveText(tokens, PRESENT);
        await expectFocus(page, tokenTexts(page).nth(e), `cancelling token ${e + 1}'s edit (Escape)`, `token ${e + 1}'s button`);
        hit(cov, 'cancelled');

        // A commit that empties the token removes it: focus on the clause input.
        const d = t3 % tokens.length;
        await openAndType(d, '');
        await page.keyboard.press('Enter');
        await expect(tokenInput(page), 'Enter closes the token edit').toHaveCount(0, PRESENT);
        await expect(tokenTexts(page), 'the emptied token is gone').toHaveText(
          tokens.filter((_, j) => j !== d),
          PRESENT,
        );
        await expectFocus(page, clauseInput(page), `emptying token ${d + 1} (Enter)`, 'the clause input');
        hit(cov, 'emptied');
      },
    );
    expectCovered(cov, ['committed', 'cancelled', 'emptied']);
    noPageErrors();
  });
});
