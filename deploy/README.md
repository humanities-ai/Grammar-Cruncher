# Grammar Cruncher on the UF VM: runbook

For Trevor and the Shibboleth dev. Spec: `docs/specs/vm-deploy/` (requirements, design, plan).

**Status of this document: every command below is unexecuted.** It was written from the spec and
from reading the scripts, with no Docker daemon, no VM, no MySQL and no registry available. The unit
tests for the updater and the backup script stub `docker`, so they prove the logic and not the
Docker CLI. Where a step is unproven this runbook says so and names the check that proves it. Run
VM checks 1 to 11 (under "Registry and timers") before trusting any of it, and treat this file as a
draft until they have passed.

Everything here runs as root on the VM unless it says otherwise. `<angle brackets>` are values you
supply. Nothing in this file is a real password, token or key.

## Overview

Topology, from the outside in:

- **The proxy** (Apache with Shibboleth, owned by the Shibboleth dev) terminates TLS for
  `grammarcruncher.languages.ufl.edu`, authenticates, and forwards by path (routing table below).
- **Project `gc`** (`deploy/compose.yml`): `web` (nginx serving both React apps), `api` (gc-api) and
  `rules` (the Rule Engine). No ports are published. They live on the Docker network `gc`; `api` is
  also on `tdp-db`.
- **Project `tdp-db`** (`deploy/tdp-db/compose.yml`): the shared MySQL 8.4. It is its own project so
  it outlives any app release, and the Event Cruncher Stylus (ECS) shares it. The updater never
  touches it.
- **`gc-update.timer`** runs `gc-update.service` every 5 minutes. It reads the digest behind
  `ghcr.io/humanities-ai/gc-{web,api,rules}:main`, and if all three moved it pulls them, checks the
  `org.opencontainers.image.revision` labels agree, dumps the database, deploys by digest, waits for
  health (120 s) and rolls back on failure.
- **`gc-backup.timer`** takes a daily dump at 03:15 UTC. Dumps live in `/var/backups/gc`
  (14 daily files, 5 pre-update files).
- **What follows what:** CI publishes `sha-<sha>` images and promotes `main` last. The updater follows
  `main`. Pinning (below) makes it follow a chosen tag instead.

What the updater does **not** do: it does not update `deploy/` itself (scripts, units, `compose.yml`,
the Caddyfile). Those are not in any image. See "VM bootstrap" for how to push a change.

The VM must be **x86-64**: the images are `linux/amd64` only. On any other architecture `docker pull`
fails with "no matching manifest" (VM check 2).

**Agents do none of this.** No coding agent deploys, logs in to the registry, touches the VM's
database or contacts the old production host. Trevor and the VM owner run every step.

## VM bootstrap

Production actions 1 to 4 of the design, with the corrections from the plan.

1. **Request the VM** from UFIT: Ubuntu 24.04 LTS, x86-64, public IP, size per open question 3 of the
   spec. Rules (spaCy model) need about 650 MB resident; MySQL, three app containers and the updater
   come on top.
2. **Firewall** (UFIT Network Services): 443 and 80 open; 22 from UF VPN ranges only; nothing else
   inbound. Never publish MySQL, `api:3002` or `rules:8000` on the host.
3. **TLS** for `grammarcruncher.languages.ufl.edu` on the VM (open question 4). That is the Shibboleth
   dev's part of the proxy.
4. **Install** Docker Engine and the compose plugin from Docker's apt repository, plus the buildx
   plugin (the updater reads digests with `docker buildx imagetools inspect`; without the plugin it
   reports `bad-config`, not an outage).
5. **Harden.** The VM is unmanaged at the OS level:
   - Enable `unattended-upgrades`.
   - SSH keys only: `PasswordAuthentication no` and `PermitRootLogin no` in `sshd_config`, then
     reload sshd. Keep a second session open while you do it.
   - Bound container logs, because nothing else does. In `/etc/docker/daemon.json`:

     ```json
     { "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
     ```

     then `systemctl restart docker`. This applies to containers created afterwards, so do it before
     the first deploy. (If `daemon.json` already exists, merge; do not overwrite.)
