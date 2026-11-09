# GC API (new MySQL backend): requirements

Draft of 2026-10-28, revised 2026-11-09 against the current code. **Not yet approved.** Companion
spec: `docs/specs/vm-deploy/` (how this runs on the UF VM). `vm-deploy` and `rule-engine-prod` cite
these requirements by number, so R1 to R25 keep their numbers and new ones are added at the end.

## Decisions from `/decide` (Trevor, 2026-11-09)
All answered; the briefs and answers are in `decisions.md`. Nothing is open.

| Id | Decision | Answer | Replaces |
|---|---|---|---|
| D-1 | Should gc-api's branch also make admin show rejected requests? | Yes: R32, task A10 | |
| D-2 | Who counts as an instructor at launch? | Any UF staff or faculty, in any department, with no individual list (R14) | Questions 1 and 2 of the 2026-10-28 draft |
| D-3 | How do agents get a throwaway MySQL? | `scripts/test-db.sh`, Docker outside the sandbox | |
| D-4 | What happens when a module or section in use is deleted? | R6 as written; separate admin bugfix, before M4 | |
| D-5 | What does production start with if there is no snapshot? | Empty; `seed` is for CI and test only. Nobody is named yet to try a sample export | Question 4 of the draft |
| D-6 | What target dates? | None | |
| D-7 | How does `test-db.sh` get Docker during an unattended run? | No sandbox exclusion tonight: A3 parks at its verify, and A4, A5, A7, A8, A9 wait | |
| D-8 | May gc-api refuse or normalize values typed columns can't hold? | Yes: design.md, deliberate difference 8; R7 | |

**Header names** (question 3 of the draft) need no decision. `X-Remote-User`, `X-Remote-Dept` and
`X-Remote-Affiliation` are defaults and all three are configurable. The Shibboleth dev confirms them
at hand-off (design.md, "Production actions").

## Decisions (from Trevor, 2026-10-28)
1. **GC gets a new backend.** Nobody on the team has seen or owns the current one
   (`grammarcruncher.languages.ufl.edu/api`), so it is replaced, not extended.
2. **MySQL**, in its own container on the UF VM, like ECS (deployment details in `vm-deploy`).
3. **Node** (20.20.2, from `mise.toml`), in this monorepo, at `apps/api` (workspace `gc-api`).
4. **Existing content is migrated if it can be obtained.** That means a one-time import from a
   snapshot (D-5).
5. **The site is public behind Shibboleth.** The UF VPN is needed only to reach the VM itself (SSH).
   Another dev owns the Shibboleth SP; this spec defines only the seam (R13 to R18).
6. **Students sign in too.** Every API route except `/healthz` needs a UF identity. Student reads
   still don't record who the student is (R17).
7. **Instructors were to be identified by department:** people in UF's Department of Languages,
   Literatures, and Cultures (LLC). **D-2 changes this for now:** any UF staff or faculty member is an
   instructor. R14 keeps the department setting, so narrowing to LLC later is a config change.

## Context
Both apps talk to one backend API for all content. The dictionary, courses/modules/sections, vocab
lists and assignments are written by instructors in `apps/admin` and read by `apps/student`. The
production API is external, unowned and unauthenticated (only a `hash` query string). The only full
description of it is in this repo: the mock backend (`apps/admin/mock-backend/server.js`), its route
tables in `mock-backend/README.md`, its 117 `node:test` tests, and `verify.js`, which makes the 14
calls both apps actually make.

That description becomes the contract for a real server. Because gc-api keeps the same paths and
shapes, the apps' **calls** don't change. Only the URL they are built with changes, and that is the
`vm-deploy` spec's job. The one app change is admin's failure signal (R32), because gc-api adds
failures that admin currently shows nothing for.

Users: **instructors**, who read and write through admin, and **students**, who read published
assignments through the student app. Neither group sees this service directly.

## Requirements

### Contract (same routes and shapes as the mock backend)
- R1. THE gc-api SHALL serve every route in `mock-backend/README.md`'s two route tables with the same
  method, path and success response shape, including each listed detail:
  - `stat` (not `stats`)
  - `word` wrapped as `{ words }`
  - all six POS buckets on `word/spelling`
  - `assignment-student/{id}` as an array and `assignment-admin/{id}` as an object
  - `POST vocab` returning a string `id`
  - `vocablist` as its own resource
  - modifiers, articles, prepositions and pronouns all in `modifierlist`, keeping their `pos`
  - `POST word` defaulting `link` to `[]`
- R2. THE gc-api SHALL accept and ignore an optional leading path segment matching `/^v\d/i`
  (`v1.1`, `v1.2`) and a `hash` query parameter, so both the dev and the production URL forms of
  `apiParser` work.
