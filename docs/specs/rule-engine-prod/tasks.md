# Rule Engine for production: tasks

One branch, `ship/rule-engine-prod`. It is independent of gc-api, and it must land before
vm-deploy D3 (the `gc-rules` image). The tasks are sequential: they all touch `main.py` or what it
becomes, so parallel worktrees would collide. Paths are under `services/rule-engine/` unless
stated otherwise.

**Before T0:** delete `demo/` in its own small change, as already planned. Its `docker-compose.yml`
and Dockerfiles point at `apps/student/rule-engine`, so the move would break it. If that change
hasn't happened when T0 starts, stop and ask rather than editing `demo/`.

- [ ] **T0. Move to `services/rule-engine/`** (R0).
  - Commit 1: `git mv apps/student/rule-engine services/rule-engine`, with nothing else in the commit.
  - Commit 2: update every reference in design.md's table: `scripts/dev.sh`, `.gitignore`,
    `.kit/verify.env` (`RISK_PATHS`), the `mise.toml` comment, AGENTS.md, README.md, REVIEW.md,
    `apps/admin/mock-backend/README.md`, and both apps' README.md and ARCHITECTURE.md. Move the
    runbook text into `services/rule-engine/README.md`, and leave one line and a link in each app's
    docs.
  - Owns everything listed above.
  - Verify: `git log --follow services/rule-engine/main.py` shows the history from before the move;
    `git grep -n "apps/student/rule-engine"` hits only `docs/specs/` (historical records);
    `agent-verify fast`. Rebuild the venv at the new path (T1's install command), then check that
    `scripts/dev.sh start rules` and `scripts/dev.sh status` report it healthy.
- [ ] **T1. Lock, test harness, CI** (R0, R1, R16).
  - Write `requirements.in` from today's `requirements.txt`, and compile `requirements.txt` and
    `requirements-dev.txt` with hashes.
  - Add `pyproject.toml` (pytest config and the `model` marker) and one trivial unit test.
  - Make agent-verify's own Python step find it: `.venv/`, and a `pyproject.toml` it accepts
    (decision 6). Don't add it to `EXTRA_FAST_CMD`. Make today's code ruff-clean by catching named
    errors (decision 7), and pin that change with tests.
  - Add `.github/workflows/rules.yml`: path filter `services/rule-engine/**` and the workflow file;
    install with hashes; unit tests (the model suite is added in T7).
  - Owns `requirements.in`, `requirements*.txt`, `pyproject.toml`, `tests/unit/test_smoke.py`,
    `.github/workflows/rules.yml`, `main.py` (the narrowed catches).
  - Verify: a fresh venv installs with `pip install --require-hashes -r requirements.txt`;
    `agent-verify fast` shows the pytest line. Trevor's push runs `rules.yml`, and agents don't push.
- [ ] **T2. Split for testability, no behaviour change** (R12, R15).
  - Write the R15 shape tests first, against today's code, through `TestClient` with an injected
    fake `nlp`, plus the conjugation-helper tests.
  - Then split into `rules/` per design.md: lifespan loading, shared clients, `main.py` as the
    shim. The tests must still pass unchanged.
  - Owns `main.py`, `rules/{app,grammar,wiktionary,upstreams}.py`, `tests/unit/test_{shapes,grammar}.py`.
  - Verify: `agent-verify fast`; `scripts/dev.sh start rules` and `dev.sh status` still work.
- [ ] **T3. Settings, healthz, CORS, docs, startup refusal** (R2, R3, R4, R10, R13, R14).
  - Write the tests first.
  - Then write `rules/settings.py` and `/healthz`, and update `.env.example` with the new vars.
    Switch `dev.sh`'s health probe to `/healthz`.
  - Owns `rules/settings.py`, `rules/app.py` (routes and middleware), `.env.example`,
    `tests/unit/test_settings.py`, `scripts/dev.sh` (the probe).
  - Verify: `agent-verify fast`.
- [ ] **T4. Inputs, errors, logging** (R5, R6, R7).
  - Write the tests first: an upstream stub that fails the test if called, a check that exception
    text never reaches a body, and a caplog scan for the query text.
  - Then add `max_length` validation and the fixed error codes. Turn off the access log through the
    start command (`--no-access-log`) and add the JSON failure logger.
  - Owns `rules/upstreams.py`, `rules/app.py` (validation), `tests/unit/test_{limits,errors,logging}.py`,
    `scripts/dev.sh` (the start command).
  - Verify: `agent-verify fast`.
- [ ] **T5. Rate limit and Wiktionary cache** (R8, R9).
  - Write the tests first, including the per-window property test (`hypothesis`, in
    `requirements-dev.in`).
  - Owns `rules/ratelimit.py`, `rules/wiktionary.py`, `tests/unit/test_{ratelimit,wiktionary}.py`.
  - Verify: `agent-verify fast`.
- [ ] **T6. Structured outputs for `/examples`** (R11).
  - First confirm that the pinned SDK supports `output_config.format`, from its docs or changelog.
    If it doesn't, bump `anthropic` within 1.x in the lock and note it.
  - Then write the tests: ok, refusal, `max_tokens`, schema mismatch, and the SDK raising. Then
    the code. No live API call. The model stays `claude-haiku-4-5-20251001`; the Haiku 5.5 switch
    is the follow-up.
  - Owns `rules/upstreams.py` (examples), `tests/unit/test_examples.py`, `requirements*.txt`.
  - Verify: `agent-verify fast`.
- [ ] **T7. Model-loaded suite** (R2, R15 property).
  - Write `tests/model/`: the `/healthz` lifecycle, real tokens, and a generated-string property
    that never returns a 500. Add `pytest -m model` to `rules.yml`.
  - Owns `tests/model/`, `.github/workflows/rules.yml`.
  - Verify: `./.venv/bin/pytest -m model` (about 7 s, 650 MB; run it with `dev.sh stop rules` first
    on a small box).
- [ ] **T8. Docs.**
  - Update `services/rule-engine/README.md` (env vars, tests, endpoint table) and AGENTS.md's
    "Testing" (the Rule Engine has tests now, and their count) and "Data and environments" (the new
    env vars).
  - In vm-deploy: the new path in `deploy/rules.Dockerfile`'s build context, the `/rules/*` line in
    the routing table getting `X-Remote-User`, and its "What changes" line.
  - Owns those files.
  - Verify: `agent-verify fast`, then `agent-verify diff`.