6. **Put `deploy/` on the VM.** There is no deploy key and the VM does not clone the repo. From a
   laptop on the VPN, with the checkout at the ref you intend to run:

   ```bash
   git archive <ref> deploy | ssh <vm> 'sudo tar -x -C /opt/gc'
   ```

   `/opt/gc` must exist first (`sudo mkdir -p /opt/gc`). `git archive` keeps the executable bit on
   `gc-update.sh` and `gc-backup.sh`. **Repeat this for any change to the scripts, the units or
   `compose.yml`.** The updater only moves the three images. After changing a unit file, run
   `systemctl daemon-reload`. After changing a script, nothing else is needed: the next tick uses it.
7. Install the units (the timers are enabled later, under "Registry and timers"):

   ```bash
   sudo cp /opt/gc/deploy/vm/gc-update.service /opt/gc/deploy/vm/gc-update.timer \
     /opt/gc/deploy/vm/gc-backup.service /opt/gc/deploy/vm/gc-backup.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   ```

8. Create the directories: `sudo install -d -m 0700 /etc/gc /etc/tdp /var/lib/gc /var/backups/gc`.

## tdp-db

Start this first: `deploy/compose.yml` declares the network `tdp-db` as external, so the `gc` project
cannot start without it.

1. Create `/etc/tdp/mysql.env` from `deploy/mysql.env.example` (see "Env files"), then start it:

   ```bash
   sudo docker compose -f /opt/gc/deploy/tdp-db/compose.yml up -d
   sudo docker ps --filter label=com.docker.compose.project=tdp-db --format '{{.Names}} {{.Status}}'
   ```

   The image is pinned by digest in that file. The port is published on `127.0.0.1:3306` only
   (for the backup); never change that to all interfaces.
2. **An admin login for setup and restores.** Create `/etc/tdp/admin.cnf` (root, mode 0600):

   ```ini
   [client]
   host=mysql
   user=root
   password=<the root password from /etc/tdp/mysql.env>
   ```

   Then define a helper in your root shell. It runs the MySQL client in a throwaway container on the
   `tdp-db` network, so no MySQL client package is needed and no password is on any command line. It
   uses the image the server already has (`--pull never`), found like this:

   ```bash
   IMG=$(docker ps --filter label=com.docker.compose.project=tdp-db \
         --filter label=com.docker.compose.service=mysql \
         --filter status=running --format '{{.Image}}')
   printf '%s\n' "$IMG"        # must print exactly one line; if not, stop
   adminmysql() { docker run -i --rm --pull never --log-driver none --network tdp-db \
     --mount type=bind,src=/etc/tdp/admin.cnf,dst=/run/gc/admin.cnf,readonly \
     --entrypoint mysql "$IMG" --defaults-extra-file=/run/gc/admin.cnf "$@"; }
   adminmysql -e 'SELECT VERSION();' </dev/null
   ```

   From reading the flags, not run; VM check 5 exercises the same shape.
3. **Create the database and the two users.** Write the SQL to a root-only file (so the passwords never
   reach a command line or shell history), run it, and delete it. `gc_api` has the grants from the
   gc-api design (no trigger, routine, event or global rights). `gc_backup` needs only to read:
   `--single-transaction` and `--no-tablespaces` avoid locking and `PROCESS`, and the dump flags are
   in `deploy/vm/gc-backup.sh`. The exact grant set for `gc_backup` is reasoned from those flags, not
   run; VM check 4 proves it.

   ```sql
   CREATE DATABASE gc CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
   CREATE USER 'gc_api'@'%' IDENTIFIED BY '<gc_api password>';
   GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON gc.* TO 'gc_api'@'%';
   CREATE USER 'gc_backup'@'%' IDENTIFIED BY '<gc_backup password>';
   GRANT SELECT, SHOW VIEW ON gc.* TO 'gc_backup'@'%';
   ```

   ```bash
   sudoedit /root/gc-init.sql        # paste the statements above, fill in real passwords
   adminmysql < /root/gc-init.sql
   shred -u /root/gc-init.sql
   ```

   Use long random passwords that contain no `$`, `@`, `:` or `/`, so the URL encoding below is moot.
4. **`/etc/gc/backup.cnf`** (root, mode 0600; `gc-backup.sh` refuses any other owner or mode):

   ```ini
   [client]
   host=mysql
   user=gc_backup
   password=<the gc_backup password>
   ```

   The script passes only the path of this file into the client container. It never reads it.
