# Decisions — gc-api

Every question put to Trevor, and his answer. Managed by `kit-status decision`; answer with `/decide gc-api`.

### D-1: Should gc-api's branch also make admin show rejected requests?            [blocks: A10, spec approval]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-spec · **Decided:** 2026-11-09
**Answer (Trevor):** A: fix here. Add task A10 to gc-api's branch.
**Unblocked:** A10, spec, approval
**Why it matters now:** gc-api adds 401, 403 and 400 responses, and admin shows nothing for any of them. An instructor whose session expires clicks Save, sees no change, and may leave believing it saved.
**Context:**
- `apps/admin/src/actions/HTTP-requests/*.js`: 55 `.then`, 0 `.catch`. `apps/admin/src` has no interceptor or `validateStatus` (grep, 2026-11-09). Axios rejects non-2xx, so `submissionMSG`'s error branch never runs.
- The 2026-10-28 draft said "neither app changes" and "the apps show their usual error alert". The second is false.
- Bare axios also serves the Rule Engine, which must keep degrading quietly, so a global handler must filter by URL.
**Options:**
  A. Add task A10 here: one axios interceptor for backend URLs. It shows `MSG` in the alert banner, and a 401 says the session expired and to sign in from a new tab. No reload, which would lose the form. About 50 lines plus an e2e spec. Only the student app stays unchanged.
  B. Same fix as a separate spec, required before cutover. Cleaner scope, but easy to miss.
  C. Leave it. No app change; saves can fail silently in production.
**Recommendation:** A, because gc-api creates these failures and they should land together. Confidence: high.
  What would change it: Shibboleth sessions outlasting any working day (ask the Shibboleth dev), though 403 and 400 still need it. If it turns out wrong: delete one file.
**Timeline impact:** A adds about half a day before M2; B adds the same before M4; C none.

### D-2: Who counts as an instructor at launch, given UF documents no department attribute?            [blocks: A6, vm-deploy D4 env file]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-spec · **Decided:** 2026-11-09
**Answer (Trevor):** Lets just, for now, allow anyone who is a staff or faculty to access the admin page. No writing individual emails or whatever
**Unblocked:** A6, vm-deploy, D4, env, file
**Why it matters now:** You chose "LLC department" on 2026-10-28 (requirements, Decision 7). New facts may make that unbuildable as written, and R14 fixes the rule's shape.
**Context:**
- UF's SSO page names `primary-affiliation` (Staff, Student, Guest, Faculty; `STAFF|FACULTY` in its example), `mail`, `glid` and multivalued `UFAD_Groups`. It names no department attribute and says SP-unique data isn't supported. Not a full catalog, so UF IAM must confirm.
- The draft's R14 compares exact lowercase values, so `FACULTY` would never match.
- Guess: grad TAs may have primary affiliation Student, so an affiliation test could exclude them.
- The rule lets every LLC instructor edit the shared dictionary, Spanish and French included.
**Options:**
  A. Launch on the `GC_INSTRUCTORS` allow-list. Keep one configurable header-plus-values rule, case-insensitive, off until values are known; it takes a department or a UFAD group with no code change.
  B. Require the department rule before launch. Matches the decision, but blocks cutover on UF's answer.
  C. Allow-list only. Simplest; each instructor needs an env edit and restart.
**Recommendation:** A, because code and launch stop depending on UF's answer. Confidence: medium.
  What would change it: UF IAM confirming a department attribute covering TAs (then enable it). If it turns out wrong: a config change.
**Timeline impact:** A none; B moves M4 by UF's response time (unknown); C none.

