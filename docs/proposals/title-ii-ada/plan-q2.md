### D-<n>: Should S5 (T7) and S9 (T13) each become two nights?            [blocks: S5, S9 (campaign re-plan)]  [reversible: yes]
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
