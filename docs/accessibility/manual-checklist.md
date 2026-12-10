# Manual accessibility checklist

This covers what the automated checks cannot judge. It is for the student app and the admin app. It
backs R1, R14, R16, R26, R27, R29, R30 and R34 of `docs/specs/title-ii-ada/`. The automated checks
(axe, the keyboard specs, the contrast test) are not repeated here. Plan for about a day.

Per-state results feed the two Accessibility Conformance Reports (ACRs). Do not mark a cell Pass
because axe passed. Mark it from what you saw and heard.

## 1. Set up

1. Start the dev stack from the repo root: `scripts/dev.sh start`. It runs the mock backend (3002), the
   Rule Engine (8000), admin (3000) and student (3001), all on loopback.
2. Admin is `http://localhost:3000/admin` (not `/`). Student is `http://localhost:3001`.
3. Only ever use these local URLs. Never test against `grammarcruncher.languages.ufl.edu`.
4. The mock holds synthetic data only. To start clean while the stack from step 1 is
   running, stop the mock first (`scripts/dev.sh stop mock`), then run `npm run mock-backend:reset -w gc-admin`.
   That reseeds `data.json` and then serves on :3002 in that terminal, so leave it running. `scripts/dev.sh`
   doesn't own a mock started this way (`dev.sh status` shows it up, but `dev.sh stop mock` can't stop it): Ctrl-C in that
   terminal stops it, and `scripts/dev.sh start mock` then brings the mock back with the reseeded data. Run the reset without stopping
   the mock first and it fails with EADDRINUSE: the running mock keeps its old data and the reset is lost.
5. The builder states marked "RE" need the Rule Engine for word info, translation and examples. Without
   API keys, translation and examples show "unavailable". That is fine for most checks, but note it.
   The state `builder-rule-engine-down` needs the Rule Engine stopped: `scripts/dev.sh stop rules`.
6. This machine is headless. Run the browsers on your laptop or Windows or Mac machine and forward the
   ports: `ssh -N tdp` forwards 3000, 3001, 3002 and 8000. VoiceOver on iOS needs
   the same four ports forwarded to the phone's own loopback: the bundles call `localhost:3002` and
   `localhost:8000` from inside the phone's Safari, and the Rule Engine's CORS allows only `localhost`
   origins. One way is an SSH client app on the phone with local port forwarding (forward 3000, 3001, 3002
   and 8000 to `127.0.0.1` on the box), then open `http://localhost:3000/admin` and `http://localhost:3001`
   in Safari. If you have no such tunnel, mark the VO-iOS cells (and M9) "blocked: no tunnel" in the
   results, with a note. Never bind a service to `0.0.0.0` or the LAN, and never use a public URL.
7. Admin save states write to the mock only. They are safe.

### Browsers and assistive technology to record

Write the exact version of each in the results file header. Use current stable releases.

- Chromium-based browser (Chrome), Firefox, Safari (macOS and iOS).
- NVDA (Windows) with Firefox, and with Chrome.
- VoiceOver on macOS with Safari, and on iOS with Safari.
- Windows high contrast (Settings, Accessibility, Contrast themes). Try "Aquatic" and "Night sky".
- A voice-control tool: Windows Voice Access or Dragon, macOS Voice Control, or iOS Voice Control.
- Text-spacing bookmarklet (the WCAG 1.4.12 one; "Text Spacing Bookmarklet" by Steve Faulkner). It sets
  line height 1.5, paragraph spacing 2x, letter spacing 0.12em, word spacing 0.16em.

### Methods (the column headings)

| Column | How to do it | Pass looks like |
|---|---|---|
| Kbd | Unplug the mouse idea: use Tab, Shift+Tab, Enter, Space, arrows, Escape only. | Every control is reachable and operable. Focus is always visible and in a sensible order. Nothing traps focus. |
| NVDA-FF | NVDA with Firefox. Read the page top to bottom, then use Tab and the headings/landmarks lists (NVDA+F7). | Headings and landmarks make sense. Each control is announced with a name, role and state. Changes (alerts, counts, placements) are announced. |
| NVDA-Ch | The same, with Chrome. | The same as NVDA-FF. |
| VO-mac | VoiceOver with Safari on macOS. Read with VO+arrows, and use the rotor (VO+U). | The same as NVDA. |
| VO-iOS | VoiceOver with Safari on an iPhone. Swipe through the page and use the rotor. | The same as NVDA, at phone width. Controls are reachable by swipe. |
| 200% | Browser zoom to 200%. | Nothing is lost, clipped or covered. All functions still work. |
| 400% | Browser zoom to 400% (a 320 CSS px wide view at 1280 px). | No horizontal scroll, except inside a data table. Nothing is lost. |
| Spacing | Run the text-spacing bookmarklet on the page. | No text is clipped, cut off or overlapping. |
| WHC | Turn on a Windows high-contrast theme (Edge or Firefox). | Every control, border, focus ring and selected state is still visible. |