5. **ECS** gets its own database and its own user with no grants on `gc`, created by whoever owns ECS.
   No ECS credential belongs in this repo or in `/etc/gc`. `gc_api` and `gc_backup` have no grants on
   ECS's database.
6. **Upgrading MySQL is by hand, by digest, and never through the updater.** Take a dump first
   (`/opt/gc/deploy/vm/gc-backup.sh --daily`), tell the ECS owner (recreating the container is a
   short outage for both apps), change the `mysql:8.4@sha256:…` digest in `deploy/tdp-db/compose.yml`,
   push `deploy/` as above, and run `docker compose -f /opt/gc/deploy/tdp-db/compose.yml up -d`.
   Afterwards check the backup still works (VM check 4). The backup discovers the image from the
   running container, so it follows the upgrade.

## Env files

Copy from `deploy/*.env.example` (the `.example` files are the only ones in the repo), as root, mode
0600, owner root:

| Copy to | From | Holds |
|---|---|---|
| `/etc/tdp/mysql.env` | `deploy/mysql.env.example` | the MySQL root password |
| `/etc/gc/api.env` | `deploy/api.env.example` | `DATABASE_URL`, `AUTH_MODE=header`, `NODE_ENV=production`, `GC_INSTRUCTORS` (empty), `GC_INSTRUCTOR_DEPTS=*`, `GC_INSTRUCTOR_AFFILIATIONS=faculty;staff`, `CORS_ORIGINS=` (empty) |
| `/etc/gc/rules.env` | `deploy/rules.env.example` | `RULES_ENV=production`, `CORS_ORIGINS=` (empty on purpose: unset refuses to start), the DeepL key, the Anthropic key |

```bash
sudo install -m 0600 -o root -g root /opt/gc/deploy/api.env.example /etc/gc/api.env
sudoedit /etc/gc/api.env
```

Do the same for the other two. Replace every `CHANGE_ME`.

- **A `$` in a value** is mangled by compose. Single-quote any value that contains one
  (`'a$bcd'`). Inside `DATABASE_URL`, URL-encode the password as well: `@` is `%40`, `:` is `%3A`,
  `/` is `%2F`, `$` is `%24`. This was tested for compose; it has not been tested against this VM.
- `GC_INSTRUCTORS` stays empty: at launch any UF staff or faculty member is an instructor (gc-api
  D-2), decided from the affiliation header. That is broad write access by decision; the write log
  and the dumps are the recovery.
- **Rotate the DeepL and Anthropic keys before go-live.** The old ones are in the old repos' git
  history. Put the new ones only in `/etc/gc/rules.env`. Without them `/translate` and `/examples`
  answer `no_key` and the apps degrade gracefully.
- Pinning lives in a fourth file, `/etc/gc/tag.env`; see "Rollback and pinning".
- Nothing here goes in git. If a value was pasted somewhere it should not be, rotate it.

## Registry and timers

1. **Log in** as root, once, with a token that has the `read:packages` scope (only needed while the
   ghcr.io packages are private). The updater's unit sets `DOCKER_CONFIG=/root/.docker`, so log in as
   root, not through a user:

   ```bash
   sudo docker login ghcr.io -u <github user> --password-stdin
   ```

   Type or paste the token on stdin, then end the input. Do not put it on the command line.
