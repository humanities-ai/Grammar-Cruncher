# CLAUDE.md

Guidance for AI agents (and humans) working in this repository.

## What this is

**Grammar Cruncher (GC)** — a University of Florida German-language learning tool, and one half
of **TDP — True Digital Poesis**. The other half, the **Event Cruncher Stylus (ECS)**, is a
separate application not in this repo; the only seam between them is the student app's export
format (see "The ECS `mapping` contract").

An npm-workspaces monorepo:

| Path | What |
|---|---|
| `apps/admin` (workspace `gc-admin`) | Instructor authoring app. The **only writer** in the system. Also holds `mock-backend/`, the local stand-in for the backend API that **both** apps use. |
| `apps/student` (workspace `gc-student`) | Student sentence-builder. Read-only against the backend. Also holds `rule-engine/`, the FastAPI + spaCy German NLP service **both** apps use. |
| `packages/` | Shared code. Empty — nothing has been extracted yet; the apps keep their own copies. |
| `scripts/` | `dev.sh` (run the whole stack), `ci.sh` (run CI locally). |
| `demo/` | Docker bundle: both apps, mock backend and Rule Engine behind one port. |

The apps were separate repos (`humanities-ai/gc-admin`, `humanities-ai/gc-student`) until
2026-10-18. Their full histories are here, rewritten under `apps/admin` and `apps/student`;
`scripts/` and `demo/` came from `apps/admin`, so use `git log --follow` on them.

**Read the per-app deep docs before non-trivial work:** `apps/admin/ARCHITECTURE.md` and
`apps/student/ARCHITECTURE.md`. Each app's `README.md` is the runbook; `ABOUT-THE-*.md` are the
non-technical companions. Two claims in the ARCHITECTURE docs are stale: both say "there are
no test files" (§13 admin, §12 student) — there are, see Testing — and the student doc's
header says "CRA 3.0.1" (it is react-scripts 5.0.1; its §12 is right).

## Commands

Run from the repo root unless noted.

```bash
npm ci                                            # install both apps (one root lockfile)
cp apps/admin/.env.example apps/admin/.env        # .env is never committed
cp apps/student/.env.example apps/student/.env

scripts/dev.sh start     # mock(3002) rules(8000) admin(3000) student(3001)
scripts/dev.sh status    # what is up, on which port, using how much memory
scripts/dev.sh stop [svc]
scripts/dev.sh logs rules -f
# services: mock  rules  admin  student

npm run build            # both apps, sequentially
npm test                 # both apps' Jest suites, then the mock backend's node:test suite
npm run lint             # eslint in both apps
npm run ci               # scripts/ci.sh: everything CI runs (--quick skips builds)
npm run <script> -w gc-admin    # any app script in one app (or -w gc-student)
```

`dev.sh` and `ci.sh` create a missing `.env` from `.env.example` themselves.

Individually, from an app directory:

```bash
cd apps/admin && npm run mock-backend        # http://localhost:3002 — start FIRST, or every list is empty
cd apps/admin && npm run mock-backend:reset  # discard local edits, reseed
cd apps/admin && npm start                   # http://localhost:3000/admin   (NOT / — see below)
cd apps/admin && npx react-styleguidist server   # live component docs
cd apps/student && npm start                 # http://localhost:3001  (PORT hard-coded in the script)

cd apps/student/rule-engine                  # http://localhost:8000
python -m venv venv && ./venv/bin/pip install -r requirements.txt   # pulls the de_core_news_md spaCy model
./venv/bin/uvicorn main:app --port 8000      # run FROM THIS DIRECTORY — see Secrets
```

`NODE_OPTIONS=--openssl-legacy-provider` is baked into every app npm script and must stay.
`node-sass` in both apps' `package.json` is a **package alias for `sass`**, not the real
node-sass. `npm run typecheck` exists but does nothing: neither app has TypeScript.

Toolchain: Node **20.20.2** and Python **3.12.14**, pinned in `mise.toml`.

