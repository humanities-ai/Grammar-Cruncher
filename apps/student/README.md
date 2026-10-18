# gc-student — Grammar Cruncher, student app

The student-facing half of **Grammar Cruncher**, a University of Florida German-language
learning tool. Students pick a course and section, open an assignment their instructor built in
[`gc-admin`](https://github.com/humanities-ai/gc-admin), and construct German sentences by
dragging vocabulary into labeled sentence positions — with live grammar lookup, translation and
example sentences.

This app is **read-only** against the backend. It never POSTs, PUTs or DELETEs; everything it
shows was authored in `gc-admin`.

This repo also contains the **Rule Engine** (`rule-engine/`), the FastAPI + spaCy service that
both apps use for German linguistics.

> **Deep documentation lives in [`ARCHITECTURE.md`](ARCHITECTURE.md).** Read it before any
> non-trivial change — especially §7 on `ConstructSentence.jsx`, which documents several
> deliberate, fragile choices that regress if "simplified". This file is the runbook.

---

## Quick start

You need **Node 20**, and **Python 3.12** for the Rule Engine.

```bash
git clone git@github.com:humanities-ai/gc-student.git
git clone git@github.com:humanities-ai/gc-admin.git    # sibling directory
cd gc-student && npm install
cd ../gc-admin && npm install
```

The backend and the stack runner both live in `gc-admin`. From there:

```bash
./scripts/dev.sh start
```

| Service | URL | Lives in |
|---|---|---|
| Student app | **http://localhost:3001** | this repo |
| Instructor app | http://localhost:3000/admin | `gc-admin` |
| Mock backend | http://localhost:3002 | `gc-admin/mock-backend` |
| Rule Engine | http://localhost:8000 | this repo, `rule-engine/` |

### Or start things individually

```bash
cd ../gc-admin && npm run mock-backend   # :3002 — start FIRST, or nothing loads
cd ../gc-student && npm start            # :3001
```

`PORT=3001` is hard-coded in the start script.

---

## The two things that catch everyone

**1. Without a backend, the course dropdown is empty and no assignment loads.** The real
Grammar Cruncher API is external and not in either repo. For local work use the mock backend in
`gc-admin/mock-backend/` — it serves the whole API surface on `:3002`, the port this app's
committed `.env` already points at. No configuration needed.

**2. The app opens on a course picker, not an assignment.** All navigation state lives in query
parameters, not path segments: `c` (course), `s` (section), `a` (assignment), and `bypass=true`
to skip the Directions screen. With the mock backend seeded, this is a working deep link:

```
http://localhost:3001/assignment?c=2&s=3&a=201
```

That is also exactly what `gc-admin`'s assignment-list **Preview** action opens.

Note the seed deliberately leaves assignment `103` unpublished, so it appears in the instructor
app but not here — that is how you exercise the publish toggle end to end.

---

## Rule Engine

Lives in this repo and serves both apps. Optional — both degrade gracefully when it is down,
but the student app loses word info, declension/conjugation tables, translation and examples.

```bash
cd rule-engine
python -m venv venv                         # needs a Python that has pip — see note below
./venv/bin/pip install -r requirements.txt  # pulls the de_core_news_md spaCy model
./venv/bin/uvicorn main:app --port 8000
```

| Endpoint | Source |
|---|---|
| `/word-info` | spaCy `de_core_news_md`, POS and morphology relabeled into English teaching terms |
| `/paradigm` | noun declension from `german-nouns`; verb conjugation scraped from de.wiktionary |
| `/translate` | DeepL DE→EN |
| `/examples` | Claude Haiku — three A1–B1 sentences continuing the student's partial sentence |

`/translate` and `/examples` need `DEEPL_API_KEY` and `ANTHROPIC_API_KEY` in `rule-engine/.env`.
Without them those two return empty results and everything else still works.

CORS is allow-listed to `http://localhost:3000` and `http://localhost:3001`. **A new client
origin must be added in `rule-engine/main.py`** — this is why serving the apps from a machine's
IP rather than over an SSH tunnel silently breaks the linguistics panels.

> On Ubuntu 24.04 the system `python3` ships without `ensurepip` and has no `pip`, so
> `python3 -m venv` produces a venv you cannot install into. Use a version-managed Python
> (`mise use python@3.12`, `pyenv`, conda) — those carry their own pip.

Note it is the heaviest service in the stack: the spaCy model holds roughly 600MB resident.
On a small machine, `scripts/dev.sh stop rules` is the quickest way to free real memory.

---

## Building

```bash
npm run build     # production bundle into build/
```

`NODE_OPTIONS=--openssl-legacy-provider` is baked into every npm script and must stay.
`node-sass` in `package.json` is a package alias for `sass`, not the real node-sass.

This app is on **react-scripts 5** (webpack 5), unlike `gc-admin` on 3.0.1 (webpack 4) — do not
assume parity between the two. Two consequences here: SCSS `url()` paths resolve against the
partial that declares them (so `../../assets/…` inside `styles/components/`), and the dev
overlay surfaces unhandled promise rejections.

`bitbucket-pipelines.yml` builds nothing itself — it triggers a pipeline in the companion
`gc-student-built-files` repo, which performs the real build and publishes to the site root.

### Tests

```bash
npm run lint       # eslint; fails on errors only (16 warnings currently pass)
npm run test:ci    # Jest, single pass
npm test           # Jest watch mode, for development
```

| Suite | Covers |
|---|---|
| `src/utils/httpUtils.test.js` | `apiParser`, including `getSpecificWord`'s `devParam: "&"` trap |
| `src/reducers/pages/assignmentReducer.test.js` | the index-keyed `sentence` object and the `[""]` clear sentinel |
| `src/reducers/HTTP-requests/getReducer.test.js` | the array-vs-object loading gate `ConstructSentence` relies on |

`.github/workflows/ci.yml` runs lint, tests and the build on pushes to the
long-lived branches, on pull requests, and on demand. It needs no secrets.

A second job runs the cross-repo contract check against `gc-admin`'s mock
backend. It is skipped unless a `GC_ADMIN_TOKEN` repository secret with read
access to `humanities-ai/gc-admin` exists, so CI stays green without it. To run
that check locally instead, use `../gc-admin/scripts/ci.sh`, which covers both
repos when they are checked out side by side.

Component tests are not set up. This app is on React 16.8, so
`@testing-library/react` would need to be v11/v12 — v13+ requires React 18.

---

## Developing on a remote or headless box

Forward the ports rather than binding the dev servers to `0.0.0.0`:

```bash
ssh -N -L 3000:127.0.0.1:3000 -L 3001:127.0.0.1:3001 \
       -L 3002:127.0.0.1:3002 -L 8000:127.0.0.1:8000 user@host
```

**Use `127.0.0.1`, not `localhost`, as the forward destination** — it resolves on the remote
side, where `localhost` often prefers `::1` while the dev servers listen on IPv4. The symptom is
`channel N: open failed: connect failed` and a blank page.

Binding to `0.0.0.0` is not a workaround: `REACT_APP_BASE_API_DEV` and
`REACT_APP_RULE_ENGINE_URL` are compiled into the bundle as `localhost` URLs and resolve in the
*viewer's* browser, and the Rule Engine's CORS allowlist only covers `localhost`. Neither app
has any authentication, so nothing here should be exposed beyond loopback.

---

## More

- [`ARCHITECTURE.md`](ARCHITECTURE.md) — Redux state atlas, the sentence/clause model, §7 on the builder, gotchas
- [`ABOUT-THE-STUDENT-APP.md`](ABOUT-THE-STUDENT-APP.md) — non-technical overview
- [`gc-admin/mock-backend/README.md`](https://github.com/humanities-ai/gc-admin/blob/main/mock-backend/README.md) — mock API route table
- Bootstrapped with [Create React App](https://github.com/facebook/create-react-app)