- R3. [PROPERTY] Every `id`, `posid`, `courseid` and nested `{ id }` in any response SHALL be a string,
  and every `vocabid` SHALL be a string or `null`. A word's `posid` SHALL equal its `id`. A vocab entry
  served inside `assignment-student/{id}` SHALL carry the dictionary word's `id` as `id`.
- R4. [PROPERTY] The `assignment-student` and `assignment-section` routes SHALL never return an
  assignment whose `published` isn't 1. `assignment-student/{id}` for an unpublished or missing
  assignment SHALL return `[]` with status 200.
- R5. [PROPERTY] Recycle fields SHALL follow vocab-recycle's R10 normalization exactly. A
  `PUT assignment-admin/{id}` whose body has none of the five recycle keys SHALL keep the stored
  settings.
- R6. WHEN a course is deleted THE gc-api SHALL delete its modules and sections. WHEN a word is deleted
  it SHALL disappear from every vocab list. WHEN a vocab list is deleted every assignment using it
  SHALL get `vocabid: null`. WHEN a module or section is deleted, assignments and vocab lists
  that referenced it SHALL read it as `null` or omit it, as the mock does (see D-4 for what that does
  to admin's edit page).
- R7. IF a request fails THEN THE gc-api SHALL answer with a non-2xx status and the JSON body `{ MSG }`:
  - 400 for invalid JSON or a body that isn't a JSON object; for a non-null reference to a course,
    module, section, vocab list or word that doesn't exist; for a module or section with no `courseid`;
    for a value longer than its column; or for a non-null, non-string value in a text field (D-8)
  - 404 for an unknown resource or id
  - 405 for an unsupported method
  - 413 for a body over 5 MB
  - 503 while the database can't be reached (R26)
  - 500, with a generic MSG, for anything else (no stack traces or SQL in the body)

  An absent or null `moduleid`, `sectionid` or `vocabid` on an assignment SHALL NOT be an error: admin
  sends none when nothing is selected (`forms/assignments/index.js:62`).
- R8. [PROPERTY] **Differential:** for any sequence of valid admin writes (generated), every GET in the
  contract SHALL return the same JSON from gc-api as from the mock backend given the same sequence.
  Array order counts; object key order doesn't (MySQL's JSON type reorders keys). The only exceptions
  are the deliberate differences listed in design.md ("Deliberate differences from the mock").
- R9. WHEN `scripts/contract.sh --target api` runs THE live contract check (`verify.js`, 14 calls)
  SHALL pass against gc-api loaded with the seed. It SHALL fail rather than reuse a server already on
  :3002, so a running mock can't produce a false pass.

### Persistence and schema
- R10. THE gc-api SHALL store all content in a MySQL 8.4 database. Restarting the process or its
  container SHALL lose nothing.
- R11. Each write request SHALL be one transaction. A `PUT vocablist/{id}` that fails partway, or an
  assignment save with positions that fails partway, SHALL leave the earlier state intact.
- R12. WHEN gc-api starts THE gc-api SHALL compare three numbers: the **code's** version (the highest
  migration it ships), the **database's** version (the highest applied), and the database's **floor**
  (the highest `min_code_schema` of any applied migration, meaning the oldest code that can use it).
  - IF database < code THEN it SHALL apply the pending migrations in order before serving content.
  - IF a migration fails THEN it SHALL exit non-zero without serving.
  - IF floor > code THEN it SHALL refuse to start and log all three numbers.
  - OTHERWISE it SHALL serve without migrating, including when database > code, which is what an image
    rollback looks like (vm-deploy R11).

  Every migration SHALL leave the schema readable and writable by the previous release, and SHALL
  leave the floor unchanged. A later release may contract the schema, which raises the floor, once no
  supported release uses what it removes.

### Authorization (the Shibboleth seam)
- R13. WHILE `AUTH_MODE` is `header` THE gc-api SHALL take the user's identity only from the header
  named by `AUTH_USER_HEADER` (default `X-Remote-User`). IF it is missing or empty THEN gc-api SHALL
  answer 401 `{ MSG }` and not touch the database.
