### D-<n>: What target dates should M1-M4 have, given the legal date M5 is 2027-04-26?            [blocks: none (forecasting only)]  [reversible: yes]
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
