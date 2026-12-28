# Manual accessibility results, 2026-12-28

Claude's automated part of `manual-checklist.md` (T25, D-45 A). Trevor's cells are blank.

- **Browser:** headless Chromium 156.0.8078.4, Playwright 1.64.1, on Linux. **Commit:** `38cad3ebb9cfe9045646b34ae8cec928d66dec87`.
- **Rerun:** 2026-12-28 at `fead2c2` (same recorder; later commits are docs only): 132 passed, 72 states, Kbd 71 P / 1 F, 200%, 400% and Spacing 72 P, matching the cells below. Corrected at review: three WHC cells (pagination), M11, and a note on dictionary-suggestions.
- **(auto)** means automated, headless Chromium. **(emulated)** means emulated forced colours in Chromium's light theme, reviewed from
  screenshots by Claude. It is not Windows high contrast.
- **Trevor to add:** the NVDA-Ch column, real Windows high contrast (add "Windows: P" or "Windows: F" to the WHC cell), M5-M7, and the C1-C9 results.
  VO-mac is optional. "not tested (D-45 A)" marks the pairs nobody will run before the ACR.
- **Evidence files** are run output, not committed: `e2e/test-results/manual-auto/`. Recreate them with
  `npm run test:e2e -- -c manual-auto/playwright.config.ts`. A normal `npm run test:e2e` empties that folder.

## What an automated P does not prove

- **Kbd:** every control is reached by Tab or arrow keys, focus wraps, a focus style is drawn, and Escape closes what is open. It does not judge whether
  the order makes sense, and it does not operate controls with Enter or Space.
- **200%, 400%, Spacing:** no page-level sideways scroll and no clipped or covered text. It does not show that every function works at that size.

## Failures, as candidate fix tasks

1. **Calendar days show no focus ring** (2.4.7): assignments-add-step-5-published. `datePicker.scss` has no focus rule for `.CalendarDay`.
   In the same calendar, the date inputs and the month buttons change only a border on focus.
2. **"Filters" button is named "Filter menu"** (2.5.3): M2; dictionary, vocablist, assignments. Existing specs find the button by that name, so they change too.
3. **Start and End date inputs are named by their placeholder** (1.3.1, 2.5.3): assignments-add-step-5-published. The two fields sound the same.
4. **Forced colours hide states drawn only with background, shadow or text colour** (WHC, emulated). Neither app has a `forced-colors` rule.
   - Checked radios (`radioInput.scss`): admin-dictionary-edit, admin-assignments-edit, admin-assignments-add-step-4. The dictionary-add states and assignments-add-step-1 pass only because
     no radio was chosen in the capture.
   - Selected tab (`tabList.scss`): admin-assignments-add-step-3-vocab-preview, admin-vocablist-add-step-3, admin-vocablist-edit.
   - Selected sort button (student `button.scss`): student-assignments-modules, student-assignments-due.
   - Selected basket word (`constructSentence.scss`): student-builder-word-selected, student-builder-verb-selected, student-builder-filled, student-builder-rule-engine-down, student-builder-chip-edit, student-builder-staged-clause, student-builder-locked-clause, student-builder-placed-clause.
   - Current page link (student `navbar.scss`): student-course-picker-empty, student-course-picker-filled.
   - Unavailable buttons (`.disabled-btn`): admin-courses, admin-alert-after-save, student-course-picker-empty (Next).
   - Unavailable page buttons (`aria-disabled` and colour only, `pagination.scss`): admin-dictionary, admin-vocablist, admin-assignments. Added at review (S15 finding 1).
5. **M8 (b)** is the known exception (D-44 C), not a fix task before the deadline.

## 2. Student app states (19)

Base URL `http://localhost:3001`. Seed facts: course GER5006 (id 2), section T700 (id 3), assignment 201
(vocab list, four positions). Course GER2340 (id 1), section T600 (id 1): 101 practice, 102 passage, 105
Recycle. RE means the state needs the Rule Engine running.

Cells: Kbd, NVDA-FF, NVDA-Ch, VO-mac, VO-iOS, 200%, 400%, Spacing, WHC. Enter P, F or N/A.