### D-3: How do agents get a throwaway MySQL to test against?            [blocks: A3, A4, A5, A7, A8]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-spec · **Decided:** 2026-11-09
**Answer (Trevor):** A: test-db.sh + Docker.
**Unblocked:** A3, A4, A5, A7, A8
**Why it matters now:** Five of the ten tasks verify against real MySQL, and without one agents can't prove them. This also decides what `/web-ship` or `/hawthorne` must have approved up front.
**Context:**
- This box has no `mysqld`. `docker` is installed and `/etc/group` lists trevorgross, but inside Claude Code's sandbox the socket answers "permission denied" (checked 2026-11-09).
- `libaio` isn't in the linker cache, so MySQL's official tarball probably won't start (guess, not tried).
- Agents never push (WEB-RULES), so CI-only means you push for every test run.
- Docker socket access is equivalent to root on this box.
**Options:**
  A. `scripts/test-db.sh` starts a disposable `mysql:8.4` on `127.0.0.1`, runs the suites and removes it. Agents run only that script outside the sandbox, each run approved or pre-approved. CI runs it too. Costs the permission grant.
  B. CI only. No grant, but slow iteration, and you become the test loop.
  C. MySQL from a tarball in a temp directory. No Docker, but unproven here and not the same build as production.
**Recommendation:** A, because it is the only option giving agents a fast loop on the production image. Confidence: high.
  What would change it: not wanting agents near the socket at all (then B). If it turns out wrong: withdraw the grant and use B.
**Timeline impact:** A none; B adds a push-and-wait per DB task; C adds setup time (unknown).

### D-4: What should happen when a module or section that assignments use is deleted?            [blocks: nothing, can take the default]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-spec · **Decided:** 2026-11-09
**Answer (Trevor):** A: separate admin fix.
**Unblocked:** nothing else
**Why it matters now:** R6 copies the mock: the assignment survives with `module: null`. Admin's edit page then appears to crash, and production makes that a real instructor problem.
**Context:**
- `apps/admin/src/pages/assignments/EditAssignment.jsx:26,34,43` reads `assignment.course.id`, `.module.name` and `.section.name` unguarded in `componentDidMount`.
- Neither app has an error boundary (grep), so the throw should blank the whole admin app. Read from the code, not run.
- The assignment form sends no `moduleid` when none is chosen (`forms/assignments/index.js:62`), so saved assignments can reach this too.
- Same behaviour against the mock today, so gc-api doesn't cause it.
**Options:**
  A. Keep R6 as written and file a small separate admin bugfix with null guards. No contract change; the crash stays until that lands.
  B. gc-api refuses with 409 while assignments reference it. Prevents new cases, but differs from the mock, needs D-1's alert, and doesn't fix imported data.
  C. Keep R6 and accept the crash. No work; students are unaffected.
**Recommendation:** A, because the bug is in admin and only a guard there covers every path. Confidence: medium.
  What would change it: instructors expecting deletes to be blocked. If it turns out wrong: B is one added check.
**Timeline impact:** none for gc-api; the bugfix should land before M4.

### D-5: What does production start with if nobody can produce a snapshot of the old content?            [blocks: nothing, can take the default]  [reversible: costly]
**Status:** decided · **Raised:** 2026-11-09 by web-spec · **Decided:** 2026-11-09
**Answer (Trevor):** A: keep importer, else empty. Nobody named yet to try a sample export.
**Unblocked:** nothing else
**Why it matters now:** A7 builds an importer for data nobody here has seen, and vm-deploy's cutover says "import or seed". Seeding production would show students demo content.
**Context:**
- Requirements Decision 4: migrate existing content "if it can be obtained". Nobody on the team has seen the old backend.
- The snapshot format copies the old API's GET shapes as inferred from the mock, unverified against the real thing.
- Agents may never contact the old host (AGENTS.md "Never"), so a person must make the snapshot.
- `export` and `seed` use the same snapshot code, so dropping `import` saves only part of A7.
**Options:**
  A. Keep the importer. With no snapshot, production starts empty and instructors author from scratch. `seed` is for CI and test only. You name someone to try a small sample export early, which tests the format.
  B. Seed production. Non-empty at launch, but fake courses are visible to real students.
  C. Drop `import` until a snapshot exists. Saves perhaps half a day; old content then needs new work later.
**Recommendation:** A, because it protects real content cheaply and keeps demo data out. Confidence: high.
  What would change it: the old content being confirmed lost (then C). If it turns out wrong: import can still run later on an empty database, but not over content authored since.
**Timeline impact:** none for M2. A late snapshot could move M4.

