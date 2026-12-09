### D-?: Which test wins for a failed bulk-add lookup, X5 (alert region) or the older forms.spec.ts R21 test (#gc-announcer)?   [blocks: T22 verify, S13]  [reversible: yes]
**Why it matters now:** two locked tests contradict each other, so `npm run test:e2e -- --project=admin` cannot be fully green. The result is 683 passed and 1 failed. I implemented X5 as the task and plan.md specify; the older test now fails.
**Context:**
- `e2e/tests/admin/a11y/s11-followups.spec.ts` X5 requires "Analysis failed" in the alert region and forbids any polite `#gc-announcer` entry that matches the failure text or contains the word.
- `e2e/tests/admin/a11y/forms.spec.ts:776` ("a dictionary bulk-add lookup announces each row's result through #gc-announcer, one announcement per row") requires the failing word "Quarkel" to be announced exactly once in `#gc-announcer` with "Analysis failed" (lines 803-811). Observed log: `alert@69: Quarkel: Analysis failed`, so its polite hits are 0.
- The two cannot both pass for the same row. Announcing in both regions would satisfy forms.spec.ts but fail X5.
- Source: apps/admin/src/pages/dictionary/BulkAddWords.jsx `announceRows`. D-35 B and plan.md T22 say failed lookups are assertive.
**Options:**
  A. Update forms.spec.ts:776 so the failing row is expected in the alert region (a test-writer task; the test file is locked for me). Matches R21 "errors use role alert". Costs one small test edit.
  B. Drop X5 and keep failed lookups polite. Contradicts R21 and D-35 B.
  C. Defer: leave the one red test and ship T22 as is. The admin e2e stays red until A.
**Recommendation:** A, because X5 follows the requirement and the older test predates it. Confidence: high. What would change it: a spec ruling that lookup failures are non-urgent. If wrong: revert the assertive flag in `announceRows` (one line).
**Timeline impact:** A: a few minutes of test-writer work. B or C: S13 verify stays red.
