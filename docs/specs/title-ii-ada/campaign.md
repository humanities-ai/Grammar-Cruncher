# Campaign: Grammar Cruncher meets WCAG 2.1 AA (ADA Title II) by 2027-01-03

<!-- Written with the user by /moab plan, then approved by them: moab approve title-ii-ada. Moab reads the headings and
     the bullet labels below, so keep them; everything else is prose for people. Exit criteria are one line each,
     because moab records each indented bullet line as one criterion. -->

## Goal
Both apps meet WCAG 2.1 Level AA, the standard UF requires of its websites and apps by 2027-04-26.
- Students can build a sentence by keyboard alone.
- Every page state passes the automated accessibility check.
- Trevor's manual audit has been done, and a conformance report (ACR) for each app is in the repo.

All of it is finished by 2027-01-03 (D-4). The spec is `docs/specs/title-ii-ada/`, approved
2026-12-06, with decisions D-1 to D-6 answered.

## Definition of done
- `agent-verify full` and `agent-verify e2e` pass on `feature-gc-2.0-ui` with every stage merged.
- `e2e/a11y/pending.ts` holds no entries, so every page state in the inventory has zero axe
  violations with tags `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa` (R2).
- `kit-status title-ii-ada --line` shows 17/17 tasks done.
- `docs/accessibility/acr-student.md` and `docs/accessibility/acr-admin.md` each list all 50
  WCAG 2.1 A/AA criteria, with no "Does Not Support" row.
- A dated `docs/accessibility/manual-results-<date>.md` from Trevor exists and has no open failure.
- Both apps' footers link "Accessibility" to `https://accessibility.ufl.edu/` (R35, checked in the
  axe specs).

## Scope limits
- Never touch the backend API contract, `apps/admin/mock-backend/`, `apps/api/`,
  `services/rule-engine/` or `deploy/`.
- Never change the ECS export shape (`gc-export-*.json`) or the assignment `mapping` defaults.
- Never touch the unreachable student 1.0 legacy code (`apps/student/ARCHITECTURE.md` §9), except
  the lint `overrides` entry that T9 adds.
- Never move react-scripts, webpack, jest, eslint or babel versions in either app, and never
  regenerate `package-lock.json`. New e2e dev dependencies go in only by AGENTS.md's recipe, in S1.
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

### S1: The gate
- Covers: title-ii-ada: T1 T2
- Depends on: none
- Exit criteria:
  - `ls node_modules` at the repo root lists only workspace links, and `e2e/package.json` declares `@axe-core/playwright` and `fast-check`.
  - `npm run test:e2e -- -g a11y` passes: every inventory state fails exactly the rule IDs recorded for it in `e2e/a11y/pending.ts` (D-1), and unlisted states have zero violations.
  - `agent-verify e2e` passes.
  - The journal records the baseline size (states and rule IDs pending) for the S2 course check.

### S2: Student shell and colours
- Covers: title-ii-ada: T3 T4
- Depends on: S1
- Exit criteria:
  - `npm test -w gc-student` passes, including `announcer.test.js` and the `contrast.test.js` property test.
  - `npm run test:e2e -- --project=student` passes, including the skip link and route-focus specs.
  - `pending.ts` has fewer student entries than at the end of S1, and none for the states T3 and T4 fixed.

### S3: Keyboard word placement
- Covers: title-ii-ada: T5
- Depends on: S2
- Exit criteria:
  - The R5 property test for word operations (keyboard path equals pointer path) and the R31 export golden pass in `npm run test:e2e -- --project=student`.
  - All existing student unit and e2e tests pass unchanged (R33).
  - The stage's review notes compare the diff against `apps/student/ARCHITECTURE.md` §7, item by item.

### S4: Keyboard clauses, chips and tokens
- Covers: title-ii-ada: T6
- Depends on: S3
- Exit criteria:
  - `keyboard-builder.spec.ts` covers clause and chip operations, and passes.
  - All existing student unit and e2e tests pass unchanged.

### S5: Builder focus, announcements and language
- Covers: title-ii-ada: T7
- Depends on: S4
- Exit criteria:
  - `focus.spec.ts`, `announce.spec.ts` (R22 property) and `lang.spec.ts` (R25 property) pass.
  - `pending.ts` has no builder states left, and `agent-verify fast` passes.

### S6: Student pages and lint gate (M2)
- Covers: title-ii-ada: T8 T9
- Depends on: S5
- Exit criteria:
  - `pending.ts` has no student entries.
  - `npm run lint -w gc-student` passes with the jsx-a11y rule set as errors.
  - `agent-verify full` and `agent-verify e2e` pass.

### S7: Admin colours and data table
- Covers: title-ii-ada: T10 T11
- Depends on: S1
- Exit criteria:
  - `npm test -w gc-admin` passes, including `contrast.test.js`.
  - `npm run test:e2e -- --project=admin` passes, and no DataTable list page has a pending entry for `aria-*`, `duplicate-id*` or `th-has-data-cells` rules.
  - The hand-off names the `styleguide/` rebuild as a step for Trevor.

