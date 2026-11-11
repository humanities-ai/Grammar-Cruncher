# VM deploy: tasks

D3 to D7 are built before gc-api exists (D-4). The images and the smoke check need a working gc-api,
so CI proves them only after gc-api merges. Everything goes on one branch, `ship/vm-deploy`. Agents never deploy; Trevor runs the production actions in
design.md.

- [x] **D1. Updater with tests first** (R9 to R13, R15).
  - Write `deploy/vm/test/gc-update.test.js` first (stub `docker`, temp state dir): no-op, update,
    rollback, label mismatch, bad-revision skip, interrupted-run recovery, lock held.
  - Then write `gc-update.sh` and the systemd service and timer.
  - Wire the test into `EXTRA_FAST_CMD`.
  - Owns `deploy/vm/{gc-update.sh,gc-update.service,gc-update.timer,test/}`, `.kit/verify.env`.
  - Verify: `agent-verify fast`.
- [x] **D2. Backup** (R16).
  - Write `gc-backup.sh` (dump, 14-day retention), its timer, and a stubbed test (retention keeps
    exactly 14).
  - Owns `deploy/vm/{gc-backup.sh,gc-backup.service,gc-backup.timer}`,
    `deploy/vm/test/gc-backup.test.js`.
  - Verify: `agent-verify fast`.
- [ ] **D3. Images** (R2, R3, R5).
  - Write the three Dockerfiles and their `.dockerignore`s, and `deploy/nginx.conf`.
  - Write `deploy/check-bundle.sh`, the R3 grep, with a test against a fixture directory.
  - Owns `deploy/{web,api,rules}.Dockerfile*`, `deploy/nginx.conf`, `deploy/check-bundle.sh`.
  - `rules.Dockerfile` per design.md's table. It needs `ship/rule-engine-prod` merged. In the
    smoke run (D5), check the rule-engine-prod R13 container points as well:
    - it runs as non-root (`docker inspect` shows a `User`);
    - one process (`docker top` shows a single uvicorn);
    - no `.env` in the image (`docker run --rm --entrypoint sh <img> -c 'test ! -e .env'`);
    - with `RULES_ENV=production` and `CORS_ORIGINS` unset, the container exits non-zero.
  - Verify: `agent-verify fast` (the script test); the image builds are proven in D5's CI run.
- [ ] **D4. Compose and the dev proxy** (R6 to R8, R7a, R14).
  - Write `deploy/compose.yml`, `deploy/tdp-db/compose.yml`, `deploy/compose.dev-proxy.yml` with its `Caddyfile`, the
    `deploy/*.env.example` files, and `deploy/smoke.sh` (including the host-port-closed checks, and
    that the updater's compose project doesn't contain MySQL).
  - Owns those files.
  - Verify: run `docker compose config` cleanly in CI; the smoke check runs in D5.
- [ ] **D5. Publish workflow** (R1, R4, R14). Depends on D3 and D4.
  - Write `.github/workflows/publish.yml` (test → build → smoke → promote), with `ship/vm-deploy` in
    its push trigger so it can be proven on the branch (D-6), plus `workflow_dispatch`.
  - Owns `.github/workflows/publish.yml`.
  - Verify: plan.md's local test. The real proof: Trevor's push to `ship/vm-deploy` goes green through
    `smoke` once gc-api has merged. `promote` is gated to `main`, so it doesn't run on the branch.
- [ ] **D6. Runbook** (production actions).
  - Write `deploy/README.md`: VM bootstrap, `tdp-db` setup and upgrades, pre-cutover testing via a
    hosts file (R17), the cutover checklist, env files, GHCR login, timers, manual rollback and
    tag pinning, restoring a dump, the proxy routing table for the Shibboleth dev, and the
    hardening list.
  - Owns `deploy/README.md`.
  - Verify: `agent-verify diff`, with the "Needs attention" items listed first in the hand-off.
- [ ] **D7. Repo docs.**
  - Update AGENTS.md: layout (`deploy/`); Deploy section; the in-container `0.0.0.0` note; replace
    "never serve a production build locally" with the narrowed rule Trevor approved (D-7; exact text in
    plan.md): plain builds stay banned, and the `gc-web` image is the one exception.
  - Update the root README's "Deployment" section and the header comment in
    `bitbucket-pipelines.yml`.
  - Owns those three files.
  - Verify: `agent-verify fast`.
