# AGENTS.md — gc

Read by Claude Code (via CLAUDE.md), Codex and other agents. Project facts only; how agents work
(verify, specs, safety) comes from the web agent kit's rules.

## What this is
**Grammar Cruncher (GC)** — a University of Florida German-language learning tool, and one half of
**TDP — True Digital Poesis**. The other half, the **Event Cruncher Stylus (ECS)**, is a separate
application not in this repo; the only seam is the student app's export file (see "ECS contract").

- **Instructors** (`apps/admin`) author the dictionary, vocab lists, courses, sections and
  assignments. Admin is the **only writer** in the system.
- **Students** (`apps/student`) open an assignment by deep link, build German sentences clause by
  clause from the vocab baskets with live feedback, then copy the result or export JSON for ECS.
  The student app never POSTs, PUTs or DELETEs.
- Admin's assignment-list **Preview** opens `{REACT_APP_STUDENT_URL}/assignment?c=…&s=…&a=…` — the
  student app's real rendering is the only way to see what an instructor built.

Read the per-app deep docs before non-trivial work: `apps/<app>/ARCHITECTURE.md` (each app's
`README.md` is the runbook; `ABOUT-THE-*.md` are the non-technical companions). Stale in them: both
say "there are no test files" (§13 admin, §12 student) — there are; and the student header says
"CRA 3.0.1" (it is react-scripts 5.0.1; its §12 is right).

## Layout
npm-workspaces monorepo. The apps were separate repos (`humanities-ai/gc-admin`, `gc-student`)
until 2026-10-18; their histories are rewritten under `apps/`; `scripts/` came from `apps/admin`
(use `git log --follow`).

