# Rule Engine

FastAPI + spaCy service for German linguistics. Both apps (`apps/admin`, `apps/student`) call it.
It is optional: both apps degrade gracefully when it is down, but the student app loses word info,
declension/conjugation tables, translation and examples, and the admin app loses dictionary
autofill and bulk import.

It lives here, outside both apps, because it is its own service with its own dependencies and its
own release path. Neither app imports it; they reach it over HTTP at `REACT_APP_RULE_ENGINE_URL`
(default `http://localhost:8000`). Run it from this directory, because `load_dotenv()` resolves
`.env` relative to the working directory.

## Setup

Needs Python 3.12 (`mise.toml` at the repo root pins it). On Ubuntu 24.04 the system `python3`
ships without `ensurepip` and has no `pip`, so `python3 -m venv` produces a venv you cannot
install into. Use a version-managed Python (`mise use python@3.12`, `pyenv`, conda): those carry
their own pip.

```bash
cd services/rule-engine                      # from the repo root
python -m venv .venv
./.venv/bin/pip install --require-hashes -r requirements.txt -r requirements-dev.txt
cp .env.example .env                         # optional: keys for /translate and /examples
```

`requirements.txt` is a hash-checked lock (it includes the pinned `de_core_news_md` spaCy model
wheel), and `--require-hashes` makes pip refuse anything not in it. `requirements-dev.txt` adds the
test tools (pytest, pytest-asyncio, hypothesis); a runtime-only install can leave it out.

The venv is `.venv/` (gitignored) and is built per checkout: venvs hard-code their absolute path,
so a venv can't be moved or shared between worktrees. With `uv` the equivalent is:

```bash
uv venv .venv --python "$(mise which python)"
uv pip install --python .venv/bin/python --require-hashes -r requirements.txt -r requirements-dev.txt
```

### Changing dependencies

Edit `requirements.in` (runtime) or `requirements-dev.in` (tests), then recompile. The command that
produced each lock is in its header. The runtime lock is compiled with `--universal` and, when
bumping, a `-c` constraints file (the freeze of a known-good venv) so versions move only on
purpose. Never edit a `requirements*.txt` by hand.

## Run

```bash
./.venv/bin/uvicorn main:app --port 8000     # from services/rule-engine/
```

Or start it with the rest of the stack: `scripts/dev.sh start rules` (binds `127.0.0.1`, passes
`--no-access-log`; see `scripts/dev.sh logs rules -f`). Loading the spaCy model takes several
seconds and about 650 MB of memory, so `scripts/dev.sh stop rules` is the quickest way to free
memory when a build needs room.

The service is **one uvicorn worker, one process**. The rate limiter (`rules/ratelimit.py`) and the
Wiktionary cache (`rules/wiktionary.py`) are plain in-process objects: with more workers each would
count and cache on its own, so the effective rate limit would multiply and the cache would split.
Don't pass `--workers`. State is lost on restart.

## Configuration

Settings are read once at startup by `rules/settings.py` (`Settings.from_env`) from the process
environment, and from nothing else. `main.py` calls `load_dotenv(override=False)` first, so for local
dev a `.env` in this directory is merged in, and a real environment variable always wins over the
file. Copy `.env.example` to `.env`; it lists every name below and holds no secrets.

