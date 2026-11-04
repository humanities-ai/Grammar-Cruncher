# Rule Engine for production: plan

Spec: `requirements.md`, `design.md`, `tasks.md` in this directory (approved by Trevor 2026-11-04;
decisions 6 and 7 and R6's revision come from plan review the same day).
Integration branch: `ship/rule-engine-prod`, stacked on `ship/delete-demo` (`demo/` is already gone,
commit `e64c622`, so tasks.md's "Before T0" precondition holds). agent-verify's base is
`feature-gc-2.0-ui`, so `agent-verify diff` on this branch also reports ship/delete-demo's changes.

`agent-verify paths`: JS packages `apps/admin`, `apps/student`, `e2e`. Neither app imports the other,
and nothing imports the Rule Engine (`apps/student/rule-engine`, reported as "Python code agent-verify
does NOT check (no pyproject.toml)"). The tools are all OK, apart from docker, which is broken in the
sandbox, so no task builds an image (that's vm-deploy D3).

The DAG is **linear**. Every task touches `main.py` or the `rules/` package it turns into, plus
`scripts/dev.sh` and the test harness, so no two tasks can run at the same time without sharing
files. Tasks with dotted ids (`T1.1`–`T1.3`, `Tn.1`/`Tn.2`) run in **one worktree on one branch**
and merge to the integration branch as **one unit** after the last one, so nothing downstream ever
sees a red `fast`.

## Open questions

**None blocking.** Trevor answered all of them on 2026-11-04. This is what each answer means for the
plan:

- **OQ1 (venv, fast wiring): resolved, decision 6.**
  - The venv is `services/rule-engine/.venv/`. pyproject.toml has a minimal `[project]` table (no
    dependencies) and `[tool.uv] managed = false`. With that, agent-verify's own Python step
    (`uv run --directory services/rule-engine` running ruff and `pytest -q -m "not e2e"`) uses it
    and never writes `uv.lock`. Verified in scratch with uv 0.12.23.
  - **`EXTRA_FAST_CMD` stays `npm run test:mock -w gc-admin`**, and no task edits `.kit/verify.env`
    except T0's `RISK_PATHS`. tasks.md's T1 "Owns" line still lists `.kit/verify.env`. That's
    stale; the plan follows decision 6.
  - `tests/conftest.py` skips `model` tests unless the `-m` expression names `model`. The kit
    passes `-m "not e2e"`, which would otherwise select them.
- **OQ2 (ruff): resolved, decision 7 and R6.** No `noqa` anywhere. Handlers catch the named
  failures listed in "Interfaces", and anything else becomes FastAPI's generic 500. ruff starts
  linting the moment pyproject.toml exists, so the narrowing and the tests that pin it are part of
  the **T1 merge unit** (T1.2 tests, T1.3 code). R6's fixed codes still land in T4.
- **OQ3 (model suite): resolved.** It runs in `rules.yml` (T7) and by hand
  (`./.venv/bin/pytest -m model`). The kit has no full-only Python hook.
- **OQ4 (vm-deploy untracked): resolved.** T8's vm-deploy edits are **lead-only**, made in the main
  checkout, because `docs/specs/vm-deploy/` isn't committed and so isn't in task worktrees.
- **OQ5, OQ6, OQ9: the readings are accepted as written:**
  - **OQ5.** R1's image-parity clause, R2's `HEALTHCHECK` and R13's container clauses are proved in
    vm-deploy D3. Here, T1.1's plain-pip parity check and T3's settings tests are the proxies, and
    T8 writes the rest into D3.
  - **OQ6.1.** The 401 for a missing identity header is production-only. Tests pin only its
    status.
  - **OQ6.2.** An unset `CORS_ORIGINS` in production refuses to start. T8 adds an explicit
    `CORS_ORIGINS=` to vm-deploy's `rules.env`.
  - **OQ6.3.** An unknown `RULES_ENV` refuses to start.
  - **OQ6.4.** Wiktionary "fetched but no template" results are cached; transport, status and JSON
    failures are not.
  - **OQ6.5.** A 422 doesn't count toward the rate limit.
  - **OQ9.** If `claude-haiku-4-5-20251001` or the pinned SDK doesn't support
    `output_config.format`, T6 **stops and asks**: switching the model is out of scope. If the
    schema's `minItems`/`maxItems` aren't accepted, the count is enforced server-side.
- **OQ7: out of scope, noted.** `scripts/ci.sh` says it runs "exactly what CI runs", and it won't
  include `rules.yml`'s checks.
- **OQ8: noted.** T0 runs in a task worktree, never the main checkout, because `git mv` of a
  directory carries its untracked files along. After merging, Trevor moves his untracked
  `apps/student/rule-engine/.env` to `services/rule-engine/.env` and removes the old directory
  (`__pycache__/`, `.claude/`). Agents never read or move a `.env`. The production actions from
  design.md (rotate the keys into `/etc/gc/rules.env`, set spend limits, tell the Shibboleth dev
  that `/rules/*` needs `X-Remote-User`) are Trevor's.

## Rules for every task

**The worktree venv (from T1.1 on).** Every worktree on this branch needs one, because everything
under `services/rule-engine/` differs from the base, so agent-verify's Python step always runs. Each
worktree builds its own venv. It's gitignored and never shared:
```bash
cd <worktree>/services/rule-engine
uv venv .venv --python "$HOME/.local/share/mise/installs/python/3.12.14/bin/python3"
uv pip install --python .venv/bin/python --require-hashes -r requirements.txt -r requirements-dev.txt
```
- **Network:** this needs `pypi.org`, `files.pythonhosted.org`, `github.com` and the model wheel's
  release-asset redirect (`objects.githubusercontent.com`, `release-assets.githubusercontent.com`).
  Declare them in `allowed_domains`. The uv cache (`~/.cache/uv`) is sandbox-writable, so installs
  after the first are mostly hardlinks.
- Pass `--python` explicitly so uv never downloads its own interpreter. Never use
  `/usr/bin/python3`: it has no pip.
- Checkouts that don't touch the Rule Engine never need this venv (decision 6).

**The reference venv.** `/home/trevorgross/workspace/tdp/gc-student/rule-engine/venv` is the old
clone's working venv, with today's versions: fastapi 0.141.1, starlette 1.6.0, uvicorn 0.52.4,
spacy 3.8.16, thinc 8.3.13, numpy 2.5.2, pydantic 2.13.5, anthropic 1.3.0, httpx 0.28.1,
python-dotenv 1.2.3, german-nouns 1.2.5, de_core_news_md 3.8.0. It's **read-only**:
`uv pip freeze --python …/venv/bin/python` and reading its site-packages are fine. Never install
into it, uninstall from it, or run anything that writes to it.

**Secrets and denied strings.**
- Never read any `.env`. The sandbox masks them anyway.
- Tests must not depend on a `.env`. T1.1's `tests/conftest.py` stubs `dotenv.load_dotenv` and
  clears every Rule Engine variable for every test.
- Never write the old demo keys file's name (`keys` + `.env`, as one word) in a shell command:
  `.kit/deny-commands` blocks it.
- Never write `--host 0.0.0.0` in a shell command. It's denied, and dev binds 127.0.0.1. Edit docs
  that mention it with the Edit tool, not `sed`.

**No real upstream calls.** No test reaches DeepL, Anthropic or Wiktionary. T1.1 adds an autouse
socket guard that fails any AF_INET/AF_INET6 connect. Upstreams are stubbed with
`httpx.MockTransport` and a fake Anthropic client. No task makes a live API call.

**The dev.sh checks.** Port 8000 may be in use by Trevor's dev stack from the main checkout. Check
with `ss -ltn 'sport = :8000'` first. If it's taken, don't stop it: skip the check and say so.
Always finish with `scripts/dev.sh stop rules`. A model load takes about 6.2 s and 650 MB RSS (the
box has 8 GB). Never run it beside a production build.

**ruff.** agent-verify runs `ruff check .` in `services/rule-engine` with ruff 0.16.10 (on PATH,
not in the lock). **No `noqa`, no per-file ignores and no `[tool.ruff]` rule changes** (decision 7).
New code and tests must be clean. Every task's verify includes
`git grep -n noqa -- services/rule-engine` printing nothing.

**Commits.** Plain `git commit` with hooks on (gitleaks, `.githooks/pre-commit`). If gitleaks flags
the hash lock, stop and report. Never bypass it (`.claude/rules/worktrees.md`). Work only in the
worktree you were given.

**Test-writer tasks (`T1.2`, `Tn.1`)** own only files under `services/rule-engine/tests/`. Their
verify:
- The new tests fail **for the stated reason**: an `ImportError`/`AttributeError` for the
  not-yet-written symbol named in "Interfaces", or an assertion on the new behaviour. Never a
  fixture error.
- The rest of the suite still passes (`./.venv/bin/pytest -q --deselect …` or `--ignore` on the new
  files).
- `ruff check tests` is clean.

`agent-verify fast` is expected to be red only on the new tests. Paste its summary line and say so.
A later test-writer may tighten an earlier test where its requirement changes a value (T4.1 turning
T1.2's error strings into fixed codes). Never loosen one.

**Implementer tasks** don't edit test files. If a test is wrong, stop and report: the test-writer
fixes it. An implementer who needs a different signature than "Interfaces" stops and reports.

**Line budget.** About 200 hand-written lines per task. The compiled locks (`requirements*.txt`)
are generated and don't count. T2.3 is a mechanical move of about 300 lines. Review it with
`git diff --color-moved`.

**No e2e task.** Neither app's source changes, no user journey changes, and the browser suite never
starts the Rule Engine. The model suite (T7) pins the response shapes the apps read (R15), and the
`dev.sh start rules` checks (T1.3, T2.3, T3.2, T4.2) are the runtime smoke tests.

## Interfaces (pinned so tests and code agree)

```
services/rule-engine/
  main.py            load_dotenv(override=False); app = create_app()        (T2.3; only place .env is read)
  rules/__init__.py
  rules/app.py       create_app(), lifespan, routes, /healthz, limiter dependency    T2.3 → T3.2, T4.2, T5.2
  rules/settings.py  Settings, SettingsError                                         T3.2
  rules/grammar.py   POS_LABELS, analyse_token, noun_paradigm, _present_plural, _past_forms   T2.3
  rules/wiktionary.py parse_conjugation, user_agent, WiktionaryCache, fetch_verb      T2.3 → T4.2, T5.2
  rules/upstreams.py translate, examples, log_upstream_failure, *_FAILURES tuples    T2.3 → T4.2, T6.2
  rules/ratelimit.py FixedWindowLimiter                                              T5.2
```

**Upstream failure handling (R6, decision 7; introduced in `main.py` by T1.3, moved by T2.3).**
- Two named failure tuples:
  ```python
  HTTP_FAILURES   = (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError)       # DeepL, Wiktionary
  CLAUDE_FAILURES = (anthropic.APIError, ValueError, KeyError, IndexError, TypeError)    # /examples
  ```
  - `httpx.HTTPError` covers transport errors, and status errors once the handler calls
    `r.raise_for_status()`.
  - `ValueError` covers `json.JSONDecodeError`, which is what `r.json()` and `json.loads` raise.
  - `KeyError`, `IndexError` and `TypeError` cover upstream bodies of the wrong shape.
  - In anthropic 1.3.0, `APIError` is the base of `APIStatusError`, `APIConnectionError`,
    `APITimeoutError` and `APIResponseValidationError` (read from the reference venv's
    `_exceptions.py`).
- Each handler catches only its tuple and returns its degraded shape. Until T4 that's today's
  shape; from T4 on, the fixed code. Anything else propagates to FastAPI's generic 500 (plain
  `Internal Server Error`, with no exception text).
- Two traps:
  - `next(iter(pages.values()))` raises `StopIteration`, which a coroutine turns into a
    `RuntimeError` (a 500). Use a default (`next(…, None)`) and treat "no page" as a shape failure.
  - `message.content[0].text` raises `AttributeError` on a non-text block. Check the block's
    `type` instead of catching it.
- Both checks are explicit code, not wider catches.

**Signatures.**
- `create_app(settings: Settings | None = None, *, nlp=None, nouns=None, http=None, claude=None,
  limiter=None) -> FastAPI`. T2.3 adds `nlp`/`nouns`/`http`/`claude`, T3.2 adds `settings`
  (default `Settings.from_env(os.environ)`), T5.2 adds `limiter`. Injected objects are used as they
  are. Anything not injected is created in the lifespan and closed at shutdown (R12). The lifespan
  calls `spacy.load("de_core_news_md")`, `german_nouns.lookup.Nouns()`,
  `httpx.AsyncClient(timeout=8.0)` and, only when a key is set, `anthropic.AsyncAnthropic(api_key=…)`.
  It calls them **through the module attribute** (`spacy.load`, not `from spacy import load`) so
  T1.2's monkeypatch seams keep working. `app.state.ready` is `True` only after loading (R2).
- `Settings`: a frozen dataclass with these fields: `rules_env`, `cors_origins: tuple[str, ...]`,
  `anthropic_model`, `deepl_api_key`, `anthropic_api_key`, `max_spelling_len`, `max_text_len`,
  `rate_limit_per_min`, `identity_header`, `wikimedia_contact`. It also has a `production`
  property. `Settings.from_env(env: Mapping[str, str]) -> Settings` raises
  `SettingsError(ValueError)` for R14, an unknown `RULES_ENV` and non-integer limits. It never
  reads files.
- `parse_conjugation(wikitext: str, lemma: str) -> dict` is pure. `user_agent(contact: str) -> str`
  returns `GrammarCruncher/1.0 (https://grammarcruncher.languages.ufl.edu; {contact}) httpx`.
  `fetch_verb(lemma, *, http, contact, cache) -> dict`. `WiktionaryCache(maxsize=4096)`.
- `translate(text, *, http, api_key) -> dict` and `examples(text, *, claude, model) -> dict` are
  async.
- `log_upstream_failure(endpoint: str, upstream: str, exc: BaseException) -> None` writes one record
  to logger `rules.upstream`. Its message is a JSON object with exactly the keys `time`, `endpoint`,
  `upstream` and `error` (`type(exc).__name__`). It never writes the exception text or the request.
- `FixedWindowLimiter(limit: int, window_s: float = 60.0, clock=time.monotonic)` has
  `.allow(identity: str) -> bool`. It keeps only the current window's counters.

## Tasks

| id | goal | reqs | deps | risk |
|---|---|---|---|---|
| T0 | Move to `services/rule-engine/`, repoint every reference | R0 | none | medium |
| T1.1 | Hash lock, `.venv`, pyproject, pytest harness, CI | R0, R1, R16 | T0 | high |
| T1.2 | Tests: named upstream failures (and the 500 for anything else), with the main.py seam | R6, R15, R16 | T1.1 | low |
| T1.3 | Narrow today's catches to named failures; ruff-clean `main.py` | R6, R15 | T1.2 | medium |
| T2.1 | Tests: R15 success and `no_key` shapes against today's code | R15, R16 | T1.3 | low |
| T2.2 | Tests: conjugation helpers and import-time loading | R12, R16 | T2.1 | low |
| T2.3 | Split into `rules/`, with lifespan and shared clients | R12, R15 | T2.2 | medium |
| T3.1 | Tests: settings, healthz, CORS, docs off, R14 | R2–R4, R10, R13, R14 | T2.3 | low |
| T3.2 | Implement settings, healthz, CORS, docs, refusal | R2–R4, R10, R13, R14 | T3.1 | high |
| T4.1 | Tests: input limits, fixed error codes, logging | R5–R7 | T3.2 | low |
| T4.2 | Implement limits, fixed error codes, failure log | R5–R7 | T4.1 | medium |
| T5.1 | Tests: rate limit (with property) and Wiktionary cache | R8, R9 | T4.2 | low |
| T5.2 | Implement the rate limit and Wiktionary cache | R8, R9 | T5.1 | high |
| T6.1 | Tests: structured outputs for `/examples` | R11 | T5.2 | low |
| T6.2 | Implement structured outputs | R11 | T6.1 | medium |
| T7 | Model-loaded suite and its CI step | R2, R5, R15, R16 | T6.2 | low |
| T8 | Docs (vm-deploy part lead-only) | R0 (docs) | T7 | low |

Merge units: T1 (T1.1–T1.3), T2 (T2.1–T2.3), and T3–T6 as pairs. T0, T7 and T8 merge on their own.

Paths below are relative to the repo root. `RE` means `services/rule-engine`.

### T0. Move to `services/rule-engine/`
- **Goal:** the Rule Engine lives in `services/rule-engine/` with its history intact, and nothing
  in the repo points at the old path.
- **Reqs:** R0.
- **Runs in a task worktree, never the main checkout (OQ8).**
- **Owns:**
  - **Commit 1, alone:** `git mv apps/student/rule-engine services/rule-engine`. That's exactly
    three renames (`.env.example`, `main.py`, `requirements.txt`) and nothing else.
  - **Commit 2:**
    - `scripts/dev.sh`: add a `RULES="$ROOT/services/rule-engine"` variable, check and run
      `$RULES/.venv/bin/uvicorn`, and point the "venv missing" hint at
      `services/rule-engine/README.md`.
    - `.gitignore`: replace the two old lines with
      `/services/rule-engine/{.venv/, **/__pycache__/, .pytest_cache/, .ruff_cache/, .hypothesis/}`.
      `.hypothesis/` isn't in design.md's table, but hypothesis (T1.1's dev lock) writes that
      directory into the cwd.
    - `.kit/verify.env`: **only** `RISK_PATHS`, where `^apps/student/rule-engine/` becomes
      `^services/rule-engine/`. `EXTRA_FAST_CMD` is untouched.
    - The `mise.toml` comment.
    - `AGENTS.md`: the Layout table gets a `services/rule-engine` row and the `apps/student` row
      loses "Also `rule-engine/`". Update the commands block (`.venv`), the Rule Engine paragraph
      and "Data and environments".
    - `README.md`, `REVIEW.md` (item 7's path), `apps/admin/mock-backend/README.md`.
    - `apps/admin/README.md`, `apps/admin/ARCHITECTURE.md`, `apps/student/README.md`,
      `apps/student/ARCHITECTURE.md`: each keeps one line plus a link.
    - New `services/rule-engine/README.md`: the runbook moved out of those four docs (`.venv`, run,
      keys via `.env.example`, CORS note, the endpoint table). T1.1 adds the install-from-lock
      commands.
  - **Don't touch:** `docs/specs/**` (historical records) or `getReducer.test.js` ("rule-engine
    slots" is a name, not a path).
- **Deps:** none (`test ! -e demo` must hold).
- **Verify:**
  - `git show --stat HEAD~1`: only the three `R100` renames.
  - `git log --follow --oneline services/rule-engine/main.py`: shows commits from before the move.
  - `git ls-files apps/student/rule-engine`: empty.
  - `git grep -nE "apps/student/rule-engine|student/rule-engine" -- ':!docs/specs'`: empty.
  - `git grep -n "rule-engine" .github/`: empty. `student.yml`'s `apps/student/**` filter no longer
    covers the Rule Engine.
  - `git diff HEAD~1 -- .kit/verify.env` changes only the `RISK_PATHS` line.
  - `bash -n scripts/dev.sh`.
  - `scripts/dev.sh start rules`: prints the venv-missing hint naming
    `services/rule-engine/README.md` (there's no venv yet, which proves the new path resolves).
    T1.3 does the "healthy" check once the lock exists.
  - `agent-verify fast`: green. It warns that `services/rule-engine` has Python code but no
    pyproject.toml, which is expected until T1.1. ruff doesn't run yet.
- **Risk:** medium. Kit config (`RISK_PATHS`), `dev.sh`, about 12 docs. The history-preserving
  commit is easy to spoil by mixing edits into it.

### T1.1. Lock, `.venv`, pyproject, harness, CI
- **Goal:** the Rule Engine installs from a hash-checked lock, and agent-verify's own Python step
  finds and runs it.
- **Reqs:** R0 (its own CI), R1, R16.
- **Owns:**
  - `RE/requirements.in`: fastapi, uvicorn, spacy, httpx, anthropic, python-dotenv, german-nouns,
    and
    `de-core-news-md @ https://github.com/explosion/spacy-models/releases/download/de_core_news_md-3.8.0/de_core_news_md-3.8.0-py3-none-any.whl#sha256=b903f59220f1e76dd672acdaa7fa454d6703fe056c5ccd6457820e70874116d0`.
  - `RE/requirements.txt`, the compiled lock:
    - Compile with `uv pip compile requirements.in --generate-hashes --universal --python-version 3.12`.
      If `--universal` won't resolve, use `--python-platform x86_64-manylinux_2_28` and say so.
    - Constrain it with `-c` against the reference venv's freeze (`uv pip freeze`, model line
      removed, written to `$TMPDIR`), so the lock reproduces the audited versions. Report any pin
      that can't be held.
    - Pass `--custom-compile-command` so the header doesn't embed a scratch path. `grep -n tmp
      requirements*.txt` must be empty.
  - `RE/requirements-dev.in` (`-c requirements.txt`, pytest, pytest-asyncio, hypothesis) and the
    compiled `RE/requirements-dev.txt` with hashes. hypothesis lands here, not in T5, so the lock
    is only reopened if T6 needs it.
  - `RE/pyproject.toml`:
    - `[project]`: name, version, `requires-python = "==3.12.*"`, no dependencies, and a comment
      that the lock is `requirements.txt`.
    - `[tool.uv] managed = false`.
    - `[tool.pytest.ini_options]`: `testpaths = ["tests"]`, `pythonpath = ["."]`,
      `markers = ["model: loads de_core_news_md"]`, `--strict-markers`, `asyncio_mode = "auto"`.
    - No `[tool.ruff]` section.
  - `RE/tests/conftest.py`:
    - Skip `model` items unless the `-m` expression names `model`.
    - Autouse env isolation: `monkeypatch.delenv` for every Rule Engine variable, and stub
      `dotenv.load_dotenv`.
    - Autouse socket guard: inet connects raise.
  - `RE/tests/unit/test_smoke.py`: tests that the guard and the stub work.
  - `.github/workflows/rules.yml`:
    - Runs on push to main/master/feature-gc-2.0-ui and on PR, with paths
      `services/rule-engine/**`, `.github/workflows/rules.yml` and `mise.toml`, plus
      `workflow_dispatch`. Use the same concurrency block as the other workflows.
    - Takes Python **from `mise.toml`** (for example `jdx/mise-action` installing only python).
      Don't hard-code a second copy of the version.
    - `python -m venv .venv` then `.venv/bin/pip install --require-hashes -r requirements.txt -r requirements-dev.txt`.
    - `pytest -m "not model"`. T7 adds the model step.
  - `RE/README.md`: the install commands from "The worktree venv".
  - **Doesn't touch** `.kit/verify.env` (decision 6) or `main.py` (T1.3).
- **Deps:** T0.
- **Verify** (network hosts as in "The worktree venv"):
  - Build `.venv` as in "The worktree venv".
  - **Plain-pip parity (the image's install path):**
    `PIP_CACHE_DIR=$TMPDIR/pip-cache "$HOME/.local/share/mise/installs/python/3.12.14/bin/python3" -m venv $TMPDIR/pipcheck && $TMPDIR/pipcheck/bin/pip install --require-hashes -r requirements.txt -r requirements-dev.txt`.
    Then `diff <($TMPDIR/pipcheck/bin/pip freeze) <(uv pip freeze --python .venv/bin/python)`
    should show no differences, and `$TMPDIR/pipcheck/bin/python -c "import spacy; spacy.load('de_core_news_md')"`
    should succeed. Delete `$TMPDIR/pipcheck` afterwards.
  - `cd services/rule-engine && ./.venv/bin/pytest -q`: the smoke test passes.
  - `agent-verify fast` shows the `pytest (py:services/rule-engine)` step green, with test results.
    The `ruff (py:services/rule-engine)` step is **expected red**, on exactly today's 7 `main.py`
    findings (`I001` ×2, `FURB188`, `BLE001` ×3, `S110`). T1.3 clears them, and the unit doesn't
    merge before then.
  - `git status --short --ignored services/rule-engine`: no `uv.lock` and no unignored files.
  - `node -e "require('./apps/admin/node_modules/js-yaml').load(require('fs').readFileSync('.github/workflows/rules.yml','utf8'))"`.
    `rules.yml` itself only proves out on Trevor's push. Agents don't push.
- **Risk:** high. A supply-chain lock (every transitive pin, with hashes), and a new CI workflow.

### T1.2. Tests: named upstream failures
- **Goal:** pin which failures degrade and which give a 500, against today's `main.py`, before the
  catches are narrowed.
- **Reqs:** R6 (named catches, the generic 500), R15 (degraded shapes kept), R16.
- **Owns:** `RE/tests/unit/conftest.py` and `RE/tests/unit/test_upstream_failures.py`.
  - **The seam**, which later test-writers reuse:
    - Monkeypatch `spacy.load` to return a fake `nlp` whose tokens have `text`, `lemma_`, `pos_`
      and `morph.get`. Any other call raises.
    - Monkeypatch `german_nouns.lookup.Nouns` with a fake table.
    - Monkeypatch `httpx.AsyncClient` with a subclass that injects `httpx.MockTransport` and
      records requests.
    - Monkeypatch `anthropic.AsyncAnthropic` with a fake whose `messages.create` is async.
    - Set fake keys per test with `monkeypatch.setenv`.
    - Drop `main` and `rules*` from `sys.modules`, import `main`, and use
      `with TestClient(main.app, raise_server_exceptions=False)`.
    - This imports the spaCy *package* but never loads the model.
  - **Named failures keep today's degraded shape:**
    - `/translate`: transport (`httpx.ConnectError`), a status error (403/456/503), a non-JSON
      body, and body shapes (no `translations`, empty list, `translations: null`). Each gives
      `{translation: None, error: <str>}`. Assert the type only; T4.1 pins the fixed code.
    - `/paradigm`, verb path (Wiktionary): transport, 403/429/503, non-JSON, missing
      `query`/`pages`/`revisions`, and an empty `pages`. Each gives
      `{error: "wiktionary_unavailable"}`.
    - `/examples`: the SDK's `APIConnectionError` and `APIStatusError` (built from the SDK's real
      classes and an `httpx.Request`/`Response`), non-JSON text, JSON that isn't a list, and a
      non-text first content block. Each gives `{examples: [], query}`, with `error` optional and,
      if present, a str.
  - **Anything else is a 500:** the transport or the fake SDK raising `RuntimeError("<sentinel>")`
    gives status 500, and the sentinel appears nowhere in the body.
- **Deps:** T1.1.
- **Verify:**
  - Against today's `main.py`, the named-failure tests pass, **except** the empty-`pages` and
    non-text-block cases, which may fail. That's acceptable if today degrades them for the wrong
    reason; note which.
  - The 500 tests fail: today catches everything.
  - `ruff check tests` is clean.
- **Risk:** low (tests only). The seam is load-bearing for T2.1–T2.3.

### T1.3. Narrow today's catches; ruff-clean `main.py`
- **Goal:** today's handlers catch only named failures, so `main.py` is ruff-clean with no
  suppressions.
- **Reqs:** R6, R15.
- **Owns:** `RE/main.py`.
  - Apply `ruff check --fix`'s safe fixes (`I001`, `FURB188`).
  - Add `HTTP_FAILURES` and `CLAUDE_FAILURES` exactly as in "Interfaces".
  - Add `r.raise_for_status()` in the Wiktionary and DeepL calls.
  - Replace `/examples`' `except Exception: pass` with a narrowed catch and an explicit "not a list
    or wrong block type" degraded return.
  - Guard `next(…, None)` on the Wiktionary pages.
  - Keep today's degraded shapes, including `/translate`'s `error` string (now the
    `HTTPStatusError` text for status failures; T4 replaces it with a fixed code).
  - No `noqa`. Make no other change.
- **Deps:** T1.2.
- **Verify:**
  - `cd services/rule-engine && ruff check .` is clean, and `git grep -n noqa -- services/rule-engine`
    is empty.
  - `./.venv/bin/pytest -q` all pass.
  - `agent-verify fast` is green, with the `ruff` and `pytest (py:services/rule-engine)` steps both
    passing.
  - With port 8000 free: `scripts/dev.sh start rules && scripts/dev.sh status` shows it healthy
    (R0's "`dev.sh start rules` works from the new path"), then `scripts/dev.sh stop rules`.
  - **Then the lead merges the T1 unit.**
- **Risk:** medium. It changes error behaviour: unnamed failures become 500s instead of degrading.
  The apps already treat any non-2xx Rule Engine response as "no feedback" (design.md, endpoint
  contracts).

### T2.1. Tests: R15 shapes against today's code
- **Goal:** pin the success and `no_key` response keys both apps read, before anything moves.
- **Reqs:** R15, R16.
- **Owns:** `RE/tests/unit/test_shapes.py`. It may add fakes to `RE/tests/unit/conftest.py`
  without changing T1.2's seam.
  - `/word-info`: success, and 422 for no tokens.
  - `/paradigm`: noun, verb (from a **synthetic** wikitext fixture), unsupported, noun `{error:
    "not_found"}`.
  - `/translate`: ok and `no_key`.
  - `/examples`: ok and `no_key`.
  - Assert keys and types.
- **Deps:** T1.3.
- **Verify:** `./.venv/bin/pytest -q tests/unit` passes **against T1.3's `main.py`**
  (characterization). `agent-verify fast` is green.
- **Risk:** low.

### T2.2. Tests: conjugation helpers and import-time loading
- **Goal:** tests that are red until the split: pure helpers in `rules.grammar`, and an import of
  `main` that doesn't load the model.
- **Reqs:** R12, R16.
- **Owns:** `RE/tests/unit/test_grammar.py`.
  - `_present_plural`: regular, `-t`/`-d` stem, `-n` infinitive, `sein`.
  - `_past_forms`: `-e` ending, sibilant stems.
  - `analyse_token` label mapping with a fake token.
  - `noun_paradigm` with a fake table: genus mapping, a missing case gives `"—"`, `not_found`.
  - `import main` with T1.2's seams, where the `spacy.load` fake raises if called, must succeed:
    nothing loads at import time (audit #13).
- **Deps:** T2.1.
- **Verify:** `./.venv/bin/pytest -q tests/unit/test_grammar.py` fails with
  `ModuleNotFoundError: rules` and the import-time assertion. The rest pass. `ruff check tests` is
  clean.
- **Risk:** low.

### T2.3. Split into `rules/`, with lifespan and shared clients
- **Goal:** split `main.py` into the `rules/` package with no behaviour change, so logic can be
  imported without loading spaCy.
- **Reqs:** R12, R15.
- **Owns:** `RE/main.py` (now the shim) and `RE/rules/{__init__,app,grammar,wiktionary,upstreams}.py`.
  - The lifespan loads `nlp` and `Nouns` and opens one `httpx.AsyncClient` and, when a key is set,
    one `AsyncAnthropic`. It closes them at shutdown.
  - `wiktionary.fetch_verb` and `upstreams.*` take their client as a parameter. The `*_FAILURES`
    tuples move to `upstreams.py`.
  - Keep the CORS list, the model id and the error behaviour exactly as they are. T3/T4 change
    those.
- **Deps:** T2.2.
- **Verify:**
  - `./.venv/bin/pytest -q` all pass.
  - `git diff <T2.2 commit>..HEAD -- services/rule-engine/tests` is empty (tests unchanged).
  - `agent-verify fast` is green, and `git grep -n noqa -- services/rule-engine` is empty.
  - With port 8000 free: `scripts/dev.sh start rules && scripts/dev.sh status` shows it healthy,
    through the real lifespan. Then `scripts/dev.sh stop rules`.
- **Risk:** medium. It restructures the whole service. The API contract is guarded by T1.2 and
  T2.1.

### T3.1. Tests: settings, healthz, CORS, docs off, startup refusal
- **Goal:** red tests for the configuration requirements.
- **Reqs:** R2, R3, R4, R10, R13, R14.
- **Owns:** `RE/tests/unit/test_settings.py` and `RE/tests/unit/test_app_config.py`.
  - `Settings.from_env`: the defaults from design.md's table; `CORS_ORIGINS` parsing (commas,
    spaces, explicit empty); R14 refusal, including an unset `CORS_ORIGINS` in production (OQ6.2);
    unknown `RULES_ENV` (OQ6.3); bad ints; `ANTHROPIC_MODEL` default and override (R10). Keys come
    only from the mapping passed in (R13).
  - `create_app` raises `SettingsError` and logs a record naming `CORS_ORIGINS` (R14).
  - CORS: a dev origin is allowed; another origin isn't. A preflight with
    `Access-Control-Request-Method: POST` is rejected (GET only, R3).
  - `/docs`, `/redoc` and `/openapi.json` return 404 in production and 200 in dev (R4).
  - `/healthz`: 503 `{ok: false}` from an app that hasn't started (no lifespan). 200 `{ok: true}`
    after startup, with injected fakes. No outbound call: the transport stub fails if used (R2).
  - These tests use `create_app(Settings.from_env({...}), nlp=fake, …)`, not T1.2's seam.
- **Deps:** T2.3.
- **Verify:** the new files fail on `ImportError: rules.settings` and missing behaviour. The rest
  pass. `ruff check tests` is clean.
- **Risk:** low.

### T3.2. Settings, healthz, CORS, docs, startup refusal
- **Goal:** configuration comes from the environment, `/healthz` reports readiness, and production
  refuses an unsafe setup.
- **Reqs:** R2, R3, R4, R10, R13, R14.
- **Owns:**
  - `RE/rules/settings.py`.
  - `RE/rules/app.py`: settings plumbing, CORS from settings with `allow_methods=["GET"]`,
    `docs_url`/`redoc_url`/`openapi_url=None` in production, `/healthz`, and passing the model id
    to `examples`.
  - `RE/.env.example`: every new var with its dev default and a one-line comment. The keys stay
    empty placeholders.
  - `scripts/dev.sh`: the `rules` probe becomes `/healthz`.
- **Deps:** T3.1.
- **Verify:**
  - `./.venv/bin/pytest -q` and `agent-verify fast` are green.
  - From `RE`:
    `RULES_ENV=production CORS_ORIGINS=http://x ./.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8001`
    exits non-zero with the log line (R14).
  - With port 8000 free: `scripts/dev.sh start rules && scripts/dev.sh status` shows it healthy
    through `/healthz`, and `curl -s http://127.0.0.1:8000/healthz` returns `{"ok":true}`. Then
    stop it.
- **Risk:** high. CORS and security configuration, a new endpoint, and startup behaviour that
  production depends on (R14, R4).

### T4.1. Tests: input limits, fixed error codes, logging
- **Goal:** red tests for R5, R6's fixed codes, and R7.
- **Reqs:** R5, R6, R7.
- **Owns:** `RE/tests/unit/test_{limits,logging}.py` and `RE/tests/unit/test_upstream_failures.py`
  (tightened, never loosened).
  - **R5:** boundaries at 100/101 (`spelling`, both routes) and 300/301 (`text`, both routes). Use
    env-configured smaller limits. Over the limit gives 422, and every stub (nlp, transport,
    claude) fails the test if it's called.
  - **R6:** T1.2's named-failure cases now expect `translate_unavailable` and, on `/examples`,
    `examples_unavailable`. `wiktionary_unavailable` is unchanged. Every failure body is free of
    a sentinel placed in the exception message. The generic 500 cases stay as they are.
  - **R7:** caplog at DEBUG on the root logger, over success and failure paths for all four routes.
    A unique query sentinel appears in no record (message or args). Each named failure writes
    exactly one `rules.upstream` record whose JSON has exactly `time`, `endpoint`, `upstream`,
    `error`. Success writes none.
    - httpx logs every request URL at INFO, and the Wiktionary URL carries the lemma, so this test
      covers it.
    - The `uvicorn.access` logger is disabled after startup.
- **Deps:** T3.2.
- **Verify:** the new and tightened tests fail for the reasons above. The rest pass.
  `ruff check tests` is clean.
- **Risk:** low.

### T4.2. Limits, fixed error codes, failure log
- **Goal:** long inputs are rejected before any outbound call, upstream failures carry fixed codes,
  and logs hold no student text.
- **Reqs:** R5, R6, R7.
- **Owns:**
  - `RE/rules/app.py`: `Query(max_length=settings…)`; set the `httpx`/`httpcore` loggers to
    WARNING; disable `uvicorn.access` in the lifespan.
  - `RE/rules/upstreams.py`: `log_upstream_failure` in each named-failure branch, and the
    `translate_unavailable`/`examples_unavailable` codes.
  - `RE/rules/wiktionary.py`: failures are logged; the code stays `wiktionary_unavailable`.
  - `scripts/dev.sh`: the `rules` start command gains `--no-access-log`.
  - Disabling `uvicorn.access` in code goes beyond tasks.md, which names only the flag. It's there
    so an image CMD that forgets the flag still can't log query strings. Drop it if Trevor objects.
- **Deps:** T4.1.
- **Verify:**
  - `./.venv/bin/pytest -q` and `agent-verify fast` are green, and
    `git grep -n noqa -- services/rule-engine` is empty.
  - With port 8000 free: `scripts/dev.sh start rules`, then
    `curl -s 'http://127.0.0.1:8000/word-info?spelling=Zauberwortxyz' >/dev/null`, then
    `grep -c Zauberwortxyz .dev/logs/rules.log` prints `0`. Then stop it.
- **Risk:** medium. It changes the API contract (error bodies, new 422s) and the privacy of logs.

### T5.1. Tests: rate limit and Wiktionary cache
- **Goal:** red tests for R8 and R9.
- **Reqs:** R8, R9.
- **Owns:** `RE/tests/unit/test_ratelimit.py` and `RE/tests/unit/test_wiktionary.py`.
  - **R8:**
    - `FixedWindowLimiter` with a fake clock: allow up to the limit, then deny, then reset when the
      window rolls over. Old windows are pruned.
    - **Hypothesis property:** for any sequence of (identity, nondecreasing time) events, the
      number allowed per (identity, window) is at most the limit, and the first `min(n, limit)` in
      each window are allowed.
    - HTTP:
      - In production, `/translate` and `/examples` share one counter. Past the limit they return
        429 `{error: "rate_limited"}` with no upstream call.
      - A missing or empty identity header gives 401 (status only, OQ6.1).
      - A 422 doesn't count (OQ6.5).
      - In dev, there's no limit and no header is needed.
      - `/word-info` and `/paradigm` are never limited.
      - The header name comes from `IDENTITY_HEADER`.
  - **R9:**
    - `parse_conjugation` on synthetic wikitext: complete, missing template, incomplete.
    - A cache hit makes no second request.
    - Failures (ConnectError, 403, 429, 503, non-JSON) aren't cached; the next call fetches again.
    - No-template results are cached (OQ6.4).
    - LRU eviction with a small `maxsize`. The default `maxsize` is 4096.
    - The User-Agent carries `WIKIMEDIA_CONTACT`.
- **Deps:** T4.2.
- **Verify:** the new files fail on `ImportError: rules.ratelimit` and missing behaviour. The rest
  pass. `ruff check tests` is clean.
- **Risk:** low.

### T5.2. Rate limit and Wiktionary cache
- **Goal:** paid endpoints are capped per identity in production, and verb paradigms are cached.
- **Reqs:** R8, R9.
- **Owns:**
  - `RE/rules/ratelimit.py`.
  - `RE/rules/wiktionary.py`: `WiktionaryCache`, and the UA from settings.
  - `RE/rules/app.py`: a limiter dependency on `/translate` and `/examples` (production only); pass
    the contact and the cache to `fetch_verb`.
- **Deps:** T5.1.
- **Verify:**
  - `./.venv/bin/pytest -q` and `agent-verify fast` are green.
  - From `RE`, start
    `RULES_ENV=production CORS_ORIGINS= RATE_LIMIT_PER_MIN=2 ./.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8001`.
    There are no keys, so no upstream call. Three
    `curl -s -o /dev/null -w '%{http_code}\n' -H 'X-Remote-User: t1' 'http://127.0.0.1:8001/translate?text=Hallo'`
    print `200 200 429`, and the same request without the header prints `401`. Stop it.
- **Risk:** high. Identity-header handling (auth-adjacent; spoofing is prevented only by the proxy,
  vm-deploy R8) and the guard on paid calls.

### T6.1. Tests: structured outputs for `/examples`
- **Goal:** red tests for R11, built on the SDK's real types.
- **Reqs:** R11.
- **Owns:** `RE/tests/unit/test_examples.py`. Updating `/examples`' fakes in `test_shapes.py` and
  `test_upstream_failures.py` is allowed if the request or response handling changes shape. Never
  loosen them.
  - **Load the `claude-api` skill first.** Using it and the pinned SDK's own source in `.venv`,
    confirm `output_config` on `messages.create` (or `messages.parse`), the `stop_reason` values,
    and whether `claude-haiku-4-5-20251001` supports structured outputs (OQ9: stop and ask if not).
    Don't guess.
  - **Cases:**
    - The request carries `output_config.format` with the object schema
      `{examples: [{de, en}] ×3}`, `additionalProperties: false`, and the model from settings.
    - An ok response gives three `{de, en}`.
    - `stop_reason` `refusal` gives `examples_unavailable`, and so does `max_tokens`.
    - JSON that fails the schema (wrong count, extra key, not JSON) gives `examples_unavailable`.
    - The SDK raising an `anthropic.APIError` subclass gives `examples_unavailable` and one failure
      log.
    - With no key, `no_key` and no client.
  - Fakes are built from `anthropic.types` where possible.
- **Deps:** T5.2.
- **Verify:** the new tests fail on the request shape and the new failure modes. The rest pass.
  `ruff check tests` is clean.
- **Risk:** low.

### T6.2. Structured outputs for `/examples`
- **Goal:** `/examples` asks Claude for schema-bound JSON instead of stripping fences.
- **Reqs:** R11.
- **Owns:** `RE/rules/upstreams.py` (`examples`). Also `RE/requirements*.txt`, and
  `RE/requirements.in` only if a floor is needed, **only if** the pinned `anthropic` 1.3.0 lacks
  `output_config`. In that case bump it within 1.x (`uv pip compile --upgrade-package anthropic …`)
  and say so in the hand-off.
  - **Load the `claude-api` skill.**
  - Check `stop_reason` before reading content. Keep catching only `CLAUDE_FAILURES`.
  - The model stays `claude-haiku-4-5-20251001` through settings. The Haiku 5.5 switch is the
    follow-up.
  - No live call.
- **Deps:** T6.1.
- **Verify:**
  - `./.venv/bin/pytest -q` and `agent-verify fast` are green, and
    `git grep -n noqa -- services/rule-engine` is empty.
  - `./.venv/bin/python -c "import inspect, anthropic; print(inspect.signature(anthropic.AsyncAnthropic(api_key='x').messages.create))"`
    shows the parameter used.
  - If the lock changed: network hosts as above, and T1.1's plain-pip parity check again.
- **Risk:** medium. A paid-API integration and an SDK contract, and maybe a lock change.

### T7. Model-loaded suite
- **Goal:** pin R2, R5 and R15 against the real spaCy model.
- **Reqs:** R2, R5, R15 (property), R16.
- **Owns:**
  - `RE/tests/model/`, with a session-scoped app:
    `create_app(Settings.from_env({dev values}), http=<AsyncClient over MockTransport serving
    synthetic wikitext>)`. The real `nlp` and `Nouns` load once. The socket guard stays on: no
    Wiktionary.
  - **Cases:**
    - `/healthz` returns 503 on a second, unstarted app instance (it doesn't load the model), then
      200 `{ok: true}` on the started one.
    - `Kind`: NOUN, Neuter.
    - `spielt`: VERB, lemma `spielen`; the paradigm comes from the stub.
    - `Das Kind spielt`: three tokens with R15's keys.
    - 101 characters give 422.
    - **Hypothesis property** over strings of letters, umlauts, `ß`, punctuation and whitespace
      (including empty after strip), up to and beyond the limit: `/word-info` and `/paradigm`
      return 200 with the documented shape or a 422, never a 500. Bound `max_examples` and set
      `deadline=None`.
  - `.github/workflows/rules.yml`: add a `pytest -m model` step after the unit tests (OQ3).
- **Deps:** T6.2.
- **Verify:**
  - `cd services/rule-engine && ./.venv/bin/pytest -q -m model` passes (load ~7 s, ~650 MB; no
    production build running beside it).
  - `agent-verify fast` is green, and its pytest step log shows the model tests deselected.
  - The js-yaml parse of `rules.yml`, as in T1.1.
  - If the property finds a 500, stop and report. The fix becomes its own task (test-writer
    doesn't fix product code).
- **Risk:** low (tests and CI only), but it's the only check against the real model.

### T8. Docs
- **Goal:** the docs describe the Rule Engine as it now is, and vm-deploy points at it.
- **Reqs:** R0 (runbook), plus the vm-deploy hand-off for R1, R2, R7, R13 and R14.
- **Owns (task worktree):**
  - `RE/README.md`: the env-var table; tests (unit and model, commands, counts, and that
    agent-verify runs the unit suite only when a change touches the Rule Engine); the endpoint
    table with `/healthz`, 401 and 429; and `.venv`.
  - `AGENTS.md`:
    - "Testing": the Rule Engine has a pytest suite, with its count, run by agent-verify's Python
      step when it changes (not `EXTRA_FAST_CMD`); the model suite runs in `rules.yml` and by
      hand.
    - Remove "the Rule Engine has no tests (and no pyproject.toml…)".
    - "Data and environments": the new env vars.
    - The Rule Engine paragraph's path.
  - `REVIEW.md` item 7: CORS now comes from `CORS_ORIGINS` in `rules/settings.py`.
- **Owns (lead-only, main checkout, OQ4):** `docs/specs/vm-deploy/{requirements,design,tasks}.md`.
  - The `services/rule-engine` build context.
  - `pip install --require-hashes`.
  - `--no-access-log` in the CMD.
  - `HEALTHCHECK` on `/healthz` with `--start-period=60s` (python:slim has no curl).
  - `rules.env` gains `RULES_ENV=production` and an explicit `CORS_ORIGINS=` (OQ6.2).
  - The `/rules/*` routing row requires `X-Remote-User`.
  - Replace the "Unchanged: … the Rule Engine" line with a pointer to this spec.
  - R13's container checks for D3 (OQ5).
- **Deps:** T7.
- **Verify:**
  - `agent-verify fast` is green.
  - `agent-verify diff`: paste its "Needs attention" items first.
  - `git grep -n "apps/student/rule-engine" -- ':!docs/specs/rule-engine-prod' ':!docs/specs/vocab-recycle'`
    is empty. After the lead's vm-deploy edits, the same grep over `docs/specs/vm-deploy/` is
    empty too.
- **Risk:** low. Docs only, but the vm-deploy edits shape the D3 image.

## Requirement coverage

| Req | Proved by | Not provable here |
|---|---|---|
| R0 | T0 (grep, `--follow`, path filters), T1.1 (`rules.yml`), T1.3 (`dev.sh start rules`), T8 | `rules.yml` runs only on Trevor's push. Main-checkout leftovers (OQ8) |
| R1 | T1.1 (hash lock, plain-pip parity) | the image build (D3, OQ5) |
| R2 | T3.1/T3.2, T7 | `HEALTHCHECK` (D3) |
| R3, R4, R10, R14 | T3.1/T3.2 | none |
| R5 | T4.1/T4.2, T7 | none |
| R6 | T1.2/T1.3 (named catches, generic 500), T4.1/T4.2 (fixed codes, no exception text) | none |
| R7 | T4.1/T4.2 | the image CMD's `--no-access-log` (D3, written by T8) |
| R8, R9 | T5.1/T5.2 | that the proxy sets the header (vm-deploy R8) |
| R11 | T6.1/T6.2 | live model behaviour (no live calls, by design) |
| R12 | T2.2/T2.3, T3.1 | none |
| R13 | T3.1 (settings come only from the environment) | non-root, one process, no `.env` in the image (D3, OQ5) |
| R15 | T1.2 (degraded), T2.1 (success and `no_key`), T7 (real model and property) | none |
| R16 | T1.1 (harness, agent-verify's Python step), T1.2–T6 (unit), T7 (model; `rules.yml` and by hand) | none |

## Lead: after the last merge
On the integration branch, in the main checkout, with the dev stack stopped
(`scripts/dev.sh stop`):
1. `agent-verify full`. Both apps build sequentially, because T0 touched their docs. The Python
   step needs `services/rule-engine/.venv`, built as in "The worktree venv" (hosts as listed).
2. `cd services/rule-engine && ./.venv/bin/pytest -q -m model` (OQ3).
3. `scripts/dev.sh start rules && scripts/dev.sh status`, then `scripts/dev.sh stop rules`.
4. T8's vm-deploy edits (OQ4), then `agent-verify diff`. Its "Needs attention" items go first in
   the hand-off. It also lists ship/delete-demo's changes, because the base is
   `feature-gc-2.0-ui`.
5. Hand Trevor OQ8's actions: move his `.env`, delete the old directory, and the production steps.

## DAG

```mermaid
flowchart LR
  T0["T0 move<br/>(commit 1: git mv only)"] --> T11
  subgraph U1 [merge unit T1]
    T11["T1.1 lock, .venv,<br/>harness, CI"] --> T12["T1.2 tests:<br/>named failures"] --> T13["T1.3 narrow catches,<br/>ruff-clean"]
  end
  T13 --> T21
  subgraph U2 [merge unit T2]
    T21["T2.1 tests:<br/>R15 shapes"] --> T22["T2.2 tests:<br/>grammar, import"] --> T23["T2.3 split<br/>into rules/"]
  end
  T23 --> T31
  subgraph U3 [merge unit T3]
    T31["T3.1 tests:<br/>settings"] --> T32["T3.2 settings,<br/>healthz, CORS"]
  end
  T32 --> T41
  subgraph U4 [merge unit T4]
    T41["T4.1 tests:<br/>limits, codes, logs"] --> T42["T4.2 limits,<br/>codes, logs"]
  end
  T42 --> T51
  subgraph U5 [merge unit T5]
    T51["T5.1 tests:<br/>rate limit, cache"] --> T52["T5.2 rate limit,<br/>cache"]
  end
  T52 --> T61
  subgraph U6 [merge unit T6]
    T61["T6.1 tests:<br/>structured outputs"] --> T62["T6.2 structured<br/>outputs"]
  end
  T62 --> T7["T7 model suite"] --> T8["T8 docs<br/>(vm-deploy: lead-only)"]
```