## Dependencies — read before touching package.json or the lockfile

The apps are on different toolchains and **do not share installed packages**:

- `apps/admin`: react-scripts **3.0.1** (webpack 4, jest 24, eslint 5)
- `apps/student`: react-scripts **5.0.1** (webpack 5, jest 27, eslint 8)

Most dependencies they both list resolve to different versions (axios 0.19 vs 1.19, uuid 3 vs
14, react 16.8.6 vs 16.13.1, …).

The root `package-lock.json` was built by merging the two old lockfiles **without
re-resolving**, and nothing is hoisted: every package lives in `apps/<app>/node_modules`, and
the root `node_modules` holds only the two workspace links. This is load-bearing — CRA 3's
preflight check aborts `apps/admin`'s build if it finds a different `webpack`, `jest`,
`eslint`, `babel-jest`, `babel-loader`, `babel-eslint` or `webpack-dev-server` higher in the
tree.

- **Never delete and regenerate `package-lock.json`**, and never run `npm dedupe`. A fresh
  resolution hoists shared packages to the root, breaking the admin build and silently
  upgrading dependencies.
- Add a dependency with `npm install <pkg> -w gc-admin` (or `-w gc-student`), then check that
  `ls node_modules` at the root still shows only `gc-admin` and `gc-student`.
- **Never run `npm audit fix --force`.** It rewrites admin off react-scripts 3 and breaks the
  build. The ~199 (admin) / ~43 (student) advisories are almost entirely in the build
  toolchain, not shipped code.
- Do not upgrade dependencies or align versions between the apps unless that is the task.

Do not assume parity between the apps. In `apps/student` only (webpack 5): SCSS `url()` paths
resolve against the declaring partial (so `../../assets/…` in `styles/components/`), and the
dev overlay surfaces unhandled promise rejections.

## Testing and CI

48 tests: 20 in `apps/admin` (Jest), 13 in `apps/student` (Jest), 15 in the mock backend
(`node:test`). Plus `npm run mock-backend:verify -w gc-admin`, a 13-call contract check of
every endpoint both apps use, against a running mock backend (`ci.sh` starts one). They cover
pure logic and API contracts only; **there are no component tests.** Both apps are on React
16.8, so `@testing-library/react` would have to be v11/v12 (v13+ needs React 18); neither app
has it installed.

The unit tests read `.env` — a missing one fails them. `REACT_APP_HASH_DEV` in
`.env.example` is a placeholder that must stay non-empty: admin's `httpUtils.test.js` asserts
production URLs do not contain it, and every string contains `""`.

**Lint gates on errors, not warnings.** `apps/admin` is warning-clean; `apps/student` has 16
`import/no-anonymous-default-export` warnings. Adding `--max-warnings 0` turns CI red.

GitHub Actions, `.github/workflows/`, path-filtered:

| Workflow | Runs | Triggered by changes to |
|---|---|---|
| `admin.yml` | lint, unit tests, mock backend tests, build | `apps/admin/**`, `packages/**`, root `package.json`/lockfile, itself |
| `student.yml` | lint, unit tests, build | `apps/student/**`, `packages/**`, root `package.json`/lockfile, itself |
| `contract.yml` | mock-backend contract check across both apps | either app, `packages/**`, itself |

Each job installs only its own workspace (`npm ci -w gc-<app>`) and copies `.env.example` to
`.env`. `student.yml`'s build step sets `CI=false`: under `CI=true` CRA 5 turns the 16 lint
warnings into build errors. Remove that override once the warnings are fixed. No workflow
needs secrets.

## Running it — loopback only

`dev.sh` binds every service to `127.0.0.1`. **Do not bind to `0.0.0.0`** to reach a dev box
remotely; forward the ports over SSH instead (use `127.0.0.1`, not `localhost`, as the forward
destination — `localhost` can resolve to `::1`, where nothing listens). Binding wider breaks
and is unsafe:

