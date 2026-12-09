// The R2 page-state inventory (docs/specs/title-ii-ada design.md "Page-state inventory", plan.md
// "Inventory (T2)"). Every state runs at every width in tests/<app>/a11y/axe.spec.ts. `ready` waits
// on a locator that proves the state, never on a bare timeout: an unsettled state would pin noise
// into pending.ts. States added after S1 must pass at zero violations (`since` names the task).
// Seed facts: apps/admin/mock-backend/seed.js. Synthetic data only.
import { expect, type Locator, type Page } from '@playwright/test';
import { EXAMPLES, translationFor } from './fixtures/rule-engine';

export interface PageState {
  app: 'student' | 'admin';
  name: string;
  url: string;
  // 'down' (the default): every Rule Engine call is refused. 'fixtures': answered from fixtures/.
  ruleEngine?: 'down' | 'fixtures';
  setup?: (page: Page) => Promise<void>;
  ready: (page: Page) => Promise<void>;
  since?: string;
}

export const WIDTHS = [1280, 320] as const;
export const key = (s: PageState, w: number) => `${s.app}/${s.name}@${w}`;

const visible = (l: Locator) => expect(l).toBeVisible();
const h1 = (page: Page, name: string | RegExp) =>
  visible(page.getByRole('heading', { level: 1, name }));
const h2 = (page: Page, name: string | RegExp) =>
  visible(page.getByRole('heading', { level: 2, name }));

// ── Student ──────────────────────────────────────────────────────────────────────────────────

// Course GER5006 (id 2), section T700 (id 3): assignment 201 (vocab list, assessment, 4 positions).
// Course GER2340 (id 1), section T600 (id 1): 101 (practice), 102 (passage), 105 (Recycle).
const A201 = 'Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale';
const BUILDER_201 = '/assignment?c=2&s=3&a=201&bypass=true';

const basketWord = (page: Page, spelling: string) =>
  page.locator('.cs__baskets').getByRole('button', { name: spelling, exact: true });
const slot = (page: Page, n: number) => page.locator('.cs__position-slot').nth(n);
const chip = (page: Page, n: number, spelling: string) =>
  slot(page, n).locator('.cs__chip-text', { hasText: spelling });
const currentSentence = (page: Page) => page.locator('.cs__log-current .cs__log-sentence');

async function builderLoaded(page: Page) {
  await h1(page, A201);
  await visible(basketWord(page, 'Professorin'));
}

// Word Info shows the routed answers for `spelling` (word-info, paradigm, and its translation).
async function wordInfoShown(page: Page, spelling: string, table: 'Declension' | 'Conjugation') {
  await expect(page.locator('.cs__paradigm-title')).toHaveText(`${table} — ${spelling}`);
  await expect(page.locator('.cs__info-translation')).toHaveText(translationFor(spelling));
}

// Translation and examples have answered for the current sentence. getTranslation has no
// sequence guard (R22), so setup steps wait for this after every change.
async function sentenceSettled(page: Page) {
  const text = (await currentSentence(page).innerText()).trim();
  await expect(page.locator('.cs__translation-value')).toHaveText(translationFor(text));
  await expect(page.locator('.cs__example')).toHaveCount(EXAMPLES.length);
  await expect(page.locator('.cs__examples-query')).toHaveCount(0);
}

// Drag "Professorin" to position 1, then "erklären" to position 2 (each drag also selects the word).
async function fillTwoPositions(page: Page, settle: boolean) {
  await builderLoaded(page);
  await basketWord(page, 'Professorin').dragTo(slot(page, 0));
  await visible(chip(page, 0, 'Professorin'));
  if (settle) await sentenceSettled(page);
  await basketWord(page, 'erklären').dragTo(slot(page, 1));
  await visible(chip(page, 1, 'erklären'));
  await expect(currentSentence(page)).toHaveText(/Professorin erklären/);
}

async function filledReady(page: Page) {
  await expect(currentSentence(page)).toHaveText(/Professorin erklären/);
  await wordInfoShown(page, 'erklären', 'Conjugation');
  await sentenceSettled(page);
}

