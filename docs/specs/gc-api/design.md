# GC API (new MySQL backend): design

## Shape of the service
`apps/api`, workspace `gc-api`, Node 20, CommonJS. It is plain `node:http`, like the mock, with
`mysql2/promise` as the only runtime dependency. There is no framework: the routing is the mock's
`route()` switch, ported, and a framework would add hoisting risk to a lockfile that must keep
the root `node_modules` empty (AGENTS.md "Never").

```
apps/api/
  package.json        scripts: start, test (unit), test:db, lint, migrate, import, export, seed
  .env.example        DATABASE_URL, AUTH_MODE, AUTH_{USER,DEPT,AFFILIATION}_HEADER,
                      GC_INSTRUCTORS, GC_INSTRUCTOR_DEPTS, GC_INSTRUCTOR_AFFILIATIONS, CORS_ORIGINS, PORT, HOST
  src/server.js       HTTP plumbing: body limits, version-segment strip, error -> { MSG }, healthz
  src/auth.js         identity from the header, instructor check, route classification (R13–R16)
  src/routes.js       resource switch, same structure as mock route()
  src/shape.js        courseShape, vocabShape, assignmentBase/Detail, studentAssignment (ported)
  src/recycle.js      recycleFields (vocab-recycle R10), ported verbatim with its tests
  src/repo/*.js       SQL per resource; every write takes a transaction handle
  src/db.js           pool, withTx(), schema version check
  migrations/NNN_*.sql  forward-only, numbered
  bin/{migrate,import,export,seed}.js
  test/unit/          no database: shapes, recycle, auth, URL parsing, error mapping
  test/db/            needs DATABASE_URL to a throwaway MySQL; fails loudly without one
  test/differential/  gc-api vs mock backend, generated op sequences (R8, R22)
```

The pure parts (`shape.js`, `recycle.js`) start as copies of the mock's code. They aren't
extracted to `packages/`: the mock must stay zero-dependency and runnable on its own, and R8
guards against the two copies drifting.

**Dependencies** (all `-w gc-api`, checked with `ls node_modules` afterwards): `mysql2`; dev only:
`fast-check` (property tests) and `eslint@8` (lint). If npm hoists any of them to the root,
install with `--install-strategy=nested`. CRA 3's preflight aborts admin's build if an `eslint`
appears higher in the tree than admin's.

## API contract
Unchanged from `apps/admin/mock-backend/README.md` (route tables, "Details that are easy to get
wrong", "Assignment fields"). Additions:
- `GET /healthz` → `200 { ok: true, schema: N }` | `503 { ok: false }`.
- 401 and 403 `{ MSG }` under `AUTH_MODE=header`.
- 413 for oversized bodies (the mock answers 400).

### Deliberate differences from the mock
The differential test (R8) skips these explicitly; anything else that differs is a bug.
1. **Referential integrity.** POSTing a module or section with a `courseid` that doesn't exist, an
   assignment with an unknown `vocabid`, `moduleid` or `sectionid`, or a vocablist entry with an
   unknown `posid` → **400**. The mock accepts the first three, and silently drops unknown vocab
   entries.
2. **Vocab entries join the dictionary when read.** The mock copies `spelling` into the list at save
   time, so renaming a word leaves stale spellings in lists. gc-api reads the current spelling.
   The differential generator avoids rename-after-add, and a dedicated db test pins the new
   behavior.
3. **Auth** (R13 to R18) and **CORS** (R18) exist; the mock has neither.

## Data model (MySQL 8.4, InnoDB, `utf8mb4`)
IDs are `VARCHAR(32)` strings. New ids continue the mock's scheme (module `m<n>`, vocab `vl<n>`,
others `<n>`) from an `id_counters` table read `FOR UPDATE` inside the write's transaction. After
an import, each counter is set to the highest numeric suffix plus one, so imported ids are kept
and new ids don't collide.

| Table | Columns (FKs) |
|---|---|
| `schema_migrations` | `version` PK, `applied_at` |
| `id_counters` | `name` PK, `next` |
| `words` | `id` PK, `pos`, `spelling`, `spelling_lc` (indexed), `data` JSON: every other field the admin form sends |
| `courses` | `id` PK, `name` |
| `modules`, `sections` | `id` PK, `name`, `course_id` → courses ON DELETE CASCADE |
| `vocab_lists` | `id` PK, `name` |
| `vocab_list_modules` | (`vocab_id` → vocab_lists CASCADE, `module_id` → modules CASCADE) PK |
| `vocab_entries` | `vocab_id` → vocab_lists CASCADE, `basket` ENUM(noun,verb,modifier), `ord`, `word_id` → words CASCADE, `pos` |
| `assignments` | `id` PK, `name`, `type`, `grade` JSON, `published` TINYINT, `start`/`due` BIGINT NULL (epoch ms, as the apps send), `vocab_id` → SET NULL, `module_id`/`section_id` → SET NULL, `directions` JSON, `passage` JSON, five recycle columns |
| `assignment_positions` | `assignment_id` → assignments CASCADE, `ord`, `description`, `punctuation`, `mapping` |

- **Spelling lookup** compares `spelling_lc`, which JavaScript computes with `toLowerCase()` on
  write and on query, in a `utf8mb4_bin` column. MySQL's `_ci` collations treat `ß` as `ss` and
  can ignore umlauts (`schon` = `schön`), which would merge distinct German words. A db test
  pins `schon` ≠ `schön` and `Straße` ≠ `Strasse`.
