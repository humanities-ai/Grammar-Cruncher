# VM deploy: plan

Spec: `requirements.md`, `design.md`, `tasks.md` in this directory. Trevor approved **D1 (updater)
and D2 (backup)** on 2026-11-08 (R9, R10, R11, R12, R13, R15, R16). They are built and merged (#12), and
their sections below are the record. **D3 to D7** were added on 2026-11-09, under "Deferred, now planned",
and cover the rest. Trevor approved them on 2026-11-09 to run before gc-api exists (D-4). Integration branch:
`ship/vm-deploy`.

`agent-verify paths`: JS packages `apps/admin`, `apps/student`, `e2e`; Python `services/rule-engine`.
Nothing here touches them. `deploy/vm/` is a new standalone directory that no package imports, and it
has no npm workspace. Baseline on this branch: `VERIFY fast: PASS (3 steps)`, "no JS/TS package
affected". Docker in this sandbox: the CLI works, the socket doesn't. No MySQL.

## Open questions

**Answered by Trevor, 2026-11-09, for the D3 to D7 run (briefs in `decisions.md`).** Nothing is open.
- **D-4:** the remaining tasks run before gc-api exists: all five.
- **D-5:** `gc-web` turns Vocab Recycle **on**: `REACT_APP_RECYCLE_VOCAB=true`, added to R3. (Trevor chose this over the
  recommendation to keep it off.)
- **D-6:** `publish.yml` is proven by adding `ship/vm-deploy` to its push trigger.
- **D-7:** "never serve a production build locally" is narrowed, not replaced. The exact text is in D7's section.

D-1 to D-7 here and gc-api's D-1 to D-8 are decided and aren't reopened. Where they overtake spec text, see
"Corrections to the spec" below; that table settles those without a decision.

**Requirements with no complete check tonight (D3 to D7).** No Docker daemon and no push, so these are proven
later, at the place named: R1, R2, R4, R14 by the first CI run ("Morning actions"); R3 by a real local build
tonight, and in the image by CI; R6, R7, R7a by `docker compose config` tonight and on a real boot by CI; R8's
header handling and 401 only by the Shibboleth dev's proxy at R17, because the dev proxy has fixed headers; R17
only on the VM.

**Recorded on 2026-11-08 and 2026-11-09, for D1 and D2**

None block D1 or D2. Trevor answered the ones that were his on 2026-11-08.

**Answered by Trevor, 2026-11-08**
1. **Dump credentials: a dedicated `gc_backup` MySQL user** with `SELECT, SHOW VIEW, TRIGGER` on
   `gc.*` (`--single-transaction` needs no `LOCK TABLES`), in `/etc/gc/backup.cnf` (root, 0600), read
   only by `mysqldump`.
2. **Pre-update dumps: keep the newest 5,** apart from the 14 daily dumps. A full disk makes the dump
   fail, which blocks the deploy (safe, but it stops updates).
3. **Install path: `/opt/gc/deploy/`** (scripts in `vm/`, compose file at `compose.yml`). Other paths
   are env overrides.
4. **CI: add a small workflow now.** `.github/workflows/deploy-vm.yml` runs `deploy/vm/test/` on
   changes under `deploy/`. S1 owns it (it runs last, when all three test files exist).
5. **design.md amended** for the manual rollback by pin (Decision 5), scoped image removal
   (Decision 4), and no `depends_on` from `api` to mysql across compose projects, so D4 drops it and
   gc-api tolerates a database that isn't up yet (gc-api R24).
6. **tasks.md, D1 "Owns … `test/`"** overlaps D2's test; this plan uses the narrower lists. "Starts
   after gc-api's A8" no longer applies to D1 and D2.
7. **D-1: a successful update never clears `bad.revision`.** Only the next failed release overwrites
   it, as R11 says. Retrying a skipped release means deleting the file by hand; the log line says so.
8. **D-2: the full-disk recovery limit is accepted (Trevor, 2026-11-09).** See "Accepted limit" under the
   updater's contract. **D-3: a delta-only third review covers the fixes after the second round.**

**Requirements with no complete check in this plan**
9. **R9, R13, R16 are proven only against a stubbed `docker`.** Real timers, a real reboot and a real
   dump and restore are never exercised. R16's "`--single-transaction`" is proven only as a flag on a
   command line. The checks for this gap are "The stub gap and the VM check" below and, for real firing,
   production action 13.
10. **R12's "documented step" and R16's "restore steps in the runbook" belong to D6, which is
    deferred.** The behaviour lands here, the document doesn't. The restore recipe is kept under
    "Deferred" so it isn't lost.
11. **D1 and D2 can't run for real on the VM until D3, D4 and D5 exist.** There is no compose file, no
    images and no `gc` database. Merging them deploys nothing and changes nothing on any host.

**Hand-off to whoever owns the proxy (no assumption is made here)**
12. **Every update recreates containers, so `web`, `api` and `rules` get new IPs.** A proxy that caches
    upstream DNS could keep the old address and serve 502s while every healthcheck passes. The updater
    checks container health only, not the path through the proxy, and it never touches the proxy.
    Tell the Shibboleth dev; D6's routing table should say upstreams must be re-resolved.

**Production actions (Trevor only; agents do none of these)**
13. On the VM: install the scripts and units, create `/etc/gc/backup.cnf` and the MySQL user, run
    `docker login ghcr.io` as root (if the images are private), run the VM check, enable both timers. Then prove
    real firing (R9): 10 minutes later, `journalctl -u gc-update --since '-10min'` shows a tick on each 5-minute mark.

## Task index

Sizes count the implementer's lines; each row's test-writer adds about as many in test files. D1 and D2 are done.
requirements.md has no `## Milestones`, so the column is `-`. gc-api's M3 and M4 depend on this spec from their
side.

| id | size | deps | milestones | goal |
|---|---|---|---|---|
| D1 | L | - | - | Updater with stubbed tests (built, #12) |
| D2 | L | - | - | Daily and pre-update backup (built, #12) |
| D3 | M | - | - | Three image Dockerfiles, nginx config, bundle check |
| D4 | M | D3 | - | Compose files, dev proxy, env templates, smoke script |
| D5 | M | D3,D4 | - | Publish workflow: test, build, smoke, promote |
| D6 | M | D4,D5 | - | Runbook in deploy/README.md |
| D7 | S | D6 | - | AGENTS.md, root README, Bitbucket comment, design.md corrections |

## Rules for every task

- **Docker is always stubbed. No task needs a socket, MySQL or network.** Test files generate a stub
  `docker` into `fs.mkdtempSync(path.join(os.tmpdir(), …))` and put it first on `PATH`. Confirmed in
  this sandbox: a stub with a `#!<process.execPath>` shebang, `flock` and SIGKILL all work under
  `$TMPDIR`.
- **No helper files in `deploy/vm/test/`.** `node --test <dir>` runs *every* `.js` file below that
  directory as a test (confirmed: a `helper.js` ran as a test file). So there is no shared helper.
  Each test file embeds its own stub, and only `*.test.js` files live there. A little duplication
  is the price of disjoint ownership.
- **Test names are prefixed** `gc-update:`, `gc-backup:`, `gc-seam:`, so a log shows which files ran.
- **Dotted tasks run serially in one worktree on one branch, and merge as one unit** after the last
  one. D1 and D2 run in parallel with each other. Later test-writers (`D1.3`, `D1.5`) *extend*
  `gc-update.test.js`, overriding the test-writer's usual "new files only" rule, because Trevor
  gave D1 one test file. They may tighten earlier tests, never loosen them.
- **Test-writer verify:** new tests fail for the stated reason (script absent, or an assertion on
  the new behaviour), never a harness error. `agent-verify fast` is expected red only from `D1.3`
  and `D1.5`, because the wiring exists by then. Say so and paste the line.
- **Implementers don't edit test files.** A test that seems wrong means stop and report.
- **The guard blocks shell commands that name `*.env` files** (only `verify.env` is exempt), so
  `tag.env`, `api.env` and the like can't appear in a Bash command. Use the Edit and Write tools. In
  tests, build the path in JS.
- **Canary values must be obviously fake and low-entropy**, so gitleaks stays quiet:
  `'CANARY' + '-not-a-real-password'`, assembled at runtime. Never commit around the hook
  (`.claude/rules/worktrees.md`).
- **Line budget:** about 200 hand-written lines per task.
- **No e2e task.** No user journey changes. Neither app's source is touched.
- **No bash linter is available.** `shellcheck` isn't installed here, and agent-verify doesn't lint
  shell. The behaviour tests are the only check. Don't claim the scripts are linted.
- **Leads:** commit this plan before launching task agents, and cut task branches from
  `ship/vm-deploy`, or the worktrees won't contain it.

## Decision 0: the test wiring (D1 owns it)

`.kit/verify.env` becomes:
```bash
EXTRA_FAST_CMD="npm run test:mock -w gc-admin && node --test deploy/vm/test/"
RISK_PATHS="<existing entries> ^deploy/"
```
Chaining works. Checked in the kit source:
- `verify:54-57` sources the file as bash.
- `vlib/modes.sh:15` passes the string to `run_in`.
- `vlib/common.sh:61` runs it as `(cd "$1" && bash -c "$2")`, and `step` fails on a non-zero status.
- Confirmed with Node 20.20.2 on a scratch directory: an empty directory is exit 0 with `# pass 0`, and
  a missing one is exit 1 (`Could not find`).

That has these consequences:
- A directory argument passes whether or not D2's file exists. D1 creates the directory in the same
  change that adds the wiring.
- `tests_check` accepts the node:test summary (`# pass N`), so the evidence step keeps working.
- `&&` means a mock-suite failure hides the second command. The step is red either way, so that's
  acceptable.
- `^deploy/` is needed because the kit's default "deploy config" risk rule only matches Dockerfiles,
  compose files and the like, so `agent-verify diff` wouldn't flag `deploy/vm/`.
- Don't touch `BASE_BRANCH` or its comment. Fixing those is a separate change (requirements decision 5).
- **D2's worktree has no wiring until D1 merges**, so `agent-verify fast` there doesn't run D2's tests.
  That's why D2's verify runs its test file explicitly as well.

## Decision 1: how specific digests get deployed

The updater generates a compose override, `$GC_STATE_DIR/digests.override.yml`, written atomically
before every `up`:
```yaml
services:
  web:   { image: "ghcr.io/humanities-ai/gc-web@sha256:…" }
  api:   { image: "ghcr.io/humanities-ai/gc-api@sha256:…" }
  rules: { image: "ghcr.io/humanities-ai/gc-rules@sha256:…" }
```
and deploys with exactly:
```
docker compose -p gc -f "$GC_COMPOSE_FILE" -f "$GC_STATE_DIR/digests.override.yml" up -d web api rules
```
- Never name it `compose.override.yml`: compose would auto-load it for manual commands.
- The explicit service list and the absence of `--remove-orphans` mean the updater can't affect
  anything else attached to the `gc` network.
- **Reading what is running:** a container's `.Config.Image` records the string it was created from,
  so with the override in place it holds the digest itself. Don't use `.Image`: that's a local image
  ID, whose meaning varies with the image store. A value without `@sha256:` counts as "not matching".
- **Confirmed with the real CLI** (compose 2.40.3, no daemon needed): a fixture `compose.yml` using
  `${GC_TAG:-main}` plus this override gives `config --images` three digest refs, with `GC_TAG` set
  or not.

### What D4's `deploy/compose.yml` must provide
| Must | Why |
|---|---|
| Top-level `name: gc` | Manual commands then reach the same project the updater's `-p gc` does. |
| Services named exactly `web`, `api`, `rules` | The override, the labels lookup and the `up` list use these names. |
| Each has `image:`, keeps `${GC_TAG:-main}`, has no `build:`, no `pull_policy: always` | The override replaces `image:`. |
| Each has `restart: unless-stopped` | After a reboot the containers come back on their own, and the updater's recovery covers whatever didn't (R13). |
| Each has a working healthcheck, **`web` included** (design.md's table gives one only to `api` and `rules`) | A service with no healthcheck counts as **not healthy**, so a missing one fails loudly and rolls back. |
| Healthy within 120 s of `up`, including `rules`' `--start-period=60s` | R11. On a slower VM, raise `GC_HEALTH_TIMEOUT` with a systemd drop-in. |
| No `mysql` service and no `depends_on` on one | R7a; design.md's `api` entry. |
| `networks: { tdp-db: { external: true, name: tdp-db } }` on `api` | R7a. |

`deploy/tdp-db/compose.yml` must have `name: tdp-db`, a service named `mysql`, and a network with
`name: tdp-db` (without it, compose names it `tdp-db_tdp-db`). The D2 dump relies on all three.

**What the images and the publish workflow must provide (D3, D5):** repositories exactly `ghcr.io/humanities-ai/gc-{web,api,rules}`, and
`org.opencontainers.image.revision=<full sha>` as an **image config label** (not only an OCI
annotation). `sha-<sha>` tags must exist on all three, for pinning.

**D4's `smoke.sh` should run:** `docker compose -f compose.yml -f <fixture override> config --images`,
and assert three digest refs and no mysql.

## Decision 2: pre-update dump vs daily backup

**The updater calls `gc-backup.sh`, not its own dump.** There's one dump implementation, with one
credential path and one integrity check. D1 never needs to know how MySQL is reached.

**Two retention classes in one directory, told apart by filename. Neither class's retention can
touch the other.**

| Class | Filename | Kept | Same-name rerun |
|---|---|---|---|
| Daily | `gc-daily-YYYY-MM-DD.sql.gz` (UTC) | newest **exactly 14** | replaced atomically, so 14 files means 14 distinct days |
| Pre-update | `gc-preupdate-YYYYMMDDTHHMMSSZ-<revision>.sql.gz` | newest `GC_PREUPDATE_KEEP` (default 5) | n/a |

Retention goes by **count, sorted by the date in the name**, not by mtime or `find -mtime`. If dumps
start failing, the old good ones never age out. So "14 days" means 14 daily dumps, which can span
more than 14 calendar days after a gap. Retention matches a strict regex per class. Any other file
(say an operator's `gc-manual.sql.gz`) is never removed.

### CLI contract (`deploy/vm/gc-backup.sh`, D2 builds it, D1 calls it)
```
gc-backup.sh --daily
gc-backup.sh --pre-update <revision>      # revision: ^[0-9a-f]{7,64}$
```
| Case | Behaviour |
|---|---|
| Success | exit 0. Exactly one stdout line: `gc-backup: ok kind=<daily\|pre-update> file=<absolute path> bytes=<n>` (R16's size log). File is mode 0600 in a 0700 directory. |
| Dump failed or truncated | exit 1. No file under a final name, temp file removed, existing dumps and retention untouched. One reason on stderr, without credentials. |
| No args or bad args | exit 2 and usage on stderr. It never defaults to a mode. |
| Retention can't delete a file | still exit 0 with a warning on stderr: the dump exists, so an update must not stop. |

The updater calls `"$GC_BACKUP_CMD" --pre-update "$revision"` and treats **any** non-zero status,
including a missing script (127), as `dump-failed`: no deploy, exit 1. `GC_BACKUP_CMD` defaults to
`gc-backup.sh` beside the updater (resolved with `readlink -f`). D1's tests point it at a fake, so D1
doesn't need D2 merged. `S1` then proves the real pair together.

Integrity check: the dump is written to `$GC_BACKUP_DIR/.tmp.XXXXXX` through `gzip`, with `pipefail`.
It counts as good only if the decompressed last line starts with `-- Dump completed`, and only then
is it renamed to its final name. Exit 0 from mysqldump isn't enough.

Accepted risk: a daily dump can overlap a deploy's migration, since the two don't share a lock.
`--single-transaction` doesn't protect against concurrent DDL, so that one dump can fail or be
inconsistent. The window is small, the pre-update dump exists beside it, and a failure is logged.
Sharing the lock would make the updater skip ticks during dumps, and isn't worth it.

## Decision 3: how the scripts reach MySQL

A throwaway client container, on the `tdp-db` network, using the image the server already has
locally. This is `gc-backup.sh` only; the updater itself never mentions MySQL.

```
docker ps --filter label=com.docker.compose.project=tdp-db \
          --filter label=com.docker.compose.service=mysql \
          --filter status=running --format {{.Image}}          # must print exactly one line
docker run --rm --pull never --log-driver none --network tdp-db \
  --mount type=bind,src=$GC_ENV_DIR/backup.cnf,dst=/run/gc/backup.cnf,readonly \
  --entrypoint mysqldump <image> \
  --defaults-extra-file=/run/gc/backup.cnf --single-transaction --quick --no-tablespaces \
  --set-gtid-purged=OFF --default-character-set=utf8mb4 gc
```
Why each part:
- **No host client and no `docker exec`.** No `mysql-client` package to install, and no dependency on
  the server container's name. `tdp-db` is untouched: nothing is pulled, restarted or recreated, and
  the only writes to Docker are this one short-lived container. Its transient attachment to the
  network is the single point of contact. Say so in the review.
- **`--pull never`:** R7a's "never pull" holds for the image too. If the image is missing, the dump
  fails and the deploy stops.
- **The image is discovered, not configured,** so a manual MySQL upgrade can't leave a stale pin here.
  If `tdp-db` isn't running there's no line, the dump fails, and the deploy stops. `GC_DB_CLIENT_IMAGE`
  overrides discovery.
- **`--log-driver none`:** with the default `json-file` driver, the whole dump would also be written
  to Docker's container log on disk. `--rm` removes that afterwards, but it doubles disk use
  during the dump. Never pass `-t`, which corrupts binary output.
- **Credentials:** `backup.cnf` holds a `[client]` section (`host=mysql`, `user`, `password`). The
  script passes only its *path*. It never reads, parses, sources or logs the contents. `-p`,
  `--password` and `MYSQL_PWD` never appear, so no password is on any command line or in any
  environment.
- **Refusal:** `gc-backup.sh` exits 1, with no docker call, unless `backup.cnf` exists, is owned by the
  current user (`[ -O ]`), and has mode 600 or 400.
- **Grants needed:** `--no-tablespaces` avoids needing `PROCESS`, and `--set-gtid-purged=OFF` keeps GTID
  statements out of the dump, so a restore needs no extra privilege. `--routines` and `--events` aren't
  passed: the gc-api spec doesn't describe any. If that changes, the flags and grants change with it.
- `/etc/gc/api.env` (`DATABASE_URL`) is never read by either script.
- Never `set -x` in either script.
- A different topology (two MySQL servers, say) is handled by `backup.cnf`'s `host`, `GC_DB_NETWORK`
  and `GC_DB_CLIENT_IMAGE`, without code changes.

## Decision 4: image pruning

`docker image prune` is never called: it can't select by digest and would hit every repository on a
VM ECS shares. Instead, after a **successful** update only, for each of the three repositories:
```
docker image ls --digests --format '{{.Repository}} {{.Digest}}' ghcr.io/humanities-ai/gc-web
# for each row: skip unless Repository equals the requested repo exactly and Digest matches
# ^sha256:[0-9a-f]{64}$; skip if Digest is in current.digests ∪ previous.digests; otherwise:
docker image rm ghcr.io/humanities-ai/gc-web@sha256:…
```
- Never `-f`: an in-use image is refused, which is correct.
- The positional repository is the scope, and the exact-match check is the second layer, so ECS and
  MySQL images can't be selected even if a listing returned them.
- It runs after `current.digests` is written and is the last thing a run does. The call is
  `prune_images || log prune-warning`, each `rm` handles its own failure, and neither a list failure
  nor an `rm` failure changes the exit code, the state or triggers a rollback.
- It doesn't run on no-op, skip, rollback or re-apply. The failed release's image stays until the next
  successful update; that's bounded, and useful for debugging.

## Decision 5: reading remote digests, pinning, first run, registry down

**Remote digest, no pull:**
```
docker buildx imagetools inspect ghcr.io/humanities-ai/gc-web:$tag --format '{{.Manifest.Digest}}'
```
Confirmed with the real CLI (buildx 0.37.1) against a public ghcr.io image: prints `sha256:…` with
**no trailing newline**, and needs no Docker socket. An inaccessible image gives `ERROR: …` on stderr
and rc=1. Output must match `^sha256:[0-9a-f]{64}$`, or it counts as a failed read. It returns the
top-level digest (the index, for multi-platform images), which is what `pull` by digest and
`image ls --digests` should report: VM check step 2 confirms that.

**Then everything uses digests, never the tag again.** `pull` and the label read use
`repo@digest`, so a tag moving mid-tick can't swap the image out from under the label check.

**Pinning.** `$GC_ENV_DIR/tag.env` holds at most one setting, `GC_TAG=<tag>`; blank lines and `#`
comments are allowed.
- It's **parsed, never sourced**. The value must match `^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$`. Anything
  else is `bad-config`, exit 1, nothing done.
- A missing or empty file means `main`. An ambient `GC_TAG` in the environment is ignored.
- `$tag` is what gets looked up, and the no-op check compares that result to `current.digests`:

| Situation | Result |
|---|---|
| Pinned, digests equal `current` | `noop tag=<pin>`. It doesn't move, however far `main` advances. |
| Pinned to anything else | A normal update, even to an older release: pull, labels, dump, deploy, health, rollback. |
| Pin removed | `main` differs from `current`, so a normal update moves forward. |
| Pinned revision equals `bad.revision` | Skipped like any other. The log line says to delete `bad.revision` to retry. |
| Pinned tag doesn't exist | Same as registry unreachable. The log line names the tag. |

**Manual rollback (for D6's runbook):** write the pin, then `systemctl start gc-update.service`.
If the registry is down, stop the timer first and run compose by hand. To keep a stack down
deliberately, stop the timer too, or the next tick re-applies `current` (R13).

**First run (no `current.digests`).**
- No recovery step; remote always counts as new; the normal update path runs.
- `previous.digests` isn't written, because there's nothing to roll back to.
- Unhealthy: record `bad.revision`, log `no-rollback-point`, leave the stack as it is, exit 1.
- A stack started by hand beforehand is recreated onto digests, and has no rollback point. No adoption
  logic: it would have to trust the health and consistency of containers nobody verified. The runbook
  says the first deploy goes through the updater.
- `bad.revision` also blocks retries after an environment mistake (a missing env file, for example).
  The fix is to delete it, and the log line says so.

**Registry unreachable, or the pinned tag is missing:** log `registry-unreachable`, exit 0, no state
change. Exit 0 keeps an outage from marking the unit failed every 5 minutes. If the read fails and
`docker buildx version` fails too, that's `bad-config`, exit 1: a missing plugin is not an outage.

## The updater's contract

**Paths and tunables, all overridable by env so tests run unprivileged:**

| Variable | Default | Used by |
|---|---|---|
| `GC_LOCK_FILE` | `/run/gc-update.lock` | update |
| `GC_STATE_DIR` | `/var/lib/gc` | update |
| `GC_ENV_DIR` | `/etc/gc` | both |
| `GC_COMPOSE_FILE` | `/opt/gc/deploy/compose.yml` | update |
| `GC_REGISTRY` | `ghcr.io/humanities-ai` | update |
| `GC_BACKUP_CMD` | sibling `gc-backup.sh` | update |
| `GC_HEALTH_TIMEOUT` / `GC_HEALTH_POLL` | `120` / `5` (seconds; poll may be fractional) | update |
| `GC_BACKUP_DIR` | `/var/backups/gc` | backup |
| `GC_DB_NAME` / `GC_DB_NETWORK` | `gc` / `tdp-db` | backup |
| `GC_DB_CLIENT_IMAGE` | discovered | backup |
| `GC_PREUPDATE_KEEP` | `5` | backup |
| `GC_BACKUP_DATE` | `date -u +%F` (tests only: no midnight flake) | backup |

**State files** in `GC_STATE_DIR`, directory mode 0700, written by temp file + `sync` + `mv`:
- `current.digests`, `previous.digests`: exactly three lines, in this order: `web sha256:…`,
  `api sha256:…`, `rules sha256:…`. Anything else in `current.digests` is `bad-config`, exit 1, nothing
  done.
- `bad.revision`: one line, the revision.
- `digests.override.yml`: derived, never read as a source of truth.

**One tick, in order:**
1. `flock -n` on fd 9 of `GC_LOCK_FILE`. Held: `locked`, exit 0, no docker call.
2. Parse `tag.env`. Load `current.digests` if present.
3. **Recovery (R13), only if `current.digests` exists, and before any registry call**, so a reboot
   during an outage still recovers. Read running digests. A failing `docker ps` is `docker-unavailable`,
   exit 1, never "no containers". `docker ps` has no `-a`, so a stopped or created-but-never-started
   container counts as missing: a run killed mid-`up`, or a stack someone stopped, gets re-applied.
   Anything other than exactly one running container per service with
   `.Config.Image` equal to `current` means: log `reapplying-current`, write the override from `current`,
   `up`, wait for health. Then `reapplied` exit 0, or `reapply-failed` exit 1. This never dumps and never
   changes `current`, `previous` or `bad.revision`. New digests wait for the next tick.
4. Read remote digests for `$tag`. Failure: see Decision 5.
5. Equal to `current`: `noop`, exactly one line, exit 0 (R9).
6. `docker pull -q repo@digest` for all three (R10.1). Failure: `pull-failed`, exit 0.
7. Read the three revision labels (R10.2). Any empty, not all equal, or not matching `^[0-9a-f]{7,64}$`:
   `label-mismatch`, exit 0, retried next tick. A label comes from the image, so it is untrusted input:
   a malformed one never reaches `GC_BACKUP_CMD`, a filename, `bad.revision` or a log line verbatim.
8. Revision equals `bad.revision`: `skip-bad-revision`, exit 0 (R11).
9. `$GC_BACKUP_CMD --pre-update <revision>` (R10.3). Non-zero: `dump-failed`, exit 1.
10. If `current` exists: `previous.digests := current.digests` (R10.4), and write the rollback override
    `digests.rollback.yml` from `current`, both **before** touching any container, so a rollback needs no new
    disk space. A failed write here, or of the deploy override in step 11: `state-write-failed`, exit 1, no `up`.
11. Write the override, `up` (R10.5), wait for health (R10.6). Healthy means, for every service: exactly
    one container, `.Config.Image` equal to the expected ref, and health status `healthy`. `starting`,
    `unhealthy` and `none` (no healthcheck) are not healthy. The deadline starts when `up` returns. A
    non-zero `up` goes straight to step 13.
12. **Healthy:** `current.digests := new`, remove `digests.rollback.yml`, log `updated revision=<r>`, prune
    (Decision 4), exit 0. `bad.revision` stays (D-1). If `current.digests` can't be written:
    `state-write-failed`, exit 1, no prune; the next tick takes the crash table's round trip. If the rollback file
    can't be removed: `state-cleanup-warning`, and carry on to `updated`. A leftover is harmless, because a rollback
    point only counts when written in the same run, and step 10 overwrites the file.
13. **Not healthy:**
    - Write `bad.revision` **first**, so a crash during rollback can't retry a known-bad release. If that
      write fails, log `state-write-failed` and **carry on rolling back**: a full disk must not stop a rollback.
    - No rollback point written this run (first run): `no-rollback-point`, exit 1.
    - Otherwise `mv` `digests.rollback.yml` over `digests.override.yml`, `up`, wait for health. `rolled-back`
      exit 1, or `rollback-failed` exit 1, including when that `mv` fails. `current` is unchanged either way.
    - **Never restores a dump (R12)**, and doesn't call `GC_BACKUP_CMD` again.

**`write_atomic` must return non-zero rather than rely on `set -e`.** It is called as `write_atomic … || …`,
where bash ignores `set -e` inside the function, so each step checks its own status: a failed write removes the
temp file and returns 1, and never reaches `mv`. A truncated state file must be impossible. There is one `sync`,
on the temp file, with no fallback: a bare `sync` can't report an I/O error, so it would forgive a failed fsync.
Recovery (step 3): a failed `write_override` is `reapply-failed reason=state-write`, exit 1, retried next tick,
with no `up`. **Accepted limit:** a crash or a failed rollback `up`, then a full disk, can leave an unhealthy release
running until space returns, even when the bytes for `current` are already on disk. It is logged at exit 1 and
recovers by itself, and `up` is unlikely to work on that disk anyway.

**`compose_up` discards compose's stderr as well as its stdout, and logs `compose-up-failed exit=<n>`.** Real
compose echoes malformed `env_file` values on stderr, including secrets from `/etc/gc/*.env`, and the journal
would keep them. To see the error, an operator re-runs the command by hand (D6's runbook).

Step 10 fixes a mismatch in the design's state machine, which sets `previous := old` only on success
while R10.4 records it before deploying. Writing it early is what lets a rollback find it.

**Crash points (R13):**
| Dies at | State afterwards | Next tick |
|---|---|---|
| Before step 10 | unchanged | normal update (pull cached, dumps again) |
| After step 10, before `up` | `previous` = `current` | normal update |
| During `up` or health wait | running is mixed or new; `current` old | re-applies `current`; the tick after updates again |
| Healthy, before `current` written | running new; `current` old | same: a needless round trip, safe because migrations are expand-only (R12) |
| During rollback | `bad.revision` written; running mixed | re-applies `current`; later ticks skip the bad revision |

**Exit codes:** 0 means nothing a person needs to do (`noop`, `updated`, `reapplied`, `locked`,
`registry-unreachable`, `pull-failed`, `label-mismatch`, `skip-bad-revision`). 1 means look at the journal
(`bad-config`, `docker-unavailable`, `dump-failed`, `state-write-failed`, `rolled-back`, `rollback-failed`,
`no-rollback-point`, `reapply-failed`). `prune-warning` and `state-cleanup-warning` never change the code. `compose-up-failed` is logged
beside whichever of those follows, and doesn't set the code itself.

**Log format:** every line starts `gc-update: <event>`, then `key=value` pairs. Tests match on the event
names above.

**Exact docker calls.** The stub answers only these and exits 99 on anything else, which fails the test:
```
buildx imagetools inspect <repo>:<tag> --format {{.Manifest.Digest}}
buildx version
ps --filter label=com.docker.compose.project=gc --filter label=com.docker.compose.service=<svc> --format {{.ID}}
inspect --format {{.Config.Image}} <id>
inspect --format {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} <id>
pull -q <repo>@<digest>
image inspect --format {{index .Config.Labels "org.opencontainers.image.revision"}} <repo>@<digest>
compose -p gc -f <compose> -f <state>/digests.override.yml up -d web api rules
image ls --digests --format {{.Repository}} {{.Digest}} <repo>
image rm <repo>@<digest>
```

**Units.** No hardware or proxy assumptions: no `MemoryMax`, `CPUQuota` or similar, no proxy ordering.
- `gc-update.service`: `Type=oneshot`, `ExecStart=/opt/gc/deploy/vm/gc-update.sh`,
  `After=docker.service network-online.target`, `Wants=network-online.target`, `UMask=0077`,
  `TimeoutStartSec=30min`, `Environment=DOCKER_CONFIG=/root/.docker`. HOME isn't set for a system
  service without `User=`, and the registry login must be found. A timeout kill is just an interrupted
  run (R13). Slow link? Raise it with a drop-in.
- `gc-update.timer`: `OnCalendar=*:0/5` (parses on this box: `*-*-* *:00/5:00`), `Unit=gc-update.service`,
  `WantedBy=timers.target`. No `Persistent=`.
- `gc-backup.service`: `Type=oneshot`, `ExecStart=/opt/gc/deploy/vm/gc-backup.sh --daily`, `After=docker.service`,
  `UMask=0077`.
- `gc-backup.timer`: `OnCalendar=*-*-* 03:15:00`, `Persistent=true` (a missed run fires after boot),
  `Unit=gc-backup.service`, `WantedBy=timers.target`.

**Prerequisites on the VM:** bash, `flock`, `gzip`, `awk`, coreutils, findutils, Docker with the compose and buildx plugins.

**Backup hardening (from review).** The failure line's `reason` is a fixed label, never text from stderr. The script
searches the whole captured stderr with `grep -q`, takes the first of these that matches, and logs only the label,
as `dump failed (exit <n>): <label>`:

| stderr contains | label |
|---|---|
| `Access denied` | `access-denied` |
| `Can't connect` or `Unknown MySQL server host` | `cannot-connect` |
| `Unknown database` | `unknown-database` |
| `unknown option` or `unknown variable` | `bad-credentials-file` |
| `No such image` or `Unable to find image` | `image-missing` |
| `network`, then later `not found`, on one line | `network-missing` |
| anything else | `unrecognised` |

Filtering failed twice: a real mysqldump 8.0.46 echoes a `backup.cnf` line whole when it has no `=`
(`unknown option '--password <secret>'`), and also `(value '<secret>')` and `Can't get stat of '<secret>'`. To see
the real error, an operator runs the same `docker run` by hand (D6's runbook), as with `compose_up`.
`GC_PREUPDATE_KEEP` is read as decimal even when zero-padded (`10#`). Zero, or a value longer than 6 characters,
falls back to 5: a longer one could overflow arithmetic, wrap negative and delete every older dump. At
start, the script removes its own `.tmp.*` files older than a day, since a SIGKILL or power loss leaves them behind
and a full disk blocks deploys. Retention never removes the file this run just wrote: it keeps that one plus the
newest `keep - 1` others, even if a clock error has left future-dated names.

## Tasks

The record of D1 and D2. Their dotted sub-tasks predate the task index, and their lowercase `verify` lines aren't
the run's. D3 to D7 are under "Deferred, now planned".

| id | goal | reqs | deps | risk |
|---|---|---|---|---|
| D1.1 | Tests: harness + the check path | R9, R13, R15 | - | low: test only |
| D1.2 | Updater: lock, config, check path; units; wiring | R9, R13 | D1.1 | **high**: `.kit/verify.env` affects every `fast`; runs as root on the VM |
| D1.3 | Tests: update, rollback, refusals | R10, R11, R12, R15 | D1.2 | low: test only |
| D1.4 | Updater: update and rollback | R10, R11, R12 | D1.3 | **high**: production deploy logic |
| D1.5 | Tests: interrupted runs, prune | R13, R15 | D1.4 | low: test only |
| D1.6 | Updater: recovery, prune | R13 | D1.5 | **high**: removes images on a VM shared with ECS |
| D2.1 | Tests: dump, retention, secrets | R16 | - | low: test only |
| D2.2 | Backup script and units | R16 | D2.1 | **high**: data, credentials |
| S1 | Seam test: real updater + real backup | R10, R16 | D1.6, D2.2 | medium: proves the contract the parallel tasks share |

D1.x and D2.x run in parallel; no file overlaps. S1 runs after both merge.

### D1.1: tests, harness and check path (about 230 lines)
- **owns:** `deploy/vm/test/gc-update.test.js`
- **verify:** `node --test deploy/vm/test/gc-update.test.js` is red because the script is absent (assert
  it exists, so it isn't a spawn error). `agent-verify fast` passes (no wiring yet).
- **Harness.** Stub `docker` generated at runtime (`#!<process.execPath>`), driven by a scenario JSON:
  remote digests per `repo:tag`, labels per digest, health per digest, running images, failure switches.
  - Each call appends `{argv, env-has-canary, snapshot of previous.digests}` to a shared log, so **order
    across docker and the backup fake is one sequence**.
  - `compose up` reads the `-f` override and updates the stub's running images, so a rollback really
    changes what's running.
  - Unknown argv: exit 99.
  - Fake `GC_BACKUP_CMD` logs its argv and honours a failure switch. Fake `mysql`, `zcat` and `gunzip` on
    PATH log any call.
  - Spawn with a minimal env: every `GC_*` set, temp dirs only, `GC_HEALTH_TIMEOUT=1`, `GC_HEALTH_POLL=0.1`.
- **Every run, automatically (harness-level "never touches tdp-db"):** no unknown calls; no argv contains
  `tdp-db` or `mysql`; no `prune`, `down`, `stop`, `restart`, `exec`, `system`, `network`, `compose pull`,
  `--remove-orphans`, or `-f`/`--force` on `image rm`; every `compose` has `-p gc`; every `pull` is one of
  the three repos, by digest.
- **Tests:**
  - U1 no-op: exit 0, exactly one output line (stdout + stderr), no pull, no state write.
  - U2 lock held: `locked`, exit 0, zero docker calls. Hold it with
    `spawn('flock', [lock, 'sleep', '30'], {detached: true})` and poll until `flock -n` fails.
    **Clean up with `process.kill(-pid)`**: killing only `flock` leaves `sleep` holding the lock
    (confirmed here).
  - U3 registry unreachable: exit 0, `registry-unreachable`, no pull or state change. Also when only one of
    three reads fails, and when output isn't a digest.
  - U4 buildx missing: `bad-config`, exit 1.
  - U5 `docker ps` failing: `docker-unavailable`, exit 1, no `up`.
  - U6 pin no-op: `GC_TAG=sha-x` resolves to `current` while `main` differs: `noop`, and the lookups use
    `:sha-x`.
  - U7 ambient `GC_TAG` is ignored, and missing or empty `tag.env` means `main`.
  - U8 malformed pin (`GC_TAG=$(touch <path>)`): `bad-config`, exit 1, and the file isn't created. Proves it
    isn't sourced.
  - U9 malformed `current.digests`: `bad-config`, exit 1, no `up`.
  - U10 static: scripts executable; timer `OnCalendar=*:0/5`; service fields above; default paths and
    `GC_HEALTH_TIMEOUT` 120 in the source; no `shib|apache|httpd|caddy|MemoryMax|CPUQuota|nproc|meminfo`
    in the script or units (Trevor: no such assumptions).

### D1.2: updater skeleton, units, wiring (about 170 lines)
- **owns:** `deploy/vm/gc-update.sh`, `deploy/vm/gc-update.service`, `deploy/vm/gc-update.timer`,
  `.kit/verify.env`
- Only U1 to U10 have to pass. Reading running digests lands here (U5 needs it). A mismatch, or a tick
  that would update, can exit with a clear "not implemented" error until D1.6 and D1.4 replace it.
- **verify:** `node --test deploy/vm/test/gc-update.test.js && agent-verify fast`, then
  `grep -c "gc-update:" .agent/logs/fast-*extra*.log` is non-zero, proving the wiring runs the file.

### D1.3: tests, update and rollback (about 200 lines)
- **owns:** `deploy/vm/test/gc-update.test.js`
- **verify:** the new tests are red on the new behaviour, U1 to U10 still pass. `agent-verify fast` is red
  only from these.
- **Tests:**
  - U11 happy path order, from the one log: pull ×3 by digest, label ×3, backup `--pre-update <rev>`,
    `previous.digests` already holds the old digests at the moment of `up` (the stub's snapshot), `up` with
    the override's exact images, health. `current` is new afterwards, and `updated` logged. Prints the override
    with `t.diagnostic` (for check 0). R10.
  - U12 first run: no state files, deploys, no `previous.digests`, `current` written.
  - U13 first run unhealthy: `no-rollback-point`, `bad.revision`, exit 1, one `up` only.
  - U14 pin deploys an older release through the same path.
  - U15 tag moves mid-tick: the stub moves `:main` after the first read; every pull and label read still
    uses the digests read.
  - U16 label mismatch: refuses, no dump, no `up`, state unchanged, exit 0. **Next tick with agreeing labels
    deploys.** Also an empty label, and three agreeing but malformed labels (`../x`, a value with a
    newline), whose text must not appear in the output.
  - U17 pull failure: `pull-failed`, no dump, no `up`.
  - U18 dump failure: `dump-failed`, exit 1, no `previous` change, no override, no `up`. Next tick retries the
    dump. Same with `GC_BACKUP_CMD` pointing at a missing file.
  - U19 health failure: state has `current`=A, `previous`=Z; B is unhealthy. Second `up` uses **A, not Z**.
    `bad.revision`=B's revision, `current`=A, `rolled-back`, exit 1. R11.
  - U20 `none` health counts as failure; `starting` until the deadline counts as failure.
  - U21 non-zero `up`: rolls back at once.
  - U22 bad revision skipped: next tick has `skip-bad-revision`, no dump, no `up`. **A newer revision then
    deploys**, and `bad.revision` keeps its content (D-1); a later failure overwrites it, and after a pin and
    unpin the bad revision is still skipped.
  - U23 rollback doesn't restore (R12): `GC_BACKUP_CMD` called exactly once, fake `mysql`, `zcat`, `gunzip`
    never called.
  - U24 rollback itself unhealthy: `rollback-failed`, exit 1, `current` unchanged.

### D1.4: update and rollback (about 100 lines)
- **owns:** `deploy/vm/gc-update.sh`
- **verify:** `node --test deploy/vm/test/gc-update.test.js && agent-verify fast` (U1 to U24).
  Lead also runs `docker compose -f <fixture> -f <generated override> config --images` (check 0 below).

### D1.5: tests, interrupted runs and prune (about 150 lines)
- **owns:** `deploy/vm/test/gc-update.test.js`
- **verify:** new tests red on the new behaviour, earlier ones pass.
- **A real kill:** spawn the script with async `spawn(…, {detached: true})`. The stub writes a marker and
  blocks at the chosen call. The test polls for the marker, then sends `process.kill(-child.pid, 'SIGKILL')`.
  Never kill from inside the stub, and never use `spawnSync` here.
- **Tests:**
  - U25 running ≠ `current` (state-simulated, mixed web=new, api=old): `reapplying-current`, `up` with
    `current`, `reapplied`, exit 0. No backup call, no pull, `previous`, `current` and `bad.revision`
    byte-identical.
  - U26 real kill during the first `up`, then a second tick re-applies `current`, then a third updates. R13.
  - U27 real kill during the rollback `up`: `bad.revision` is already written; the next tick re-applies; the next
    skips.
  - U28 recovery with the registry down: re-applies, with no `buildx` call before it.
  - U29 two containers for one service, or none: counts as mismatch.
  - U30 running value without `@sha256:` (a hand-started `:main`): counts as mismatch.
  - U31 re-apply unhealthy: `reapply-failed`, exit 1, state unchanged. Next tick, running matches, so it goes on
    to the normal check rather than looping.
  - U32 prune removes only digests outside `current ∪ previous`, from the three repos.
  - U33 the stub's `image ls` also returns ECS and `mysql` rows (for a listing with no repo argument, and mixed
    into a repo's rows): never removed.
  - U34 a failing `image rm`, or a failing `image ls`: exit 0, `updated`, `prune-warning`, no rollback, `current`
    is new.
  - U35 no prune on no-op, skip, rollback or re-apply.

### D1.6: recovery and prune (about 70 lines)
- **owns:** `deploy/vm/gc-update.sh`
- **verify:** `node --test deploy/vm/test/gc-update.test.js && agent-verify fast` (U1 to U35).

### D2.1: tests, backup (about 200 lines)
- **owns:** `deploy/vm/test/gc-backup.test.js`
- **verify:** `node --test deploy/vm/test/gc-backup.test.js` is red because the script is absent.
  `agent-verify fast` passes.
- **Harness:** its own stub `docker`, answering only the two calls in Decision 3. `docker run` prints a
  scenario-chosen body, ending in `-- Dump completed on 2026-11-08` unless told otherwise, and exits with a
  chosen status. A temp `GC_ENV_DIR` has `backup.cnf` (0600) and an `api.env`, both with canaries.
- **Tests:**
  - B1 `--daily` happy: exit 0, one line with the absolute path and the right byte count, file is mode 0600, and
    `gzip -dc` gives the stub's body.
  - B2 the exact argv of `docker run`: `--single-transaction`, `--defaults-extra-file` first after the image,
    `--pull never`, `--log-driver none`, `--network tdp-db`, a read-only mount of `backup.cnf`, no `-t`.
  - B3 **retention keeps exactly 14:** 20 older daily files, 7 pre-update and `gc-manual.sql.gz`. After `--daily`:
    exactly 14 daily, the newest by date, with fixture mtimes deliberately shuffled. Pre-update and manual
    files are untouched.
  - B4 fewer than 14 daily: nothing deleted.
  - B5 same-date rerun: one file, count unchanged.
  - B6 `--pre-update abc1234`: creates its file, keeps the newest 5 pre-update, and every daily file stays,
    including with 14 present. **Daily count is unchanged, however many pre-update runs happen.**
  - B7 `GC_PREUPDATE_KEEP` is honoured.
  - B8 `docker run` exits non-zero: exit 1, no final file, no temp file left, **no retention ran** (20 daily still
    there).
  - B9 exit 0 with a truncated body (no trailer): the same as B8.
  - B10 no running `tdp-db` mysql (`ps` empty), or two lines: exit 1, no `docker run`.
  - B11 `GC_DB_CLIENT_IMAGE` set: `docker ps` isn't called.
  - B12 credentials: mode 0644 or a missing `backup.cnf`: exit 1, no docker call.
  - B13 no leaks: neither canary in the stub's argv log, the stub's env, stdout or stderr; and on a failed run too.
    Source contains no `MYSQL_PWD`, `--password`, `api.env`, `set -x`.
  - B14 usage: no args, unknown mode, bad revision (`../x`): exit 2, no docker call.
  - B15 retention can't delete (a stub `rm` on PATH that fails for `gc-daily-*` arguments): still exit 0, with a
    warning on stderr.
  - B16 never: no `pull`, `exec`, `restart`, `stop`, `compose`, and `ps` is read-only.
  - B17 static: executable; timer daily and `Persistent=true`; `ExecStart` has `--daily`; same no-assumption regex as
    U10.

### D2.2: backup script and units (about 130 lines)
- **owns:** `deploy/vm/gc-backup.sh`, `deploy/vm/gc-backup.service`, `deploy/vm/gc-backup.timer`
- **verify:** `node --test deploy/vm/test/gc-backup.test.js && agent-verify fast`. Run the test file explicitly:
  until D1 merges, `fast` in this worktree doesn't run it.

### S1: seam test and CI workflow (about 100 lines)
- **owns:** `deploy/vm/test/gc-seam.test.js`, `.github/workflows/deploy-vm.yml`. Both are new, and owned only
  here, so D1's and D2's ownership stays disjoint and each stays testable alone. It adds no product code. If
  the seam test fails, that's a bug in one script: report it, and the owner of that script's task fixes it.
- **Workflow:** same shape as `.github/workflows/contract.yml` (trigger style, `permissions: contents: read`,
  checkout and Node setup). Path filter `deploy/**` and its own file. One step:
  `node --test deploy/vm/test/`. No `npm ci`, no secrets, no Docker. It proves nothing about real docker.
- **verify:** `node --test deploy/vm/test/gc-seam.test.js && agent-verify fast`, then
  `grep -c "gc-backup:" .agent/logs/fast-*extra*.log` is non-zero, proving the wiring picked up D2's file. The
  workflow can't be run here; parse it as YAML and say it has not run on GitHub.
- **Tests,** real `gc-update.sh` + real `gc-backup.sh` (default `GC_BACKUP_CMD`) + one stub:
  - S1a an update writes one `gc-preupdate-*-<revision>.sql.gz` before `up`, with the daily count unchanged.
  - S1b the stub's `docker run` fails: `dump-failed`, no `up`.
  - S1c truncated dump: the same.
  - S1d the revision the updater passes (a full 40-character sha) satisfies the backup's regex, so the real
    call exits 0 rather than 2.
  - S1e canary absent from all logs across the whole run.

### Lead, after merging all of it
`agent-verify fast`, `agent-verify full`, `agent-verify diff` on `ship/vm-deploy`, with diff's "Needs attention"
items first in the hand-off. Then run the mutation table.

## Mutations a test-writer should prove fail

Apply one, run the named test file, confirm the named test goes red, restore it. Implementers don't do this; the
test-writer lists the outcome and the lead runs them after D1.6 and D2.2.

**gc-update.sh**
| Mutation | Must fail |
|---|---|
| Remove the `flock` | U2 |
| Print a second line on no-op | U1 |
| Source `tag.env` instead of parsing it | U8 |
| Honour an ambient `GC_TAG` | U7 |
| Treat a failing `docker ps` as "no containers" | U5 |
| Pull or read labels by tag instead of digest | U15 |
| Dump before the label check | U11, U16 |
| Write `previous.digests` after `up` | U11 |
| Skip writing `previous.digests` at all | U19 (rolls back to Z) |
| Accept an empty label as agreement | U16 |
| Drop the label format check | U16 |
| Drop the label comparison | U16 |
| Ignore the backup's exit status | U18 |
| Write `current.digests` before health passes | U19 |
| Treat `none` as healthy | U20 |
| Treat `starting` as healthy, or ignore the deadline | U20 |
| Ignore a non-zero `up` | U21 |
| Don't record `bad.revision` | U22 |
| Clear `bad.revision` after a success (D-1) | U22 |
| `write_atomic` writes in place, with no temp file or `mv`, or without `sync` | U37 |
| Show compose's stderr | U38 |
| Stop rolling back when `bad.revision` can't be written | U39 |
| Ignore a failed step 13 `mv` | U41 |
| Unguarded `rm` of the rollback file, or `state-cleanup-warning` not logged | U43 |
| Fall back to a bare `sync` | U44 |
| Log any text from stderr, or a label for the wrong wording | B18 |
| Read `GC_PREUPDATE_KEEP` as octal, or let zero through | B21 |
| Write `bad.revision` after the rollback | U27 |
| Restore or re-dump during rollback | U23 |
| Run recovery after the registry read | U28 |
| Dump during recovery, or change `previous` | U25 |
| Restore `ps -a` | U36 (the real command would then log `noop` on a stopped stack) |
| Use `--remove-orphans`, or `up -d` with no service list | harness assertion, U11 |
| Replace the prune loop with `docker image prune -a` | harness assertion, U33 |
| Drop `previous` from the keep set | U32 |
| Drop the exact-repository check | U33 |
| Let a prune failure propagate (`set -e`) | U34 |

**gc-backup.sh**
| Mutation | Must fail |
|---|---|
| Keep 15, or 13 | B3 |
| Retention glob `gc-*.sql.gz`, ignoring class | B3, B6 |
| Retention by mtime | B3 (fixtures have shuffled mtimes) |
| Retention before the dump | B8 |
| Remove `pipefail` | B8 |
| Drop the trailer check | B9 |
| Write straight to the final filename | B8, B9 |
| Drop `--single-transaction`, `--pull never` or `--log-driver none` | B2 |
| Pass the password with `-p` or `MYSQL_PWD` | B13 |
| Skip the credential-file mode check | B12 |
| Default to `--daily` with no args | B14 |
| Skip the umask and the directory `chmod` together, so the file is 0644 (removing the umask alone changes nothing: `mktemp` already makes the file 0600) | B1 |
| Let a failed retention fail the run | B15 |

## The stub gap and the VM check

**The stubs prove the logic, not the docker CLI.** A stubbed test passes even if a real flag, Go template
or output format is wrong, because the test and the script agree with each other, not with Docker. This is a
real gap, and it stays open until someone runs the checks below.

**Already proven, with the real CLI in this sandbox, 2026-11-08** (docker 29.1.3, compose 2.40.3, buildx
0.37.1, no daemon): the override merge (Decision 1); the `imagetools inspect` template and failure mode
(Decision 5); and the existence of `run --pull/--log-driver/--mount/--network/--entrypoint`,
`image ls --digests --format` and `compose ps/up` flags in `--help`.

**Check 0, runnable here, repeat after D1.4 (no daemon):** U11 prints the override it saw with `t.diagnostic`.
Copy that text to a file under `$TMPDIR`, write a fixture compose file with services `web`, `api`, `rules`
beside it, and run `docker compose -f <fixture> -f <override> config --images`. Expect three digest refs. Not
in the test suite, since Docker is always stubbed there.

**Not proven anywhere yet (needs a daemon, images, MySQL):** `docker ps` label filters, `.Config.Image` holding
the digest, `image ls --digests` matching the remote digest, `.State.Health`, `image rm repo@digest`, a
real dump through `--log-driver none`, `mysqldump`'s flags and grants, and the units under real systemd.
`systemd-analyze verify` can't run in this sandbox (`Failed to setup working directory: Read-only file
system`).

**VM check for Trevor, after D3 to D5 exist and before enabling the timers,** as root, with
`R=ghcr.io/humanities-ai/gc-web`:
1. Registry and credentials, under systemd's environment:
   `systemd-run --wait --pipe -p Environment=DOCKER_CONFIG=/root/.docker docker buildx imagetools inspect $R:main --format '{{.Manifest.Digest}}'`.
   Expect `sha256:…`. Call it `D`.
2. Pull and agreement:
   `docker pull -q $R@$D`, then `docker image ls --digests --format '{{.Repository}} {{.Digest}}' $R`. Expect a line
   with exactly `$R $D`. **If it differs, the prune and the no-op comparison are unsafe. Stop.**
3. Label: `docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' $R@$D`.
   Expect the full commit sha.
4. Backup: `/opt/gc/deploy/vm/gc-backup.sh --pre-update 0000000`. Expect exit 0 and one line.
   `gzip -t <file>`; `zcat <file> | tail -n1` shows `-- Dump completed`; no leftover container in `docker ps -a`.
   Run `ps -ef` in another shell during a dump and confirm no password appears. Then `chown` a copy of
   `backup.cnf` to another user, point `GC_ENV_DIR` at it, and expect a refusal: the `[ -O ]` check can't
   be tested unprivileged.
5. Restore that dump into a **scratch** database (never `gc`) and compare table counts. A backup nobody has
   restored isn't proven.
6. First deploy: `systemctl start gc-update.service`, then `journalctl -u gc-update -n 20`. Then
   `docker ps -a --filter label=com.docker.compose.project=gc --filter label=com.docker.compose.service=web --format '{{.ID}}'`,
   and `docker inspect --format '{{.Config.Image}}' <id>`: expect `$R@sha256:…`. Then
   `docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' <id>`: expect `healthy`.
7. No-op: start the service again. Expect exactly one new journal line, `noop`. Then `docker stop` the
   `web` container and start the service again. Expect `reapplying-current`, `reapplied`, and `web` running.
8. Prune scope: `docker image ls --format '{{.Repository}}:{{.Tag}} {{.ID}}' | grep -v gc- > /tmp/before`. After the
   next real update, the same command must produce an identical file, and an old `gc-*` digest must be gone.
9. Rollback, once, before cutover: pin a tag whose image fails its healthcheck. Expect `rolled-back`, `bad.revision`
   set, the previous digests running. Then remove the pin and delete `bad.revision`.
10. Secrets and one-off containers: with a scratch `backup.cnf`, try a typo in the password key (`pasword=<x>`)
    and a password line with no `=` (`password <x>`). Each time expect `dump failed (exit <n>): bad-credentials-file` in the journal
    and no `<x>` (`journalctl -u gc-backup | grep -c '<x>'` is 0). If it says `unrecognised`, this client words the
    error differently: add that wording to the label table. Then run a tick with
    `docker compose -p gc run --rm api sh` open. If it logs `reapply-failed`, add
    `--filter label=com.docker.compose.oneoff=False` to both `ps` calls: a one-off import or seed must not trip
    recovery.
11. Units: `systemd-analyze verify` on all four, `systemctl list-timers 'gc-*'`. `tdp-db`: compare
    `docker inspect --format '{{.Id}} {{.State.StartedAt}}'` on the mysql container before and after steps 6 and 9.
    Expect no change.

## Requirement coverage

| Req | Where |
|---|---|
| R9 | U1, U3, U6, U10 (cadence is static; real firing: production action 13) |
| R10 | U11 to U18 |
| R11 | U19 to U22, U24 |
| R12 | U23. The manual step's documentation is D6. |
| R13 | U2, U25 to U31 (real SIGKILL, no real reboot) |
| R15 | All of `gc-update.test.js`: no-op U1, update U11, rollback U19, label mismatch U16, interrupted U26 |
| R16 | B1 to B17, S1. Restore steps are D6; real restore is VM check 5. |

## Deferred, now planned: D3 to D7

D3 to D7 waited for gc-api, and `apps/api` still doesn't exist. They are planned for a run on `ship/vm-deploy`,
cut from the base without gc-api (D-4). Nothing below reads `apps/api` at test time. The
constraints they inherit:
- **D3, Images.** Config label `org.opencontainers.image.revision` on all three (Decision 1). `gc-web` needs a
  healthcheck tool available: `nginx:*-alpine` has `wget`.
- **D4, Compose and dev proxy.** "What D4 must provide".
- **D5, Publish workflow.** Tags `sha-<sha>` on all three, for pinning. R1's gate should include
  `deploy/vm/test/` as well as `deploy-vm.yml`: a push to `main` with no `deploy/` change skips that workflow.
- **D6, Runbook.** Must cover: the VM check above; manual rollback by pin (Decision 5); how to retry a
  `bad.revision`; stopping the timer before taking the stack down; `backup.cnf` and the user's grants; updating
  scripts and `compose.yml` on the VM, which **the updater doesn't do** because they aren't in any image; the
  proxy re-resolve note; seeing a real error by hand, since the journal only has `compose-up-failed` and a fixed
  dump label: re-run the updater's `docker compose … up -d web api rules` and the backup's `docker run … mysqldump`
  in a shell, with stdout sent to `/dev/null` for the dump, and the warning that this output can contain secrets.
  And the restore recipe (R12, R16), with a user that has write grants, into a scratch
  database first:
  ```
  gzip -dc <dump> | docker run -i --rm --pull never --log-driver none --network tdp-db \
    --mount type=bind,src=<admin cnf>,dst=/run/gc/admin.cnf,readonly --entrypoint mysql <image> \
    --defaults-extra-file=/run/gc/admin.cnf <database>
  ```
- **D7, Repo docs.** AGENTS.md's Layout and Testing sections: `deploy/`, and that `EXTRA_FAST_CMD` now also runs
  `deploy/vm/test/`.

### Rules added for the rest of the spec

The earlier "Rules for every task" still apply. These add to them:
- **One task at a time.** The box has 2 CPUs and 3.9 GB. No parallel tasks, and no build beside anything else.
- **No Docker daemon.** Never try `docker build`, `up` or `run`: the socket is hidden. `docker compose config` and
  `docker buildx imagetools inspect` work. Say in every hand-off that images, nginx, Caddy, hadolint and the smoke
  run are unproven until CI. `actionlint`, `hadolint` and `shellcheck` aren't installed.
- **Only `docker compose config` touches the real CLI in tests.** All other docker calls stay stubbed. If `docker
  compose` is missing, the test fails with a clear message and never skips. GitHub's `ubuntu-latest` has it.
- **New tests go in `deploy/vm/test/`**, so `EXTRA_FAST_CMD` runs them with no `.kit/` change (a run guard blocks
  `.kit/*`). Prefix test names `check-bundle:`, `images:`, `compose:`, `smoke:`, `publish:`, `runbook:`, `repo-docs:`.
- **Generate fixtures at runtime under `fs.mkdtempSync`, and commit none.** `node --test <dir>` runs every `.js`
  below it, so a committed bundle fixture would run as a test.
- **The tests stay dependency-free.** `deploy-vm.yml` runs no `npm ci`, and nothing is hoisted, so no YAML library is
  available to them. They read files as text, plus JSON from `docker compose config --format json`.
- **What the shell guard blocks, and the way round it that is allowed:** Bash commands naming `api.env`,
  `rules.env`, `mysql.env` or `tag.env` (`deploy/*.env.example` is fine), or holding `--host 0.0.0.0` or `HOST=0.0.0.0`
  (`.kit/deny-commands`). Use the Write tool for those files, and assemble the strings in JS in tests. Don't grep for
  them in a Bash command. Confirmed tonight: a heredoc naming `/etc/gc/api.env` was refused.
- **Test-writers:** new tests are red for the stated reason, never a harness error, and `agent-verify fast` is red
  until the implementer finishes, because `EXTRA_FAST_CMD` runs the directory. Report that; it's expected.
- **Hand-offs say which of the row's checks ran for real and which only as text.**

### Decided by this plan (Trevor: say if any is wrong)

| Decision | Why | How we'd notice, and the cost to undo |
|---|---|---|
| Images are `linux/amd64` only | Emulated builds of two CRA apps are slow. The spec warns VM hardware may differ, so this is a stated assumption | VM check step 2 fails at `pull` with "no matching manifest". One line in `publish.yml` |
| `HEALTHCHECK` lives in the Dockerfiles, `compose.yml` has none | Design's table already puts two there. A rollback then uses that release's own check | `images:` tests assert all three. Moving them is small |
| Smoke seeds from the checkout, not the image | D-5: no demo data path in production. `seed` needs `apps/admin/mock-backend/seed.js`, which isn't in the image, so `seed` fails there | A `seed` run in the image errors out. Intended |
| R1's gate adds `test-rules` and `test-deploy` | `gc-rules` ships without its suites otherwise, because `rules.yml` is path-filtered and doesn't gate publishing | Longer CI. Delete a job |
| Actions by major tag, as every existing workflow does (`docker/build-push-action@v7`, `login-action@v4`, `setup-buildx-action@v4`; latest majors read 2026-11-09) | Matches the repo. Pinning by SHA is a repo-wide change | These jobs hold `packages: write`. Worth a hardening pass later |
| `hadolint --failure-threshold error` | Nobody can run it tonight, so warnings must not turn the first CI run red | Warnings appear in the log only |
| No committed `.env` of any kind, env templates are `deploy/{api,rules,mysql}.env.example` | Design says so. Checked: not gitignored, and neither scanner reads them as a real `.env`. Gitleaks' example allow-list only covers files named exactly `.env.example`, so **it does scan these**; `CHANGE_ME` values pass (run tonight) | `agent-verify full` |

### Corrections to the spec

Each is settled by a requirement, a decision or a test run, so none needs a decision. **Where this table and
design.md differ, this table wins.** D7 updates design.md to match.

| Spec text | Correct version | Evidence |
|---|---|---|
| design.md `gc-web`: "copy each `.env.example` to `.env`" | **Don't copy.** Set only the R3 values | Run 2026-11-09. `recycleUtils.js:19` defaults a parameter to `process.env`, so webpack inlines the whole env object into admin's chunk. With `REACT_APP_BASE_API_DEV` set, `localhost:3002` appears in `main.*.chunk.js` and R3 fails. Without it, both bundles pass |
| design.md `gc-web`: silent on source maps | `GENERATE_SOURCEMAP=false` | Same run: the `.map` files hold `localhost:8000`, from `|| "http://localhost:8000"` in the sources. With maps off there are none, and the check passes. It also keeps sources off a public site |
| R3's three strings | Also forbid `grammarcruncher.languages.ufl.edu/submission` | `apps/student/src/components/Submission.js:45` hard-codes it. It's unreachable today (nothing imports it, and it isn't in the bundle), and the check keeps it that way |
| design.md `api` env list | Add `GC_INSTRUCTOR_DEPTS=*`, `GC_INSTRUCTOR_AFFILIATIONS=faculty;staff`, `CORS_ORIGINS=` (empty). `GC_INSTRUCTORS` stays empty | gc-api D-2, R14, R18, design "Production actions" 2 |
| Routing table: "the department attribute and `eduPersonAffiliation`" | `X-Remote-Affiliation` from `primary-affiliation` (or what UF confirms). `X-Remote-Dept` isn't needed at launch. Identity: eppn or `glid`, the same value for gc-api and the Rule Engine | gc-api design, "What the headers carry at UF" |
| Production action 5: "eppn, the department attribute and affiliation" | The identity attribute and `primary-affiliation`. Department only to narrow D-2 later | Same |
| Production action 6: "import …, or seed" | Import a snapshot if one exists, otherwise start empty. **Never seed production** | gc-api D-5 |
| R14 "seed gc-api", design step 3 "seed" | The seed runs from the checkout against the throwaway MySQL | See "Decided by this plan" |
| design.md publish step 1: gc-api "with a `mysql:8.4` service" | `scripts/test-db.sh`, which already runs `test:db`, `test:differential` and the contract check | gc-api D-3, design "Testing approach" |
| design.md: "`deploy/tdp-db/init/` holds no grants" | No `init/` directory and no init mount at all | Same intent; nothing to put in it |
| tasks.md D3: "needs `ship/rule-engine-prod` merged" | Met. Merged as #11 (b35155e), with no diff from 62c7adf under `services/rule-engine` | `git diff`, 2026-11-09 |
| tasks.md D5: `workflow_dispatch` proof | A push to `ship/vm-deploy` proves it. tasks.md and requirements.md's header are updated | D-6, D-4 |
| design.md `gc-web` build values | Add `REACT_APP_RECYCLE_VOCAB=true`, as R3 now says | D-5 |

### What gc-api must provide

D3 to D5 rely on these and can't check them tonight. Compare them with `docs/specs/gc-api/plan.md` and the built
code in the morning. A mismatch is a small fix to one Dockerfile line or workflow step.

| Must | Used by | Source |
|---|---|---|
| `apps/api/package.json` scripts `start`, `import`, `export`, `seed`, `lint`, `test`, `test:property` | `CMD ["npm","start","-w","gc-api"]`, `publish.yml`, runbook | gc-api design "Scripts" |
| Honours `HOST` and `PORT` | The image sets `PORT=3002` and an all-interfaces `HOST` | gc-api `.env.example` list; default value not specified there |
| Runtime needs only `src/`, `bin/`, `migrations/`, `package.json`, and installs with `npm ci -w gc-api --omit=dev` into `apps/api/node_modules` | `api.Dockerfile` | gc-api design "Shape of the service" |
| `/healthz` needs no identity | `HEALTHCHECK` | R24 |
| `NODE_ENV=production` with `AUTH_MODE` not `header` refuses to start | Fails closed if an env file is wrong | R16 |
| `seed` works from a checkout with `DATABASE_URL` set, on a migrated empty database | Smoke job | R23 |
| `scripts/test-db.sh` exits non-zero if anything fails or can't run | `test-api` job | gc-api D-3 |

### D3: Images (R2, R3, R5)
- Verify: `node --test deploy/vm/test/check-bundle.test.js deploy/vm/test/images.test.js && agent-verify fast`
- Also check: one real build, no Docker needed (proven by the planner on 2026-11-09). Run it once, sequentially, with nothing else running. From `apps/admin`, then `apps/student`, with the env below: `./node_modules/.bin/react-scripts build`. Then `deploy/check-bundle.sh apps/admin/build apps/student/build` must print `ok`. Delete both `build/` directories afterwards. Env: `NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400" GENERATE_SOURCEMAP=false REACT_APP_BASE_API_PROD=/api REACT_APP_RULE_ENGINE_URL=/rules REACT_APP_VERSION=v1.2 REACT_APP_DEV_HARDSET=false REACT_APP_STUDENT_URL=https://grammarcruncher.languages.ufl.edu REACT_APP_RECYCLE_VOCAB=true`.
- **Goal:** the three Dockerfiles with ignore files, nginx config and `check-bundle.sh`. **Size:** M. **Deps and
  milestones:** none.
- **Owns:** `deploy/web.Dockerfile`, `deploy/web.Dockerfile.dockerignore`, `deploy/api.Dockerfile`,
  `deploy/api.Dockerfile.dockerignore`, `deploy/rules.Dockerfile`, `deploy/rules.Dockerfile.dockerignore`,
  `deploy/nginx.conf`, `deploy/check-bundle.sh`. Test-writer: `deploy/vm/test/check-bundle.test.js`,
  `deploy/vm/test/images.test.js`.
- **Risk: medium.** No secret or data path, but three files are never executed tonight. `images:` tests are text
  only. CI proves them.

**`deploy/check-bundle.sh <dir>...`.** Scans every regular file under each directory, `.map` and binary files
included, for fixed strings: `grammarcruncher.languages.ufl.edu/api`, `grammarcruncher.languages.ufl.edu/submission`,
`localhost:3002`, `localhost:8000`.

| Case | Result |
|---|---|
| Clean | exit 0, one line `check-bundle: ok files=<n>` |
| A hit | exit 1, one line per hit `check-bundle: <file>: <string>` |
| No args, a missing directory, or a directory with no `index.html` | exit 2 and a reason. A wrong path must never pass |

A bare hostname isn't forbidden: `REACT_APP_STUDENT_URL` legitimately compiles the origin in.

**`deploy/web.Dockerfile`**, context the repo root:
- Build stage `node:20.20.2`. `ARG PUBLIC_ORIGIN=https://grammarcruncher.languages.ufl.edu`. Copy root
  `package.json` and `package-lock.json`, plus `apps/admin/package.json` and `apps/student/package.json`, then
  `npm ci -w gc-admin -w gc-student`. Dry run on 2026-11-09: it accepts a tree without `e2e`, so `apps/api` should
  be the same, though only `--dry-run` was tried. Don't set `NODE_ENV` before this: it would drop dev dependencies.
- Copy each app's `public/` and `src/`, and `deploy/check-bundle.sh`. **Copy no `.env` or `.env.example`.**
- `ENV` exactly: the R3 values, with `REACT_APP_STUDENT_URL=$PUBLIC_ORIGIN` and `REACT_APP_RECYCLE_VOCAB=true` (D-5),
  and `GENERATE_SOURCEMAP=false`.
- Build admin, then student, in separate `RUN`s, each calling the binary directly with
  `NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400"` (AGENTS.md). Then
  `RUN deploy/check-bundle.sh apps/admin/build apps/student/build`, so a violation never produces an image.
- Final stage `nginx:1.27-alpine`: student's build at `/usr/share/nginx/html`, admin's at `/usr/share/nginx/html/admin`,
  `deploy/nginx.conf` at `/etc/nginx/nginx.conf`, `USER nginx`, `RUN nginx -t` (the design's `nginx -t` in CI).
- `HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3`, shell form: `wget -q --spider
  http://127.0.0.1:8080/index.html && wget -q --spider http://127.0.0.1:8080/admin/index.html`. Use `127.0.0.1`,
  not `localhost`.

**`deploy/nginx.conf`:** a full main config, because the process isn't root: `pid /tmp/nginx.pid`, all `*_temp_path`
under `/tmp`, `listen 8080`, `error_log /dev/stderr`, `access_log off`, `absolute_redirect off` (or redirects would
name `:8080` to the browser), `server_tokens off`, `include /etc/nginx/mime.types`.

| Location | Behaviour |
|---|---|
| `^/(admin/)?static/` | `try_files $uri =404`; `Cache-Control: public, max-age=31536000, immutable`. A missing chunk is a 404, not HTML |
| `= /index.html`, `= /admin/index.html` | `Cache-Control: no-cache` |
| `/admin/` | `try_files $uri /admin/index.html` |
| `/` | `try_files $uri /index.html` |

**`deploy/api.Dockerfile`**, context the repo root. Not buildable until gc-api merges:
- `node:20.20.2-slim`. `ENV NODE_ENV=production`, `PORT=3002`, and `HOST` for all interfaces. `NODE_ENV` belongs in the
  image, so R16's refusal fires even if the env file were wrong.
- Copy the root manifests and `apps/api/package.json`; `npm ci -w gc-api --omit=dev`; copy `apps/api/{src,bin,migrations}`.
- **Nothing from `apps/admin`**, so `seed` can't work in this image (D-5).
- `USER node`. `HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=3` with `node -e` and `fetch` on
  `http://127.0.0.1:3002/healthz`, exit 1 unless `ok`, because slim has no curl. `CMD ["npm","start","-w","gc-api"]`.

**`deploy/rules.Dockerfile`**, context `services/rule-engine/`, per design.md's table:
- `python:3.12.14-slim`. `pip install --no-cache-dir --require-hashes -r requirements.txt`. Copy `main.py` and `rules/`
  only.
- A system user, `USER` by name. `HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=3`, the
  design's `python -c`. Interval 15 s rather than 5: each probe starts a Python process.
- `CMD` in exec form with `uvicorn main:app --no-access-log`, an all-interfaces `--host`, `--port 8000`. No `--workers`.

**Ignore files:** allow-lists, starting `*`, then `!` only what the `COPY` lines need, then `**/node_modules`,
`**/.env`, `**/.env.*`. BuildKit reads `<dockerfile>.dockerignore` beside the Dockerfile, even when the context is
elsewhere (`rules`). From memory of the BuildKit docs; CI proves it.

**Labels:** the workflow sets them (see the publish workflow's section), so the Dockerfiles have no `LABEL`.

**Tests:**
- `check-bundle:` CB1 clean tree: exit 0 and the count. CB2 to CB5 each string in a `.js`: exit 1, naming file and
  string. CB6 a hit only in a `.map`. CB7 a hit in a nested directory of the second argument. CB8 no args; a missing
  directory; a directory with no `index.html`: exit 2. CB9 the bare origin alone passes. CB10 executable.
- `images:` (text) I1 web's R3 values exactly, `REACT_APP_RECYCLE_VOCAB=true` among them (D-5), and `GENERATE_SOURCEMAP=false`. I2 web has no `.env` copy, in the
  Dockerfile or as an ignore-file exception. I3 admin before student in separate `RUN`s, each with the heap ceiling.
  I4 `check-bundle.sh` runs after both builds, before the final `FROM`. I5 web's `USER nginx`, `nginx -t`, both wget
  URLs, port 8080. I6 api: `--omit=dev`, `NODE_ENV=production`, no `apps/admin`, `USER node`, `/healthz`, the `CMD`.
  I7 rules: `--require-hashes`, `--no-access-log`, no `--workers`, `--start-period=60s`, port 8000, non-root `USER`.
  I8 all three ignore files start with `*` and exclude `.env`. I9 every final `USER` isn't root. I10 nginx config: the
  location table above, `absolute_redirect off`, `pid /tmp/`.

### D4: Compose, dev proxy, env templates, smoke (R6, R7, R7a, R8, R14)
- Verify: `node --test deploy/vm/test/compose-config.test.js deploy/vm/test/smoke.test.js && agent-verify fast`
- Also check: `agent-verify diff` lists `deploy/` under "Needs attention". The real boot is the publish workflow's `smoke` job.
- **Goal:** everything the VM and the smoke run start from. **Size:** M (about 200 lines; `smoke.sh` is over half).
  **Deps:** D3, for the image names and `check-bundle.sh`. **Milestones:** none.
- **Owns:** `deploy/compose.yml`, `deploy/tdp-db/compose.yml`, `deploy/compose.dev-proxy.yml`, `deploy/Caddyfile`,
  `deploy/api.env.example`, `deploy/rules.env.example`, `deploy/mysql.env.example`, `deploy/smoke.sh`. Test-writer:
  `deploy/vm/test/compose-config.test.js`, `deploy/vm/test/smoke.test.js`.
- **Risk: high.** The trusted-header seam (R6) and the shared database's isolation (R7a). A published port on `api`
  is an auth bypass. "What D4 must provide" stands and is tested.

**How `docker compose config` runs here, tried in a temp directory on 2026-11-09 with compose 2.40.3, no daemon:**

| Command, with `env_file: /etc/gc/api.env` missing and `tdp-db` external | Result |
|---|---|
| `config` | fails: `env file /etc/gc/api.env not found` |
| `config --no-env-resolution`, also with `--no-consistency`, `--no-normalize` or `--no-path-resolution`, or `-q` | **all fail the same way** |
| `config --no-interpolate --no-env-resolution --format json` | works, but `image` keeps `${GC_TAG:-main}` |
| `config --services`, `config --images`, `config --networks` | work here, but not on GitHub's `ubuntu-latest` compose, which fails on the missing env file (first `publish.yml` run, 2026-11-11); C7 uses the overlay |
| `-f compose.yml -f <overlay> config --format json`, where the overlay sets `env_file: !override [<template>]` | **works, and resolves the templates' values** |

- **Use the overlay.** `!override` is a documented compose feature, whereas the `--no-interpolate` result looks like an
  implementation accident. It also tests the real templates. The test writes the overlay under `fs.mkdtempSync`,
  with absolute paths to `deploy/*.env.example`.
- **An external network needs no daemon and doesn't have to exist** for `config`.
- **Never use `required: false` on `env_file`.** A missing file would then start `api` without `AUTH_MODE`. That is
  exactly the failure to refuse, so it must stay a hard error. The test asserts the word isn't there.
- **Compose mangles `$` in env files** (run here): `a$bcd` unquoted reads as `a`, and only `'a$bcd'` survives.
  `deploy/api.env.example`'s comment and D6's runbook say to single-quote, and to URL-encode inside `DATABASE_URL`.
- `;` and `*` survive unquoted: `faculty;staff` and `*` came through exactly, and `CORS_ORIGINS=` as `""`.

**`deploy/compose.yml`,** satisfying "What D4 must provide":
```yaml
name: gc
services:
  web:
    image: ghcr.io/humanities-ai/gc-web:${GC_TAG:-main}
    restart: unless-stopped
    networks: [gc]
  api:
    image: ghcr.io/humanities-ai/gc-api:${GC_TAG:-main}
    restart: unless-stopped
    env_file: /etc/gc/api.env
    networks: [gc, tdp-db]
  rules:
    image: ghcr.io/humanities-ai/gc-rules:${GC_TAG:-main}
    restart: unless-stopped
    env_file: /etc/gc/rules.env
    networks: [gc]
networks:
  gc: { name: gc }                        # the proxy joins it by this name
  tdp-db: { external: true, name: tdp-db }
```
Healthchecks come from the images. Don't add `ports`, `depends_on`, `build`, `pull_policy` or a `healthcheck` key.

**`deploy/tdp-db/compose.yml`:** `name: tdp-db`; service `mysql`; image exactly
`mysql:8.4@sha256:a81d043930e51745522bd5c430961cf8286f0a23f0a9a2a6e0108f7ea71b0902` (resolved 2026-11-09; R7a);
`restart: unless-stopped`; `env_file: /etc/tdp/mysql.env`; `command: [--character-set-server=utf8mb4]`;
`ports: ["127.0.0.1:3306:3306"]`; volume `tdp-mysql:/var/lib/mysql`; `networks: { tdp-db: { name: tdp-db } }`;
`volumes: { tdp-mysql: { name: tdp-mysql } }`. Healthcheck `mysqladmin ping -h 127.0.0.1 --silent`, `start_period:
60s`: over TCP so it stays false during the image's socket-only init phase. No init directory.

**`deploy/compose.dev-proxy.yml`:** one service, `dev-proxy`: `caddy:2-alpine`, `./Caddyfile` mounted read-only at
`/etc/caddy/Caddyfile`, `ports: ["127.0.0.1:8088:8088"]`, `networks: [gc]`. Header comment: CI and local smoke only,
never on the VM.

**`deploy/Caddyfile`:** same header comment, and:
```
{
	auto_https off
	admin off
}
:8088 {
	handle_path /api/* {
		request_header X-Remote-User smoke-test@example.invalid
		request_header X-Remote-Dept TEST
		request_header X-Remote-Affiliation staff
		reverse_proxy api:3002
	}
	handle_path /rules/* {
		request_header X-Remote-User smoke-test@example.invalid
		reverse_proxy rules:8000
	}
	handle {
		reverse_proxy web:8080
	}
}
```
`request_header <name> <value>` overwrites a client's copy. From memory of Caddy's docs, unproven until CI.

**Env templates.** Placeholders are `CHANGE_ME` or empty. Each opens with a comment: copy to `/etc/gc/…` as root, mode
0600; never commit the copy.
- `deploy/api.env.example`: `DATABASE_URL=mysql://gc_api:CHANGE_ME@mysql:3306/gc`, `AUTH_MODE=header`,
  `NODE_ENV=production`, `GC_INSTRUCTORS=`, `GC_INSTRUCTOR_DEPTS=*`, `GC_INSTRUCTOR_AFFILIATIONS=faculty;staff`,
  `CORS_ORIGINS=`. Header names only as comments, since the defaults stand.
- `deploy/rules.env.example`: `RULES_ENV=production`, `CORS_ORIGINS=` with a comment that unset refuses to start,
  `DEEPL_API_KEY=`, `ANTHROPIC_API_KEY=`, then the README's optional names as comments.
- `deploy/mysql.env.example`: `MYSQL_ROOT_PASSWORD=CHANGE_ME`, destination `/etc/tdp/`.

**`deploy/smoke.sh`:** bash, `set -uo pipefail`. Base URL from `SMOKE_BASE_URL`, default `http://127.0.0.1:8088`. Tag from
`GC_TAG` (required, exit 2 without it). It runs **every** check rather than stopping at the first, prints
`smoke: ok <id>` or `smoke: FAIL <id> <reason>`, then `smoke: passed=<n> failed=<m>`, and exits 1 if any failed. It needs
`curl`, `docker`, `jq`, `grep`.

| Id | Check | From |
|---|---|---|
| K1 | `/admin/` 200 and HTML with `id="root"` | R14 |
| K2 | First `/admin/static/js/…` in that HTML: 200, not HTML | design "homepage is absolute" |
| K3 | `/` 200 and HTML with `id="root"` | R14 |
| K4 | `/api/v1.2/assignment-student/201`: a JSON array, length above 0 | R14 |
| K5 | `/rules/healthz`: 200, `.ok == true` | R14 |
| K6 | `/rules/word-info?spelling=Kind`: 200 | R14 |
| K7 | `/rules/translate?text=Hallo`: 200, `.error == "no_key"` | R14 |
| K8 | `curl` to `127.0.0.1` on 3002, 8000, 8080 is refused, and `.HostConfig.PortBindings` is empty on `web`, `api`, `rules` | R6, R14 |
| K9 | No container with project `gc` and service `mysql` | R7a, tasks.md |
| K10 | Without headers, from inside the network: `docker exec <web id> wget -S -O /dev/null http://api:3002/course` output shows 401 (wget exits 1, so read the output), proving `AUTH_MODE=header` took effect | R13, R16 |
| K11 | `.Config.User` is non-empty and not `root` on all three images | Design, rule-engine-prod R13 |
| K12 | `docker top` on `rules` shows one uvicorn | rule-engine-prod R13 |
| K13 | `docker run --rm --entrypoint sh <image> -c 'test ! -e .env'` on `api` and `rules` | R5 |
| K14 | `docker run --rm -e RULES_ENV=production <rules image>` with `CORS_ORIGINS` unset exits non-zero | rule-engine-prod R14 |
| K15 | `docker create`, `docker cp` `/usr/share/nginx/html` to a temp dir, `deploy/check-bundle.sh <dir> <dir>/admin` passes, `docker rm` | R3 |

Find containers as the updater does (`docker ps --filter label=com.docker.compose.project=gc --filter
label=com.docker.compose.service=<svc> --format {{.ID}}`). Don't log response bodies. K14's and K13's containers get
`--rm`, and a timeout so a hung start fails instead of blocking.

**Tests:**
- `compose:` C1 merged config: name `gc`; services exactly `web`, `api`, `rules`; each has `image`, `restart:
  unless-stopped`; none has `ports`, `build`, `pull_policy`, `depends_on`. C2 `api` on `gc` and `tdp-db`; `web` and `rules`
  only on `gc`; `gc` named `gc`; `tdp-db` external, named `tdp-db`. C3 text: `env_file` paths exact, `required` absent,
  `${GC_TAG:-main}` three times. C4 `api` environment from the template: `AUTH_MODE`, `NODE_ENV`, both `GC_INSTRUCTOR_*`
  exact, `GC_INSTRUCTORS` and `CORS_ORIGINS` present and `""`. C5 `rules` environment: `RULES_ENV`, `CORS_ORIGINS` present
  and `""`, keys present and empty. C6 every secret-named value in all three templates is empty or `CHANGE_ME`. C7
  Decision 1's seam: real `compose.yml` plus a generated digest override, `config --images` gives exactly three digest
  refs and no mysql, with `GC_TAG` set and unset (the env-template overlay stands in for `/etc/gc`). C8 `tdp-db`: name, service, the exact pinned
  image, `host_ip: 127.0.0.1` and 3306, network and volume names without a project prefix, no `init`. C9 dev proxy merged
  over the base: one new service, only `127.0.0.1` ports, `web`, `api`, `rules` still have no `ports`. C10 Caddyfile text:
  both `handle_path`s, the three headers on `/api`, `X-Remote-User` on `/rules`, `auto_https off`, the warning comment.
- `smoke:` stub `curl` and `docker` first on `PATH`, each generated per test. SM1 all healthy: exit 0, passed count. SM2 one
  test per K-id with that check failing: exit 1, that id named `FAIL`, **the others still run**. SM3 K4 with `[]` and with
  `{}`. SM4 K7 with a real translation fails. SM5 K8 when 3002 answers, and when `PortBindings` isn't empty. SM6 no
  `GC_TAG`: exit 2. SM7 static: executable; no `0.0.0.0`; no reference to the production hostname.

### D5: Publish workflow (R1, R4, R14)
- Verify: `node --test deploy/vm/test/publish-workflow.test.js && agent-verify fast`
- Also check: it parses as real YAML, run from the repo root: `node -e "require('./apps/admin/node_modules/js-yaml').safeLoad(require('fs').readFileSync('.github/workflows/publish.yml','utf8')); console.log('yaml ok')"` (admin's js-yaml is 3.14; the same command on `deploy-vm.yml` printed `yaml ok` tonight). The real run is under "Morning actions": it can't happen tonight, so say it has not run on GitHub.
- **Goal:** the workflow, and its structure proven locally. **Size:** M. **Deps:** D3, D4. **Milestones:** none.
- **Owns:** `.github/workflows/publish.yml`, `.github/workflows/deploy-vm.yml` (path filter and comment only). Test-writer:
  `deploy/vm/test/publish-workflow.test.js`.
- **Risk: high.** Holds a GHCR write token, and moves the tag the VM follows. It's the only thing that can trigger a real
  deploy, and only once it's on `main`.

**Parsing without a YAML library.** Write `publish.yml` in plain block style, 2-space indent, no anchors, one-line
`needs: [a, b]`. The test has a small indentation-based helper **inside the test file** that returns a job's lines, its
`needs`, its `if`, and step lines. That's the price of no dependency; the `Also check` covers real parsing.

**`publish.yml`:**
- `on`: `push.branches: [main, ship/vm-deploy]` (D-6) and `workflow_dispatch`. No path filters.
- Top level: `permissions: { contents: read }`; `concurrency: { group: publish-main, cancel-in-progress: false }`; `env`
  with `PUBLIC_ORIGIN: https://grammarcruncher.languages.ufl.edu`.

| Job | `needs` | Steps |
|---|---|---|
| `test-admin` | - | `npm ci -w gc-admin`, copy `.env.example`, `lint`, `test:ci`, `test:mock`, `build` (steps as in `admin.yml`) |
| `test-student` | - | As `student.yml` |
| `test-api` | - | `npm ci -w gc-api`, `lint`, `test`, `test:property`, then `scripts/test-db.sh`. **Red until gc-api is on the branch, which is correct** |
| `test-rules` | - | As `rules.yml`: mise python, hash install, `pytest -m "not model"`, `pytest -m model` |
| `test-deploy` | - | `node --test deploy/vm/test/` |
| `build` | all five | See below; `permissions: { contents: read, packages: write }` |
| `smoke` | `build` | See below; `permissions: { contents: read, packages: read }` |
| `promote` | `smoke` | `if: github.ref == 'refs/heads/main'`; `permissions: { contents: read, packages: write }` |

No `continue-on-error`, and no `if` on any job but `promote`. Don't guard `test-api` with `hashFiles`: a skipped gate would
satisfy `needs` and publish untested (R1). A workflow reference to `api.yml` would break parsing on a branch without it,
so the steps are inline. Keep them in step with `api.yml` after gc-api merges.

**`build`:** hadolint first, on each Dockerfile: `docker run --rm -i hadolint/hadolint:2.12.0-alpine hadolint
--failure-threshold error - < deploy/<name>.Dockerfile` (tag checked 2026-11-09). Then login, setup-buildx, and three
`docker/build-push-action@v7` steps:

| Image | `context` | `file` | Extra |
|---|---|---|---|
| `gc-web` | `.` | `deploy/web.Dockerfile` | `build-args: PUBLIC_ORIGIN=${{ env.PUBLIC_ORIGIN }}` |
| `gc-api` | `.` | `deploy/api.Dockerfile` | |
| `gc-rules` | `services/rule-engine` | `deploy/rules.Dockerfile` | |

Each has `push: true`, `tags: ghcr.io/humanities-ai/<image>:sha-${{ github.sha }}`, `platforms: linux/amd64`, `provenance:
false`, `sbom: false`, and `labels:` with `org.opencontainers.image.revision=${{ github.sha }}` and
`org.opencontainers.image.source=https://github.com/humanities-ai/Grammar-Cruncher`.
- **`provenance` and `sbom` off are required.** With them on, the action pushes an image index with attestations, which puts
  the digest the updater reads and what `image ls --digests` reports at risk of differing (VM check step 2). From
  memory of the action's docs, not run here.
- `labels:` gives a config label, as Decision 1 requires, and not only an annotation.

**`smoke`,** in order:
1. Log in; `actions/setup-node@v4`.
2. Generate two throwaway passwords with `openssl rand -hex 16`, `::add-mask::` both.
3. Write `/etc/tdp/mysql.env`, `/etc/gc/api.env`, `/etc/gc/rules.env` with `sudo`, by `sed`-ing `CHANGE_ME` in the
   `deploy/*.env.example` templates, so the run proves the real templates and the production paths.
4. `docker compose -f deploy/tdp-db/compose.yml up -d --wait`.
5. Create the `gc` database and `gc_api` user with **exactly gc-api's "Production actions" 1 statements**, through
   `docker compose -f deploy/tdp-db/compose.yml exec -T -e MYSQL_PWD mysql mysql -uroot`, so CI also proves those grants are enough to migrate. The throwaway password in `MYSQL_PWD` is CI-only; `gc-backup.sh`'s ban on it stands.
6. With `GC_TAG=sha-${{ github.sha }}`: `docker compose -f deploy/compose.yml -f deploy/compose.dev-proxy.yml up -d --wait
   --wait-timeout 180`. It pulls private images with the job's login.
7. `npm ci -w gc-api`, then `npm run seed -w gc-api` with `DATABASE_URL` at `127.0.0.1:3306`.
8. `deploy/smoke.sh`.
9. `if: failure()`: `docker compose -p gc logs --no-color --tail 100`. Service logs hold no env file values; **never**
   print `config` here, which would.

**`promote`:** login, then `docker buildx imagetools create -t <repo>:main <repo>:sha-${{ github.sha }}` for **`gc-api`, then
`gc-rules`, then `gc-web`**, in separate steps (design.md's order). Last, for each, `imagetools inspect --format
'{{.Manifest.Digest}}'` on both tags must print the same value (R4). Expected from memory of buildx: one source
re-tags it unchanged, without wrapping.

**`deploy-vm.yml`:** add `.github/workflows/publish.yml` to both path lists, and change its header comment: no longer "no
Docker"; the compose tests need the `docker compose` CLI (no daemon).

**Tests (`publish:`, text):** P1 file exists. P2 triggers are exactly `push` (`main`, `ship/vm-deploy`) and
`workflow_dispatch`; no `paths`, `schedule` or `pull_request`. P3 `needs` chain: `build` needs all five test jobs, `smoke`
needs `build`, `promote` needs `smoke`. P4 only `promote` has `if`, and it names `refs/heads/main`. P5 no `continue-on-error`, no
`hashFiles`, no `always()` on a gate. P6 `packages: write` only on `build` and `promote`; top-level `contents: read`. P7
concurrency exact. P8 R1's commands each appear in the right job (`test:ci`, `test:mock`, `lint`, `build`, `test-db.sh`,
`deploy/vm/test/`, both pytest marks). P9 `build` has three Dockerfiles with the right contexts, full-sha tags, the two
labels, `provenance: false`, `sbom: false`, and hadolint runs before the first push. P10 `smoke` order: `tdp-db` up before the
stack, seed after it, `smoke.sh` last, and `GC_TAG` set. P11 `promote` order: api, rules, web, then the digest comparison.
P12 no secrets: the only `secrets.` reference is `GITHUB_TOKEN`; no literal `PASSWORD=` value, `ghp_`, or `DATABASE_URL`
with a literal password. P13 no reference to `.kit/`, and no `grammarcruncher` except `PUBLIC_ORIGIN`. P14 `deploy-vm.yml`'s two
path lists include `publish.yml`. P15 no `seed` outside `smoke`.

### D6: Runbook (production actions, R12, R16, R17)
- Verify: `node --test deploy/vm/test/runbook.test.js && agent-verify fast`
- Also check: `agent-verify diff`, with "Needs attention" first in the hand-off. Every command in the runbook is unexecuted tonight, and the hand-off says so.
- **Goal:** `deploy/README.md`, what Trevor and the Shibboleth dev work from. **Size:** M. **Deps:** D4, D5.
  **Milestones:** none.
- **Owns:** `deploy/README.md`. Test-writer: `deploy/vm/test/runbook.test.js`.
- **Risk: medium.** Docs only, but it will be followed as root on production, including a restore.

**Sections, in this order.** Everything in the "D6, Runbook" constraints bullet above is required. Content that isn't obvious:
1. **Overview:** topology, what follows what, and that agents do none of this. VM need: x86-64, because images are amd64.
2. **VM bootstrap:** design.md's production actions 1 to 5, with the corrected text. How files get to the VM: there's no deploy
   key, so from a laptop on the VPN, `git archive <ref> deploy | ssh <vm> 'sudo tar -x -C /opt/gc'`. Repeat this for any
   change to scripts or `compose.yml`, since the updater doesn't. Hardening: `unattended-upgrades`, SSH keys only, and
   Docker `log-opts` `max-size` in `daemon.json`, since nothing else bounds container logs.
3. **`tdp-db`:** start first, because `compose.yml` needs its network. Create `gc` and `gc_api` (gc-api's statements) and
   `gc_backup` (this plan, answer 1). `/etc/gc/backup.cnf` format. Hand upgrade by digest, never through the updater. ECS gets
   its own user with no grants on `gc`.
4. **Env files:** from `deploy/*.env.example`, root 0600. **`$` in a value: single-quote the value, and URL-encode inside
   `DATABASE_URL`** (compose mangles it, tested). Rotate the DeepL and Anthropic keys before go-live.
5. **Registry and timers:** `docker login ghcr.io` as root with a `read:packages` token; the full VM check; the first
   deploy must go through the updater; enable timers; action 13's firing check.
6. **Routing table for the Shibboleth dev:** the corrected table. It must also say: delete client copies of all three
   headers; `/api/*` gets 401 with no redirect; upstreams must be re-resolved (open question 12); `rules:8000` and `api:3002`
   are reachable only through the proxy; keep identity out of the proxy's access logs (gc-api design); join network `gc`.
7. **Content (action 6):** import a snapshot once, or start empty. **Never `seed`: it isn't in the image, deliberately.**
   `docker compose -p gc -f /opt/gc/deploy/compose.yml run --rm --no-deps -v <snapshot>:/tmp/snapshot.json:ro api npm run import
   -w gc-api -- /tmp/snapshot.json`. A one-off is why VM check 10 matters.
8. **Pre-cutover testing (R17):** hosts-file entry on the tester's machine, Shibboleth login included, no public DNS change.
9. **Cutover checklist:** action 7. Retire `bitbucket-pipelines.yml` afterwards, separately.
10. **Rollback and pinning:** Decision 5, the `bad.revision` retry, stopping the timer first when taking the stack down.
11. **Restore (R12, R16):** below.
12. **Seeing a real error:** that same bullet, with its secrets warning.

**The restore recipe, finished.** The bullet above gives the pipeline. Add:
- **Use an admin login, not `gc_api`.** mysqldump's default `--opt` writes `LOCK TABLES` into the dump, and gc-api's grant list
  has no `LOCK TABLES`, so `gc_api` would fail partway. Create `/etc/tdp/admin.cnf` (root, 0600): `[client]`, `host=mysql`,
  `user=root`, `password=…`. From reading the dump flags, not run; VM check 5 proves it.
- **Discover `<image>`** with Decision 3's `docker ps` line. Keep `--pull never` and `--log-driver none`, and never `-t`.
- **Scratch first, always:** `CREATE DATABASE gc_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;`, restore, compare
  table counts and `schema_migrations`, then drop it.
- **A pre-update file's revision is the release that was about to deploy.** Its data is from *before* that release. Say so.
- **Into `gc`, in order:** stop `gc-update.timer`, or the next tick re-applies the stack. `docker compose -p gc stop api`.
  `DROP DATABASE gc; CREATE DATABASE gc …;`, because new tables from expand migrations aren't in an older dump and `DROP
  TABLE IF EXISTS` wouldn't remove them. Grants survive the drop. Restore. If the dump predates a floor change, pin the
  release that matches it first (gc-api "Rollback past a contract migration"). Run `gc-update.service`, check `/healthz`'s
  `schema` from inside the network, restart the timer.

**Tests (`runbook:`, text):** RB1 the 12 section headings. RB2 the routing table has all five paths, `primary-affiliation`, `401`,
and no `eduPersonAffiliation`. RB3 the restore section has `--pull never`, `--log-driver none`, the scratch `CREATE DATABASE`, the
`LOCK TABLES` warning, `gc-update.timer`, and no `-it`/`-t`. RB4 the content section has `import`, and says never to `seed`. RB5
the VM-check steps are referenced, plus `bad.revision`, `GC_TAG=`, `R17`, the `$` warning, `read:packages`. RB6 no secret values:
no `password=` followed by anything but a placeholder in `<…>` or `…`.

### D7: Repo docs
- Verify: `node --test deploy/vm/test/repo-docs.test.js && agent-verify fast`
- Also check: `agent-verify diff`. `bitbucket-pipelines.yml` changes only in its comment. gc-api's A9 touches two of these files, so expect the merge conflicts named in "Morning actions".
- **Goal:** the repo's docs describe what now exists. **Size:** S. **Deps:** D6, the runbook these link to.
  **Milestones:** none.
- **Owns:** `AGENTS.md`, `README.md`, `bitbucket-pipelines.yml` (comment only), `docs/specs/vm-deploy/design.md` (the
  "Corrections to the spec" rows). Test-writer: `deploy/vm/test/repo-docs.test.js`.
- **Risk: low.** Docs, except `.kit/deny-commands`, which the run can't edit and doesn't need to. Its entry and comment stay
  correct under D-7's answer.

**Exact text.** AGENTS.md:
- Layout table, new row after `scripts/`: `` | `deploy/` | How production will run: three image Dockerfiles, compose files, the dev proxy, env templates, the VM updater and backup (`vm/`). Runbook: its `README.md`. | ``
- Testing, first sentence's end: `` …via `EXTRA_FAST_CMD`), then `node --test deploy/vm/test/` (the deploy scripts against a stubbed `docker`, plus `docker compose config` checks that need the CLI and no daemon)… ``
- `## Deploy`, whole section:
  > Two paths until cutover. **Today:** `bitbucket-pipelines.yml` (slated for replacement) triggers the `gc-admin-built-files` and `gc-student-built-files` pipelines, which publish admin to `grammarcruncher.languages.ufl.edu/admin/` and student to the site root. **After cutover:** a push to `main` runs `.github/workflows/publish.yml`, which tests, builds `gc-web`, `gc-api` and `gc-rules`, pushes `sha-<sha>` to GHCR, smoke-tests them and moves `main`; the UF VM's `gc-update.timer` polls for that tag. Runbook: `deploy/README.md`. No preview deploys exist; agents make none, and can't build images, because the sandbox has no Docker socket. `npm run deploy` in admin points at a `test.sh` that doesn't exist.
- `## Never`, first bullet, exactly (D-7, approved by Trevor):
  > - Never send requests to `grammarcruncher.languages.ufl.edu`, and never serve the output of `npm run build` locally: built from `.env.example`, it talks to the production API. Both are in `.kit/deny-commands`. The `gc-web` image is the exception: `deploy/web.Dockerfile` builds with `/api` and `/rules`, so its API and Rule Engine calls go only to the origin that served it (R3, enforced by `deploy/check-bundle.sh`). Booting it locally through `deploy/compose.dev-proxy.yml` on 127.0.0.1 is allowed; agents can't, because the sandbox has no Docker socket.
- `## Never`, end of the `0.0.0.0` bullet: `` Inside a container it's required, so the proxy can reach the service on the compose network; that isn't a host bind. `deploy/compose.yml` publishes no host port for `web`, `api` or `rules`, and `deploy/smoke.sh` checks it. ``
- Data and environments, after "Any production build talks to the production API": `` (`npm run build`; the `gc-web` image is built with relative URLs instead: `deploy/web.Dockerfile`) ``

Root README:
- Paths table: a `deploy/` row linking `deploy/README.md`.
- CI table: rows for `rules.yml`, `verify.yml`, `deploy-vm.yml`, `publish.yml`. Change "All three run…" to say which ones
  are path-filtered, and that `publish.yml` isn't and is the only one that pushes.
- `## Deployment`: drop "Nothing in this repo builds for production". Keep the numbered old-pipeline steps under "Today", and add
  "After cutover" with the same facts as AGENTS.md's section, linking the runbook.

`bitbucket-pipelines.yml`: comment only. Replace "Slated for replacement by a new CI/CD pipeline." with `Replaced at cutover by .github/workflows/publish.yml and deploy/ (see deploy/README.md); remove this file in its own change afterwards.`

design.md: apply the "Corrections to the spec" rows that name it, including the routing table, and actions 5 and 6.

**Tests (`repo-docs:`, text):** RD1 AGENTS.md's table has a `deploy/` row. RD2 its Testing section names `deploy/vm/test/`. RD3 its
Deploy section names `publish.yml`, `gc-update.timer`, `deploy/README.md`, `bitbucket-pipelines.yml`. RD4 its Never section still
has `.kit/deny-commands`, and the `0.0.0.0` bullet still says never for hosts and now says container. RD5 README's Deployment names
`publish.yml` and no longer says "Nothing in this repo builds". RD6 `bitbucket-pipelines.yml` has both `REPOSITORY` lines and the
`deploy/README.md` comment. RD7 design.md has `primary-affiliation`, no `eduPersonAffiliation`, no "or seed", `GC_INSTRUCTOR_DEPTS`,
`GENERATE_SOURCEMAP=false`, and no "copy each `.env.example`".

## Requirement coverage for the remaining tasks

| Req | Tonight | Real proof |
|---|---|---|
| R1 | P3, P5, P8 (text) | First CI run |
| R2 | I1 to I10, P9 (text) | First CI run |
| R3 | CB1 to CB10; a real build of both bundles | K15 in CI, on the image |
| R4 | P11 (text) | First promote on `main`, plus the updater's label check (U16) |
| R5 | I2, I8, C6 (text and scan) | K13 in CI |
| R6 | C1, C9 (real `config`), SM5 | K8 in CI; UFIT ACLs at production action 2 |
| R7, R7a | C2, C7, C8 (real `config`) | K9 in CI; VM check 11 |
| R8 | C10, for the dev proxy; RB2, for the hand-off | Only the Shibboleth dev's proxy, at R17 |
| R12, R16 restore | RB3 | VM check 5 |
| R14 | SM1 to SM5 (stubs) | The `smoke` job |
| R17 | RB5 | On the VM |
| gc-api D-2, D-5 | C4, I6, P15, RB4 | First CI run, then R17 |

## Morning actions

**What can't happen tonight.** Nothing is pushed, nothing is built into an image, and `apps/api` doesn't exist on this branch.

**PR order:**
1. **Push the base first.** Local `feature-gc-2.0-ui` is 4 commits ahead of `origin`, and both ship branches are cut from it.
2. **gc-api first:** `ship/gc-api` → `feature-gc-2.0-ui`. `publish.yml`'s `test-api` and the `gc-api` image both need it.
3. **Then vm-deploy:** merge the updated base into `ship/vm-deploy`, resolve the conflicts below, push.
   - **`origin/ship/vm-deploy` (2364c16) is safe.** It is an ancestor of the base (checked by `git merge-base`, against the last
     fetch; the remote couldn't be reached from here), so a new `ship/vm-deploy` fast-forwards it. A plain push works. No force.
   - That push starts `publish.yml` (D-6). It stays red until gc-api is merged, because `test-api` and the `gc-api` image need it.
4. **Merge to the base only after that run is green through `smoke`.** `promote` doesn't run there. `feature-gc-2.0-ui` → `main` is
   what first runs `promote`, and that is the real start of deployment.

**Merge conflicts to expect at step 3,** where gc-api's A8 and A9 meet D5 and D7. Keep both sides in every one.

| File and place | gc-api | vm-deploy | Expect |
|---|---|---|---|
| `AGENTS.md` Layout table (lines 31 to 35) | A9: `apps/api` row | D7: `deploy/` row | Conflict if both are added beside `scripts/` |
| `AGENTS.md` Testing, first sentences (117 to 119) | A9: test counts, `test-db.sh` | D7: `deploy/vm/test/` | **Conflict**, same sentence |
| `AGENTS.md` "Which API a build talks to" (170 to 172) | A9: dev vs production backend | D7: the `gc-web` exception | **Conflict**, same bullet |
| `README.md` paths table (lines 5 to 11) | A9: backend notes | D7: `deploy/` row | Likely, if A9 adds `apps/api` there |
| `README.md` CI table (71 to 77) | A9 may add `api.yml` | D7: four rows | Likely |
| `.github/workflows/` | A8: new `api.yml`, edits `contract.yml` | D5: new `publish.yml`, edits `deploy-vm.yml` | **No file conflict.** Check by hand that `test-api`'s steps match `api.yml` |
| `AGENTS.md` Deploy and Never; `README.md` Deployment; `bitbucket-pipelines.yml`; `.kit/verify.env` | Not touched | D7 (the first three), neither (`.kit`) | None expected |

**The real proof, once step 3 is pushed (Trevor; agents can't):**
- Check the run goes green through `smoke`, and `promote` is skipped. Read the hadolint warnings. This is the first time
  `nginx -t`, Caddy, the images and all of K1 to K15 run.
- Compare "What gc-api must provide" with what was built.
- **GHCR:** the first push needs the org to allow Actions to create packages. Confirm `gc-web`, `gc-api`, `gc-rules` are
  private, and linked to `humanities-ai/Grammar-Cruncher` (from memory of GHCR's behaviour, not checked).
- After `main`: `promote` ran in the order api, rules, web, and each `main` digest equals its `sha-` digest.
- Once proven, remove `ship/vm-deploy` from `on.push.branches`; it does nothing after the branch is deleted, but shouldn't linger.

**Then production (Trevor, the Shibboleth dev, UFIT), not agents:** design.md's actions as corrected above, the "VM check for
Trevor" list, R17, and only then cutover.

## DAG

```mermaid
graph TD
  D1.1[D1.1 tests: harness, check path] --> D1.2[D1.2 updater skeleton, units, wiring]
  D1.2 --> D1.3[D1.3 tests: update, rollback]
  D1.3 --> D1.4[D1.4 update, rollback]
  D1.4 --> D1.5[D1.5 tests: interrupted, prune]
  D1.5 --> D1.6[D1.6 recovery, prune]
  D2.1[D2.1 tests: backup] --> D2.2[D2.2 backup script, units]
  D1.6 --> S1[S1 seam test]
  D2.2 --> S1
  S1 --> L[Lead: fast, full, diff, mutations]
```

Lead-only steps and D1.x are the record of what was built. D3 to D7 run one at a time, each test-writer then implementer:

```mermaid
graph TD
  D1[D1 updater, built] -.-> D3
  D2[D2 backup, built] -.-> D3
  D3[D3 images, nginx, check-bundle] --> D4[D4 compose, dev proxy, env templates, smoke]
  D3 --> D5[D5 publish workflow]
  D4 --> D5
  D4 --> D6[D6 runbook]
  D5 --> D6
  D6 --> D7[D7 repo docs, design.md corrections]
  D7 --> L2[Lead: fast, full, diff]
  L2 --> M[Morning: push, first CI run, real proof]
```
