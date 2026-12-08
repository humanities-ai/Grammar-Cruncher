# Title II ADA: WCAG 2.1 AA conformance: design

Read requirements.md first. This is a remediation of two existing React 16.8 class-component apps,
not a rewrite. Fix things in the design-system component or SCSS token wherever one fix reaches many
pages. Match each app's idioms (AGENTS.md "Stack and conventions"); the two apps keep separate,
drifted copies of the SCSS partials, so each fix has to be made in both copies.

## Approach
1. **Gate first (M1).** Add the axe specs, page-state inventory and lint rules before any fix, so
   every later task has a failing check to turn green. **Rule baseline (D-1).**
   `e2e/a11y/pending.ts` maps each not-yet-fixed state to the axe rule IDs it fails today, for
   example `{ 'student/builder-empty': ['color-contrast', 'label'] }`. The axe spec asserts that the
   set of rule IDs a state fails equals its baseline entry (an empty set for states not listed).
   - A new rule failing on any state fails the run, including on a state that is still pending.
   - A listed rule that now passes also fails the run, until the task removes it from the
     baseline. So the baseline only shrinks, and a fix can't go unrecorded.
   - Nothing is skipped and no rule is disabled.
   - An empty `pending.ts` is part of M4.
2. **Student next (M2).** It has the only blocker, and students are the public-facing users.
3. **Admin (M3), subject to D-3.** Most of its fixes are in `src/components/`.
4. **Manual audit and ACR (M4).**

## Audit baseline (2026-12-06, static read, spot-checked)
Severity: B = blocker, M = major, m = minor. CS = `apps/student/src/pages/Assignment/ConstructSentence.jsx`.

