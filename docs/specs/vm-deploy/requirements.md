# VM deploy (CI images → UF VM, self-updating): requirements

Written 2026-10-28. Approved by Trevor on 2026-11-08 with the defaults in "Open questions" (one
MySQL server in its own `tdp-db` project, private GHCR images, no staging), for tasks **D1 and D2**,
and on 2026-11-09 for **D3 to D7** (D-4), to be built before gc-api exists and proven by CI once it
merges. The exact Shibboleth setup and VM hardware may differ from what is described here, so nothing
built from this spec may assume them. Depends on `docs/specs/gc-api/` (the backend it runs).

## Trevor's notes, as read
| Note | Meaning in this spec |
|---|---|
| run tests | CI must be fully green before any image is published (R1). |
| publish artifact that produces an image | CI builds container images and pushes them to a registry (R2 to R4). |
| polling on the vm side | The VM is behind the UF VPN, so CI can't push a deploy. The VM checks the registry on a timer (R9). |
| vm will have outgoing internet access | That's what makes polling work, and it lets the Rule Engine reach DeepL, Claude and Wiktionary. |
| to access the vm we need vpn | SSH (and the MySQL port) are reachable only over the UF VPN. The *site* is public behind Shibboleth (R6). |
| update image automatically | The timer pulls the new images, backs up, restarts, health-checks, and rolls back on failure (R9 to R13). |
| mysql in its own container, own port | A `mysql:8.4` service with its own volume, its port published on loopback for ECS and for admin work over SSH (R7). |
| UF IT VM | UFIT runs the hypervisor and keeps 7 days of daily VM backups. We patch the OS, Docker and the apps, and firewall rules go through UFIT Network Services. |

## Open questions
1. **Who owns the shared MySQL container, and do GC and ECS share it?** ECS runs on the same VM.
   **Recommended: one MySQL server, two databases (`gc`, `ecs`), two users that can each see only
   their own database.** That saves roughly 400 MB of RAM over two servers and gives one thing to
   back up and patch. The catch is ownership: if GC's compose file owns MySQL, a GC update could
   restart ECS's database. So MySQL goes in its **own compose project, `tdp-db`**, which neither
   app's updater touches (R7a). Its files can live in this repo under `deploy/tdp-db/` until
   there's a shared infra repo. Two separate MySQL containers would also work; nothing in GC
   depends on the choice except the `DATABASE_URL` host.
2. **Which reverse proxy?** That depends on the Shibboleth dev. The default assumption is
   Apache httpd with `mod_shib`, because UF's Shibboleth documentation targets it. This spec ships
   only a **dev proxy** (Caddy, no Shibboleth) that fakes the identity headers for local and CI
   smoke tests, plus the routing table the real proxy must implement (design.md). One proxy also
   has to front ECS on the same VM. Who owns it, and by path or by hostname?
3. **VM size.** The runtime estimate for GC is Rule Engine about 615 MB, gc-api and nginx about
   100 MB, and the proxy with shibd about 100 MB, plus about 400 MB for the shared MySQL. ECS's
   footprint is unknown. **Request 8 GB RAM / 2 vCPU / 60 GB disk.** 4 GB is GC's floor on its
   own, and the current dev box (3.9 GB) already runs GC's stack tightly. Nothing is built on the
   VM. Check ECS's needs before filing the request.
4. **Who controls DNS and the TLS certificate for `grammarcruncher.languages.ufl.edu`?** Probably
   whoever runs the old host, or LLC's IT. They have to change the DNS record at cutover and issue
   (or allow) a certificate for the new server.
5. **Registry visibility.** The default is GHCR **private** images, with a read-only
   `read:packages` token on the VM. The images contain no secrets, so public would also be safe
   and would remove the token.
6. **Staging.** The default is none: one VM follows `main`. If a staging VM is wanted later, it
   follows another branch and the same images.

## Decisions (from Trevor, 2026-10-28)
1. Host: a UF IT virtual machine. VPN for VM access only; the site is public, protected by
   Shibboleth (another dev). Students and instructors both sign in.