- **`words.data` as JSON**: the mock stores the whole POST body, and the word form's fields vary
  by POS (gender, weak, plural, form[], auxiliary, tmp, link[], …). Fixing columns now would
  risk silently dropping a field the form sends. The response is `{ ...data, id, posid: id, pos,
  spelling }`.
- `mapping` is stored as sent, blank included (the known ECS gap in AGENTS.md is the admin form's
  problem, not this spec's). Validating it would be a behavior change, and it gets its own spec.

## Snapshot format (import / export / seed)
One JSON file, shaped like the old API's GET responses, so whoever produces it from the old
system needs no knowledge of this schema:
```json
{
  "format": "gc-snapshot/1",
  "word":   { "words": [ … ] },              // GET word
  "course": [ … ],                           // GET course (with embedded module/section)
  "module": [ … ], "section": [ … ],         // GET module, GET section
  "vocab":  [ … ],                           // GET vocab
  "assignments": [ { … }, … ]                // GET assignment-admin/{id} for every id
}
```
`seed` converts `mock-backend/seed.js`'s `makeSeed()` output into this format in memory, then
imports it.

## Authorization
| Caller | Allowed | Enforced |
|---|---|---|
| No identity (`AUTH_MODE=header`) | `GET /healthz` only | `auth.js`, before routing |
| Any UF identity | GET `course`, `word`, `word/spelling`, `assignment-student`, `assignment-section` | `auth.js` route classification |
| Instructor: eppn in `GC_INSTRUCTORS`, or LLC department + instructor affiliation (R14) | everything | `auth.js` |

The identity headers can be trusted only because gc-api is reachable **only from the proxy**: its port is
never published on the host, it lives on the compose network (vm-deploy R5), and the proxy
deletes any client-sent copies of all three headers before setting them. The classification is a fixed
table in `auth.js`. Unknown routes are denied to non-instructors (fail closed).

**Session expiry:** the proxy must answer `/api/*` without a session with **401**, not a redirect
to the UF IdP, or the apps' XHRs fail as opaque network errors (a seam requirement for the
Shibboleth dev; with mod_shib, a lazy session on `/api`). The apps show their usual error alert.
Reloading the page sends the user through login again.

## State machine
Assignment visibility (the only stateful content; nothing new, made explicit):
```
draft (published=0) ──publish──▶ published (published=1)
       ▲                              │
       └────────unpublish─────────────┘
student routes: draft → invisible; published → visible (start/due are informational, as today)
```
Schema lifecycle at boot: `db < code` → migrate → serve; `db = code` → serve;
`db > code` → refuse (R12); migration error → exit 1.

## Failure modes
- **Database down:** each request returns 500 `{ MSG }` and healthz returns 503. The process
  stays up and the pool reconnects.
- **Partial write:** prevented by one transaction per request (R11). Note that MySQL DDL commits
  implicitly, so a *migration* is not atomic. Each migration is kept to one logical change, and
  vm-deploy takes a dump before every update.
- **Concurrent writes from two instructors:** last write wins per row, as today. The id counter
  is serialized by `FOR UPDATE`.
- **Header spoofing:** only possible if gc-api's port is exposed, which R5 in vm-deploy forbids
  and a vm-deploy smoke test checks.
- **Import with dangling references** (old data is likely messy): it is rejected as a whole, with
  every bad record listed (R20), so the person running it can fix the snapshot and retry.

## Security and privacy
- No student data is stored. Reads don't log identity (R17). Instructor eppns appear only in
  write logs and in `GC_INSTRUCTORS`. Department and affiliation values are used for the
  decision and are never stored or logged.
- No secrets in the repo: `DATABASE_URL` and the instructor settings live in a VM env file (vm-deploy).
- SQL only through parameterized `mysql2` queries; `lint` bans string-built SQL in `src/repo`.
- Error bodies never include SQL, stack traces or the connection string.

## Production actions (for Trevor and the VM owner)
1. Create the database and a least-privilege user on the VM's MySQL:
   `CREATE DATABASE gc CHARACTER SET utf8mb4; CREATE USER 'gc_api'@'%' IDENTIFIED BY '…';
   GRANT ALL ON gc.* TO 'gc_api'@'%';` (no grants on ECS's database).
2. Set `DATABASE_URL`, `AUTH_MODE=header`, `GC_INSTRUCTOR_DEPTS=<LLC's value>`, `GC_INSTRUCTORS=<override eppns>`
   and `NODE_ENV=production` in the
   VM's gc-api env file.
3. With the Shibboleth dev: ask UF IAM to release eppn, the department attribute and
   `eduPersonAffiliation` to the SP; find LLC's department value; agree on the three header names
   (requirements open questions 1 to 3).
4. If a snapshot of the old data is obtained, run `import` once before cutover. Otherwise run
   `seed`, or start empty.

## Formal model
Not needed. There's no concurrency beyond per-request transactions, and the risky invariants
(R3 to R5, R8, R14, R22) are covered by property and differential tests.

## Testing approach
- `test` (unit, no DB): runs in `agent-verify fast`.
- `test:db` and `test:differential`: need a throwaway MySQL. They run in CI (an `api.yml` job with a
  `mysql:8.4` service) and locally via `agent-verify e2e`, where `scripts/contract.sh --target api`
  starts a disposable MySQL container. Claude Code's sandbox can't reach the Docker socket, so
  agents run e2e outside the sandbox or rely on CI. That is a known gap, stated rather than hidden.
- R9: `verify.js` unchanged, pointed at gc-api on :3002 (its URLs come from the apps' `.env.example`).
