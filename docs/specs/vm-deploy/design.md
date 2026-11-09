# VM deploy: design

## Topology on the VM
```
 Internet ──443──▶ proxy (Shibboleth SP; other dev) ── compose network "gc" ──┬─▶ gc-web   :8080  nginx, static admin + student
 UF VPN  ──22───▶ sshd                                                       ├─▶ gc-api   :3002  Node, AUTH_MODE=header
                                                                             ├─▶ gc-rules :8000  uvicorn
                                                                             
 compose project "tdp-db" (not touched by GC's updater) ── network "tdp-db" ──▶ mysql :3306 ── also 127.0.0.1:3306 on host
                                                         ▲ gc-api              ▲ ECS (own user, own database)
 VM ──outbound──▶ ghcr.io (images) · api.deepl.com · api.anthropic.com · de.wiktionary.org · OS updates
```
Only the proxy publishes public ports. gc-api is on both `gc` and `tdp-db`; ECS joins only
`tdp-db` (and its own networks), so ECS can't reach gc-api's trusted-header port. The proxy that
fronts GC also fronts ECS (open question 2).

## Why same-origin, relative URLs
`apiParser`'s production branch builds `${REACT_APP_BASE_API_PROD}/${REACT_APP_VERSION}/…`, and
every Rule Engine call is `${REACT_APP_RULE_ENGINE_URL}/…`. With `/api` and `/rules` they become
relative URLs, which gives four things:
- no app code changes
- no CORS: the Rule Engine runs with `CORS_ORIGINS=` (empty) in production, and refuses to start
  if it is unset or names any origin (rule-engine-prod R14)
- the Shibboleth session cookie travels with every XHR automatically
- one `gc-web` image that doesn't embed the API host