### S8: Admin filters, tabs, modals and positions
- Covers: title-ii-ada: T12
- Depends on: S7
- Exit criteria:
  - The admin `focus.spec.ts` (modal trap and Escape, TabList arrows, reorder and filter focus) passes.
  - `npm run test:e2e -- --project=admin` passes.

### S9: Admin shell and forms
- Covers: title-ii-ada: T13
- Depends on: S8
- Exit criteria:
  - `announce.spec.ts` (an alert after a save and redirect is announced), the step-focus spec and `forms.spec.ts` (R24) pass.
  - `agent-verify e2e` passes, including the cross-app flow and `scripts/contract.sh`.

### S10: Admin lint gate and footer link (M3)
- Covers: title-ii-ada: T14 T17
- Depends on: S6, S9
- Exit criteria:
  - `pending.ts` is empty.
  - `npm run lint -w gc-admin` passes with the jsx-a11y rule set as errors.
  - Both apps' axe specs assert a footer link named "Accessibility" with `href="https://accessibility.ufl.edu/"`, and they pass.
  - `agent-verify full` and `agent-verify e2e` pass.

### S11: Manual audit checklist
- Covers: title-ii-ada: T15
- Depends on: S10
- Exit criteria:
  - `docs/accessibility/manual-checklist.md` exists and covers every inventory state by keyboard, NVDA with Firefox and Chrome, VoiceOver with Safari on macOS and iOS, 200% and 400% zoom, text spacing, Windows high contrast, and colour sign-off.
  - The hand-off asks Trevor to run the checklist during the day and commit `manual-results-<date>.md` before S12.

### S12: Audit fixes and conformance reports (M4)
- Covers: title-ii-ada: T16
- Depends on: S11
- Exit criteria:
  - Every failure in Trevor's `manual-results-<date>.md` is fixed or listed as a known exception in the ACR (fix tasks are added to tasks.md at the check-in before S12, as a re-plan).
  - `docs/accessibility/acr-student.md` and `acr-admin.md` list all 50 criteria with evidence.
  - `agent-verify full` and `agent-verify e2e` pass, and `kit-status title-ii-ada --check` is clean.

## Risks
| risk | likelihood | impact | mitigation |
|---|---|---|---|
| S1's real baseline is much larger than the static audit suggested | medium | high | The S2 course check compares it with the plan. Split stages, or cut scope by decision brief, the morning after S1. |
| The builder refactor (S3-S5) breaks §7 index corrections | medium | high | The R5 property test compares keyboard and pointer paths; existing tests stay unchanged; S3 runs alone, one task a night. |
| A builder stage doesn't finish in 8h on the 2-core box (slow CRA compile and e2e) | medium | medium | Re-run the stage the next night. 12 stages in 28 days leaves about 14 nights of slack. |
| Holiday mornings without a check-in stall the chain (UNATTENDED_NIGHTS 1) | high | medium | Slack covers about a week of missed mornings. S7 depends only on S1, so admin work can run if a student stage is held up. |
| Trevor's manual audit (between S11 and S12) slips past Jan 3 | medium | high | S11 lands by about Dec 28 if no night is lost. Book the screen-reader time now. |
| A new jsx-a11y rule turns student lint or CI red | low | medium | Rules switch on only in T9 and T14, after their violations are fixed. |
| Lockfile change hoists packages and breaks the admin build (S1) | low | high | AGENTS.md recipe; S1's exit criterion checks `ls node_modules`. |

## Rollback
- Each stage is one reviewed merge into `feature-gc-2.0-ui`. Revert the merges in reverse stage
  order (S12 first) with `git revert -m 1 <merge>`.
- Nothing is deployed, migrated or configured outside the repo, so there is no data or config to
  restore.
- Reverting S1 also removes the two e2e dev dependencies from `package-lock.json`. Revert it last
  and check `ls node_modules` afterwards.

## Delegation
### May decide
- Inside the spec and reversible: naming, file layout and test structure inside the files a task
  owns.
- The text of announcements, hints and accessible names, as long as each name contains its visible
  label (R16).
- Exact replacement colours that keep the ratios in design.md's colour pair table.
- Which jsx-a11y rule to drop from the design.md list only when it doesn't exist in that app's
  locked plugin version, recorded in design.md.
- Splitting a task's tests across spec files.
- Adding inventory states the spec implies.

### Must park
- Anything a scope limit touches.
- Any new dependency, or any dependency version change beyond S1's two e2e dev dependencies.
- A change to the backend API, the ECS export, Rule Engine calls or the student read-only rule.
- Any "simplification" of §7 builder behaviour.
- Disabling an axe rule, adding an "Allowed exclusion", loosening or skipping any test, or adding a
  rule ID to `pending.ts` after S1.
- A visual change beyond the colour pair table, such as layout or brand colours.
- Anything the spec doesn't cover, and anything not reversible.

## Decisions up front
None open. D-1 to D-6 were decided by Trevor on 2026-12-06 (`decisions.md`). D-6's footer target
is `https://accessibility.ufl.edu/`, UF's accessibility hub, chosen by Trevor on 2026-12-06 over
the ADA office's report form.