| Path | Owns |
|---|---|
| `apps/admin` (`gc-admin`) | Instructor app. Also `mock-backend/`: zero-dependency stand-in for the backend API that **both** apps use locally (:3002). |
| `apps/student` (`gc-student`) | Student app. |
| `apps/api` (`gc-api`) | The production backend API: Node (no framework) and MySQL, replacing the external GC API. Same contract as the mock (`mock-backend/README.md`) plus `/healthz`, header auth, referential integrity. Owns `migrations/`, `bin/` (`migrate`, `import`, `export`, `seed`), and its own runbook in `README.md`. Not used by the apps locally (see the diagram). |
| `services/rule-engine` | The Rule Engine: FastAPI + spaCy German NLP service **both** apps use (:8000). Python, not an npm workspace. Its runbook is its `README.md`. It used to live inside the student app; `git log --follow` reaches the older history. |
| `packages/` | Shared code. **Empty** — nothing is extracted; the apps keep drifted copies of the same files (`httpUtils.js`, `AutoComplete/`, `PartOfSpeech/`, SCSS partials). A fix to one copy does not reach the other. |
| `scripts/` | `dev.sh` (whole stack, loopback only), `ci.sh` (CI locally), `contract.sh` (backend contract check; `--target api` runs it against gc-api), `test-db.sh` (gc-api's database tests in a throwaway MySQL). |
| `deploy/` | How production will run: three image Dockerfiles, compose files, the dev proxy, env templates, the VM updater and backup (`vm/`). Runbook: its `README.md`. |

Neither app imports the other. The real cross-app contracts are the backend API (pinned by
`mock-backend/verify.js`, which also runs against gc-api), the Rule Engine's four endpoints, and the ECS export.
**Dev backend vs production backend:** locally the apps talk to the mock on :3002. Production is meant to
talk to gc-api on MySQL, which replaces the external API; gc-api's differential test pins it to the mock.

```
apps/admin (3000) ──writes──▶ GC backend API ◀──reads── apps/student (3001)
                              (production: apps/api on MySQL; locally: apps/admin/mock-backend on :3002)
       └──────────▶ Rule Engine (8000) ◀──────────┘   spaCy · german-nouns · de.wiktionary · DeepL · Claude Haiku
```

```bash
npm ci                                  # one root lockfile; Node 20.20.2 / Python 3.12.14 via mise.toml
cp apps/admin/.env.example apps/admin/.env; cp apps/student/.env.example apps/student/.env
scripts/dev.sh start                    # dev.sh and ci.sh create a missing .env themselves
npm test | npm run lint | npm run build # both apps (builds sequential); npm run ci = scripts/ci.sh [--quick]
npm run <script> -w gc-admin            # one app (or -w gc-student, -w gc-api); e.g. test:mock, mock-backend:verify
scripts/test-db.sh                      # gc-api database, differential and contract suites; needs Docker
cd apps/admin && npx react-styleguidist server            # live component docs
cd services/rule-engine && python -m venv .venv && ./.venv/bin/pip install --require-hashes -r requirements.txt -r requirements-dev.txt
./.venv/bin/uvicorn main:app --port 8000 # from services/rule-engine/ (cwd matters for its .env)
```

## Stack and conventions
- **Versions differ — never assume parity.** admin: react-scripts **3.0.1** (webpack 4, jest 24,
  eslint 5); student: **5.0.1** (webpack 5, jest 27, eslint 8). Shared deps mostly resolve to
  different versions (axios 0.19 vs 1.19, react 16.8.6 vs 16.13.1, …). Student only: SCSS `url()`
  resolves against the declaring partial (`../../assets/…` in `styles/components/`), and the dev
  overlay surfaces unhandled promise rejections.
- **React 16.8 class components throughout.** No hooks, no function components.
- **`actions/` and `reducers/` are parallel trees** (`components/`, `forms/`, `HTTP-requests/`,
  `pages/`, `routes/`); a new slice goes in both. **All action type strings live in
  `src/actions/types.js`** as namespaced objects — no string literals elsewhere.
- **Two HTTP surfaces, kept separate.** Backend API: *always* through `apiParser()` in
  `src/utils/httpUtils.js`. Rule Engine: bare `axios` against `REACT_APP_RULE_ENGINE_URL`, never
  through `apiParser`; optional — both apps degrade gracefully when it is down.
- **`devParam` trap:** `apiParser` appends `REACT_APP_HASH_DEV` as a query string in dev; if the
  endpoint already has one, pass `devParam: "&"` (callers: `getSpecificWord` in both apps, both
  admin bulk-import paths).
- **SCSS is global and BEM-ish**, partials imported in fixed order by `main.scss`; no CSS modules.
  New component classes carry their own prefix (student 2.0 builder: `cs__`). `rem` on a 10px root.
- **Failures are alerts, not exceptions.** No error boundaries; a rejected request skips the rest
  of the thunk chain and the alert banner is the only signal. Admin installs an axios interceptor
  (`index.js`, `utils/backendErrors.js`) that alerts on any rejected **backend** request (401/403/413/5xx,
  no response); Rule Engine calls are excluded. Before it, a rejected request showed nothing.
- `NODE_OPTIONS=--openssl-legacy-provider` is in every app script and must stay. `node-sass` is a
  package alias for `sass`. `npm run typecheck` does nothing (no TypeScript).

**Admin:** everything is `/admin`-prefixed (`package.json` `homepage` *and* `routes/index.js` — change
both or neither; `http://localhost:3000/` is NotFound). `src/components/` is a real design system
(22 styleguidist docs; `styleguide/` is a committed build — regenerate, don't edit). Pages pass
`title`/`primaryBTN` to `PageTemplate`, never render their own `<h1>`. The **options/selection
idiom** in `reducers/forms/dictionaryReducer.js`: every attribute is `xOptions` (legal values,
render the radios) + `xSelection` (**always an array**; checkboxes are booleans by length) — add
values in the reducer, and new fields must follow it or `postActions.js` can't build payloads.
**Four-beat writes** in `post/put/deleteActions.js`: request → `UPDATE_ALERT` → refetch the
collection → set the form's `submitted` flag (the form `<Redirect>`s on it). Word edits PUT to
`word/{originalPos}/{id}` with the *new* POS in the body. `GET word/spelling?spelling=X` returns
POS-keyed buckets, several entries per bucket possible. Vocab lists are POSTed at step 0 and PUT at
step 2 (abandoning leaves an empty list). Only three vocab buckets exist (articles, prepositions,
pronouns all go to `modifierlist` with a `pos` field). **Two unrelated "Bulk Add"s**: the
dictionary's (calls the Rule Engine, imports thin placeholders) and the vocab list's (dictionary
lookups only) — name which.

**Student:** navigation state is query params (`c`, `s`, `a`, `bypass=true`); with the mock seeded,
`/assignment?c=2&s=3&a=201` works. `state.assignment.sentence` is an **object keyed by position**;
cleared slots store `text: []` — guard with `text.length > 0 && text[0] !== ""`. The loading gate is
`Array.isArray(assignment)` (initial state `[]`) — don't "fix" it to `{}`. **`pages/Assignment/
ConstructSentence.jsx` is the app** (three-column builder, HTML5 drag-and-drop, chip editing,
`staged` vs `clauses`); read `ARCHITECTURE.md` §7 first — mousedown-preventDefault activation, the
off-by-one index corrections, always-rendered drop zones and atomic `handleLockClause` all regress
if "simplified". ~1,800 lines are unreachable 1.0 legacy (§9 maps it; it includes
`accessibilityPlugin.js`, the only keyboard dragging). Commented-out code here is load-bearing
context. Nothing is persisted. No debounce: every chip edit/drop fires one DeepL and one Claude
Haiku call; `getExamples` has a sequence guard, `getTranslation` doesn't.

**Rule Engine** (`services/rule-engine/main.py`, runbook in its `README.md`): `/word-info` (spaCy `de_core_news_md`),
`/paradigm` (german-nouns; verbs scraped from de.wiktionary; `{type: "unsupported"}` otherwise),
`/translate` (DeepL), `/examples` (Claude Haiku, three A1–B1 continuations), plus `/healthz`. All GET.
CORS comes from `CORS_ORIGINS` (`rules/settings.py`): unset means `localhost:3000` and `:3001` in
development, and production requires it set and empty. Production also needs the identity header on
`/translate` and `/examples` (401) and rate-limits them per identity (429). One uvicorn worker only:
the limiter and the Wiktionary cache are in-process. Admin uses the first two; student all four.

### Testing
`agent-verify fast` runs each affected app's lint + Jest (admin 218, student 113), gc-api's lint + unit
tests (`npm test -w gc-api`, `test/unit/`: 508; no database), and always the mock
backend's `node:test` suite (119: 17 server, 28 for `verify.js`, 74 recycle contract; via `EXTRA_FAST_CMD`), then `node --test deploy/vm/test/` (the deploy scripts against a stubbed `docker`,
plus `docker compose config` checks that need the CLI and no daemon), 369 tests.
`agent-verify full` adds gc-api's property tests (`test:property`, 16). **`scripts/test-db.sh` is part of
done for any change under `apps/api`**: it needs Docker, starts a throwaway MySQL, and runs the db (133),
differential (13) and contract (14) steps; its last line is the verdict (`test-db: PASS db=133 differential=13 contract=14`).
Root `npm test` and `npm run lint` do include gc-api's unit tests and lint (every workspace's `test:ci`/`lint`), but not `test:property`, `test:db` or `test:differential`. `scripts/ci.sh` (so `npm run ci`) runs per-app commands for admin, the mock backend and student only and does **not** cover gc-api; `api.yml` does. `agent-verify e2e` runs
`scripts/contract.sh` (14 live calls), then the browser suite below. **No component tests**
(React 16.8 would need `@testing-library/react` v11/v12; not installed), and
the Rule Engine has a pytest suite in `services/rule-engine/tests/` (331 unit, 14 model). agent-verify's
Python step runs the unit suite when a change touches that directory (it is not in `EXTRA_FAST_CMD`);
the model suite (real spaCy model, ~650 MB; `pytest -m model`) runs in `rules.yml` and by hand. Unit
tests and `verify.js` read each app's `.env`, or its `.env.example` when `.env` is missing or
hidden; `REACT_APP_HASH_DEV` must stay non-empty
(`httpUtils.test.js` asserts production URLs omit it). Admin lint gates on errors only
and is warning-clean; student lint runs with `--max-warnings 0`, so any warning fails it. Under
`CI=true` (GitHub, agent-verify) CRA 5 also turns warnings into **build errors**.

**Browser e2e** (`e2e/`, workspace `gc-e2e`, Playwright + headless Chromium; spec
`docs/specs/browser-e2e/`). **Run `npm run test:e2e` (or `agent-verify e2e`) before calling a UI
change done**, and add or extend a spec in `e2e/tests/` for the journey you changed.
- `npm run test:e2e` starts its own stack and stops it afterwards. Already-running servers on these
  ports are reused:

  | Service | e2e port | dev port (`scripts/dev.sh`) |
  |---|---|---|
  | mock backend | 3102, scratch data `e2e/.data/mock.json`, reseeded when started | 3002 |
  | admin | 3100 (`/admin`) | 3000 |
  | student | 3101 | 3001 |

  The Rule Engine is never started (both apps degrade). The first compile takes about a minute.
- Projects: `setup` (checks the mock serves the seed), then `student` and `admin` (each with its own
  `baseURL`). The cross-app flow (admin adds a course → the student picker lists it) lives in
  `admin`. One test: `npm run test:e2e -- --project=student -g "deep link"`. Server output:
  `E2E_SERVER_LOGS=1`.
- **No test accounts, `storageState` or `.env.test`.** Neither app has a login, and the suite reads
  only each app's `.env.example`. When auth exists, the setup project is where per-role logins go
  (design.md, "Later: auth").
- On failure: trace + screenshot in `e2e/test-results/`, HTML report in `e2e/playwright-report/`
  (`npx playwright show-trace <zip>`). To view the report from a laptop, run
  `cd e2e && npx playwright show-report --host "$(tailscale ip -4)"` (port 9323). Never use
  `--host 0.0.0.0` (see "Never").
- **Exploring.** The Playwright MCP (user-scope `playwright`, headless) drives a real browser
  interactively. Use it to explore or debug a flow, then turn a useful flow into a spec here. It
  runs outside Claude Code's sandbox, so it sees only servers started outside it: the dev stack on
  3000/3001 (`scripts/dev.sh start`), not ones a sandboxed command started. Point it only at
  localhost, never at `grammarcruncher.languages.ufl.edu`.
- **Accessibility (WCAG 2.1 AA; spec `docs/specs/title-ii-ada/`).** `e2e/tests/<app>/a11y/axe.spec.ts`
  runs axe (tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`; no rule disabled, nothing excluded) on
  every page state in `e2e/a11y/inventory.ts`, at 1280 and 320 px. All a11y specs put `a11y` in
  their titles: `npm run test:e2e -- -g a11y` runs them all, and
  `npm run test:e2e -- --project=student -g "builder-empty@320"` runs one state.
  - `e2e/a11y/pending.ts` is the rule baseline (D-1): for each `<app>/<state>@<width>` key, the axe
    rule IDs it still fails, one per line, with the task expected to fix it. A state must fail
    exactly its listed rules (none if unlisted). **It only shrinks:** when a fix makes a rule pass,
    delete its line (the run fails until you do). **A new failing rule is fixed, never added.**
  - New inventory states must pass with no `pending.ts` entry. Each state's `ready` waits on a
    locator that proves the state, never a timeout.
  - The Rule Engine is never called: states run with it refused, or with `ruleEngine: 'fixtures'`
    answered from the synthetic JSON in `e2e/a11y/fixtures/` (`routeRuleEngine`, which also returns
    the requests for call counts). Requests to any non-local host are aborted.

CI (GitHub Actions, path-filtered): `admin.yml` (lint, tests, mock tests, build), `student.yml`
(lint, tests, build), `rules.yml` (Rule Engine unit and model suites), `contract.yml` (contract
check), `api.yml` (gc-api lint, unit, property and `scripts/test-db.sh`; the runner has Docker), `verify.yml` (gitleaks). The JS jobs install one
workspace (`npm ci -w gc-<app>`) and copy `.env.example` to `.env`. None needs secrets.

## Data and environments
- **Content lives behind the backend API.** Today's production API is external
  (`https://grammarcruncher.languages.ufl.edu/api`); `apps/api` (gc-api, MySQL) is its replacement and is not
  yet what production runs. Locally, the mock backend serves seeded synthetic
  data from `mock-backend/data.json` (gitignored); `npm run mock-backend:reset -w gc-admin` reseeds.
  Agents use only the mock backend, plus a throwaway MySQL through `scripts/test-db.sh`. gc-api reads
  `DATABASE_URL` and its other settings from `process.env` only (no `.env`); see `apps/api/README.md`.
  Never point gc-api, `migrate`, `import --replace` or `seed` at a hosted database.
- **Which API a build talks to:** `apiParser` uses the dev host (`REACT_APP_BASE_API_DEV`, :3002)
  only under `NODE_ENV=development` or `REACT_APP_DEV_HARDSET=true`. **Any production build talks to
  the production API** (`npm run build`; the `gc-web` image is built with relative URLs instead:
  `deploy/web.Dockerfile`), and it has no authentication.
- `.env` files are never committed (`.gitignore`; purged from imported history). Each app's
  `.env.example` holds the public build-time `REACT_APP_*` values; `REACT_APP_HASH_DEV` (dev API
  token) is a placeholder the mock ignores. `services/rule-engine/.env` holds `DEEPL_API_KEY` and
  `ANTHROPIC_API_KEY` (without them `/translate` and `/examples` answer `no_key`); it also reads
  `RULES_ENV`, `CORS_ORIGINS`, `ANTHROPIC_MODEL`, `MAX_SPELLING_LEN`, `MAX_TEXT_LEN`,
  `RATE_LIMIT_PER_MIN`, `IDENTITY_HEADER` and `WIKIMEDIA_CONTACT` (defaults and the refuse-to-start
  rules: the service's `README.md`); `load_dotenv()` resolves against the cwd, so start uvicorn from `services/rule-engine/`. Agents never read any of these. Inside Claude Code's sandbox they're unreadable anyway, so
  agent-verify exports the `.env.example` values instead (`ENV_FALLBACK_FROM` in `.kit/verify.env`),
  and `verify.js` (the contract check) does the same itself, printing a `note:` line.
- Run the stack with `scripts/dev.sh start|status|stop [svc]|logs <svc>` (mock 3002, rules 8000,
  admin 3000/admin, student 3001). Start the mock backend first or every list is empty.

## Deploy
Two paths until cutover. **Today:** `bitbucket-pipelines.yml` (slated for replacement) triggers the
`gc-admin-built-files` and `gc-student-built-files` pipelines, which publish admin to
`grammarcruncher.languages.ufl.edu/admin/` and student to the site root. **After cutover:** a push to
`main` runs `.github/workflows/publish.yml`, which tests, builds `gc-web`, `gc-api` and `gc-rules`,
pushes `sha-<sha>` to GHCR, smoke-tests them and moves `main`; the UF VM's `gc-update.timer` polls for
that tag. Runbook: `deploy/README.md`. No preview deploys exist; agents make none, and can't build
images, because the sandbox has no Docker socket. `npm run deploy` in admin points at a `test.sh` that
doesn't exist.

## Never
- Never send requests to `grammarcruncher.languages.ufl.edu`, and never serve the output of
  `npm run build` locally: built from `.env.example`, it talks to the production API. Both are in
  `.kit/deny-commands`. The `gc-web` image is the exception: `deploy/web.Dockerfile` builds with `/api`
  and `/rules`, so its API and Rule Engine calls go only to the origin that served it (R3, enforced by
  `deploy/check-bundle.sh`). Booting it locally through `deploy/compose.dev-proxy.yml` on 127.0.0.1 is
  allowed; agents can't, because the sandbox has no Docker socket.
- Never bind a service to `0.0.0.0` or `::`. Neither app has auth, and dev boxes have public IPs. URLs
  compiled into the bundle resolve in the viewer's browser, and the CORS allow-list is
  `localhost`-only. Forward ports over SSH to `127.0.0.1` (not `localhost`, which can be `::1`).
  Inside a container it's required, so the proxy can reach the service on the compose network; that
  isn't a host bind. `deploy/compose.yml` publishes no host port for `web`, `api` or `rules`, and
  `deploy/smoke.sh` checks it.
- Never delete/regenerate `package-lock.json`, `npm dedupe` or `npm audit fix --force`. Nothing is
  hoisted (root `node_modules` holds only the two workspace links), and CRA 3's preflight aborts
  admin's build if it finds a different `webpack`/`jest`/`eslint`/`babel-*` higher in the tree.
  Add deps with the tested recipe, **not** `npm install <pkg> -w gc-<app>` (on a new workspace that does
  nothing; otherwise it hoists, 101 packages including `eslint`): declare the dependency by hand in the
  workspace's `package.json`, then run `npm install --package-lock-only --install-strategy=nested --no-audit --no-fund`
  from the repo root with **no `-w`** (mise's npm 10.8.2), then check `ls node_modules` shows only workspace links.
- Never upgrade or align dependencies between the apps unless that is the task.
- Never run two production builds at once, or a build beside the dev stack, on a small box. The
  Rule Engine is ~600MB (`dev.sh stop rules`). A heap ceiling means calling the binary directly:
  `NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400" ./node_modules/.bin/react-scripts build`.

## Known traps
- **The ECS `mapping` contract.** Each assignment position carries a `mapping` (`WHO`, `WHAT`,
  `WHERE`, `WHEN`, `HOW`, `WHY`) set in admin; the student export groups slot text by it into
  `gc-export-{assignmentId}.json` (`source: "grammar_cruncher"`). **A blank or unknown mapping is
  silently dropped from the export.** Admin's assignments reducer seeds six defaults, but a seventh
  position gets `mapping: ""` (a unit test pins this). Highest-leverage validation gap here. The
  student **ECS Switch** button is permanently disabled; the downloaded file is the whole integration.
- No authentication anywhere: admin has no login; the student app's only access control is the
  `c`/`s`/`a` consistency check in `pages/Assignment/index.js`. Access control is a deployment concern.
- `http://localhost:3000/` is NotFound — admin lives at `/admin`.
