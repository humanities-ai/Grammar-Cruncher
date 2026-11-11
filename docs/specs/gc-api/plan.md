# GC API: plan

Spec: `requirements.md`, `design.md`, `tasks.md`, `decisions.md` in this directory. D-1 to D-8 are decided
and not reopened here. Integration branch: `ship/gc-api`, cut from `feature-gc-2.0-ui`.

`agent-verify paths` today: JS packages `apps/admin`, `apps/student`, `e2e`; Python `services/rule-engine`.
`apps/api` becomes the fourth package with A1. Nothing depends on it, and neither app imports it.

## Open questions

Answered by Trevor on 2026-11-09; the briefs are in `decisions.md`. Nothing is open.

1. **D-7: no sandbox exclusion for `scripts/test-db.sh` tonight.** A1, A2, A6 and A10 run. **A3 parks at its verify**,
   and A4, A5, A7, A8 and A9 wait. See A3's "At the verify step" and "Morning actions".
2. **D-8: option A.** Added to design.md's deliberate differences, written out as P11 below.
3. **D-9 (2026-11-10) supersedes D-7 for the run after A3.** Trevor excludes `scripts/test-db.sh` from the sandbox, so
   A4, A5, A7 and A8 verify against a real MySQL unattended. A3's "At the verify step" no longer applies to them:
   exit 3 from `test-db.sh` is now a real failure (`--infra docker`). **A8's gate:** its implementer changes
   `scripts/test-db.sh` but never runs it. Before anyone runs the rewritten script, the lead has `web-reviewer` check
   that file's diff against the rules in its own header comment (each docker call names `$RUN` apart from `info` and
   one read-only `ps`; no prune or removal by filter or list; no bind, socket or `--privileged` mount, no
   `--network host`; port on 127.0.0.1 only; passwords never on a command line; no env file read; no skip path),
   plus no new network call or path outside the repo. A clean review lets it run; any finding parks A8
   (`--kind question`). No task other than A8 may change `scripts/test-db.sh`.

Nothing is needed under `.kit/`, `.githooks/` or `.claude/settings*` during the run:
- `.kit/verify.env` (RISK_PATHS) is removed from A1's owned files. The lead commits that one change on the base
  branch before the run. It is already in this worktree's working copy, uncommitted.
- `EXTRA_FAST_CMD`, `E2E_CMD`, `REQUIRE_TESTS` and `TEST_EVIDENCE_REGEX` stay as they are (checked below).

## Before the run (lead and Trevor, at prep)

- `scripts/dev.sh stop`. Port :3002 must be free, because `contract.sh --target api` refuses a taken port (R9).
  A build or the dev stack beside MySQL also doesn't fit the box.
- Add to the overlay: `npm install --package-lock-only --install-strategy=nested --no-audit --no-fund` (A1).
  Every Verify part comes through `hw_needed` by itself; this one isn't on a Verify line.
- `scripts/test-db.sh` must be called exactly that way, from the repo root or worktree root: no `./`, no `bash`,
  no env prefix, no arguments. The Bash tool's call needs `timeout: 600000`.

## Morning actions

- **M2's proof:** Trevor pushes `ship/gc-api` and opens the PR into `feature-gc-2.0-ui`. `api.yml` must run green,
  with `admin`, `student`, `contract` and `verify`. It can't run tonight: only a local parse is checked.
- **A3 (D-7):** read `scripts/test-db.sh` on A3's task branch, then run it yourself from your own shell (`docker pull mysql:8.4` first).
- **A4, A5, A7 and A8 still need Docker for every verify, and a run has no way to reach it from the sandbox.** After A3, either run them attended, with
  `/web-ship` approving each `test-db.sh`, or file a new decision on an exclusion, which would still run A4 to A8's unread test code outside the sandbox.
- `docker ps -a --filter label=gc.test-db=1` and `docker volume ls --filter label=gc.test-db=1` should both be
  empty. A SIGKILL is the only thing that can leave one behind, and the script won't remove another run's.
- Status marks are Trevor's: `kit-status mark gc-api pr-open`.
- Still open after this spec, by decision: the D-4 admin null-guard bugfix (before M4), and D-5's named person for
  a sample export.

## Task index

| id | size | deps | milestones | goal |
|---|---|---|---|---|
| A1 | M | - | M2,M3,M4 | Scaffold the gc-api workspace with nothing hoisted |
| A2 | L | A1 | M2,M3,M4 | Pure logic and HTTP plumbing against a fake route |
| A3 | L | A6 | M2,M3,M4 | test-db.sh, schema v1, migrations and startup states |
| A4 | L | A3 | M2,M3,M4 | Dictionary and course tree routes on MySQL |
| A5 | L | A4 | M2,M3,M4 | Vocab lists and assignments on MySQL |
| A6 | L | A2 | M2,M3,M4 | Authorization, CORS and the write log |
| A7 | L | A5 | M2,M3,M4 | Import, export and seed |
| A8 | L | A4,A5,A6,A7 | M2,M3,M4 | Differential test, live contract and api.yml |
| A9 | M | A8,A10 | - | Runbook and repo docs |
| A10 | M | - | M2,M3,M4 | Admin shows rejected backend requests |

**Why L, and why not split.** Sizes count tests too. Each row runs as a test-writer and then an implementer, so
each agent sees about half of it (approximate lines are in each task). The ids are fixed: tick boxes match them and
vm-deploy cites A8. A2 to A8 are each one seam whose tests and code belong together, and nothing in them is shared by
parallel work. No task needs a split badly enough to raise as a question.

**Order differs from tasks.md's numbering in one place:** A6 runs before A3. Both change `src/server.js`, so they
can't be parallel. Auth first means R26's "auth still answers while the database is down" can be tested in A3, and A6
can finish without Docker.

## What was checked, and how

Run on Node 20.20.2 and npm 10.8.2 from `mise.toml` in scratch copies of the manifests and lockfile, 2026-11-09.

- **`apps/*` picks up `apps/api`.** Root `workspaces` is `["apps/*", "packages/*", "e2e"]`, and kit's `ws-graph.mjs`
  expands the same pattern. The exact check is in A1.
