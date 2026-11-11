# GC API (new MySQL backend): design

## Shape of the service
`apps/api`, workspace `gc-api`, Node 20, CommonJS. It is plain `node:http`, like the mock, with
`mysql2/promise` as the only runtime dependency. There is no framework: the routing is the mock's
`route()` switch, ported, and a framework would add hoisting risk to a lockfile that must keep
the root `node_modules` empty (AGENTS.md "Never").

```
apps/api/
  package.json        scripts below
  .env.example        DATABASE_URL, AUTH_MODE, AUTH_{USER,DEPT,AFFILIATION}_HEADER,
                      GC_INSTRUCTORS, GC_INSTRUCTOR_DEPTS, GC_INSTRUCTOR_AFFILIATIONS, CORS_ORIGINS, PORT, HOST
  src/server.js       HTTP plumbing: body limits, version-segment strip, error -> { MSG }, healthz
  src/auth.js         identity from the header, instructor check, route classification (R13–R16)
  src/routes.js       resource switch, same structure as mock route()
  src/shape.js        courseShape, vocabShape, assignmentBase/Detail, studentAssignment (ported)
  src/recycle.js      recycleFields (vocab-recycle R10), ported verbatim with its tests
  src/snapshot.js     snapshot read, validate, write
  src/repo/*.js       SQL per resource; every write takes a transaction handle
  src/db.js           pool, withTx(), startup state (R12, R26, R27)
  migrations/NNN_*.sql  forward-only, numbered
  bin/{migrate,import,export,seed}.js
  test/unit/          no database: shapes, recycle, auth, URL parsing, error mapping
  test/db/            needs DATABASE_URL to a throwaway MySQL; fails loudly without one
  test/differential/  gc-api vs mock backend, generated op sequences (R8, R22)
```

**Scripts**, named so the kit and the root scripts find them:

| Script | Runs | Picked up by |
|---|---|---|
| `test` | `node --test test/unit/` | `agent-verify fast` |
| `test:ci` | same as `test` | root `npm test` |
| `test:property` | fast-check properties that need no database (auth, R14) | `agent-verify full` |
| `test:db`, `test:differential` | need `DATABASE_URL` | `scripts/test-db.sh`, CI |
| `lint` | `eslint src bin test` | `agent-verify fast`, root `npm run lint` |
| `start`, `migrate`, `import`, `export`, `seed` | the service and its tools | |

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
- 503 `{ MSG }` while the database is unreachable.

**Write semantics, kept from the mock, because they aren't obvious:**
- `PUT assignment-admin/{id}` is a **full replace** apart from the recycle rule (R5). An absent
  `moduleid` clears the module. The form always sends the whole assignment.
- `PUT course`, `module`, `section` and `vocab` are **partial**: only keys present change.
- `PUT word/{originalPos}/{id}` **merges** into the stored word. The id alone finds the row: the mock
  ignores `originalPos`, and so does gc-api. `pos` comes from the body, lowercased.
- `start` and `due` go through `Number()`. A non-numeric value is stored as `NULL`, which is what the
  mock's `NaN` serializes to.

### Deliberate differences from the mock
The differential test (R8) skips these explicitly; anything else that differs is a bug.
1. **Referential integrity.** POSTing a module or section with a missing or unknown `courseid`, an
   assignment with a non-null unknown `vocabid`, `moduleid` or `sectionid`, a vocab list naming an
   unknown module, or a vocablist entry with an unknown `posid` → **400**. The mock accepts the first
   three (a missing `courseid` becomes the string `"undefined"`), and silently drops the last two.
   Absent or null assignment references stay legal (R7). A null `moduleid` is stored as `NULL`; the
   mock turns it into the string `"null"`, which then reads as no module.
2. **Vocab entries join the dictionary when read.** The mock copies `spelling` into the list at save
   time, so renaming a word leaves stale spellings in lists. gc-api reads the current spelling.
   The differential generator avoids rename-after-add, and a dedicated db test pins the new
   behavior.
3. **Auth** (R13 to R18) and **CORS** (R18) exist; the mock has neither.
4. **Absent fields read as `null`, not missing,** for an assignment's `name`, `type`, `grade` and
   `directions`, and a course's, module's, section's or vocab list's `name`. The mock stores
   `undefined`, which JSON omits. The generator always sends them; admin's forms send `name` always.
