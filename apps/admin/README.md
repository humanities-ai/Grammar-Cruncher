# gc-admin — Grammar Cruncher, instructor app

The instructor-facing half of **Grammar Cruncher**, a University of Florida German-language
learning tool. Instructors build a grammatical dictionary of German words, group those words
into vocabulary lists, and publish assignments that students complete in the student app,
[`apps/student`](../student/README.md), which lives beside it in this monorepo.

This app is the **only writer** in the system — everything a student sees was authored here.

> **Deep documentation lives in [`ARCHITECTURE.md`](ARCHITECTURE.md).** Read it before any
> non-trivial change. This file is the runbook: how to get it running and what will bite you
> in the first hour.

> **Just want to see it running — for a demo, without a dev setup?** Use the Docker bundle in
> [`demo/`](../../demo/README.md) at the repo root: both apps, mock data and the Rule Engine behind one port, with
> only Docker required.

---

## Quick start

You need **Node 20** and, for the Rule Engine, **Python 3.12**. Then:

```bash
git clone <gc-repo-url> gc && cd gc
npm ci                                           # both apps, one root lockfile (npm workspaces)
cp apps/admin/.env.example apps/admin/.env       # .env is not committed
cp apps/student/.env.example apps/student/.env
```

Bring the whole stack up with one command, from the repo root:

```bash
./scripts/dev.sh start
```

| Service | URL | Lives in |
|---|---|---|
| Instructor app | **http://localhost:3000/admin** | `apps/admin` (this app) |
| Student app | http://localhost:3001 | `apps/student` |
| Mock backend | http://localhost:3002 | `apps/admin/mock-backend/` |
| Rule Engine | http://localhost:8000 | `apps/student/rule-engine` |

`scripts/dev.sh` also takes `stop`, `restart`, `status`, and `logs <service> [-f]`, and accepts
individual service names (`mock`, `rules`, `admin`, `student`). It binds everything to
`127.0.0.1` and starts services in dependency order.

If an app has no `.env` yet, `dev.sh` copies its `.env.example` into place before starting it.

### Or start things individually

```bash
cd apps/admin
npm run mock-backend      # :3002 — start this FIRST, or every list is empty
npm start                 # :3000/admin
```

---

## The three things that catch everyone

**1. The app is served under `/admin`, not `/`.** `http://localhost:3000/` renders the
NotFound page. The prefix is set in *both* `package.json`'s `homepage` field and the
hard-coded paths in `src/routes/index.js`; changing one without the other breaks either asset
paths or routing.

**2. Without a backend, every list in the app is empty.** The real Grammar Cruncher API is
external and not in this repo. For local work, `mock-backend/` is a zero-dependency stand-in
that serves the whole API surface on `:3002` — the port both apps' `.env.example` already
points at. It persists writes, so content you author here shows up in the student app. See
[`mock-backend/README.md`](mock-backend/README.md) for the route table.

**3. Never run `npm audit fix --force`.** `npm audit` reports ~199 vulnerabilities, but they
are almost entirely in the `react-scripts@3` build toolchain — they run at build time and
**none ship in the bundle**. `--force` "fixes" them by rewriting dependencies to versions with
no advisories, which in practice means resolving `react-scripts` to an empty `0.0.0`
placeholder and breaking the build outright. If it happens, recover with:

```bash
# from the repo root -- the lockfile is shared by both apps
git checkout <last-good-commit> -- apps/admin/package.json package-lock.json && npm ci
```

The only real remedy for those advisories is migrating to `react-scripts@5`, which is a
project in itself.

---

## Rule Engine (optional)

Powers dictionary autofill and bulk import. The app degrades to manual entry when it is down.
It lives in `apps/student`:

```bash
cd apps/student/rule-engine                # from the repo root
python -m venv venv                        # needs a Python that has pip — see note below
./venv/bin/pip install -r requirements.txt # pulls the de_core_news_md spaCy model
./venv/bin/uvicorn main:app --port 8000
```

`/translate` and `/examples` additionally need `DEEPL_API_KEY` and `ANTHROPIC_API_KEY` in
`rule-engine/.env` (copy `rule-engine/.env.example`); without them those two endpoints return
empty results and the rest still works.

> On Ubuntu 24.04 the system `python3` ships without `ensurepip` and has no `pip`, so
> `python3 -m venv` produces a venv you cannot install into. Use a version-managed Python
> (`mise use python@3.12`, `pyenv`, conda) — those carry their own pip.

---

## Building

```bash
npm run build     # production bundle into build/ (or `npm run build -w gc-admin` from the root)
```