### D-6: What target dates, if any, should gc-api's milestones carry?            [blocks: nothing, can take the default]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-spec · **Decided:** 2026-11-09
**Answer (Trevor):** A: no dates.
**Unblocked:** nothing, can, take, the, default
**Why it matters now:** `kit-status` forecasts against these targets, and the spec may not invent dates. All four are written as `none` until you say otherwise.
**Context:**
- Proposed in requirements.md: M1 spec approved; M2 gc-api green in CI (A8 and A10); M3 stack usable on the VM behind Shibboleth with a hosts-file override (vm-deploy R17); M4 DNS cutover.
- M3 and M4 also depend on vm-deploy D3 to D7, the UF VM request and the Shibboleth dev. None of those has a date in any spec.
- gc-api has no delivery history, so any forecast would be a guess.
**Options:**
  A. No dates for now. `kit-status` tracks progress only, and you can add dates at any time.
  B. Give dates for M1 and M2 only, which this team controls. M3 and M4 stay `none`.
  C. Give dates for all four, which means getting commitments from UFIT and the Shibboleth dev.
**Recommendation:** B if a semester start or similar is driving this, otherwise A. Confidence: low, because I don't know of an external deadline.
  What would change it: a fixed go-live date (then C, working back from it). If it turns out wrong: edit the table and run `kit-status sync gc-api`.
**Timeline impact:** none; this records dates and moves nothing.

### D-7: How should `scripts/test-db.sh` get Docker during an unattended run?            [blocks: A3, A4, A5, A7, A8]  [reversible: yes]
**Status:** superseded · **Raised:** 2026-11-09 by hawthorne-prep · **Decided:** 2026-11-09 · **Superseded:** 2026-11-10 by D-9
**Answer (Trevor):** B: no exclusion. Reconfirmed after the correction that A4, A5, A7 and A8 also need Docker, so they need an attended /web-ship or a later exclusion.
**Unblocked:** A3, A4, A5, A7, A8
**Why it matters now:** D-3 chose Docker outside the sandbox, "each run approved or pre-approved". At night nobody can approve, and a run has no sandbox escape, so without a pre-approval five of gc-api's ten tasks can't pass.
**Context:**
- The overlay fixes `sandbox.allowUnsandboxedCommands: false`, and `hawthorne overlay` can add only allow rules (`hlib/overlay.sh:183,197`). `sandbox.excludedCommands` can come only from settings files, which agents can't write.
- A run's guard checks command text only (`hooks/hawthorne-guard.sh`), and its comment says the sandbox's network rules cover what a command does inside (`hlib/policy.sh:5`).
- A3's agent writes `test-db.sh`. It runs `test:db`, `test:differential` and `contract.sh`, also agent-written, so that code runs outside the sandbox: Docker socket (root-equivalent, D-3), `~/.ssh`, `gh` credentials, open network. Nobody reviews it first. The morning report's ref check would show a push; it wouldn't show anything else.
- A4, A5 and A7 depend on A3, and A8 on those, so if A3 parks, all five wait.
- The exact command takes no arguments, so agents can't run one suite alone.
**Options:**
  A. You add `scripts/test-db.sh` to `sandbox.excludedCommands`, plus an overlay allow rule. All ten tasks can finish tonight. Risk as above, for one night; remove the line afterwards.
  B. No exclusion. A1, A2, A6 and A10 run tonight, and A3 parks at its verify (A9 waits on A8). You run `test-db.sh` yourself after reading it. A4, A5, A7 and A8 then need an attended `/web-ship` approving each `test-db.sh`, or an exclusion on a later night: no unattended run can reach Docker without one (corrected before Trevor reconfirmed B). Slower, nothing unreviewed leaves the sandbox.
**Recommendation:** B, because this grants root-equivalent access to code no one has read, on a box with no one watching, and reading a roughly 60-line script in the morning is cheap. Confidence: medium.
  What would change it: wanting gc-api finished by morning more than that protection (then A).
  If it turns out wrong: B costs extra attended time. A's damage may not be visible in the report.
**Timeline impact:** A none; B moves M2 until A4 to A8 have run, attended or on a later night.