5. **A `PUT word` body can't change `id` or `posid`.** The path decides. In the mock, a body `id` would
   overwrite the stored one.
6. **Length limits.** Over-long values get 400 (R7), and a vocab list's repeated module is stored once.
   The mock has no limits and keeps the duplicate.
7. **Status codes:** 413 for an oversized body, and 503 while the database is down.
8. **Values typed columns can't hold (D-8).** A `start` or `due` that isn't a safe integer reads as `NULL`.
   A non-null, non-string `name`, `spelling`, `type`, `pos`, `description`, `punctuation` or `mapping` gets
   400, and so does a body that isn't a JSON object. The mock keeps all of these. No client sends them.
9. **`assignment-section` after a section is deleted (D-10).** `GET assignment-section/<deleted id>`
   answers `[]`: the foreign key sets the assignments' `sectionid` to `NULL` (difference 1, R6's "read it
   as null or omit it"). The mock keeps the dangling id and still lists the assignments that held it.
   The differential suite reads `assignment-section` only for live sections.

## Data model (MySQL 8.4, InnoDB, `utf8mb4`)
IDs are `VARCHAR(32)` strings. New ids continue the mock's scheme (module `m<n>`, vocab `vl<n>`,
others `<n>`) from an `id_counters` table (`next` is the next id to hand out). `nextId` is one upsert inside
the write's transaction, `INSERT … VALUES (?, 2) ON DUPLICATE KEY UPDATE next = next + 1`, then a read of
`next - 1`. It takes no gap lock before inserting, so two first-ever creates on an empty table don't
deadlock.

| Table | Columns (FKs) |
|---|---|
| `schema_migrations` | `version` PK, `min_code_schema`, `applied_at` |
| `id_counters` | `name` PK, `next` |
| `words` | `id` PK, `seq` (order, unique, auto-increment), `pos`, `spelling` NULL, `spelling_lc` (indexed), `data` JSON: every other field the admin form sends |
| `courses` | `id` PK, `seq`, `name` NULL |
| `modules`, `sections` | `id` PK, `seq`, `name` NULL, `course_id` → courses ON DELETE CASCADE |
| `vocab_lists` | `id` PK, `seq`, `name` NULL |
| `vocab_list_modules` | `vocab_id` → vocab_lists CASCADE, `ord`, `module_id` → modules CASCADE; PK (`vocab_id`, `ord`); unique (`vocab_id`, `module_id`) |
| `vocab_entries` | `vocab_id` → vocab_lists CASCADE, `basket` ENUM(noun,verb,modifier), `ord`, `word_id` → words CASCADE, `pos`; PK (`vocab_id`, `basket`, `ord`) |
| `assignments` | `id` PK, `seq`, `name` NULL, `type` NULL, `grade` JSON, `published` TINYINT, `start`/`due` BIGINT NULL (epoch ms, as the apps send), `vocab_id` → SET NULL, `module_id`/`section_id` → SET NULL, `directions` JSON, `passage` JSON, five recycle columns |
| `assignment_positions` | `assignment_id` → assignments CASCADE, `ord`, `description` TEXT, `punctuation`, `mapping`; PK (`assignment_id`, `ord`) |