| Variable | Default | Meaning |
|---|---|---|
| `RULES_ENV` | `development` | `development` or `production`. Production turns on the identity requirement (401) and the per-identity rate limit (429) for `/translate` and `/examples`, and serves no `/docs`, `/redoc` or `/openapi.json`. |
| `CORS_ORIGINS` | unset: `http://localhost:3000,http://localhost:3001` in development | Comma-separated browser origins allowed to call the service (GET only). Set it empty (`CORS_ORIGINS=`) to allow none. |
| `DEEPL_API_KEY` | empty | DeepL key for `/translate`. A key ending `:fx` uses the free host. Empty gives `no_key`. |
| `ANTHROPIC_API_KEY` | empty | Anthropic key for `/examples`. Empty gives `no_key`. |
| `ANTHROPIC_MODEL` | `claude-haiku-4-5-20251001` | Model `/examples` calls. |
| `MAX_SPELLING_LEN` | `100` | Longest `spelling` accepted by `/paradigm` and `/word-info`; longer is a 422. |
| `MAX_TEXT_LEN` | `300` | Longest `text` accepted by `/translate` and `/examples`; longer is a 422. |
| `RATE_LIMIT_PER_MIN` | `120` | Calls per identity per minute to `/translate` and `/examples`. Enforced only in production. |
| `IDENTITY_HEADER` | `X-Remote-User` | Request header the proxy sets to the signed-in user. Required on the two paid routes in production. |
| `WIKIMEDIA_CONTACT` | `webmaster@ufl.edu` | Contact address in the User-Agent sent to de.wiktionary. |

**The service refuses to start** (`SettingsError`, logged as `refusing to start: ...` and then
raised) when:

- `RULES_ENV` is anything but `development` or `production`.
- `RULES_ENV=production` and `CORS_ORIGINS` is **unset**. Production must say so explicitly.
- `RULES_ENV=production` and `CORS_ORIGINS` is **non-empty**. In production the apps call `/rules`
  same-origin through the proxy, so no cross-origin caller is allowed.
- `MAX_SPELLING_LEN`, `MAX_TEXT_LEN` or `RATE_LIMIT_PER_MIN` is not an integer.

Production keys come from the deployment's environment (vm-deploy's `rules.env`), never from a
file in the image.

### Keys

`/translate` and `/examples` need `DEEPL_API_KEY` and `ANTHROPIC_API_KEY`. Without them those two
endpoints answer `no_key` and everything else still works. Never commit `.env`.

### CORS

In development the allow-list is `http://localhost:3000` and `http://localhost:3001`; a new client
origin goes in `CORS_ORIGINS`, which is why serving the apps from a machine's IP rather than over an
SSH tunnel silently breaks the linguistics panels. Methods are GET only. Bind to `127.0.0.1`, never
`0.0.0.0`: neither app has authentication.

### Identity and rate limit (production)

The service never authenticates anyone. In production the two paid routes require the
`IDENTITY_HEADER` header, which the proxy sets from the Shibboleth session, and count calls per
header value. Nothing here can tell a spoofed header from a real one, so the service must be
reachable only through that proxy. The identity is never logged.

The limiter is a fixed window of 60 s aligned to the clock, one counter per identity, held in this
process (see "Run" for the single-worker assumption). A request that fails validation (422) is not
counted. `/word-info`, `/paradigm` and `/healthz` are neither gated nor limited.

## Endpoints

All are GET. The parameter limits come from `MAX_SPELLING_LEN` and `MAX_TEXT_LEN` (defaults shown);
a missing, empty or over-long parameter is a 422 before anything else happens.

| Endpoint | Parameter and 422 limit | Returns | Source | Used by |
|---|---|---|---|---|
| `/healthz` | none | 200 `{"ok": true}` once the model is loaded; 503 `{"ok": false}` before startup finishes and during shutdown | | probes, `dev.sh` |
| `/word-info` | `spelling`, 1 to 100 characters; also 422 if spaCy finds no non-punctuation token | `{spelling, tokens: [{text, lemma, pos, features}]}` | spaCy `de_core_news_md`, POS and morphology relabeled into English teaching terms | admin, student |
| `/paradigm` | `spelling`, 1 to 100 characters; also 422 if no analysable token | the first token's paradigm: noun declension, verb conjugation, or `{type: "unsupported", lemma, pos}` for any other word class | nouns from `german-nouns`; verbs from the de.wiktionary conjugation template (cached per lemma) | admin, student |
| `/translate` | `text`, 1 to 300 characters | `{translation, error}` | DeepL DE to EN | student |
| `/examples` | `text`, 1 to 300 characters | `{examples: [{de, en}, ...three], query}`, plus `error` when empty | Claude Haiku: three A1-B1 sentences continuing the student's partial sentence, requested as a JSON schema and checked to be exactly three | student |

