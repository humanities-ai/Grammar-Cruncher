# Campaign: Grammar Cruncher meets WCAG 2.1 AA (ADA Title II) by 2027-01-03

<!-- Written with the user by /moab plan, then approved by them: moab approve title-ii-ada. Moab reads the headings and
     the bullet labels below, so keep them; everything else is prose for people. Exit criteria are one line each,
     because moab records each indented bullet line as one criterion. -->

## Goal
Both apps meet WCAG 2.1 Level AA, the standard UF requires of its websites and apps by 2027-04-26.
- Students can build a sentence by keyboard alone.
- Every page state passes the automated accessibility checks.
- Trevor's manual audit has been done, and a conformance report (ACR) for each app is in the repo.

All of it is finished by 2027-01-03 (D-4). The spec is `docs/specs/title-ii-ada/`, approved
2026-12-06. Decisions D-1 to D-8 are answered; the task plan is in `plan.md`.

## Definition of done
- `agent-verify full` and `agent-verify e2e` pass on `feature-gc-2.0-ui` with every stage merged.
- `e2e/a11y/pending.ts` holds no entries, so every page state in the inventory has zero axe
  violations with tags `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa` (R2), and each app's
  `structure.spec.ts` (landmarks, headings, skip link: plan.md C11) passes.
- `kit-status title-ii-ada --line` shows every task done (29 after D-47 A).
- `docs/accessibility/acr-student.md` and `docs/accessibility/acr-admin.md` each list all 50
  WCAG 2.1 A/AA criteria, with no "Does Not Support" row.
- A dated `docs/accessibility/manual-results-<date>.md` exists (Claude's automated cells plus Trevor's NVDA +
  Chrome, Windows high contrast and colour sign-off; D-45 A) and has no open failure.
- Both apps' footers link "Accessibility" to `https://accessibility.ufl.edu/` (R35, checked in the
  axe specs).

## Scope limits
- Never touch the backend API contract, `apps/admin/mock-backend/`, `apps/api/`,
  `services/rule-engine/` or `deploy/`.
- Never change the ECS export shape (`gc-export-*.json`) or the assignment `mapping` defaults.
- Never touch the unreachable student 1.0 legacy code (`apps/student/ARCHITECTURE.md` §9), except
  the lint `overrides` entry that T9 adds.
- Never move react-scripts, webpack, jest, eslint or babel versions in either app, and never
  regenerate `package-lock.json`. New e2e dev dependencies go in only by AGENTS.md's recipe, in S1:
  `@axe-core/playwright` 4.13.0 and `fast-check` 4.10.2, plus the unused `playwright-core` peer
  entry the first brings (D-7).
- Never edit `apps/admin/styleguide/` (vendored); its rebuild is a step for Trevor.
- Never "simplify" the `ConstructSentence.jsx` choices in `apps/student/ARCHITECTURE.md` §7.
- Never add Rule Engine calls, backend writes from the student app, deploys, pushes or PRs.

## Budget
- Days: 28
- Hours a night: 8

No USD cap, a night or in total (Trevor, 2026-12-06). The USD lines are left out on purpose.

## Options
- UNATTENDED_NIGHTS: 1

## Stages
<!-- 14 stages after D-8 (Trevor, 2026-12-07) split T7 into T7 + T18 and T13 into T13 + T19. Unit tests are
     `npm run test:ci -w <app>` (plain `npm test` is watch mode). Every a11y spec puts "a11y" in its title. -->

### S1: The gate
- Covers: title-ii-ada: T1 T2
- Depends on: none
- Exit criteria:
  - `ls node_modules` at the repo root lists only workspace links, and `e2e/package.json` declares `@axe-core/playwright` 4.13.0 and `fast-check` 4.10.2.
  - Every a11y spec title contains "a11y", and `npm run test:e2e -- -g a11y` passes: each inventory state fails exactly the rule IDs recorded for it in `e2e/a11y/pending.ts` (D-1), and unlisted states have zero violations.
  - `agent-verify e2e` passes.
  - The journal records the baseline size (states and rule IDs pending) for the S2 course check.

