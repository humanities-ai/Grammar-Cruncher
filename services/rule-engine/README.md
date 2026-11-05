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

Or start it with the rest of the stack: `scripts/dev.sh start rules` (binds `127.0.0.1`; see
`scripts/dev.sh logs rules -f`). Loading the spaCy model takes several seconds and about 650 MB of
memory, so `scripts/dev.sh stop rules` is the quickest way to free memory when a build needs room.

## Keys

`/translate` and `/examples` need `DEEPL_API_KEY` and `ANTHROPIC_API_KEY` in `.env` (copy
`.env.example`, which lists the names and holds no values). Without them those two endpoints return
empty results and everything else still works. Never commit `.env`.

## CORS

The allow-list is exactly `http://localhost:3000` and `http://localhost:3001` (in `main.py`). A
new client origin must be added there, which is why serving the apps from a machine's IP rather
than over an SSH tunnel silently breaks the linguistics panels. Bind to `127.0.0.1`, never
`0.0.0.0`: neither app has authentication.

## Endpoints

| Endpoint | Source | Used by |
|---|---|---|
| `/word-info` | spaCy `de_core_news_md`, POS and morphology relabeled into English teaching terms | admin, student |
| `/paradigm` | noun declension from `german-nouns`; verb conjugation scraped from de.wiktionary; `{ type: "unsupported" }` otherwise | admin, student |
| `/translate` | DeepL DE→EN | student |
| `/examples` | Claude Haiku: three A1–B1 sentences continuing the student's partial sentence | student |

All four are GET.

## Tests

```bash
./.venv/bin/pytest -m "not model"    # unit tests: no model load, no network, no .env
./.venv/bin/pytest -m model          # the model-loaded suite (650 MB); skipped unless named
```

`tests/conftest.py` clears every Rule Engine environment variable, stubs `load_dotenv`, fails any
inet socket connect, and skips `model` tests unless `-m` names `model`. `agent-verify fast` runs
ruff and pytest here whenever a change touches this directory. The CI job is
`.github/workflows/rules.yml`.