| SC | App | Sev | Where | Defect |
|---|---|---|---|---|
| 2.1.1 | student | B | CS:801-810, 1320-1326 | A word reaches a position only by drag. Click and Enter only `selectWord`. |
| 2.1.1 | student | B | CS:976-987, 1013-1024, 1276-1278 | Placing, moving and reopening a clause are drag-only; the drop zones are `aria-hidden`. |
| 2.1.1 | student | M | CS:776-782, 846-858, 915-921 | Chips, staged slots and clause tokens are `span`s with mouse handlers only. |
| 2.1.1 | student | M | Navbar/index.js:124-176 | Mobile Directions and Back are `div onClick`. |
| 2.4.1 | student | M | Navbar/index.js:71 | The skip link targets `#gc-header`, which doesn't exist in the student app. |
| 2.4.3 | student | M | CS:257-274, 559-589, 706-749, 766 | Focus falls to `<body>` after lock, discard, delete, remove, clear and chip commit. |
| 2.4.7/1.4.11 | student | M | constructSentence.scss:434, 493, 664, 797 | Focus rings at 35-40% alpha (1.57:1); the clause input has none. |
| 4.1.3 | student | M | CS:1129, 1144, 1247-1255, 1444-1457 | No live region for translation, examples, word info, copy or export. |
| 3.1.2 | student | M | CS:781, 809, 1042, 1146-1222, 1362, 1447 | No `lang="de"` on German text in the live screens. |
| 1.4.3 | student | M | constructSentence.scss:115-130, 239, 287-299, 758 | `$black-80` on `$white-60` is 2.36:1. |
| 1.4.11 | student | M | constructSentence.scss:974 | The chip × is 2.36:1 and 9 px. |
| 2.5.3 | student | M | CS:827 vs 831 | Visible "Recycle Vocab", name "Recycle Wer? words". |
| 3.3.2 | student | M | CS:760-771 | The chip edit input has no label. |
| 4.1.2 | student | M | Assignments.jsx:264-362, CS:801 | Sort toggle and selected word have no `aria-pressed`. |
| 1.3.1 | student | m | MainContainer:42, CS:1138-1262 | Nested `main`; heading levels skip; "Translation"/"Sentence" are `<p>`. |
| 1.1.1 / 4.1.2 | admin | M | PositionCard:31-38, ModalPreview:30, DictionaryModal:58 | Icon-only buttons have no name. |
| 4.1.2 / 1.3.1 | admin | M | DataTable:62, 84-113, 166-299 | `role="grid"`, "Config row" on Preview, `<th aria-label>` overrides header names, duplicate ids. |
| 3.3.2 | admin | M | AutoComplete/Search.jsx:32-38, BulkAddWords:285, VocabList:310 | Inputs with no label. |
| 2.4.3 | admin | M | SearchFilter/*Filter.jsx:33, 64 | `key={uuid()}` remounts and drops focus. |
| 2.4.3 | admin | M | forms/assignments/*.jsx | `.focus()` on non-focusable step headings does nothing. |
| 2.4.3 | admin | M | Positions.jsx:41-87, PositionCard:30 | Reorder loses or misplaces focus; no announcement. |
| 2.1.1 | admin | M | TabList:11-115 | Arrows don't move focus; click doesn't update the index. |
| 4.1.3 | admin | M (inferred) | Alert:22-26, PageTemplate:16, 41 | The per-page live region mounts already populated after a redirect, so it is probably silent. |
| 2.4.7 | admin | M | textarea.scss:16-18 | `textarea:invalid { box-shadow: none }` removes the focus ring. |
| 1.4.11 | admin | M | radioInput.scss:12-25 | Checked radio `$orange-80` is 1.78:1. |
| 3.1.2 | admin | m | ViewWord:21, WordView:30, Article:33, DataTable:179, Noun:72 | Some German text lacks `lang="de"` (about 20 other places have it). |
| 3.3.1 | admin | m | forms/assignments/index.js:107-137 | No `aria-invalid` or `aria-describedby` anywhere. |

Already fine:
- admin text contrast (body 7.1:1, buttons 6.9:1);
- `fieldset`/`legend` on admin radios and checkboxes;
- react-modal focus handling;
- per-route `document.title` in both apps;
- `<html lang="en">`; viewport zoom unrestricted; rem sizing;
- no time limits, flashing or motion.

## Components touched

### Student (`apps/student/src`)
| Area | Files | Change |
|---|---|---|
| Builder | `pages/Assignment/ConstructSentence.jsx`, `styles/pages/constructSentence.scss` | Keyboard model (below); chips and tokens become buttons; focus successors; `lang="de"`; headings; hint text; labels; `aria-pressed`; Recycle name. |
| Announcer | new `utils/announcer.js` (+ test); `components/MainContainer/index.js` | One persistent live region (below). |
| Nav | `components/Navbar/index.js`, `styles/components/navbar.scss` | Buttons, not `div`s; a skip link in both layouts targeting `#main`. |
| Shell | `components/MainContainer/index.js`, `components/PageTemplate/index.js` | A single `<main id="main" tabIndex="-1">`; focus the `<h1>` on route change. |
| Pages | `pages/SelectCourse.jsx`, `pages/Assignments.jsx`, `pages/NotFound.jsx`, Directions | `aria-pressed`/`aria-disabled`, focusable Previous Page, reflow of the sort group. |
| Tokens | `styles/abstracts/variables.scss`, `styles/base/button.scss` | Colour pair table and focus ring (below). |

### Admin (`apps/admin/src`), subject to D-3
| Area | Files | Change |
|---|---|---|
| DataTable | `components/DataTable/index.js` (+ `.md` doc) | Native table; `aria-sort` on `<th>` with the sort button inside; names like "Preview Hund" and "Edit Hund"; one layout or distinct ids; a column `lang` prop. |
| SearchFilter | `components/SearchFilter/*`, `components/AutoComplete/Search.jsx` | Stable keys instead of `uuid()`; a labeled search input; `aria-expanded`; result-count announcement; "No results" state. |
| TabList | `components/TabList/index.js` | Roving `tabIndex`, arrows move focus, click updates the index, `aria-controls`. |
| PositionCard and Positions | `components/PositionCard/index.js`, `forms/assignments/Positions.jsx` | Named move buttons ("Move position 3 up"); stable keys; focus follows the moved card; announce "Moved to position 2 of 6". |
| Modals | `components/ModalPreview`, `components/DictionaryModal` | Named close buttons. |
| Alert and shell | `components/Alert`, `components/PageTemplate`, `layouts/MainLayout` (or wherever `Navbar`/`Header` mount) | The live region moves into the persistent layout and reads `state.alert`; route focus goes to the `<h1>`. |
| Forms | `forms/assignments/*.jsx`, `forms/dictionary/*.jsx`, `pages/dictionary/BulkAddWords.jsx`, `forms/vocabList/VocabList.jsx` | Headings with `tabIndex="-1"`; labels; `aria-invalid` and `aria-describedby`; `lang="de"` where it is missing. |
| Tokens | `styles/abstracts/variables.scss`, `styles/components/{radioInput,textarea,navItem}.scss`, `styles/base/button.scss` | Colour pair table; focus ring; remove the `:invalid` override. |

**Must not change:** `mock-backend/`, `httpUtils.js` (`apiParser`), anything in
`src/actions/HTTP-requests/` beyond reading the alert, the payload builders, the four-beat write
order, `xOptions`/`xSelection`.

### Shared and test infrastructure
- `e2e/package.json`: add `@axe-core/playwright` and `fast-check` as devDependencies. `fast-check`
  is already in the lockfile for gc-api (`apps/api/package.json:6`). Install with AGENTS.md's
  recipe (declare by hand, `npm install --package-lock-only --install-strategy=nested`, no `-w`),
  then check that `ls node_modules` still holds only workspace links.
- Shared helpers in `e2e/a11y/` (not a project directory):
  - `inventory.ts` (the page-state inventory as data);
  - `pending.ts`;
  - `axe.ts` (one `checkA11y(page, state)` that runs AxeBuilder with the four tags);
  - `fixtures/` (synthetic Rule Engine JSON).
- Specs, placed where the existing projects pick them up (the `testDir` in
  `e2e/playwright.config.ts`, so no config change is needed):
  - `e2e/tests/student/a11y/`: `axe.spec.ts` (R2), `keyboard-builder.spec.ts` (R5-R8),
    `focus.spec.ts` (R12, R13, R15), `lang.spec.ts` (R25), `visual.spec.ts` (R28),
    `announce.spec.ts` (R21-R23);
  - `e2e/tests/admin/a11y/`: `axe.spec.ts`, `focus.spec.ts`, `visual.spec.ts`, `announce.spec.ts`.
- Both apps' `package.json` `eslintConfig`: the lint rules below. The plugin is already a
  transitive dependency of `eslint-config-react-app` in each app, at different versions (admin
  6.2.1). If eslint can't resolve it from the app, declare it explicitly at the version already
  locked for that app, using the same recipe. **No version moves.**

No `packages/` extraction. The apps keep separate copies, as AGENTS.md describes.

## Builder keyboard model (D-2, default A: select, then place)
Today, clicking a word button already calls `selectWord` (CS:181), which fetches word info, the
paradigm and the translation; a drag calls the same function from `handleDragStart`. Option A
builds on that.

- **Words.** Every position slot gets an always-rendered `<button class="cs__place-btn">`. Its name
  is "Place *Hund* in position 2, Wer? (Subject)" while a word is selected. With no word selected
  it is `aria-disabled="true"` and its name is "Position 2, Wer? (Subject): select a word first".
  Activating it calls a new `placeWord(idx, word)`. `handleDrop(idx)` is refactored to call that
  same method for word drops, so the §7 index corrections live in one place and both paths share
  them (R5, R6). Placing makes **no** Rule Engine call that a drop wouldn't make: the call sequence
  is the same as a drop's after its `selectWord`.
- **Clauses.** Each locked clause gets a "Move *clause text*" button. Activating it enters
  `clauseMoving` mode: every sentence gap and "Edit clause" exposes a "Place clause here" or
  "Edit this clause" button, and Escape cancels. These call the methods the drop handlers call,
  refactored the same way. The existing `aria-hidden` drop zones stay as they are for pointer
  dragging (§7 always-rendered); the new buttons are separate elements.
- **Chips and tokens.** The `span onClick` and `span onMouseDown` become `<button type="button">`
  elements with `onMouseDown={e => e.preventDefault()}` kept where §7 needs it. Enter opens the
  edit input (now labeled "Edit word, position 2"). Enter commits through the existing blur path.
  Escape restores the old text and skips the commit; this needs a `cancelled` flag so the blur
  that follows doesn't commit.
- **Pointer bonus.** Tapping a word and then tapping a place button works on touch screens, where
  HTML5 drag-and-drop doesn't.

Options B (a per-word "Add to…" menu) and C (reviving the 1.0 `accessibilityPlugin.js` keyboard
drag) are compared in D-2.

## State machine
The builder's interaction mode. It is component state in `ConstructSentence`, not Redux, because
it is transient, as `selectedWord` and `dragOverPosition` already are.

```
           select word (click/Enter/dragstart)          place (button or drop)
  idle ───────────────────────────────▶ wordSelected ───────────────────────▶ idle  (announce "Hund placed in position 2")
   │  ▲                                  │   │ select other word → wordSelected
   │  │ Escape / Clear All / route change◀───┘
   │  │
   │  └──────────── place clause / reopen / Escape ◀──────────┐
   └── activate "Move clause" ──▶ clauseMoving ────────────────┘
                                   (other controls stay usable; selecting a word leaves clauseMoving)
```

- Invariant: at most one of `selectedWord` and `movingClause` is set.
- Invariant: `clauseMoving` never changes `sentence` until a place action.
- Pointer drag goes through the same transitions (dragstart = select; drop = place).
- `wordSelected` is not cleared after placing, so the same word can be placed again. That matches
  today's behaviour, where `selectedWord` survives a drop.

## Focus successor table (R12, R13)
| Operation | Successor |
|---|---|
| Place word (button) | the placed chip in that position |
| Remove chip | next chip in the position, else previous, else that position's place button |
| Clear position | that position's place button |
| Clear All | first word button in the first basket |
| Chip edit commit or cancel | the chip; if the commit emptied it, as for Remove chip |
| Token edit commit or cancel (a staged clause's token) | the token's button; if the commit emptied it, the clause input (D-17) |
| Lock clause | the new clause's "Move" button |
| Discard staged clause | the clause input |
| Delete clause | next clause's Move button, else previous, else the clause input |
| Place or move clause | the placed clause's Move button |
| Cancel clause move (Escape) | that clause's Move button, staged or placed (cancelling never changes `sentence`, so it is still there; D-13) |
| Reopen clause ("Edit clause") | the clause input |
| Route change (both apps) | the page `<h1>` (`tabIndex="-1"`) |
| Admin form step change | the step heading (`<h2 tabIndex="-1">`) |
| Admin position move up/down | the same card's same button, or its other move button if that one is now gone |
| Admin row delete (after refetch) | next row's first control, else previous, else the page `<h1>` |
| Admin filter toggle | the toggled button (stable keys make this automatic) |
| Modal close | the control that opened it (react-modal already does this; check it) |

## Announcer (R21-R23)
- **Student.** `utils/announcer.js` exports `announce(text, { assertive })`. It writes to two
  visually hidden regions that MainContainer renders once: `role="status"` and `role="alert"`.
  - It clears, then sets the text on the next animation frame, so repeating the same message is
    still announced.
  - It works through the DOM, not Redux. It holds no data and needs no action type, which keeps
    `types.js` unchanged.
  - Announcements: "Translation: …", "3 example sentences ready", "Word info for Hund",
    "Copied to clipboard", "Exported gc-export-201.json", placements, and errors.
- **Sequence guard (R22).** `getTranslation` gets a sequence counter like `getExamples` has. Only
  the latest response is displayed and announced. This fixes the stale-translation race REVIEW.md
  #9 warns about, and adds no calls. There is still no debounce: an announcement replaces the
  pending one, and polite regions don't interrupt.
- **Admin.** The live region moves out of the per-page `Alert` into the persistent layout. It
  renders `state.alert.message` (`role="status"`, or `role="alert"` for error types), so a message
  set just before a four-beat redirect is announced on the next page. The `Alert` banner itself
  stays where it is for sighted users. The four-beat order is unchanged.

## Language (R25)
- Student: `lang="de"` goes on:
  - word buttons, chips, staged slots and clause tokens;
  - the sentence output, the info-panel word and paradigm tables, and the example list;
  - the clause input (also `spellCheck` stays as it is) and the chip edit input;
  - the basket labels "Wer?", "Was?" and the "Grab Bag" German labels.
  The translation text keeps `en`.
- Admin: add `lang` where the audit found it missing. DataTable gets a per-column `lang` prop, set
  to `de` for spelling columns.

## Colour pair table (R26)
The values are computed with the WCAG relative-luminance formula. The property test in each app
(`src/utils/__tests__/contrast.test.js`) parses `variables.scss` and asserts every row, so a later
token edit that breaks a pair fails `npm test`.

| Use | Today | Ratio | Proposed | Ratio |
|---|---|---|---|---|
| Muted/status text on `$white-60` (student) | `$black-80` | 2.36 | `$black-60` | 6.19 |
| Muted text on white | `$black-80` | 2.69 | `$black-60` | 7.08 |
| Small blue text and links on white | `$blue-50` | 4.30 | new `$blue-40: rgb(31,100,150)` | 6.32 |
| Focus ring on white / `$white-60` / `$blue-60` | blue at 35-40% alpha | 1.57 | `2px solid $blue-40` + `2px` offset | 6.32 / 5.53 / 4.54 |
| Checked radio (admin) | `$orange-80` | 1.78 | `$orange-40` fill + `$black-60` border | 5.55 |
| Chip remove × on `$white-60` | `$black-80`, 9 px | 2.36 | `$black-60`, 24×24 px hit area (12 px glyph) | 6.19 |
| 5W1H badge, 9 px (student) | `$orange-40` on tint | 4.48 | `$orange-30`, ≥ 12 px | 6.31 on `$white-60` |
| Selected filter button (admin) | fill only | 2.67 | fill + 2px `$black-60` border + check icon | border 7.08 |

The implementer fills in the rest of the table (every text and component pair in the components
touched) and records it in `contrast.test.js`. These are colour changes only. Brand colours stay
for large text and surfaces. **Visual design sign-off** is a manual step in T16's checklist.

## Lint rules (R3)
Added to each app's `eslintConfig.rules`, as `error`:
- `jsx-a11y/click-events-have-key-events`
- `jsx-a11y/no-static-element-interactions`
- `jsx-a11y/no-noninteractive-element-interactions`
- `jsx-a11y/interactive-supports-focus`
- `jsx-a11y/label-has-associated-control`
- `jsx-a11y/control-has-associated-label`
- `jsx-a11y/no-noninteractive-tabindex` (student: `["error", { "tags": ["aside"] }]`, D-24 A: the
  builder's scrollable `<aside>` panels keep `tabIndex="0"` for axe `scrollable-region-focusable`)
- `jsx-a11y/role-has-required-aria-props`
- `jsx-a11y/aria-proptypes`
- `jsx-a11y/no-autofocus`
- `jsx-a11y/anchor-is-valid`
- `jsx-a11y/alt-text`
- `jsx-a11y/heading-has-content`
- `jsx-a11y/no-redundant-roles`

Some of these rules may not exist in admin's locked plugin version (6.2.1). Drop a rule only if it
doesn't exist there, record that in this list, and leave the axe specs to cover it. The unreachable
1.0 legacy paths (ARCHITECTURE.md §9) go under `overrides` with these rules off, because they are
out of scope and don't render. That is a scoped exclusion of dead code, not loosening a live check.
Student lint is `--max-warnings 0`, so turn each rule on only in the task that fixes its
violations.

## Page-state inventory (R2)
`e2e/a11y/inventory.ts` lists `{ app, name, url, setup }` entries. `setup` is a Playwright
function that reaches the state.
- **Student:**
  - course picker, empty and filled;
  - assignment list, both sort orders;
  - Directions;
  - builder, empty;
  - builder with a word selected;
  - builder with a filled position;
  - builder with a chip in edit;
  - builder with a staged clause;
  - builder with a locked clause;
  - builder in clause-moving mode;
  - builder with the Rule Engine down (the e2e stack never starts it, so this is the default);
  - NotFound;
  - each at 1280 px and 320 px.
- **Admin:**
  - dashboard;
  - each list page with filters closed and open;
  - each add/edit form (each POS for the dictionary);
  - each assignment form step;
  - bulk add, before and after a lookup;
  - DictionaryModal, ModalPreview and ModalDialog;
  - an alert shown after a save;
  - NotFound;
  - each at 1280 px and 320 px.

The Rule Engine is not started in e2e, so word info, translation and examples are covered by
routing `**/word-info*`, `**/translate*` and `**/examples*` to fixture JSON with `page.route`
inside the a11y specs. That keeps paid APIs out of tests.

## Property tests
| Req | Where | Generator | Property |
|---|---|---|---|
| R2 | `axe.spec.ts` | every inventory entry (exhaustive, not random) | zero axe violations |
| R5 | `keyboard-builder.spec.ts` | fast-check sequences of 1-8 builder ops over the seeded assignment 201 (numRuns 15, fixed seed in CI, printed on failure) | keyboard path and pointer path give equal `sentence`, clauses and export JSON |
| R12 | `focus.spec.ts` | each row of the focus table, from random reachable builder states | `document.activeElement` is the successor, never `body` |
| R22 | `announcer.test.js` (student Jest) + `announce.spec.ts` | fast-check permutations of 2-5 translation responses with random delays | the displayed and announced translation equals the last request's |
| R25 | `lang.spec.ts` | fast-check builder op sequences; every German-bearing selector in the "Language" list | `closest('[lang]').lang === 'de'` |
| R26 | `contrast.test.js` (each app) | every colour-table row | ratio ≥ its threshold |
| R31 | `keyboard-builder.spec.ts` + a student Jest test of the export builder | the same op sequences | export JSON equals a golden built from the pre-change export function (copied into the test as the oracle) |

R5's pointer path uses Playwright's `dragTo`. HTML5 drag-and-drop in Chromium works with `dragTo`
in Playwright ≥ 1.13 (an inference, to confirm in T5). If it is flaky, the pointer path falls back
to dispatching the same `DragEvent`s the existing handlers read.

## Authorization
Unchanged. Neither app has authentication (AGENTS.md "Known traps"), and this work adds no route,
endpoint or data access. The student app stays read-only (R32).

## Failure modes
| Failure | Effect | Handling |
|---|---|---|
| Rule Engine down or slow | "Translating…" stuck (today) | R23: a timeout message after the request rejects. The existing `.catch(() => {})` sets an error state and announces it. |
| Out-of-order translation | Stale translation shown or announced | The sequence guard (R22). |
| Announcement flood from fast editing | Screen-reader chatter | Polite region; each message replaces the pending one; placements say only the word and position. |
| The refactor of `handleDrop` breaks §7 index corrections | Words land in the wrong position | R5's property test compares both paths; the existing unit tests; T6 reviews against §7. |
| axe false positive | A blocked gate | Fix it, or add the element to "Allowed exclusions" with a reason and a manual check in the ACR. Never disable the rule globally. |
| SCSS token change shifts brand look | Visual regression | The colour table is limited to failing pairs; visual sign-off is in T16. |
| A lint rule turns student CI red | Build broken | Enable each rule only in the task that fixes it (`--max-warnings 0`, and CRA 5 under `CI=true`). |

## Security and privacy
- No new network calls, endpoints, dependencies in shipped code, or data.
- Announcements contain only on-screen text.
- The two new devDependencies are in `e2e/` only.
- Fixture JSON for Rule Engine routes is synthetic.

## Production actions for the user
None are needed to ship. The changes go out through the normal deploy path (AGENTS.md "Deploy"),
which the user runs. Publishing the ACR or an accessibility page outside the repo, such as on a UF
site, is the user's call and is not part of this spec.

## Formal model
Not warranted. The builder's mode machine has three states and no concurrency beyond the response
race, and that race is covered by R22's property test. `/formal-model` adds nothing that
`fast-check` over op sequences doesn't already check here.

## Allowed exclusions (R2)
None. Any addition needs a reason and a matching manual check in the ACR.

## Notes
- **Right-click block.** `MainContainer` blocks the context menu in production builds. It is not a
  WCAG 2.1 failure, but it gets in the way of spellcheck menus and some assistive-tech browser
  extensions. It is left alone here because its purpose is undocumented. Possibly it discourages
  browser translation; that is a guess.
- **Instructor-authored text** (directions, position descriptions) is plain text; there is no rich
  editor and no `dangerouslySetInnerHTML` in either app. So there are no authored images or markup
  to make accessible. Passage text is rendered `lang="de"`.
- **2.5.2 and the §7 mousedown activation.** The down-event only puts a staged slot into edit mode,
  which the next activation undoes. That is the "up reversal / abort" allowance. The ACR records
  this (R30).

## Self-critique (2026-12-06)
- **Requirements without an automated check:** R1 (assistive-tech support across browsers), R29
  (sensory instructions) and parts of R16 (meaningful names). axe can't judge these, so they go to
  T15's manual checklist. Every other R maps to a test named in tasks.md.
- **Contradiction resolved:** R2 says "no rule disabled", while the gate starts red. D-1 (decided
  2026-12-06) settles it with the rule baseline: nothing is disabled, and each pending state must
  fail exactly its recorded rules, so R2 holds once `pending.ts` is empty (M4).
- **Conflicts with AGENTS.md and REVIEW.md, checked:**
  - §7 builder choices: kept (R30, R33), and `handleDrop` is refactored to share, not replace,
    the index corrections.
  - No paid-call increase (R6, R22).
  - Student stays read-only (R32).
  - Lockfile recipe (T1).
  - `styleguide/` is vendored (T11 leaves it to Trevor).
  - Student lint `--max-warnings 0`: rules switch on only once clean (T9).
  - `types.js`: the announcer avoids Redux.
- **Permission cases:** none. Neither app has authentication, and this work adds no data access.
- **The source audit is static.** It came from two code-reading passes, with the blocker, skip link,
  DataTable and contrast findings spot-checked by hand. Rows marked "(inferred)" in the baseline,
  and the effort estimates, are unverified until T2's axe run gives the real baseline. If that
  baseline differs a lot, the tasks are re-cut before T3.
- **Legal reading:** the deadline and scope are taken from secondary sources and our own reading of
  the rule. Confirm with UF's ADA office (D-3, D-5).