2. **The VM check.** The stubbed tests cannot prove the Docker CLI, so run this once, as root,
   after the images exist and **before enabling the timers**. Let `R=ghcr.io/humanities-ai/gc-web`.
   Every step is unexecuted as of this writing.
   1. **VM check 1, registry and credentials, under systemd's environment:**

      ```bash
      systemd-run --wait --pipe -p Environment=DOCKER_CONFIG=/root/.docker \
        docker buildx imagetools inspect $R:main --format '{{.Manifest.Digest}}'
      ```

      Expect `sha256:…`. Call it `D`.
   2. **VM check 2, pull and agreement:** `docker pull -q $R@$D`, then
      `docker image ls --digests --format '{{.Repository}} {{.Digest}}' $R`. Expect a line with exactly
      `$R $D`. **If it differs, the prune and the no-op comparison are unsafe: stop.**
   3. **VM check 3, label:**
      `docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' $R@$D`.
      Expect the full commit sha.
   4. **VM check 4, backup:** `/opt/gc/deploy/vm/gc-backup.sh --pre-update 0000000`. Expect exit 0 and
      one line. Then `gzip -t <file>`; `zcat <file> | tail -n1` shows `-- Dump completed`; no leftover
      container in `docker ps -a`. Run `ps -ef` in another shell during the dump and confirm no
      password appears. Then `chown` a copy of `backup.cnf` to another user, point `GC_ENV_DIR` at it,
      and expect a refusal (the owner check cannot be tested unprivileged).
   5. **VM check 5, restore:** restore that dump into a **scratch** database (never `gc`) following
      "Restore" below, and compare table counts. A backup nobody has restored is not proven.
   6. **VM check 6, first deploy:** `systemctl start gc-update.service`, then `journalctl -u gc-update -n 20`.
      Then
      `docker ps -a --filter label=com.docker.compose.project=gc --filter label=com.docker.compose.service=web --format '{{.ID}}'`
      and `docker inspect --format '{{.Config.Image}}' <id>`: expect `$R@sha256:…`. Then
      `docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' <id>`:
      expect `healthy`. **The first deploy must go through the updater.** A stack started by hand
      beforehand is recreated onto digests and has no rollback point.
   7. **VM check 7, no-op and recovery:** start the service again. Expect exactly one new journal line,
      `noop`. Then `docker stop` the `web` container and start the service again. Expect
      `reapplying-current`, `reapplied`, and `web` running.
   8. **VM check 8, prune scope:**
      `docker image ls --format '{{.Repository}}:{{.Tag}} {{.ID}}' | grep -v gc- > /root/before`. After the
      next real update, the same command must produce an identical file, and an old `gc-*` digest
      must be gone.
   9. **VM check 9, rollback, once, before cutover:** pin a tag whose image fails its healthcheck.
      Expect `rolled-back`, `bad.revision` set, and the previous digests running. Then remove the pin
      and delete `bad.revision`.
   10. **VM check 10, secrets and one-off containers:** with a scratch `backup.cnf`, try a typo in the
       password key (`pasword=<x>`) and a password line with no `=` (`password <x>`). Each time expect
       `dump failed (exit <n>): bad-credentials-file` in the journal and no `<x>` in it
       (`journalctl -u gc-backup | grep -c '<x>'` is 0). If it says `unrecognised`, this client words the
       error differently: add that wording to the label table in `gc-backup.sh`. Then run a tick with
       `docker compose -p gc run --rm api sh` open. If it logs `reapply-failed`, add
       `--filter label=com.docker.compose.oneoff=False` to both `ps` calls in `gc-update.sh`: a one-off
       import must not trip recovery. This matters for "Content" below.
   11. **VM check 11, units:** `systemd-analyze verify` on all four unit files, and
       `systemctl list-timers 'gc-*'`. For `tdp-db`: compare
       `docker inspect --format '{{.Id}} {{.State.StartedAt}}'` on the mysql container before and
       after steps 6 and 9. Expect no change.
3. **Enable the timers** only when all eleven have passed:

   ```bash
   sudo systemctl enable --now gc-backup.timer gc-update.timer
   systemctl list-timers 'gc-*'
   ```

   Then confirm the timers actually fire (production action 13): wait for a 5-minute boundary and read
   `journalctl -u gc-update --since '10 min ago'`; the next morning check that
   `ls -l /var/backups/gc` has a `gc-daily-<date>.sql.gz`. Real timer firing has not been seen by
   anyone yet.
4. **Reading the journal.** Every updater line is `gc-update: <event> key=value…`. Useful events:
   `noop`, `updated`, `rolled-back`, `registry-unreachable` (exit 0 on purpose),
   `no-rollback-point`, `compose-up-failed`, `bad-config` (exit 1), `prune-warning` (harmless).

## Routing table for the Shibboleth dev

The proxy implements this. The compose project `gc` publishes nothing, so the proxy must reach the
upstreams by service name on the Docker network `gc` (see the notes). `deploy/compose.dev-proxy.yml`
is a Caddy stand-in for CI and local smoke only. It binds `127.0.0.1` and **must never run on the
VM**: it fakes the identity headers.

