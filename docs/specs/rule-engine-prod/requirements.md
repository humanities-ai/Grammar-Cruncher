# Rule Engine for production (its own container on the UF VM): requirements

Draft, 2026-11-04. Open questions answered by Trevor on 2026-11-04 (below); waiting for approval to
start. Feeds `docs/specs/vm-deploy/` (task D3 builds the `gc-rules` image from what this spec
produces). vm-deploy says the Rule Engine's source stays unchanged. This spec is the exception, and
vm-deploy's paths and "What changes" line get updated to point here (T8).

## Open questions
None blocking.

## Decisions (from Trevor, 2026-11-04)
1. **It moves to `services/rule-engine/`**, a directory of its own outside both apps, because it is
   its own service and its own container (R0). It goes under `services/` rather than `apps/` because
   `apps/*` and `packages/*` are npm workspace globs. This is a Python service with no
   `package.json`, and keeping it out of those globs means npm never has to consider it.
2. **Rate limit: 120 requests per minute per identity**, shared by `/translate` and `/examples`
   (R8). There is no daily cap. A client-side debounce stays out of scope.
3. **The Claude model will change, but in a separate change.** This spec makes the model an env var
   and keeps `claude-haiku-4-5-20251001` as the default (R10). Follow-up recorded below.
4. **Wiktionary contact: keep `webmaster@ufl.edu` for now** as the `WIKIMEDIA_CONTACT` default (R9).
   Production doesn't have to override it.
5. **The access log is off** (R7).
6. **The venv is `services/rule-engine/.venv/`**, and the Rule Engine's tests and lint run through
   agent-verify's own Python step, which runs only when a change touches `services/rule-engine/`.
   They aren't chained into `EXTRA_FAST_CMD`, so a checkout or worktree that doesn't touch the Rule
   Engine never needs the 650 MB environment (2026-11-04, plan review).
7. **Lint: catch named errors, no suppressions.** ruff rejects today's blind `except Exception`
   blocks and the silent `except: pass`. Handlers catch named failures instead (R6), with no `noqa`
   comments (2026-11-04, plan review).
8. Trevor rotates the DeepL and Anthropic keys and sets spend limits while working with UF IT
   (design.md, production actions).

Inherited from vm-deploy (2026-10-28): the site is public behind Shibboleth, and the proxy routes
`/rules/*` to the Rule Engine with a session required. The apps call `/rules` same-origin, so CORS
doesn't apply in production.

## Follow-ups (not this spec)
- **Switch `/examples` to Claude Haiku 5.5 (`claude-haiku-5-5`).** Haiku 4.5 is still served, but
  5.5 has replaced it at a tenth of the price ($0.10/$0.50 per MTok against $1/$5). Things to
  handle when switching:
  - Haiku 5.5 thinks by default at `medium` effort, and with today's `max_tokens: 512` that thinking
    can use up the budget and cut the JSON short. Set `effort: "low"` (or turn thinking off) and
    raise `max_tokens`.
  - It counts the same text as about 30% more tokens.
  - It can return `stop_reason: "refusal"`, with no server-side fallback (R11 already handles that).
  - Check that the A1–B1 example sentences are still good enough before switching.

  After this spec, the switch is a one-line change to `ANTHROPIC_MODEL` plus the effort setting.
- Wiktionary contact: replace `webmaster@ufl.edu` with a mailbox the team reads, when there is one.

## Context

### Do we need a background server?
Yes, two of them: this one and the content backend (gc-api, its own spec).

The Rule Engine can't move into the browser, and it can't merge into gc-api:
- **The secrets.** `/translate` (DeepL) and `/examples` (Claude) need API keys. Anything in a CRA
  bundle is public (`REACT_APP_*` is compiled in), so those calls have to go through a server.
- **The NLP.** spaCy `de_core_news_md` and `german-nouns` are Python, and the model alone is 60 MB.
  gc-api is Node. Merging them would mean either a Python backend or a Node service that runs a
  Python child process. Either is worse than two small services.
- **The resource profile.** It needs about 650 MB resident (measured today: max RSS 648 MB), takes
  about 6 s to load and does almost no I/O. gc-api is the opposite. In separate containers, each
  restarts, rolls back and gets a memory limit on its own terms.
- **Both apps use it.** Admin: `/word-info` and `/paradigm`, which drive the dictionary form's
  auto-fill and the dictionary's Bulk Add. Student: all four endpoints. Both apps degrade without
  it, but the student app loses live translation, examples and word info, which are most of what
  "live feedback" means.