- R14. [PROPERTY] WHILE `AUTH_MODE` is `header`, an identity is an **instructor** WHEN either:
  - it is in `GC_INSTRUCTORS` (optional; empty at launch), or
  - the header named by `AUTH_DEPT_HEADER` (default `X-Remote-Dept`) holds a value in
    `GC_INSTRUCTOR_DEPTS` *and* the header named by `AUTH_AFFILIATION_HEADER` (default
    `X-Remote-Affiliation`) holds a value in `GC_INSTRUCTOR_AFFILIATIONS` (default `faculty;staff`).

  An empty or unset `GC_INSTRUCTOR_DEPTS` SHALL turn the rule off, and so SHALL an empty
  `GC_INSTRUCTOR_AFFILIATIONS`. Empty SHALL never mean "any". Only the literal value `*` drops one test.
  IF both are `*` THEN gc-api SHALL refuse to start, because that would make every student an
  instructor. **D-2's launch settings are `GC_INSTRUCTOR_DEPTS=*` and
  `GC_INSTRUCTOR_AFFILIATIONS=faculty;staff`.** Narrowing later needs only a config change: a department
  value, or `AUTH_DEPT_HEADER` naming another attribute the proxy passes, such as a UFAD group.

  Only an instructor SHALL be able to call POST, PUT or DELETE on any resource, or read any route not
  listed in R15 (`assignment-admin`, `stat`, `module`, `section`, `vocab` and anything unknown). Any
  other identity SHALL get 403 `{ MSG }`, and no stored row SHALL change. Attribute headers SHALL be
  read only from the configured names. Every comparison, including `GC_INSTRUCTORS`, is of whole values,
  case-insensitive after trimming, with multi-valued headers split on `;`, so `LLC2` never matches `LLC`.
- R15. WHILE `AUTH_MODE` is `header` any authenticated identity SHALL be able to read
  `assignment-student`, `assignment-section`, `course`, `word` and `word/spelling`. These are all the
  backend routes the student app calls (`apps/student/src/actions/HTTP-requests/getActions.js`).
- R16. `AUTH_MODE` `none` (no checks, for the local dev stack and tests) SHALL be the default only when
  `NODE_ENV` isn't `production`. IF `NODE_ENV` is `production` and `AUTH_MODE` isn't `header` THEN
  gc-api SHALL refuse to start.
- R17. THE gc-api SHALL log one JSON line per write attempt, refused ones included: time, identity,
  method, resource, id and status. It SHALL log no request bodies, and it SHALL NOT log the identity on
  reads.
- R18. THE gc-api SHALL send CORS headers only for origins listed in `CORS_ORIGINS` (empty in
  production, where the apps are served from the same origin). It SHALL never reflect an arbitrary
  origin, unlike the mock. It SHALL answer a preflight from a listed origin with 204 and no identity
  check, since browsers send no identity on one; any other `OPTIONS` gets no CORS headers.

### Import, export and seed
- R19. `npm run import -w gc-api -- <snapshot.json>` SHALL load a snapshot (format in design.md) into
  the database, keeping every id as a string. IF the database already holds content THEN it SHALL
  refuse unless `--replace` is given. `--replace` SHALL print how many rows of each type it will
  delete before it deletes them.
- R20. An import SHALL be all or nothing. IF any record is invalid or references something missing
  THEN nothing SHALL be written, and the report SHALL name every bad record by type and id.
- R21. `npm run export -w gc-api` SHALL write the database out in the same snapshot format.
- R22. [PROPERTY] For any valid generated snapshot, importing it and then exporting SHALL give the same
  snapshot back, counters included, and the contract GETs after the import SHALL match the mock backend
  loaded with the same data.
- R23. `npm run seed -w gc-api` SHALL load the mock's `seed.js` dataset (by converting it to a
  snapshot), so the seeded ids that `verify.js` and the demo assignments rely on (`201`, `105`, `Kind`,
  …) exist, and so its counters match the mock's and new ids line up with it (R8). It SHALL refuse on
  a database that already holds content.

### Operations
- R24. `GET /healthz` SHALL return 200 `{ ok: true, schema: <database's version> }` when the database
  answers and migrations are done, and 503 `{ ok: false }` otherwise. It SHALL need no identity and
  return no content.
- R25. THE gc-api SHALL read its database settings from `DATABASE_URL` and never print the password.
  No credential SHALL be committed. `apps/api/.env.example` SHALL hold placeholders only.
- R26. IF the database can't be reached at startup THEN gc-api SHALL keep running, answer `/healthz`
  and any route the caller is allowed to use with 503, and retry with backoff until it connects, then
  proceed as R12 says. Auth runs first and needs no database, so R13's 401 and R14's 403 still apply.
  An unreachable database SHALL NOT count as a failed migration. MySQL is a separate compose project
  with no `depends_on` (vm-deploy R7a), so gc-api may start first. WHEN the database goes away later
  THE gc-api SHALL behave the same way and recover without a restart.