Voice control is a spot check. It is in section 5, not in the per-state tables.

### How to record

1. Copy this file to `docs/accessibility/manual-results-<YYYY-MM-DD>.md` (today's date).
2. Keep the same tables and row order. Fill each cell with `P` (pass), `F` (fail) or `N/A`.
3. Put a short note in the Notes column for every `F` and `N/A`: what you saw, which method, which AT.
4. Put the date you found each `F` in the Found by column (YYYY-MM-DD). Add your initials if others help.
5. Add the versions list from "Browsers and assistive technology" at the top of the results file.
6. Commit the results file. A fail becomes a fix task, which the lead adds at the campaign check-in
   before S15. The ACRs (T16) cite your rows by id and date.

A blank cell means not yet run. The results file is done when no cell is blank.

### Cells that are N/A by design

None. The spec (R1) names VoiceOver on macOS and iOS and NVDA with the same browsers for both apps. It
does not exempt admin from iOS. Admin is in scope unless D-3 says otherwise. If a cell cannot be run
(for example the state needs a drag that VoiceOver on iOS cannot do), write `N/A` and say why in Notes.
That is a finding to review, not a pass.

## 2. Student app states (19)

Base URL `http://localhost:3001`. Seed facts: course GER5006 (id 2), section T700 (id 3), assignment 201
(vocab list, four positions). Course GER2340 (id 1), section T600 (id 1): 101 practice, 102 passage, 105
Recycle. RE means the state needs the Rule Engine running.

Cells: Kbd, NVDA-FF, NVDA-Ch, VO-mac, VO-iOS, 200%, 400%, Spacing, WHC. Enter P, F or N/A.

| State | How to reach it | Kbd | NVDA-FF | NVDA-Ch | VO-mac | VO-iOS | 200% | 400% | Spacing | WHC | Notes | Found by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| course-picker-empty | `/` | | | | | | | | | | | |
| course-picker-filled | `/`; choose Course GER5006, then Section T700 | | | | | | | | | | | |
| assignments-modules | `/assignments?c=2&s=3` | | | | | | | | | | | |
| assignments-due | `/assignments?c=2&s=3`; press "Due Date" | | | | | | | | | | | |
| directions | `/assignment?c=2&s=3&a=201` (no bypass) | | | | | | | | | | | |
| builder-empty | `/assignment?c=2&s=3&a=201&bypass=true` | | | | | | | | | | | |
| builder-word-selected (RE) | builder-empty; select the basket word "Professorin" | | | | | | | | | | | |
| builder-verb-selected (RE) | builder-empty; select the basket word "erklären" | | | | | | | | | | | |
| builder-filled (RE) | builder-empty; place "Professorin" in position 1 and "erklären" in position 2; wait for translation and examples | | | | | | | | | | | |
| builder-rule-engine-down | Stop the Rule Engine (`scripts/dev.sh stop rules`); as builder-filled | | | | | | | | | | | |
| builder-chip-edit (RE) | builder-filled; activate the "Professorin" chip | | | | | | | | | | | |
| builder-staged-clause (RE) | builder-filled; activate the Clause button; type "weil" | | | | | | | | | | | |
| builder-locked-clause (RE) | builder-staged-clause; press Enter (adds token), Enter again (locks) | | | | | | | | | | | |
| builder-placed-clause (RE) | builder-locked-clause; place "weil" before position 1 | | | | | | | | | | | |
| builder-clause-moving (RE) | builder-placed-clause; activate its "Move" button (Enter) | | | | | | | | | | | |
| builder-practice | `/assignment?c=1&s=1&a=101&bypass=true` | | | | | | | | | | | |
| builder-passage | `/assignment?c=1&s=1&a=102&bypass=true` | | | | | | | | | | | |
| builder-recycle | `/assignment?c=1&s=1&a=105&bypass=true` | | | | | | | | | | | |
| not-found | `/does-not-exist` | | | | | | | | | | | |

For the builder states, do the placing by keyboard where you can (R5, R7). If a method cannot place a
word at all, that is a fail on the state, not an N/A.

## 3. Admin app states (53)

Base URL `http://localhost:3000/admin`. Edit and view pages are reached from the list's buttons, not by
URL, because they take no id (plan C22). Course GER2340, module "Module 1: Nouns", section T600, vocab
list "Komplexe Sätze Vocab", assignment "Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale". Where a
state says "after X", reach X first. States that save write to the mock only.

| State | How to reach it | Kbd | NVDA-FF | NVDA-Ch | VO-mac | VO-iOS | 200% | 400% | Spacing | WHC | Notes | Found by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dashboard | `/admin` | | | | | | | | | | | |
| dictionary | `/admin/dictionary` | | | | | | | | | | | |
| dictionary-filters | dictionary; press "Filter menu" | | | | | | | | | | | |
| dictionary-suggestions | dictionary; type "Hund" in the search box (do not press Enter) | | | | | | | | | | | |
| dictionary-view | dictionary; open the word link "Hund" | | | | | | | | | | | |
| dictionary-edit | dictionary-view; press "Edit" | | | | | | | | | | | |
| dictionary-add | `/admin/dictionary/add` | | | | | | | | | | | |
| dictionary-add-noun | dictionary-add; Word "Testwort", choose Noun, Next | | | | | | | | | | | |
| dictionary-add-verb | as above, choose Verb | | | | | | | | | | | |
| dictionary-add-modifier | as above, choose Modifier | | | | | | | | | | | |
| dictionary-add-article | as above, choose Article | | | | | | | | | | | |
| dictionary-add-preposition | as above, choose Preposition | | | | | | | | | | | |
| dictionary-add-pronoun | as above, choose Pronoun | | | | | | | | | | | |
| dictionary-bulk | `/admin/dictionary/bulk` | | | | | | | | | | | |
| dictionary-bulk-looked-up (RE) | dictionary-bulk; enter "Hund" and "lesen" (one per line); press "Analyze" | | | | | | | | | | | |
| courses | `/admin/courses` | | | | | | | | | | | |
| courses-selected | courses; choose GER2340 | | | | | | | | | | | |
| courses-add | `/admin/courses/add` | | | | | | | | | | | |
| courses-edit | courses-selected; press "Edit" | | | | | | | | | | | |
| modal-dialog | courses-selected; press "Delete" (GER2340 cannot be deleted; nothing changes) | | | | | | | | | | | |
| modules | `/admin/modules` | | | | | | | | | | | |
| modules-selected | modules; choose GER2340, then "Module 1: Nouns" | | | | | | | | | | | |
| modules-add | `/admin/modules/add` | | | | | | | | | | | |
| modules-edit | modules-selected; press "Edit" | | | | | | | | | | | |
| sections | `/admin/sections` | | | | | | | | | | | |
| sections-selected | sections; choose GER2340, then T600 | | | | | | | | | | | |
| sections-add | `/admin/sections/add` | | | | | | | | | | | |
| sections-edit | sections-selected; press "Edit" | | | | | | | | | | | |
| vocablist | `/admin/vocablist` | | | | | | | | | | | |
| vocablist-filters | vocablist; press "Filter menu" | | | | | | | | | | | |
| vocablist-config | vocablist; the "Komplexe Sätze Vocab" row, "Config row" | | | | | | | | | | | |
| vocablist-edit | vocablist; the same row, "Edit row" | | | | | | | | | | | |
| dictionary-modal | vocablist-edit; press "Add Word" | | | | | | | | | | | |
| vocablist-add-step-1 | `/admin/vocablist/add` | | | | | | | | | | | |
| vocablist-add-step-2 | vocablist-add-step-1; Name "Checklist List", Next (creates an empty list in the mock) | | | | | | | | | | | |
| vocablist-add-step-3 | vocablist-add-step-2; press "Continue" | | | | | | | | | | | |
| assignments | `/admin/assignments` | | | | | | | | | | | |
| assignments-filters | assignments; press "Filter menu" | | | | | | | | | | | |
| assignments-edit | assignments; the "Komplexe Sätze: Subjekt..." row, "Edit row" | | | | | | | | | | | |
| assignments-add-step-1 | `/admin/assignments/add` | | | | | | | | | | | |
| assignments-add-step-2 | step 1: Name "Checklist Assignment", Course GER2340, Module "Module 1: Nouns", Section T600, type "vocab list", "practice"; Next | | | | | | | | | | | |
| assignments-add-step-3-vocab | step 2: type any directions; Next | | | | | | | | | | | |
| assignments-add-step-3-vocab-preview | step-3-vocab; the "Nominative Case Vocab" row, "Preview row" | | | | | | | | | | | |
| assignments-add-step-3-passage | as step 1 but type "passage"; reach step 3 | | | | | | | | | | | |
| assignments-add-step-3-free-form | as step 1 but type "free form"; reach step 3 | | | | | | | | | | | |
| assignments-add-step-4 | vocab-list route: step 3, tick "Nominative Case Vocab"; Next | | | | | | | | | | | |
| assignments-add-step-5 | step 4; Next | | | | | | | | | | | |
| assignments-add-step-5-published | step-5; turn on the publish toggle | | | | | | | | | | | |
| modal-preview | assignments-add-step-3-passage; type "{Satz 1} Der Hund liest ein Buch ."; press "Preview" | | | | | | | | | | | |
| alert-after-save | `/admin/courses/add`; enter a new short name; Submit | | | | | | | | | | | |
| not-found | `/admin/nope` | | | | | | | | | | | |
| dictionary-nope | `/admin/dictionary/nope` (T24) | | | | | | | | | | | |
| courses-nope | `/admin/courses/nope` (T24) | | | | | | | | | | | |

For alert-after-save, check that the success message is announced without moving focus away
unexpectedly (R21).

## 4. Rows axe cannot judge

Mark each with P, F or N/A. Cite the evidence (state, browser, AT) in Notes.

| Id | Req | What to check | Passing looks like | Result | Notes | Found by |
|---|---|---|---|---|---|---|
| M1 | R1 | Run the section 2 and 3 tables in every browser and AT pair listed under "Browsers and assistive technology". | Every cell is filled. Behaviour that works in one pair works in the rest. A rule that passes axe but fails in a pair is a fail here. | | | |
| M2 | R16 | In student `directions` and `builder-filled`, and in admin `dictionary`, `vocablist`, `assignments`, listen to every button name with NVDA or VoiceOver. | Names say what is acted on: "Edit Hund", not "Edit row". Icon-only buttons have a spoken name. The spoken name contains the visible label (2.5.3). | | | |
| M3 | R16 | Admin tables: step through row buttons (Edit, View, Config, Preview, Delete) on `dictionary`, `vocablist` and `assignments`. | Each row's buttons name their own row. No two buttons in a list sound the same. | | | |
| M4 | R16 | Student `builder-empty`: move through the basket words, slots and clause controls. | Each word, slot and clause control says its word or position and its state (selected, empty, filled). | | | |
| M5 | R29 | Student `builder-empty`, `builder-filled`, `builder-clause-moving`: read every instruction and hint. | The hint names both the keyboard and the pointer methods ("Drag ... or press ..."). No instruction relies on shape, position or dragging alone. "Press the checkmark" is written with the button's label. | | | |
| M6 | R29 | Student `directions` for assignment 201. | Our own words (headings, hints around the directions) pass M5. The seeded directions say "by dragging words". That is instructor-authored content, and the mock backend does not let us change it. Record it as an authored-content note for the ACR (C21), not as a failure of ours. Mark P if our text is fine. | | | |
| M7 | R29 | Admin assignment step 4 and the builder-related help text. | Any instruction that names shape, colour, position or a drag also names another way. | | | |
| M8 | R30 | Student `builder-staged-clause` starts with no tokens, so it has no slot to press. The input already holds `weil`; press Enter once: it becomes a token and a slot appears. With a mouse, (a) with the text input empty, press and hold the primary button on that slot (the mousedown), move off it, then release. (b) Type `denn` without pressing Enter, then press the slot (after (a) it is after `weil`, and the input is now where you pressed). Move off and release. | (a) Observed: only the caret moves; no token is added or removed. (b) Observed: the mousedown commits `denn` as a token. "Remove denn" deletes the token but does not put the text back in the input, and Escape does not undo the commit. Record (a) as P or F. Record (b) as "F (D-44 C)" and note what happened: it is the known exception the ACR lists under 2.5.2 (Partially Supports), so it is not a fix task before the deadline (D-44 C, backlog B-6). (The mousedown activation stays; ARCHITECTURE.md section 7 depends on it.) | | | |
| M9 | R30 | The same on a touch device (iOS): set up the token and slot as in M8, then (a) with an empty input, tap and hold the slot, drag off, lift; (b) type `denn` without pressing Enter, then tap and hold the slot (after (a) it is after `weil`), drag off, lift. | Same observations as M8 (a) and (b). Record (a) as P or F, and (b) as "F (D-44 C)" if the draft is committed, or P if it is not. Needs the iOS tunnel from set-up step 6, or mark "blocked: no tunnel". | | | |
| M10 | R14 | Student: Tab through `course-picker-empty`, `builder-empty`, `builder-clause-moving`. Admin: Tab through `dictionary-add`, `assignments-add-step-4`, `modal-dialog`. | Every focus stop shows a ring at least 2 px thick, clearly different from what is next to it, on every background it appears on. A text area shows it also when invalid. | | | |
| M11 | R27 | Student `builder-filled` and `builder-clause-moving`. Admin `dictionary-filters`, `courses-selected`. View in grayscale or the browser's colour filter. | Selection, drag-over and filter state is still clear without colour: a border, icon or text shows it. | | | |

### Colour sign-off (R14, R26)

Do this by eye, in the real app, on a good screen. For each row compare the current look with the
"Proposed" column of design.md "Colour pair table". The ratios are enforced by `contrast.test.js` in each
app. This is the visual design sign-off: does it still look like the brand, and is it clear to read? The
rows with "(S)" are student (T4); "(A)" are admin (T10).

| Id | Req | Pair and where to look | Passing looks like | Result | Notes | Found by |
|---|---|---|---|---|---|---|
| C1 | R26 | (S) Muted and status text on the pale panel (`$black-60` on `$white-60`): translation, status lines in `builder-filled`. | Easy to read; still looks secondary, not heavy. | | | |
| C2 | R26 | (A) Muted text on white (`$black-60`): list captions in `dictionary`. | Easy to read; hierarchy is still clear. | | | |
| C3 | R26 | (S, A) Small blue text and links on white (`$blue-40`): `assignments-modules`, `dashboard`. | Links read as links and match the brand. | | | |
| C4 | R14 | (S, A) Focus ring: 2 px `$blue-40` with a 2 px offset. Check on white, on the pale panel and on a blue-60 background. | Ring is visible on all three. Looks intended, not broken. | | | |
| C5 | R26 | (A) Checked radio: `$orange-40` fill with a `$black-60` border, in `dictionary-add` (word type). | Checked and unchecked are easy to tell apart. | | | |
| C6 | R26 | (S) Chip remove "x" (`$black-60`, 24x24 px hit area) in `builder-filled`. | The x is visible, and the target is easy to hit. | | | |
| C7 | R26 | (S) 5W1H badge (`$orange-30`, at least 12 px) in `builder-empty`. | The badge text is readable. The size does not crowd the slot. | | | |
| C8 | R26, R27 | (A) Selected filter button: fill, 2 px `$black-60` border and a check icon, in `dictionary-filters` and `vocablist-filters`. | Selected and unselected differ by more than colour. | | | |
| C9 | R26 | Any other colour that changed in T4 or T10 (see `git log` for `variables.scss` in each app). Compare student and admin side by side. | Nothing looks washed out or off-brand. Large text and surfaces still use brand colours. | | | |

## 5. Voice-control spot check

Voice control is not run on every state. Run it on these. In each, say "click" plus the visible label of
three controls (for example "click Next", "click Edit Hund"), and one "show numbers" or "show names" check.
Pass looks like: each spoken label works (R16, 2.5.3), and no control needs a name that is not on screen.

| State | App | Method used | Result | Notes | Found by |
|---|---|---|---|---|---|
| course-picker-filled | student | | | | |
| directions | student | | | | |
| builder-filled | student | | | | |
| builder-clause-moving | student | | | | |
| dictionary | admin | | | | |
| dictionary-add-noun | admin | | | | |
| vocablist-edit | admin | | | | |
| assignments-add-step-4 | admin | | | | |
| modal-dialog | admin | | | | |