2. CI builds and tests; images are the deploy artifact; the VM pulls them by polling.
3. MySQL in its own container on its own port; GC uses it through the new gc-api.
4. **Hostname: keep `grammarcruncher.languages.ufl.edu`.** The VM takes it over with a DNS cutover.
   `PUBLIC_ORIGIN` is `https://grammarcruncher.languages.ufl.edu`, which matches admin's existing
   `homepage`. Until cutover, the old site keeps serving that name. The VM is tested before
   cutover through a hosts-file override on a tester's machine (R17).
5. **Deploy branch: `main`.** It exists on origin. The current work (`feature-gc-2.0-ui` and the
   unmerged `ship/*` branches) has to be merged into `main` before the first deploy.
   `.kit/verify.env`'s `BASE_BRANCH=feature-gc-2.0-ui` and its "no main" comment are stale; fixing
   them is a separate small change.
6. **ECS shares the VM.** Whether it shares the MySQL server is open question 1.

## Requirements

### CI and images
- R1. WHEN a commit lands on `main` THE publish workflow SHALL run:
  - both apps' lint, unit tests and builds
  - the mock backend suite
  - gc-api's unit, db, differential and contract suites

  IF any of them fails THEN no image for that commit SHALL be pushed under any tag.
- R2. THE publish workflow SHALL build three images, each tagged `sha-<full commit sha>`:
  - `gc-web`: nginx serving admin at `/admin/` and student at `/`
  - `gc-api`
  - `gc-rules`: the Rule Engine with the spaCy model baked in
- R3. THE `gc-web` image SHALL be built with `REACT_APP_BASE_API_PROD=/api`,
  `REACT_APP_RULE_ENGINE_URL=/rules`, `REACT_APP_VERSION=v1.2`, `REACT_APP_DEV_HARDSET=false` and
  `REACT_APP_STUDENT_URL=$PUBLIC_ORIGIN`, so every API and Rule Engine call goes to the origin
  that served the page, and with `REACT_APP_RECYCLE_VOCAB=true` (D-5), so admin shows Vocab Recycle. [PROPERTY] No built bundle in the image SHALL contain
  `grammarcruncher.languages.ufl.edu/api`, `localhost:3002` or `localhost:8000`.
- R4. WHEN all three `sha-` images are pushed and the composed stack passes the smoke check (R14)
  THE workflow SHALL move the `main` tag of all three images to that commit. The VM follows `main`.
  [PROPERTY] The VM SHALL never see a `main` tag on one image pointing to a different commit than
  on the others. The tags are moved in a fixed order, and the updater (R10) checks that all three
  `org.opencontainers.image.revision` labels agree before it deploys.
- R5. No image SHALL contain a secret: no `.env` (other than values copied from `.env.example`), no
  API keys and no database credentials. `gc-api` and `gc-rules` SHALL get their secrets at
  runtime from env files on the VM.

### Network on the VM
- R6. THE only ports reachable from outside the VM SHALL be 443 (and 80, redirecting to 443) on the
  proxy, and 22 restricted to UF VPN address ranges by UFIT ACLs. `gc-web`, `gc-api` and `gc-rules`
  SHALL publish no host ports. They are reachable only on the compose network, from the proxy.
- R7. MySQL SHALL run as its own container with a named volume. Its port SHALL be published only as
  `127.0.0.1:3306`, never on `0.0.0.0` or `::`. It is reachable from off-box only through an SSH
  tunnel over the VPN.
- R7a. MySQL SHALL be its own compose project (`tdp-db`), with an image pinned by digest. GC's updater
  SHALL never pull, restart or recreate it. It SHALL be reachable from gc-api over a Docker network
  (`tdp-db`) that gc-web, gc-rules and the proxy are not on. ECS SHALL connect over the same
  network, or over 127.0.0.1:3306, as a user that has no grants on `gc`.
