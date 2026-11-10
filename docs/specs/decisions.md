# Decisions — repo

Every question put to Trevor, and his answer. Managed by `kit-status decision`; answer with `/decide repo`.

### D-1: What should tonight's Hawthorne run include, given D-7 still keeps Docker out of the sandbox?            [blocks: hawthorne init]  [reversible: yes]
**Status:** superseded · **Raised:** 2026-11-10 by hawthorne-prep · **Superseded:** 2026-11-10
**Superseded (Trevor):** Superseded the same day by gc-api D-9 (Trevor, 2026-11-10): tonight's run takes both specs, and gc-api runs A4 to A8 with a sandbox exclusion for scripts/test-db.sh, so A4 no longer needs a park note.
**Why it matters now:** `hawthorne init` takes the slug list. If gc-api is included with no guidance, A4 fails its verify on `scripts/test-db.sh` (exit 3, no Docker) and the lead retries it up to 3 times for nothing.
**Context:**
- vm-deploy: 7/7 tasks merged on `ship/vm-deploy`; only the spec step (full, diff, web-reviewer, web-verifier) is left, which last night's 8h budget cut off (`.agent/hawthorne/run-20261109T093953Z.md`).
- gc-api: 5/10 done (`kit-status gc-api --line`). Next is A4, then A5 → A7 → A8 → A9, each verified by `agent-verify fast && scripts/test-db.sh` (gc-api plan.md:310-359).
- gc-api D-7 (decided, B): no sandbox exclusion. It stays decided. Trevor has since read and run `test-db.sh` (A3 merged 02e1057, with fix c1b568d), but A4-A8's new tests would still be unread code outside the sandbox, so D-7's reasoning holds.
- Only A3's plan section says "park at test-db.sh exit 3, don't fail" (plan.md:265). A4's doesn't.
- Last night: A3 written unattended, parked; this morning's attended run found one bug (c1b568d).
**Options:**
  A. vm-deploy only. Cheapest; gc-api A4-A8 wait for an attended /web-ship. Nothing unverified is produced.
  B. vm-deploy plus gc-api A4, with the delegation file saying test-db.sh exit 3 means park `--kind blocked`, no fail/retry. A4's tests and code are on a branch by morning for you to verify attended, as A3 was. A5 onward still wait. A bit more spend; A4 is written blind against the database.
  (C. defer: running both specs with no guidance burns A4's retries, then parks it anyway.)
**Recommendation:** B, because it repeats the A3 pattern that worked and shortens tomorrow's attended session to verify-and-fix. Confidence: medium.
  What would change it: if you'd rather A4 be written while iterating against a real database (then A).
  If it turns out wrong: A4's branch needs more fixing than a fresh attended write would. Cost: one discarded branch.
**Timeline impact:** A: M2 waits for attended A4-A8. B: same, minus A4's writing time.
