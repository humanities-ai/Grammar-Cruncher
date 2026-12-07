# Title II ADA: WCAG 2.1 AA conformance for Grammar Cruncher: requirements

Status: **draft, awaiting Trevor's approval.** Nothing is planned or built until then.

## Decisions
Answered by Trevor on 2026-12-06 in `/decide title-ii-ada`. The full briefs and answers are in
`decisions.md`. None is open.

- **D-1** Gate marking: a **rule baseline**. Each not-yet-fixed page state lists the axe rule IDs
  it fails today, and the check asserts it fails exactly those. This replaces the brief's
  whole-state `test.fail()` markers.
- **D-2** Builder keyboard model: **A, select, then place**.
- **D-3** Admin in scope: **A, both apps, student first**.
- **D-4** Dates: **"Must be completely finished by 2027-01-03"** (Trevor's words). M4 is
  2027-01-03; M1-M3 have no dates of their own.
- **D-5** Manual audit: **A, Trevor runs T15's checklist**, and the ACR is self-attested. An
  external audit wouldn't fit the date.
- **D-6** Accessibility link: **B, a footer link to UF's existing accessibility or barrier-report
  page** in both apps. The URL is `https://accessibility.ufl.edu/` (Trevor, 2026-12-06).

## Context
**The rule.** The DOJ's 2024 ADA Title II rule (28 CFR 35, subpart H) requires state and local
government web content, public universities included, to meet **WCAG 2.1 Level AA**. The user
pointed at the WCAG quick reference filtered to 2.1
(`https://www.w3.org/WAI/WCAG22/quickref/?versions=2.1`). The rule asks for Level AA, which means
every A and AA success criterion: 50 in all. AAA is not required.

**The deadline moved.** On 2026-04-20 the DOJ issued an interim final rule (91 FR 20902) that moved
the compliance date for entities serving 50,000 people or more, which includes UF as part of the
State of Florida, from 2026-04-24 to **2027-04-26**. The standard itself did not change.
NFB has sued to challenge the extension; secondary sources found no ruling as of 2026-10-12. This
comes from secondary sources ([titleii.org](https://titleii.org/deadlines),
[Reed Smith](https://www.reedsmith.com/articles/doj-extends-digital-accessibility-compliance-dates-under-title-ii-of-the-ada/),
[Federal Register abstract](https://www.federalregister.gov/documents/2026/04/20/2026-07663/extension-of-compliance-dates-for-nondiscrimination-on-the-basis-of-disability-accessibility-of-web)),
not the full IFR text. Confirm it with UF's ADA office before relying on it.

**Users.**
- Students (`apps/student`): German learners. They open an assignment by deep link and build
  sentences. This includes students who use screen readers, keyboard only, switch access, voice
  control, magnification or high zoom.
- Instructors and TAs (`apps/admin`): they author all content. TAs may themselves be students
  (scope: D-3).

**Why now.** About 4.5 months remain before the moved deadline. A code-level audit on 2026-12-06
(two static-read passes, findings spot-checked) found one blocker that locks a whole group of users
out: **in the student builder a word can reach a position only by HTML5 drag**
(`apps/student/src/pages/Assignment/ConstructSentence.jsx:801-810, 1320-1326`;
`apps/student/ARCHITECTURE.md:729` calls this "the biggest open accessibility gap"). Keyboard and
screen-reader users cannot complete an assignment at all. The audit also found:
- low-contrast status text in the student app (2.36:1);
- focus lost to `<body>` after most builder actions;
- no live regions for translation and examples;
- no `lang="de"` on German text in the live student screens;
- a broken skip link;
- admin design-system defects (DataTable semantics, unlabeled search, tabs, radio contrast of 1.77:1).

Admin's text contrast, form grouping and keyboard reachability are mostly fine already. The
per-criterion findings are in design.md, "Audit baseline".

**What we claim at the end.** "Conforms to WCAG 2.1 Level AA" for each in-scope app, with an
Accessibility Conformance Report (ACR) as evidence: an automated gate plus a manual audit (D-5).
Automated tools find only part of the failures, so the manual audit is not optional.

## Pages in scope
Every route reachable in the running apps, in every state listed in design.md, "Page-state
inventory".
- **Student:** `/` (course picker), `/assignments?c=&s=` (assignment list), `/assignment?c=&s=&a=`
  (Directions, then the builder; `bypass=true` skips Directions), NotFound.
- **Admin** (D-3): `/admin` (dashboard), and for each of `dictionary`, `courses`, `modules`,
  `sections`, `vocablist` and `assignments`: the list, add, edit, view, bulk and config routes in
  `apps/admin/src/routes/index.js:53-224`. Also NotFound, BrowserNotSupported, and the modals
  (DictionaryModal, ModalPreview, ModalDialog).

## Requirements
Each requirement names the WCAG 2.1 success criteria (SC) it serves.

### Conformance and gates
R1. THE student app, and THE admin app subject to D-3, SHALL meet every WCAG 2.1 Level A and AA
    success criterion on every page state in the inventory. The test environment is current
    Chromium, Firefox and Safari with NVDA (Windows) and VoiceOver (macOS and iOS), which is our
    accessibility-supported set (D-5).

[PROPERTY] R2. WHEN the browser suite runs axe-core with tags `wcag2a`, `wcag2aa`, `wcag21a` and
    `wcag21aa` against any page state in the inventory THE suite SHALL report zero violations. No
    axe rule SHALL be disabled, and no element SHALL be excluded except those listed in design.md,
    "Allowed exclusions" (currently none).

R3. WHEN `npm run lint` runs in either app THE lint SHALL fail on any violation of the jsx-a11y
    rule set in design.md, "Lint rules". In admin these rules are configured as errors, since admin
    lint gates on errors only.

R4. WHEN `agent-verify e2e` runs THE kit SHALL run the accessibility specs together with the
    existing browser suite. A failing a11y check SHALL fail the run.

### Keyboard (SC 2.1.1, 2.1.2, 2.4.3)
[PROPERTY] R5. For any sequence of builder operations, performing it by keyboard alone SHALL leave
    the same `state.assignment.sentence`, clause list and exported JSON as performing it by
    pointer. The operations are: place a word, edit a chip, remove a chip, clear a position, Clear
    All, compose a clause, lock, discard, place a locked clause, move a placed clause, reopen a
    clause, Recycle Vocab, Copy and Export.

R6. WHEN a student activates a word button (Enter or Space) and then activates a position (D-2)
    THE builder SHALL place the word exactly as a drop on that position does. It SHALL make no
    Rule Engine call that the same drop would not make.

R7. WHEN a student selects a locked clause and activates a sentence slot or "Edit clause" (D-2)
    THE builder SHALL place, move or reopen the clause exactly as the matching drop does.

R8. THE builder's chips and clause tokens SHALL be reachable with Tab. Enter SHALL open them for
    editing, Enter SHALL commit, and Escape SHALL cancel without committing.

R9. Every control that responds to a click SHALL be a native `button`, `a[href]` or form control,
    or SHALL carry a role, `tabIndex=0` and Enter/Space handlers. This covers the student mobile
    nav's `div onClick` (`components/Navbar/index.js:124-176`) and the NotFound "Previous Page"
    link.

R10. WHEN a tab list has focus THE arrow keys SHALL move both focus and selection. WHEN a tab is
     clicked THE selection SHALL follow (admin `components/TabList`).

R11. No component SHALL trap keyboard focus, except a modal dialog while it is open. A modal SHALL
     close on Escape and return focus to the control that opened it.

### Focus (SC 2.4.3, 2.4.7, 1.4.11, 2.4.1)
[PROPERTY] R12. WHEN an operation in design.md's "Focus successor table" removes or replaces the
     element that has focus THE app SHALL move focus to that operation's defined successor, never
     to `<body>`.

R13. WHEN the route changes THE app SHALL move focus to the page's `<h1>`. WHEN an admin multi-step
     form changes step THE form SHALL move focus to the step heading.

R14. Every focusable element SHALL show a visible focus indicator at least 2 CSS px thick, with
     3:1 contrast against the colours next to it. This means opaque rings and no `outline: none`
     without a replacement; it also covers admin's `textarea:invalid { box-shadow: none }`.

R15. In both apps and both layouts (desktop and ≤450px) THE first focusable element SHALL be a
     "Skip to main content" link whose target exists and receives focus.

### Names, roles, values, structure (SC 1.1.1, 1.3.1, 2.4.6, 2.5.3, 3.3.2, 4.1.2)
R16. Every interactive control SHALL have an accessible name that contains its visible label
     (2.5.3). Names SHALL identify the item acted on ("Edit Hund", not "Edit row"). Icon-only
     buttons are named with `aria-label`, not `title`.

R17. Every toggle, disclosure, tab and selectable item SHALL expose its state: `aria-pressed`,
     `aria-expanded`, `aria-selected`, `aria-current` or `aria-disabled`. A disabled-looking
     control SHALL also be inoperable.

R18. Every form field SHALL have a visible label associated in code. A placeholder alone is not a
     label.

R19. THE admin DataTable SHALL use native table semantics, with no `role="grid"`. The header names
     SHALL be the column names, sort state SHALL be shown with `aria-sort`, and every `id` SHALL be
     unique in the DOM at every viewport width.

R20. Each page SHALL have exactly one `<h1>` and one `main` landmark, with no skipped heading
     levels. Step titles and section titles ("Translation", "Sentence") SHALL be headings, and
     paradigm and data tables SHALL have header cells with `scope`.

### Status messages and errors (SC 4.1.3, 3.3.1, 3.3.3)
R21. WHEN any of the following completes THE app SHALL announce its result through one persistent
     live region per app, without moving focus: translation, examples, word info, copy, export, a
     backend alert, a search result count, a bulk-import row, a position reorder, or a word or
     clause placement. The region is polite; errors use role `alert`.

[PROPERTY] R22. WHILE Rule Engine responses for successive edits arrive in any order THE student
     app SHALL announce only the latest request's result for each feedback kind, and SHALL make no
     more Rule Engine calls than it makes today for the same actions.

R23. IF a Rule Engine or backend request fails or returns nothing THEN THE app SHALL replace the
     pending text ("Translating…", "Looking for examples…", the spinner) with a visible, announced
     message. In particular, an admin search with no results SHALL say "No results" instead of
     spinning forever.

R24. IF an admin form submission fails validation THEN every invalid field SHALL carry
     `aria-invalid="true"` and an `aria-describedby` pointing to its message, and a cross-step
     error SHALL name the step and the field.

### Language (SC 3.1.1, 3.1.2)
[PROPERTY] R25. Every rendered German word, chip, clause token, sentence, translation source,
     example sentence, paradigm form, basket label ("Wer?", "Was?") and German-input field SHALL
     have `lang="de"` on its nearest `[lang]` ancestor. English text SHALL keep `en`. Instructor
     free text that is not a passage keeps the page language.

### Visual (SC 1.4.1, 1.4.3, 1.4.4, 1.4.10, 1.4.11, 1.4.12)
[PROPERTY] R26. Every foreground/background pair in design.md's "Colour pair table" SHALL meet
     4.5:1 for normal text, 3:1 for large text, and 3:1 for UI component boundaries and states
     (checked radio, selected filter, chip remove ×, focus ring). The table is computed from each
     app's `styles/abstracts/variables.scss`.

R27. Selection, drag-over and filter state SHALL be shown by something besides colour: a border,
     icon or text change.

R28. WHEN the viewport is 320 CSS px wide THE pages SHALL need no horizontal scrolling, except data
     tables, which may scroll inside their own container. WHEN the WCAG 1.4.12 text-spacing
     overrides are applied THE content SHALL not be clipped or overlap. WHEN text is resized to
     200% nothing SHALL be lost.

### Instructions and input (SC 1.3.3, 2.5.2)
R29. Instructions SHALL not depend on shape, position or dragging alone. "Drag a word … into a
     position" becomes a hint that names both the keyboard and pointer methods, and "press the
     checkmark" names the button by its label.

R30. THE builder's mousedown activation (`ARCHITECTURE.md` §7) SHALL stay, because §7 depends on
     it. It meets 2.5.2 because the down-event only activates a slot, which can be undone; this
     rationale SHALL be recorded in the ACR.

### Invariants
[PROPERTY] R31. For any sentence, the exported `gc-export-{assignmentId}.json` SHALL be identical
     before and after this work: same keys, same `mapping` grouping, same `source`.

R32. THE student app SHALL still make no POST, PUT or DELETE, and THE work SHALL not change the
     backend API contract (`mock-backend/verify.js` and `scripts/contract.sh` pass unchanged).

R33. THE §7 builder choices (mousedown preventDefault, the index corrections, always-rendered drop
     zones, atomic `handleLockClause`) SHALL keep working. The existing unit and e2e tests SHALL
     pass with no test loosened.

### Evidence
R34. WHEN the work is done THE repo SHALL contain the following in `docs/accessibility/`:
     - an ACR per app: each of the 50 WCAG 2.1 A/AA criteria marked Supports, Partially Supports,
       Does Not Support or Not Applicable, with the evidence for each;
     - the manual test checklist and its dated results (D-5);
     - the known-exceptions list.

R35. (D-6 = B.) Both apps SHALL show an "Accessibility" link in the footer, on every page and in
     both layouts. It points to `https://accessibility.ufl.edu/`, UF's accessibility hub, which
     leads to UF's digital accessibility guidance and the ADA office's barrier report (Trevor,
     2026-12-06).

## What changes
- `apps/student/src`: builder keyboard model, focus, live region, `lang`, contrast, nav, headings.
- `apps/admin/src` (D-3): the DataTable, SearchFilter, TabList, PositionCard, modal, Alert and
  PageTemplate components, the form steps, and SCSS tokens.
- Both apps' `package.json` `eslintConfig` (jsx-a11y rules). `package-lock.json` only for the new
  e2e dev dependency, added with AGENTS.md's recipe.
- `e2e/`: `@axe-core/playwright` and `fast-check`, shared helpers in `e2e/a11y/`, and new specs
  in `e2e/tests/student/a11y/` and `e2e/tests/admin/a11y/`. The projects are bound to those
  directories by `testDir`.
- `docs/accessibility/`; AGENTS.md (Testing); both apps' ARCHITECTURE.md (the builder's keyboard
  model).

**Must not change:**
- the backend API contract, `apps/admin/mock-backend/`, `apps/api/`, `services/rule-engine/`,
  `deploy/`;
- the ECS export shape;
- the unreachable student 1.0 legacy code (ARCHITECTURE.md §9);
- react-scripts, webpack, jest, eslint or babel versions in either app.

## Out of scope
- **ECS (Event Cruncher Stylus).** It is a separate app and outside this repo. If UF serves it
  publicly, it falls under the same rule and needs its own audit and spec.
- WCAG 2.2-only criteria (2.4.11, 2.5.7, 2.5.8, 3.3.7, 3.3.8 and others) and AAA. These are not
  required. Where meeting 2.2 is free we do it (2 px focus rings), but nothing is tested against it.
- The unreachable 1.0 legacy components. They don't render. If any is revived, it needs its own
  audit.
- The production-only right-click block (`apps/student/src/components/MainContainer/index.js:10-13`).
  It is not a WCAG 2.1 failure, and its purpose is unknown (possibly to discourage browser
  translation). It is left alone; see design.md, "Notes".
- The text DeepL and Claude Haiku generate. Its presentation (language, live region, contrast) is
  in scope; its wording is not.
- Running the browser suite in GitHub Actions. That is an existing gap (browser-e2e "Out of
  scope"); the a11y specs run with `agent-verify e2e`.
- Legal review. The legal reading here (scope, dates, exceptions) is ours, not counsel's.

## Milestones
D-4: everything must be finished by 2027-01-03, so M4 carries that date. Trevor gave no dates for
M1-M3. M5 is the legal compliance date under the DOJ's 2026 interim final rule, and it is the
backstop, not the target.

**Schedule risk.** The schedule is 4 weeks, over the winter holidays. The audit-based estimate is
19-30 dev days of code plus 3-5 days of audit and reports (D-4's brief), and T5, T6, T7 and T18 must run in
sequence. T15 needs Trevor at a Windows or Mac machine with screen readers. Re-check after M1:
T2's axe run gives the real baseline.

| id | milestone | target |
|---|---|---|
| M1 | A11y gate live: axe specs over the full page-state inventory run in `agent-verify e2e` (T1-T2) | none |
| M2 | Student app passes the gate, keyboard-complete builder, a11y lint as errors (T3-T9, T18) | none |
| M3 | Admin app passes the gate, a11y lint as errors (T10-T14, T19) | none |
| M4 | Manual audit done, ACRs published, conformance claimable (T15-T17) | 2027-01-03 |
| M5 | Title II compliance date for large public entities (legal) | 2027-04-26 |