1. `REACT_APP_BASE_API_DEV` (`http://localhost:3002`) and `REACT_APP_RULE_ENGINE_URL`
   (`http://localhost:8000`) are compiled into the bundle and resolve *in the viewer's
   browser*, so from any other origin every list is empty.
2. The Rule Engine's CORS allowlist is exactly `["http://localhost:3000",
   "http://localhost:3001"]` (`apps/student/rule-engine/main.py`).
3. Neither app has authentication. Anyone who reaches the admin dev server can create, edit
   and delete content.

On a small machine: never run two production builds at once, or a build next to a dev
server. The Rule Engine is ~600MB resident (spaCy's model); `scripts/dev.sh stop rules` frees
the most memory. The app `build` scripts hard-set `NODE_OPTIONS`, so a heap ceiling means
calling the binary directly:
`NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400" ./node_modules/.bin/react-scripts build`
from the app directory.

## Architecture

### Data flow

```
apps/admin (3000) ──writes──▶ GC backend API ◀──reads── apps/student (3001)
                              (real, external — or
                               apps/admin/mock-backend on :3002 locally)
       │                                                               │
       └──────────▶ Rule Engine (8000) ◀────────────────────────────────┘
                    spaCy · german-nouns · de.wiktionary · DeepL · Claude Haiku
```

Everything a student sees was authored in `apps/admin`. The student app never POSTs, PUTs, or
DELETEs. Admin's assignment-list **Preview** action opens
`{REACT_APP_STUDENT_URL}/assignment?c=…&s=…&a=…` — the student app's real rendering is the
only way to see what you built.

**Two HTTP surfaces, kept strictly separate in code:**

- **Backend API** — all content. *Always* through `apiParser()` in `src/utils/httpUtils.js`
  (each app has its own copy).
- **Rule Engine** — all linguistics. Bare `axios` against `REACT_APP_RULE_ENGINE_URL`. Never
  through `apiParser`. Optional: both apps degrade gracefully when it is down.

### `apiParser` and the `devParam` trap

`apiParser(resource, { param2, param3, devParam })` builds every backend URL and appends
`REACT_APP_HASH_DEV` as a query string in dev. **If the endpoint already carries a query
string you must pass `devParam: "&"`** or the URL gets two `?` and the dev API rejects it.
Callers that need it: `getSpecificWord` in both apps, and both bulk-import paths in admin.

### Shared conventions across both apps

- **React 16.8 class components throughout.** No hooks, no function components. Match it.
- **`actions/` and `reducers/` are parallel trees** — `components/`, `forms/`,
  `HTTP-requests/`, `pages/`, `routes/`. A new slice goes in both.
- **All action type strings live in `src/actions/types.js`** as namespaced objects consumers
  destructure. There are no action-type string literals anywhere else; keep it that way.
- **SCSS is global and BEM-ish**, partials under `src/styles/` imported in a fixed order by
  `main.scss` (`abstracts/variables` → `base/*` → `components/*` → `pages/*`). No CSS modules,
  no styled-components — a new component's classes must carry their own prefix (the student
  2.0 builder uses `cs__`). `rem` against a 10px root: `1.5rem` is 15px.
- **Failures are alerts, not exceptions.** There are no error boundaries. A rejected request
  silently skips the rest of the thunk chain; the only user signal is the alert banner.
- **No authentication anywhere.** Admin has no login at all; the student app's only access
  control is the `c`/`s`/`a` consistency check in `pages/Assignment/index.js`. Access control
  is entirely a deployment concern.
- **Code is duplicated between the apps, not shared.** Same-path files under each `src/`
  (`httpUtils.js`, `AutoComplete/`, `PartOfSpeech/`, many SCSS partials) have drifted to
  different degrees. A fix to one app's copy does not reach the other.

### apps/admin specifics

- **Everything is `/admin`-prefixed** — `package.json`'s `homepage` field *and* the hard-coded
  prefixes in `routes/index.js`. Changing one without the other breaks asset paths or routing.
  `http://localhost:3000/` renders NotFound.
