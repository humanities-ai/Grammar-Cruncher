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

### D-2: How should vm-deploy's spec-complete step run, given `hawthorne next` never schedules it?            [blocks: vm-deploy review and verifier]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-11 by claude · **Decided:** 2026-11-11
**Answer (Trevor):** A (Trevor, 2026-11-11): patch hlib/run.sh:283 so a spec with no tasks in the run gets its spec step; back up run.sh first; re-init, dry-run, overlay, approve.
**Unblocked:** vm-deploy, review, and, verifier
**Why it matters now:** Run 20261111T055313Z stopped "all-done" after one `hawthorne next`, doing nothing; 20261110 skipped the same step. Rerunning unchanged repeats it.
**Context:** `hlib/run.sh:235-236`: `init` imports only tasks not yet done, so vm-deploy (7/7 done before tonight) gets 0. `hlib/run.sh:283`: `next` offers `action: "spec"` only when the run holds at least one done task of that spec. Zero tasks, so it skips to `stop("all-done")`. The kit isn't a git repo.
**Options:**
  A. Patch line 283 to also offer the spec step when the run holds no tasks of that spec (init only does that when all are done). Back up `run.sh` first, then re-init, dry-run, overlay, approve; Trevor runs `hawthorne start`. About 5 minutes.
  B. Leave the kit; run the step attended now with `/web-ship` steps 7 to 9 (2-3 hours, prompts need Trevor).
  C. Leave it; Trevor fixes the kit himself, and the review waits.
**Recommendation:** A, because it's a one-condition change that fixes tonight and future runs. Confidence: high.
  What would change it: another kit consumer depending on the skip. If it turns out wrong: `next` would offer a spec step too early; restore `run.sh.bak`.
**Timeline impact:** A: tonight. B: tonight, attended. C: the vm-deploy review moves to another night.

### D-3: How should the deploy harness stop picking up Claude Code's rm-guard as the "real" rm?            [blocks: title-ii-ada S15 prep (tonight), every agent-verify fast inside Claude Code]  [reversible: yes]
**Status:** decided · **Raised:** 2026-12-28 by lead · **Decided:** 2026-12-28
**Answer (user):** A, Trevor (2026-12-28). REAL_TOOL resolves mktemp, mv and rm with PATH=/usr/local/bin:/usr/bin:/bin (the fake world's own system dirs), so Claude Code's rm stand-in is never taken for the real rm. One line in deploy/vm/test/gc-update.test.js; no assertion changed; edited in the daytime under .agent/allow-test-edits.
**Unblocked:** title-ii-ada S15 prep (tonight), every agent-verify fast inside Claude Code
**Why it matters now:** `agent-verify fast` fails on the base inside Claude Code, so Hawthorne's preflight refuses S15, and every task verify tonight would fail the same way.
**Context:**
- Since 2026-12-24 Claude Code puts an rm stand-in first on PATH (`~/.claude/rm-guard/<hash>/rm`, a sh script that runs "the next rm on PATH").
- `deploy/vm/test/gc-update.test.js:66-68` resolves REAL_TOOL with `command -v` on the caller's PATH, so it gets the stand-in; inside the fake world's PATH (`:445`, bin + /usr/local/bin:/usr/bin:/bin) the stand-in exits 126, and test 109 (fakeTool, `:733`) fails. With the stand-in stripped from PATH the test passes.
- The file is guard-locked (`PROTECTED_TESTS` `*.test.js`); a daytime edit needs `touch .agent/allow-test-edits` (as for D-43 in title-ii-ada).
**Options:**
  A. Resolve REAL_TOOL with PATH set to `/usr/local/bin:/usr/bin:/bin`, the fake world's own system dirs. One line; no assertion changes. Needs the override for one edit.
  B. Leave the test and turn the rm-guard off in Claude Code. Weakens a safety guard in every session.
  C. Defer: S15 doesn't start tonight; M4 slips about a day.
**Recommendation:** A, because the harness means the system's rm, and its fake world already uses those dirs. Confidence: high.
  What would change it: a VM where rm lives elsewhere (Debian 13 has /usr/bin/rm). If it turns out wrong: the 369 deploy tests fail at once on that machine; undo is the same one line.
**Timeline impact:** A: none. B: none. C: about a day.