- **The documented install command is wrong for this workspace,** in two ways:
  - `npm install mysql2 -w gc-api` on a brand-new workspace does nothing and exits 0
    (`gc-api in filter set, but no workspace folder present`). It leaves `package.json` unchanged.
  - The same command run again hoists **101 packages to the root, `eslint` included, and removes 136 entries** from
    `apps/admin` and `apps/student`. CRA 3's preflight would then abort admin's build.
  - **What works:** declare the three dependencies in `apps/api/package.json` by hand, then
    `npm install --package-lock-only --install-strategy=nested --no-audit --no-fund` with no `-w`. Result: 0 packages
    at the root, 118 under `apps/api`, **no other lockfile entry removed or changed**, one link added
    (`node_modules/gc-api`). `npm ci -w gc-api` on that lockfile installs correctly and `.bin/eslint` exists.
  - A newer npm than 10.8.2 also prunes 151 optional entries under `apps/student`. Run from the repo, where
    mise resolves the pinned one.
- **`agent-verify fast` detects gc-api.** Any package with `lint` and `test` scripts gets both steps. Node 20.20.2's
  non-TTY output is TAP, and `# pass N` matches `TEST_EVIDENCE_DEFAULT`. `REQUIRE_TESTS=1` then holds for it.
- **`package-lock.json` changing makes every package "affected"** (`ROOT_TRIGGER` in `ws-graph.mjs`, against the
  merge-base). So after A1 every `fast` on this branch also runs admin's and student's lint and Jest, about two
  more minutes, and `full` at the end builds both apps. It also warns that `gc-e2e` has no unit tests. Expected.
- **`node --test <dir>`:** a directory not named `test` runs only `*.test.js`, `*-test.js`, `*_test.js` and
  `test-*.js`, so a misnamed file silently doesn't run. A helper beside tests isn't executed. An empty directory is
  exit 0 with `# pass 0`, and a missing one is exit 1. `--test-concurrency=1` and `--test-timeout` are accepted.
- **fast-check 4.10.2 under `node --test`:** `fc.assert(fc.property(…))` and `await fc.assert(fc.asyncProperty(…))` both work, with
  `require` from CommonJS. `fc.string({ unit: "grapheme" })` avoids lone surrogates, which MySQL rejects.
- **`lint` banning string-built SQL:** works on eslint 8.57.1 with `no-restricted-syntax` under an `overrides` block
  for `src/repo/**/*.js` (exact JSON in A1). Literals and templates with no expressions pass; `+`, `${}`, a variable and
  an object argument fail. mysql2's `IN (?)` and `VALUES ?` expansion cover the cases that tempt people to build SQL.
- **The mock's `--data F`** loads `F` if it exists, without `--reset`. `seed.js` calls `Date.now()` at module load, so two
  processes seeding separately get different `start` and `due`. See P3.

**Not checked: anything needing a real MySQL.** The sandbox has no Docker socket and this box has no `mysqld`. mysql2's
JSON scalar handling, `GET_LOCK`, the grants, the dump flags and the timing budget below are all design until A3 runs.

## Rules for every task