- **The options/selection idiom.** In `reducers/forms/dictionaryReducer.js`, every
  grammatical attribute is a pair: `xOptions` (legal values, which also render the radio group)
  and `xSelection` (**always an array**, even for single-select; checkboxes encode booleans as
  array length). Hence payload code like `!weakSelection.length ? 0 : 1` and
  `genderSelection[0].toLowerCase()`, and `published: publish.length`. Adding a grammatical
  value means editing `xOptions` in the reducer, not the form component. Any new field must
  follow the idiom or the payload builders in `postActions.js` won't know how to read it.
- **The four-beat write pattern** in `postActions.js` / `putActions.js` / `deleteActions.js` —
  fire request → dispatch `UPDATE_ALERT` → refetch the affected collection → set the form's
  `submitted` flag (which is what the form watches to `<Redirect>`). New writes must match it.
- **Word edits need the original POS**: PUT goes to `word/{originalPos}/{id}` with the *new*
  POS in the body. A form that loses `originalPOS` PUTs to the wrong path.
- **A spelling is not a word.** `GET word/spelling?spelling=X` returns POS-keyed buckets, and
  one spelling can have several entries in one bucket.
- **Vocab lists are created before they are filled** (POST at step 0, PUT at step 2), so
  abandoning `AddVocabList` leaves an empty list on the server.
- **Only three vocab buckets exist** — articles, prepositions and pronouns all route into
  `modifierlist` (which carries a `pos` field to remember what they were) because the student
  app has exactly three baskets.
- **`src/components/` is a real design system** — check it before building UI. 22 components
  ship react-styleguidist `.md` docs; `styleguide.config.js` sets `ignore: ["**/*.jsx"]` so
  only `index.js` entry points appear. `styleguide/` is a committed build of those docs.
- Pages never render their own `<h1>` or primary button — they pass `title`/`primaryBTN` to
  `components/PageTemplate`, which dispatches them into `state.header`.
- **Two unrelated features are both called "Bulk Add"**: the dictionary's (calls the Rule
  Engine, imports deliberately thin placeholder entries) and the vocab list's (does *not* call
  the Rule Engine — looks words up in the existing dictionary). Be specific about which.
- `npm run deploy` points at a `test.sh` that does not exist.

### apps/student specifics

- **All navigation state is in query params**, not path segments: `c` (course), `s` (section),
  `a` (assignment), `bypass=true` (skip Directions). With the mock backend seeded,
  `http://localhost:3001/assignment?c=2&s=3&a=201` is a working deep link.
- **`state.assignment.sentence` is an object keyed by position index, not an array.** The
  clear sentinel: `updateSentence(idx, [""], idx)` stores `text: []`. Consumers must guard
  with `text.length > 0 && text[0] !== ""` (see `ConstructSentence.posHasWords()`).
- **The loading gate is an array-vs-object sniff.** `getReducer` initializes `assignment: []`,
  and `ConstructSentence` treats `Array.isArray(assignment)` as "still loading". Do not
  "fix" the initial state to `{}` without updating the check.
- **`pages/Assignment/ConstructSentence.jsx` is the app** — the three-column builder, HTML5
  drag-and-drop (*not* the Muuri system in `components/DragAndDrop/`), chip editing, and the
  two-phase clause composer (`staged` vs `clauses`). `ARCHITECTURE.md` §7 documents several
  deliberate, fragile choices — mousedown-with-preventDefault slot activation, the
  off-by-one index corrections, always-rendered drop zones, the atomic `handleLockClause` —
  each of which regresses if "simplified". Read it before touching that file.