### S1R: The gate, again (S1 parked on the test guard)
<!-- S1 ran on 2026-12-07 and parked: the kit's test guard locked e2e/package.json (D-9). Moab keeps a stage that
     ran, so this one redoes T1 and T2 after D-9 A narrowed the guard; S2 and S8 build on it instead of S1. -->
- Covers: title-ii-ada: T1 T2
- Depends on: none
- Exit criteria:
  - `ls node_modules` at the repo root lists only workspace links, and `e2e/package.json` declares `@axe-core/playwright` 4.13.0 and `fast-check` 4.10.2.
  - Every a11y spec title contains "a11y", and `npm run test:e2e -- -g a11y` passes: each inventory state fails exactly the rule IDs recorded for it in `e2e/a11y/pending.ts` (D-1), and unlisted states have zero violations.
  - `agent-verify e2e` passes.
  - The journal records the baseline size (states and rule IDs pending) for the S2 course check.

### S2: Student shell and colours
- Covers: title-ii-ada: T3 T4
- Depends on: S1R
- Exit criteria:
  - `npm run test:ci -w gc-student` passes, including `announcer.test.js` and `contrast.test.js`.
  - `npm run test:e2e -- --project=student` passes, including the skip link, route-focus and NotFound specs.
  - `pending.ts` has no entries for the states T3 and T4 fixed.

### S3: Keyboard word placement
- Covers: title-ii-ada: T5
- Depends on: S2
- Exit criteria:
  - The R5 property test for word operations (keyboard path equals pointer path, on the page and in the exported JSON) and the R31 export golden pass in `npm run test:e2e -- --project=student`.
  - All existing student unit and e2e tests pass unchanged (R33).
  - The stage's review notes compare the diff against `apps/student/ARCHITECTURE.md` §7, item by item.

### S4: Keyboard clauses, chips and tokens
- Covers: title-ii-ada: T6
- Depends on: S3
- Exit criteria:
  - `keyboard-builder.spec.ts` covers clause and chip operations, and passes, including the clause-moving inventory state with zero violations.
  - All existing student unit and e2e tests pass unchanged.

### S5: Builder focus, structure and language
- Covers: title-ii-ada: T7
- Depends on: S4
- Exit criteria:
  - The builder rows of `focus-builder.spec.ts` (including the D-13 Escape row) and `lang.spec.ts` (R25 property) pass.
  - `npm run test:e2e -- --project=student` and `agent-verify fast` pass.

<!-- D-18 A (Trevor, 2026-12-07; filed 2026-12-08): the old S8 (T10 T11) folds into S6 and the old S9 (T12) into S7,
     so each night carries one student task chain and the next admin tasks. Hawthorne runs tasks one
     at a time, so a paired night is serial: student and admin files are disjoint, and a parked task
     on one side doesn't stop the other. S8 and S9 are retired; later stages keep their ids. -->

### S6: Builder announcements, admin colours and data table
- Covers: title-ii-ada: T18 T10 T11
- Depends on: S5
- Exit criteria:
  - `announce.spec.ts` (R21, R23, and the R22 property with routed, reordered responses) passes.
  - The token-edit row of `focus-builder.spec.ts` (D-17) passes.
  - `pending.ts` has no builder states left, and `agent-verify fast` passes.
  - `npm run test:ci -w gc-admin` passes, including `contrast.test.js`.
  - `datatable.spec.ts` (native table, `aria-sort`, item-specific names, unique ids at 1280 and 320 px) and `npm run test:e2e -- --project=admin` pass.
  - The hand-off names the `styleguide/` rebuild as a step for Trevor.

### S7: Student pages and lint gate (M2), admin filters, tabs, modals and positions
- Covers: title-ii-ada: T8 T9 T12
- Depends on: S6
- Exit criteria:
  - `pending.ts` has no student entries, and the student `structure.spec.ts` passes.
  - `npm run lint -w gc-student` passes with the jsx-a11y rule set as errors.
  - The admin `focus.spec.ts` (modal trap and Escape, TabList arrows, reorder and filter focus) passes.
  - `agent-verify full` and `agent-verify e2e` pass.

