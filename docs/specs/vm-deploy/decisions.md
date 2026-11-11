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

### D-4: Should D3 to D7 run tonight, before gc-api exists?            [blocks: D3, D4, D5, D6, D7]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-planner · **Decided:** 2026-11-09
**Answer (Trevor):** A: run all five tonight.
**Unblocked:** D3, D4, D5, D6, D7
**Why it matters now:** The spec's approval doesn't cover these tasks, so a run can't start them without your say. Guessing yes builds deploy files nobody approved; guessing no loses a night.
**Context:**
- `requirements.md:3-7` approves D1 and D2 only: "D3 to D7 wait for `docs/specs/gc-api/`, which is unapproved and unbuilt". `tasks.md:3`: "Starts after gc-api's A8". gc-api was approved today and is still unbuilt.
- The run has no cross-spec dependencies, so `ship/vm-deploy` won't contain `apps/api`.
- Tonight can prove: static tests, real `docker compose config`, `smoke.sh` against stubs, and a real build of both bundles.
- Tonight can't prove: any image build or boot, `nginx -t`, hadolint, GHCR or the smoke run. No Docker daemon, no push (plan.md, "Morning actions").
- Nothing can deploy: `publish.yml` runs only on a push, and a run never pushes.
**Options:**
  A. Run all five. Everything is ready for the first CI run after gc-api merges. Some files are unproven until then.
  B. Run D3, D4 and D6; hold D5 and D7 until gc-api is green. Smaller unproven surface, one more session later.
  (C. defer: all five wait for A8. Nothing is unproven, and M3 waits longest.)
**Recommendation:** A because merging deploys nothing and the first CI run catches what tonight can't. Confidence: medium.
  What would change it: expecting gc-api's start command or env names to change. If it turns out wrong: a red CI run, fixed on the branch before merge.
**Timeline impact:** A none; B one extra session before M3; C moves M3 by however long A8 takes.

### D-5: Should the `gc-web` image turn Vocab Recycle on?            [blocks: D3]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-planner · **Decided:** 2026-11-09
**Answer (Trevor):** B: turn it on. REACT_APP_RECYCLE_VOCAB=true in deploy/web.Dockerfile and R3. Trevor chose this over the recommendation.
**Unblocked:** D3
**Why it matters now:** D3 fixes the image's build values tonight, and D3's test pins them. R3 doesn't mention this flag, while vocab-recycle's condition for turning it on is now met.
**Context:**
- vocab-recycle R0 and open question 1: admin's Recycle controls stay hidden in production builds, and the flag "is turned on once the backend stores the fields".
- `apps/admin/src/utils/recycleUtils.js:19-23`: unset means off in a production build; `"true"` means on.
- gc-api R5 stores the fields. `gc-web` only ever talks to gc-api, never to the old API.
- R3 lists the build values exactly and leaves this one out. It was written before gc-api's R5 (a guess from the dates).
**Options:**
  A. Keep R3 as written: unset, so Recycle stays hidden at launch. No spec change. Instructors can't use it until a later one-line image change.
  B. Set `REACT_APP_RECYCLE_VOCAB=true` in `deploy/web.Dockerfile` and amend R3. The feature ships with the first image. Less tested: it has only ever run against the mock until gc-api's differential test.
  (C. defer: same as A. Default if nobody decides.)
**Recommendation:** A because launch already changes the backend, and a feature can follow once real data has been checked. Confidence: medium.
  What would change it: instructors expecting Recycle on day one. If it turns out wrong: a one-line change, picked up by the next image.
**Timeline impact:** none, for every option.

### D-6: How do we prove `publish.yml` on a branch, given `workflow_dispatch` can't start it there?            [blocks: D5]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-planner · **Decided:** 2026-11-09
**Answer (Trevor):** A: add ship/vm-deploy to on.push.branches.
**Unblocked:** D5
**Why it matters now:** D5's test pins the workflow's triggers tonight. The proof `tasks.md` names may not be possible, and `main` must not be the first place this workflow runs.
**Context:**
- `tasks.md` D5 proves it with "a `workflow_dispatch` run on the branch".
- GitHub's docs (events reference, read 2026-11-09): the Run workflow button needs the file on the default branch; API and CLI dispatch to any branch work "once a workflow has run at least once".
- `main` (9c985ac) has no `publish.yml` and gets one only when all this work merges there.
- Any run on a branch pushes `sha-<sha>` images to GHCR. Only `main` tags reach the VM, and `promote` is gated to `main`.
**Options:**
  A. Add `ship/vm-deploy` to `on.push.branches`. Your push starts it, stopping after `smoke`. Costs CI minutes on each push, and it's red until gc-api merges. The trigger goes dead when the branch is deleted.
  B. Land a stub `publish.yml` on `main` first, then dispatch. Follows the spec, but needs a separate PR to `main` and is untested when it lands.
  (C. defer: keep `main` and `workflow_dispatch` only. First real run is on `main`, with `promote` live. Default if nobody decides.)
**Recommendation:** A because it proves the real file before `main` without touching `main`. Confidence: high.
  What would change it: not wanting `sha-` images pushed from a branch. If it turns out wrong: delete one line; stray images do nothing.
**Timeline impact:** A none; B about an hour; C risks a broken first promotion before M3.

