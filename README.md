# gc — Grammar Cruncher

A University of Florida German-language learning tool, in two apps that share one backend (the mock
locally; `apps/api`, gc-api on MySQL, is its production replacement):

| Path | App | Docs |
|---|---|---|
| [`apps/admin`](apps/admin/README.md) | Instructor authoring app — the **only writer** in the system. Also holds the local mock backend (`apps/admin/mock-backend`). | `ARCHITECTURE.md`, `ABOUT-THE-INSTRUCTOR-APP.md` |
| [`apps/student`](apps/student/README.md) | Student sentence-builder — read-only against the backend. | `ARCHITECTURE.md`, `ABOUT-THE-STUDENT-APP.md` |
| [`apps/api`](apps/api/README.md) | gc-api: the backend API on Node and MySQL, replacing the external API. Runbook, env vars, import/export. Not started by `dev.sh`; local development uses the mock. | `README.md` |
| [`services/rule-engine`](services/rule-engine/README.md) | Rule Engine: FastAPI + spaCy German NLP service that both apps call. | `README.md` |
| [`packages/`](packages/README.md) | Shared code. Empty for now. | |
| [`scripts/`](scripts/) | `dev.sh` (run the whole stack), `ci.sh` (run CI locally; does not cover gc-api) and `test-db.sh` (gc-api's database tests, needs Docker). | |

This repository merges the former `humanities-ai/gc-admin` and `humanities-ai/gc-student`
repos (branch `feature-gc-2.0-ui`). Their full histories are here, rewritten under
`apps/admin` and `apps/student`, so `git log` and `git blame` on any file reach its original
commits. `scripts/` was moved out of `apps/admin`; use `git log --follow` there.

## Setup

You need **Node 20** and, for the Rule Engine, **Python 3.12** (`mise.toml` pins both).

```bash
npm ci                                            # installs both apps
cp apps/admin/.env.example apps/admin/.env        # .env files are never committed
cp apps/student/.env.example apps/student/.env
scripts/dev.sh start                              # mock :3002, rules :8000, admin :3000/admin, student :3001
```

`scripts/dev.sh` and `scripts/ci.sh` create a missing `.env` from `.env.example` themselves.
The examples hold the values the old repos committed, except `REACT_APP_HASH_DEV`, the dev API
token, which is a placeholder (the mock backend ignores it). The Rule Engine's keys go in
`services/rule-engine/.env` — see its `.env.example`.

## Commands (from the root)

| Command | Does |
|---|---|
| `npm run build` | Production build of both apps, one after the other (two CRA builds at once can exhaust a small machine) |
| `npm test` | Both apps' Jest suites and gc-api's unit tests (single pass), then the mock backend's `node:test` suite. Not gc-api's property, db or differential tests |
| `npm run lint` | eslint in both apps and gc-api; admin fails on errors only, student on any warning |
| `npm run typecheck` | Runs each workspace's `typecheck` script. Neither app has TypeScript, so this does nothing yet |
| `npm run ci` | `scripts/ci.sh`: lint, tests, the mock-backend contract check across both apps, both builds (`--quick` skips builds). Does not cover gc-api |
| `npm run dev -- start` | `scripts/dev.sh start` (also `stop`, `status`, `logs <svc>`) |
| `npm run <script> -w gc-admin` | Any app script, in one app (`gc-admin` or `gc-student`) |

## npm workspaces: keep the apps' dependency trees separate

The two apps are on different toolchains — `apps/admin` on react-scripts **3.0.1** (webpack 4,
jest 24, eslint 5), `apps/student` on **5.0.1** (webpack 5, jest 27, eslint 8) — and most of
their shared dependencies resolve to different versions.

The root `package-lock.json` was built from the two old lockfiles without re-resolving
anything, and **nothing is hoisted**: each app's packages live in `apps/<app>/node_modules`,
exactly as they did in the separate repos, and the root `node_modules` holds only the two
workspace links. That matters: CRA 3's preflight check aborts `apps/admin`'s build if it finds a
different `webpack`, `jest`, `eslint` or `babel-*` higher in the tree.

So:

- **Do not delete `package-lock.json` and regenerate it.** A fresh resolution hoists shared
  packages to the root, which breaks `apps/admin`'s build and silently upgrades dependencies.
- Add a dependency by declaring it by hand in the workspace's `package.json`, then running
  `npm install --package-lock-only --install-strategy=nested --no-audit --no-fund` at the root (no `-w`).
  Plain `npm install <pkg> -w gc-<app>` hoists packages (including `eslint`) and, on a new workspace,
  does nothing. Afterwards check `ls node_modules` at the root shows only workspace links; if npm
  hoisted something CRA 3 cares about, the admin build will say so.
- Never run `npm audit fix --force` (see `apps/admin/README.md`).

## CI

GitHub Actions, in `.github/workflows/`:

| Workflow | Runs | When |
|---|---|---|
| `admin.yml` | lint, unit tests, mock backend tests, build | `apps/admin/**`, `packages/**`, root `package.json`/`package-lock.json`, or the workflow changes |
| `student.yml` | lint, unit tests, build | `apps/student/**`, `packages/**`, root `package.json`/`package-lock.json`, or the workflow changes |
| `contract.yml` | mock-backend contract check across both apps | either app, `packages/**`, or the workflow changes |
| `api.yml` | gc-api lint, unit and property tests, then `scripts/test-db.sh` (throwaway MySQL in Docker) | `apps/api/**`, the mock backend, `test-db.sh`, `contract.sh`, root `package.json`/lockfile, or the workflow changes |

All run on pushes to `main`, `master` and `feature-gc-2.0-ui`, on pull requests, and on
demand. None needs secrets. Each job installs only its own workspace (`npm ci -w gc-<app>`). The admin, student
and contract jobs also create `.env` from `.env.example`; `api.yml` doesn't, because gc-api reads no
`.env` file (its settings come from the environment).

## Deployment

Nothing in this repo builds for production. `bitbucket-pipelines.yml` (slated for replacement)
triggers the `gc-admin-built-files` and `gc-student-built-files` pipelines, which build and
publish — admin to `https://grammarcruncher.languages.ufl.edu/admin/`, student to the site root.
Whatever builds production now has to:

1. Check out this repo and run `npm ci` at the root (or `npm ci -w gc-admin` / `-w gc-student`).
2. Provide the `REACT_APP_*` build variables, which used to come from the committed `.env`:
   either `cp apps/<app>/.env.example apps/<app>/.env`, or set them in the pipeline's
   environment (real environment variables override `.env` in CRA).
3. Build with `npm run build -w gc-admin` / `-w gc-student`.
4. Publish `apps/admin/build` to `/admin/` and `apps/student/build` to `/`.
