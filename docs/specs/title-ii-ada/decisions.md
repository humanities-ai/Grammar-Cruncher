# Decisions — title-ii-ada

Every question put to the user, and their answer. Managed by `kit-status decision`; answer with `/decide title-ii-ada`.

### D-1: May the a11y gate mark not-yet-fixed page states as expected failures (`test.fail()`) until their fix lands?            [blocks: T2]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-06 by spec · **Decided:** 2026-12-06
**Answer (user):** Rule baseline (a refinement of A, recommended in /decide after the brief was found to overstate A): each pending page state in `e2e/a11y/pending.ts` lists the axe rule IDs it fails today, and the check asserts the state fails exactly those rules. A new rule failing on a pending state fails the run, and a listed rule that now passes fails the run until it is removed from the baseline, so the list only shrinks. It must be empty before the ACR (T16). Instead of whole-state `test.fail()` markers.
**Unblocked:** T2
**Why it matters now:** T2 builds the gate first. CORE-RULES forbids skipping or loosening a test without you, and an expected-failure marker comes close to that.
**Context:**
- design.md "Approach" item 1: the full page-state inventory is written up front.
- Most states fail today. This is a guess from the audit's ~45 findings.
- With Playwright `test.fail()`, a marked state that starts passing **fails** the run, so the list can only shrink.
- T16 requires `pending.ts` to be empty before the ACR.

**Options:**
  A. Expected-failure markers in `e2e/a11y/pending.ts`. The remaining work is visible and measured from day one, and nothing can pass silently. Red-but-tolerated entries exist until M4.
  B. No markers. Each task adds axe tests only for the states it fixes. No tolerated failures, but no up-front measure of what's left, and a state nobody adds is never checked.
  (C. defer: T2 waits.)

**Recommendation:** A because a marker can't hide a regression or a fix, and the inventory is complete from the start. Confidence: medium.
  What would change it: a rule of yours against any expected-failure marker. If it turns out wrong: delete the `pending.ts` entries and their states (switch to B) in minutes.
**Timeline impact:** none for either option.

### D-2: How should a keyboard user place words and clauses in the student sentence builder?            [blocks: T5, T6]  [reversible: costly]
**Status:** decided · **Raised:** 2026-12-06 by spec · **Decided:** 2026-12-06
**Answer (user):** A: select, then place. Each position gets an always-present "Place <word> in position N" button, locked clauses get a "Move" mode, sharing one code path with drop (design.md "Builder keyboard model").
**Unblocked:** T5, T6
**Why it matters now:** This is the only blocker in the audit: today keyboard and screen-reader students cannot complete an assignment. Changing the model after T5 means redoing the property tests and the focus table.
**Context:**
- Clicking a word already selects it, and drag start calls the same `selectWord` (`ConstructSentence.jsx:181, 807`).
- Positions accept only drops (`:1320-1326`).
- `apps/student/ARCHITECTURE.md` §7 forbids simplifying the mousedown and index-correction logic.
- The unreachable 1.0 `accessibilityPlugin.js` did keyboard dragging on Muuri, which 2.0 dropped.

**Options:**
  A. Select, then place. Each position gets an always-present "Place *Hund* in position 2" button, and clauses get a "Move" mode. Reuses selection, shares one code path with drop, and also allows tap-to-place on touch screens, where HTML5 drag doesn't work. Adds a visible button per position. About 3-5 days.
  B. A per-word "Add to…" menu listing the positions. Slots are unchanged, but there are dozens of menus and more Tab stops, and clauses still need a mode. Similar effort.
  C. Revive `accessibilityPlugin.js`. Needs Muuri back and conflicts with HTML5 drag. Highest risk.

**Recommendation:** A because it reuses existing selection and keeps one placement path. Confidence: high.
  What would change it: a design rule against visible place buttons (then B). If it turns out wrong: the R5 property tests show it, and the swap stays inside T5-T6.
**Timeline impact:** A and B are similar. C adds about a week (a guess).

### D-3: Must the instructor app (`apps/admin`) also meet WCAG 2.1 AA, or only the student app?            [blocks: T10-T14, M3]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-06 by spec · **Decided:** 2026-12-06
**Answer (user):** A: both apps, student first. The admin tasks (T10-T14, M3) follow the student milestone (M2).
**Unblocked:** T10-T14, M3
**Why it matters now:** Admin is 5 of 17 tasks, about a third of the effort (an estimate). Leaving it out saves that time. If admin is legally in scope, a complaint about it after 2027-04-26 is an exposure.
**Context:**
- The 2024 rule covers web content a public entity "provides or makes available" and does not exempt staff tools. That is our reading, not counsel's: confirm with UF's ADA office.
- TAs who use admin may themselves be students.
- Admin audit (design.md "Audit baseline"): no blockers, about 13 major findings, mostly in `src/components/`. Text contrast and form grouping already pass.

**Options:**
  A. Both apps, student first. All of T1-T17; admin adds about 6-10 dev days (estimated from the audit).
  B. Student only now; admin in a later spec. M3 is dropped and the ACR covers the student app only. An instructor or TA who uses assistive tech stays blocked in places.
  (C. defer: default A, with the admin tasks queued after M2.)

**Recommendation:** A because the rule has no staff-tool exemption and admin's fixes sit mostly in shared components. Confidence: medium.
  What would change it: UF's ADA office saying instructor tools are handled by individual Title I accommodation. If it turns out wrong: the admin work was done early, not wasted.
**Timeline impact:** A: M3 lands about 2 weeks after M2 (estimate). B: none now; admin work moves to a later spec.

### D-4: What target dates should M1-M4 have, given the legal date M5 is 2027-04-26?            [blocks: none (forecasting only)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-06 by spec · **Decided:** 2026-12-06
**Answer (user):** Must be completely finished by 2027-01-03
**Unblocked:** none (forecasting only)
**Why it matters now:** M5 is fixed by the DOJ's 2026 interim final rule, about 20 weeks away. Without dates on M1-M4, kit-status can't warn when the work is slipping.
**Context:**
- Effort, estimated from the two audits (inferred, not measured):
  - gate: 2-3 dev days;
  - student: 8-12 dev days;
  - admin: 6-10 dev days (D-3);
  - manual audit and ACR: 3-5 days, including fixes.
- There is no velocity history for a11y work in this repo.
- NFB is suing to undo the extension; no ruling as of 2026-10-12 (secondary sources).
- Other open work (gc-api cutover) may compete for the same weeks.

**Options:**
  A. Back-schedule from M5 with a buffer. Proposed by Claude for you to edit, not commitments: M1 2027-01-08, M2 2027-02-19, M3 2027-03-19, M4 2027-04-09.
  B. Your own dates.
  C. No dates for M1-M4 (the default). Only M5 is tracked, so there are no slippage warnings until late.

**Recommendation:** A, adjusted as you like, because a hard legal date exists and a 2.5-week buffer absorbs whatever the manual audit finds. Confidence: medium.
  What would change it: competing priorities in Q1 (then B). If it turns out wrong: dates move with `/decide`; nothing else changes.
**Timeline impact:** none directly. C hides slippage.

### D-5: Who runs the manual accessibility audit that lets us claim WCAG 2.1 AA conformance?            [blocks: T15, M4]  [reversible: yes]
**Status:** superseded · **Raised:** 2026-12-06 by spec · **Decided:** 2026-12-06 · **Superseded:** 2026-12-28 by D-45
**Answer (user):** A: Trevor runs T15's manual checklist (NVDA, VoiceOver, keyboard, zoom, text spacing, colour sign-off) before 2027-01-03; the ACR is self-attested. Chosen in /decide after D-4 set completion for 2027-01-03, which rules out booking an external audit in time.
**Unblocked:** T15, M4
**Why it matters now:** axe-style automated checks find only part of WCAG failures. An ACR claiming conformance without a manual audit isn't credible. Agents can't do the audit: this VM is headless Linux, NVDA needs Windows, and VoiceOver needs macOS or iOS. External audits have lead times.
**Context:**
- T15 writes the checklist: keyboard walkthrough, NVDA and VoiceOver scripts, zoom, text spacing, high contrast and colour sign-off.
- UF has a digital accessibility office. Whether it audits departmental apps is a guess; please confirm.

**Options:**
  A. Trevor runs T15's checklist. About 1-2 days, no cost, a self-attested ACR.
  B. UF's accessibility office or a third-party auditor. Independent and stronger evidence; lead time and cost unknown.
  C. A, then B. Trevor's pass catches most issues cheaply; the external audit comes before M5.
  (D. defer: the ACR says "automated testing only", which is not a conformance claim.)

**Recommendation:** C because independent review is what a complaint response would want, and a self-pass first makes the audit shorter. Confidence: medium.
  What would change it: no budget or lead time for an external audit (then A). If it turns out wrong: the external audit finds issues late, so book it early.
**Timeline impact:** A: M4 is about 1 week after M3. B and C: add the external lead time (unknown) before M4.

### D-6: Should both apps link to an accessibility statement with a way to report barriers?            [blocks: T17 only, can take the default]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-06 by spec · **Decided:** 2026-12-06
**Answer (user):** B: link each app's footer to UF's existing accessibility / barrier-report page. Trevor supplies the URL before T17.
**Unblocked:** T17 only, can take the default
**Why it matters now:** Only T17 depends on it, and it can wait. It's raised now so the contact information is in hand before M4.
**Context:**
- The Title II rule doesn't require a statement (our reading).
- UF may have its own policy that requires a statement or a feedback link. That's a guess.
- Neither app has a footer link of this kind today. Admin routes must stay `/admin`-prefixed.

**Options:**
  A. Our own "Accessibility" page in each app, linked from the footer. It holds the conformance statement and a contact you supply (an email or form URL). About half a day.
  B. Link the footer to an existing UF accessibility or barrier-report page instead. One link per footer, kept current by UF.
  (C. defer, the default: nothing now; it can be added later at no extra cost.)

**Recommendation:** B if UF has a central barrier-reporting page, else A. Confidence: low.
  What would change it: UF requiring an app-specific statement (then A). If it turns out wrong: swapping between A and B is a link change.
**Timeline impact:** none for any option.

### D-7: May T1's lockfile carry the `playwright-core` peer that `@axe-core/playwright` pulls in?            [blocks: T1 (S1)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-07 by planner · **Decided:** 2026-12-07
**Answer (user):** A: accept the playwright-core 1.65.2 peer entry that @axe-core/playwright 4.13.0 brings into the lockfile under e2e/. It is never loaded. T1 proceeds with @axe-core/playwright 4.13.0 and fast-check 4.10.2 only declared.
**Unblocked:** T1 (S1)
**Why it matters now:** S1 runs unattended, and the campaign parks "any new dependency beyond S1's two". Without an answer T1 parks, and M1 slips a night.
**Context:**
- Tried on a scratch copy (npm 10.8.2, 2026-12-07): `@axe-core/playwright` 4.13.0 and `fast-check` 4.10.2 add 5 lockfile entries, all under `e2e/`. Nothing is hoisted, removed or changed.
- One of them is `e2e/node_modules/playwright-core` 1.65.2, a `peer`. `@playwright/test` keeps its nested 1.64.1.
- The peer is type-only. `dist/index.js` requires just `assert` and `axe-core`.
- 4.14.x needs Node 22.12 or later, and the repo pins 20.20.2, hence 4.13.0.

**Options:**
  A. Accept the peer entry as part of `@axe-core/playwright`. Nothing loads it.
  B. Also declare `playwright-core: "1.64.1"` in `e2e/package.json`, so one version is locked. That's a third declared dependency.
  (C. defer: T1 parks.)

**Recommendation:** A, because the copy is never loaded. Confidence: medium.
  What would change it: wanting a single Playwright version in the lockfile (then B). If it turns out wrong: B is a one-line follow-up.
**Timeline impact:** A, B: none. C: M1 moves a night.

### D-8: Should S5 (T7) and S9 (T13) each become two nights?            [blocks: S5, S9 (campaign re-plan)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-07 by planner · **Decided:** 2026-12-07
**Answer (user):** A: split now. T7 keeps focus, structure, lang and names; new T18 takes announcements, the getTranslation sequence guard and failure text. T13 keeps the shell, live region and focus; new T19 takes form fields, labels, aria-invalid and lang. The campaign becomes 14 stages (campaign.md re-approved).
**Unblocked:** S5, S9 (campaign re-plan)
**Why it matters now:** A stage that runs out of time parks half-done in fragile code. Re-cutting is a re-plan you approve, and that's cheapest before S1.
**Context:**
- T7 has about 250 product lines and 4 new specs in `ConstructSentence.jsx`. T13 touches about 60 admin files (plan.md "Size check").
- Measured 2026-12-07: about 1 minute for the e2e stack to start, 104 s of `npm ci` per new worktree.
- campaign.md "Risks": rerun a stage that doesn't finish. There are about 14 nights of slack.