### S10: Admin shell and live region
- Covers: title-ii-ada: T13
- Depends on: S7
- Exit criteria:
  - `announce.spec.ts` (an alert after a save and redirect is announced) and the route and step-focus specs pass.
  - `agent-verify e2e` passes, including the cross-app flow and `scripts/contract.sh`.

### S11: Admin form fields
- Covers: title-ii-ada: T19
- Depends on: S10
- Exit criteria:
  - `forms.spec.ts` (R24: `aria-invalid`, `aria-describedby`, a cross-step message naming the step) passes.
  - `npm run test:e2e -- --project=admin` and `agent-verify fast` pass.

### S12: Admin lint gate and footer link (M3)
- Covers: title-ii-ada: T14 T17
- Depends on: S7, S11
- Exit criteria:
  - `pending.ts` is empty, and the admin `structure.spec.ts` passes.
  - `npm run lint -w gc-admin` passes with the jsx-a11y rule set as errors.
  - Both apps' a11y specs assert a footer link named "Accessibility" with `href="https://accessibility.ufl.edu/"`, and they pass.
  - `agent-verify full` and `agent-verify e2e` pass.

### S13: Admin follow-ups
<!-- Re-planned at the 2026-12-09 check-in (D-36 B): S11's follow-ups (D-34 C, D-35 B) and the Article/Noun view
     bugs joined T20, and T15 moved to its own night, S14. The old S14 is now S15.
     S13 ran T20 and T21; T22 parked on D-41 and T23 behind it, so both moved to S14 (D-42 A). -->