- R8. THE proxy SHALL route `/api/*` → gc-api (prefix stripped), `/rules/*` → gc-rules (prefix
  stripped), `/admin/*` and `/*` → gc-web. It SHALL delete any client-sent identity header and
  set the eppn, department and affiliation headers from the Shibboleth session (gc-api R13, R14). `/api/*` without a session SHALL get 401, not an IdP redirect
  (gc-api design, "Session expiry"). On `/rules/*` it SHALL set `X-Remote-User` too: the Rule
  Engine rate-limits its paid endpoints per that value and answers 401 without it
  (rule-engine-prod R8).

### Self-update on the VM
- R9. A systemd timer SHALL run `gc-update` every 5 minutes. WHEN the registry's `main` digests equal
  the running ones THE updater SHALL do nothing and log one line.
- R10. WHEN new `main` digests are found THE updater SHALL:
  1. pull all three images
  2. check that their revision labels agree (R4)
  3. dump the `gc` database
  4. record the current digests as the rollback point
  5. `docker compose up -d` the new images
  6. wait for all healthchecks
- R11. IF any service isn't healthy within 120 s of an update THEN THE updater SHALL redeploy the
  recorded previous digests, log the failed revision, and skip that revision on later runs until
  a newer one appears.
- R12. Because migrations are expand-only per release (gc-api R12), a rollback SHALL NOT restore the
  database dump automatically. Restoring a dump is a manual, documented step.
- R13. Only one updater SHALL run at a time (`flock`). An update interrupted by a reboot SHALL leave
  the stack either on the old digests or on the new ones, which the next run detects and
  finishes.

### Verification
- R14. Before moving the `main` tags, CI SHALL boot the composed stack with a throwaway MySQL and the
  dev proxy, seed gc-api, and check:
  - `/admin/` and `/` return the app HTML
  - `/api/v1.2/assignment-student/201` returns a non-empty array through the proxy
  - `/rules/healthz` returns 200 `{"ok": true}`, and `/rules/word-info?spelling=Kind` returns 200
    (the spaCy path only; no DeepL or Claude keys in CI)
  - `/rules/translate?text=Hallo` returns 200 `no_key` through the dev proxy, which sets
    `X-Remote-User`; gc-rules started with `RULES_ENV=production` and `CORS_ORIGINS=`
  - gc-api's and gc-rules' ports are unreachable from the host (R6)
- R15. THE updater's logic SHALL be tested with a stubbed `docker`: no-op, update, health
  failure → rollback, label mismatch → refuse, and an interrupted run → completed.

### Backups
- R16. A daily systemd timer SHALL `mysqldump --single-transaction` the `gc` database to
  `/var/backups/gc/`, keep 14 days, and log the size. Restore steps SHALL be in the runbook. UFIT's
  7-day VM backups are a second layer, not the only one.
- R17. Before cutover, the whole stack SHALL be usable from a tester's browser with a hosts-file
  entry pointing `grammarcruncher.languages.ufl.edu` at the VM, including Shibboleth login,
  without any change to public DNS. The runbook SHALL give the steps.

## What changes and what must not
- **New:** `deploy/` (Dockerfiles, nginx config, `compose.yml`, the dev proxy, env templates,
  `vm/gc-update.sh`, systemd units, the backup script, `README.md` as the runbook) and
  `.github/workflows/publish.yml`.
- **Unchanged:** application source in both apps.
- **The Rule Engine** is made production-ready by its own spec, `docs/specs/rule-engine-prod/`,
  which lands before D3. It now lives at `services/rule-engine/` and takes its settings, including
  CORS, from the environment.
- **`demo/` is not reused** (deleted on `ship/delete-demo`).
- **`bitbucket-pipelines.yml`** stays until cutover. Removing it is its own change after the VM
  serves production.

## Out of scope
- The Shibboleth SP, the IdP registration and the production proxy config (the other dev). This
  spec gives them the routing table and the header contract.
- ECS's images, its database schema and its deployment.
- Provisioning the VM, DNS, TLS certificates and firewall ACLs (production actions for Trevor; see
  design.md).
- Monitoring and alerting beyond logs and healthchecks.
- Deploying anything: agents build and test, Trevor deploys (WEB-RULES).