| State | How to reach it | Kbd | NVDA-FF | NVDA-Ch | VO-mac | VO-iOS | 200% | 400% | Spacing | WHC | Notes | Found by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| course-picker-empty | `/` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Current-page nav link 'Select Course' looks the same as any other link; the h1 is only an indirect cue. Also, the unavailable 'Next' looks enabled (same root cause as disabled-btn-no-graytext). student-course-picker-empty-whc.png. | 2026-12-28 |
| course-picker-filled | `/`; choose Course GER5006, then Section T700 | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Current-page nav link 'Select Course' looks the same as any other link; the h1 is only an indirect cue. student-course-picker-filled-whc.png. | 2026-12-28 |
| assignments-modules | `/assignments?c=2&s=3` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Selected sort button 'Modules' looks identical to 'Due Date' and 'Start Date'. student-assignments-modules-whc.png. | 2026-12-28 |
| assignments-due | `/assignments?c=2&s=3`; press "Due Date" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Selected sort button 'Due Date' looks identical to the others once focus moves. student-assignments-due-whc-focus.png (the ring in -whc.png is focus, not selection). Side finding, not accessibility: the heading reads "Module: undefined" (student-assignments-due-whc.png). | 2026-12-28 |
| directions | `/assignment?c=2&s=3&a=201` (no bypass) | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| builder-empty | `/assignment?c=2&s=3&a=201&bypass=true` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| builder-word-selected (RE) | builder-empty; select the basket word "Professorin" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Selected basket word 'Professorin' loses its fill and inner ring; only a 5% size change is left. Word Info names the word, an indirect cue. student-builder-word-selected-whc.png. | 2026-12-28 |
| builder-verb-selected (RE) | builder-empty; select the basket word "erklären" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Selected basket word 'erklären' loses its fill and inner ring; only a 5% size change is left. Word Info names the word, an indirect cue. student-builder-verb-selected-whc.png. | 2026-12-28 |
| builder-filled (RE) | builder-empty; place "Professorin" in position 1 and "erklären" in position 2; wait for translation and examples | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | Set up at 1280 px then resized for 200%/400% (the set-up failed at that size), so building at zoom is not checked. WHC: Selected basket word 'erklären' loses its fill and inner ring; only a 5% size change is left. Word Info names the word, an indirect cue. student-builder-filled-whc.png. At 400% and with spacing, the "Professorin" chip runs past its slot frame. Nothing is hidden or clipped; please judge it (student-builder-filled-400.png, -spacing.png). | 2026-12-28 |
| builder-rule-engine-down | Stop the Rule Engine (`scripts/dev.sh stop rules`); as builder-filled | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | Set up at 1280 px then resized for 200%/400% (the set-up failed at that size), so building at zoom is not checked. WHC: Selected basket word 'erklären' loses its fill and inner ring; only a 5% size change is left. Word Info names the word, an indirect cue. student-builder-rule-engine-down-whc.png. | 2026-12-28 |
| builder-chip-edit (RE) | builder-filled; activate the "Professorin" chip | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | Set up at 1280 px then resized for 200%/400% (the set-up failed at that size), so building at zoom is not checked. WHC: Selected basket word 'erklären' loses its fill and inner ring; only a 5% size change is left. Focus is elsewhere, so this shows it clearly. student-builder-chip-edit-whc.png. | 2026-12-28 |
| builder-staged-clause (RE) | builder-filled; activate the Clause button; type "weil" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | Set up at 1280 px then resized for 200%/400% (the set-up failed at that size), so building at zoom is not checked. WHC: Selected basket word 'erklären' loses its fill and inner ring; only a 5% size change is left. Focus is elsewhere, so this shows it clearly. student-builder-staged-clause-whc.png. | 2026-12-28 |
| builder-locked-clause (RE) | builder-staged-clause; press Enter (adds token), Enter again (locks) | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | Set up at 1280 px then resized for 200%/400% (the set-up failed at that size), so building at zoom is not checked. WHC: Selected basket word 'erklären' loses its fill and inner ring; only a 5% size change is left. Focus is elsewhere, so this shows it clearly. student-builder-locked-clause-whc.png. | 2026-12-28 |
| builder-placed-clause (RE) | builder-locked-clause; place "weil" before position 1 | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | Set up at 1280 px then resized for 200%/400% (the set-up failed at that size), so building at zoom is not checked. WHC: Selected basket word 'erklären' loses its fill and inner ring; only a 5% size change is left. Focus is elsewhere, so this shows it clearly. student-builder-placed-clause-whc.png. | 2026-12-28 |
| builder-clause-moving (RE) | builder-placed-clause; activate its "Move" button (Enter) | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | Set up at 1280 px then resized for 200%/400% (the set-up failed at that size), so building at zoom is not checked. WHC: Picked clause keeps a thicker (3px) border. Same chip overflow as builder-filled (student-builder-clause-moving-400.png). | |
| builder-practice | `/assignment?c=1&s=1&a=101&bypass=true` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Disabled icon-only Export is faint but shows GrayText. | |
| builder-passage | `/assignment?c=1&s=1&a=102&bypass=true` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| builder-recycle | `/assignment?c=1&s=1&a=105&bypass=true` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| not-found | `/does-not-exist` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |

For the builder states, do the placing by keyboard where you can (R5, R7). If a method cannot place a
word at all, that is a fail on the state, not an N/A.

## 3. Admin app states (53)

Base URL `http://localhost:3000/admin`. Edit and view pages are reached from the list's buttons, not by
URL, because they take no id (plan C22). Course GER2340, module "Module 1: Nouns", section T600, vocab
list "Komplexe Sätze Vocab", assignment "Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale". Where a
state says "after X", reach X first. States that save write to the mock only.

| State | How to reach it | Kbd | NVDA-FF | NVDA-Ch | VO-mac | VO-iOS | 200% | 400% | Spacing | WHC | Notes | Found by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dashboard | `/admin` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Current nav item keeps a visible box border. | |
| dictionary | `/admin/dictionary` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Unavailable previous/next page buttons look exactly like usable ones (`aria-disabled` and colour only; `pagination.scss`); the page-count text is the remaining cue. The seed has 69 words, so the capture shows "Page 1 of 4": an unusable "<" beside a usable ">", drawn alike. admin-dictionary-whc.png. Corrected at review (S15 finding 1); candidate fix 4. | 2026-12-28 |
| dictionary-filters | dictionary; press "Filter menu" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Expanded Filters button keeps a thicker border and its panel is open. | |
| dictionary-suggestions | dictionary; type "Hund" in the search box (do not press Enter) | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | Kbd: the recorder's walk left the search box before reading the options (S15 review finding 3), so they were checked separately on 2026-12-28 at fead2c2: ArrowDown makes "Hund" the active option (`aria-activedescendant`), Enter chooses it and closes the list (combobox pattern; options are not Tab stops). | |
| dictionary-view | dictionary; open the word link "Hund" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| dictionary-edit | dictionary-view; press "Edit" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Checked radio 'Noun' loses its dot and fill and looks identical to the unchecked ones. admin-dictionary-edit-whc.png. | 2026-12-28 |
| dictionary-add | `/admin/dictionary/add` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: No radio is chosen in this capture; a chosen one would fail (admin-radio-checked). | |
| dictionary-add-noun | dictionary-add; Word "Testwort", choose Noun, Next | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: No radio is chosen in this capture; a chosen one would fail (admin-radio-checked). | |
| dictionary-add-verb | as above, choose Verb | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: No radio is chosen in this capture; a chosen one would fail (admin-radio-checked). | |
| dictionary-add-modifier | as above, choose Modifier | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: No radio is chosen in this capture; a chosen one would fail (admin-radio-checked). | |
| dictionary-add-article | as above, choose Article | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: No radio is chosen in this capture; a chosen one would fail (admin-radio-checked). | |
| dictionary-add-preposition | as above, choose Preposition | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: No radio is chosen in this capture; a chosen one would fail (admin-radio-checked). | |
| dictionary-add-pronoun | as above, choose Pronoun | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: No radio is chosen in this capture; a chosen one would fail (admin-radio-checked). | |
| dictionary-bulk | `/admin/dictionary/bulk` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| dictionary-bulk-looked-up (RE) | dictionary-bulk; enter "Hund" and "lesen" (one per line); press "Analyze" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Selects have no arrow in normal colours either. | |
| courses | `/admin/courses` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Unavailable Edit and Delete look exactly like the enabled ones in admin-courses-selected-whc.png; no GrayText. The empty field and intro text are indirect cues. admin-courses-whc.png. | 2026-12-28 |
| courses-selected | courses; choose GER2340 | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| courses-add | `/admin/courses/add` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| courses-edit | courses-selected; press "Edit" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| modal-dialog | courses-selected; press "Delete" (GER2340 cannot be deleted; nothing changes) | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Modal border and warning icon are visible. | |
| modules | `/admin/modules` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| modules-selected | modules; choose GER2340, then "Module 1: Nouns" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| modules-add | `/admin/modules/add` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| modules-edit | modules-selected; press "Edit" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| sections | `/admin/sections` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| sections-selected | sections; choose GER2340, then T600 | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| sections-add | `/admin/sections/add` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| sections-edit | sections-selected; press "Edit" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| vocablist | `/admin/vocablist` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Unavailable previous/next page buttons look exactly like usable ones (`aria-disabled` and colour only; `pagination.scss`); the page-count text is the remaining cue. admin-vocablist-whc.png. Corrected at review (S15 finding 1); candidate fix 4. | 2026-12-28 |
| vocablist-filters | vocablist; press "Filter menu" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Expanded Filters button keeps a thicker border and its panel is open. | |
| vocablist-config | vocablist; the "Komplexe Sätze Vocab" row, "Config row" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| vocablist-edit | vocablist; the same row, "Edit row" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Selected tab 'Noun' looks identical to 'Verb' and 'Modifier', and the tabs have no edges at all. 'List of nouns' heading is an indirect cue. admin-vocablist-edit-whc.png. | 2026-12-28 |
| dictionary-modal | vocablist-edit; press "Add Word" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Modal border is visible. | |
| vocablist-add-step-1 | `/admin/vocablist/add` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| vocablist-add-step-2 | vocablist-add-step-1; Name "Checklist List", Next (creates an empty list in the mock) | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| vocablist-add-step-3 | vocablist-add-step-2; press "Continue" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Selected tab 'Noun' looks identical to 'Verb' and 'Modifier', and the tabs have no edges at all. 'No nouns have been added!' is an indirect cue. admin-vocablist-add-step-3-whc.png. | 2026-12-28 |
| assignments | `/admin/assignments` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Unavailable previous/next page buttons look exactly like usable ones (`aria-disabled` and colour only; `pagination.scss`); the page-count text is the remaining cue. admin-assignments-whc.png. Corrected at review (S15 finding 1); candidate fix 4. | 2026-12-28 |
| assignments-filters | assignments; press "Filter menu" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Expanded Filters button keeps a thicker border and its panel is open. | |
| assignments-edit | assignments; the "Komplexe Sätze: Subjekt..." row, "Edit row" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Checked radios 'vocab list' and 'assessment' lose their dot and fill and look identical to the unchecked ones. admin-assignments-edit-whc.png. | 2026-12-28 |
| assignments-add-step-1 | `/admin/assignments/add` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: No radio is chosen in this capture; a chosen one would fail (admin-radio-checked). | |
| assignments-add-step-2 | step 1: Name "Checklist Assignment", Course GER2340, Module "Module 1: Nouns", Section T600, type "vocab list", "practice"; Next | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| assignments-add-step-3-vocab | step 2: type any directions; Next | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Checkboxes are unchecked here; box borders visible. | |
| assignments-add-step-3-vocab-preview | step-3-vocab; the "Nominative Case Vocab" row, "Preview row" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Selected tab 'Noun' looks identical to 'Verb' and 'Modifier', and the tabs have no edges at all. 'List of nouns' heading is an indirect cue. admin-assignments-add-step-3-vocab-preview-whc.png. | 2026-12-28 |
| assignments-add-step-3-passage | as step 1 but type "passage"; reach step 3 | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| assignments-add-step-3-free-form | as step 1 but type "free form"; reach step 3 | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| assignments-add-step-4 | vocab-list route: step 3, tick "Nominative Case Vocab"; Next | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Checked punctuation radio 'none' looks identical to 'comma' and 'period' in all six positions. admin-assignments-add-step-4-whc.png; full size for position 1 in -whc-focus.png. | 2026-12-28 |
| assignments-add-step-5 | step 4; Next | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| assignments-add-step-5-published | step-5; turn on the publish toggle | F (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | Kbd: no visible focus indicator: button "Tuesday, December 1, 2026" <td.CalendarDay.CalendarDay_1>; focus changes only colour or border, not outline or box-shadow: textbox "e.g. 12/28/2026" <input.DateInput_input.DateInput_input_1>; focus changes only colour or border, not outline or box-shadow: button "Move backward to switch to the previous month." <div.DayPickerNavigation_button.DayPickerNavigation_button_1>; focus changes only colour or border, not outline or box-shadow: button "Move forward to switch to the next month." <div.DayPickerNavigation_button.DayPickerNavigation_button_1>; focus indicator not read, the element was replaced: button "Open the keyboard shortcuts panel." <button.DayPickerKeyboardShortcuts_buttonReset.DayPickerKeyboardShortcuts_buttonReset_1>. Steps: reach the state, then the Kbd method. Evidence: admin-assignments-add-step-5-published-focus-order.txt, admin-assignments-add-step-5-published-kbd.png, admin-assignments-add-step-5-published-kbd-focus.png. WHC: Checkmark image survives in the checked box. A stray thick line appears under each date field (cosmetic). Both date inputs are named "e.g. 12/28/2026" (their placeholder), not "Start Date:" / "End Date:" (admin-assignments-add-step-5-published-aria.txt); candidate fix 3. | 2026-12-28 |
| modal-preview | assignments-add-step-3-passage; type "{Satz 1} Der Hund liest ein Buch ."; press "Preview" | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Modal border and close icon are visible. | |
| alert-after-save | `/admin/courses/add`; enter a new short name; Submit | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | F (emulated) | WHC: Unavailable Edit and Delete look enabled; no GrayText. The alert itself is fine (says 'Success:' in text). admin-alert-after-save-whc.png. | 2026-12-28 |
| not-found | `/admin/nope` | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | | |
| dictionary-nope | `/admin/dictionary/nope` (T24) | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Images byte-identical to admin-not-found. | |
| courses-nope | `/admin/courses/nope` (T24) | P (auto) | not tested (D-45 A) | | | not tested (D-45 A) | P (auto) | P (auto) | P (auto) | P (emulated) | WHC: Images byte-identical to admin-not-found. | |

For alert-after-save, check that the success message is announced without moving focus away
unexpectedly (R21).

## 4. Rows axe cannot judge

Mark each with P, F or N/A. Cite the evidence (state, browser, AT) in Notes.

| Id | Req | What to check | Passing looks like | Result | Notes | Found by |
|---|---|---|---|---|---|---|
| M1 | R1 | Run the section 2 and 3 tables in every browser and AT pair listed under "Browsers and assistive technology". | Every cell is filled. Behaviour that works in one pair works in the rest. A rule that passes axe but fails in a pair is a fail here. | | Claude's pass covers headless Chromium only. NVDA + Chrome is Trevor's; the other pairs are not tested (D-45 A). | |
| M2 | R16 | In student `directions` and `builder-filled`, and in admin `dictionary`, `vocablist`, `assignments`, listen to every button name with NVDA or VoiceOver. | Names say what is acted on: "Edit Hund", not "Edit row". Icon-only buttons have a spoken name. The spoken name contains the visible label (2.5.3). | F (auto) | Method: ARIA snapshots, not a screen reader. In dictionary, vocablist and assignments the button that shows "Filters" is named "Filter menu", so the name lacks its visible label (2.5.3). Steps: open the list at 1280 px and read the button's accessible name. Source: SearchFilterView.jsx:54 and :70. The other names on the five states pass; row buttons read "Edit row: <item>" (D-21). Evidence: admin-dictionary-aria.txt, admin-vocablist-aria.txt, admin-assignments-aria.txt. | 2026-12-28 |
| M3 | R16 | Admin tables: step through row buttons (Edit, View, Config, Preview, Delete) on `dictionary`, `vocablist` and `assignments`. | Each row's buttons name their own row. No two buttons in a list sound the same. | P (auto) | Method: ARIA snapshots. Every row button names its own row, and no two control names repeat within a list. The dictionary has no row buttons: each word is a link named by the word. | |
| M4 | R16 | Student `builder-empty`: move through the basket words, slots and clause controls. | Each word, slot and clause control says its word or position and its state (selected, empty, filled). | P (auto) | Method: ARIA snapshot. Slots read "Position 1: Subjekt (Wer?), empty", their buttons "select a word first" (disabled), and basket words their own text. The selected state shows as pressed in student-builder-filled-aria.txt. | |
| M5 | R29 | Student `builder-empty`, `builder-filled`, `builder-clause-moving`: read every instruction and hint. | The hint names both the keyboard and the pointer methods ("Drag ... or press ..."). No instruction relies on shape, position or dragging alone. "Press the checkmark" is written with the button's label. | | For Trevor. Claude's note: the main hint names both methods. Word Info's empty hint says "Click or drag any word", which names only the pointer (student-builder-empty-aria.txt). | |
| M6 | R29 | Student `directions` for assignment 201. | Our own words (headings, hints around the directions) pass M5. The seeded directions say "by dragging words". That is instructor-authored content, and the mock backend does not let us change it. Record it as an authored-content note for the ACR (C21), not as a failure of ours. Mark P if our text is fine. | | For Trevor. Claude's note: our "How to use" text gives the keyboard method; the seeded "by dragging words" is authored content (C21). | |
| M7 | R29 | Admin assignment step 4 and the builder-related help text. | Any instruction that names shape, colour, position or a drag also names another way. | | For Trevor; not reviewed. | |
| M8 | R30 | Student `builder-staged-clause` starts with no tokens, so it has no slot to press. The input already holds `weil`; press Enter once: it becomes a token and a slot appears. With a mouse, (a) with the text input empty, press and hold the primary button on that slot (the mousedown), move off it, then release. (b) Type `denn` without pressing Enter, then press the slot (after (a) it is after `weil`, and the input is now where you pressed). Move off and release. | (a) Observed: only the caret moves; no token is added or removed. (b) Observed: the mousedown commits `denn` as a token. "Remove denn" deletes the token but does not put the text back in the input, and Escape does not undo the commit. Record (a) as P or F. Record (b) as "F (D-44 C)" and note what happened: it is the known exception the ACR lists under 2.5.2 (Partially Supports), so it is not a fix task before the deadline (D-44 C, backlog B-6). (The mousedown activation stays; ARCHITECTURE.md section 7 depends on it.) | (a) P (auto); (b) F (D-44 C) | Method: real mouse events. (a) Mousedown only moved the caret; the token stayed "weil". (b) Mousedown committed "denn"; Escape did not undo it, and "Remove denn" did not return the text. Known exception. Evidence: student-builder-staged-clause-m8a.png, -m8b.png. | 2026-12-28 |
| M9 | R30 | The same on a touch device (iOS): set up the token and slot as in M8, then (a) with an empty input, tap and hold the slot, drag off, lift; (b) type `denn` without pressing Enter, then tap and hold the slot (after (a) it is after `weil`), drag off, lift. | Same observations as M8 (a) and (b). Record (a) as P or F, and (b) as "F (D-44 C)" if the draft is committed, or P if it is not. Needs the iOS tunnel from set-up step 6, or mark "blocked: no tunnel". | not tested (D-45 A) | | |
| M10 | R14 | Student: Tab through `course-picker-empty`, `builder-empty`, `builder-clause-moving`. Admin: Tab through `dictionary-add`, `assignments-add-step-4`, `modal-dialog`. | Every focus stop shows a ring at least 2 px thick, clearly different from what is next to it, on every background it appears on. A text area shows it also when invalid. | ? (auto) | Method: a crop of every Tab stop (the six *-m10.png). Rings show on every stop except: the skip link, which has no ring (outline: none) because its appearing was accepted as its indicator in the S6 review; and the radios, whose ring was read from computed style only (the crops miss it). Admin sidebar rings show only top and bottom. An invalid text area was not exercised. Please look at these. | |
| M11 | R27 | Student `builder-filled` and `builder-clause-moving`. Admin `dictionary-filters`, `courses-selected`. View in grayscale or the browser's colour filter. | Selection, drag-over and filter state is still clear without colour: a border, icon or text shows it. | ? (auto) | Method: grayscale(1) screenshots (*-m11.png). Selection and filter state pass: the selected word, moving clause and selected filter keep a heavier border or darker fill; courses-selected shows its choice as text. Drag-over was not exercised, so the row as a whole is not a P (S15 review finding 2): Trevor, drag a word over a slot in builder-filled in grayscale. | |

### Colour sign-off (R14, R26)

Do this by eye, in the real app, on a good screen. For each row compare the current look with the
"Proposed" column of design.md "Colour pair table". The ratios are enforced by `contrast.test.js` in each
app. This is the visual design sign-off: does it still look like the brand, and is it clear to read? The
rows with "(S)" are student (T4); "(A)" are admin (T10).

| Id | Req | Pair and where to look | Passing looks like | Result | Notes | Found by |
|---|---|---|---|---|---|---|
| C1 | R26 | (S) Muted and status text on the pale panel (`$black-60` on `$white-60`): translation, status lines in `builder-filled`. | Easy to read; still looks secondary, not heavy. | | Claude's note: readable and still secondary. student-builder-filled-c1-translation.png, -c1-log.png. | |
| C2 | R26 | (A) Muted text on white (`$black-60`): list captions in `dictionary`. | Easy to read; hierarchy is still clear. | | Claude's note: the intro text is readable. admin-dictionary-c2.png. | |
| C3 | R26 | (S, A) Small blue text and links on white (`$blue-40`): `assignments-modules`, `dashboard`. | Links read as links and match the brand. | | Claude's note: neither named state shows small blue text; the builder's "Clause" button does. student-assignments-modules-c3.png, admin-dashboard-c3.png. | |
| C4 | R14 | (S, A) Focus ring: 2 px `$blue-40` with a 2 px offset. Check on white, on the pale panel and on a blue-60 background. | Ring is visible on all three. Looks intended, not broken. | | Claude's note: blue ring on white and pale ground, white ring on dark ground. student-builder-empty-c4.png, admin-dashboard-c4.png. | |
| C5 | R26 | (A) Checked radio: `$orange-40` fill with a `$black-60` border, in `dictionary-add` (word type). | Checked and unchecked are easy to tell apart. | | Claude's note: the checked radio is easy to tell apart in normal colours. admin-dictionary-add-c5.png. | |
| C6 | R26 | (S) Chip remove "x" (`$black-60`, 24x24 px hit area) in `builder-filled`. | The x is visible, and the target is easy to hit. | | Claude's note: the x is visible, but the slot frame's line crosses the long "Professorin" chip. student-builder-filled-c6.png. | |
| C7 | R26 | (S) 5W1H badge (`$orange-30`, at least 12 px) in `builder-empty`. | The badge text is readable. The size does not crowd the slot. | | Claude's note: badges are readable and do not crowd the slot. student-builder-empty-c7.png. | |
| C8 | R26, R27 | (A) Selected filter button: fill, 2 px `$black-60` border and a check icon, in `dictionary-filters` and `vocablist-filters`. | Selected and unselected differ by more than colour. | | Claude's note: the selected button has the fill and heavier border but no check icon, which design.md asks for. vocablist-filters has no filter button. admin-dictionary-filters-c8.png, admin-vocablist-filters-c8.png. | |
| C9 | R26 | Any other colour that changed in T4 or T10 (see `git log` for `variables.scss` in each app). Compare student and admin side by side. | Nothing looks washed out or off-brand. Large text and surfaces still use brand colours. | | Claude's note: screenshots only, not compared. student-course-picker-filled-c9.png, student-builder-filled-c9.png, admin-dashboard-c9.png, admin-courses-selected-c9.png. | |

## 5. Voice-control spot check

Voice control is not run on every state. Run it on these. In each, say "click" plus the visible label of
three controls (for example "click Next", "click Edit Hund"), and one "show numbers" or "show names" check.
Pass looks like: each spoken label works (R16, 2.5.3), and no control needs a name that is not on screen.

| State | App | Method used | Result | Notes | Found by |
|---|---|---|---|---|---|
| course-picker-filled | student | | not tested (D-45 A) | | |
| directions | student | | not tested (D-45 A) | | |
| builder-filled | student | | not tested (D-45 A) | | |
| builder-clause-moving | student | | not tested (D-45 A) | | |
| dictionary | admin | | not tested (D-45 A) | | |
| dictionary-add-noun | admin | | not tested (D-45 A) | | |
| vocablist-edit | admin | | not tested (D-45 A) | | |
| assignments-add-step-4 | admin | | not tested (D-45 A) | | |
| modal-dialog | admin | | not tested (D-45 A) | | |