- **Collation: every table is `utf8mb4_0900_bin`, declared in the migration** rather than inherited from
  the database. It gives R30's exact comparison everywhere: byte-exact and `NO PAD`. MySQL's default
  `_ci` collations treat `M1` as `m1`, `ß` as `ss` and can ignore umlauts (`schon` = `schön`), and the
  older `utf8mb4_bin` is `PAD SPACE`, so `Kind ` would equal `Kind`
  ([MySQL 8.4 manual](https://dev.mysql.com/doc/refman/8.4/en/charset-binary-collations.html)).
- **Connection charset** is set to `utf8mb4` in the pool config, explicitly, and a db test round-trips
  an umlaut and an emoji through every text column (R30).
- **Spelling lookup** compares `spelling_lc`, which JavaScript computes with `toLowerCase()` on write
  and on query. A word with no spelling stores `''` there and matches only an empty query, like the mock.
- **Row order (R31):** `seq` is the only order, and every list query ends `ORDER BY seq`. Nested lists
  order by `ord`. Updates never change `seq`, and a `PUT vocablist/{id}` rewrites `ord` from the body.
- **`words.data` as JSON**: the mock stores the whole POST body, and the word form's fields vary
  by POS (gender, weak, plural, form[], auxiliary, tmp, link[], …). Fixing columns now would
  risk silently dropping a field the form sends. The response is `{ ...data, id, posid: id, pos,
  spelling }`.
- **JSON columns hold scalars as well as objects.** `directions` is usually a string and `passage` can
  be a string, an object or null, so writes always `JSON.stringify`. A db test pins `""`, `null`, a
  string and an object coming back unchanged, and treats SQL `NULL` and JSON `null` alike on read.
- **No triggers, routines, events or views** (R28). A db test checks `information_schema`.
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
  "assignments": [ { … }, … ],               // GET assignment-admin/{id} for every id
  "counters": { "word": 70, … }              // optional; omit for an old-system snapshot
}
```
- **Order:** rows are inserted in file order, which sets `seq` (R31).
- **Counters:** each is set to the larger of the given value and the highest numeric id suffix plus one.
  `seed.js` has counters ahead of its ids (`assignment: 300`, highest id `201`), so without this field the
  next assignment would be `202` on gc-api and `300` on the mock, and R8 would fail.
- **Ids** may arrive as numbers from the old system and are stored as strings (R19).
- **Stale spellings:** a vocab entry's `spelling` is ignored on import, because it is re-read from the
  dictionary. A spelling that differs is counted in the report, not rejected.
- **The format is an inference.** The old API's shapes are known only from what the apps read, so a real
  export may need a small conversion. That's why D-5 asks for an early sample.

`seed` converts `mock-backend/seed.js`'s `makeSeed()` output into this format in memory, then
imports it.

## Authorization
| Caller | Allowed | Enforced |
|---|---|---|
| No identity (`AUTH_MODE=header`) | `GET /healthz`, CORS preflight from a listed origin | `auth.js`, before routing |
| Any UF identity | GET `course`, `word`, `word/spelling`, `assignment-student`, `assignment-section` | `auth.js` route classification |
| Instructor (R14): at launch, any UF staff or faculty member (D-2); `GC_INSTRUCTORS` is optional | everything | `auth.js` |

The identity headers can be trusted only because gc-api is reachable **only from the proxy**: its port is
never published on the host, it lives on the compose network (vm-deploy R6), and the proxy
deletes any client-sent copies of all three headers before setting them. The classification is a fixed
table in `auth.js`. Unknown routes are denied to non-instructors (fail closed).

**What the headers carry at UF.** UF's SSO page names `primary-affiliation`, `glid`, `mail` and
multivalued `UFAD_Groups`, and its example uses uppercase values, which is why comparison is
case-insensitive (R14). D-2's launch rule needs only the affiliation, so **the proxy must set
`X-Remote-Affiliation` from `primary-affiliation`** or an equivalent UF confirms. Without it nobody is an
instructor. Launch doesn't need a department attribute. `AUTH_USER_HEADER` is opaque to gc-api: whatever
the proxy puts in it (eppn or `glid`) goes in the write log and must be what `GC_INSTRUCTORS` lists if that
is ever used, and `rule-engine-prod`'s `IDENTITY_HEADER` shares the same value.

**Session expiry:** the proxy must answer `/api/*` without a session with **401**, not a redirect
to the UF IdP, or the apps' XHRs fail as opaque network errors (a seam requirement for the
Shibboleth dev; with mod_shib, a lazy session on `/api`, which UF's docs describe as
`ShibRequireSession Off` plus `require shibboleth`). Admin then shows the session message (R32).

## Admin's failure signal (R32)
Admin's request actions have no `.catch` (`apps/admin/src/actions/HTTP-requests/*.js`, 55 `.then`, 0
`.catch`) and no interceptor, so today a rejected request does nothing visible. Adding a `.catch` to
every action would change 55 chains, and each `.catch` would have to re-reject to stop the four-beat
chain. Instead there is **one response interceptor**, installed once at startup:

- `apps/admin/src/utils/backendErrors.js` exports a pure `alertForRejection(error)`, unit-tested for 400,
  401, 403, 500, non-JSON bodies and network errors, and `installBackendErrorAlerts(axios, store)`.
- It acts only on URLs under the backend base that `apiParser` would use. Admin's Rule Engine calls use
  the same axios and must stay quiet (AGENTS.md, "Two HTTP surfaces").
- The two bulk-add flows go through it as well. `BulkAddWords.jsx:155,195` and `VocabList.jsx:179` call
  the backend directly and catch their own errors, so they keep their per-row messages and also get a
  banner. That's wanted on a 401, where it explains why every row failed. A10 tests both.
- It dispatches the existing `UPDATE_ALERT` with `{ message, type: "error", status, statusText }`, then
  **re-rejects**, so the chain still stops and the form doesn't get its `submitted` flag.
- No new action types. The file is a plain module, so the class-components rule doesn't apply to it.

Student isn't changed: its actions already `.catch` and log, and an alert wouldn't help a student who
would lose their sentence by reloading.

## State machine
Assignment visibility (the only stateful content; nothing new, made explicit):
```
draft (published=0) ──publish──▶ published (published=1)
       ▲                              │
       └────────unpublish─────────────┘
student routes: draft → invisible; published → visible (start/due are informational, as today)
```
Startup (R12, R26, R27). Every state but `serving` answers `/healthz` and any route the caller may use
with 503 (auth still runs first, so 401 and 403 are unchanged):
```
waiting-for-db ──connected──▶ checking ──floor > code──▶ refuse (log all three; exit 1)
      ▲                          │ db < code     │ otherwise (db ≥ code, floor ≤ code)
      │                          ▼               ▼
      │                      migrating ──ok──▶ serving ──connection lost──▶ degraded (503)
      │                          │ error                                       │ reconnected
      │                          ▼                                             ▼
      └── retry with backoff   exit 1                                       serving
```
**Why a floor:** the 2026-10-28 draft refused to start whenever the database was newer than the code. An
update migrates the schema before healthchecks run, so a failed update would roll back to an image that
refuses to start, and vm-deploy's rollback (R11) would fail exactly when it's needed. A migration file
declares `-- min-code-schema: N` in its header, defaulting to the current floor. `migrating` holds a
`GET_LOCK` on a dedicated connection (R27) and rechecks the version once it has the lock.

## Failure modes
- **Database down:** every route returns 503 `{ MSG }` and healthz returns 503. The process stays up and
  the pool reconnects. At startup the same applies (R26). vm-deploy's 120 s health window then decides.
- **Partial write:** prevented by one transaction per request (R11). Note that MySQL DDL commits
  implicitly, so a *migration* is not atomic. Each migration is kept to one logical change, and
  vm-deploy takes a dump before every update.
- **A migration fails partway:** gc-api exits 1, compose restarts it, it fails again, and vm-deploy's
  health check rolls the image back. The previous image reads the version from `schema_migrations`,
  which the failed migration didn't reach, and serves. Any leftover DDL is expand-only, so it does no
  harm, but the next attempt can fail on it. Clearing it is manual: restore the pre-update dump, as
  vm-deploy's runbook says.
- **Rollback past a contract migration:** the floor makes gc-api refuse, so the rollback fails loudly. The
  fix is the pre-update dump, by hand (vm-deploy R12). Contract migrations should be rare and separate.
- **Concurrent writes from two instructors:** last write wins per row, as today. The id counter
  is serialized by the row lock its upsert takes (`ids.js`). InnoDB can still pick a transaction as a
  deadlock victim (ER_LOCK_DEADLOCK, errno 1213); `withTx` replays the whole transaction **once** on that
  error and on no other. That is safe because every `withTx` callback only does database work on its `conn`.
  A second deadlock is a 500.
- **Two imports at once:** `import` and `seed` take `GET_LOCK('gc_import_<database>', 0)` on their
  connection before the content check and hold it to the end. If another import holds it they print that
  and exit 1 with nothing written (R19). The name is hashed if it would pass MySQL's 64 characters.
- **Header spoofing:** only possible if gc-api's port is exposed, which R6 in vm-deploy forbids
  and a vm-deploy smoke test checks.
- **Import with dangling references** (old data is likely messy): it is rejected as a whole, with
  every bad record listed (R20), so the person running it can fix the snapshot and retry.
- **A rejected request in admin:** an alert (R32). In the student app, a console line and an empty or
  loading view; see the known limit in requirements.md.

## Security and privacy
- **Write access is broad by decision (D-2):** any UF staff or faculty member can change or delete all
  content. Nothing limits it to LLC until a department or group value is configured. What's left is
  detection and recovery: the write log (R17) and the dumps (vm-deploy R10, R16), restored by hand.
- No student data is stored. Reads don't log identity (R17). A student's eppn reaches a log only if they
  attempt a write, which admin's UI lets any signed-in person try and which gets a 403. Instructor eppns
  appear in write logs and in `GC_INSTRUCTORS`. Department and affiliation values are used for the
  decision and are never stored or logged.
- **The proxy's access logs can undo R17.** gc-api can't control them. The Shibboleth dev should keep
  identity out of them, as the Rule Engine's `--no-access-log` does for itself.
- No secrets in the repo: `DATABASE_URL` and the instructor settings live in a VM env file (vm-deploy).
- SQL only through parameterized `mysql2` queries; `lint` bans string-built SQL in `src/repo`.
- Error bodies never include SQL, stack traces or the connection string.
- Admin's static bundle is served to any signed-in student. It holds no secrets and every route it calls
  answers 403, so a student who opens `/admin` sees empty lists and alerts.

## Production actions (for Trevor and the VM owner)
1. Create the database and a least-privilege user on the VM's MySQL. Migrations need DDL, but the user
   needs no trigger, routine, event or global rights (R28):
   `CREATE DATABASE gc CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin; CREATE USER 'gc_api'@'%' IDENTIFIED BY '…';
   GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON gc.* TO 'gc_api'@'%';`
   (no grants on ECS's database; `gc_backup` is separate, see vm-deploy's plan).
2. Set `DATABASE_URL`, `AUTH_MODE=header`, `NODE_ENV=production`, `GC_INSTRUCTOR_DEPTS=*` and
   `GC_INSTRUCTOR_AFFILIATIONS=faculty;staff` in the VM's gc-api env file (D-2). `GC_INSTRUCTORS` stays
   empty. vm-deploy's compose notes list `GC_INSTRUCTORS` and not the two rule settings, so D4 must add them.
3. With the Shibboleth dev, from UF's [SSO page](https://it.ufl.edu/iam/authentication-systems/single-sign-on/):
   - A new SP needs a risk assessment, then an entry in the SP Registry by a technical or security
     contact, and annual recertification. Attribute changes go by SP Request ticket to the IAM team.
   - Needed for launch: release of the identity attribute and `primary-affiliation`, and whether its
     values are what R14 expects. What affiliation does a graduate TA have?
   - Needed only to narrow D-2 later: which attribute carries a person's department and what is LLC's
     value? Is a UFAD group for LLC instructors a better fit?
   - Agree the three header names, and that the proxy deletes client copies and answers `/api/*` with 401.
4. If a snapshot of the old data is obtained, run `import` once before cutover. Otherwise start empty, and
   don't `seed` production (D-5). vm-deploy's production action 6 says "or seed", which D-5 narrows.

## Formal model
Not needed. There's no concurrency beyond per-request transactions and the migration lock, and the
risky invariants (R3 to R5, R8, R12, R14, R22) are covered by property, differential and db tests.

## Testing approach
- `test` (unit, no DB) and `lint`: run in `agent-verify fast`. `test:property` runs in `agent-verify full`.
- **`scripts/test-db.sh`** is the one way to run everything that needs MySQL (D-3): it starts a disposable
  `mysql:8.4` on a free `127.0.0.1` port with a temp volume and generated password, runs `test:db`,
  `test:differential` and `contract.sh --target api`, and always removes the container. MySQL adds roughly
  400 MB (vm-deploy's estimate), so don't run it beside a production build.
- **It needs the Docker socket, which Claude Code's sandbox hides.** Agents run that one script outside the
  sandbox, approved per D-3. If Docker isn't available, the script exits non-zero and says so. It never
  skips, because a skipped db suite would read as green.
- **`agent-verify` doesn't run it.** `E2E_CMD` stays as it is so `agent-verify e2e` still works in the
  sandbox. So on this spec, done means `agent-verify` *and* a pasted `test-db.sh` summary line. CI runs it
  on every change to `apps/api/**` as the backstop (`api.yml`).
- R9: `verify.js` unchanged, pointed at gc-api on :3002 (its URLs come from the apps' `.env.example`).
- R32: a Playwright spec in `e2e/tests/` intercepts a backend write with 401 and 403 and asserts the banner
  text, that the form didn't redirect, and that typed values remain. It runs against the mock like the
  rest of the suite; the seed still needs nothing new.