The resulting containers on the VM (already drawn in vm-deploy's design):

| Container | What | Built from |
|---|---|---|
| `gc-web` | nginx with both static bundles: admin at `/admin/`, student at `/` | `apps/admin`, `apps/student` |
| `gc-api` | the new content backend (Node + MySQL) | `apps/api` (gc-api spec) |
| `gc-rules` | **this service** | `services/rule-engine` (moved from `apps/student/rule-engine`, R0) |
| `mysql` | shared with ECS, its own compose project `tdp-db` | `mysql:8.4` |
| proxy + shibd | TLS, Shibboleth, path routing | owned by the Shibboleth dev |

One `gc-web` serves both apps because they're static files with no server logic of their own. A
second nginx container would add nothing but another image to keep in step.

### What the audit found (2026-11-04, against `main.py` at `0eeb68e`)
Measured with the old repo's venv (Python 3.12.14) and FastAPI's `TestClient`:

| # | Finding | Evidence | Requirement |
|---|---|---|---|
| 1 | Nothing pinned except the model wheel. Every image build can resolve different versions (today: fastapi 0.141.1, starlette 1.6.0, spacy 3.8.16, anthropic 1.3.0, httpx 0.28.1). | `requirements.txt` | R1 |
| 2 | No health endpoint. `dev.sh` checks by calling `/word-info?spelling=Haus`. | `main.py` routes | R2 |
| 3 | CORS is hard-coded and allows `POST`, but there are no POST routes. | `main.py:17-22` | R3 |
| 4 | `/docs`, `/redoc` and `/openapi.json` are served (FastAPI's default). | route list | R4 |
| 5 | No input length limit. A 20,000-character `text` is accepted and, with keys set, would be sent on to DeepL or Claude. | `TestClient`: 200 | R5 |
| 6 | `/translate` puts `str(e)` in the response body. | `main.py:310-311` | R6 |
| 7 | The access log records students' sentences. | uvicorn default | R7 |
| 8 | Paid endpoints have no limit of their own. The Shibboleth session is the only gate. | `main.py:287-311` | R8 |
| 9 | Every verb paradigm hits de.wiktionary live, with no cache. The User-Agent contact is a guess. | `main.py:80-99` | R9 |
| 10 | The model id is hard-coded and superseded (still served). | `main.py:235` | R10 |
| 11 | Claude's JSON is parsed by stripping code fences, and any failure returns `[]` with no signal. | `main.py:243-256` | R11 |
| 12 | A new `httpx.AsyncClient` and `AsyncAnthropic` for every request, so no connection reuse. | `main.py:93, 233, 298` | R12 |
| 13 | spaCy loads at import time, so nothing (tests included) can import a helper without 650 MB. | `main.py:24` | R12, R16 |
| 14 | No tests and no `pyproject.toml`, so `agent-verify` doesn't see it at all. | AGENTS.md "Testing" | R16 |
| 15 | The DeepL and Anthropic keys are in the old repos' git history. | workspace CLAUDE.md | design.md, production actions |

What's already fine: everything installs as prebuilt wheels (no compiler needed, so `-slim` works),
missing keys degrade to `{error: "no_key"}`, the Wikimedia User-Agent rule is respected, and
`/word-info` answers in about 40 ms once loaded.

Users: **students**, whose live feedback this is, and **instructors**, whose dictionary auto-fill
and Bulk Add this is. Neither talks to it directly.

## Requirements

### Location
- R0. THE Rule Engine SHALL live in `services/rule-engine/`, with its own `README.md` (the runbook),
  its own CI workflow, and git history preserved (`git log --follow` works). Nothing SHALL remain
  under `apps/student/rule-engine/`. Every reference in scripts, kit config, `.gitignore`,
  `mise.toml` and docs SHALL point at the new path, and `scripts/dev.sh start rules` SHALL work
  from it. A change to the Rule Engine SHALL no longer trigger the student app's CI, and a change to
  the student app SHALL no longer trigger the Rule Engine's.

### Build and image
- R1. THE Rule Engine SHALL install from a fully pinned, hash-checked lockfile, compiled from a short
  top-level `requirements.in`, with the model wheel pinned by sha256. An image build from the same
  commit SHALL install the same versions.
- R2. THE Rule Engine SHALL serve `GET /healthz`, which returns 200 `{ ok: true }` only after the
  spaCy model and the noun table have loaded. It SHALL make no outbound call. The image's
  `HEALTHCHECK` SHALL use it, with a start period that covers the measured load time.
- R13. THE container SHALL run one uvicorn process as a non-root user, bound to `0.0.0.0:8000`
  **inside the container only** (vm-deploy R6 keeps it off the host). It SHALL contain no `.env`,
  and SHALL read keys only from its process environment.
- R14. IF `RULES_ENV` is `production` and `CORS_ORIGINS` is non-empty THEN THE Rule Engine SHALL
  refuse to start and log why.

### Configuration
- R3. THE allowed CORS origins SHALL come from `CORS_ORIGINS`, comma-separated, and default to
  `http://localhost:3000,http://localhost:3001` (today's list) when unset. Allowed methods SHALL be
  `GET` only. In production the list is empty, because the apps call `/rules` same-origin.
- R4. WHILE `RULES_ENV` is `production` THE Rule Engine SHALL NOT serve `/docs`, `/redoc` or
  `/openapi.json` (404).
- R10. THE Claude model id SHALL come from `ANTHROPIC_MODEL`, defaulting to
  `claude-haiku-4-5-20251001` (decision 3; the switch is a follow-up).

### Input, output and errors
- R5. IF a `spelling` query parameter is longer than 100 characters, or a `text` parameter is
  longer than 300 characters, THEN THE Rule Engine SHALL answer 422 and make no outbound call.
  (A sentence in the builder is well under 300 characters. The limits are env-configurable.)
- R6. IF an upstream call (DeepL, Claude, Wiktionary) fails THEN THE response SHALL carry a fixed
  error code (`translate_unavailable`, `examples_unavailable`, `wiktionary_unavailable`) and no
  exception text. The detail SHALL go to the server log. Handlers SHALL catch the named failures
  (httpx transport and status errors, Anthropic SDK errors, JSON decode, missing keys or indexes in
  an upstream body), not every exception (decision 7). Anything else becomes FastAPI's generic 500,
  which also carries no exception text.
- R15. [PROPERTY] For any input, each endpoint's success and degraded responses SHALL keep the keys
  the apps read today:
  - `/word-info`: `{ spelling, tokens: [{ text, lemma, pos, features }] }`
  - `/paradigm`: `{ type: "noun" | "verb" | "unsupported", ... }` or `{ error }`
  - `/translate`: `{ translation, error }`
  - `/examples`: `{ examples: [{ de, en }], query }`, optionally with `error`

  Missing keys SHALL keep returning the `no_key` shapes.

### Logging and privacy
- R7. THE Rule Engine SHALL NOT log request query strings or response bodies. It SHALL log one JSON
  line per upstream failure (time, endpoint, upstream, error class) and nothing per successful
  request.

### Paid and external calls
- R8. WHILE `RULES_ENV` is `production` THE Rule Engine SHALL limit `/translate` and `/examples`
  together to `RATE_LIMIT_PER_MIN` (default 120) requests per minute per identity. Identity comes
  from the header the proxy sets (`X-Remote-User`, the same contract as gc-api R13). Over the limit
  it SHALL answer 429 `{ error: "rate_limited" }` without calling upstream. IF the identity header is
  missing THEN it SHALL answer 401 for those two endpoints. `/word-info` and `/paradigm` are local,
  apart from Wiktionary, which R9 caches, and SHALL NOT be limited.
- R9. Verb paradigms fetched from de.wiktionary SHALL be cached in memory by lemma (bounded LRU,
  default 4,096 entries). A failed fetch SHALL NOT be cached. The User-Agent SHALL identify the app
  and a contact address from `WIKIMEDIA_CONTACT` (default `webmaster@ufl.edu`, as today).
- R11. `/examples` SHALL request Claude's output as structured JSON (`output_config.format` with a
  schema of three `{ de, en }` objects) instead of stripping fences from free text. IF the response is
  refused, truncated (`max_tokens`) or fails the schema THEN it SHALL return
  `{ examples: [], query, error: "examples_unavailable" }`.
- R12. One `httpx.AsyncClient` and one `AsyncAnthropic` client SHALL be created at startup and closed
  at shutdown. The spaCy model and the noun table SHALL load in the app's startup (lifespan), not at
  import time.

### Tests
- R16. THE Rule Engine SHALL have a `pyproject.toml` and a pytest suite that `agent-verify fast`
  runs. Unit tests SHALL make no network calls and SHALL NOT load spaCy: upstreams are stubbed and
  the conjugation helpers are tested directly. A separate `model`-marked suite SHALL load the real
  model once and pin R2, R5 and R15 against real tokens (`Kind`, `spielt`, `Das Kind spielt`).

## What changes and what must not
- **Moves:** `apps/student/rule-engine/` → `services/rule-engine/` (R0).
- **Changes there:** `main.py`, split into a small package; `requirements.in`, with
  `requirements.txt` as the lock; `pyproject.toml`; `tests/`; `.env.example`; `README.md`.
- **Changes elsewhere:** `scripts/dev.sh` (new path and start command); `.kit/verify.env` (fast runs
  the pytest suite; `RISK_PATHS`); `.gitignore`; `mise.toml`'s comment; a new
  `.github/workflows/rules.yml`; path references in the docs (T0, T8).
- **Unchanged:** both apps' source. Every response key the apps read (R15). The four endpoint paths
  and their query parameter names. Port 8000. The dev defaults: `dev.sh` keeps working with no new
  env vars.
- **Not touched:** `demo/`, which still points at the old path and breaks with the move. It is
  slated for deletion, and that deletion goes in its own change (see T0).
- **The `gc-rules` Dockerfile itself** lives in vm-deploy D3 (`deploy/rules.Dockerfile`). This spec
  makes the service ready for it. `demo/rules.Dockerfile` is not reused (`demo/` is slated for
  deletion).

## Out of scope
- Switching the Claude model (see Follow-ups), and a client-side debounce.
- Making the conjugation more accurate (`_present_plural` and `_past_forms` heuristics, verbs
  Wiktionary lacks).
- The proxy, Shibboleth, and anything on the VM (vm-deploy).
- Rotating the keys. That's a production action for Trevor (design.md).