async function stageClause(page: Page) {
  await fillTwoPositions(page, true);
  await filledReady(page);
  await page.locator('.cs__clause-source').click();
  await page.getByRole('textbox', { name: 'Clause text' }).fill('weil');
}

async function lockClause(page: Page) {
  await stageClause(page);
  const input = page.getByRole('textbox', { name: 'Clause text' });
  await input.press('Enter'); // commits the draft as a token
  await visible(page.locator('.cs__clause--editing .cs__clause-token-text', { hasText: 'weil' }));
  await input.press('Enter'); // empty draft: locks (CS:432-436)
  await visible(page.locator('.cs__compose .cs__clause--locked'));
}

// The locked "weil" dragged to the first insertion point (before position 1).
async function placeClause(page: Page) {
  await lockClause(page);
  await page.locator('.cs__compose .cs__clause--locked').dragTo(page.locator('.cs__zone').first());
}

const placedClause = (page: Page) => page.locator('.cs__field .cs__clause--locked');

const STUDENT: PageState[] = [
  {
    app: 'student',
    name: 'course-picker-empty',
    url: '/',
    ready: async (page) => {
      await h1(page, 'Select Course and Section');
      await visible(page.getByLabel('Course:'));
    },
  },
  {
    app: 'student',
    name: 'course-picker-filled',
    url: '/',
    setup: async (page) => {
      await page.getByLabel('Course:').click();
      await page.getByRole('option', { name: 'GER5006' }).click();
      await page.getByLabel('Section:').click();
      await page.getByRole('option', { name: 'T700' }).click();
    },
    ready: async (page) => {
      await expect(page.getByLabel('Course:')).toHaveValue('GER5006');
      await expect(page.getByLabel('Section:')).toHaveValue('T700');
      await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(0);
    },
  },
  {
    app: 'student',
    name: 'assignments-modules',
    url: '/assignments?c=2&s=3',
    ready: async (page) => {
      await visible(page.locator('.group-btn__left--selected'));
      await h2(page, /^Module: /);
      await visible(page.getByText(A201));
    },
  },
  {
    app: 'student',
    name: 'assignments-due',
    url: '/assignments?c=2&s=3',
    setup: async (page) => {
      await visible(page.getByText(A201));
      await page.getByRole('button', { name: 'Due Date' }).click();
    },
    ready: async (page) => {
      await visible(page.locator('.group-btn__mid--selected'));
      await visible(page.getByText(A201));
    },
  },
  {
    app: 'student',
    name: 'directions',
    url: '/assignment?c=2&s=3&a=201',
    ready: async (page) => {
      await h1(page, A201);
      await h2(page, 'Directions:');
      await h2(page, 'Positions:');
    },
  },
  {
    app: 'student',
    name: 'builder-empty',
    url: BUILDER_201,
    ready: builderLoaded,
  },
  {
    app: 'student',
    name: 'builder-word-selected',
    url: BUILDER_201,
    ruleEngine: 'fixtures',
    setup: async (page) => {
      await builderLoaded(page);
      await basketWord(page, 'Professorin').click();
    },
    ready: (page) => wordInfoShown(page, 'Professorin', 'Declension'),
  },
  {
    app: 'student',
    name: 'builder-verb-selected',
    url: BUILDER_201,
    ruleEngine: 'fixtures',
    setup: async (page) => {
      await builderLoaded(page);
      await basketWord(page, 'erklären').click();
    },
    ready: (page) => wordInfoShown(page, 'erklären', 'Conjugation'),
  },
  {
    app: 'student',
    name: 'builder-filled',
    url: BUILDER_201,
    ruleEngine: 'fixtures',
    setup: (page) => fillTwoPositions(page, true),
    ready: filledReady,
  },
  {
    // R23: with the Rule Engine down, the pending text gives way to visible failure text (D-20).
    app: 'student',
    name: 'builder-rule-engine-down',
    url: BUILDER_201,
    setup: (page) => fillTwoPositions(page, false),
    ready: async (page) => {
      await expect(currentSentence(page)).toHaveText(/Professorin erklären/);
      await visible(page.locator('.cs__info-stub'));
      await expect(page.locator('.cs__translation-value')).toHaveText('Translation unavailable');
      await visible(page.locator('.cs__log-empty', { hasText: 'Examples unavailable' }));
    },
  },
  {
    app: 'student',
    name: 'builder-chip-edit',
    url: BUILDER_201,
    ruleEngine: 'fixtures',
    setup: async (page) => {
      await fillTwoPositions(page, true);
      await filledReady(page);
      await chip(page, 0, 'Professorin').click();
    },
    ready: async (page) => {
      await expect(slot(page, 0).locator('.cs__chip-input')).toHaveValue('Professorin');
      await expect(slot(page, 0).locator('.cs__chip-input')).toBeFocused();
    },
  },
  {
    app: 'student',
    name: 'builder-staged-clause',
    url: BUILDER_201,
    ruleEngine: 'fixtures',
    setup: stageClause,
    ready: async (page) => {
      await expect(page.getByRole('textbox', { name: 'Clause text' })).toHaveValue('weil');
    },
  },
  {
    app: 'student',
    name: 'builder-locked-clause',
    url: BUILDER_201,
    ruleEngine: 'fixtures',
    setup: lockClause,
    ready: async (page) => {
      await expect(page.locator('.cs__compose .cs__clause--locked .cs__clause-text')).toHaveText('weil');
      await expect(page.getByRole('textbox', { name: 'Clause text' })).toHaveCount(0);
    },
  },
  {
    // C10: stands in for "clause-moving mode" until T6 adds it.
    app: 'student',
    name: 'builder-placed-clause',
    url: BUILDER_201,
    ruleEngine: 'fixtures',
    setup: placeClause,
    ready: async (page) => {
      await expect(page.locator('.cs__field .cs__clause--locked .cs__clause-text')).toHaveText('weil');
      await visible(page.locator('.cs__clause-source'));
      await expect(currentSentence(page)).toHaveText(/weil/);
      await sentenceSettled(page);
    },
  },
  {
    // R7, D-2 (T6): the placed "weil" in moving mode, entered by keyboard (Enter on its "Move"
    // button). Every insertion point shows "Place clause here" (five on assignment 201: before
    // position 1 and after each of the four), and "Edit this clause" stands in for the Clause
    // button. Added after S1, so it passes at zero violations: no pending.ts entry.
    app: 'student',
    name: 'builder-clause-moving',
    url: BUILDER_201,
    ruleEngine: 'fixtures',
    since: 'T6',
    setup: async (page) => {
      await placeClause(page);
      await expect(currentSentence(page)).toHaveText(/weil/);
      await sentenceSettled(page);
      const move = placedClause(page).getByRole('button', { name: /^Move\b/ });
      await expect(move, 'the placed clause has one "Move" button').toHaveCount(1);
      await move.focus();
      await page.keyboard.press('Enter');
    },
    ready: async (page) => {
      await expect(page.locator('.cs__field .cs__clause--locked .cs__clause-text')).toHaveText('weil');
      await expect(page.getByRole('button', { name: /Place clause here/ })).toHaveCount(5);
      await visible(page.getByRole('button', { name: /Place clause here/ }).first());
      await visible(page.getByRole('button', { name: /Edit this clause/ }));
      await expect(currentSentence(page)).toHaveText(/weil/);
      await sentenceSettled(page);
    },
  },
  {
    app: 'student',
    name: 'builder-practice',
    url: '/assignment?c=1&s=1&a=101&bypass=true',
    ready: async (page) => {
      await visible(page.locator('.cs__baskets').getByRole('button').first());
      await visible(page.getByRole('button', { name: 'Copy sentence to clipboard' }));
    },
  },
  {
    app: 'student',
    name: 'builder-passage',
    url: '/assignment?c=1&s=1&a=102&bypass=true',
    ready: async (page) => {
      await visible(page.locator('.cs__basket--full'));
      await visible(page.locator('.cs__basket--full').getByRole('button').first());
    },
  },
  {
    app: 'student',
    name: 'builder-recycle',
    url: '/assignment?c=1&s=1&a=105&bypass=true',
    ready: async (page) => {
      await h1(page, 'Mein Alltag (Recycle)');
      await visible(page.getByRole('button', { name: 'Recycle Vocab, Wer?', exact: true }));
      await visible(page.getByText('Showing 1–4 of 8'));
    },
  },
  {
    // R9, R13, R15, R20 (T3). Added after S1, so it passes at zero violations: no pending.ts entry.
    // Each test gets a fresh page, so there is no earlier entry for NotFound to go back to; it must
    // stay on its own URL with a real "Previous Page" button.
    app: 'student',
    name: 'not-found',
    url: '/does-not-exist',
    since: 'T3',
    ready: async (page) => {
      await h1(page, /that page doesn.t seem to exist/);
      await visible(page.getByRole('button', { name: 'Previous Page' }));
      await expect(page).toHaveURL(/\/does-not-exist$/);
    },
  },
];

