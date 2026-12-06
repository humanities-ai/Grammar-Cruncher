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
**Status:** decided · **Raised:** 2026-12-06 by spec · **Decided:** 2026-12-06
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