- **Serial, one at a time.** Parallel tasks would share no owned files, but nothing here runs in parallel tonight.
- **Size of the box:** never `test-db.sh` beside a production build, the dev stack or `agent-verify e2e`.
- **Test-writer proves red by assertion, not by a crash.** `require` the new module inside the test body, after asserting
  the file exists, so the failure is about behaviour (the web-test-writer's "not an import error").
- **Test file names must end `.test.js`** (see above). Shared helpers go in `apps/api/test/support/`, which no script runs.
- **Implementers can't edit committed files under `apps/api/test/`:** `guard-tests.sh` blocks it. A test that seems
  wrong means stop and report. Test-writers add new files; the one exception is named in A8.
- **Never name a real env file in a shell command;** the guard blocks it. Use Write or Edit for `apps/api/.env.example`.
- **Secrets:** generated at runtime only, and canaries look like `'CANARY' + '-not-a-real-password'`. Never commit around gitleaks.
- **No gc-api code reads a `.env` file** (P1), and scripts never `source` one.
- **CommonJS, `"use strict"`, plain `node:http`, `mysql2/promise`.** No framework, no ORM, no new dependency.

## Decisions this plan makes

The spec is silent or the documents disagree. Each is reversible and inside the spec. Trevor can overrule any of them; nothing
needs an answer before the run.

| # | Question | Answer | Why |
|---|---|---|---|
| P1 | How does gc-api load settings? | `process.env` only. No dotenv, no `process.loadEnvFile`. | "`mysql2` is the only runtime dependency"; vm-deploy injects via `env_file`. |
| P2 | Defaults for `HOST`, `PORT`? | `127.0.0.1`, `3002`. Bind only what `HOST` says. | AGENTS.md "Never"; vm-deploy design routes `api:3002` and D4 sets `HOST` in the container's env file. |
| P3 | How does R8 start the mock with the same seed? | Test process calls `makeSeed()` once, writes it to a temp `--data` file, starts `node apps/admin/mock-backend/server.js --host 127.0.0.1 --port <free> --data <file>` (no `--reset`), and imports the same object into gc-api. | Separate seeding gives different timestamps. `--port 0` reads as 3002, so pick a free port first. |
| P4 | api.yml: MySQL service, or test-db.sh? | `scripts/test-db.sh`, no `services:` block. | D-3's answer ("CI runs it too") and design.md ("the one way") over tasks.md's "against a MySQL service". The stop/start, dump and grant tests need one path. |
| P5 | What does `contract.sh --target api` do without a database? | Requires `DATABASE_URL`, and exits 2 saying to run `scripts/test-db.sh`. It never starts Docker. | test-db.sh calls it, so the other way round is circular. |
| P6 | Where does the interceptor get installed? | `apps/admin/src/index.js`, after `configureStore()`, not inside `configureStore.js`. | `ReduxWrapper.jsx:17` calls `configureStore` per render for the styleguide, and design.md says "installed once". Corrects A10's owned file. |
| P7 | Which suite proves `test:property` (A6)? | Move the file to `test/property/`, with `test:property` = `node --test test/property/`. | tasks.md puts it in `test/unit/`, so `test` would run it too and `fast` would pay for it. |
| P8 | How do tests stop and start MySQL (R26)? | A small TCP forwarder in `test/support/`. gc-api connects through it, and the test closes it and destroys its sockets. | No test needs Docker control for this, and it can't touch any other container. |
| P9 | `eslint src bin test` fails while `src` and `bin` don't exist. | `--no-error-on-unmatched-pattern`. | Exit 2 otherwise at A1, confirmed. `test/unit/` exists from A1, so lint never runs on nothing. |
| P10 | A6's `agent-verify full`? | `agent-verify fast && npm run test:property -w gc-api`. The lead runs `full` once at the end. | `full` would build both apps, because the lockfile changed. |
| P11 | Values typed columns can't hold? | D-8, option A. `start`/`due` not a safe integer: `NULL`. A non-null, non-string `name`, `spelling`, `type`, `pos`, `description`, `punctuation` or `mapping`: 400. Non-object body: 400. Generator sends only app-shaped values. | Trevor, 2026-11-09. |
| P12 | Column lengths ("longer than its column", R7)? | id 32; `name` and `spelling` 255; `spelling_lc` 512 (`toLowerCase` can lengthen); `pos` 32; `type` 64; `punctuation` and `mapping` 32; `description` TEXT. | The seed fits. Widening later is an expand migration. |
| P13 | Is strict mode assumed? | Set `sql_mode` on every pool and migrate connection: `STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION`. | R7's 400 needs an error, not a silent truncation, and the server is shared with ECS. |
| P14 | R21: where does `export` write? | `npm run export -w gc-api -- [file]`; default `gc-snapshot-<UTC>.json`. Prints the path; refuses to overwrite. | npm's banner would pollute stdout. |
| P15 | Relative paths for import and export? | Resolve against `process.env.INIT_CWD`, then `cwd`. | `npm run -w` runs in `apps/api`, so a path typed from the root would miss. |
| P16 | Do `import` and `seed` apply migrations? | Yes, through the same function and lock as `bin/migrate`. `export` refuses if the schema is absent. Tools exit non-zero if the database is unreachable, with no retry. | contract.sh seeds before gc-api has ever started. |
| P17 | Does `seed` refuse under `NODE_ENV=production`? | No. README warns. | vm-deploy's R14 smoke seeds from the checkout with `DATABASE_URL` set, and `seed` can't run in the image, which has no `seed.js` (vm-deploy plan, "Decided by this plan"). D-5 is policy, not code. |
| P18 | List separators? | `;` for `GC_INSTRUCTORS`, `GC_INSTRUCTOR_DEPTS` and `GC_INSTRUCTOR_AFFILIATIONS` (R14's default uses it; a department value can hold a comma). `,` for `CORS_ORIGINS` (as the Rule Engine). | |
| P19 | Is the user header split on `;`? | No. It is one whole value; only department and affiliation are multi-valued. Node joins duplicate headers with `, `, which then matches nothing, so it fails closed. | R14 "whole values". |
| P20 | `*` details? | `*` counts only as the entire trimmed setting. Both `*` refuses to start in any `AUTH_MODE`. An unknown `AUTH_MODE` refuses too. | Fail closed. |
| P21 | Other `OPTIONS`, `HEAD`, `PATCH`? | Go through auth, then 405 for an allowed caller, with no CORS headers. | R18 says only "no CORS headers"; design.md's table allows no identity here. |
| P22 | "5 MB"? | Over 5,000,000 bytes: 413, then close the connection. Auth runs before the body is read. | The mock's limit, in bytes. |
| P23 | Which R17 fields? | One JSON line on stdout at response finish: `time` (ISO), `identity` (null for a 401, or in `none` mode), `method`, `resource`, `id` (path id, else the created id, else null), `status`. | Nothing in R17 says where. |
| P24 | ci.sh? | Unchanged. A9 says in AGENTS.md that it doesn't cover gc-api. | It's on neither list in requirements.md. |
| P25 | The mock's odd routes? | Port them: `GET course/5` returns the list, `GET word/foo` returns all words. | R8: anything else is a bug. |
| P26 | `spelling` absent or null on a word? | Absent: key omitted on read. `null`: returned as `null`, kept in `data`. `spelling_lc` is `''` for both. | Matches the mock. |

## The seam between tasks

Serial agents share this, so it is fixed here.

- `src/errors.js` (A2): `HttpError(status, MSG)`, and `toResponse(err)` mapping `ER_DATA_TOO_LONG` and
  `ER_NO_REFERENCED_ROW_2` to 400, connection-class codes (`ECONNREFUSED`, `ETIMEDOUT`, `PROTOCOL_CONNECTION_LOST`,
  `ER_SERVER_SHUTDOWN`, `ER_ACCESS_DENIED_ERROR`, `ER_BAD_DB_ERROR` and the like) to 503, and everything else to 500 with a
  generic MSG. A mysql2 `sqlMessage` or `err.message` never reaches a body. Logs carry `err.code` only.
- `src/server.js`: `createServer({ route, auth, state, log })`. Request order: CORS, version strip, healthz, auth, 503 if
  `state` isn't serving, body read, `route`, response, write log. The stubs are A2's; A6 and A3 supply the real ones.
- `route(method, resource, p2, p3, query, body)` returns plain JSON or throws `HttpError`. `src/routes.js` keeps the mock's
  `switch` order and opens one `withTx` per write.
- `src/db.js`: `start()`, `state()` (`waiting | checking | migrating | serving | degraded`), `pool()`, `withTx(fn)`,
  `health()`, `migrate(conn)`. Each `src/repo/*.js` function takes the connection first.
- Test support (A3): `test/support/db.js` exports `freshDatabase()`, which creates `gc_t_<random>` through
  `TEST_DB_ADMIN_URL` and grants `gc_api` **design.md's exact privilege list** on it, so least privilege is tested every run. It
  throws if the variables are missing.

## Tasks

### A1: Scaffold the workspace (about 60 hand-written lines, tests about 70; the lockfile adds about 1,500)
- Verify: `agent-verify fast && npm run build -w gc-admin`
- Also check: `agent-verify paths` lists `apps/api  gc-api`, with scripts `lint,test,test:property`.
- Also check: `ls node_modules` prints exactly `gc-admin gc-api gc-e2e gc-student`.
- Also check: `.agent/logs/fast-*unit-tests-apps-api*.log` contains `# pass`.
- Also check: in `package-lock.json`, the only keys starting `node_modules/` are those four, and no key under `apps/admin`,
  `apps/student` or `e2e` was added, removed or changed version.
- **Goal:** R25's placeholder part. The base everything else stands on.
- **Owns:** `apps/api/package.json`, `apps/api/.env.example`, `apps/api/.eslintrc.json`, `apps/api/test/unit/smoke.test.js`,
  `apps/api/test/unit/lint-sql.test.js`, root `package-lock.json`. **Not `.kit/verify.env`:** the lead commits that on the
  base branch.
- **Deps:** none. **Risk: high.** The root lockfile is load-bearing, and a hoisted `eslint` breaks admin's build.
- **Box:** the build needs about 1 GB and runs alone. No dev stack, no MySQL. There is no container yet at this point in the order.
- **Order:**
  1. Test-writer: `smoke.test.js` asserts the manifest's name and scripts, and that `.env.example` holds every variable from
     design.md with placeholder values only. `lint-sql.test.js` uses eslint's `ESLint` class with
     `lintText(code, { filePath: "src/repo/x.js" })`: `+`, `${}`, a variable and an object argument are rejected, a literal and a
     plain template pass, and the same bad code at `src/db.js` isn't flagged. Require `eslint` inside the test body.
  2. Implementer: write `apps/api/package.json` by hand:
     ```json
     {
       "name": "gc-api", "version": "0.1.0", "private": true,
       "description": "Grammar Cruncher backend API: Node and MySQL",
       "engines": { "node": ">=20" },
       "dependencies": { "mysql2": "^3.24.6" },
       "devDependencies": { "eslint": "^8.57.1", "fast-check": "^4.10.2" },
       "scripts": {
         "start": "node src/server.js",
         "migrate": "node bin/migrate.js",
         "import": "node bin/import.js",
         "export": "node bin/export.js",
         "seed": "node bin/seed.js",
         "lint": "eslint src bin test --no-error-on-unmatched-pattern",
         "test": "node --test test/unit/",
         "test:ci": "node --test test/unit/",
         "test:property": "node --test test/property/",
         "test:db": "node --test --test-reporter=tap --test-concurrency=1 --test-timeout=120000 test/db/",
         "test:differential": "node --test --test-reporter=tap --test-concurrency=1 --test-timeout=300000 test/differential/"
       }
     }
     ```
     `test:property` exits 1 until A2 creates the directory, and only `full` and explicit Verify lines run it.
  3. From the worktree root, exactly: `npm install --package-lock-only --install-strategy=nested --no-audit --no-fund`.
     **Not `npm install <pkg> -w gc-api`** (see "What was checked"). This touches no `node_modules`, so it can't reach the
     main checkout through a worktree's links.
  4. `apps/api/.eslintrc.json`:
     ```json
     {
       "root": true,
       "env": { "node": true, "es2022": true },
       "parserOptions": { "ecmaVersion": 2022, "sourceType": "script" },
       "extends": "eslint:recommended",
       "overrides": [{
         "files": ["src/repo/**/*.js"],
         "rules": { "no-restricted-syntax": ["error", {
           "selector": "CallExpression[callee.property.name=/^(query|execute)$/] > :not(Literal, TemplateLiteral[expressions.length=0]).arguments:first-child",
           "message": "SQL must be a string literal: no concatenation, interpolation or variables (design.md, Security)."
         }] }
       }]
     }
     ```
  5. `agent-verify fast`. In this worktree it runs `npm ci`: the lockfile differs from the main checkout, so `js_link_from_main`
     declines. Expect a few minutes and about 850 MB.
- **The lead, after merging:** the next `agent-verify fast` on `ship/gc-api` in the main checkout runs `npm ci` there too. From then on,
  task worktrees link `apps/api/node_modules` from it, because the fingerprints match.

### A2: Pure logic and plumbing (implementation about 300 lines, tests about 300)
- Verify: `agent-verify fast && npm run test:property -w gc-api`
- **Requirements:** R2, R3, R5, R7, R31's shape side; R1's shapes.
- **Owns:** `apps/api/src/{server,errors,shape,recycle}.js`, `apps/api/test/unit/{recycle,shape,server}.test.js`,
  `apps/api/test/property/{recycle,shape}.property.test.js`.
- **Deps:** A1. **Risk: medium**, API contract. **Needs:** D-8 (P11).
- **Order:**
  1. Test-writer, about 300 lines:
     - The recycle R10 table as direct calls to `recycleFields`. `recycle-contract.test.js` is HTTP against the mock, so port its
       table of inputs and outcomes, not its harness. Keep-on-omit is A5's, because it needs storage.
     - Each shape function given plain rows, with the mock's output as the expected value.
     - Plumbing, through `createServer` with a fake `route`: `/v1.2/…` and `/V1/…` stripped, `hash` ignored, 400 on invalid JSON and on a
       non-object body, 413 over 5,000,000 bytes, 404, 405, 503, 500 with a generic MSG. A thrown error carrying SQL and a stack must
       not appear in the body. `Content-Type` as the mock's, and 200 on success, including POST.
     - Properties: R3's types over generated rows, R5's normalization is idempotent and only ever yields the on or off form.
  2. Implementer, about 300 lines: `recycle.js` verbatim from `server.js:102-129`. `shape.js` from `server.js:77-178` as functions of
     rows, with no global `db`. `errors.js` and `server.js` per "The seam". No `main()` yet: A6 adds it.

### A3: Schema, startup and the test harness (implementation about 400, tests about 450)
- Verify: `agent-verify fast && scripts/test-db.sh`
- Also check: `git ls-files -s scripts/test-db.sh` shows mode 100755.
- Also check: `docker ps -a --filter label=gc.test-db=1` is empty afterwards (from Trevor's shell or a later `test-db.sh`'s own output: the sandbox has no socket).
- **Requirements:** R10, R12, R24 to R28, R29's schema part, R30's collation part.
- **Owns:** `scripts/test-db.sh`, `apps/api/migrations/001_init.sql`, `apps/api/src/db.js`, `apps/api/bin/migrate.js`, `apps/api/src/server.js`
  (main wiring), `apps/api/test/db/schema.test.js`, `apps/api/test/db/startup.test.js`, `apps/api/test/unit/test-db-script.test.js`,
  `apps/api/test/support/{db,forwarder}.js`.
- **Deps:** A6. **Risk: high:** migrations, data, and a script with Docker socket access with Docker socket access. **Runs unattended only as far as the verify step (D-7).**
- **At the verify step, in a run with no sandbox exclusion (D-7):** `agent-verify fast` must pass. Then run `scripts/test-db.sh` once. Exit 3 with `Docker isn't available` is the expected result, not a failure: don't use `hawthorne task ... fail` or `--infra`, and don't retry. Park with `--kind blocked` and the exact command `scripts/test-db.sh`. Leave the task branch unmerged and committed, and name it in the park, so Trevor can read the script there. Any other exit is a real failure.
- **Who writes the script:** the test-writer, this once, because tasks.md writes it first and the tests can't be shown red without it.
- **`scripts/test-db.sh` must do exactly this:**
  - **Arguments:** none accepted. Any argument: exit 2.
  - **Docker unavailable:** `docker info` failing means print `test-db: FAIL: Docker isn't available. Nothing was tested.` and the first line of
    the error, then **exit 3. There is no skip path and no skip variable.** A skipped suite reads as green.
  - **Names:** `RUN=gc-test-db-<pid>-<8 hex from /dev/urandom>`, used for both the container and the volume. Labels on both: `gc.test-db=1` and
    `gc.test-db.run=$RUN`.
  - **It only ever touches `$RUN`.** The only docker calls are: `info`; `volume create`; `run`; `port $RUN`; `exec $RUN`; `logs --tail 20 $RUN`; `rm -f -v $RUN`;
    `volume rm $RUN`; and, read-only at the start, `ps -a --filter label=gc.test-db=1`, to warn about leftovers without removing them.
    **Never** `prune`, never `rm` or `stop` by filter or by a list from `ps`, no host bind mounts, no `--privileged`, no `--network host`, no socket mount.
  - **Cleanup always runs:** install `trap cleanup EXIT INT TERM HUP` **before** creating anything. Cleanup is idempotent and removes the container, then the
    volume. If that fails, say which name is left, and exit non-zero even if the tests passed. Only SIGKILL can bypass it, which is what the morning check is for.
  - **Container:** `mysql:8.4`, `-p 127.0.0.1::3306` (a free loopback port; never without the address), `--memory=1g`,
    `--mount type=volume,src=$RUN,dst=/var/lib/mysql`, `-e MYSQL_ROOT_PASSWORD` by name so the value isn't on any command line, `-e MYSQL_DATABASE=gc`,
    server args `--performance-schema=OFF --skip-log-bin`. Password: hex from `/dev/urandom`, generated per run, in memory only.
  - **Ready:** poll `docker exec -e MYSQL_PWD $RUN mysqladmin --protocol=tcp -h127.0.0.1 -uroot ping` for up to 180 s. TCP matters: the image's temporary init server is
    socket-only, and docker's proxy accepts connections before MySQL does. Timing out prints `logs --tail 20` and fails.
  - **Then:** create user `gc_api` with design.md's exact grants on `gc.*`, sending the SQL on `docker exec -i`'s stdin so no password is on a command line. Export `DATABASE_URL` (as `gc_api`), `TEST_DB_ADMIN_URL` (root) and `TEST_DB_CONTAINER=$RUN`.
  - **Steps:** A3 has one, `npm run test:db -w gc-api`, under `timeout 300`, output teed to `.agent/logs/test-db-<step>.log` in the root. A8 adds two.
  - **A green step needs evidence:** exit 0 **and** `# pass N` with N > 0 **and** `# fail 0`, `# cancelled 0`, `# skipped 0`, `# todo 0`. An empty directory gives `# pass 0` and exit 0; that fails here.
  - **Every step runs,** even after one fails. Last line: `test-db: PASS db=<n>`, or `test-db: FAIL <steps> (logs: .agent/logs/test-db-*.log)`. Non-zero on any failure.
  - **Environment:** root from `BASH_SOURCE`, so it works from any worktree. Prepend the mise shims only if `node` isn't found. Never print a password or a URL holding one. Never read an env file.
  - **Time:** the whole script must finish inside the Bash tool's 10-minute limit: boot about 1 minute, and each step has its `timeout`. The trap covers the tool's SIGTERM.
  - **Box:** MySQL adds about 400 MB. Don't run it beside a production build, the dev stack or e2e.
- **Order:**
  1. Test-writer, about 450 lines, plus the script at about 110:
     - `test/unit/test-db-script.test.js`, **which runs in `fast`, with no Docker:** copy the script to a temp root's `scripts/`, with a stub `docker` and `npm` first on `PATH`
       (`#!<process.execPath>`, as in `deploy/vm/test/`) and a stub `scripts/contract.sh` printing `14 passed, 0 failed`, so A8's added step needs no change here. Docker failing: exit 3, no `run`. Any
       argument: exit 2. A suite failing: non-zero, and the container and volume still removed. `# pass 0`: fails. `# skipped 1`: fails. SIGTERM mid-suite: removed. Every recorded docker argv is on
       the allowed list, every `rm` names `$RUN`, `-p` starts `127.0.0.1:`, and the canary password is in no argv.
     - `test/db/schema.test.js`: empty database migrates to v1; second run does nothing; inserted row with version > code and floor ≤ code **serves**; floor > code exits 1 and logs all three numbers;
       `GC_MIGRATIONS_DIR` (test-only) with a bad migration exits 1 and doesn't record it; two `bin/migrate.js` at once apply once and both exit 0; `information_schema` holds no triggers,
       routines, events or views in this schema; `M1` ≠ `m1`, `Kind ` ≠ `Kind`; `""`, `null`, a string and an object round-trip through a JSON column, and an umlaut and emoji through a text column; every table's
       collation is `utf8mb4_0900_bin`; dump with vm-deploy's exact flags (`--single-transaction --quick --no-tablespaces --set-gtid-purged=OFF --default-character-set=utf8mb4`), through `docker exec` on
       `TEST_DB_CONTAINER`, as a user with `SELECT, SHOW VIEW, TRIGGER`, restores to the same version.
     - `test/db/startup.test.js`, spawning `node src/server.js`: through the forwarder (P8), no database means `/healthz` 503 `{ok:false}`, then 200 `{ok:true,schema:1}` once it opens, with no restart;
       200, 503, 200 across close and open; under `AUTH_MODE=header` during the outage no header gets 401, a student's write 403, and an instructor 503; the canary password is never in stdout or stderr.
  2. Implementer, about 400 lines:
     - `001_init.sql`: design.md's tables, `ENGINE=InnoDB`, `utf8mb4_0900_bin` on every table, P12's lengths, `seq` as `BIGINT AUTO_INCREMENT` with a unique key, FKs as listed. Header `-- min-code-schema: 0`.
     - `db.js`: the state machine in design.md. Pool options from `new URL(DATABASE_URL)`, with `charset: "utf8mb4"`, P13's `sql_mode`, `connectionLimit: 5`. The migrate connection is separate and is the only one with
       `multipleStatements`. `GET_LOCK('gc_migrate_<db>', 60)`, recheck after getting it. Backoff from 1 s to a 30 s ceiling. Database version = `MAX(version)`, or 0 if the table is absent; floor = `MAX(min_code_schema)`.
     - Replace A6's stub in `main()` with `db.start()`. `/healthz` per R24.

### A4: Dictionary and course tree (implementation about 300, tests about 300)
- Verify: `agent-verify fast && scripts/test-db.sh`
- **Requirements:** R1, R3, R6 (course cascade), R7, R11, R30, R31 for `word`, `word/spelling`, `course`, `module`, `section`, `stat`.
- **Owns:** `apps/api/src/repo/{ids,words,courses}.js`, `apps/api/src/routes.js`, `apps/api/src/server.js` (one line: `main()` uses the real `route`), `apps/api/test/db/{words,courses}.test.js`.
- **Deps:** A3. **Risk: medium:** API contract, data.
- **Order:**
  1. Test-writer: `schon`/`schön` and `Straße`/`Strasse` differ, `KIND` finds `Kind`; every POS bucket present; several entries per bucket; `POST word` assigns `id` = `posid`, a string, and defaults `link`; `PUT word` merges, ignores
     `originalPos`, takes `pos` from the body, and a body `id` or `posid` changes nothing; list order past id `10`, and an update doesn't move a row; `stat`; PUT partial on `course`, `module` and `section`; 400 for an unknown or missing `courseid`,
     including `null`; 400 for a value past P12's limit; a course delete removes its modules and sections; new ids continue from the counter, read `FOR UPDATE`. `stat`'s draft count inserts `assignments` rows directly by SQL (routes arrive in A5).
  2. Implementer: `routes.js` keeps the mock's `switch`, with A5's resources still answering 404 (it replaces them next). P25's odd routes are kept. Word, module and section deletes stay in the same shape as the mock's `{ deleted }`.
- **Word delete vs vocab lists (R6)** is tested in A5, which has lists.

### A5: Vocab lists and assignments (implementation about 300, tests about 350)
- Verify: `agent-verify fast && scripts/test-db.sh`
- **Requirements:** R1, R3, R4, R5, R6, R7, R11, R31.
- **Owns:** `apps/api/src/repo/{vocab,assignments}.js`, `apps/api/src/routes.js`, `apps/api/test/db/{vocab,assignments}.test.js`.
- **Deps:** A4. **Risk: high:** the student-facing contract, and R4's published-only rule.
- **Order:**
  1. Test-writer, including properties for R3, R4 and R31 over generated writes: published-only on both student routes, and `[]` with 200 for unpublished or missing; `assignment-student/{id}` is an array with `vocab.*[].id` equal to the word's id;
     `assignment-admin/{id}` is an object; recycle keep-on-omit, and a PUT with any recycle key normalizes all five from the body; `POST vocab` returns a string id; `module` accepted as `{moduleid}` and `{id}`; a repeated module is stored once; `PUT vocablist` with an
     absent basket clears it, keeps duplicates and order, and an unknown `posid` gives 400 with the old list intact (R11); positions: a too-long `punctuation` in the last one gives 400 with the old assignment intact; reads the current spelling after a rename (deliberate difference 2);
     no module, section or vocab list saves and reads as `null`; a PUT without `moduleid`, `sectionid` or `vocabid` clears it; the module's course wins over the section's for `course`, as the mock does; `directions` and `passage` round-trip `""`, `null`, a string and an object; word delete leaves every list,
     vocab delete sets `vocabid: null`, module or section delete reads as `null`, and the assignment survives (D-4); `start` non-numeric reads `null`; P11's refusals.
  2. Implementer: same `switch`, same semantics as `server.js:400-523`.

### A6: Auth, CORS and the write log (implementation about 170, tests about 250)
- Verify: `agent-verify fast && npm run test:property -w gc-api`
- **Requirements:** R13 to R18. Needs no database.
- **Owns:** `apps/api/src/auth.js`, `apps/api/src/server.js`, `apps/api/test/unit/auth.test.js`, `apps/api/test/property/auth.property.test.js`.
  tasks.md lists only `auth.js`, but CORS, logging and refuse-to-start live in the plumbing, and `test/property/` replaces `test/unit/` for the property file (P7).
- **Deps:** A2. **Risk: high:** auth. `src/auth.js` is on RISK_PATHS.
- **Order:**
  1. Test-writer: everything in tasks.md's A6, with P18 to P23. The property: for generated methods, paths, and header sets (multi-valued, blank, uppercase, `LLC2`), no non-instructor reaches a write or an instructor-only read, and a fake `route` records no call. A 401 doesn't call `state` or any
     database function (R13). Spawned `node src/server.js`: `NODE_ENV=production` without `header` exits 1; both `*` exits 1; unknown `AUTH_MODE` exits 1; `AUTH_MODE` unset under test starts in `none`.
  2. Implementer: `auth.js` exports `loadAuthConfig(env)` (throws on refusal), `classify(method, resource)`, `authorize(req, config)`, all pure. A **fixed table**, with unknown routes denied. Add `main()` to `server.js`: config, `createServer` with a stub `state` that is never serving, listen on P2's defaults. A3 replaces the stub.
- **MSG text:** 401 `Sign-in required.`, 403 `You don't have permission to do that.`

### A7: Import, export and seed (implementation about 300, tests about 300)
- Verify: `agent-verify fast && scripts/test-db.sh`
- **Requirements:** R19 to R21, R22's round trip, R23. **R22's "matches the mock" half is A8's,** because that's where the mock is started.
- **Owns:** `apps/api/src/snapshot.js`, `apps/api/bin/{import,export,seed}.js`, `apps/api/test/db/snapshot.test.js`.
- **Deps:** A5. **Risk: high:** `--replace` deletes content. Agents only ever run it against `test-db.sh`'s database.
- **"Invalid" (R20) means:** wrong `format`; `word.words` not an array; a missing or duplicate id within a type; an id over 32 characters; a module or section with a missing or unknown `courseid`; an assignment with a non-null unknown module, section or vocab list; a vocab list with an unknown module; an entry whose `posid` isn't a word id; a value past P12's limit; P11's types. Each gets type and id in the report, all of them, not the first.
- **Counters:** any name is kept (the seed has `posid`, unused), and each is the larger of the given value and the highest numeric id suffix plus one.
- **`seed`** does `require("../../admin/mock-backend/seed")()`, and converts in `snapshot.js`: `fromMockSeed(seed)`.
- **Order:**
  1. Test-writer: tasks.md's list, with P14 to P17. Refuse on content: any row in `words`, `courses`, `modules`, `sections`, `vocab_lists` or `assignments`. Counters alone aren't content. `--replace` prints counts per type before deleting, and a rejected import under `--replace` deletes nothing.
  2. Implementer: one transaction. Insert in file order for `seq`. Entry `spelling` is ignored and differences are counted. Embedded `course[].module` is ignored; top-level lists rule.

### A8: Differential, contract and CI (implementation about 150, tests about 350)
- Verify: `agent-verify fast && scripts/contract.sh && scripts/test-db.sh`
- Also check: `test-db: PASS` line shows `contract=14`, and `.agent/logs/test-db-contract.log` ends `14 passed, 0 failed`.
- Also check: `api.yml` and `contract.yml` parse: `node -e` with `require` of `js-yaml` from `apps/admin/node_modules`. Say plainly that neither has run on GitHub.
- **Requirements:** R8, R9, R22's mock half, R29's GET half, R10's restart.
- **Owns:** `apps/api/test/differential/*.test.js`, `apps/api/test/support/{mock,ops}.js`, `scripts/contract.sh`, `scripts/test-db.sh`, `.github/workflows/api.yml`, `.github/workflows/contract.yml`.
- **Deps:** A4, A5, A6, A7. **Risk: medium:** CI, and a contract harness that could give a false pass. `scripts/contract.sh` is on RISK_PATHS.
- **test-db.sh grows here, not before.** design.md has it run all three from the start, but until now `test:differential` has no directory, and `contract.sh` ignores arguments today, so `--target api` would test the mock and report a pass. A3's version therefore runs only `test:db`. This task adds `npm run test:differential -w gc-api` (`timeout 240`), then `scripts/contract.sh --target api` (`timeout 120`, evidence: `14 passed, 0 failed`).
- **`contract.sh --target api`:**
  - No `--target`: byte-for-byte today's behaviour. An unknown argument: exit 2.
  - **Port first:** anything answering a TCP connect on 127.0.0.1:3002 means print what to do and exit 1. Never reuse it. Never query it.
  - No `DATABASE_URL`: exit 2 (P5).
  - `npm run seed -w gc-api`, then `node apps/api/src/server.js` with `PORT=3002`, `HOST=127.0.0.1`, `AUTH_MODE=none`, set inside the script. Poll `/healthz` for 200 up to 60 s, checking the process is still alive.
  - **`verify.js` unchanged, with `--apps-dir <temp>`,** holding copies of only `apps/admin/.env.example` and `apps/student/.env.example`. `test-db.sh` runs outside the sandbox, where a real `.env` is readable, and `verify.js` prefers it. Its URLs must come from the templates, as design.md says.
  - A `trap` stops gc-api and removes the temp directory. On failure, tail its log.
- **Test files (`test/differential/`), all run inside `test-db.sh`:**
  - `contract-target.test.js`: **"fails with a mock on :3002":** start the real mock on 3002 with `--data` on a temp file, run `scripts/contract.sh --target api`, and assert it's non-zero, names :3002, and that the mock's log shows no request to it. If 3002 is already held, still assert non-zero. Then: no `DATABASE_URL`: exit 2; unknown argument: exit 2. Its real pass is the step that follows the suite.
  - `ops.test.js` (R8): start per P3 from the seed, plus one example from an empty dataset. fast-check `numRuns: 30`, up to 30 ops, default random seed (fast-check prints it on failure). Each run restarts the mock with a fresh file and clears and reimports gc-api. Generator, `test/support/ops.js`: only valid admin writes, with references drawn from a live model; always sends every field of deliberate difference 4; strings via `fc.string({ unit: "grapheme" })` within P12; integer `start`/`due` (far from now, so `stat` agrees); no rename of a word that's on a list (2), no body `id` (5), no repeated module (6). After each sequence: `stat`, `word`, `word/spelling` for every spelling plus a miss, `course`, `module`, `section`, `vocab`, `assignment-admin` list and each id, `assignment-student` list, each id and a miss, `assignment-section` for each section. `assert.deepStrictEqual`: array order counts, key order doesn't. **No other exclusion.** A mismatch is a bug in gc-api, not a reason to narrow the generator.
  - `snapshot.test.js` (R22): generated snapshot imported into gc-api, the same converted to the mock's data format by a test helper, then the same GET list.
  - `dump-restore.test.js` (R29, R10): seed, take the GETs, restart gc-api: same. Dump with vm-deploy's flags via `TEST_DB_CONTAINER`, restore to a new database, start gc-api on it: same, and same `schema` on `/healthz`.
  - **Budget:** the suite must stay under `timeout 240` on this box. If it doesn't, cut `numRuns`, say so in the hand-off, and keep CI's value the same.
- **`api.yml`:** same shape as `admin.yml`. On push to `main, master, feature-gc-2.0-ui`, pull request and dispatch. Paths: `apps/api/**`, `apps/admin/mock-backend/**` (R8's reference), `scripts/test-db.sh`, `scripts/contract.sh`, `package.json`, `package-lock.json`, its own file. `npm ci -w gc-api`; `npm run lint -w gc-api`; `npm test -w gc-api`; `npm run test:property -w gc-api`; `scripts/test-db.sh`. `timeout-minutes: 20`. No secrets, no `services:` (P4).
- **`contract.yml`:** add `apps/api/**` under both `push` and `pull_request`. Nothing else.

### A9: Docs (about 150 lines)
- Verify: `agent-verify fast && agent-verify diff`
- **Requirements:** none directly. Keeps the docs true.
- **Owns:** `apps/api/README.md`, `AGENTS.md`, `README.md`.
- **Deps:** A8, A10. **Risk: low.** vm-deploy's D7 edits the same AGENTS.md sections on its own branch; whichever merges second resolves it.
- **Content:** tasks.md's list, and:
  - AGENTS.md's "Add deps with `npm install <pkg> -w gc-<app>`" gets the tested recipe for a new workspace, and `--install-strategy=nested` for gc-api. Plain, it hoists.
  - Test counts read from the last logs, not from memory.
  - `test-db.sh` is part of done for `apps/api`, and `ci.sh` doesn't cover gc-api (P24).
  - In the README's snapshot section, state plainly that the format is an inference (design.md), and P14, P15 and P17.
- **Paste `agent-verify diff`'s "Needs attention" items first in the hand-off.**

### A10: Admin's failure signal (implementation about 70, tests about 170)
- Verify: `agent-verify fast && agent-verify e2e`
- **Requirements:** R32 (D-1).
- **Owns:** `apps/admin/src/utils/backendErrors.js`, `apps/admin/src/utils/backendErrors.test.js`, `apps/admin/src/index.js` (one import, one call: P6), `e2e/tests/admin/failure-signal.spec.ts`.
- **Deps:** none. **Risk: medium:** every admin request now passes through it, and it must not swallow a rejection.
- **Box:** e2e compiles two dev servers and runs Chromium. Don't run it beside MySQL or a build.
- **Copy:** 401: `Your session has expired. Sign in again in a new tab, then retry.` No `MSG`: `The request failed. Please try again.` No response at all: `Couldn't reach the server. Please try again.`
- **Order:**
  1. Test-writer. Jest: `alertForRejection` for 400 with `MSG`, 401 with and without `MSG` (the session text wins), 403, 500, an HTML body, a non-string `MSG`, a network error with no `response`. `installBackendErrorAlerts` with a fake axios: a backend URL dispatches `UPDATE_ALERT` once and still rejects with the same error; a Rule Engine URL dispatches nothing and still rejects; no `config` (a cancel) dispatches nothing and still rejects. The Playwright spec uses `page.route` on the mock's URL for a single write (POST only; let GET through): 401 and 403 show the banner, the page doesn't redirect, and typed values remain. Both bulk-adds: `/admin/dictionary/bulk` (route its Rule Engine calls too, because the e2e stack has none) and the vocab list's, each shows its per-row error and the banner.
  2. Implementer: a plain module. The base comes from `apiParser` itself: call it with a marker and cut there, so the dev/production branch isn't duplicated and `httpUtils.js` isn't touched. Dispatch `{ message, type: "error", status, statusText }`, then `return Promise.reject(error)`. No new action types.

## Requirement to task

| Requirement | Task | Check |
|---|---|---|
| R1, R3, R5, R7 | A2, A4, A5 | unit, property, db; R8 again end to end |
| R2 | A2 | unit |
| R4, R6, R11, R31 | A4, A5 | db and property |
| R8 | A8 | differential property |
| R9 | A8 | live contract; `contract-target.test.js` for the refusal |
| R10 | A3, A8 | db; restart in `dump-restore.test.js` |
| R12, R24, R26, R27, R28 | A3 | db, spawned process |
| R13 to R18 | A6 | unit and property; R26's overlap in A3 |
| R19, R20, R21, R23 | A7 | db |
| R22 | A7, A8 | round trip; against the mock |
| R25 | A1, A3 | placeholder test; password canary; `full`'s secret scan |
| R29 | A3, A8 | dump restores the version; identical GETs |
| R30 | A3, A4 | db |
| R32 | A10 | Jest and Playwright |
| Lint rule (design.md, Security) | A1 | `lint-sql.test.js` |

**Requirements with no check in this plan:** R10's "container restart" is proven by a process restart only. A real rollback (R12 with vm-deploy R11) is proven only by inserted `schema_migrations` rows. R17's "the proxy's access logs" is outside gc-api. M3 and M4 need the VM and the Shibboleth dev; no task here gets there.

## Ordering relative to vm-deploy

`ship/vm-deploy` is cut from the base without gc-api, and both PR into `feature-gc-2.0-ui`. Merge **gc-api first**: vm-deploy's tasks.md says "Starts after gc-api's A8". For its planner:

- D3's `deploy/api.Dockerfile` has no `apps/api` to `COPY` on that branch. `npm ci -w gc-api --omit=dev` works with this lockfile (trial, without `--omit=dev`), and needs `apps/api/package.json` in the build context.
- **The image has no `seed.js`, on purpose,** so `seed` fails there (D-5). `bin/seed.js` requires it (A7), and vm-deploy's R14 smoke seeds from the checkout.
- vm-deploy's image sets an all-interfaces `HOST` (P2 only requires that gc-api honours it). D4's env file sets `GC_INSTRUCTOR_DEPTS=*` and `GC_INSTRUCTOR_AFFILIATIONS=faculty;staff` (design.md, production action 2).
- D5's gate should call `scripts/test-db.sh` rather than a `mysql:8.4` service (P4). The db tests need `TEST_DB_ADMIN_URL` and `TEST_DB_CONTAINER`.
- vm-deploy's design says the proxy sets affiliation from `eduPersonAffiliation`, and gc-api's from `primary-affiliation`. gc-api works with either, but a multi-valued `eduPersonAffiliation` would make a student worker an instructor. D6 or the Shibboleth dev should settle it. Read, not tested.
- Overlap: AGENTS.md (A9 and D7). Otherwise none: `.github/workflows/contract.yml` and `scripts/` here, `deploy/` there.

## After all tasks (the lead)

On `ship/gc-api`: `agent-verify fast`, then `scripts/test-db.sh`, then `agent-verify full`, then `agent-verify diff`, one at a time. `full` builds both apps sequentially, so nothing else may be running. Done on this spec means the `VERIFY full` line **and** the `test-db: PASS` line (design.md, Testing approach).

## DAG

```mermaid
graph TD
  A1[A1 scaffold] --> A2[A2 pure logic, plumbing]
  A2 --> A6[A6 auth, CORS, write log]
  A6 --> A3[A3 test-db.sh, schema, startup]
  A3 --> A4[A4 dictionary, course tree]
  A4 --> A5[A5 vocab, assignments]
  A5 --> A7[A7 import, export, seed]
  A4 --> A8[A8 differential, contract, CI]
  A5 --> A8
  A6 --> A8
  A7 --> A8
  A8 --> A9[A9 docs]
  A10[A10 admin failure signal] --> A9
```