**Options:**
  A. Split now. T7 keeps focus, structure, `lang` and names, and a new T18 takes announcements, the sequence guard and failure text. T13 keeps the shell, live region and focus, and a new T19 takes form fields, labels, `aria-invalid` and `lang`. Two more nights.
  B. Keep 12 stages, and rerun a stage that overruns.
  (C. defer: B, then reconsider after S1.)

**Recommendation:** A, because each half fits a night with time for review. Confidence: medium.
  What would change it: S3 and S4 finishing well under 8 hours. If it turns out wrong: a spare night.
**Timeline impact:** A: M2 and M3 each move about a night, and M4 keeps about 12 nights of slack. B: each rerun costs a night.

### D-9: Which e2e files should the test guard lock, so the campaign's nights can edit the a11y harness?            [blocks: S1 rerun (T1, T2) and every later stage's pending.ts edit]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-07 by lead · **Decided:** 2026-12-07
**Answer (user):** A: unlock harness only. PROTECTED_TESTS in .kit/verify.env is the built-in list minus `e2e/* */e2e/*`, plus `e2e/playwright.config.ts` and `e2e/a11y/axe.ts`. Every spec and test file stays locked; e2e/package.json, stack.ts, a11y/pending.ts, a11y/inventory.ts and fixtures become editable.
**Unblocked:** S1 rerun (T1, T2) and every later stage's pending.ts edit
**Why it matters now:** S1 parked on night 1 because the guard refused T1's edit to `e2e/package.json`. Unchanged, T2 parks on `e2e/stack.ts`, and from S2 on every stage parks on `e2e/a11y/pending.ts`, which D-1 has each stage shrink.
**Context:**
- The web kit's built-in globs include `e2e/* */e2e/*`, matched across `/` (`core/lib/kit-rules.sh:45`), so every committed file under `e2e/` is a locked test (Hawthorne report 20261207T022059Z, "Needs you").
- `PROTECTED_TESTS` in `.kit/verify.env` replaces the built-in list (`core/lib/kit-common.sh:323-330`). `.kit/*` is a protected path, so Trevor edits it.
- Committed under `e2e/`: `package.json`, `playwright.config.ts`, `stack.ts`, and five files under `tests/`.
- campaign.md "Must park" already forbids adding a rule ID to `pending.ts` after S1.
**Options:**
  A. Set `PROTECTED_TESTS` to the built-in list minus `e2e/* */e2e/*`, plus `e2e/playwright.config.ts` and `e2e/a11y/axe.ts`. Every `*.spec.*`/`*.test.*` file and everything under `tests/` stays locked. `package.json`, `stack.ts`, `a11y/pending.ts`, `a11y/inventory.ts` and fixtures become editable. Risk: a night could add to `pending.ts`. That's caught by Must park, review and the set-equality check.
  B. `touch .agent/allow-test-edits` for each night. It unlocks every test, assertions included, for the whole unattended run.
  (C. defer: S1 parks again, and the campaign stalls.)
**Recommendation:** A, because it unlocks only the harness's data and config, and keeps every test locked. Confidence: high.
  What would change it: wanting `pending.ts` itself locked. Then that file's edits need Trevor each morning. If it turns out wrong: a review shows a `pending.ts` addition, and reverting the line in `.kit/verify.env` restores the old lock.
**Timeline impact:** A: S1 reruns tonight, one night lost of about 12 spare. B: same, with less protection. C: a night lost for each day it waits.