| Path | Upstream | Shibboleth | Notes |
|---|---|---|---|
| `/api/*` | `api:3002`, strip `/api` | session required; **401 if none, no redirect** | delete the client's `X-Remote-User`, `X-Remote-Dept` and `X-Remote-Affiliation`; set `X-Remote-User` from the identity attribute and `X-Remote-Affiliation` from `primary-affiliation` |
| `/rules/*` | `rules:8000`, strip `/rules` | session required | delete the client's `X-Remote-User`; set it from the same identity attribute as for `/api/*` |
| `/admin/*` | `web:8080` | session required | |
| `/*` | `web:8080` | session required (students sign in) | |
| `/Shibboleth.sso/*` | SP handler | none | |

Notes:

- **Delete client copies of all three headers** (`X-Remote-User`, `X-Remote-Dept`,
  `X-Remote-Affiliation`) on every request, then set them from the session. gc-api and the Rule Engine
  trust these headers; a client-sent copy would be a forged identity.
- **Instructor rule at launch:** any UF staff or faculty member (gc-api D-2). It needs
  `X-Remote-Affiliation` from `primary-affiliation`, or an equivalent attribute UF confirms. Without
  it nobody is an instructor. UF's example values are upper case; gc-api compares case-insensitively.
  A department attribute is **not** needed at launch, so `X-Remote-Dept` may be absent. Delete the
  client copy anyway. What does a graduate TA's `primary-affiliation` say? Ask UF IAM; a student value
  would lock TAs out.
- **Identity value:** eppn or `glid`, but the same value for `X-Remote-User` on `/api/*` and `/rules/*`.
  It goes in gc-api's write log and is the Rule Engine's rate-limit key.
- **`/api/*` with no session must answer 401, not a redirect to the IdP.** A redirect turns the apps'
  XHRs into opaque network errors, and admin shows its session-expired message only on a 401. With
  mod_shib that is a lazy session on `/api` (`ShibRequireSession Off` with `require shibboleth`), per
  UF's documentation.
- **Strip the prefixes** (`/api`, `/rules`) before forwarding. `/admin/*` and `/*` are not stripped.
- **Re-resolve the upstream names.** The updater recreates containers, which usually changes their
  addresses. A proxy that resolves `api`, `rules` and `web` once at startup will keep sending to dead
  addresses after the first update. It must re-resolve through Docker's resolver, whichever way the
  proxy product does that (spec open question 12). The failure is a 502 after an update that the
  updater called healthy.
- **`rules:8000` and `api:3002` are reachable only through the proxy.** The Rule Engine answers
  `/translate` and `/examples` with 401 when the identity header is missing and rate-limits per value
  (429); it trusts the header, so nothing else may reach it.
- **Keep identity out of the proxy's access log.** The Rule Engine runs with `--no-access-log` and
  gc-api does not log identity on reads, so a proxy access log that records the user or the headers
  would undo that for students. Log paths and status codes only, or omit the user field.
- **Join the proxy to the Docker network `gc`** (that is its fixed name). If the proxy runs on the host
  rather than as a container, `api:3002` will not resolve from it and this table needs adapting; that
  is for the Shibboleth dev and Trevor to settle, not something the repo decides.
- Register the SP for `grammarcruncher.languages.ufl.edu` with UF (risk assessment, SP Registry entry,
  annual recertification) and ask for the identity attribute and `primary-affiliation`. Agree these
  three header names with gc-api.

## Content

Production action 6 (decision gc-api D-5): the options are **import a snapshot once**, or **start
empty** and let instructors author from scratch. Never seed production: the seed is demo data, and it
is deliberately absent from the images (it needs `apps/admin/mock-backend/seed.js`, which is not in
them). If someone runs a seed command in the image it errors out, which is intended.

Agents may not contact the old production host, so a person has to produce the snapshot. Nobody has
tried a sample export yet, so the snapshot format is untested against the real old API.

To import, after the first deploy has gone through the updater (so gc-api has migrated its schema)
and with the file copied to the VM, run a one-off container:

```bash
docker compose -p gc -f /opt/gc/deploy/compose.yml -f /var/lib/gc/digests.override.yml run --rm --no-deps \
  -v <snapshot>:/tmp/snapshot.json:ro api npm run import -w gc-api -- /tmp/snapshot.json
```

