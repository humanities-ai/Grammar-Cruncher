# Title II ADA: WCAG 2.1 AA conformance: tasks

Each task is about 200 lines of change or less.
- **Tests first:** the test-writer writes the task's tests red, then the implementer makes them
  green.
- **File ownership** is disjoint except where marked *sequential*. Every task touching
  `ConstructSentence.jsx` (T5 → T6 → T7 → T18) runs in order, and none of them may "simplify" the §7
  choices (R33).
- **Default verify for every task:** `agent-verify fast`, plus the task's own command. Each
  milestone-closing task (T9, T14, T16) runs `agent-verify e2e`, whose `scripts/contract.sh` step
  is R32's check (no backend contract change, student read-only).
- **UI tasks** also run `npm run test:e2e -- --project=<app>`, the full project, so the existing
  smoke and cross-app tests are re-run, not only the new ones.

## M1: the gate
- [ ] T1: **e2e dev dependencies.** Add `@axe-core/playwright` and `fast-check` to `e2e/package.json`
  with AGENTS.md's recipe: declare by hand, run `npm install --package-lock-only
  --install-strategy=nested --no-audit --no-fund` from the root with no `-w`. Owns
  `e2e/package.json` and `package-lock.json` (only the lines for these packages may change).
  Verify: `ls node_modules` shows only workspace links, then `cd e2e && npx playwright test --list`.
- [ ] T2: **A11y harness, inventory, axe specs (R2, R4).** Owns:
  - `e2e/a11y/inventory.ts`, `pending.ts`, `axe.ts` and `fixtures/`;
  - `e2e/tests/student/a11y/axe.spec.ts` and `e2e/tests/admin/a11y/axe.spec.ts`;
  - AGENTS.md "Testing" (a11y paragraph: how pending works, how to run one state).

  Every inventory state is listed. For states that fail today, `pending.ts` records the exact axe
  rule IDs they fail (the D-1 rule baseline), with a comment naming the audit row each maps to.
  The spec asserts the failing set equals the baseline, so new failures and unrecorded fixes both
  fail the run. Rule Engine routes are fixture-mocked. **After T2, re-check the schedule** (D-4,
  2027-01-03) against the real baseline.
  Verify: `npm run test:e2e -- -g a11y`, which passes against the baseline; then
  `agent-verify e2e`.

## M2: student app (`apps/student`)
- [ ] T3: **Student shell (R9, R13, R15, R20, R21 infra).**
  - Tests: `src/utils/__tests__/announcer.test.js` (clear-then-set, and polite vs assertive);
    `e2e/tests/student/a11y/focus.spec.ts` (route focus to `<h1>`, skip link in both layouts).
  - Owns `src/utils/announcer.js`, `components/MainContainer/`, `components/PageTemplate/`,
    `components/Navbar/`, `pages/NotFound.jsx`, `styles/components/navbar.scss`.

  Verify: `npm run test:e2e -- --project=student`.
- [ ] T4: **Student tokens and focus ring (R14, R26, R27).**
  - Test: `src/utils/__tests__/contrast.test.js`, a property test over the colour pair table
    parsed from `variables.scss`.
  - Owns `styles/abstracts/variables.scss`, `styles/base/*.scss`,
    `styles/pages/constructSentence.scss`, `styles/components/` except `navbar.scss`.

  Covers: muted text → `$black-60`, `$blue-40`, opaque 2 px rings, chip × size, badge, and
  non-colour selected and drag-over states.
  Verify: `npm test -w gc-student`; remove T4's states from `pending.ts`.
- [ ] T5: **Builder: place words by keyboard (R5, R6, R29, R31). Blocked by D-2.** *sequential*
  - Tests first: `e2e/tests/student/a11y/keyboard-builder.spec.ts`, the R5 fast-check property
    (keyboard vs pointer, word ops), and the R31 export golden (with a student Jest test of the
    export builder).
  - Implementation: `placeWord(idx, word)` extracted from `handleDrop` so both paths use it, the
    always-rendered place buttons, and the hint text.
  - Owns `pages/Assignment/ConstructSentence.jsx` and the new test files. T5 to T7 also own
    `styles/pages/constructSentence.scss` for their new controls, in sequence after T4.

  Verify: `npm run test:e2e -- --project=student`, then re-read ARCHITECTURE.md §7 against the
  diff.
- [ ] T6: **Builder: clauses, chips and tokens by keyboard (R5, R7, R8, R30). Blocked by D-2.**
  *sequential after T5*
  - Covers: Move-clause mode and its place, move and reopen buttons; chips and tokens as buttons;
    Escape-cancel with the `cancelled` flag; the chip edit label.
  - Tests extend `keyboard-builder.spec.ts` with clause and chip ops.
  - Owns `ConstructSentence.jsx`.

  Verify: as T5.
- [ ] T7: **Builder: focus, structure, language, names (R12, R16, R17, R20, R25).**
  *sequential after T6* (split from the original T7 by D-8 = A, Trevor 2026-12-07)
  - Covers: the focus successor table; one `main` (the builder's `<main className="cs__center">`
    becomes a `div`); headings for Translation and Sentence and re-levelled panel and basket
    titles; paradigm `th scope` and named empty header cells; `lang="de"` on German text (and
    `en` on the English glosses); `aria-pressed` on the selected word; the Recycle name; Export
    and Copy names; the `.cs__field` label fixed (the probe's `aria-prohibited-attr`).
  - Tests: `e2e/tests/student/a11y/focus-builder.spec.ts` (builder rows of the focus table),
    `lang.spec.ts` (R25 property), `structure.spec.ts` (one `h1`, one `main`, heading order, the
    named best-practice axe rules, over every student state).
  - Owns `ConstructSentence.jsx`, `styles/pages/constructSentence.scss`, those spec files, and
    removals from `pending.ts`.

  Verify: `npm run test:e2e -- --project=student`; remove the builder lines T7 fixes from
  `pending.ts`.
- [ ] T18: **Builder: announcements, translation sequence guard, failure text (R21-R23).**
  *sequential after T7* (split from the original T7 by D-8 = A, Trevor 2026-12-07)
  - Covers: `announce()` calls for placement, copy, export, word info, translation and examples;
    the `getTranslation` sequence guard (like `getExamples`'), with no added Rule Engine call;
    "Translating…", "Looking for examples…" and the spinner replaced by a visible, announced
    message on failure; the loading spinner as `role="status"`.
  - Tests: `src/actions/HTTP-requests/getActions.test.js` (every response order for 2-5 calls,
    exhaustive, no fast-check in student Jest); `e2e/tests/student/a11y/announce.spec.ts` (R21
    messages, R22 property with routed, reordered responses and a request count, R23 with the
    Rule Engine down).
  - Owns `ConstructSentence.jsx`, `actions/HTTP-requests/getActions.js` (only `getTranslation`),
    those test files, and removals from `pending.ts`.

  Verify: `npm run test:ci -w gc-student`, `npm run test:e2e -- --project=student`; remove any
  remaining builder lines from `pending.ts`.
- [ ] T8: **Student pages (R17, R18, R28).**
  - Covers: `SelectCourse.jsx` (`aria-disabled` Next, made inoperable when disabled);
    `Assignments.jsx` (sort `aria-pressed`, a group that reflows at 320 px); Directions headings.
  - Tests: `e2e/tests/student/a11y/visual.spec.ts` (320 px no horizontal scroll, text-spacing
    overrides, 200% text).
  - Owns `pages/SelectCourse.jsx`, `pages/Assignments.jsx`, the Directions page file and
    `visual.spec.ts`.

  Verify: as T18.
- [ ] T9: **Student lint gate (R3) and M2 close.**
  - Add the design.md jsx-a11y rule set as errors to `apps/student/package.json` `eslintConfig`,
    with the §9 legacy paths under `overrides`.
  - Clear all student entries from `pending.ts`.
  - Update `apps/student/ARCHITECTURE.md` §7 (keyboard model) and §11.
  - Owns those files.

  Verify: `agent-verify full`, `agent-verify e2e`.

## M3: admin app (`apps/admin`), blocked by D-3
- [ ] T10: **Admin tokens and focus (R14, R26, R27).**
  - Test: `contrast.test.js`.
  - Owns `styles/abstracts/variables.scss`, `styles/base/button.scss`,
    `styles/components/{radioInput,textarea,navItem}.scss`.

  Covers: radio `$orange-40` with a border; `:invalid` override removed; 2 px rings; selected
  filter border and icon.
  Verify: `npm test -w gc-admin`.
- [ ] T11: **DataTable (R16, R19, R25).**
  - Covers: native table; `aria-sort`; item-specific names; unique ids; `lang` column prop.
  - Also update `DataTable.md`. Do **not** touch `apps/admin/styleguide/`: it is a vendored path
    (`.kit/verify.env`), and agent edits there need Trevor. Name its regeneration
    (`npx styleguidist build`) as a step for Trevor in the hand-off.
  - Tests: an admin a11y spec over every list page; `focus.spec.ts` for the row-delete successor.
  - Owns `components/DataTable/`.

  Verify: `npm run test:e2e -- --project=admin`.
- [ ] T12: **SearchFilter, Search, TabList, modals, PositionCard (R10-R12, R16-R18, R21, R23).**
  - Covers: stable keys; labeled search; `aria-expanded`; result-count and "No results"
    announcement; roving tabs; named close and move buttons; focus follows a moved card; the
    reorder announcement.
  - Tests: `e2e/tests/admin/a11y/focus.spec.ts`:
    - each modal traps Tab while open, closes on Escape and returns focus (R11);
    - arrow keys on TabList (R10);
    - focus after reorder and filter toggle (R12).
  - Owns `components/{SearchFilter,AutoComplete,TabList,ModalPreview,DictionaryModal,PositionCard,MenuButton}/`
    and `forms/assignments/Positions.jsx`.

  Verify: as T11.
- [ ] T13: **Admin shell: live region, route and step focus, structure (R13, R15, R20, R21).**
  (split from the original T13 by D-8 = A, Trevor 2026-12-07)
  - Covers:
    - the persistent live region in the layout, reading `state.alert` and receiving T12's
      announcer messages; Alert keeps its banner but stops moving focus;
    - route focus to the `<h1>`; the skip link targets a focusable `#main`;
    - focusable step headings (assignment steps; dictionary step titles become headings);
    - NotFound with a `main` and a skip link.
  - The four-beat write order must not change.
  - Tests:
    - `announce.spec.ts`: an alert after a save-and-redirect is announced, and focus is on the
      `h1`;
    - `focus-steps.spec.ts`: route change and step change;
    - `structure.spec.ts`: one `h1`, one `main`, heading order, skip link, over every admin state.
  - Owns `components/{Alert,PageTemplate,Navbar,Header,MainContainer,NavItem}/`, `layout/`,
    `utils/announcer.js` (after T12), `pages/error/`, and the step-heading focus calls in
    `forms/**` except `Positions.jsx` (*sequential* with T19 on `forms/**`).

  Verify: as T11, plus `agent-verify e2e` (cross-app).
- [ ] T19: **Admin form fields: labels, errors in code, language (R17, R18, R24, R25).**
  *sequential after T13* (split from the original T13 by D-8 = A, Trevor 2026-12-07)
  - Covers:
    - labels on every input (the input components, BulkAddWords, VocabList bulk add, the
      dictionary POS forms, `Publish.jsx`);
    - `aria-invalid` and `aria-describedby` on invalid fields, and a cross-step message naming the
      step and the field;
    - missing `lang="de"` (ViewWord, PartOfSpeech, dictionary forms; the DataTable `lang` prop on
      spelling columns);
    - disabled-looking Edit and Delete controls on courses, modules and sections made inoperable
      and `aria-disabled`.
  - No reducer, payload builder or `xOptions`/`xSelection` change.
  - Tests: `forms.spec.ts`: submitting an assignment with an empty required field gives that field
    `aria-invalid="true"`, an `aria-describedby` pointing to visible text, and a cross-step message
    naming the step (R24); every visible field on the form states has a label (R18); the
    disabled-looking controls do nothing (R17).
  - Owns `components/{CheckboxInput,RadioInput,SingleInput,Textarea,DatePicker,Dropdown,FormContainer,DataList,PartOfSpeech}/`,
    `forms/**` except `Positions.jsx` (after T13), and `pages/**` except `pages/error/`.

  Verify: as T11.
- [ ] T14: **Admin lint gate (R3) and M3 close.**
  - Covers: the jsx-a11y rule set as errors in `apps/admin/package.json`; admin
    `e2e/tests/admin/a11y/visual.spec.ts`; all admin entries cleared from `pending.ts`;
    `apps/admin/ARCHITECTURE.md` notes.
  - Owns those files.

  Verify: `agent-verify full`, `agent-verify e2e`.

## M4: evidence
- [ ] T20: **Admin follow-ups (R10, R21; D-30 B, D-31 A).** Added at the 2026-12-09 check-in.
  - S10 review F5: a backend alert that arrives while the admin 404 (or a page with no layout) is shown is
    never announced. Announce it once, without re-announcing an alert already seen (F1).
  - Escape in an admin AutoComplete with no list open opens the full list over the form (S10 journal). It
    must not.
  - Owns `apps/admin/src/components/Alert/AlertAnnouncer.js`, `layout/NoLayout.jsx`,
    `components/AutoComplete/Dropdown.jsx` and the new `e2e/tests/admin/a11y/followups.spec.ts`.
    Runs after T14 and before T15. Verify: `npm run test:e2e -- --project=admin`, `agent-verify fast`.
- [ ] T21: **Admin required fields marked invalid (R24; D-34 C, D-36 B).** Added at the 2026-12-09 check-in.
  - S11 review F2: a blank native-`required` field blocked by `reportValidity()` gets no `aria-invalid` and no
    message. Mark it, describe it with a visible message, clear both once it is valid.
  - Owns `apps/admin/src/components/{FormContainer,SingleInput,Textarea,CheckboxInput,RadioInput,DatePicker}/`
    and the new `e2e/tests/admin/a11y/required-fields.spec.ts`. Runs after T20 in S13.
    Verify: `npm run test:e2e -- --project=admin`, `agent-verify fast`.
- [ ] T22: **Admin S11 Low follow-ups (R19, R21, R23; D-35 B, D-36 B).** Added at the 2026-12-09 check-in.
  - S11 delta findings D2, X1, X2 (bulk-add announcement order and timing), X3 (a failed course GET hides the
    assignments), X4 (duplicate vocab row keys), X5 (failed lookups announced politely).
  - Owns `apps/admin/src/pages/dictionary/BulkAddWords.jsx`, `pages/assignments/Assignments.jsx`,
    `forms/vocabList/VocabList.jsx` and the new `e2e/tests/admin/a11y/s11-followups.spec.ts`. Runs after T21, first in
    S14 (D-42 A); D-41 A moves T19's `forms.spec.ts:776` failed-lookup pin to the alert region.
    Verify: `npm run test:e2e -- --project=admin`, `agent-verify fast`.
- [ ] T23: **Admin Article and Noun views (D-36 B).** Added at the 2026-12-09 check-in, from the S11 journal.
  - Opening a seeded article blanks the app (`Article.jsx:17`); noun case cells lose their article
    (`Noun.jsx` `pluralityObj` mutates props).
  - Owns `apps/admin/src/components/PartOfSpeech/{Article,Noun}.jsx` and the new
    `e2e/tests/admin/pos-views.spec.ts`. Runs after T22, before T24 (S14, D-42 A).
    Verify: `npm run test:e2e -- --project=admin`, `agent-verify fast`.
- [ ] T24: **Admin unknown sub-paths render NotFound (D-39 A).** Added at the 2026-12-09 check-in, from the S12 journal.
  - `/admin/dictionary/nope` and other unknown paths under a known section render a blank page (no 404, landmarks
    or footer), because each section in `routes/index.js` renders a `React.Fragment`, not a `Switch` with a fallback.
  - Owns `apps/admin/src/routes/index.js`, new admin states in `e2e/a11y/inventory.ts` and the new
    `e2e/tests/admin/routes.spec.ts`. Runs after T23, before T15 (S14).
    Verify: `npm run test:e2e -- --project=admin`, `agent-verify fast`.
- [ ] T15: **Manual audit (R1, R34). Trevor runs it (D-5 = A), before 2027-01-03.**
  - Write `docs/accessibility/manual-checklist.md`: keyboard-only walkthrough of every inventory
    state; NVDA + Firefox, NVDA + Chrome and VoiceOver + Safari (macOS and iOS) script; 200% and
    400% zoom; text spacing bookmarklet; Windows high contrast; voice control spot check; visual
    design sign-off of the colour changes.
  - Trevor executes the checklist (D-5); results are dated in
    `docs/accessibility/manual-results-<date>.md`.
  - Any failure becomes a new task here before T16.
  - D-45 A (2026-12-28) supersedes "Trevor executes the checklist": T25 fills the automatable cells, and
    Trevor adds NVDA + Chrome, Windows high contrast and C1-C9.

  Owns `docs/accessibility/manual-checklist.md`.
- [ ] T25: **Claude's automated checklist pass (R1, R34; D-45 A).** Added at the 2026-12-28 re-plan (S15).
  - A recorder in `e2e/manual-auto/` (own Playwright config, outside `npm run test:e2e`) walks every inventory
    state: keyboard order, focus visibility and traps; 200% and 400% reflow; text spacing; emulated forced
    colours; ARIA snapshots for M2-M4; M8, M10, M11; screenshots for C1-C9.
  - Writes `docs/accessibility/manual-results-<date>.md` in the checklist's format, each automated cell
    labelled; Trevor's cells blank; untested pairs "not tested (D-45 A)". Every F reproducible; no fixes.
  - Owns `e2e/manual-auto/**` and `docs/accessibility/manual-results-<date>.md`; changes nothing under `apps/`,
    `e2e/tests/` or `e2e/a11y/`. Runs before T16 (S15, then S16).
    Verify: `agent-verify fast && npm run test:e2e -- -c manual-auto/playwright.config.ts`; all 72 state rows written.
- [ ] T26: **Admin date picker: focus rings and input names (D-47 A).** From T25's candidate fixes 1 and 3: calendar
  days, date inputs and month buttons draw a focus outline or box-shadow; the inputs are named "Start Date" and
  "End Date" (`ariaLabel`). Owns `components/DatePicker/index.js`, `styles/components/datePicker.scss`, new
  `e2e/tests/admin/a11y/datepicker.spec.ts`. S16. Verify: `agent-verify fast && npm run test:e2e -- --project=admin`.
- [ ] T27: **Admin forced-colours states (D-47 A).** Checked radio, selected tab, `.disabled-btn` and unavailable page
  buttons differ from their plain state under forced colours, with rules inside `@media (forced-colors: active)`.
  Owns admin `radioInput.scss`, `tabList.scss`, `base/button.scss`, `pagination.scss`, new `e2e/tests/admin/a11y/forced-colors.spec.ts`. S16.
  Verify: `agent-verify fast && npm run test:e2e -- --project=admin`.
- [ ] T28: **Student forced-colours states (D-47 A).** Selected sort button, selected basket word, current-page link
  and `.disabled-btn`, as T27. Owns student `base/button.scss`, `pages/constructSentence.scss`,
  `components/navbar.scss`, new `e2e/tests/student/a11y/forced-colors.spec.ts`. S16.
  Verify: `agent-verify fast && npm run test:e2e -- --project=student`.
- [ ] T29: **Admin "Filters" button named "Filters" (D-47 A).** From candidate fix 2 (2.5.3): `aria-label="Filters"`
  on both buttons in `SearchFilterView.jsx`, and the five specs' `'Filter menu'` locators renamed. By day, with
  Trevor's test-edit override, before S17. Verify: `agent-verify fast && npm run test:e2e -- --project=admin`.
- [ ] T16: **ACRs (R30, R34).** Write `docs/accessibility/acr-student.md` and `acr-admin.md`: all
  50 WCAG 2.1 A/AA criteria with conformance level, evidence (spec, test or manual row), the 2.5.2
  rationale and known exceptions. `pending.ts` must be empty. Owns `docs/accessibility/acr-*`,
  `docs/accessibility/README.md`. Verify: `agent-verify full`, `agent-verify e2e`; `kit-status
  title-ii-ada --check`.
- [ ] T17: **Accessibility footer link (R35, D-6 = B).** An "Accessibility" link to
  `https://accessibility.ufl.edu/` in each app's footer, in both layouts. There is no new
  route. Owns each app's footer component; if T3 or T13 own the same file, T17 runs after them.
  Tests: a check in each app's a11y `axe.spec.ts` that the link exists, is named "Accessibility"
  and has the agreed `href`. Verify: `npm run test:e2e`.