- **Roughly 1,800 lines are unreachable 1.0 legacy** (`PhraseBuilder.js`, `DragAndDrop/`,
  `Tray/`, `Dictionary/`, `VocabList/`, `Passage/`, `FreeForm/`, `WordInfo/`, `SearchFilter/`,
  `Pagination/`, `TabList/`, and their utils), along with the deps that serve only them
  (`react-bootstrap`, `muuri`, `body-scroll-lock`, `web-animations-js`, `smoothscroll-polyfill`,
  `fuse.js`). `ARCHITECTURE.md` §9 has the full map. Deleting it would also remove
  `accessibilityPlugin.js`, the only keyboard-operable dragging in the codebase.
- **Commented-out code here is load-bearing context, not noise** — `Assignments.jsx` keeps its
  previous `getAllAssignments` implementation and `Assignment/index.js` keeps the old stepper.
- **Nothing is persisted.** Sentences die on unmount or refresh; the only outputs are the
  clipboard and the exported JSON file.
- **No debounce on live feedback** — every chip edit and drop fires one DeepL call and one
  Claude Haiku call. `getExamples` has a sequence guard against out-of-order responses;
  `getTranslation` does not.

### The ECS `mapping` contract

Each assignment position carries a `mapping`: one of the six 5W1H faces (`WHO`, `WHAT`,
`WHERE`, `WHEN`, `HOW`, `WHY`), set by the instructor in `apps/admin`. The student export
groups slot text by it into `gc-export-{assignmentId}.json` with `source: "grammar_cruncher"`.

**A position whose `mapping` is blank or not one of the six is silently dropped from the
export** — a blank mapping in admin becomes missing student work downstream. Admin's
assignments reducer seeds six defaults, but a manually added seventh position gets
`mapping: ""` (a unit test pins this current behaviour). This is the single
highest-leverage validation gap in the codebase.

The **ECS Switch** button in the student action bar is permanently `disabled` ("coming in
Phase 2.1") with no implementation behind it. The downloaded file is the entire GC↔ECS
integration today.

### Rule Engine (`apps/student/rule-engine/main.py`)

Four GET endpoints — `/word-info` (spaCy `de_core_news_md`, POS and morphology relabeled into
English teaching terms), `/paradigm` (noun declension from `german-nouns`; verb conjugation
scraped from the de.wiktionary template; `{ type: "unsupported" }` otherwise), `/translate`
(DeepL DE→EN), `/examples` (Claude Haiku, three A1–B1 sentences continuing the student's
partial sentence). CORS is allow-listed to `localhost:3000` and `:3001` — a new client origin
must be added there. Admin uses `/word-info` and `/paradigm` (dictionary autofill and bulk
add); the student app uses all four.

## Secrets and configuration

- **`.env` files are never committed** — `.gitignore` ignores `.env` and `.env.*` everywhere
  except `.env.example`. Every `.env` was also purged from the imported history. Never add one,
  and never put a real value in a `.env.example`.
- Each app's `.env.example` holds the build-time `REACT_APP_*` values the old repos committed;
  all of them end up in the browser bundle. The one non-public value, `REACT_APP_HASH_DEV`
  (dev API token, `hash=…` form), is a placeholder; the mock backend ignores it.
- `apps/student/rule-engine/.env` holds `DEEPL_API_KEY` and `ANTHROPIC_API_KEY` (template:
  `.env.example`, blank). Without them `/translate` and `/examples` return empty results and
  everything else works. `load_dotenv()` resolves `.env` against the **working directory**, so
  uvicorn must be started from `rule-engine/` or the keys silently go missing.
- The demo bundle reads its own `demo/keys.env` (gitignored); see `demo/README.md`.

## Deployment

Nothing in this repo builds for production. The root `bitbucket-pipelines.yml` (slated for
replacement) triggers the `gc-admin-built-files` and `gc-student-built-files` pipelines,
which build and publish — admin to `https://grammarcruncher.languages.ufl.edu/admin/`, student
to the site root. A production build must run `npm ci` at the root, supply the `REACT_APP_*`
variables (`cp apps/<app>/.env.example apps/<app>/.env`, or real environment variables, which
override `.env`), run `npm run build -w gc-<app>`, and publish `apps/<app>/build`. See the
root `README.md`.