- Covers: title-ii-ada: T20 T21 T22 T23
- Depends on: S12
- Exit criteria:
  - `followups.spec.ts` (F5's 404 journey announced exactly once, the F1 pin, AutoComplete Escape) passes (D-31 A).
  - `required-fields.spec.ts` (blank required fields get `aria-invalid` and a visible `aria-describedby` message, cleared once valid) passes (D-34 C).
  - `s11-followups.spec.ts` (S11 review D2, X1, X2, X3, X4, X5) and `pos-views.spec.ts` (Article view renders, Noun case cells keep the article) pass (D-35 B, D-36 B).
  - `npm run test:e2e -- --project=admin` and `agent-verify fast` pass.

### S14: Admin follow-ups (rest), unknown admin sub-paths and the manual audit checklist
<!-- Re-planned at the 2026-12-09 S12 check-in (D-39 A): T24, the blank page on unknown admin sub-paths from the
     S12 journal, runs first. Re-planned again at the S13 check-in (D-42 A): S13 merged at T21, so T22 (finish
     per D-41 A: forms.spec.ts:776 moves to the alert region, then 81f92f4 + b588cd1 merge) and T23 run first,
     and S13's exit criterion 3 moves here. -->
- Covers: title-ii-ada: T22 T23 T24 T15
- Depends on: S13
- Exit criteria:
  - `s11-followups.spec.ts` (S11 review D2, X1, X2, X3, X4, X5), `pos-views.spec.ts` (Article view renders, Noun case cells keep the article) and `forms.spec.ts` (failed bulk-add lookup in the alert region, D-41 A) pass, and `npm run test:e2e -- --project=admin` passes (D-35 B, D-36 B, D-42 A).
  - `e2e/tests/admin/routes.spec.ts` passes: unknown sub-paths under each admin section render NotFound with one `main`, one `contentinfo` and the Accessibility link, and known routes still render (D-39 A).
  - The new unknown-sub-path inventory state passes axe, `structure.spec.ts`, `footer.spec.ts` and `visual.spec.ts` with no `pending.ts` entry, and `agent-verify fast` passes.
  - `docs/accessibility/manual-checklist.md` exists and covers every inventory state by keyboard, NVDA with Firefox and Chrome, VoiceOver with Safari on macOS and iOS, 200% and 400% zoom, text spacing, Windows high contrast, and colour sign-off.
  - The hand-off asks Trevor to run the checklist during the day and commit `manual-results-<date>.md` before S15 (superseded by D-45 A: S15 is now Claude's pass).

### S15: Claude's automated checklist pass (D-45 A)
<!-- Re-planned on 2026-12-28 (D-45 A, superseding D-5 A): Trevor lacks most of the AT devices, so Claude fills the
     cells headless Chromium can check, and Trevor adds NVDA + Chrome, real Windows high contrast and C1-C9 by day.
     The old S15 (ACRs) is now S16. -->
- Covers: title-ii-ada: T25
- Depends on: S14
- Exit criteria:
  - `docs/accessibility/manual-results-<date>.md` exists with a row for every inventory state in `manual-checklist.md` (72), and each row's Kbd, 200%, 400% and Spacing cells hold P, F or N/A marked "automated, headless Chromium", and its WHC cell holds P or F marked "emulated forced colours"; the NVDA, VoiceOver cells are left blank for Trevor or marked "not tested" (D-45 A).
  - Rows M2, M3, M4, M8 (a) and (b), M10 and M11 are filled with the method noted; C1-C9 carry Claude's notes and screenshot names, with the sign-off cells left for Trevor.
  - Every F names its state, the steps and the evidence (a screenshot or recorded focus order), and the hand-off lists the Fs as candidate fix tasks; no file under `apps/` and no existing file under `e2e/tests/` or `e2e/a11y/` changes.
  - `agent-verify fast` passes, and the pass's own run (`e2e/manual-auto/`) is not part of `npm run test:e2e`.
  - The hand-off asks Trevor to add NVDA + Chrome, WHC on Windows and C1-C9 (VoiceOver on the Mac if time allows) to the same results file before S16.

### S16: Fixes from Claude's checklist pass (D-47 A)
<!-- Re-planned on 2026-12-28 (D-47 A): the old S16 is split, so the failures T25 found run tonight while Trevor
     adds his cells by day. The fourth candidate fix ("Filters" named "Filter menu", T29) edits five locked specs,
     so it runs by day with Trevor's test-edit override, before S17. The old S16 (ACRs) is now S17. -->
- Covers: title-ii-ada: T26 T27 T28
- Depends on: S15
- Exit criteria:
  - On `admin/assignments-add-step-5-published`, the calendar days, both date inputs and the month buttons draw a focus outline or box-shadow, and the date inputs are named "Start Date" and "End Date"; the new `e2e/tests/admin/a11y/datepicker.spec.ts` proves both (T26).
  - Under emulated forced colours, each selected, checked, current or unavailable state in candidate fix 4 of `manual-results-2026-12-28.md` differs from its plain state in a property forced colours keep; the new `forced-colors.spec.ts` in each app proves it (T27, T28).
  - The T25 recorder, rerun on the states of candidate fixes 1, 3 and 4, records none of those failures; the hand-off lists any it still records.
  - `agent-verify fast` and `npm run test:e2e` pass, `e2e/a11y/pending.ts` gains no entry, and no existing spec file changes.

### S17: Remaining audit fixes and conformance reports (M4)
- Covers: title-ii-ada: T16
- Depends on: S16
- Exit criteria:
  - T29 merged by day before S17 (D-47 A), and every failure in `manual-results-<date>.md` (Claude's cells and Trevor's) is fixed or listed as a known exception in the ACR (fix tasks for Trevor's cells are added to tasks.md at the check-in before S17, as a re-plan), and every column D-45 A leaves untested (NVDA with Firefox, VoiceOver on iOS, M9, voice control, and VoiceOver on macOS unless Trevor ran it) is listed in the ACR as not tested.
  - `docs/accessibility/acr-student.md` and `acr-admin.md` list all 50 criteria with evidence.
  - `agent-verify full` and `agent-verify e2e` pass, and `kit-status title-ii-ada --check` is clean.

## Risks
| risk | likelihood | impact | mitigation |
|---|---|---|---|
| axe's WCAG-tagged rules catch little (the planner's probe over 40 states found 2 failing rules), so a green gate overstates conformance | high | high | `structure.spec.ts` per app for the best-practice rules (plan.md C11), per-requirement specs (focus, keyboard, lang, announce, forms), and Trevor's manual audit (S14) carry the evidence. The ACR cites them, not axe alone. |
| The builder refactor (S3-S6) breaks the §7 index corrections in `handleSlotActivate` and `handleTokenEdit` | medium | high | Those two paths stay untouched (plan.md C1); the R5 property test compares keyboard and pointer; existing tests stay unchanged; one builder task a night. |
| A stage doesn't finish in 8h (CRA compiles, about 104 s of `npm ci` per worktree, serial e2e on fixed ports) | medium | medium | Re-run it the next night, as a new stage if it already ran (Moab keeps a stage that ran; S1R redoes S1). 13 stages in 28 days (15 before D-18 retired S8 and S9) leaves about 13 nights of slack. |
| Holiday mornings without a check-in stall the chain (UNATTENDED_NIGHTS 1) | high | medium | Slack covers about a week of missed mornings. Since D-18, admin work rides in the student nights (S6, S7), so a held-up stage holds both; a parked task on one side doesn't stop the other inside a night. |
| A paired night (S6, S7: three tasks, about two L-sized) runs out of its 8h | medium | low | Tasks run one at a time; S4's L task took 2.2h. Unfinished tasks go into a new stage the next night (as S1R did for S1). If a paired night overruns twice, return to one chain a night (re-plan). |
| Trevor's manual audit (between S14 and S15) slips past Jan 3 | medium | high | S14 ends about Dec 21 if no more nights are lost, or Dec 31 with a week lost. Book the screen-reader time now. Happened: no results by Dec 28; D-45 A moves the automatable half to Claude (S15) and cuts Trevor's part to NVDA + Chrome, WHC and C1-C9 before S17 (D-47 A: S16 fixes what Claude found meanwhile). |
| A new jsx-a11y rule turns student lint or CI red | low | medium | Rules switch on only in T9 and T14, after their violations are fixed (22 student, 18 admin today). |
| Lockfile change hoists packages and breaks the admin build (S1) | low | high | AGENTS.md recipe, tried on a scratch copy by the planner (5 entries, all under `e2e/`); S1's exit criterion checks `ls node_modules`. |

## Rollback
- Each stage is one reviewed merge into `feature-gc-2.0-ui`. Revert the merges in reverse stage
  order (S17 first) with `git revert -m 1 <merge>`.
- Nothing is deployed, migrated or configured outside the repo, so there is no data or config to
  restore.
- Reverting S1 also removes the e2e dev dependencies from `package-lock.json`. Revert it last and
  check `ls node_modules` afterwards.

## Delegation
### May decide
- Inside the spec and reversible: naming, file layout and test structure inside the files a task
  owns.
- The text of announcements, hints and accessible names, as long as each name contains its visible
  label (R16).
- Exact replacement colours that keep the ratios in design.md's colour pair table.
- Splitting a task's tests across spec files.
- Adding inventory states the spec or plan.md implies.

### Must park
- Anything a scope limit touches.
- Any new dependency, or any dependency version change beyond S1's (D-7).
- A change to the backend API, the ECS export, Rule Engine calls or the student read-only rule.
- Any "simplification" of §7 builder behaviour, or any change to `handleSlotActivate` and
  `handleTokenEdit` index handling.
- Disabling an axe rule, adding an "Allowed exclusion", loosening or skipping any test, or adding a
  rule ID to `pending.ts` after S1.
- A visual change beyond the colour pair table, such as layout or brand colours.
- Anything the spec or plan.md doesn't cover, and anything not reversible.

## Decisions up front
None open.
- D-1 to D-6 were decided by Trevor on 2026-12-06 (`decisions.md`). D-6's footer target is
  `https://accessibility.ufl.edu/`, chosen by Trevor on 2026-12-06.
- D-7 (accept the `playwright-core` peer entry) and D-8 (split into 14 stages) were decided by
  Trevor on 2026-12-07 at the planner's questions.
- D-9 (narrow the test guard so the e2e harness stays editable) was decided by Trevor on 2026-12-08,
  after S1 parked on it; S1R redoes S1.