Only `REACT_APP_STUDENT_URL` (admin's Preview link) needs the absolute origin. It is a build
argument, and Preview breaks visibly if it's wrong, so the smoke check doesn't need to cover it.

Admin's `package.json` `homepage` is absolute (`https://grammarcruncher.languages.ufl.edu/admin/`).
CRA 3 uses only its path (`/admin/`) for asset URLs, so a different hostname still works. The
smoke check (R14) proves this by loading `/admin/` and one of its JS chunks from the test origin.

## Images (`deploy/`)
| Image | Dockerfile | Build | Runtime |
|---|---|---|---|
| `gc-web` | `deploy/web.Dockerfile` | `node:20.20.2` stage: `npm ci -w gc-admin -w gc-student`, build admin then student *sequentially* with `--max-old-space-size` (AGENTS.md) and only the R3 values as `ENV` (including `REACT_APP_RECYCLE_VOCAB=true`), plus `GENERATE_SOURCEMAP=false`. Don't copy the `.env.example` files: `REACT_APP_BASE_API_DEV` would inline `localhost:3002` into admin's chunk, and source maps hold `localhost:8000`. Maps off also keeps sources off a public site | `nginx:1.27-alpine`, `deploy/nginx.conf`: `/admin/*` falls back to `/admin/index.html`, `/*` to `/index.html`, long cache on hashed assets, no cache on `index.html` |
| `gc-api` | `deploy/api.Dockerfile` | `npm ci -w gc-api --omit=dev` | `node:20.20.2-slim`, non-root, `HEALTHCHECK` on `/healthz`; runs migrations on start (gc-api R12) |
| `gc-rules` | `deploy/rules.Dockerfile`, build context `services/rule-engine/` | `python:3.12.14-slim`, `pip install --require-hashes -r requirements.txt` (the hash-checked lock; includes the model wheel). Copy `main.py` and `rules/` only: no tests, no `.env` | non-root, one process: `uvicorn main:app --no-access-log --host 0.0.0.0 --port 8000` *inside the container*; not published on the host (R6). `HEALTHCHECK --start-period=60s` on `/healthz` (503 until spaCy has loaded, then 200) with `python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz')"`, because python:slim has no curl. Settings from `env_file` only; `load_dotenv()` finds no file. See `docs/specs/rule-engine-prod/`. |

All images are labeled `org.opencontainers.image.revision=<sha>` and run as non-root.

Binding `0.0.0.0` *inside* a container is required for the proxy to reach it on the compose
network. AGENTS.md's rule is about host-reachable binds, which R6 and R7 cover, and the R14 smoke
check proves those ports are closed from the host. AGENTS.md gets a sentence saying so (task D7).

## `deploy/compose.yml` (what runs on the VM)
- Services `web`, `api`, `rules`, each with a healthcheck and `restart: unless-stopped`.
  Images: `ghcr.io/humanities-ai/gc-{web,api,rules}:${GC_TAG:-main}`. `api` joins the external
  network `tdp-db`.
- **`deploy/tdp-db/compose.yml`** is a separate project: `mysql:8.4@sha256:…`, volume `tdp-mysql`,
  `ports: ["127.0.0.1:3306:3306"]`, network `tdp-db`, root password from `/etc/tdp/mysql.env`,
  `--character-set-server=utf8mb4`. It is upgraded by hand (runbook), never by the updater.
  There is no `init/` directory and no init mount: nothing to put in it. Each app's database and user are created by hand
  (production actions), so no ECS credential ever enters this repo.
- `api`: `env_file: /etc/gc/api.env` (`DATABASE_URL`, `AUTH_MODE=header`, `GC_INSTRUCTORS` (empty),
  `GC_INSTRUCTOR_DEPTS=*`, `GC_INSTRUCTOR_AFFILIATIONS=faculty;staff`, `CORS_ORIGINS=` (empty),
  `NODE_ENV=production`). It has no `depends_on` on mysql: compose can't express one across
  projects, and R7a keeps mysql in its own. gc-api tolerates a database that isn't up yet, and its
  healthcheck decides (gc-api R24).
- `rules`: `env_file: /etc/gc/rules.env`: `RULES_ENV=production`, an explicit empty
  `CORS_ORIGINS=` (unset refuses to start), `DEEPL_API_KEY`, `ANTHROPIC_API_KEY`. Optional, with
  defaults: `ANTHROPIC_MODEL`, `RATE_LIMIT_PER_MIN` (120), `IDENTITY_HEADER` (`X-Remote-User`),
  `WIKIMEDIA_CONTACT`, `MAX_SPELLING_LEN`, `MAX_TEXT_LEN`. The table is in
  `services/rule-engine/README.md`. One uvicorn worker: the rate limit and the Wiktionary cache
  are in-process.
- The proxy isn't in this file. The Shibboleth dev owns it and joins network `gc`.
  `deploy/compose.dev-proxy.yml` adds a Caddy proxy that implements the routing table below and
  sets `X-Remote-User`, `X-Remote-Dept` and `X-Remote-Affiliation` from fixed test values. It is for CI and local smoke only, binds
  `127.0.0.1`, and must never be used on the VM (R8 needs a real session).

### Routing table the production proxy must implement (hand-off to the Shibboleth dev)
| Path | Upstream | Shibboleth | Notes |
|---|---|---|---|
| `/api/*` | `api:3002`, strip `/api` | session required; **401 if none, no redirect** | delete client `X-Remote-User`/`-Dept`/`-Affiliation`; set the identity from eppn or `glid` (the same value for gc-api and the Rule Engine) and `X-Remote-Affiliation` from `primary-affiliation` (or what UF confirms). `X-Remote-Dept` isn't needed at launch |
| `/rules/*` | `rules:8000`, strip `/rules` | session required | delete client `X-Remote-User`; set it from eppn. In production the Rule Engine answers `/translate` and `/examples` with 401 when it is missing and rate-limits per value (429), because they cost money per call (DeepL, Claude). It trusts the header, so `rules:8000` must be reachable only through this proxy |
| `/admin/*` | `web:8080` | session required | |
| `/*` | `web:8080` | session required (students sign in) | |
| `/Shibboleth.sso/*` | SP handler | — | |

## Publish workflow (`.github/workflows/publish.yml`)
Trigger: push to `main` and `workflow_dispatch`. No path filters: any change can matter to an
image.
1. `test` jobs (parallel, each reusing the existing per-app steps): admin, student, mock backend,
   and gc-api through `scripts/test-db.sh`, which runs `test:db`, `test:differential` and the contract check.
2. `build` (`needs: test`): `docker/build-push-action` builds the three images and pushes each as
   `sha-<sha>` to GHCR with `GITHUB_TOKEN` (`packages: write`).
3. `smoke` (`needs: build`): pull the `sha-` images, `docker compose -f compose.yml -f
   compose.dev-proxy.yml up --wait` with a throwaway MySQL, seed it from the checkout (never from the image), run `deploy/smoke.sh` (R14),
   and grep the bundles for the R3 property.
4. `promote` (`needs: smoke`): `docker buildx imagetools create` to point `main` at `sha-<sha>` for
   api, then rules, then web. The updater's label check (R4) covers the window between them.

`concurrency: publish-main`, with `cancel-in-progress: false`, so promotions never interleave.

## Updater (`deploy/vm/gc-update.sh` + `gc-update.service` / `.timer`)
Bash, `set -euo pipefail`, `flock /run/gc-update.lock`. State lives in `/var/lib/gc/`
(`current.digests`, `previous.digests`, `bad.revision`).

## State machine
```
idle ──timer──▶ check ──same digests──▶ idle
                  │ new digests
                  ▼
               pulled ──labels disagree──▶ idle (log; retry next tick)
                  │ agree, revision != bad.revision
                  ▼
               backed-up (mysqldump ok; dump fails → idle, no deploy)
                  │
                  ▼
               deploying ──all healthy ≤120s──▶ idle (current := new; previous := old)
                  │ unhealthy
                  ▼
               rolling-back ──▶ idle (bad.revision := new; current unchanged)
```
A reboot during `deploying` or `rolling-back` leaves the running containers on some digests. The
next tick compares the running digests to `current.digests` and re-applies `current` (R13).

## Failure modes
- **The registry or the network is down:** the check fails, logs, and the stack keeps running.
- **A bad release:** caught by healthchecks and rolled back (R11). If it is healthy but broken
  in a way healthchecks miss, roll back by pinning: write `GC_TAG=sha-<previous>` to
  `/etc/gc/tag.env`, then `systemctl start gc-update.service` (runbook). The updater then deploys
  that release through its normal path and stays on it. Don't run compose by hand while the timer
  is on: the next tick sees running ≠ `current.digests` and re-applies the release being backed out
  (R13). Only if the registry is down: stop the timer first, then run compose by hand.
- **A migration that breaks the previous release:** prevented by the expand-only rule (gc-api R12).
  If it happens anyway, restore the pre-update dump (manual, runbook).
- **Disk fills with images:** after a successful update, the updater lists each of `gc-web`, `gc-api`
  and `gc-rules` with `docker image ls --digests` and removes the digests that are neither current
  nor previous with `docker image rm repo@digest`, never `-f`. It never calls `docker image prune`,
  which can't select by digest and would reach every repository on a VM ECS shares. A failure here
  only logs a warning.
- **MySQL data loss:** daily dumps (R16), a dump before every update (R10), and UFIT's 7-day VM
  backups.
- **Header spoofing:** gc-api's port is unpublished, ECS isn't on network `gc`, and the proxy
  deletes the client copy. The smoke check verifies the first.

## Security and privacy
- Secrets live only in `/etc/gc/*.env` (root:root 0600) on the VM. Rotate the DeepL and Anthropic
  keys before go-live: they are in the old repos' git history (workspace CLAUDE.md "Secrets").
- MySQL is never reachable off-box except through an SSH tunnel over the VPN.
- The VM is unmanaged at the OS level. Enable `unattended-upgrades` and restrict SSH to keys
  (runbook).
- No student data is stored anywhere in this stack.

## Production actions (Trevor, the Shibboleth dev, UFIT)
1. **Request the VM** from UFIT: Linux (Ubuntu 24.04 LTS), size per open question 3, public IP.
2. **Firewall ACLs** via UFIT Network Services: 443 and 80 open; 22 from UF VPN ranges only; nothing
   else inbound. Outbound open (already planned).
3. **TLS** for `grammarcruncher.languages.ufl.edu` on the VM (open question 4). Test the whole stack
   through a hosts-file override (R17) before touching DNS.
4. **On the VM:** install Docker Engine and the compose plugin; start `tdp-db`; create `/etc/gc/{api,rules}.env`
   and `/etc/tdp/mysql.env`
   from `deploy/*.env.example`; `docker login ghcr.io` with a `read:packages` token (if private);
   create the `gc` database and user (gc-api design); install and enable `gc-update.timer` and
   `gc-backup.timer`.
5. **The Shibboleth dev:** implement the routing table; register the SP for
   `grammarcruncher.languages.ufl.edu` with UF; get the identity attribute (eppn or `glid`) and
   `primary-affiliation` released. The department attribute only to narrow D-2 later.
6. **Data:** import the old-data snapshot if one exists, otherwise start empty. Never seed production (gc-api D-5).
7. **Cutover:** freeze edits on the old admin, take the final snapshot, import, switch DNS, then retire `bitbucket-pipelines.yml` and the `*-built-files`
   pipelines in a separate change.

## Formal model
The updater is a small state machine with one real hazard: mixing digests across a crash or a
partial promotion. R4's label check, R13's re-apply and R15's stubbed tests cover it. A TLA+ model
isn't worth it unless the updater grows (for example, staged rollouts across several VMs).

## Testing approach
- `deploy/vm/test/gc-update.test.js` (node:test) runs the script with a stub `docker` and a temp
  state dir (R15). It runs in `agent-verify fast` through `EXTRA_FAST_CMD`.
- The images and the smoke check (R14) run in CI only. Claude Code's sandbox can't reach the
  Docker socket, so agents can't build or boot images locally. That is a gap, stated plainly.
- `hadolint` and `nginx -t` run in the publish workflow.
