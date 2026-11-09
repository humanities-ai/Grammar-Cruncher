# VM deploy: plan (D1 and D2 only)

Spec: `requirements.md`, `design.md`, `tasks.md` in this directory. Trevor approved **D1 (updater)
and D2 (backup)** on 2026-11-08. In scope: R9, R10, R11, R12, R13, R15, R16. Everything else waits
for gc-api (see "Deferred"). Integration branch: `ship/vm-deploy`.

`agent-verify paths`: JS packages `apps/admin`, `apps/student`, `e2e`; Python `services/rule-engine`.
Nothing here touches them. `deploy/vm/` is a new standalone directory that no package imports, and it
has no npm workspace. Baseline on this branch: `VERIFY fast: PASS (3 steps)`, "no JS/TS package
affected". Docker in this sandbox: the CLI works, the socket doesn't. No MySQL.

## Open questions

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

**D3 and D5 must provide:** repositories exactly `ghcr.io/humanities-ai/gc-{web,api,rules}`, and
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

## Deferred

**D3 to D7 are not planned here.** They wait for gc-api; there is no `apps/api`. The constraints they inherit:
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