- R27. Two gc-api processes (or a process and `bin/migrate`) SHALL never apply migrations at once.
- R28. The schema SHALL contain no triggers, stored routines, events or views. `vm-deploy`'s backup
  doesn't dump routines or events, and its `gc_backup` user is granted for tables only. Adding any
  means changing those flags and grants first.
- R29. A dump taken with `vm-deploy`'s exact `mysqldump` flags SHALL restore into an empty database and
  give identical contract GETs and the same schema version.

### Fidelity
- R30. [PROPERTY] Ids and spelling lookups SHALL compare exactly as the mock's JavaScript does: `M1` ≠
  `m1`, `Kind ` ≠ `Kind`, `schon` ≠ `schön`, `Straße` ≠ `Strasse`. Spelling lookup alone stays
  case-insensitive, through `toLowerCase()`. Any text the apps send SHALL round-trip unchanged, umlauts
  and emoji included.
- R31. [PROPERTY] Every list route SHALL return rows in the order they were created, and nested lists
  (a vocab list's entries and modules, an assignment's positions) in the order they were saved. An
  update SHALL NOT move a row. Sorting by id is wrong: the ids are strings, so `"10"` sorts before `"2"`.

### Admin's failure signal (D-1)
- R32. WHEN a request to the backend API from `apps/admin` is rejected THE admin app SHALL show the
  alert banner with the response's `MSG`, or a generic message if there is none (a proxy's 401 may not
  be JSON). A 401 SHALL say the session has expired and to sign in again in a new tab and then retry.
  It SHALL NOT reload or navigate, so the form keeps what the instructor typed. Rule Engine requests
  SHALL stay silent, as today. The rejection SHALL still propagate, so the rest of the four-beat chain
  doesn't run and the form doesn't redirect as if the save worked, and so the two bulk-add flows
  (`BulkAddWords.jsx`, `VocabList.jsx`), which already catch their own errors, keep showing them per row.

## What changes and what must not
- **New:** `apps/api/` (workspace `gc-api`), its CI workflow, `scripts/test-db.sh`, and a `--target api`
  mode in `scripts/contract.sh`.
- **Changed:** `apps/admin/src`, one new interceptor file and its wiring (R32). `.kit/verify.env`'s
  `RISK_PATHS` gains the migrations and `auth.js`. `contract.yml`'s path filter gains `apps/api/**`.
- **Unchanged:** `apps/student/src`; every backend call in `apps/admin/src`; the Rule Engine;
  `scripts/dev.sh`'s default stack; `contract.sh` with no arguments. The mock backend stays the local
  dev backend and stays the reference in R8. Its tests and `verify.js` keep passing untouched.
- **Root lockfile:** gains gc-api's dependencies, installed *inside* `apps/api/node_modules`. The root
  `node_modules` must still hold only workspace links (AGENTS.md "Never").

**Known limits, stated rather than fixed:**
- A student whose session expires sees the Rule Engine panels degrade and any new backend read fail,
  logged only to the console. That loses nothing while the page stays open, but reloading to sign in
  loses the sentence, because nothing is persisted.
- **Under D-2, any UF staff or faculty member, in any department, can change or delete all content.**
  The controls are the write log (R17) and `vm-deploy`'s dumps, and restoring one is manual. Tightening it
  needs a department or group value from UF IAM.
- **People whose UF affiliation isn't staff or faculty get a 403,** which may include graduate TAs (a
  guess until UF IAM confirms). `GC_INSTRUCTORS` can admit individuals if that turns out to matter.

## Milestones
No target dates (D-6). M3 and M4 also depend on `vm-deploy` D3 to D7, the UF VM and the Shibboleth dev.
M4 also needs the admin bugfix from D-4.

| id | milestone | target |
|---|---|---|
| M1 | Spec approved: Trevor has approved this spec | none |
| M2 | Green in CI: gc-api passes its unit, db, differential and contract suites on GitHub Actions (A8, A10) | none |
| M3 | On the VM: the whole stack is usable behind Shibboleth through a hosts-file override (vm-deploy R17) | none |
| M4 | Cutover: public DNS points at the VM and gc-api is the production backend | none |

## Out of scope
- Shibboleth SP configuration, IdP registration and the proxy (the other dev; the seam is R13 to R18).
- Deployment, images, the VM, MySQL server setup and backups (`vm-deploy`).
- ECS's database and anything ECS reads or writes.
- Storing student work. Students' sentences stay in the browser, as today.
- An admin UI for managing instructors; changing the apps' URL scheme (`hash`, version segment).
- Contacting the old API to pull data. A person produces the snapshot (D-5).
- Retiring the mock backend.
- Admin's edit-page crash on a null module or section (D-4), and validating `mapping` (AGENTS.md, "Known
  traps"). Each gets its own spec.