`NODE_OPTIONS=--openssl-legacy-provider` is baked into every npm script and must stay — webpack 4
under CRA 3 will not start on modern Node without it. `node-sass` in `package.json` is a
package alias for `sass`, not the real node-sass.

On a small machine (≤2GB RAM), give the build an explicit heap ceiling and never run two builds
at once. The npm script hard-sets `NODE_OPTIONS`, so bypass it:

```bash
NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400" \
  ./node_modules/.bin/react-scripts build
```

The root `bitbucket-pipelines.yml` builds nothing itself — it triggers a pipeline in the
companion `gc-admin-built-files` repo, which performs the real build and publishes to
`https://grammarcruncher.languages.ufl.edu/admin/`. See the root README's "Deployment".

---

## Developing on a remote or headless box

Forward the ports to your machine rather than binding the dev servers to `0.0.0.0`:

```bash
ssh -N -L 3000:127.0.0.1:3000 -L 3001:127.0.0.1:3001 \
       -L 3002:127.0.0.1:3002 -L 8000:127.0.0.1:8000 user@host
```

Then browse `http://localhost:3000/admin` as usual.

**Use `127.0.0.1`, not `localhost`, as the forward destination.** It resolves on the remote
side, where `localhost` often prefers `::1` while the dev servers listen on IPv4 — you get
`channel N: open failed: connect failed` and a blank page.

Binding to `0.0.0.0` instead does not work anyway: `REACT_APP_BASE_API_DEV` and
`REACT_APP_RULE_ENGINE_URL` are compiled into the bundle as `localhost` URLs and resolve in the
*viewer's* browser, and the Rule Engine's CORS allowlist is only `localhost:3000`/`:3001`. It
is also unsafe — **this app has no authentication of any kind.**

---

## Tests and CI

```bash
scripts/ci.sh              # from the repo root: everything CI runs, for both apps
scripts/ci.sh --quick      # same, minus the production builds
```

Or a stage at a time:

```bash
npm run lint               # eslint; fails on errors, warnings pass through
npm run test:ci            # Jest, single pass
npm test                   # Jest watch mode, for development
npm run test:mock          # mock backend contract tests (node:test, no deps)
npm run mock-backend:verify # 13-endpoint check against a running server
```

`scripts/ci.sh` runs the student app's lint and tests too. If a mock
backend is already listening on `:3002` it reuses it rather than colliding with
your dev stack; otherwise it starts a throwaway one against a scratch data file,
so a test run never touches the data you have authored locally.

### What is covered

| Suite | Covers |
|---|---|
| `src/utils/httpUtils.test.js` | `apiParser` dev/prod branches and the `devParam: "&"` trap |
| `src/reducers/forms/assignmentsReducer.test.js` | the six 5W1H defaults, and that a seventh position is created with a blank `mapping` |
| `src/reducers/forms/dictionaryReducer.test.js` | the options/selection idiom — every `xOptions`/`xSelection` is an array |
| `mock-backend/test/server.test.js` | API shape contracts, vocab-list `posid`/`id`, the ECS mapping contract |

Several of these are regression tests for bugs that actually shipped: a vocab
entry's `posid` being the dictionary entry's `id`, and `word/spelling` always
returning all six POS buckets (empty arrays are truthy, which once made bulk add
report every unknown word as "already in list").

Component tests are not set up. Both apps are on React 16.8, so
`@testing-library/react` would need to be v11/v12 — v13+ requires React 18.

### On GitHub Actions

`.github/workflows/admin.yml` (at the repo root) runs lint, unit tests, mock
backend tests and the build on pushes to the long-lived branches, on pull
requests and on demand — but only when `apps/admin/`, `packages/` or the root
workspace manifests change. `contract.yml` runs the contract check against both
apps whenever either one changes. Neither needs secrets.

`bitbucket-pipelines.yml` still only triggers the `*-built-files` pipelines —
deployment has not moved to Actions.

## Other commands

```bash
npm run mock-backend:reset     # discard local mock data, reseed
npm run mock-backend:verify    # contract check: hits every endpoint both apps use
npx react-styleguidist server  # live component docs — fastest way to learn DataTable/SearchFilter
```

## More

- [`ARCHITECTURE.md`](ARCHITECTURE.md) — Redux state atlas, the data layer, screen-by-screen, gotchas
- [`ABOUT-THE-INSTRUCTOR-APP.md`](ABOUT-THE-INSTRUCTOR-APP.md) — non-technical overview
- [`mock-backend/README.md`](mock-backend/README.md) — mock API route table
- Bootstrapped with [Create React App](https://github.com/facebook/create-react-app)
