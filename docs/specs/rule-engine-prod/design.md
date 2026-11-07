# Rule Engine for production: design

## Location (R0)
`git mv apps/student/rule-engine services/rule-engine` goes in a commit of its own that changes
nothing else, so `git log --follow` and blame follow the files. Path references are updated in the
next commit. The gitignored `venv/` doesn't move. It's rebuilt at the new path as `.venv/` (T1), for two reasons:
venvs hard-code their absolute path in their scripts, and `.venv/` is the only name agent-verify's
Python step finds (decision 6).

| Reference | Today | After |
|---|---|---|
| `scripts/dev.sh` | `$STUDENT/rule-engine` | `$ROOT/services/rule-engine`; the "venv missing" hint points at its README |
| `.gitignore` | `/apps/student/rule-engine/{__pycache__,venv/}` | `/services/rule-engine/{__pycache__,.venv/,.pytest_cache/,.ruff_cache/}` |
| `.kit/verify.env` `RISK_PATHS` | `^apps/student/rule-engine/` | `^services/rule-engine/` |
| `mise.toml` comment | `apps/student/rule-engine` | `services/rule-engine` |
| CI | none (it was covered only by `student.yml`'s path filter) | `.github/workflows/rules.yml`: path filter `services/rule-engine/**`; Python from `mise.toml`; `pip install --require-hashes`; unit tests, then `pytest -m model` |
| Runbook | sections in `apps/student/README.md`, `apps/admin/README.md`, both ARCHITECTURE.md files | `services/rule-engine/README.md` holds it. The apps' docs keep one line and a link. |
| AGENTS.md, README.md, REVIEW.md, `mock-backend/README.md` | old path | new path; AGENTS.md's Layout table gets a `services/rule-engine` row |
| Sandbox | the kit's `**/.env` deny already covers the new `.env` | nothing to change |

Not changed: `docs/specs/vocab-recycle/plan.md` (a historical record) and `getReducer.test.js`,
whose "rule-engine slots" is a name, not a path.

## Shape
The service keeps its four GET endpoints. The single file is split just enough that tests can
import the logic without loading spaCy:

```
services/rule-engine/
  README.md            runbook: venv, run, env vars, tests, the endpoint table below
  main.py              app = create_app(); kept so `uvicorn main:app` (dev.sh, the image) is unchanged
  rules/
    settings.py        reads env once: RULES_ENV, CORS_ORIGINS, ANTHROPIC_MODEL, limits, WIKIMEDIA_CONTACT
    app.py             create_app(): lifespan loads nlp + Nouns, opens httpx/Anthropic clients; routes; /healthz
    grammar.py         labels, analyse_token, noun paradigm, _present_plural, _past_forms (pure)
    wiktionary.py      fetch + parse + LRU cache (parse is pure, fetch takes the client)
    upstreams.py       translate(), examples(): take their client as a parameter
    ratelimit.py       in-memory fixed-window counter per identity (one process, R13)
  requirements.in      fastapi, uvicorn, spacy, httpx, anthropic, python-dotenv, german-nouns, model URL
  requirements.txt     compiled lock: every transitive pin + --hash (R1)
  requirements-dev.in  pytest, pytest-asyncio, hypothesis → requirements-dev.txt (compiled with hashes)
  pyproject.toml       [tool.pytest.ini_options] markers = ["model: loads de_core_news_md"]
  tests/unit/          no network, no spaCy
  tests/model/         marked `model`; loads the real model once per session
  .env.example         adds the new vars, each with its dev default
```

`load_dotenv()` stays for local dev (`override=False`, so a real env always wins), and it's harmless
in the container, which has no `.env`.

**Lock.** Use `pip-compile --generate-hashes` from `pip-tools` in the venv, or `uv pip compile
--generate-hashes` if uv is installed. Either way, the output is a plain `requirements.txt` that
`pip install --require-hashes -r` consumes, so the image needs neither tool. The model wheel keeps
its GitHub URL plus `#sha256=b903f592…d0`, the hash pip already records for 3.8.0.

## Settings
| Var | Dev default | Production (`/etc/gc/rules.env`) |
|---|---|---|
| `RULES_ENV` | `development` | `production` |
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:3001` | empty (R14 enforces it) |
| `ANTHROPIC_MODEL` | `claude-haiku-4-5-20251001` | same, until the Haiku 5.5 follow-up |
| `DEEPL_API_KEY`, `ANTHROPIC_API_KEY` | empty (degrade to `no_key`) | rotated keys |
| `MAX_SPELLING_LEN` / `MAX_TEXT_LEN` | 100 / 300 | same |
| `RATE_LIMIT_PER_MIN` | 120 (enforced only in production) | 120 |
| `IDENTITY_HEADER` | `X-Remote-User` | same as gc-api |
| `WIKIMEDIA_CONTACT` | `webmaster@ufl.edu` (today's value) | same, until the team has a mailbox |

## Endpoint contracts
These are unchanged except for the additions marked **new**:

| Route | Params | 200 body | Errors |
|---|---|---|---|
| `GET /healthz` **new** | none | `{ ok: true }` once loaded | 503 `{ ok: false }` before that |
| `GET /word-info` | `spelling` (1–100) | `{ spelling, tokens: [{ text, lemma, pos, features }] }` | 422 no tokens / too long |
| `GET /paradigm` | `spelling` (1–100) | `{ type: "noun", lemma, gender, singular, plural }` · `{ type: "verb", lemma, partizip_ii, hilfsverb, present, simple_past }` · `{ type: "unsupported", lemma, pos }` · `{ error }` | 422 |
| `GET /translate` | `text` (1–300) | `{ translation, error: null }` · `{ translation: null, error: "no_key" \| "translate_unavailable" }` | 422; **429** / **401** (R8) |
| `GET /examples` | `text` (1–300) | `{ examples: [{ de, en }] ×3, query }` · `{ examples: [], query, error: "no_key" \| "examples_unavailable" }` | 422; **429** / **401** (R8) |

A 429 or 401 is safe for the apps as they are. Every student Rule Engine call
(`getExamples`, `getTranslation`, `getWordInfo`, `getParadigm` in
`actions/HTTP-requests/getActions.js`, plus `selectWord`'s translate in `ConstructSentence.jsx`)
catches every non-2xx response and shows "no feedback", with no alert. Admin calls only
`/word-info` and `/paradigm`, which aren't rate-limited. On a failed `/word-info` it shows "Rule
Engine unavailable" (`forms/dictionary/Shared.jsx`). The new 422 for spellings over 100 characters
lands there too, and that's acceptable for a dictionary entry.

### Structured outputs (R11)
`messages.create(..., output_config={"format": {"type": "json_schema", "schema": ...}})`, with the
schema as an object `{ examples: [{de, en}] }`, `additionalProperties: false`. The schema carries no
count: the Claude API accepts array `minItems` only as 0 or 1 and has no `maxItems`, so
`rules/upstreams.py` enforces exactly three (plan OQ9). A root array is avoided because JSON-schema output formats expect an object at the root.
Check `stop_reason` before reading content: `refusal` or `max_tokens` gives `examples_unavailable`.
The task confirms that the pinned `anthropic` (1.3.0) exposes `output_config` on `messages.create`
(or `messages.parse`), against the SDK's own docs, before writing it, and doesn't guess.

## State machine
The process lifecycle, which drives `/healthz` and the image's `HEALTHCHECK`:
```
starting ──spaCy + Nouns loaded, clients open──▶ ready ──SIGTERM──▶ draining ──clients closed──▶ stopped
    │ load fails (missing model, OOM)                ▲
    └──▶ exit 1 (container restarts)                 └─ /healthz 200 only here
```
`starting` takes about 6 s on the dev box (measured 6.2 s). The image uses `--start-period=60s`
for slower VM disks.

Rate-limit window per identity: `count < limit → allow, count++`; `count == limit → 429` until the
minute rolls over. The state lives in memory and is lost on restart, which is acceptable: it's
abuse damping, not billing.

## Failure modes
- **DeepL or Anthropic down, slow or out of quota:** 8 s timeout, then the `*_unavailable` error
  code, logged once per failure. The student app shows no feedback, as it does today without keys.
- **Wiktionary down or throttling:** `wiktionary_unavailable`, and the failure isn't cached, so the
  next request retries. Cached lemmas keep working. A lemma with no Wiktionary page is not an
  outage: it answers `not_found` and is cached, with no failure log line (Trevor, 2026-11-06).
- **Out of memory:** one worker of about 650 MB. Compose sets `mem_limit: 1g` (vm-deploy D4). Two
  workers would need about 1.3 GB, which is why R13 says one.
- **A student floods the paid endpoints:** R8 caps it per identity. The real ceiling on spend is
  the provider-side limit (production actions).
- **A spoofed identity header:** gc-rules publishes no host port and is reachable only from the
  proxy, which deletes and re-sets `X-Remote-User` (vm-deploy R8). This spec adds `/rules/*` to the
  routes where the proxy must set that header.

## Security and privacy
- Keys never enter the image (R13). Rotate both keys before go-live, because they're in the old
  repos' git history.
- No student text in logs (R7). No identity in logs either: the identity is used only as a
  rate-limit key, in memory.
- Claude sees the student's partial sentence, as it does today. The prompt treats it as quoted data.
  A student who injects instructions can affect only their own examples, which are schema-bound
  (R11).
- No new outbound hosts: `api.deepl.com` / `api-free.deepl.com`, `api.anthropic.com` and
  `de.wiktionary.org`, all already on vm-deploy's list.

## Production actions (Trevor, with UF IT)
1. **Rotate** the DeepL and Anthropic keys. Put the new ones in `/etc/gc/rules.env`
   (root:root 0600) on the VM, and nowhere else.
2. Set a **monthly spend limit** on the Anthropic workspace that owns the key, and check DeepL's
   plan quota. R8 limits each identity; only these limit the total.
3. Tell the Shibboleth dev that `/rules/*` needs `X-Remote-User` set the same way as `/api/*`
   (vm-deploy's routing table gets this line).

## Formal model
Not needed. The only state is a per-process counter and a cache, and neither has cross-request
invariants beyond what the unit tests pin.

## Testing approach
- `tests/unit` (in `agent-verify fast`: its own Python step runs ruff and pytest in
  `services/rule-engine/` whenever a change touches it; not through `EXTRA_FAST_CMD`, decision 6): settings and R14 refusals; CORS
  allow-list (R3); docs off in production (R4); length limits with a stub that fails the test if
  called (R5); error bodies carry no exception text (R6); a caplog check that no query text appears
  (R7); the rate limiter, including a property that no identity ever gets more than the limit in a
  window (R8); Wiktionary parse, cache hit, failure not cached and the User-Agent (R9);
  structured-output handling for ok, refusal, `max_tokens` and bad schema (R11); conjugation helpers.
  FastAPI's `TestClient` runs against `create_app()` with a fake `nlp` injected.
- `tests/model` (`pytest -m model`, about 7 s and 650 MB): `/healthz` lifecycle, real tokens for
  R15's shapes, and a property over generated strings (letters, umlauts, ß, punctuation, empty after
  strip) that `/word-info` and `/paradigm` return 200 with the documented shape or a 422, never a
  500. It runs in CI (`rules.yml`) and by hand with `pytest -m model`. agent-verify has no
  full-only Python hook, and a conftest hook skips `model` tests unless `-m` names them.
- No test calls DeepL, Anthropic or Wiktionary.