### D-8: May gc-api refuse or normalize values the mock stores but MySQL's typed columns can't hold?            [blocks: A2, A4, A5, A8]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-09 by web-planner · **Decided:** 2026-11-09
**Answer (Trevor):** A: refuse or normalize. Added to the deliberate differences in design.md and to R7.
**Unblocked:** A2, A4, A5, A8
**Why it matters now:** design.md says anything outside its "Deliberate differences" list is a bug. These cases aren't listed, so an implementer must guess at an API contract.
**Context:**
- `server.js:545-546`: `Number()` keeps `1.5` and `1e30`; `start` and `due` are `BIGINT` (design.md, Data model).
- `server.js:303,344,376,539,551`: `name`, `spelling`, `type` and `description` keep any JSON type. A `VARCHAR` turns `5` into `"5"` and rejects an object.
- `server.js:226`: a non-object body (`[1]`, `null`) reaches routing. R7's 400 names only invalid JSON.
- The admin form sends strings and integers (`forms/assignments/index.js:62-69`). Read, not run.
**Options:**
  A. Add to design.md's list: non-safe-integer `start`/`due` read as `NULL`; a non-string, non-null text field gets 400; a non-object body gets 400. About 15 lines plus tests.
  B. Emulate the mock: store these as JSON or `DOUBLE`. Worse schema, no client benefit.
  C. Defer. The run parks A4 if it hits one.
**Recommendation:** A, because no client sends these. Confidence: high.
  What would change it: old data with numeric names. If it turns out wrong: A7's import report lists them; a migration widens the column.
**Timeline impact:** A none; B about half a day; C may move M2.

### D-9: Should tonight's run get a sandbox exclusion for `scripts/test-db.sh`, so A4 onward can verify unattended?            [blocks: A4, A5, A7, A8]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-10 by hawthorne-prep · **Supersedes:** D-7 · **Decided:** 2026-11-10
**Answer (Trevor):** B, amended (Trevor, 2026-11-10): "Run all of it, but review the rewrite of test-db.sh before running." Exclude `scripts/test-db.sh` from the sandbox for A4 to A8 in tonight's run. A8's implementer writes its test-db.sh changes without running them; the lead then has web-reviewer (Claude + Codex) check that diff against the script's header rules (every docker call names $RUN apart from `info` and one read-only `ps`; no prune or removal by filter; no bind, socket or --privileged mounts, no --network host; port on 127.0.0.1 only; passwords never on a command line; no env file read; no skip path). Only a clean review lets it run; any finding parks A8. Trevor chose an agent review tonight over reviewing it himself in the morning. Trevor removes the exclusion from ~/.claude/settings.json after the run.
**Unblocked:** A4, A5, A7, A8
**Why it matters now:** Under D-7, A4 to A8 can only finish attended. Trevor asked (2026-11-10) to unblock them in Hawthorne. The exclusion is his settings edit and has to be there before `hawthorne overlay`.
**Context:**
- New since D-7: Trevor has read and run `test-db.sh` (A3 merged, 02e1057). Still true: it runs `npm run test:db`, so every test file in `apps/api/test/db/` runs outside the sandbox, and the tests call `docker exec` themselves (`schema.test.js:749`). That gives them the Docker socket, `~/.ssh`, `gh` credentials, the rule engine's `.env` keys and the open network, unread and unwatched.
- A8 rewrites `scripts/test-db.sh` itself (plan.md:363-365).
- The pattern matches any worktree's copy of the script.
**Options:**
  A. Exclude it for A4, A5 and A7. A8 parks at its start. Remove the line in the morning.
  B. Exclude it for A4 to A8. A8's edit to the excluded script also runs unread.
  C. First move Docker out of the tests, so only the reviewed script needs it. This reworks A3's tests and D-3, attended. Not tonight.
  D. Keep D-7.
**Recommendation:** A, because it unblocks three tasks and keeps the script that holds the exclusion one Trevor has read. Confidence: medium; this is a risk acceptance.
  What would change it: wanting no unread code near the socket (then D), or A8 tonight too (then B).
  If it turns out wrong: the report shows pushes, not other effects.
**Timeline impact:** A: M2 waits only for A8 (attended). B: none. C: about a day. D: A4-A8 all attended.

