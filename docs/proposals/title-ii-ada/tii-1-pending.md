### D-<n>: May the a11y gate mark not-yet-fixed page states as expected failures (`test.fail()`) until their fix lands?            [blocks: T2]  [reversible: yes]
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