### D-10: How does T2 (the a11y harness) get done after S1 and S1R both parked?            [blocks: every task after T2]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-07 by lead · **Decided:** 2026-12-07
**Answer (user):** A: you do T2 now. (Trevor, 2026-12-08, "this is getting out of hand".) Done the same day: T2 at b59f3ed + 28a6980, a11y 139 passed twice, VERIFY e2e PASS.
**Unblocked:** every task after T2
**Why it matters now:** two nights ($3.12) produced only T1, and each Moab rerun costs a re-plan, approval, prep and push. The causes were kit friction (D-9's guard; the env fallback misreading `KEY = value`), not the work.
**Context:**
- T1 verified on 5182832: VERIFY fast PASS, admin 218/218, student 113/113, after the env-template fix.
- Moab won't rerun a finished stage, so a night for T2 needs a third re-plan (core/lib/moab/stage.sh:122).
**Options:**
  A. The lead does T2 in the daytime session with a test-writer agent; tonight S2 runs as planned.
  B. Re-plan again with a T2-only stage tonight; S2 moves a night.
  (C. defer: drop Moab and finish in daytime sessions.)
**Recommendation:** A, because it saves a night and a round-trip, and T2 needs nothing unattended. Confidence: high.
  What would change it: T2 not fitting in a session. If it turns out wrong: no harness by evening, then B.
**Timeline impact:** A: none. B: one night. C: depends on daytime hours.

### D-11: How should S2's one open review finding (R13, Back/Forward with focus on the h1) be handled before S2's PR?            [blocks: S2 PR, S3 (depends on S2)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-07 by moab-checkin · **Decided:** 2026-12-07
**Answer (user):** A: fix now on the S2 branch (focusHeading blur-before-focus, Back/Forward focusin test, the two nits), re-run student e2e and a delta review, refresh evidence, then Trevor opens the PR. (Trevor, 2026-12-07 check-in)
**Unblocked:** S2 PR
**Why it matters now:** S2's review verdict is still `fix-needed`, so no gate says READY and the evidence file opens with NOT READY. S3 starts tonight from S2's merge or stacks on it.
**Context:** The 08:19 delta re-review (`.agent/review-title-ii-ada-s2.md`) resolved all five first-review findings. It found one new low finding: in `apps/student/src/components/MainContainer/index.js:31-38` `focusHeading`, browser Back or Forward while `h1#page-title` has focus calls `focus()` on the already-focused element, so no focus event fires and a screen reader hears nothing (repro `.agent/review/ship-title-ii-ada-s2/zz-review-delta.spec.ts`). The fix is a few lines plus a focus.spec.ts case. Student MainContainer belongs to T3 only (plan.md:447). No later task owns it, because T13's MainContainer is the admin one. The evidence file (08:10) predates the re-review.
**Options:**
  A. Fix it now on the S2 branch this morning (blur before focus, the Back/Forward focusin test, the two nits), re-run the student e2e and a delta review, refresh the evidence, then you open the PR. About 1h of agent time.
  B. Open the PR as it is and file the finding. That needs a re-plan to add it to a later task (T7 or T8), plus re-approval.
  C. defer: open the PR as it is and leave the finding until T15's manual audit. This is the default if nobody decides, but R13 stays failing until then.
**Recommendation:** A, because it is S2's own file, it is small, and it keeps every stage closing clean. Confidence: high.
  What would change it: if S2 must be merged within the hour. If it turns out wrong: the fix breaks a route-focus spec, which the e2e run catches before the PR.
**Timeline impact:** A: none, if the PR merges today. B: S5 or S7 grows by about 0.5h. C: none now, but the fix moves to M4.

### D-12: Should tonight's S3 start from a merged S2, or stack on the unmerged S2 branch?            [blocks: S3 (tonight's prep)]  [reversible: costly]
**Status:** decided · **Raised:** 2026-12-07 by moab-checkin · **Decided:** 2026-12-07
**Answer (user):** A: merge S2 today after D-11's fix, then prep S3 from the base. Fall back to --stack if S2 isn't merged by prep time. (Trevor, 2026-12-07 check-in)
**Unblocked:** S3 (tonight's prep)
**Why it matters now:** `moab prep` for S3 refuses until S2 is merged, unless it is given `--stack`. Tonight's overlay can't be prepared without this answer.
**Context:** S3 (T5, keyboard word placement) depends on S2 (campaign.md:83-89). S2 is 12 commits ahead of `feature-gc-2.0-ui` and 0 behind. It is not pushed and has no PR yet. The repo has a remote (humanities-ai/Grammar-Cruncher), and GitHub Actions CI runs on pull requests. Moab's defaults: a stage starts from the base after the merge, and stacking is the user's choice.
**Options:**
  A. Merge S2 today (after D-11), then prep S3 from the base this afternoon. Each PR stays one stage, and nothing needs rebasing.
  B. Stack S3 on the S2 branch tonight (`moab prep --stack`). No merge is needed today. But S3's branch carries S2's commits until S2 merges, and any change made to S2 in review must be rebased into S3.
  C. defer: skip tonight. This is the default if nobody decides, and the campaign loses a night (about 0.1 of the slack to M4).
**Recommendation:** A, because it is cheap if the PR can merge today, and it keeps reviews to one stage each. Confidence: medium.
  What would change it: if you can't review or merge S2 today, then choose B.
  If it turns out wrong: S2's PR is still open at prep time, and prep refuses. Fall back to B then.
**Timeline impact:** A: none. B: none, plus possible rebase work. C: one night, with the forecast moving from 2026-12-19 to 2026-12-20.

### D-13: Should T7 (S5) add a focus successor for cancelling a clause move with Escape?            [blocks: T7, (S5 tonight)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-07 by moab-checkin · **Decided:** 2026-12-07
**Answer (user):** A: add a focus-table row (Cancel clause move (Escape) -> that clause's Move button; a staged clause: the clause input), a matching T7 test in focus-builder.spec.ts, and fix S5's file name in campaign.md. (Trevor, 2026-12-07 check-in)
**Unblocked:** T7, (S5 tonight)
**Why it matters now:** S4 left focus dropping to `<body>` when Escape cancels moving mode (the Place buttons unmount), and its journal hands that to T7. But R12 only binds the operations in design.md's focus table, which has no Escape row, so T7 as planned can ship without fixing it and its tests would still pass.
**Context:**
- Journal, S4 quirk (2026-12-07T21:14): "Escape from moving mode drops focus to body because the Place buttons unmount, left for T7 focus work."
- requirements.md:124-126 (R12): successor only for operations in the table.
- design.md:164-176: 12 builder rows; none for "cancel clause move".
- plan.md T7 "tests first": one `focus-builder.spec.ts` test per table row.
- campaign.md S5 exit criterion names `focus.spec.ts`; plan.md names `focus-builder.spec.ts` (same mismatch S4 had).
**Options:**
  A. Add a design.md row "Cancel clause move (Escape) | that clause's Move button (a staged clause: the clause input)", a matching test in T7's list, and fix S5's file name in campaign.md. Small edit (~5 lines), about one more e2e test tonight.
  B. Leave the spec as is. T7 may fix it as a side effect, but nothing checks it. It surfaces later at T15's manual audit (SC 2.4.3).
  C. Defer: same as B.
**Recommendation:** A, because it's a known 2.4.3 failure, cheap to pin now, and T7 is already editing this exact code. Confidence: high.
  What would change it: if the Move button is gone after Escape in some state (it isn't: cancelling never changes `sentence`, design.md:159).
  If it turns out wrong: the test fails tonight and T7 parks; undo is deleting a table row.
**Timeline impact:** none for A or B (S5 is L-sized and S4 used 2.2h of 8h).

### D-14: When an operation leaves nothing staged, which element is "the clause input" focus successor?            [blocks: T7]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-07 by hawthorne · **Decided:** 2026-12-08
**Answer (user):** Option A, confirmed by Trevor at the 2026-12-08 check-in (Hawthorne chose it overnight on S5).
**Unblocked:** T7
**Answer (Hawthorne, review in the morning):** Option A. no behaviour change; the Clause button is the control that occupies the clause input's place when nothing is staged.
  To reverse: change the Discard/Delete fallback locator in e2e/tests/student/a11y/focus-builder.spec.ts and the focus target id in ConstructSentence.jsx to whatever element is chosen instead. (cost: about 10 lines across one spec and one product file, plus one e2e run.)
**Why it matters now:** design.md's focus table sends focus to "the clause input" after Discard staged clause and after Delete clause with no clause left, but `#staged-clause-input` only exists while a clause is staged. T7's tests and implementation must target the same element tonight.
**Context:**
- design.md:173-174: "Discard staged clause | the clause input"; "Delete clause | next clause's Move button, else previous, else the clause input".
- ConstructSentence.jsx:355-364, 1340-1372: with nothing staged, the "Clause" button (`.cs__clause-source`) renders in the input's place; activating it opens and focuses `#staged-clause-input`.
- T7 test-writer's focus-builder.spec.ts already uses option A (docs/proposals/T7-tests.md).
**Options:**
  A. A clause still staged: `#staged-clause-input`. Nothing staged: the "Clause" button (`.cs__clause-source`) that occupies the input's place. No new behaviour.
  B. Discard and Delete open a fresh empty staged clause so a real input exists. Changes the builder state machine (§7 risk, a "Must park" item).
  (C. defer — the tests already encode A, so the implementer would build A anyway.)
**Recommendation:** A because it changes no behaviour and the Clause button is the control in the input's place. Confidence: high.
  What would change it: a reading of design.md that intends a new empty clause after discard.
  If it turns out wrong: change one locator in focus-builder.spec.ts and the focus target in ConstructSentence.jsx; caught at the morning review.
**Timeline impact:** none for A; B would need a re-plan.

### D-15: How do the two existing test lookups of the Recycle buttons follow T7's new name "Recycle Vocab, {label}"?            [blocks: T7]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-07 by hawthorne · **Decided:** 2026-12-08
**Answer (user):** Option A, confirmed by Trevor at the 2026-12-08 check-in (Hawthorne chose it overnight on S5).
**Unblocked:** T7
**Answer (Hawthorne, review in the morning):** Option A. keeps each lookup exact and test-first; the rename is the plan's own R16 name and lands in the same task.
  To reverse: restore `Recycle ${basket} words` in e2e/a11y/builder.ts:134 and 'Recycle Wer? words' in e2e/a11y/inventory.ts:314. (cost: two lines and one e2e run.)
**Why it matters now:** plan.md T7 renames each Recycle button to "Recycle Vocab, {label}" (R16). Two existing lookups find it by today's exact name, so after T7 lands they break, and implementers may not edit test files.
**Context:**
- plan.md T7 "Names and states": visible "Recycle Vocab", name "Recycle Vocab, {label}" (CS:827).
- `e2e/a11y/builder.ts:133-134`: `getByRole('button', { name: \`Recycle ${basket} words\`, exact: true })`, used by T6's R5 property.
- `e2e/a11y/inventory.ts:314`: `builder-recycle` ready waits for name 'Recycle Wer? words'.
- No name satisfies both the old lookup and R16.
**Options:**
  A. The T7 test-writer changes both lookups to the exact new name (`Recycle Vocab, ${basket}`, exact). They go red with the rest of T7's tests and green when the implementer lands; no lookup is loosened. 2 lines.
  B. Lookups accept either name with a regex alternation. Green before and after, but the locator is looser than either name.
  (C. defer — the implementer hits the break and stops; one round-trip lost.)
**Recommendation:** A because it is test-first, keeps each lookup exact, and lands in the same task as the rename the plan specifies. Confidence: high.
  What would change it: if T7 were split so the rename landed on another night (it isn't).
  If it turns out wrong: T6's property or the builder-recycle axe state fails in the T7 verify run; revert the 2 lines.
**Timeline impact:** none.

### D-16: After deleting the last placed clause while a locked clause is staged, where does focus go?            [blocks: T7 review fix]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-07 by hawthorne · **Decided:** 2026-12-08
**Answer (user):** Option A, confirmed by Trevor at the 2026-12-08 check-in (Hawthorne chose it overnight on S5).
**Unblocked:** T7 review fix
**Answer (Hawthorne, review in the morning):** Option A. extends D-14's own rule (the control in the clause input's place) to the locked-staged case it left out.
  To reverse: change the locked-staged branch of clauseInputOrButton in ConstructSentence.jsx and its locator in e2e/tests/student/a11y/focus-builder.spec.ts. (cost: about 5 lines and one e2e run.)
**Why it matters now:** S5 review finding 2: in that state focus drops to `<body>` (SC 2.4.3). D-14 covers "a clause still staged" by `#staged-clause-input`, but a locked staged clause has no input and the Clause button is not rendered either, so D-14 names no element.
**Context:**
- design.md:174 "Delete clause | next clause's Move button, else previous, else the clause input".
- D-14 A (decisions.md): unlocked staged → `#staged-clause-input`; nothing staged → `.cs__clause-source`.
- Review notes `.agent/review-title-ii-ada-s5.md` finding 2; ConstructSentence.jsx:121-123 (`clauseInputOrButton` returns null), :809-816 (`handleRemoveClause`).
- A locked staged tile renders a Move button (`.cs__compose .cs__clause-move`), the control in the clause input's place.
**Options:**
  A. Locked staged clause → that staged tile's Move button. Same reasoning as D-14: the control occupying the input's place. No behaviour change beyond focus.
  B. Locked staged clause → the first basket word button. Valid target, but far from the deleted clause.
  (C. defer — focus keeps dropping to body; the review finding stays open.)
**Recommendation:** A because it extends D-14's rule to the one case it left out and keeps focus in the clause area. Confidence: high.
  What would change it: the user preferring a single fixed target for every "clause input" fallback.
  If it turns out wrong: one locator in focus-builder.spec.ts and one branch in `clauseInputOrButton`.
**Timeline impact:** none.

### D-17: Should a staged token edit's commit and cancel get a focus successor?            [blocks: T18 (next ConstructSentence.jsx task)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-08 by lead · **Decided:** 2026-12-08
**Answer (user):** Option: A
  Why: Trevor, at the 2026-12-08 check-in. Same pattern T7 built (`queueFocus` and ids), and T18 edits ConstructSentence.jsx next. design.md's focus table gains the row "Token edit commit or cancel | the token's button; if the commit emptied it, the clause input", and plan.md T18 gains its focus-builder.spec.ts test.
  Reverse: delete the design.md row, the T18 bullet in plan.md, the focus-builder.spec.ts test and the token branch of the focus successor in ConstructSentence.jsx.
  Cost: about 10 product lines and one test; about 0.5 h on T18 (S6).
**Unblocked:** T18 (next ConstructSentence.jsx task)
**Why it matters now:** Enter or Escape in a staged clause's token edit unmounts the focused input, and focus falls
to `<body>` (reviewer probe "record: staged token edit …"). T7 left it alone because design.md's table names chip
edits only. T18 is the next task that may edit `ConstructSentence.jsx`.
**Context:**
- design.md:171: "Chip edit commit or cancel | the chip …". There is no token row. R12 (requirements.md:124-126)
  binds only the rows in the table.
- R8 and design.md:132 treat chips and tokens as separate controls. `handleTokenEditCommit`/`Cancel`
  (CS.jsx:588-610) are unchanged from base.
- This is a 2.4.3 failure that T15's manual audit would catch.
**Options:**
  A. Add a row "Token edit commit or cancel | the token's button; if the commit emptied it, the clause input", plus a
     test in focus-builder.spec.ts, implemented in T18. About 10 product lines and 1 test.
  B. Leave it for T15's audit to find.
  C. Defer: same as B. This is the default.
**Recommendation:** A, because it is the same pattern T7 already built (`queueFocus` and ids), and T18 is in this file
next. Confidence: high.
  What would change it: if T18 is already over its size budget.
  If it turns out wrong: delete one table row and one test.
**Timeline impact:** A adds about 0.5 h to T18. B and C: none now.


### D-18: Should the remaining nights carry admin tasks alongside the student ones?            [blocks: S6 onward (campaign re-plan)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-08 by lead · **Decided:** 2026-12-08
**Answer (user):** Option: A
  Why: Trevor, 2026-12-07 (filed 2026-12-08; drafted as D-14 before Hawthorne took D-14 to D-16 on S5). The files are disjoint and nights use about 2h of 8h. campaign.md: S6 = T18 T10 T11, S7 = T8 T9 T12, S10 depends on S7; S8 and S9 retired. 13 stages, not 15.
  Reverse: re-plan campaign.md back to one chain a night (restore S8 and S9), then moab approve.
  Cost: one campaign.md edit and a re-approval.
**Unblocked:** S6 onward (campaign re-plan)
**Why it matters now:** Nights use about 2h of 8h (S4: 2.2h), and the admin chain T10 → T11 → T12 → T13 → T19 is the critical path, so idle nights stretch the campaign.
**Context:**
- Hawthorne runs subagents one at a time (hawthorne SKILL.md:78), so a paired night is serial: no port clash on the fixed e2e ports, no doubled memory. The box has 8 cores and 11 GiB (7 GiB free), more than CLAUDE.md's 2 cores / 3.9 GB.
- Student tasks T18 → T8 → T9 share `ConstructSentence.jsx`; D-8 split T7 and T13 for size. S5 (T7, L) used 2.1h; D-17 A adds about 0.5h to T18 in S6.
**Options:**
  A. Fold S8 (T10 T11) into S6 and S9 (T12) into S7. 13 stages, not 15: saves 2 nights. PRs span both apps.
  B. Keep one stage a night as planned.
**Recommendation:** A, because the files are disjoint and nights have room. Confidence: medium.
  What would change it: a paired night overrunning 8h twice.
  If it turns out wrong: unfinished tasks rerun as a new stage; undo is a re-plan.
**Timeline impact:** A: forecast about 2026-12-15; B: about 2026-12-17. M4 (2027-01-03) holds either way.

### D-19: May T18's D-17 token-edit focus test live in a new file, focus-token-edit.spec.ts, instead of focus-builder.spec.ts?            [blocks: T18 (S6)]  [reversible: yes]
**Status:** decided-by-hawthorne · **Raised:** 2026-12-08 by hawthorne · **Decided:** 2026-12-08
**Answer (Hawthorne, review in the morning):** Option A. test-file split inside the delegation rules; the guard blocked editing an existing test, and a new file weakens nothing.
  To reverse: move the token-edit test block into e2e/tests/student/a11y/focus-builder.spec.ts (imports tokenInput, tokenTexts) and delete focus-token-edit.spec.ts, after Trevor allows test edits. (cost: about 10 minutes and one commit.)
**Unblocked:** T18 (S6)
**Why it matters now:** the kit's test guard (kit-guard-tests.sh) refused the test-writer's edit to the existing `e2e/tests/student/a11y/focus-builder.spec.ts`, and only Trevor can lift it (`.agent/allow-test-edits`). Without a decision T18 can't carry its D-17 row tonight.
**Context:**
- plan.md T18 "owns" lists focus-builder.spec.ts "only the new token-edit test (D-17)"; D-17 A (decisions.md) asks for "a test in focus-builder.spec.ts".
- Delegation rules (run file): "May decide: splitting a task's tests across spec files"; naming and file layout inside a task's files.
- The new file `e2e/tests/student/a11y/focus-token-edit.spec.ts` (test-writer commit 3ccaaf3) copies focus-builder.spec.ts's helpers and method, has `a11y` in its describe title, and is red now (focus lands on body). No other task touches it.
- Moab S6 exit 2 names "the token-edit row of focus-builder.spec.ts"; with A it is checked against the new file instead, noted as such.
**Options:**
  A. Keep the test in the new file and add it to T18's owned files. Nothing existing is edited; same assertions.
  B. Park T18 until Trevor allows test edits, then move the block into focus-builder.spec.ts.
  (C. defer — same as B: T18 waits a night.)
**Recommendation:** A because it is a test-layout split the delegation rules allow, it weakens nothing, and it keeps tonight's stage moving. Confidence: high.
  What would change it: if Trevor wants every focus row in one file for the audit.
  If it turns out wrong: move the test block into focus-builder.spec.ts (imports `tokenInput`, `tokenTexts`) and delete the new file; about 10 minutes.
**Timeline impact:** A: none. B/C: T18 slips a night, S6 and the forecast move about a day.

### D-20: Should the `student/builder-rule-engine-down` inventory state's `ready` wait for R23's error text instead of "Translating…"?            [blocks: T18 (S6) verify]  [reversible: yes]
**Status:** decided-by-hawthorne · **Raised:** 2026-12-08 by hawthorne · **Decided:** 2026-12-08
**Answer (Hawthorne, review in the morning):** Option A. the state's ready must prove what R23 now makes the product do; no assertion is loosened.
  To reverse: restore the two old ready lines ("Translating…", "Looking for examples…") and the comment in e2e/a11y/inventory.ts, and revert T18's R23 text. (cost: a few minutes; one commit.)
**Unblocked:** T18 (S6) verify
**Why it matters now:** T18 implements R23 (Rule Engine down → "Translation unavailable" / "Examples unavailable" replace the stuck pending text). `e2e/a11y/inventory.ts:199-210` still waits for "Translating…" and "Looking for examples…", so the axe and structure tests for that state fail at 1280 and 320 (4 of 189 student e2e) on correct product behaviour.
**Context:**
- The state's own comment (inventory.ts:199) says "R23: with the Rule Engine down, 'Translating…' never resolves" — that is the defect R23 fixes. requirements.md R23; plan.md T18 implementation notes.
- D-9 A made `e2e/a11y/inventory.ts` editable by the night's tasks (not guard-locked); plan.md T18's owns list doesn't name it.
- Delegation: may decide inventory states the spec implies; each state's `ready` must wait on a locator that proves the state (AGENTS.md).
- announce.spec.ts (T18 tests, commit 3ccaaf3) already asserts these exact texts.
**Options:**
  A. Change `ready` to expect `.cs__translation-value` to have text "Translation unavailable" and `getByText('Examples unavailable')` visible, and update the comment. Same state, now proving the fixed behaviour; axe then checks the error text too.
  B. Revert R23's visible text: contradicts R23 and announce.spec. Not viable.
  (C. defer — T18 cannot go green; it parks.)
**Recommendation:** A because the state must prove what the product now does, and nothing is loosened. Confidence: high.
  What would change it: a ruling that inventory states must stay frozen once T2 built them.
  If it turns out wrong: restore the two old lines; the state would then fail visibly. Minutes.
**Timeline impact:** A: none. C: T18 parks, S6 exit 1-3 slip a night.

### D-21: What exact accessible names should T11's DataTable row actions use?            [blocks: T11 (S6)]  [reversible: yes]
**Status:** decided-by-hawthorne · **Raised:** 2026-12-08 by hawthorne · **Decided:** 2026-12-08
**Answer (Hawthorne, review in the morning):** Option A. accessible-name text is delegated; "<Verb> row: <item>" meets R16/R19 and the T11 spec without editing the locked failure-signal spec.
  To reverse: drop "row: " in DataTable's action-name builder, update failure-signal.spec.ts:143 and inventory.ts:459,755 with test edits allowed. (cost: about 15 minutes and one commit.)
**Unblocked:** T11 (S6)
**Why it matters now:** R16/R19 need item-specific row-action names (today every row says "Config row", "Edit row", "Delete row"). The locked, existing spec `e2e/tests/admin/failure-signal.spec.ts:143` finds the vocab list's edit button with `getByRole('button', { name: 'Edit row' })` (a case-insensitive substring match), and the kit's test guard refuses edits to it. The name format decides whether that test keeps passing unchanged tonight.
**Context:**
- plan.md T11 gives "Edit Hund" and "Preview Komplexe Sätze…" as examples. T11's datatable.spec.ts (commit 7bdf785) requires each name to contain the row item, carry its verb (Edit/Preview/Delete/View/Remove/Select), and never be exactly "<verb> row/item".
- Delegation: "May decide: the text of announcements, hints and accessible names, as long as each name contains its visible label (R16)."
- `e2e/a11y/inventory.ts` (editable per D-9) clicks 'Edit row' (lines 459, 755) and 'Config row' (683, 781). The Config lines must become 'Preview' under any option. That's a lead edit, like D-20.
**Options:**
  A. "<Verb> row: <item>" for every row action ("Edit row: Komplexe Sätze Vocab", "Preview row: …", "Delete row: Hund", "Select row: Hund"). It meets R16/R19 and the T11 spec, and failure-signal.spec.ts passes unchanged. Slightly more verbose for screen readers.
  B. "<Verb> <item>" exactly as plan.md's examples. failure-signal.spec.ts:143 then fails, and fixing it needs Trevor's `.agent/allow-test-edits`, so T11 parks tonight.
  (C. defer — same as B: T11 parks.)
**Recommendation:** A because it is name text inside the delegation, meets every requirement and test, and leaves the locked test untouched rather than worked around. Confidence: medium.
  What would change it: if Trevor prefers the shorter plan.md wording for the audit/ACR.
  If it turns out wrong: drop "row: " in DataTable's name builder, update failure-signal.spec.ts:143 with test edits allowed, and update inventory.ts's two 'Edit row' lines. About 15 minutes.
**Timeline impact:** A: none. B/C: T11 slips a night, and S6 exit 5 slips with it.

### D-22: Should review finding N1 (stale DataTable delete record) be fixed before the S6 PR, or after it?            [blocks: S6 PR, S7 prep]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-08 by lead · **Decided:** 2026-12-08
**Answer (user):** A (Trevor, 2026-12-08 check-in). Fixed on the S6 branch (merge 80fb762): 2ba12cd (N1), 7eebc13 (review R1: the list pages drop the record only on an actual cancel, via DataTable's cancelPendingDelete), a6d27f0 (review F1: also on a refused DELETE); specs review-s6-n1, -keys and -failed. Delta review: pass. VERIFY full PASS, VERIFY e2e PASS (372 passed, contract 14/14).
**Unblocked:** S6 PR, S7 prep
**Why it matters now:** the S6 evidence said NOT READY only because of N1, so S6 couldn't go to review and S7 would have to stack on an unmerged branch.
**Context:**
- N1 (Low, confirmed): `apps/admin/src/components/DataTable/index.js:14-20` `touchPending` refreshes `pendingDelete.at` on every click and key press, so a cancelled delete's record never expires. A later list change that drops that row while focus is on `<body>` moves focus to a row control. Repro: cancel a delete, wait 35 s, filter by "vocab list" (`.agent/review/ship-title-ii-ada-s6/delta/zz-review-s6-delta-admin.spec.ts`). The finding-10 fix introduced it.
- The fix is small: clear `pendingDelete` on cancel, or refresh `at` only while `.ReactModal__Content` is open, plus a cancel-wait-filter regression spec (evidence, "Open: N1").
- T11 owns `DataTable/index.js`; T12 (S7) doesn't (plan.md:880-886). The reviewer says T12's stable filter keys remove the trigger it found, and N1 should land before T19's finding 9.
**Options:**
  A. Fix now, on the S6 branch, this morning: a one-task fix, re-review of the delta, gate re-run (~11 min e2e). S6 then merges clean, and S7 starts from the merged base. Costs about an hour of daytime.
  B. Open the S6 PR now with N1 listed as a known Low issue; add the fix to S7 by giving T12 `DataTable/index.js` for it (a campaign/plan edit you approve). S7 starts tonight either way.
  C. Defer to T19 (S11), with finding 9: the bug lives three more nights.
**Recommendation:** A, because it's a one-line cause and S6's PR then carries no known regression it introduced. Confidence: medium. What would change it: no time this morning, then B. If it turns out wrong: the cancel-wait-filter spec fails; undo is one revert.
**Timeline impact:** A: none if done before tonight. B: S7 gets slightly bigger. C: none.

### D-23: What should happen to the S6 styleguide rebuild, which lost 16 props tables?            [blocks: S6 PR]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-08 by lead · **Decided:** 2026-12-08
**Answer (user):** A (Trevor, 2026-12-08). The rebuild is discarded and S6 goes to review without it. Follow-up: fix the styleguidist toolchain (react-docgen-displayname-handler overflow) in its own change, then rebuild apps/admin/styleguide/ and remove the stale output files.
**Unblocked:** S6 PR
**Why it matters now:** committing it would replace a small staleness (DataTable's docs) with a bigger loss (16 of 22 components without props tables).
**Context:**
- `npx styleguidist build` on the S6 branch warned "Cannot parse src/components/<X>/index.js: RangeError: Maximum call stack size exceeded" for 16 components (ModalDialog, Footer, AutoComplete, …); ModalDialog's prop names appear 7 times in the new bundle against 13 in the committed one.
- Reproduced outside the build: styleguidist 9.2.0's react-docgen 4.1.1 plus `react-docgen-displayname-handler` 2.1.1 (its own react-docgen 3.0.0-rc.2, ast-types 0.11) overflows on function components; the same files parse without that handler. Fails identically on base 7485ebe, so S6 didn't cause it. The committed styleguide was built in 2021 (69aac03).
- styleguidist doesn't clean its output: old CSS chunks and the old precache manifest would stay tracked.
**Options:**
  A. Discard the rebuild; push S6 without it; fix the toolchain (e.g. a `handlers` override in styleguide.config.js) in its own change, then rebuild.
  B. Fix the toolchain now on the S6 branch, rebuild, check all 22 props tables, re-verify (~30 min; PR grows).
  C. Commit as is: DataTable current, 16 components lose props tables.
**Recommendation:** A: S6 stays scoped and the docs aren't made worse. Confidence: medium.
  What would change it: daily reliance on the styleguide, then B. If it turns out wrong: DataTable's docs stay stale until the follow-up.
**Timeline impact:** none for A or C; B adds about 30 minutes today.

### D-24: How should T9 clear the 8 jsx-a11y lint errors left in ConstructSentence.jsx?            [blocks: T9 (S7), M2]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-08 by hawthorne · **Decided:** 2026-12-08
**Answer (user):** A. Trevor at the S7 check-in: a small fix task owning ConstructSentence.jsx adds role=presentation to the five pointer-only/listener elements, role=group to .cs__position-slot (keeps its aria-label), and sets no-noninteractive-tabindex to [error, { tags: [aside] }] in student's eslintConfig, documented in design.md Lint rules; then T9 finishes on its committed config.
**Unblocked:** T9 (S7), M2
**Why it matters now:** T9 turns the 14 jsx-a11y rules on as errors, and student lint (`--max-warnings 0`) then fails with 8 errors, all in `ConstructSentence.jsx`. T9 doesn't own that file, and two of the errors conflict with a deliberate T7 choice, so a guess risks an axe regression or a loosened check.
**Context:**
- T9's config and docs are committed on `worktree-agent-a60a1871e5feb66fc` (21336f1), not merged. Lint: 8 errors, 0 warnings, legacy overrides verified dead (import walk).
- 6 × `no-static-element-interactions`: CS:1047 staged slot span, 1157 editing clause span, 1189 locked clause `span draggable`, 1330 `.cs__action-bar` onKeyDown (Escape), 1382 `.cs__layout` onKeyDown, 1580 `.cs__position-slot` div with `aria-label` (drop handlers). Pointer-only drop targets or bubbling Escape listeners; the keyboard paths are the Place/Move buttons (T5/T6).
- 2 × `no-noninteractive-tabindex`: CS:1384 and 1682, `<aside className="cs__panel" tabIndex="0">`, added by T7 (12d6f57) so the scrollable panels are keyboard reachable (axe `scrollable-region-focusable`, WCAG 2.1.1). Removing it risks that axe rule; `role="region"` does not satisfy the lint rule (still non-interactive). Plugin 6.10.2 accepts `{ roles: [...], tags: [...] }` options.
- plan.md T9: "Any left means a task missed one. Fix it only if the file is unowned by a later task; otherwise park." The delegation rules park changes to §7 builder behaviour and any loosening of a check.
**Options:**
  A. A small fix task owning `ConstructSentence.jsx`: `role="presentation"` on the five pointer-only/listener elements, `role="group"` on `.cs__position-slot` (keeps its `aria-label`), and `no-noninteractive-tabindex` configured `["error", { tags: ["aside"] }]` in student's eslintConfig (scoped option, documented in design.md "Lint rules"), then rerun axe/focus specs and T9's verify. ~30 lines; reviewer checks §7 item by item.
  B. As A, but restructure the panels (scroll container as an inner focusable element with role and label) instead of a rule option. More markup change; visual risk.
  (C. defer — T9 stays parked, M2 slips a night; the lint gate isn't on.)
**Recommendation:** A because the attribute changes don't touch §7 behaviour and the rule option is the narrowest way to keep T7's scrollable-panel stop. Confidence: medium.
  What would change it: if you read a rule option as loosening (then B). If it turns out wrong: an axe or focus spec goes red on the fix task; revert the commit.
**Timeline impact:** A: S7's T9 moves to the next night (about an hour of work). B: same night, more review. C: M2 slips until decided.

### D-25: May T12 change `pages/dictionary/Dictionary.jsx` so a search with no match shows "No results"?            [blocks: T12 (S7)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-08 by hawthorne · **Decided:** 2026-12-08
**Answer (user):** A, confirmed by Trevor at the S7 check-in: keep T12's Dictionary.jsx No results edit; T19 fixes the Assignments and VocabList loaders.
**Unblocked:** T12 (S7)
**Answer (Hawthorne, review in the morning):** Option A. five-line change inside R23 on a page no running task holds; tasks run serially so T19 can't conflict
  To reverse: revert the Dictionary.jsx hunk of T12's commit; the R23 test then fails again until T19 fixes it (cost: minutes; T19 re-does the same five lines)
**Why it matters now:** T12's R23 test (`announce-search.spec.ts:152`) needs visible "No results" instead of the endless "Loading...". The announcement half is done in SearchFilter (T12's), but the visible text is rendered by `Dictionary.jsx:115-120`, which plan.md gives to T19 ("the rest of `pages/`"). Without it T12 can't pass its own verify.
**Context:**
- `Dictionary.jsx:115-120` renders `<div className="loader">Loading...</div>` whenever `filteredList` is empty, so a no-match search looks like loading forever (R23, requirements.md).
- Implementer branch `worktree-agent-a762c596f11e5f468` (17e903f): admin Jest 251/251, admin e2e 192/193 (only R23 fails), VERIFY fast PASS.
- Tasks run one at a time (plan.md "How the tasks run"), and T19 isn't in this stage, so a five-line edit can't conflict with it. Same pattern in `pages/assignments/Assignments.jsx:180` and `pages/vocablist/VocabList.jsx:206` is left to T19.
**Options:**
  A. T12 edits only the dictionary page's loader branch: "Loading..." while `words` hasn't loaded, visible "No results" (inside `main`) when loaded and nothing matches. ~5 lines; T19's hand-off notes the edit.
  B. Park T12 until T19's stage owns the page. All of T12 (13 pending lines cleared, focus and tab work) waits a night.
  (C. defer — same as B.)
**Recommendation:** A because the change is tiny, inside R23, and serial tasks make the ownership line moot. Confidence: high.
  What would change it: if T19 had already started on Dictionary.jsx (it hasn't). If it turns out wrong: T19's reviewer sees the edit; revert one hunk.
**Timeline impact:** A: none. B: T12 and M3 slip a night.

### D-26: Should T13 keep announcer.js's create-if-missing fallback, which plan.md says to drop?            [blocks: T13 (S10)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-08 by hawthorne · **Decided:** 2026-12-09
**Answer (user):** Kept option A (confirmed at the 2026-12-09 check-in).
**Unblocked:** T13 (S10)
**Answer (Hawthorne, review in the morning):** Option A. meets R21 through the layout regions and keeps every locked announcer test; no test is loosened.
  To reverse: delete the create-if-missing branch in apps/admin/src/utils/announcer.js and supersede the three fallback tests in announcer.test.js in one task. (cost: one small task (about 20 lines) plus a decision to unlock the test file.)
**Why it matters now:** plan.md T13 says `announcer.js` "drops T12's create-if-missing fallback", but T12's locked `announcer.test.js` pins that fallback in three tests. Dropping it means editing a locked test, which the delegation rules park.
**Context:** plan.md T13 implementation notes ("announcer.js finds them by id and drops T12's create-if-missing fallback"); `apps/admin/src/utils/announcer.test.js:118-160` (regions created once when `#gc-announcer` is missing; reuse of a layout-rendered `#gc-announcer`); journal 2026-12-08T20:28 [S7] quirk says keep the fallback or supersede those tests by decision. The module already reuses a layout region by id, and finds the alert twin by `.main__announcer[role="alert"]`, so with MainLayout rendering both, the fallback never runs on a laid-out page.
**Options:**
  A. Keep the fallback. MainLayout renders `#gc-announcer` and a `.main__announcer` alert twin; announce() reuses them, and only creates its own on pages without the layout (NoLayout, tests). No test changes. Cost: ~10 dead-in-practice lines.
  B. Drop the fallback and rewrite the three locked tests. Needs the test guard and an edit to a locked test: a park.
  (C. defer — park T13 until morning; S10 delivers nothing.)
**Recommendation:** A because it meets R21 with the layout regions, keeps every locked test, and removing the fallback later is a small, separate change. Confidence: high.
  What would change it: a requirement that no region exists outside MainLayout. If it turns out wrong: a duplicate region would show in structure.spec or axe; undo by deleting the fallback and its tests in one task.
**Timeline impact:** none for A; B or C moves S10 by a night.

### D-27: May T13 make SearchFilter's visible "Filters:" label a level-2 heading, so filter panels stop skipping h1 → h3?            [blocks: T13 (S10)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-08 by hawthorne · **Decided:** 2026-12-09
**Answer (user):** Kept option A (confirmed at the 2026-12-09 check-in).
**Unblocked:** T13 (S10)
**Answer (Hawthorne, review in the morning):** Option A. one ARIA attribute pair on the visible "Filters:" label fixes R20's skipped level with no visual change.
  To reverse: remove role="heading" aria-level="2" from the "Filters:" p in apps/admin/src/components/SearchFilter/SearchFilterView.jsx. (cost: a one-line change; structure.spec's filter states would fail again until fixed another way.)
**Why it matters now:** T13's new structure.spec (R20, "no skipped heading level") fails on dictionary-filters, vocablist-filters and assignments-filters at both widths: the page h1 is followed by the filter categories' `role="heading" aria-level="3"`. The fix sits in `components/SearchFilter/`, T12's (finished) component, outside T13's owned files.
**Context:** requirements.md R20 (one h1, no skipped levels; section titles are headings); plan.md T13 owns R20's structure.spec; `apps/admin/src/components/SearchFilter/SearchFilterView.jsx:121` renders a visible `<p className="bold--md filter__name">Filters:</p>` above the `<dl>`; the seven `*Filter.jsx` files use `<dt role="heading" aria-level="3">` (T12). T12 merged in efebb41.
**Options:**
  A. In SearchFilterView.jsx only, add `role="heading" aria-level="2"` to the existing "Filters:" `<p>`. ARIA-only, no visual change; gives h1 → h2 "Filters:" → h3 categories. One line in a file outside T13's list.
  B. Change the seven `aria-level="3"` to `"2"`. Seven files; categories become peers of page sections.
  (C. defer — park T13 until morning.)
**Recommendation:** A because it is one ARIA attribute on a label already shown, matches R20's "section titles are headings", and leaves T12's category markup alone. Confidence: high.
  What would change it: a design.md heading outline that says otherwise (none found). If it turns out wrong: screen-reader heading list shows "Filters:" as h2; undo by removing two attributes.
**Timeline impact:** none for A or B; C moves S10 by a night.

### D-28: Should the `admin/alert-after-save` inventory state's `ready` scope its "Success" text to the `#alertmsg` banner?            [blocks: T13 (S10)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-08 by hawthorne · **Decided:** 2026-12-09
**Answer (user):** Kept option A (confirmed at the 2026-12-09 check-in).
**Unblocked:** T13 (S10)
**Answer (Hawthorne, review in the morning):** Option A. scoping to the visible banner keeps ready proving the state and avoids strict-mode errors once the live region repeats the text.
  To reverse: restore the unscoped page.getByText locator in e2e/a11y/inventory.ts alert-after-save ready. (cost: a one-line revert.)
**Why it matters now:** T13 makes the persistent `#gc-announcer` region repeat the alert text. The state's `ready` uses an unscoped `page.getByText('Success: Course successfully added!')`, which then matches two elements and throws Playwright's strict-mode error, failing axe.spec and structure.spec for that state at both widths.
**Context:** `e2e/a11y/inventory.ts:849-852` (T2's file); plan.md T13 implementation notes (layout region mirrors `state.alert.message`; Alert keeps its banner); journal 2026-12-08T04:17 [S6] lesson (announcer regions repeat visible text; scope to the panel); D-20 (hawthorne) changed a student state's `ready` for the same kind of product-text change.
**Options:**
  A. Scope the locator to the banner: `page.locator('#alertmsg').getByText('Success: Course successfully added!')`. Still proves the state (the visible banner after redirect); test-writer edits it in T13.
  B. Use `.first()` on the unscoped locator. Less precise: could pass on the hidden region alone.
  (C. defer — park T13 until morning.)
**Recommendation:** A because it keeps `ready` proving the visible state, follows the S6 lesson, and loosens nothing. Confidence: high.
  What would change it: Alert's banner losing the `#alertmsg` id (T13 keeps it). If it turns out wrong: that state's setup times out; undo is a one-line revert.
**Timeline impact:** none for A or B; C moves S10 by a night.

### D-29: Where should admin's persistent live region live, given MainLayout remounts on every route?            [blocks: T13 review fix (S10: F1, F2b, F4)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-08 by hawthorne · **Decided:** 2026-12-09
**Answer (user):** Kept option B (confirmed at the 2026-12-09 check-in). F5 is fixed later with the AlertAnnouncer/NoLayout patch, per D-30 B.
**Unblocked:** T13 review fix (S10: F1, F2b, F4)
**Answer (Hawthorne, review in the morning):** Option B. body-level regions from announcer.js persist across route remounts, and announcing only on state.alert object changes fixes F1, F2b and F4 inside T13's own files.
  To reverse: move the region pair back into layout/MainLayout.jsx and restore Alert's announce-on-mount/update, or switch to option A in routes/index.js. (cost: about 20 lines across MainLayout, Alert and the announcer component, plus rerunning the admin e2e.)
**Why it matters now:** S10 review (.agent/review-title-ii-ada-s10.md) confirmed F1 (an old alert re-announced on the next page, because Alert announces on mount) and F2b (one save announced twice under network delay, because each route's MainLayout renders a fresh region pair). Both come from putting the regions in a layout that remounts per route.
**Context:** `apps/admin/src/routes/RouteContainer.js` wraps each route in its own layout; design.md "Announcer → Admin" says the region "moves into the persistent layout"; R21 "one persistent live region per app". T13 owns `layout/`, `components/Alert/`, `utils/announcer.js` (plan.md T13), not `routes/`. D-26 A kept announcer.js's create-if-missing fallback, which appends the regions to `document.body` once. `reducers/components/alertReducer.js` returns a new object on every UPDATE_ALERT.
**Options:**
  A. Render the region pair and one connected announcer once in `routes/index.js` around the `<Switch>`; Alert banner-only. Persistent in React; touches a file outside T13's list.
  B. Inside T13's files: MainLayout stops rendering the regions; a connected announcer (in `components/Alert/`) mounted by MainLayout calls `ensureRegions()` (body-level, created once, survive remounts), records `state.alert` at mount without announcing, and announces only when the `state.alert` object changes (fixes F4 too). Alert becomes banner-only.
  (C. defer — only delay Alert's mount announcement a tick; F2b stays.)
**Recommendation:** B because it fixes F1, F2b and F4 with regions that never remount, stays inside T13's owned files, and needs no new file ownership. Confidence: medium.
  What would change it: a test requiring the regions inside the layout's DOM subtree (none known). If it turns out wrong: structure or announce specs fail on region placement; undo by moving the two divs back into MainLayout (~20 lines).
**Timeline impact:** none for A or B (one fix round in S10); C carries F2b to a later stage.

### D-30: Fix review finding F5 (a save that completes on the admin 404 page is never announced) before the S10 PR, or take it as a follow-up?            [blocks: S10 PR (ship/title-ii-ada-s10-title-ii-ada → feature-gc-2.0-ui)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by lead · **Decided:** 2026-12-09
**Answer (user):** B. Open the S10 PR now and track F5 as a follow-up in T19 or S13, before the T15 manual audit.
**Unblocked:** S10 PR (ship/title-ii-ada-s10-title-ii-ada → feature-gc-2.0-ui)
**Why it matters now:** F5 is the review's only open `- [confirmed]` finding, so the evidence gate says NOT READY until it's fixed or accepted as a follow-up. Overnight, nobody can do either: the run's single review-fix round is used up.
**Context:**
- F5 is Low (`.agent/review-title-ii-ada-s10.md`, "Delta findings"). The repro is `.agent/review/ship-title-ii-ada-s10/zz-review-s10-delta.spec.ts` "D6", with output in `run-delta-2.log`.
- The path is narrow. The 404 page has to be in history while a write is still in flight. NoLayout mounts no AlertAnnouncer, so the alert is never announced, but its banner still shows on the next page.
- This is a regression from the first T13 commit (8b8af65). It is not a regression from the base: there, post-redirect alerts weren't announced at all (F1 text).
- The fix stays inside T13's files: keep the last-seen alert in module scope in `AlertAnnouncer.js`, and/or mount it in `NoLayout.jsx`. Then add D6 to announce.spec.
- F1 to F4 are resolved, and every verify gate passes.
**Options:**
  A. Fix before the PR. That is one small fix task plus the e2e suite (about 21 min). The PR waits for it.
  B. Open the PR now and track F5 as a follow-up in T19 or S13, before the T15 manual audit. The branch is still strictly better than the base.
  C. Defer. The PR stays blocked.
**Recommendation:** B, because merging improves on the base everywhere and the path is narrow. Confidence: medium. What would change it: you want each stage's PR free of findings. If it turns out wrong: T15's audit or an AT user hears nothing after a 404 detour. Undoing it costs the same fix later.
**Timeline impact:** A: the S10 PR moves by about half a day. B: none. C: S10 stays blocked.

### D-31: Which stage should fix F5 (D-30 B) and the admin AutoComplete Escape bug, both currently owned by no task?            [blocks: S13 (before T15's manual audit)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by lead · **Decided:** 2026-12-09
**Answer (user):** A. A new task T20 (F5 + the AutoComplete Escape bug, in a new spec file) in S13, next to T15.
**Unblocked:** S13 (before T15's manual audit)
**Why it matters now:** D-30 B made F5 a follow-up "in T19 or S13, before the T15 manual audit", but no planned task owns the files. Unless a task owns them, no night will fix them, and the manual audit will log both as failures.
**Context:**
- F5: `apps/admin/src/components/Alert/AlertAnnouncer.js:11-14` notes the current alert on mount without announcing it; `layout/NoLayout.jsx:4` mounts no announcer. The fix is about 20 lines plus D6's journey as a test (`.agent/review-title-ii-ada-s10.md` F5).
- Escape bug: `components/AutoComplete/Dropdown.jsx:29` (`shouldRenderSuggestions: () => true`). Escape with no list open opens the full course list over the controls (journal 2026-12-09T01:02 [S10] lesson).
- T19 (S11, tonight) owns `forms/**`, `pages/**` and the field components, not `components/Alert/`, `layout/` or `components/AutoComplete/`. It is already L and high-risk (plan.md T19).
- S13's only task, T15, writes a checklist document; it is the lightest night left (campaign.md S13).
- `announce.spec.ts` is T13's; new tests go in a new spec file.
**Options:**
  A. A new task T20 (F5 + Escape, a new spec file) in S13, next to T15. Lands before you run the manual checklist. Edits plan.md, tasks.md and campaign.md, then `moab approve`.
  B. Add both to T19 tonight. No new stage work, but it widens a high-risk task by three files.
  C. T20 in S12, next to T14 and T17 (M3).
  (D. defer: nothing is planned; the T15 audit finds both and S14 fixes them.)
**Recommendation:** A because S13 has room and the fixes land before the audit, without widening tonight's high-risk T19. Confidence: medium.
  What would change it: wanting M3 (S12) to close with no known admin a11y bug; then C. If it turns out wrong: S13 runs long; T15 is a document and can move to S14.
**Timeline impact:** A: none expected (S13 is light). B: tonight risks running long. C: S12 gets heavier. D: S14 gets bigger.

### D-32: May T19 add `aria-invalid` / `aria-describedby` pass-through props to `components/AutoComplete/`, which T19 doesn't own?            [blocks: T19, (S11)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by hawthorne · **Decided:** 2026-12-09
**Answer (user):** Confirmed A at the S11 check-in (2026-12-09): keep the optional invalid/describedBy pass-through props on AutoComplete.
**Unblocked:** T19, (S11)
**Answer (Hawthorne, review in the morning):** Option A. R24 needs aria-invalid on the course input, which only AutoComplete renders; an additive optional prop pass-through is the React way and T20 runs after T19 (precedent D-25, D-27).
  To reverse: revert the hunks adding the invalid/describedBy props in apps/admin/src/components/AutoComplete/index.js and Dropdown.jsx, and the GeneralInfo props that pass them. (cost: one small revert, and the R24 forms.spec.ts tests would go red until another way of marking the field invalid lands.)
**Why it matters now:** R24's test (`e2e/tests/admin/a11y/forms.spec.ts`) asserts `aria-invalid="true"` and
`aria-describedby` on the assignment course field, an `<input>` rendered by react-autosuggest inside
`components/AutoComplete/Dropdown.jsx` (`inputProps`, lines 32-41). The form can't set them without touching it.
**Context:**
- plan.md ownership map: T19 owns `components/Dropdown/` (the plain `<select>`), not `components/AutoComplete/`
  (T12, done; `Dropdown.jsx` goes to T20 after T14, D-31 A).
- plan.md T19 notes: "the inputs render `aria-invalid` and `aria-describedby`"; the only invalid field at
  GeneralInfo is the course AutoComplete (`forms/assignments/index.js:107-137`).
- Tasks run serially and T20 follows T19, so no conflict (as with D-25 and D-27).
**Options:**
  A. Add two optional props (`invalid`, `describedBy`) to `AutoComplete/index` and `Dropdown.jsx`, passed through
     `inputProps` (about 6 lines). No change to `updateSearch` or `controlUpdate` payloads. T20 inherits them.
  B. Set the attributes from GeneralInfo with a ref and `setAttribute`: no foreign file, but outside React and
     liable to go stale on re-render.
  (C. defer — T19 parks R24 and T20 takes it; R24 slips to S13.)
**Recommendation:** A, because it is a small additive pass-through on a component nobody is editing now. Confidence: high.
  What would change it: T20 already open on `Dropdown.jsx`. If it turns out wrong: T20's reviewer sees the props; reverting is one hunk.
**Timeline impact:** A: none. B: none. C: R24 moves to S13.

### D-33: May T19 also name the AutoComplete input with `aria-labelledby` (its visible label text), beyond D-32's two props?            [blocks: T19, (S11)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by hawthorne · **Decided:** 2026-12-09
**Answer (user):** Confirmed A at the S11 check-in (2026-12-09): keep aria-labelledby naming the AutoComplete input by its visible label.
**Unblocked:** T19, (S11)
**Answer (Hawthorne, review in the morning):** Option A. an accessible name that equals the visible label, inside the delegation rules, and the locked R24 test needs it.
  To reverse: remove the labelId state, the id on the label-text div and the aria-labelledby entry in apps/admin/src/components/AutoComplete/Dropdown.jsx. (cost: one hunk, and the R24 "course chosen" test goes red again.)
**Why it matters now:** The T19 implementer added it without a proposal. Without it, the locked R24 test
"the field is cleared after a course is chosen" fails: the input sits inside a `<label>` that also wraps the
open suggestion list, so its accessible name grows with every option shown.
**Context:**
- Diff: `apps/admin/src/components/AutoComplete/Dropdown.jsx` gives the label-text div a stable id
  (`useState(() => uuid())`, in a component that already uses `useState`) and sets `aria-labelledby` on the input.
  The name stays the visible label ("* Select Course:"), so R16 holds.
- D-32 A let T19 add `invalid` / `describedBy` to the same file. T20 (S13) owns it next.
- Delegation rules allow deciding accessible names that contain the visible label.
**Options:**
  A. Keep it: one id and one attribute; a screen reader hears the label, not the option list.
  B. Revert it and let the R24 test stay red: T19 parks.
  (C. defer — leave it for T20 in S13; R24 stays red until then.)
**Recommendation:** A, because it fixes a real naming bug in the smallest way and keeps the visible label as the name. Confidence: high.
  What would change it: T20 needing a different label structure. If it turns out wrong: the reviewer or T20 sees it; reverting is one hunk.
**Timeline impact:** A: none. B and C: R24 slips to S13.

### D-34: How should admin forms mark a blank native-`required` field invalid (S11 review F2)?            [blocks: S11 PR (or a follow-up task in S13)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by verifier · **Decided:** 2026-12-09
**Answer (user):** C: merge S11 as is; fix F2 the option A way (aria-invalid on :invalid fields after reportValidity fails, cleared on input, visible message per field via aria-describedby) in S13. Visual sign-off at that stage.
**Unblocked:** nothing else
**Why it matters now:** R24 says every invalid field carries `aria-invalid="true"` and an `aria-describedby`
to its message. On a blank required field, `FormContainer`'s `reportValidity()` (components/FormContainer/index.js:8)
stops the step before T19's check runs. Chromium reports `invalid: "false"` and only the browser bubble shows.
This affects every admin form. T19's fix round didn't take it because the message format is a spec and visual call.
**Context:**
- Review: .agent/review-title-ii-ada-s11.md, Medium, found by Codex. Repro: "probe C4" in
  .agent/review/ship-title-ii-ada-s11/zz-review-s11-codex.spec.ts.
- tasks.md T19 names the case: an empty required field gets `aria-invalid="true"`.
- FormContainer is T19's. Every form uses it, and T14 (S12) owns no forms code.
**Options:**
  A. FormContainer sets `aria-invalid` on the form's `:invalid` fields after `reportValidity()` fails, clears it on
     input, and adds a visible message under each field, referenced by `aria-describedby`. That's a small visual
     change on every form, plus tests. About half a night.
  B. Accept the browser bubble as the message: set `aria-invalid` only, with no `aria-describedby`, and record it
     as a known gap in the ACR (S14). Smaller, but it doesn't fully meet R24.
  (C. defer — merge S11 as is and fold F2 into S13 with T20; R24 stays partial until then.)
**Recommendation:** C, then A in S13, because it keeps S11's PR clean and A needs a visual sign-off. Confidence: medium.
  What would change it: wanting S11 to close R24 fully before its PR. If it turns out wrong: the manual audit
  (T15) flags it, and A is still cheap.
**Timeline impact:** A now: S11's PR waits about half a night. B: none. C: S13 grows a little.

### D-35: Fix the six Low S11 delta findings (D2, X1, X2, X3, X4, X5) before the S11 PR, or take them as a follow-up?            [blocks: S11 PR (ship/title-ii-ada-s11-title-ii-ada into feature-gc-2.0-ui)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by verifier · **Decided:** 2026-12-09
**Answer (user):** B: open the S11 PR now; fix D2, X1, X2, X3, X4 and X5 as a follow-up in S13, before the T15 manual audit.
**Unblocked:** S11 PR (ship/title-ii-ada-s11-title-ii-ada into feature-gc-2.0-ui)
**Why it matters now:** they are open `- [confirmed]` findings in .agent/review-title-ii-ada-s11.md, so the evidence gate says NOT READY until they are fixed or accepted as a follow-up. The overnight run's one review-fix round is used up.
**Context:**
- All six are Low and each has a failing repro in .agent/review/ship-title-ii-ada-s11/ (run-3-delta.log, run-4-codex-delta.log, run-5-x4-nodup0.log).
- D2, X1, X2: BulkAddWords announcement timing (stale "Ready" lines after Import; a new Analyze drops unannounced import results; rows announced only after the whole loop). One shared fix: separate lookup and import timer lists.
- X3: Assignments shows "No results" when only GET /course fails. X4: duplicate React keys when an API-loaded vocab list repeats a word. X5: failed lookups go to the polite region, not the alert.
- Every verify gate passes; nothing touches payloads, reducers or the four-beat order. Precedent: D-30 B took S10's Low F5 as a follow-up.
**Options:**
  A. Fix all six before the PR: one fix task in BulkAddWords, Assignments, forms/vocabList/VocabList plus tests, then e2e (about 15 min) and a delta review. The PR waits about half a night.
  B. Open the PR now and plan all six as a follow-up in S13 (beside T20 and F2), before the T15 manual audit.
  (C. defer: the PR stays blocked.)
**Recommendation:** B, because all six are Low, the branch improves on the base everywhere, and S13 already reopens these files. Confidence: medium.
  What would change it: wanting X4 (duplicate keys can drop or duplicate rows on update) fixed before gc-api lists reach admin. If it turns out wrong: T15's audit or a screen-reader user hears stale or missing bulk-add lines; the fix cost is the same later.
**Timeline impact:** A: the S11 PR moves about half a day. B: S13 grows by about one small task. C: S11 stays blocked.

### D-36: How should the campaign absorb D-34 C (F2) and D-35 B (six Lows) after S12?            [blocks: S13 prep (campaign re-plan)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by lead · **Decided:** 2026-12-09
**Answer (user):** B: S13 = T20 + T21 (F2, the D-34 option-A fix in FormContainer) + T22 (the six S11 Lows) + T23 (Article.jsx blank page, Noun.jsx case cells). T15 moves to a new S14; the old S14 becomes S15.
**Unblocked:** S13 prep (campaign re-plan)
**Why it matters now:** S13 already holds T20 (S) and T15 (M, docs). F2's option A is about half a night, and the six Lows are about half a night. All of it in one night risks parking T15, which Trevor's manual audit waits on.
**Context:**
- D-34 C, D-35 B (this check-in); S13/S14 in campaign.md; T20, T15 in plan.md.
- S11 journal quirk: `PartOfSpeech/Article.jsx:17` blanks the app when a seeded article is opened; `Noun.jsx` drops the article in case cells. No task owns them, and T15's audit would hit the first.
- Forecast 2026-12-12 against M4 2027-01-03 (`moab checkin`); budget day 3 of 28.
**Options:**
  A. New T21 (F2, FormContainer) and T22 (D2/X1/X2/X3/X4/X5) join T20 in S13; T15 moves to a new S14; old S14 becomes S15. One more night.
  B. Same as A, plus T23 (the Article/Noun view bugs) in S13.
  C. Keep S13 as one night with T20, T21, T22 and T15.
**Recommendation:** B, because the audit is the next human gate and a blank page in it wastes Trevor's day; the extra night is free against the budget. Confidence: medium.
  What would change it: wanting the Article/Noun bugs handled outside this campaign. If it turns out wrong: S13 parks a task, and it moves to S14.
**Timeline impact:** A/B: forecast +1 day (about 2026-12-13); M4 unaffected. C: none if it fits.

### D-37: How should T14 clear the 4 `control-has-associated-label` errors in admin's DataTable, a file T14 doesn't own?            [blocks: T14 (S12, tonight)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by lead · **Decided:** 2026-12-09
**Answer (user):** B: T14 may edit apps/admin/src/components/DataTable/index.js to add aria-labelledby to the 4 select checkboxes (lines 221, 302, 383, 414), pointing at their existing label text, so the accessible names stay the same. The rule stays at full strength.
**Unblocked:** T14 (S12, tonight)
**Why it matters now:** T14 turns design.md's 14 jsx-a11y rules into errors (R3). Admin's DataTable select checkboxes fail one of them, and T14 owns only `eslintConfig`, so as planned T14 parks tonight and S12's lint exit criterion fails.
**Context:**
- `apps/admin/src/components/DataTable/index.js:221, 302, 383, 414` (T11's file). eslint with the rule as error: 4 × "A control must be associated with a text label" (checked 2026-12-09); S11 review line 35 found the same.
- Each checkbox has a `<label htmlFor>` sibling with hidden text ("Select all", the row). The rule doesn't follow `htmlFor`; `label-has-associated-control` and axe's `label` (which pass) do. Guess: the rule is configured with `ignoreElements` for `input` in eslint-config-airbnb for this reason.
- design.md "Lint rules": rules as `error`, no options named except the student's `no-noninteractive-tabindex`.
**Options:**
  A. T14 sets the rule's `ignoreElements: ["input"]` option in admin's `eslintConfig` and records it in design.md's list. No product change; inputs stay covered by `label-has-associated-control` and axe.
  B. T14 may also edit DataTable: `aria-labelledby` on the 4 checkboxes pointing at their label text. Same accessible names; touches T11's file.
  (C. defer: T14 parks on it; S12 ends without M3.)
**Recommendation:** B, because it keeps the rule at full strength for future code and the change is four attributes with unchanged names. Confidence: medium.
  What would change it: DataTable tests pinning the exact attributes. If it turns out wrong: an axe or name test fails tonight; revert the four attributes and take A.
**Timeline impact:** A/B: none. C: S12 parks T14, about +1 night.

### D-38: May T17's footer-link test live in new files, `e2e/tests/<app>/a11y/footer.spec.ts`, instead of the two existing `axe.spec.ts` files?            [blocks: T17 (S12, tonight)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by hawthorne · **Decided:** 2026-12-09
**Answer (user):** Confirmed, option A (Trevor, 2026-12-09 check-in): keep the footer-link tests in the two new `footer.spec.ts` files.
**Unblocked:** T17 (S12, tonight)
**Answer (Hawthorne, review in the morning):** Option A. The guard locks axe.spec.ts (D-9 A); a new a11y spec file matches D-19 A and meets exit 3.
  To reverse: Move the footer test from the two footer.spec.ts files into the two axe.spec.ts files and delete the new files. (cost: About ten minutes by hand, with the guard unlocked by Trevor.)
**Why it matters now:** plan.md T17 puts its footer test in both `axe.spec.ts` files, but the test guard locks every existing spec file, so a test-writer edit there is refused and T17 can't start.
**Context:**
- plan.md T17 "owns" lists both `axe.spec.ts` files "as an exception to new files only".
- D-9 A (Trevor): `PROTECTED_TESTS` keeps every `*.spec.*` file locked; only the harness files are editable.
- D-19 A (hawthorne, S6) settled the same conflict for T18 by putting the test in a new file.
- Campaign delegation: "Splitting a task's tests across spec files" may be decided.
- S12 exit 3 asks that "both apps' a11y specs assert a footer link named Accessibility"; a new file under `e2e/tests/<app>/a11y/` with `a11y` in its describe title is an a11y spec and runs under `-g a11y`.
**Options:**
  A. New `e2e/tests/student/a11y/footer.spec.ts` and `e2e/tests/admin/a11y/footer.spec.ts`, each looping over that app's inventory states at both widths, with the same setup as `axe.spec.ts` and the plan's assertion. No locked file changes.
  B. Unlock the guard for tonight (`.agent/allow-test-edits`) — unlocks every assertion for the whole run; Trevor's call, not the night's.
  (C. defer — park T17, and T14 waits behind it; S12 ships nothing.)
**Recommendation:** A because it matches D-19, keeps the guard on, and meets exit 3 as written. Confidence: high.
  What would change it: Trevor wanting the test inside `axe.spec.ts` itself. If it turns out wrong: move the test body into `axe.spec.ts` by hand, about ten minutes.
**Timeline impact:** none for A; C moves S12 by a night.

### D-39: Which stage, if any, fixes the blank page on mistyped admin sub-paths (`/admin/dictionary/nope`)?            [blocks: S14 prep (campaign re-plan)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by lead · **Decided:** 2026-12-09
**Answer (user):** Option A (Trevor, 2026-12-09 check-in): a new T24 in S14, beside T15, fixes the blank admin sub-path page before the manual audit.
**Unblocked:** S14 prep (campaign re-plan)
**Why it matters now:** No task owns it, S13 already has four tasks, and Trevor's manual audit (between S14 and S15) would meet a page with no 404, landmarks or footer.
**Context:**
- Cause: `apps/admin/src/routes/index.js` wraps each section (`/admin/dictionary`, `/admin/courses`, ...) in a non-exact `Route` whose `render` returns a `React.Fragment`, so an unknown sub-path matches the section and renders nothing; the top-level NotFound fallback is never reached. `/admin/nope` works.
- S12 review probe: `.agent/review/ship-title-ii-ada-s12/run-5-probe-S.log` (dictionary/nope and courses/nope fail, admin/nope passes); S12 journal lesson, 2026-12-09.
- No S13 task owns `routes/index.js` (plan.md T20-T23). S14 is T15 only, a docs task.
- T23 (D-36 B) set the precedent: a non-WCAG bug is fixed when the audit would meet it.
- Size (a guess): a `Switch` with a NotFound fallback per section, about 20 lines, plus one inventory state and an e2e check.
**Options:**
  A. New T24 in S14, beside T15: no file overlap, the night has room, fixed before the audit. Needs a campaign.md re-plan and `moab approve`.
  B. New T24 in S13 as a fifth task: same fix, but risks overrunning the 8h night.
  C. Leave it out of the campaign: a repo follow-up, listed as a known issue in the ACR.
**Recommendation:** A because it costs no schedule and lands before the audit. Confidence: medium.
  What would change it: Trevor wanting the campaign kept to WCAG work only (then C). If it turns out wrong: revert one merge commit.
**Timeline impact:** none for A or C; B may push S13's leftovers a night.

### D-40: May T20's Escape test scroll each radio label into view before its pointer hit-test?            [blocks: T20 (S13)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by hawthorne · **Decided:** 2026-12-09
**Answer (user):** Confirmed, option A (Trevor, 2026-12-09 S13 check-in): keep the scrollIntoViewIfNeeded line before the hit-test in followups.spec.ts's Escape test.
**Unblocked:** T20 (S13)
**Answer (Hawthorne, review in the morning):** Option A. the probe misreads an off-screen label as covered; scrolling it into view keeps the pointer check meaningful
  To reverse: delete the scrollIntoViewIfNeeded line in e2e/tests/admin/a11y/followups.spec.ts's Escape test (cost: one line; the Escape test would then fail again at 1280x900)
**Why it matters now:** T20's product change passes every admin test but one. That test fails because its own probe returns null for a label below the fold, not because anything covers the label. T20 can't be marked done until this is settled.
**Context:** `e2e/tests/admin/a11y/followups.spec.ts:312-343` (T20 test-writer, e92b8d9) calls `document.elementFromPoint` at the label's centre without scrolling. At 1280x900 the Grade Type radios sit below y=900 (implementer's failure screenshot, `e2e/test-results/...radios-below-stay-clickable-admin`), and `elementFromPoint` returns null outside the viewport, so the result is "nothing at the centre (off screen?)". The "vocab list" label, which is on screen, passes the same probe. The test asserts zero suggestion lists before the probe, and that assertion now passes (implementer 72a2344). plan.md "How the tasks run": implementers never edit tests, so the lead has to route the fix.
**Options:**
  A. Test-writer adds `await label.scrollIntoViewIfNeeded()` before `hitTest`. It's still a real pointer probe, and a covering element still fails it. One line.
  B. Set a taller viewport for this test. It hides the same issue and depends on the layout.
  (C. defer — park T20 and, behind it, T21-T23 tonight.)
**Recommendation:** A because it fixes the probe without weakening what it proves (no list, nothing covering). Confidence: high.
  What would change it: if the label were covered once scrolled into view, that's a real bug, and the test should keep failing.
  If it turns out wrong: the morning review sees the one-line diff; revert that line.
**Timeline impact:** A: none. B: none. C: S13 loses T20-T23.

### D-41: For a failed bulk-add lookup, which wins: X5 (alert region only) or T19's forms.spec.ts:776 (#gc-announcer)?            [blocks: T22, T23 (S13)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by hawthorne · **Decided:** 2026-12-09
**Answer (user):** Option A (Trevor, 2026-12-09 S13 check-in): a failed bulk-add lookup is announced in the alert region (R21, D-35 B). A test-writer updates forms.spec.ts:776 to expect the failing row in the alert region and none in #gc-announcer, then 81f92f4 and b588cd1 merge. Runs as S14's first task (D-42).
**Unblocked:** T22, T23 (S13)
**Why it matters now:** T22's code is done, but the admin e2e can't be green. X5 and an older locked test pin the same failed row to different live regions. T23 waits behind T22.
**Context:**
- plan.md T22: "X5 (repro X5): Rule Engine refused, then 'Analysis failed' reaches the alert region, not `#gc-announcer`" (D-35 B accepted it). `s11-followups.spec.ts` X5 (T22 tests, 81f92f4) asserts exactly that.
- `e2e/tests/admin/a11y/forms.spec.ts:776` (T19, on the base branch, locked per `.kit/verify.env:47`) requires "Quarkel: Analysis failed" exactly once in `#gc-announcer`. plan.md T21 says forms.spec.ts "stays as T19 left it".
- T22's implementation (b588cd1, branch worktree-agent-a48b1f060ab4fd4a6) gives admin e2e 683 passed and 1 failed (that test); `VERIFY fast: PASS`. Tonight the ship branch was left at T21 (539feb0); T22's tests and code sit unmerged on their branches.
**Options:**
  A. A test-writer changes forms.spec.ts:776 to expect the failing row in the alert region (and none in #gc-announcer), then merge 81f92f4 + b588cd1. This matches R21 ("errors use role=alert") and D-35 B.
  B. Drop X5: failed lookups stay polite, and X5's test is changed instead. This contradicts D-35 B.
  (C. defer — T22 and T23 stay parked; S14 inherits them.)
**Recommendation:** A because X5 follows R21 and D-35 B, and the older test predates that decision. Confidence: high.
  What would change it: a ruling that lookup failures are non-urgent status, not errors.
  If it turns out wrong: revert the assertive flag in BulkAddWords.jsx `announceRows` and the one test edit.
**Timeline impact:** A: about 30 min of daytime or S14 work. B: same. C: T22 and T23 move to S14.

### D-42: Where do S13's unfinished T22 and T23 run, and does S13 merge without them?            [blocks: S14 prep (tonight), campaign re-plan]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by lead · **Decided:** 2026-12-09
**Answer (user):** Option A (Trevor, 2026-12-09 S13 check-in): merge S13 as it stands (green at T21); S14 covers T22 (finish, per D-41 A), T23, T24 then T15 from the base, and takes over S13's exit criterion 3. The student AutoComplete Escape bug and T21's first-control-only group marking go to the backlog for T15/S15.
**Unblocked:** S14 prep (tonight), campaign re-plan
**Why it matters now:** S13 stopped all-parked at T21 (T22 parked on D-41, T23 behind it). S14 depends on S13, so tonight's prep needs S13 merged or stacked, and T22/T23 need a stage.
**Context:**
- S13 ship branch is green at T21 (539feb0): admin e2e 678 passed, `VERIFY fast: PASS` (moab checkin, exit 1, 2, 4 pass; exit 3 fails on T22).
- D-41 A (today): T22 needs only the forms.spec.ts:776 edit, then 81f92f4 (tests) + b588cd1 (code) merge; T23 is S (plan.md T23).
- plan.md stage table, S13 row: "If it runs short, the last unfinished task moves to S14 ahead of T15."
- Journal: student AutoComplete has the same Escape bug (no owner); T21 marks only the first control of a radio/checkbox group.
**Options:**
  A. Merge S13 as it stands; S14 covers T22 (finish), T23, T24, T15 from the base; S13's exit 3 moves to S14. The two journal gaps go to the backlog for T15/S15.
  B. Same, but stack S14 on the unmerged S13 branch (one bigger review later).
  C. Insert a new stage for T22 and T23 (16 stages; about a day later).
  (D. defer: T22/T23 stay parked and S14 runs T24 and T15 only.)
**Recommendation:** A because the plan already routes an unfinished S13 task to S14, both are small, and a merged S13 keeps reviews one night each. Confidence: high.
  What would change it: S14 running long (T15 is docs); then T15 alone slips to S15's night.
  If it turns out wrong: S14 parks T15 at the night's end, and the next check-in re-plans.
**Timeline impact:** A: none (forecast 2026-12-11). B: none. C: about a day. D: T22/T23 need a later home.

### D-43: How does D-41 A's edit to the guard-locked forms.spec.ts:776 get made, given tonight's chain T22 → T23 → T24 → T15?            [blocks: S14 approve (tonight), T22, T23, T24, T15]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by lead · **Decided:** 2026-12-09
**Answer (user):** Option A (Trevor, 2026-12-09 S13 check-in): finish T22 in the daytime. Trevor creates .agent/allow-test-edits, the lead merges b588cd1 (with 81f92f4) onto a branch from the base and moves forms.spec.ts:776 to the alert region (D-41 A), runs admin e2e and agent-verify fast, Trevor deletes the override and merges the PR; S14 re-prepped as T23, T24, T15.
**Unblocked:** S14 approve (tonight), T22, T23, T24, T15
**Why it matters now:** the test guard refuses any edit to a test that exists on the base, and the only override is all-or-nothing. If the night meets it, T22 parks, and every later S14 task depends on T22, so the whole night parks.
**Context:**
- `.kit/verify.env:47` PROTECTED_TESTS includes `*.spec.ts` (D-9 A); `forms.spec.ts` is on `feature-gc-2.0-ui`.
- `kit-guard-tests.sh:7,59-79`: blocked unless `.agent/allow-test-edits` exists, which unlocks every test for every agent.
- T22's code (b588cd1) and tests (81f92f4) are finished. On them, admin e2e is 683 passed, 1 failed (that test).
**Options:**
  A. Finish T22 now: you create the override, the lead merges both branches onto a new branch from the base, makes the one-test edit, and runs admin e2e and `agent-verify fast`. You then delete the override and merge the PR. Re-prep S14 as T23, T24, T15. About 30 min, and the guard stays on overnight.
  B. Leave the override in place all night. The guard is then off for T23, T24 and T15 too.
  (C. defer: the night parks at T22 and loses S14.)
**Recommendation:** A, because the guard stays on overnight and you review the one test edit yourself. Confidence: high.
  What would change it: no time today; then B, with this morning's review of every test diff.
  If it turns out wrong: revert one commit.
**Timeline impact:** A: none. B: none. C: S14 slips a night (forecast 2026-12-12).

### D-44: R30 says the builder's mousedown only activates a slot, but it also commits a typed draft. How should T15's M8 and T16's ACR treat 2.5.2?            [blocks: T15 M8/M9, T16 ACR 2.5.2]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-09 by reviewer · **Decided:** 2026-12-10
**Answer (user):** C, Trevor at the S14 check-in (2026-12-10). Keep the slot mousedown and its draft commit as they are (ARCHITECTURE.md section 7, R33). T16's ACRs mark 2.5.2 Pointer Cancellation "Partially Supports" in the student ACR, with the known exception stated plainly: pressing a slot with a typed, uncommitted draft commits it on the down-event; the token's Remove button deletes it (the text does not return to the input) and Escape does not undo it. R30's rationale ("only puts a staged slot into edit mode") is not to be repeated in the ACR as written. The checklist's M8(b)/M9(b) record this as "F (D-44 C)", a known exception, not a fix task before 2027-01-03. Option B (stop a slot press from committing the draft) is backlog B-6, after the deadline.
**Unblocked:** T15 M8/M9, T16 ACR 2.5.2
**Why it matters now:** M8 asks the tester to confirm that nothing is committed on the down-event, and the code does commit. So M8 fails as written, or the ACR states something untrue.
**Context:**
- R30 (requirements.md:202) and design.md:348: the down-event "only puts a staged slot into edit mode".
- `handleSlotActivate` (ConstructSentence.jsx:507) runs on mousedown (:1055) and commits a pending draft. Escape doesn't undo the commit; the token's Remove button (:1133) does.
- Probe F2 (S14 review) confirms it: tokens `["weil","denn"]` after press, move off, release.
- §7 (ARCHITECTURE.md:457) and R33 keep mousedown.
- Guess: 2.5.2's Abort or Undo exception needs completion on the up-event.
**Options:**
  A. Keep the code and correct the rationale in M8 and the ACR. Costs nothing; an auditor may reject it.
  B. Stop a slot press from committing the draft. That means a new task touching §7 code, with regression risk.
  C. Keep the code and mark 2.5.2 Partially Supports, with a known exception.
**Recommendation:** C now, with B after the deadline. Confidence: medium. What would change it: expert advice that a blur commit isn't a down-event function (then A). If it turns out wrong: an audit flags it; C→A is a doc edit.
**Timeline impact:** A and C: none. B: one student task before 2027-01-03.

### D-45: Who fills the manual checklist, given Trevor lacks most of the devices, and what does the 2027-01-03 ACR claim?            [blocks: S15, T16, M4]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-28 by lead · **Supersedes:** D-5 · **Decided:** 2026-12-28
**Answer (user):** A, Trevor (2026-12-28). Claude fills the checklist cells headless Chromium can check (Kbd, 200%, 400%, Spacing, an emulated forced-colours pass, M8, and an accessibility-tree name review for M2-M4), each labelled "automated, headless Chromium". Trevor has a Windows PC and a Mac: he does one screen-reader pass, NVDA with Chrome on Windows (the NVDA-Ch column), plus the real Windows high-contrast (WHC) cells and the colour sign-off C1-C9; VO-mac if time allows. NVDA-FF, VO-iOS, M9 and voice control are "not tested" in the ACR. The external audit (D-5 C) is to come before M5 (2027-04-26). Re-plan: one stage before S15 for Claude's pass.
**Unblocked:** S15, T16, M4
**Why it matters now:** S15 (T16, the ACRs) needs committed manual results, and none exist 6 days before M4. D-5 A assumed Trevor runs NVDA, VoiceOver, Windows high contrast and voice control himself; he doesn't have those devices.
**Context:**
- The checklist is 72 states x 9 columns (Kbd, NVDA-FF, NVDA-Ch, VO-mac, VO-iOS, 200%, 400%, Spacing, WHC), plus M1-M11, C1-C9 and a voice-control spot check (docs/accessibility/manual-checklist.md).
- Headless Chromium on this box can do Kbd, 200%, 400% and Spacing, an emulated forced-colours pass (not real Windows HCM), M8 with a real mouse sequence, and an accessibility-tree review of names, roles, headings and live regions for M2-M4. That is roughly half the cells. It can't run NVDA, VoiceOver or voice control, and can't sign off colour for a human (C1-C9).
- M4 is an internal target; the legal date M5 is 2027-04-26 (D-4). D-5 recommended C (an external audit before M5).
- WCAG doesn't require any particular screen reader; the AT matrix is this checklist's choice (R1, T15).
**Options:**
  A. Claude fills the automatable cells, each labelled "automated, headless Chromium"; Trevor does one screen-reader pass with whatever he has (one browser and screen reader pair) plus C1-C9; the ACR lists the other pairs as not tested. Re-plan: one extra night before S15.
  B. Claude's pass only; every AT column "not tested". The ACR is weaker: no screen-reader evidence at all.
  C. Keep D-5 A: Trevor borrows the devices and runs everything. M4 slips.
**Recommendation:** A, then D-5 C's external audit before M5, because it gets real evidence for half the matrix in a night and keeps the self-attested claim honest. Confidence: medium.
  What would change it: Trevor has no device with any screen reader (then B now, audit before M5). If it turns out wrong: the external audit finds screen-reader failures, fixed before M5.
**Timeline impact:** A: M4 holds if failures are few (guess), else a few days. B: none. C: days to weeks (guess).

### D-46: How is S15's parked T25 finished?            [blocks: S15, S16]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-28 by lead · **Decided:** 2026-12-28
**Answer (user):** A, Trevor (2026-12-28): the lead finishes T25 in the day session: merge e56cc41, rerun the recorder, look at the modal-preview crash, review, hand-off, exit criteria.
**Unblocked:** S15
**Why it matters now:** S16 depends on S15, which can't merge while T25 is parked, and the campaign is on day 22 of 28 with M4 on 2027-01-03.
**Context:**
- T25 parked on a guard refusal of an optional read-only lookup (`git -C $M`), not on the work (Hawthorne report 20261228T165232Z; journal 2026-12-28T18:42).
- The recorder is on the ship branch at cf470ad (VERIFY fast PASS). The 72-row results file is e56cc41 on worktree-agent-a8ecf185ce8931f78, unmerged.
- The ship recorder run had 130 passed, 2 failed (page crash on admin/modal-preview); the worktree run had 132 passed (journal 2026-12-28T18:43).
- Not done: review, hand-off, exit criteria 1, 2, 3, 5.
**Options:**
  A. The lead finishes it in the day session: merge e56cc41, rerun the recorder, look at the crash, review, write the hand-off, record the exit criteria. About an hour; the night stays free.
  B. Re-run S15 overnight: costs a night (day 23), and the crash stays unexplained until morning.
**Recommendation:** A because only finishing work is left. Confidence: high.
  What would change it: the crash turning out to need app changes (then it becomes a fix task). If it turns out wrong: the review finds the results unreliable; cost is a re-run.
**Timeline impact:** A: none. B: one night.

### D-47: Is S16 split so the automated pass's fixes run before Trevor's manual cells are in?            [blocks: S16, tonight, campaign, re-plan]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-28 by lead · **Decided:** 2026-12-28
**Answer (user):** A, Trevor (2026-12-28): split S16. New S16 fixes the four automated failures; S17 takes the fixes from Trevor's cells, then T16 ACRs. Re-plan needs moab approve.
**Unblocked:** S16, tonight, campaign, re-plan
**Why it matters now:** S16 as planned (campaign.md "### S16") needs Trevor's NVDA-Ch, Windows high contrast and C1-C9 cells committed before fix tasks are added, so no stage could run tonight.
**Context:**
- T25's results file lists four candidate fixes found without Trevor (manual-results-2026-12-28.md, "Failures, as candidate fix tasks"): calendar-day focus ring (2.4.7), "Filters" named "Filter menu" (2.5.3), date inputs named by placeholder (1.3.1, 2.5.3), no forced-colors rules (WHC).
- T16 (ACRs) depends on Trevor's cells (plan.md "### T16.").
- Day 22 of 28; M4 2027-01-03; moab forecast 2026-12-30 before this.
**Options:**
  A. Split: new S16 = fix tasks for the four automated failures (tonight); S17 = fixes from Trevor's cells, then T16 ACRs. Trevor's manual pass runs in parallel. Re-plan, needs moab approve.
  B. Keep one S16: it waits for Trevor's cells; no stage tonight.
**Recommendation:** A because it uses tonight and takes Trevor's pass off the critical path for the known fixes. Confidence: medium.
  What would change it: Trevor's results finding failures that overlap the same files (then one stage is simpler). If it turns out wrong: S17 re-touches the same SCSS; small cost.
**Timeline impact:** A: none, likely gains a day. B: at least one night.

### D-48: S17 needs Trevor's manual cells first, and they are still blank. When does S17 run?            [blocks: S17, tonight's prep]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-28 by lead · **Decided:** 2026-12-28
**Answer (user):** A, Trevor (2026-12-28): no stage tonight. By day, Trevor merges S16, does T29 with his test-edit override, and does his manual pass (NVDA-Ch, Windows HC, M5-M7, C1-C9). The next check-in adds fix tasks for his cells as a re-plan, then preps S17.
**Unblocked:** tonight's prep
**Why it matters now:** S17's first exit criterion needs fix tasks for Trevor's cells added at a check-in before S17 runs, and T16 depends on T29, which runs by day. Right now none of those are done, so S17 can't run as planned tonight.
**Context:**
- `manual-results-2026-12-28.md` line 9: NVDA-Ch, Windows HC, M5-M7 and C1-C9 are still to be added. Every NVDA-Ch cell is blank.
- campaign.md "### S17": T29 is merged by day first (D-47 A), and fix tasks for Trevor's cells are added as a re-plan.
- S16 isn't merged yet. Day 23 of 28. M4 is 2027-01-03. Moab forecasts 2026-12-30.
- The risk table says Trevor's pass has already slipped once.
**Options:**
  A. Wait: no stage tonight. By day, Trevor merges S16, does T29 (with his test-edit override) and his manual pass. The next check-in adds fix tasks and preps S17. Costs one night.
  B. Split again: S17 tonight drafts the ACRs from Claude's evidence, with Trevor's columns marked pending. A new S18 takes the fixes from his cells and finishes the ACRs. This is a re-plan (`moab approve`), it needs T29 merged tonight, and S18 reworks the ACRs.
  C. Run S17 tonight as is and mark Trevor's columns "not tested". This walks back D-45 A, and the claim gets weaker.
**Recommendation:** A, because it touches the ACRs once and has no moving parts tonight. Confidence: medium.
  What would change it: Trevor can't do his pass by 2026-12-30. Then choose B.
  If it turns out wrong: a second idle night shows up at the next check-in. Switch to B then.
**Timeline impact:** A: about 1 day (forecast about 2026-12-31). B: about +0.5 day net, plus one extra stage. C: none.

### D-49: How does the results file record the failures S16 fixed, before T16 cites it?            [blocks: T16, S17]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-28 by lead · **Decided:** 2026-12-28
**Answer (user):** A, Trevor (2026-12-28): amend manual-results-2026-12-28.md in place, as the first step of T16. Fixed cells become "F (emulated) → P (emulated, S16 retest c85cd3a)", and a "Retest after S16" section maps each fix to its spec. The cells for B-14, B-15 and B-16 stay F.
**Unblocked:** T16, S17
**Why it matters now:** `manual-results-2026-12-28.md` still shows F for every state that T26-T28 fixed. Left alone, it makes the ACR contradict the file it cites.
**Context:**
- S16 evidence, "Needs attention": the file wasn't edited. The recorder rerun at `c85cd3a` (copies in `.agent/evidence/s16-recorder/`) clears fixes 1, 3 and 4.
- Still failing after S16: the shortcuts button ring (B-14), the Publish checkbox and calendar days in forced colours (B-15), and keyboard date choice dropping focus (B-16).
- Fix 2 ("Filter menu") waits for T29.
- Forced colours were only emulated in Chromium. Trevor's Windows cells are still to come.
**Options:**
  A. Amend in place. Each fixed cell becomes `F (emulated) → P (emulated, S16 retest c85cd3a)`, and a "Retest after S16" section maps each fix to its spec. One file for T16 and for Trevor's cells, with the history kept.
  B. A new `manual-results-2026-12-29.md` holds only the retested states, and the original stays as the dated record. T16 cites both files.
  C. Leave the file alone and let the ACR explain the difference. A reader of the file sees failures that no longer exist.
**Recommendation:** A, done as the first step of T16 in S17. It keeps one source and the audit trail, and the B-14 to B-16 cells stay F. Confidence: high.
  What would change it: the file must stay frozen as a signed audit record. Then choose B.
  If it turns out wrong: easy to undo in git.
**Timeline impact:** none for any option.
