# Decisions — vm-deploy

Every question put to Trevor, and his answer. Managed by `kit-status decision`; answer with `/decide vm-deploy`.

### D-1: Should a successful update to any release clear `bad.revision`?            [blocks: nothing, can take the default]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-ship · **Decided:** 2026-11-08
**Answer (Trevor):** A successful update never clears bad.revision; only the next failed release overwrites it, as R11 says. plan.md item 7.
**Unblocked:** nothing, can, take, the, default
**Why it matters now:** R11 and the plan disagree and the code follows the plan, so a release known to be bad can deploy a second time after a pin and unpin.
**Context:** requirements.md R11 says skip that revision "until a newer one appears". plan.md step 12 and test U22 delete `bad.revision` on every success (`deploy/vm/gc-update.sh:297`). The updater can't order revisions. The skip only fires on an exact match, so a newer revision deploys either way. Repro: `.agent/review/ship/repros/updater.test.js` F5.
**Options:**
  A. Never clear it; only the next failed release overwrites it. Matches R11. A one-line removal plus U22 and one mutation row. Retrying a skipped release still means deleting the file by hand.
  B. Keep the plan: no code change. After a pin and unpin, the bad release costs one more dump, one bad `up`, about 2 minutes unhealthy and one rollback.
  C. Defer: same as B.
**Recommendation:** A because it is less code and exactly what R11 says. Confidence: high.
  What would change it: wanting a success to mean "forget all earlier failures". If it turns out wrong: a stale file skips one revision, and the log line says how to clear it.
**Timeline impact:** none, for every option.

### D-2: Accept the full-disk recovery limit (review F10), or fix it before merge?  [blocks: vm-deploy verified phase]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-verifier · **Decided:** 2026-11-09
**Answer (Trevor):** Accept the full-disk recovery limit (F10, F10b). No code change. plan.md item 8 and Accepted limit.
**Unblocked:** vm-deploy, verified, phase
**Why it matters now:** F10 is a confirmed finding still open, so the gate stays NOT READY until you rule. Only the lead has accepted it.
**Context:** If recovery can't write the override, `deploy/vm/gc-update.sh:204` logs `reapply-failed reason=state-write`, exit 1, with no `up`, even when the bytes it needs are on disk (F10, F10b red at ddc608b). It takes a crash or failed rollback `up`, then a full disk, and recovers once space returns (U40). After round 2, plan.md's "must never leave a known-unhealthy release deployed" was narrowed to an "Accepted limit".
**Options:**
  A. Accept — no code change. An unhealthy release can run until space returns.
  B. Fix — reviewer's suggestion: use the rollback file, or `up` when the override already matches. A few lines plus tests, which need review.
  (C. defer — the gate stays NOT READY.)
**Recommendation:** A because it takes a double failure, is logged, and recovers by itself. Confidence: medium.
  What would change it: `/var/lib/gc` on a different filesystem from Docker's data, so `up` still works. Same-filesystem is a guess.
  If it turns out wrong: `reapply-failed` every 5 minutes in the journal; free space, and B can land later.
**Timeline impact:** A: none. B: under a day (estimate, no history). C: merge waits.

### D-3: Who signs off the fixes made after round 2 (e57d66b..ddc608b)?  [blocks: vm-deploy verified phase]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-verifier · **Decided:** 2026-11-09
**Answer (Trevor):** Run a delta-only third review. It ran on e57d66b..daa9679 and approved at 2364c16.
**Unblocked:** vm-deploy, verified, phase
**Why it matters now:** web-ship allows one re-review, which ran at e57d66b. Only the lead has reviewed the final fixes, and the review file still opens `fix-needed` with six `- [confirmed]` lines, so the gate can't pass on it.
**Context:** The delta is 18 added and 6 removed script lines plus tests. The verifier re-ran the repros, played 10 real mysqldump 8.0.46 failures through the script (no leak) and re-ran the one unproven mutant (killed). That is checking, not review. Round 2 found two defects that round 1's fixes introduced (octal keep, unguarded `rm`). Merging deploys nothing until D3 to D5 exist (plan.md item 11).
**Options:**
  A. Round 3, delta only — web-reviewer plus Codex, then re-run this gate. About an hour of agent time (estimate).
  B. Waive — accept lead-plus-verifier checking. No extra time. A flaw could go unseen until D3 to D5.
  (C. defer — stays NOT READY.)
**Recommendation:** A because the last fix round introduced defects only review caught, and these scripts will run as root. Confidence: medium.
  What would change it: a plan to review `deploy/vm/` again when D3 to D5 land, which makes B cheap.
  If it turns out wrong: A costs an hour; B's flaw would surface at VM check or in the journal.
**Timeline impact:** A: same day. B: none. C: merge waits.