In production only, `/translate` and `/examples` also answer:

- **401**, empty body, when the identity header is missing or blank.
- **429** `{"error": "rate_limited"}` when that identity is over `RATE_LIMIT_PER_MIN`.

In development the gate is off: no header is needed and nothing is limited. An unexpected exception
anywhere is FastAPI's generic 500; no exception text is returned.

### Fixed error codes

An upstream failure never reaches the client as an exception. The route answers 200 with one of
these fixed strings, and the only trace is the log line described under "Logging".

| Code | Where | Meaning |
|---|---|---|
| `no_key` | `/translate`, `/examples` | The route's API key is not set. `/translate` gives `{translation: null, error}`; `/examples` gives `{examples: [], query, error}`. |
| `translate_unavailable` | `/translate` | DeepL failed or answered an unusable body. |
| `examples_unavailable` | `/examples` | Claude failed, refused, was cut off, or did not return exactly three `{de, en}` examples. |
| `wiktionary_unavailable` | `/paradigm` (verbs) | de.wiktionary could not be reached or answered an unusable body. Not cached, so the next call retries. |
| `no_conjugation_template` | `/paradigm` (verbs) | The page was fetched but has no `Deutsch Verb Übersicht` template. Cached. |
| `incomplete_template` | `/paradigm` (verbs) | The template lacks a present or past `ich`/`du`/`er` form. Cached. |
| `not_found` | `/paradigm` | Nouns: `german-nouns` has no entry for the lemma. Verbs: de.wiktionary has no page for the lemma (a fetched answer, not an outage). The verb case is cached. |

The `/paradigm` codes come back as `{error: ...}` alone. `/translate` answers `error: null` on
success.

## Logging

- **No query text is logged.** The student's text travels in query strings and in the Wiktionary
  lemma, so nothing that could carry it is written.
- uvicorn's **access log is off**: `dev.sh` passes `--no-access-log`, and the app also disables the
  `uvicorn.access` logger in its lifespan, so an image `CMD` that forgets the flag still can't log
  query strings.
- The `httpx`, `httpcore` and `httpx2` loggers are set to WARNING, because they log each outbound
  request's full URL at INFO. (`httpx2` is the client the pinned `anthropic` SDK sends through; it
  has its own loggers.)
- A named upstream failure writes **one JSON line** at WARNING on the `rules.upstream` logger, to
  stderr: `{"time", "endpoint", "upstream", "error"}`, where `error` is the exception's class name.
  Never the exception text, a traceback, the request or the identity.

## Tests

```bash
./.venv/bin/pytest -q                # unit suite: 331 tests (the 14 model tests show as skipped)
./.venv/bin/pytest -q -m model       # model suite: 14 tests, about 13 s and 650 MB
```

Run both from this directory. Counts as of this writing: **331 unit, 14 model**. Neither suite makes
a network call or reads a `.env`. On a small box run `scripts/dev.sh stop rules` before the model
suite, since it holds the real spaCy model (about 650 MB) in memory just as the service does.

- **Unit** (`tests/unit/`): no spaCy model, no network. `tests/conftest.py` clears every Rule Engine
  environment variable, stubs `load_dotenv`, fails any inet socket connect, and skips `model` tests
  unless `-m` names `model`.
- **Model** (`tests/model/`): loads the real `de_core_news_md` once, stubs only Wiktionary, and runs
  route and Hypothesis property tests against it.
- **agent-verify** runs the unit suite through its own Python step, and only when a change touches
  `services/rule-engine/`. It is not in `EXTRA_FAST_CMD`, and it doesn't run the model suite.
- **CI** (`.github/workflows/rules.yml`, on changes under this directory) installs from the hash
  lock and runs both suites: `pytest -m "not model"`, then `pytest -m model`.