### D-7: What should AGENTS.md's "never serve a production build locally" rule say now?            [blocks: D7]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-planner · **Decided:** 2026-11-09
**Answer (Trevor):** A: narrow the rule, with the exact text in the brief.
**Unblocked:** D7
**Why it matters now:** `tasks.md` D7 says "Trevor to approve the wording", and nobody can at night. Replacing the rule outright would be wrong: plain builds still reach the old API.
**Context:**
- `apps/*/.env.example` sets `REACT_APP_BASE_API_PROD` to the production API, so `npm run build` output still targets it (`AGENTS.md:171`).
- `.kit/deny-commands` blocks `serve` and `http-server` for that reason. A run can't edit it, and it stays correct under A.
- Only `gc-web` differs: built with `/api` and `/rules`. Both bundles were built that way today; neither contains the API host.
- It still loads Google Fonts (admin) and an unpkg script (student), so "only its own origin" would be false.
**Options:**
  A. Narrow the rule. `AGENTS.md:192-193` becomes:
  "- Never send requests to `grammarcruncher.languages.ufl.edu`, and never serve the output of `npm run build` locally: built from `.env.example`, it talks to the production API. Both are in `.kit/deny-commands`. The `gc-web` image is the exception: `deploy/web.Dockerfile` builds with `/api` and `/rules`, so its API and Rule Engine calls go only to the origin that served it (R3, enforced by `deploy/check-bundle.sh`). Booting it locally through `deploy/compose.dev-proxy.yml` on 127.0.0.1 is allowed; agents can't, because the sandbox has no Docker socket."
  B. Replace the rule, as `tasks.md` says. Shorter, but it invites serving a plain build, and leaves the deny entry unexplained.
  (C. defer: D7 keeps today's line and everything else lands. The rule then wrongly forbids the smoke stack.)
**Recommendation:** A because the hazard still exists for plain builds. Confidence: high.
  What would change it: `.env.example` no longer naming production. If it turns out wrong: one line.
**Timeline impact:** none, for every option.

### D-8: Should nginx redirect `/admin` (no trailing slash) to `/admin/`?            [blocks: none, D3 follows the plan]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by hawthorne · **Decided:** 2026-11-09 · **Decided:** 2026-11-10
**Answer (Trevor):** Option B (changes Hawthorne's A). Trevor: "please redirect /admin to /admin/ if a user types in /admin that should take them to the admin app"
**Unblocked:** D3, follows, the, plan
**Answer (Hawthorne, review in the morning):** Option A. Follows the approved plan's table as written and changes nothing; recorded so Trevor can review it, since the delegation rules don't list this kind of question.
  To reverse: Add `location = /admin { return 301 /admin/; }` to deploy/nginx.conf and allow six locations in images.test.js I10. (cost: One nginx line, one test edit and an image rebuild.)
**Unblocked:** D3, follows, the, plan
**Why it matters now:** D3 builds nginx.conf tonight from a table the tests pin. As written, an instructor typing `/admin` probably gets the student app rather than admin. Nothing breaks if this waits for the first real boot.
**Context:** plan.md D3's location table has `/admin/` and `/`, with `try_files $uri /index.html` on `/`, so `/admin` falls to `/` (read from plan.md lines 971-976). `try_files $uri` won't match a directory, so no redirect happens (a guess from nginx's documented behaviour: nothing can run here, as there is no Docker). R14's smoke and design.md:76 only name `/admin/`. No data path is involved.
**Options:**
  A. Build the table as planned, and check `/admin` at the first real boot. No change tonight; instructors may see the wrong app at that one URL until fixed.
  B. Add `location = /admin { return 301 /admin/; }` now. One line, but it's outside the approved table, and `images:` I10 pins exactly five locations, so tests would change too.
**Recommendation:** A because the plan was approved as written and changing it needs Trevor. Confidence: medium.
  What would change it: instructors being given bare `/admin` links. If it turns out wrong: the VM check shows the student app at `/admin`; adding B is one nginx line plus one test.
**Timeline impact:** none for either option.

### D-9: Should gc-api (merged as #13) be merged into `ship/vm-deploy` before tonight's review?            [blocks: vm-deploy spec-complete step (review, verifier)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-11 by claude · **Decided:** 2026-11-11
**Answer (Trevor):** A (Trevor, 2026-11-11, at /hawthorne prep): merge the updated base (gc-api, #13) into ship/vm-deploy now, attended; keep both sides of the AGENTS.md and README.md conflicts. Tonight's run does only the spec-complete step.
**Unblocked:** vm-deploy, spec-complete, step, (review, verifier)
**Why it matters now:** D3 to D7 were built before gc-api existed (D-4). A review without gc-api checks the images, compose file and `publish.yml` against an `apps/api` that isn't there.
**Context:** Base `feature-gc-2.0-ui` (bef4b5e) now has PR #13. `git merge-tree` finds conflicts only in `AGENTS.md` (Layout `scripts/` row, Testing paragraph) and `README.md` (paths and CI tables). plan.md "Morning actions" step 3: keep both sides. D7's `repo-docs.test.js` pins this text. plan.md "What gc-api must provide" lists 7 assumptions to check.
**Options:**
  A. Merge now, with Trevor here: resolve, `agent-verify fast`, commit on `ship/vm-deploy`. Tonight's review checks against real `apps/api`.
  B. A plan task for tonight: conflicts resolved unattended.
  C. Review without gc-api: integration review moves to another run.
**Recommendation:** A, because it's docs-only and small, and Trevor should see it. Confidence: high.
  What would change it: the merge breaking a non-docs test. If it turns out wrong: `git reset --hard 5a049bc` on `ship/vm-deploy`; nothing pushed.
**Timeline impact:** A none; B about 30 min more run; C a later run.