### D-10: Should design.md list "assignment-section after a section delete" as deliberate difference 9?            [blocks: nothing, can take the default]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-10 by hawthorne · **Decided:** 2026-11-10 · **Decided:** 2026-11-11
**Answer (Trevor):** Keep A: difference 9 stays as documented.
**Unblocked:** nothing, can, take, the, default
**Answer (Hawthorne, review in the morning):** Option A. gc-api's [] is what R6 already requires ("read it as null or omit it"); documenting it is docs-only and inside the spec.
  To reverse: delete deliberate difference 9 from design.md and the citation in apps/api/test/support/ops.js's header comment; or pick option B with a migration that drops fk_assignments_section's SET NULL. (cost: docs revert is minutes; option B is one migration plus differential-suite changes.)
**Unblocked:** nothing, can, take, the, default
**Why it matters now:** R8 allows only the differences design.md lists. The differential suite avoids this one by reading `assignment-section` only for live sections (test/support/ops.js:33-36). Until it's listed, that is an undocumented exclusion.
**Context:**
- The mock keeps the dangling `sectionid` (mock-backend/server.js:518-522). After `DELETE section/1`, `GET assignment-section/1` still lists 4 assignments (repro `.agent/review/gc-api-section-delete-mock.sh`).
- In gc-api, `fk_assignments_section ON DELETE SET NULL` (migrations/001_init.sql:118) gives `[]`.
- R6 says a deleted section reads "as null or omit it, as the mock does". D-4 kept R6 and left admin's crash to a separate fix; it says nothing on this route.
- Guess: only a stale deep link reaches it, because the student picker lists live sections.
**Options:**
  A. Add it to design.md's differences (docs only), and have ops.js cite it. No code change.
  B. Match the mock by keeping dangling section ids. This undoes difference 1 (referential integrity) and needs a migration.
  C. Defer. The code stays as it is and the exclusion stays undocumented.
**Recommendation:** A, because gc-api's `[]` is what R6 intends, and B gives up integrity for a route no client reaches. Confidence: high.
  What would change it: a student flow that needs a deleted section's assignments. If it turns out wrong: B is one migration.
**Timeline impact:** none for any option.

### D-11: Fix review findings 5 and 6 (first-ever id deadlock, unserialized imports) before the PR, or accept them as known limits?            [blocks: PR into feature-gc-2.0-ui (only if A)]  [reversible: yes]
**Status:** decided · **Raised:** 2026-11-11 by web-verifier · **Decided:** 2026-11-11
**Answer (Trevor):** A: fix both before the PR. Fix both findings 5 and 6 now in one task, with the two needs-db repros as db tests, then re-run test-db.sh.
**Unblocked:** PR, into, feature-gc-2.0-ui, (only, if, A)
**Why it matters now:** both are real but LOW. Fixing them now adds a task before the PR. If they're accepted, they need to be written down so they aren't rediscovered at M4.
**Context:**
- (5) In `ids.js:8-12`, `SELECT … FOR UPDATE` plus `INSERT IGNORE` on an empty `id_counters` deadlocks two concurrent first creates, and one of them gets a 500. Only D-5's empty start hits it, once per counter, and import and seed write all six counters.
- (6) In `snapshot.js:373-409`, `contentCounts` is an unlocked read. Two simultaneous different imports can both commit (R19).
- The fixes are small (review file): an upsert `INSERT … ON DUPLICATE KEY UPDATE` (or retry once on 1213), and `GET_LOCK('gc_import_<db>', 0)` around an import.
**Options:**
  A. Fix both now: one task, about 60 lines plus the two needs-db repros as db tests, then test-db.sh again. This delays the PR by roughly one task.
  B. Accept both, and document them in design.md's failure modes and the runbook. No delay.
  C. Defer to vm-deploy D4/D6. Default: B's behaviour, undocumented.
**Recommendation:** A for 5 and B for 6. 5 hits real instructors on day one of an empty start; 6 needs two operators at once. Confidence: medium.
  What would change it: a snapshot of the old data turns up (D-5), because the import writes all six counters, which makes 5 unreachable. If it turns out wrong: you'd see a one-off 500 with a banner, and the fix is small.
**Timeline impact:** A, about one task before the PR; B and C, none.
