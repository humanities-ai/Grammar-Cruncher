# gc-api

The Grammar Cruncher backend API: Node (no framework) and MySQL. It replaces the external GC backend
that production used to talk to (`https://grammarcruncher.languages.ufl.edu/api`, named here as text only;
nothing in this repo or its tests contacts it). Locally, both apps still use the zero-dependency mock
backend (`apps/admin/mock-backend`, :3002) unless you run gc-api on that port yourself.

The contract is the mock's: route tables and details are in `apps/admin/mock-backend/README.md`.
gc-api adds `GET /healthz`, 401/403 `{ MSG }` under `AUTH_MODE=header`, 413 for oversized bodies and
503 while the database is away. Its deliberate differences from the mock (referential integrity and a
few others) are listed in `docs/specs/gc-api/design.md`.

## Configuration

**Environment variables only (P1).** gc-api reads `process.env` and no `.env` file, so nothing here
needs one. `.env.example` is a list of variable names and placeholder values, not a file gc-api loads: export them in the shell, or give them to the process manager (vm-deploy's `env_file`). Nothing prints `DATABASE_URL`
or a password.

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | none; required | `mysql://user:password@host:port/database`. Not set, not a URL, or not `mysql:` makes the tools and the server exit 1 (the server writes one `gc-api refuses to start` line to stderr). A valid URL whose database can't be reached is different: the server keeps retrying and answers 503 until it can connect. |
| `HOST` | `127.0.0.1` | Bind address. **Never `0.0.0.0` or `::` on a dev box**: there is no login in `AUTH_MODE=none`, and these boxes have public IPs. In production the port is reachable only from the proxy. |
| `PORT` | `3002` | An integer 0 to 65535, else it refuses to start. 3002 is the mock's port too, so run one or the other. |
| `AUTH_MODE` | `none` outside production | `header` trusts identity headers set by the proxy; `none` allows everyone. Any other value refuses to start. |
| `NODE_ENV` | unset | `production` makes `AUTH_MODE` mandatory and requires `header`; otherwise it refuses to start. |
| `AUTH_USER_HEADER`, `AUTH_DEPT_HEADER`, `AUTH_AFFILIATION_HEADER` | `X-Remote-User`, `X-Remote-Dept`, `X-Remote-Affiliation` | Names of the three identity headers. |
| `GC_INSTRUCTORS` | empty | `;`-separated identities that are instructors regardless of the rules below. |
| `GC_INSTRUCTOR_DEPTS` | empty | `;`-separated departments (or `*`) whose members are instructors. |
| `GC_INSTRUCTOR_AFFILIATIONS` | `faculty;staff` | `;`-separated affiliations (or `*`) whose members are instructors. Setting both this and `GC_INSTRUCTOR_DEPTS` to `*` refuses to start. |
| `CORS_ORIGINS` | empty | `,`-separated origins allowed to call the API. |
| `GC_MIGRATIONS_DIR` | `apps/api/migrations` | Tests only. |

Everyone who is not an instructor can read courses, words, and the student assignment routes; every other
route needs an instructor. Unknown routes are denied to non-instructors. The identity headers are
trustworthy only because the proxy removes client-sent copies. Details: design.md, "Authorization".

## Run

From the repo root, with `DATABASE_URL` pointing at a **local or throwaway** MySQL:

```bash
npm run migrate -w gc-api      # applies pending migrations, under a lock; safe to repeat
npm start -w gc-api            # listens on 127.0.0.1:3002
curl -s http://127.0.0.1:3002/healthz   # 200 {"ok":true,"schema":N}, or 503 {"ok":false}
```

The server starts listening at once and connects in the background; it answers 503 on `/healthz` and
every route until the schema is current, and recovers when the database returns. Migrations run on startup
as well, under the same lock as `migrate`. Never point any of this at a hosted database.

## Tests

| Command | What |
|---|---|
| `npm test -w gc-api` | Unit tests (`test/unit/`, no database). Also run by `agent-verify fast`. |
| `npm run test:property -w gc-api` | Property tests (`test/property/`, fast-check). Run by `agent-verify full`. |
| `npm run lint -w gc-api` | eslint 8. |
| `scripts/test-db.sh` | Database, differential and contract suites against a throwaway MySQL. |

### scripts/test-db.sh

Takes no arguments. **Docker is required** (exit 3 and "Nothing was tested" without it); there is no
skip path. It starts a MySQL container and volume that it names itself, publishes MySQL on 127.0.0.1
only, creates a `gc_api` user with exactly the production grants, then runs three steps and always
removes what it made:

1. `db`: `npm run test:db -w gc-api`
2. `differential`: `npm run test:differential -w gc-api` (gc-api against the mock, on every route)
3. `contract`: `scripts/contract.sh --target api` (must print `14 passed, 0 failed`)

Each step's output is in `.agent/logs/test-db-<step>.log`. All steps run even after one fails. A step is
green only with exit 0 and a non-zero pass count with zero fail, cancelled, skipped and todo. **The last
line is the verdict**, for example `test-db: PASS db=129 differential=13 contract=14` or
`test-db: FAIL <steps> (logs: ...)`. Passwords are generated per run and never printed.

Morning check: `docker ps -a --filter label=gc.test-db=1` should list nothing. The script only reports
earlier leftovers (it never removes a container it didn't create in this run), so one that shows up is
from an interrupted run; remove it by name with `docker rm -f <name>` and `docker volume rm <name>`.
MySQL adds about 400 MB: don't run it beside a production build, the dev stack or e2e.

### scripts/contract.sh --target api

Runs `apps/admin/mock-backend/verify.js` (the contract check) against gc-api instead of the mock. It
needs `DATABASE_URL`, refuses if anything is already listening on 127.0.0.1:3002, seeds, starts gc-api,
waits up to 60 s for `/healthz`, and stops it. You normally get it through `scripts/test-db.sh`, which
provides the database. Without `--target` it checks the mock, as before.

## Import, export and seed

All three read `DATABASE_URL` from the environment, apply migrations first (the same function and lock as
`migrate`), do not retry, and exit non-zero if the database is unreachable (2) or the request is refused
or invalid (1).

```bash
npm run import -w gc-api -- [--replace] snapshot.json
npm run export -w gc-api -- [file]       # default gc-snapshot-<UTC>.json
npm run seed -w gc-api
```

- **Paths** are resolved against the directory you typed the command in (`INIT_CWD`), not `apps/api`
  (P15). `export` prints the absolute path it wrote and refuses to overwrite an existing file (P14).
  It also refuses, without creating anything, if the schema is absent.
- **`import`** refuses a database that already has content (any row in `words`, `courses`, `modules`,
  `sections`, `vocab_lists` or `assignments`; counters alone aren't content). It validates the whole
  file and lists every bad record before writing anything. It also refuses (exit 1, nothing written)
  while another `import` or `seed` holds the import lock (`GET_LOCK` on `gc_import_<database>`); wait for
  it to finish and run again.
- **`import --replace` deletes all content** in the database, in the same transaction as the import.
  It prints a count per type first. A rejected import under `--replace` deletes nothing. Do not use it
  on production data without a fresh export.
- **`seed`** loads the mock's synthetic seed (`apps/admin/mock-backend/seed.js`) into an empty database.
  It **does not refuse under `NODE_ENV=production`** (P17): the VM smoke check seeds from a checkout. Don't
  seed production (decision D-5). The deployed image has no `seed.js` and can't run it; use a checkout.

### Snapshot format

```json
{
  "format": "gc-snapshot/1",
  "word":   { "words": [ ... ] },
  "course": [ ... ], "module": [ ... ], "section": [ ... ],
  "vocab":  [ ... ],
  "assignments": [ { ... } ],
  "counters": { "word": 70 }
}
```

Each key has the shape of the matching GET response (`GET word`, `GET course` with embedded module and
section, `GET module`, `GET section`, `GET vocab`, and `GET assignment-admin/{id}` for every id). Rows
are inserted in file order, which sets their order. Ids may be numbers and are stored as strings.
`counters` is optional (omit it for an old-system export): each counter becomes the larger of the given
value and the highest numeric id suffix plus one. A vocab entry's `spelling` is ignored on import and
re-read from the dictionary; a differing one is counted in the report, not rejected.

**This format is an inference.** The old API's response shapes are known only from what the two apps read
of them, not from its code or documentation. A real export from the old system may need a small
conversion before `import` accepts it. Whoever produces the first real export should run `import` against
a throwaway database first and read the list of rejected records; fixing the snapshot and retrying is the
intended loop. Decision D-5 asks for an early sample for this reason.

## Install recipe (adding or changing a dependency)

`npm install <pkg> -w gc-api` does the wrong thing in this repo: on a new workspace it can do nothing and
exit 0, and otherwise it hoists packages to the root (101 packages including `eslint`), which makes CRA 3's
preflight abort admin's build. The tested recipe:

1. Declare the dependency by hand in `apps/api/package.json`.
2. From the repo root, using mise's npm 10.8.2, with **no `-w`**:
   `npm install --package-lock-only --install-strategy=nested --no-audit --no-fund`
3. Check `ls node_modules` shows only the workspace links (`gc-admin`, `gc-api`, `gc-student`, ...).
4. `npm ci -w gc-api` installs it; `agent-verify fast` checks it.