// ── Admin ────────────────────────────────────────────────────────────────────────────────────

// Unique per run and within Add Course's 12-character limit; the mock reseeds when the suite starts it.
const RUN = Date.now().toString(36).slice(-6).toUpperCase();
let savedCourses = 0;

async function pick(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
// The radio inputs sit under their styled labels, so a user (and the test) clicks the label.
const radio = (page: Page, value: string) =>
  page.locator('label.radio-label', { hasText: new RegExp(`^${value}$`) }).click();
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
// DataTable renders a desktop table and mobile cards and lets CSS hide one, so a row is
// whichever of the two is visible at this width.
const dataRow = (page: Page, text: RegExp) =>
  page.locator('tr:visible, .datalist-card:visible').filter({ hasText: text });
const mainText = (page: Page, text: string | RegExp) => visible(page.getByRole('main').getByText(text));
// A react-modal dialog is open once its overlay has finished fading in (modal.scss, 150 ms).
async function modalOpen(page: Page, name: string) {
  const dialog = page.getByRole('dialog', { name });
  await visible(dialog);
  await expect(page.locator('.ReactModal__Overlay')).toHaveCSS('opacity', '1');
  return dialog;
}

const listPage = (name: string, url: string, title: string, loaded: (p: Page) => Promise<void>): PageState => ({
  app: 'admin',
  name,
  url,
  ready: async (page) => {
    await h1(page, title);
    await loaded(page);
  },
});

const withFilters = (s: PageState): PageState => ({
  ...s,
  name: `${s.name}-filters`,
  setup: async (page) => {
    await s.ready(page);
    await page.getByRole('button', { name: 'Filter menu' }).click();
  },
  ready: async (page) => {
    await s.ready(page);
    await visible(page.getByRole('button', { name: 'Close filter menu' }));
  },
});

const DICTIONARY = listPage('dictionary', '/admin/dictionary', 'Dictionary Management', (page) =>
  visible(page.getByRole('main').getByRole('link', { name: 'Hund', exact: true })),
);
const VOCABLIST = listPage('vocablist', '/admin/vocablist', 'Vocab List Management', (page) =>
  visible(dataRow(page, /Komplexe Sätze Vocab/)),
);
const ASSIGNMENTS = listPage('assignments', '/admin/assignments', 'Assignment Management', (page) =>
  visible(dataRow(page, /Komplexe Sätze: Subjekt/)),
);

async function openWord(page: Page) {
  await DICTIONARY.ready(page);
  await page.getByRole('main').getByRole('link', { name: 'Hund', exact: true }).click();
  await h2(page, 'Hund');
}

const dictionaryAddPos = (pos: string): PageState => ({
  app: 'admin',
  name: `dictionary-add-${pos.toLowerCase()}`,
  url: '/admin/dictionary/add',
  setup: async (page) => {
    await page.getByLabel('* Word:').fill('Testwort');
    await radio(page, pos);
    await next(page);
  },
  ready: async (page) => {
    await h1(page, 'Add Word');
    await mainText(page, `${pos} Info: Step 2 of 2`);
  },
});

// Course GER2340, Module 1, Section T600, and its one vocab list (Nominative Case Vocab).
async function assignmentStep(page: Page, step: 2 | 3 | 4 | 5, type: 'vocab list' | 'passage' | 'free form') {
  await h2(page, 'General Info: Step 1 of 5');
  await page.getByLabel('* Name:').fill(`A11Y Assignment ${RUN}`);
  await pick(page, '* Select Course:', 'GER2340');
  await pick(page, '* Select Module:', 'Module 1: Nouns');
  await pick(page, '* Select Section:', 'T600');
  await radio(page, type);
  await radio(page, 'practice');
  await next(page);
  await h2(page, 'Directions: Step 2 of 5');
  if (step === 2) return;
  await page.getByLabel('* Directions:').fill('Synthetic directions for an accessibility check.');
  await next(page);
  if (step === 3) return;
  const row = dataRow(page, /Nominative Case Vocab/);
  await row.locator('label.label--checkbox').click();
  await expect(row.getByRole('checkbox')).toBeChecked();
  await next(page);
  await h2(page, 'Add Positions: Step 4 of 5');
  if (step === 4) return;
  await next(page);
}

const assignmentAdd = (name: string, ready: (p: Page) => Promise<void>, setup: (p: Page) => Promise<void>): PageState => ({
  app: 'admin',
  name: `assignments-add-${name}`,
  url: '/admin/assignments/add',
  setup,
  ready: async (page) => {
    await h1(page, 'Add Assignment');
    await ready(page);
  },
});

async function vocabAddStep(page: Page, step: 2 | 3) {
  await page.getByLabel('* Name:').fill(`A11Y List ${RUN}`);
  await next(page); // POSTs the (empty) list to the e2e mock
  await visible(page.getByRole('button', { name: 'Continue' }));
  if (step === 3) await page.getByRole('button', { name: 'Continue' }).click();
}

async function editVocabList(page: Page) {
  await VOCABLIST.ready(page);
  await dataRow(page, /Komplexe Sätze Vocab/).getByRole('button', { name: 'Edit row' }).click();
  await h2(page, 'Vocab List: Komplexe Sätze Vocab');
}

const ADMIN: PageState[] = [
  listPage('dashboard', '/admin', 'Dashboard', async (page) => {
    await h2(page, 'Quick Links');
    await visible(page.getByText('Words added to dictionary'));
  }),

  // Dictionary
  DICTIONARY,
  withFilters(DICTIONARY),
  {
    // An exact match redirects to the word, so the in-between state is the open suggestion list.
    app: 'admin',
    name: 'dictionary-suggestions',
    url: '/admin/dictionary',
    setup: async (page) => {
      await DICTIONARY.ready(page);
      await page.getByRole('textbox', { name: 'Search dictionary for...' }).fill('Hund');
    },
    ready: async (page) => {
      await visible(page.getByRole('option', { name: 'Hund', exact: true }));
    },
  },
  {
    app: 'admin',
    name: 'dictionary-view',
    url: '/admin/dictionary',
    setup: openWord,
    ready: async (page) => {
      await h2(page, 'Hund');
      await visible(page.getByRole('cell', { name: 'dog' }));
    },
  },
  {
    app: 'admin',
    name: 'dictionary-edit',
    url: '/admin/dictionary',
    setup: async (page) => {
      await openWord(page);
      await page.getByRole('main').getByRole('link', { name: 'Edit' }).click();
    },
    ready: async (page) => {
      await expect(page.getByLabel('* Word:')).toHaveValue('Hund');
      await mainText(page, 'Word Entry: Step 1 of 2');
    },
  },
  {
    app: 'admin',
    name: 'dictionary-add',
    url: '/admin/dictionary/add',
    ready: async (page) => {
      await h1(page, 'Add Word');
      await mainText(page, 'Word Entry: Step 1 of 2');
    },
  },
  ...['Noun', 'Verb', 'Modifier', 'Article', 'Preposition', 'Pronoun'].map(dictionaryAddPos),
  {
    app: 'admin',
    name: 'dictionary-bulk',
    url: '/admin/dictionary/bulk',
    ready: async (page) => {
      await h1(page, 'Bulk Import Words');
      await visible(page.getByLabel('Words (one per line):'));
    },
  },
  {
    app: 'admin',
    name: 'dictionary-bulk-looked-up',
    url: '/admin/dictionary/bulk',
    ruleEngine: 'fixtures',
    setup: async (page) => {
      await page.getByLabel('Words (one per line):').fill('Hund\nlesen');
      await page.getByRole('button', { name: 'Analyze' }).click();
    },
    ready: async (page) => {
      await expect(page.getByRole('row', { name: /^Hund Noun/ }).getByRole('cell').last()).toHaveText('Ready');
      await expect(page.getByRole('row', { name: /^lesen Verb/ }).getByRole('cell').last()).toHaveText('Ready');
      await visible(page.getByRole('button', { name: 'Import 2 Words' }));
    },
  },

  // Courses
  listPage('courses', '/admin/courses', 'Course Management', (page) =>
    visible(page.getByLabel('Select Course:')),
  ),
  {
    app: 'admin',
    name: 'courses-selected',
    url: '/admin/courses',
    setup: (page) => pick(page, 'Select Course:', 'GER2340'),
    ready: async (page) => {
      await expect(page.getByRole('main').getByRole('textbox').first()).toHaveValue('GER2340');
      await visible(page.getByRole('main').getByRole('link', { name: 'Edit' }));
    },
  },
  {
    app: 'admin',
    name: 'courses-add',
    url: '/admin/courses/add',
    ready: async (page) => {
      await h1(page, 'Add Course');
      await visible(page.getByLabel('* Course Name:'));
    },
  },
  {
    app: 'admin',
    name: 'courses-edit',
    url: '/admin/courses',
    setup: async (page) => {
      await pick(page, 'Select Course:', 'GER2340');
      await page.getByRole('main').getByRole('link', { name: 'Edit' }).click();
    },
    ready: async (page) => {
      await h1(page, 'Edit Course');
      await expect(page.getByLabel('* Course Name:')).toHaveValue('GER2340');
    },
  },
  {
    // ModalDialog. GER2340 has modules and sections, so it says it can't be deleted: nothing changes.
    app: 'admin',
    name: 'modal-dialog',
    url: '/admin/courses',
    setup: async (page) => {
      await pick(page, 'Select Course:', 'GER2340');
      await page.getByRole('main').getByRole('button', { name: 'Delete' }).click();
    },
    ready: async (page) => {
      await modalOpen(page, 'Delete GER2340');
      await visible(page.getByRole('dialog').getByRole('button', { name: 'Cancel' }));
    },
  },

  // Modules and sections
  listPage('modules', '/admin/modules', 'Module Management', (page) =>
    visible(page.getByLabel('Select Course:')),
  ),
  {
    app: 'admin',
    name: 'modules-selected',
    url: '/admin/modules',
    setup: async (page) => {
      await pick(page, 'Select Course:', 'GER2340');
      await pick(page, 'Select Module:', 'Module 1: Nouns');
    },
    ready: async (page) => {
      await expect(page.getByLabel('Select Module:')).toHaveValue('Module 1: Nouns');
      await visible(page.getByRole('main').getByRole('link', { name: 'Edit' }));
    },
  },
  {
    app: 'admin',
    name: 'modules-add',
    url: '/admin/modules/add',
    ready: async (page) => {
      await h1(page, 'Add Module');
      await visible(page.getByLabel('* Module Name:'));
    },
  },
  {
    app: 'admin',
    name: 'modules-edit',
    url: '/admin/modules',
    setup: async (page) => {
      await pick(page, 'Select Course:', 'GER2340');
      await pick(page, 'Select Module:', 'Module 1: Nouns');
      await page.getByRole('main').getByRole('link', { name: 'Edit' }).click();
    },
    ready: async (page) => {
      await h1(page, 'Edit Module');
      await expect(page.getByLabel('* Module Name:')).toHaveValue('Module 1: Nouns');
    },
  },
  listPage('sections', '/admin/sections', 'Section Management', (page) =>
    visible(page.getByLabel('Select Course:')),
  ),
  {
    app: 'admin',
    name: 'sections-selected',
    url: '/admin/sections',
    setup: async (page) => {
      await pick(page, 'Select Course:', 'GER2340');
      await pick(page, 'Select Section:', 'T600');
    },
    ready: async (page) => {
      await expect(page.getByLabel('Select Section:')).toHaveValue('T600');
      await visible(page.getByRole('main').getByRole('link', { name: 'Edit' }));
    },
  },
  {
    app: 'admin',
    name: 'sections-add',
    url: '/admin/sections/add',
    ready: async (page) => {
      await h1(page, 'Add Section');
      await visible(page.getByLabel('* Section Name:'));
    },
  },
  {
    app: 'admin',
    name: 'sections-edit',
    url: '/admin/sections',
    setup: async (page) => {
      await pick(page, 'Select Course:', 'GER2340');
      await pick(page, 'Select Section:', 'T600');
      await page.getByRole('main').getByRole('link', { name: 'Edit' }).click();
    },
    ready: async (page) => {
      await h1(page, 'Edit Section');
      await expect(page.getByLabel('* Section Name:')).toHaveValue('T600');
    },
  },

  // Vocab lists (the list states run before the add states, which POST a new list)
  VOCABLIST,
  withFilters(VOCABLIST),
  {
    app: 'admin',
    name: 'vocablist-config',
    url: '/admin/vocablist',
    setup: async (page) => {
      await VOCABLIST.ready(page);
      await dataRow(page, /Komplexe Sätze Vocab/).getByRole('button', { name: 'Config row' }).click();
    },
    ready: async (page) => {
      await h1(page, 'Config Vocab List');
      await expect(page.getByLabel('* Name:')).toHaveValue('Komplexe Sätze Vocab');
    },
  },
  {
    app: 'admin',
    name: 'vocablist-edit',
    url: '/admin/vocablist',
    setup: editVocabList,
    ready: async (page) => {
      await h2(page, 'Vocab List: Komplexe Sätze Vocab');
      await visible(page.getByRole('tab', { name: 'Noun', selected: true }));
      await visible(dataRow(page, /Professorin/));
    },
  },
  {
    // DictionaryModal, opened from the vocab list form.
    app: 'admin',
    name: 'dictionary-modal',
    url: '/admin/vocablist',
    setup: async (page) => {
      await editVocabList(page);
      await page.getByRole('main').getByRole('button', { name: 'Add Word' }).click();
    },
    ready: async (page) => {
      const dialog = await modalOpen(page, 'choose word from dictionary');
      await visible(dialog);
      await visible(dialog.getByRole('button', { name: 'Hund', exact: true }));
    },
  },
  {
    app: 'admin',
    name: 'vocablist-add-step-1',
    url: '/admin/vocablist/add',
    ready: async (page) => {
      await h1(page, 'Add Vocab List');
      await visible(page.getByLabel('* Name:'));
    },
  },
  {
    app: 'admin',
    name: 'vocablist-add-step-2',
    url: '/admin/vocablist/add',
    setup: (page) => vocabAddStep(page, 2),
    ready: async (page) => {
      await mainText(page, /Vocab list has been created!/);
      await visible(page.getByRole('button', { name: 'Continue' }));
    },
  },
  {
    app: 'admin',
    name: 'vocablist-add-step-3',
    url: '/admin/vocablist/add',
    setup: (page) => vocabAddStep(page, 3),
    ready: async (page) => {
      await h2(page, `Vocab List: A11Y List ${RUN}`);
      await visible(page.getByRole('tabpanel', { name: 'Noun' }));
    },
  },

  // Assignments
  ASSIGNMENTS,
  withFilters(ASSIGNMENTS),
  {
    app: 'admin',
    name: 'assignments-edit',
    url: '/admin/assignments',
    setup: async (page) => {
      await ASSIGNMENTS.ready(page);
      await dataRow(page, /Komplexe Sätze: Subjekt/).getByRole('button', { name: 'Edit row' }).click();
    },
    ready: async (page) => {
      await h2(page, 'General Info: Step 1 of 5');
      await expect(page.getByLabel('* Name:')).toHaveValue(A201);
      await expect(page.getByRole('radio', { name: 'vocab list' })).toBeChecked();
    },
  },
  assignmentAdd('step-1', (page) => h2(page, 'General Info: Step 1 of 5'), async () => {}),
  assignmentAdd('step-2', (page) => h2(page, 'Directions: Step 2 of 5'), (page) => assignmentStep(page, 2, 'vocab list')),
  assignmentAdd(
    'step-3-vocab',
    async (page) => {
      await h2(page, 'Add Vocab List: Step 3 of 5');
      await visible(dataRow(page, /Nominative Case Vocab/));
    },
    (page) => assignmentStep(page, 3, 'vocab list'),
  ),
  assignmentAdd(
    'step-3-vocab-preview',
    async (page) => {
      await h2(page, 'Vocab List: Nominative Case Vocab');
      await visible(dataRow(page, /Hund/));
    },
    async (page) => {
      await assignmentStep(page, 3, 'vocab list');
      await dataRow(page, /Nominative Case Vocab/).getByRole('button', { name: 'Preview row' }).click();
    },
  ),
  assignmentAdd(
    'step-3-passage',
    (page) => visible(page.getByLabel('* Passage:')),
    (page) => assignmentStep(page, 3, 'passage'),
  ),
  assignmentAdd(
    'step-3-free-form',
    (page) => visible(page.getByLabel('* Free Form:')),
    (page) => assignmentStep(page, 3, 'free form'),
  ),
  assignmentAdd(
    'step-4',
    async (page) => {
      await h2(page, 'Add Positions: Step 4 of 5');
      await visible(page.getByRole('button', { name: 'Add Position' }));
    },
    (page) => assignmentStep(page, 4, 'vocab list'),
  ),
  assignmentAdd(
    'step-5',
    async (page) => {
      await h2(page, 'Publish: Step 5 of 5');
      await expect(page.locator('#assignments-publish-form')).not.toBeChecked();
    },
    (page) => assignmentStep(page, 5, 'vocab list'),
  ),
  assignmentAdd(
    'step-5-published',
    async (page) => {
      await h2(page, 'Publish: Step 5 of 5');
      await expect(page.locator('#assignments-publish-form')).toBeChecked();
    },
    async (page) => {
      await assignmentStep(page, 5, 'vocab list');
      await page.locator('label[for="assignments-publish-form"]').click();
    },
  ),
  {
    // ModalPreview, from the Passage step.
    app: 'admin',
    name: 'modal-preview',
    url: '/admin/assignments/add',
    setup: async (page) => {
      await assignmentStep(page, 3, 'passage');
      await page.getByLabel('* Passage:').fill('{Satz 1} Der Hund liest ein Buch .');
      await page.getByRole('button', { name: 'Preview' }).click();
    },
    ready: async (page) => {
      const dialog = await modalOpen(page, 'preview passage');
      await visible(dialog);
      await visible(dialog.getByText('Hund', { exact: true }));
      await visible(dialog.getByText('Buch', { exact: true }));
    },
  },

  {
    // Writes one course to the e2e mock only.
    app: 'admin',
    name: 'alert-after-save',
    url: '/admin/courses/add',
    setup: async (page) => {
      savedCourses += 1;
      await page.getByLabel('* Course Name:').fill(`A11Y${RUN.slice(-5)}${savedCourses}`);
      await page.getByRole('button', { name: 'Submit' }).click();
    },
    ready: async (page) => {
      await expect(page).toHaveURL(/\/admin\/courses$/);
      await visible(page.locator('#alertmsg').getByText('Success: Course successfully added!'));
    },
  },
  {
    app: 'admin',
    name: 'not-found',
    url: '/admin/nope',
    ready: (page) => h1(page, /that page doesn.t seem to exist/),
  },
  // T24 (D-39 A): an unknown path under a known section renders the same NotFound, in NoLayout.
  // Added after S1, so they pass at zero violations: no pending.ts entry.
  {
    app: 'admin',
    name: 'dictionary-nope',
    url: '/admin/dictionary/nope',
    since: 'T24',
    ready: async (page) => {
      await h1(page, /that page doesn.t seem to exist/);
      await expect(page).toHaveURL(/\/admin\/dictionary\/nope$/);
    },
  },
  {
    app: 'admin',
    name: 'courses-nope',
    url: '/admin/courses/nope',
    since: 'T24',
    ready: async (page) => {
      await h1(page, /that page doesn.t seem to exist/);
      await expect(page).toHaveURL(/\/admin\/courses\/nope$/);
    },
  },
];

export const INVENTORY: PageState[] = [...STUDENT, ...ADMIN];