- `-f /var/lib/gc/digests.override.yml` makes the container run the deployed digest, not whatever
  `gc-api:main` now points at (import applies that image's migrations first). Run this only with no
  pin set.
- `--no-deps` stops compose starting anything else; `api` joins `tdp-db` and reads `/etc/gc/api.env`
  as usual. The import is rejected as a whole, with every bad record listed, so fix the snapshot and
  retry.
- This is a one-off container in project `gc`. If the updater's next tick sees it as a mismatch
  and logs `reapply-failed`, that is what VM check 10 is for; do it before relying on this. To be
  safe run the import with the timer stopped (`systemctl stop gc-update.timer`) and start it after.
- Whether import into a non-empty database is allowed is gc-api's rule, not this runbook's. Read its
  README first. If unsure, import before any instructor has authored anything, or restore a scratch
  copy first.
- Not run. The import command, the `-v` mount and the one-off's interaction with the updater are all
  unproven.
- Starting empty needs no step. The database is empty after gc-api's first migration.

## Pre-cutover testing

R17: test the whole stack, Shibboleth login included, **before any public DNS change**.

1. TLS and the proxy are live on the VM for `grammarcruncher.languages.ufl.edu`.
2. On each tester's machine, add a hosts-file entry mapping that hostname to the VM's public IP
   (`/etc/hosts`, or `C:\Windows\System32\drivers\etc\hosts`). Public DNS stays unchanged, so everyone
   else still reaches the old site. Remove the entry afterwards.
3. Walk the journeys: sign in through Shibboleth as an instructor (staff or faculty) and as a
   student; open admin at `/admin/` and author a course; open the student app from admin's Preview
   link; build a sentence; confirm `/rules/` word info and translation work (they need the real keys).
4. Negative checks: `/api/` with no session answers 401, not a redirect; a student opening `/admin/`
   sees empty lists and alerts, and a write from a student is a 403; `api:3002` and `rules:8000` are
   not reachable from outside the VM; the Caddy dev proxy is not running.
5. Failure drills: after one real update check that the proxy still reaches `api` (the re-resolve
   point); run VM check 9's rollback once.
6. Check the proxy's access log holds no identity (see the routing section).

## Cutover checklist

Production action 7. Do it in this order and stop at the first failure.

1. All of "Pre-cutover testing" passed, and VM checks 1 to 11 passed with the timers enabled.
2. Rotated DeepL and Anthropic keys are in `/etc/gc/rules.env`.
3. Announce the freeze. Freeze edits on the old admin.
4. A person takes the final snapshot of the old content, if one exists (gc-api D-5: otherwise start
   empty). Take a fresh daily dump of the new database first
   (`/opt/gc/deploy/vm/gc-backup.sh --daily`), so there is a way back.
5. Import it (see "Content"), and check the course list in admin.
6. Switch the DNS record for the hostname to the VM. Remove the hosts-file entries.
7. Watch `journalctl -u gc-update -f` and the proxy log through the next two ticks.
8. Retire `bitbucket-pipelines.yml` and the `*-built-files` pipelines **afterwards, in a separate
   change**, not as part of the cutover. Until then the old site's deploy path still exists.

Rolling back the cutover is a DNS change back to the old host plus, if content was authored on the new
system meanwhile, a decision about that content that nobody has made.

## Rollback and pinning

**Automatic.** A release whose containers are not all healthy within 120 s is rolled back to the
previous digests, and its revision is recorded in `/var/lib/gc/bad.revision`. The updater then skips
that revision. The journal says `rolled-back`.

**Retry a `bad.revision`** after you have fixed whatever caused it (including an environment mistake
such as a missing env file, which also records one):

```bash
cat /var/lib/gc/bad.revision
sudo rm /var/lib/gc/bad.revision
sudo systemctl start gc-update.service
journalctl -u gc-update -n 20
```

**Manual rollback by pin.** For a release that is healthy but wrong. Find the previous release's
revision: `cat /var/lib/gc/previous.digests` lists digests, so read the label off one of them:
`docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' ghcr.io/humanities-ai/gc-api@sha256:<previous digest>`.
Then write the pin and run the updater. `/etc/gc/tag.env` holds one line, `GC_TAG=<tag>`, and the
tag must be a `sha-<sha>` tag that exists on all three images:

```bash
printf 'GC_TAG=sha-<full sha>\n' | sudo tee /etc/gc/tag.env
sudo systemctl start gc-update.service
journalctl -u gc-update -n 20
```

The updater deploys that release through its normal path (pull, labels, dump, deploy, health,
rollback) even though it is older, and then stays on it however far `main` moves. If the pinned
revision is in `bad.revision` it is skipped and the log says to delete that file. A pin to a tag that
does not exist behaves like an unreachable registry (`registry-unreachable`, exit 0, nothing
changes). The file is parsed, never sourced, and anything but one `GC_TAG=` line is `bad-config`.

**Remove the pin** by deleting the file (`sudo rm /etc/gc/tag.env`). `main` then differs from
`current`, so the next tick moves forward.

**Do not run compose by hand while the timer is on.** The next tick sees containers that differ from
`current.digests` and re-applies the release you were backing out. To keep the stack down on purpose,
or to run compose by hand (the registry is down, say), stop the timer first:

```bash
sudo systemctl stop gc-update.timer
cd /opt/gc/deploy && sudo docker compose -p gc stop
```

and start the timer again when you are done (`sudo systemctl start gc-update.timer`). Use `stop`, not
`down`: `down` would remove the network `gc` that the proxy is attached to.

**A migration that breaks the previous release** is prevented by gc-api's expand-only rule. If it
happens anyway, or rolling back past a contract migration fails loudly (gc-api refuses to start below
its schema floor), restore the pre-update dump: see "Restore". A pre-update dump's data is from
**before** the release it is named after.

## Restore

R12 and R16. Dumps are in `/var/backups/gc`: `gc-daily-YYYY-MM-DD.sql.gz` and
`gc-preupdate-<time>-<revision>.sql.gz`. **A pre-update file's revision is the release that was about
to deploy; its data is from before that release.** Restoring it puts you at the state the previous
release left, not the one named.

**Use an admin login, not `gc_api`.** The dump is written with mysqldump's default options, which put
`LOCK TABLES` statements in it, and `gc_api` has no `LOCK TABLES` grant, so a restore as `gc_api`
would fail partway through. Use `/etc/tdp/admin.cnf` (root, mode 0600: `[client]`, `host=mysql`,
`user=root`, a `password=` line; created under "tdp-db"). This is from reading the dump flags, not
run; VM check 5 proves it.

Discover `<image>` with the `docker ps` filter from "tdp-db" (it must print exactly one line), keep
`--pull never` and `--log-driver none`, and never allocate a tty (`-t`, `-it`): a tty corrupts the
stream. All of the following is unexecuted.

```bash
IMG=$(docker ps --filter label=com.docker.compose.project=tdp-db \
      --filter label=com.docker.compose.service=mysql \
      --filter status=running --format '{{.Image}}')
printf '%s\n' "$IMG"
DUMP=/var/backups/gc/<dump file>
gzip -t "$DUMP"
zcat "$DUMP" | tail -n1            # expect: -- Dump completed
```

### 1. Scratch first, always

Restore into a scratch database. Compare it with what you expect before touching `gc`.

```bash
printf '%s\n' 'CREATE DATABASE gc_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;' \
  | docker run -i --rm --pull never --log-driver none --network tdp-db \
    --mount type=bind,src=/etc/tdp/admin.cnf,dst=/run/gc/admin.cnf,readonly \
    --entrypoint mysql "$IMG" --defaults-extra-file=/run/gc/admin.cnf

gzip -dc "$DUMP" | docker run -i --rm --pull never --log-driver none --network tdp-db \
  --mount type=bind,src=/etc/tdp/admin.cnf,dst=/run/gc/admin.cnf,readonly \
  --entrypoint mysql "$IMG" --defaults-extra-file=/run/gc/admin.cnf gc_restore
```

The dump has no `CREATE DATABASE`, so the target name on the command line decides where it lands. Then
compare table counts and the schema version (the helper `adminmysql` is defined under "tdp-db"):

```bash
adminmysql -e "SELECT table_name, table_rows FROM information_schema.tables WHERE table_schema='gc_restore' ORDER BY table_name;" </dev/null
adminmysql -e 'SELECT * FROM gc_restore.schema_migrations;' </dev/null
```

`table_rows` is an estimate for InnoDB; for an exact check use `SELECT COUNT(*)` on the tables that
matter. Compare `schema_migrations` with the live `gc.schema_migrations`. Then drop the scratch
database:

```bash
adminmysql -e 'DROP DATABASE gc_restore;' </dev/null
```

If you are only proving the backup (VM check 5), stop here.

### 2. Into `gc`, in this order

This replaces the live database. Everyone's edits since the dump are lost. Say so first.

1. **Stop the timer**, or the next tick re-applies the stack under you:

   ```bash
   sudo systemctl stop gc-update.timer
   ```

2. **Stop the API** so nothing writes during the restore (from `/opt/gc/deploy`):

   ```bash
   cd /opt/gc/deploy && sudo docker compose -p gc stop api
   ```

3. **If the dump predates a floor change** (a contract migration), pin the release that matches it
   first, as in "Rollback and pinning" (write `/etc/gc/tag.env`, do not start the service yet). gc-api
   refuses to start on a schema below its floor. See gc-api's "Rollback past a contract migration".
4. **Drop and recreate, then restore.** Drop the whole database, because tables added by expand
   migrations are not in an older dump and `DROP TABLE IF EXISTS` in the dump would not remove them.
   Grants survive the drop (they are on `gc.*`, not on the tables):

   ```bash
   adminmysql -e 'DROP DATABASE gc; CREATE DATABASE gc CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;' </dev/null

   gzip -dc "$DUMP" | docker run -i --rm --pull never --log-driver none --network tdp-db \
     --mount type=bind,src=/etc/tdp/admin.cnf,dst=/run/gc/admin.cnf,readonly \
     --entrypoint mysql "$IMG" --defaults-extra-file=/run/gc/admin.cnf gc
   ```

5. **Bring the stack back through the updater**, not by hand: `gc-update.service` sees the stopped
   `api`, re-applies the current release (or deploys the pin) and waits for health:

   ```bash
   sudo systemctl start gc-update.service
   journalctl -u gc-update -n 20
   ```

6. **Check `/healthz`** from inside the network. It answers `200` with the schema version after
   `schema`, and that must match what you expect from `schema_migrations`:

   ```bash
   cd /opt/gc/deploy && sudo docker compose -p gc exec -T api node -e "fetch('http://127.0.0.1:3002/healthz').then(r=>r.text()).then(console.log)"
   ```

   (A guess that the image has Node 20's `fetch` and listens on 3002 as the routing table says; if it
   errors, read the container's own healthcheck with `docker inspect`.)
7. **Restart the timer last:**

   ```bash
   sudo systemctl start gc-update.timer
   ```

8. If you pinned, the stack now stays on the pin. Remove the pin when you want it to follow `main`
   again.

## Seeing a real error

The journal keeps only fixed labels: `compose-up-failed exit=<n>` from the updater, and
`dump failed (exit <n>): <label>` from the backup. The real message is deliberately not logged. To
see it, repeat the command in a shell, with the timer stopped (`sudo systemctl stop gc-update.timer`):

- **The deploy.** What the updater runs, with its generated override (the file exists after any
  successful or attempted update):

  ```bash
  cd /opt/gc/deploy && sudo docker compose -p gc -f /opt/gc/deploy/compose.yml \
    -f /var/lib/gc/digests.override.yml up -d web api rules
  ```

  Then `docker compose -p gc logs api` and `docker inspect` on a container whose healthcheck fails.
- **The dump.** What `gc-backup.sh` runs, with stdout discarded so no data lands in your terminal and
  stderr left visible (the file `/etc/gc/backup.cnf` is passed by path only):

  ```bash
  docker run --rm --pull never --log-driver none --network tdp-db \
    --mount type=bind,src=/etc/gc/backup.cnf,dst=/run/gc/backup.cnf,readonly \
    --entrypoint mysqldump "$IMG" --defaults-extra-file=/run/gc/backup.cnf --single-transaction \
    --quick --no-tablespaces --set-gtid-purged=OFF --default-character-set=utf8mb4 gc >/dev/null
  ```

**Warning: this output can contain secrets.** The reason the journal drops the text is that mysqldump
echoes lines of the credentials file into its errors. Do not paste it into a ticket, chat or this
repo, and do not run it in a shell whose scrollback is logged. If a secret was exposed, rotate it.
`docker compose config` also prints the env file values it substitutes; do not run it in front of
anyone.

When you are done: `sudo systemctl start gc-update.timer`.
