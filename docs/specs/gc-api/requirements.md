# GC API (new MySQL backend): requirements

Draft, 2026-10-28. Not yet approved. Companion spec: `docs/specs/vm-deploy/` (how this runs on the UF VM).

## Open questions
1. **What exactly identifies the Department of Languages, Literatures, and Cultures (LLC)?** We need
   two things from UF identity management, through the Shibboleth dev:
   - the attribute UF releases for a person's department (for example `departmentNumber` or an
     org-unit code)
   - LLC's value for it

   Until we have them, `GC_INSTRUCTOR_DEPTS` is a placeholder and only the `GC_INSTRUCTORS`
   allow-list grants instructor access (R14).
2. **Should the department rule also require an affiliation?** Department membership alone
   includes LLC staff and grad students. Grad TAs likely teach German, so including them is
   probably right. The proposed default is affiliation `faculty`, `staff` or `employee` (which
   covers TAs) *and* department LLC. **Note:** this lets every LLC instructor edit, not just
   German faculty. Spanish, French and the other programs share the department, and so the shared
   dictionary.
3. **Header names.** The default assumes the proxy sets `X-Remote-User` (eppn),
   `X-Remote-Dept` (department) and `X-Remote-Affiliation` (semicolon-separated
   `eduPersonAffiliation`), after deleting any client-sent copies. The names are configurable.
   This needs agreement with the Shibboleth dev, who is also still choosing the proxy.
4. **Can we get the old content out?** No one on the team has seen the old backend. The importer
   (R19 to R22) reads a JSON snapshot shaped like the old API's own GET responses, so a person who
   can call those GETs (or who has database access) can produce one. Agents never contact the old
   host (AGENTS.md "Never"). If no snapshot ever arrives, the new system starts from the seed or
   empty, and nothing else in this spec changes.

## Decisions (from Trevor, 2026-10-28)
1. **GC gets a new backend.** Nobody on the team has seen or owns the current one
   (`grammarcruncher.languages.ufl.edu/api`), so it is replaced, not extended.
2. **MySQL**, in its own container on the UF VM, like ECS (deployment details in `vm-deploy`).
3. **Node** (20.20.2, from `mise.toml`), in this monorepo, at `apps/api` (workspace `gc-api`).
4. **Existing content is migrated if it can be obtained.** That means a one-time import from a
   snapshot (open question 4).
5. **The site is public behind Shibboleth.** The UF VPN is needed only to reach the VM itself (SSH).
   Another dev owns the Shibboleth SP; this spec defines only the seam (R13 to R18).
6. **Students sign in too** (2026-10-28). Every API route except `/healthz` needs a UF identity.
   Student reads still don't record who the student is (R17).
7. **Instructors are identified by department:** people in UF's Department of Languages,
   Literatures, and Cultures (2026-10-28). The attribute details are open questions 1 and 2. An
   explicit eppn allow-list stays as an override for people outside the rule (developers, or an
   instructor whose attributes are wrong).

## Context
Both apps talk to one backend API for all content. The dictionary, courses/modules/sections,
vocab lists and assignments are written by instructors in `apps/admin` and read by `apps/student`.
The production API is external, unowned and unauthenticated (only a `hash` query string). The
only full description of it is in this repo: the mock backend
(`apps/admin/mock-backend/server.js`), its route tables in `mock-backend/README.md`, its 117
`node:test` tests, and `verify.js`, which makes the 14 calls both apps actually make.

That description becomes the contract for a real server. Because gc-api keeps the same paths and
shapes, **neither app changes**. Only the URL they are built with changes, and that is the
`vm-deploy` spec's job.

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
- R2. THE gc-api SHALL accept and ignore an optional leading path segment matching `/^v\d/i`
  (`v1.1`, `v1.2`) and a `hash` query parameter, so both the dev and the production URL forms of
  `apiParser` work.
- R3. [PROPERTY] Every `id`, `posid`, `courseid`, `vocabid` and nested `{ id }` in any response SHALL be
  a string. A word's `posid` SHALL equal its `id`. A vocab entry served inside
  `assignment-student/{id}` SHALL carry the dictionary word's `id` as `id`.
- R4. [PROPERTY] The `assignment-student` and `assignment-section` routes SHALL never return an
  assignment whose `published` isn't 1. `assignment-student/{id}` for an unpublished or missing
  assignment SHALL return `[]` with status 200.
- R5. [PROPERTY] Recycle fields SHALL follow vocab-recycle's R10 normalization exactly. A
  `PUT assignment-admin/{id}` whose body has none of the five recycle keys SHALL keep the stored
  settings.
- R6. WHEN a course is deleted THE gc-api SHALL delete its modules and sections. WHEN a word is deleted
  it SHALL disappear from every vocab list. WHEN a vocab list is deleted every assignment using it
  SHALL get `vocabid: null`. WHEN a module or section is deleted, assignments and vocab lists
  that referenced it SHALL read it as `null` or omit it, as the mock does.
- R7. IF a request fails THEN THE gc-api SHALL answer with a non-2xx status and the JSON body `{ MSG }`
  (`submissionMSG()` reads `data.data.MSG`):
  - 400 for invalid JSON, or for a reference to a course, module, section, vocab list or word
    that doesn't exist
  - 404 for an unknown resource or id
  - 405 for an unsupported method
  - 413 for a body over 5 MB
  - 500, with a generic MSG, for anything else (no stack traces or SQL in the body)
- R8. [PROPERTY] **Differential:** for any sequence of valid admin writes (generated), every GET in the
  contract SHALL return the same JSON from gc-api as from the mock backend given the same sequence.
  The only exceptions are the deliberate differences listed in design.md ("Deliberate
  differences from the mock").
- R9. WHEN `scripts/contract.sh --target api` runs THE live contract check (`verify.js`, 14 calls)
  SHALL pass against gc-api loaded with the seed.

### Persistence and schema
- R10. THE gc-api SHALL store all content in a MySQL 8.4 database. Restarting the process or its
  container SHALL lose nothing.
- R11. Each write request SHALL be one transaction. A `PUT vocablist/{id}` that fails partway, or an
  assignment save with positions that fails partway, SHALL leave the earlier state intact.
- R12. WHEN gc-api starts and the database's schema version is older than the code's THE gc-api SHALL
  apply the pending migrations in order before serving. IF a migration fails THEN gc-api SHALL
  exit non-zero without serving. IF the database is *newer* than the code THEN it SHALL refuse to
  start and log both versions. Every migration SHALL leave the schema readable by the previous
  release (expand, then contract in a later release), so a rollback of the image keeps working
  (vm-deploy R12).

### Authorization (the Shibboleth seam)
- R13. WHILE `AUTH_MODE` is `header` THE gc-api SHALL take the user's identity only from the header
  named by `AUTH_USER_HEADER` (default `X-Remote-User`). IF it is missing or empty THEN gc-api SHALL
  answer 401 `{ MSG }` and not touch the database.
- R14. [PROPERTY] WHILE `AUTH_MODE` is `header`, an identity is an **instructor** WHEN either:
  - its eppn is in `GC_INSTRUCTORS` (case-insensitive), or
  - its department header holds a value in `GC_INSTRUCTOR_DEPTS` *and* its affiliation header holds a
    value in `GC_INSTRUCTOR_AFFILIATIONS` (default `faculty;staff;employee`).

  An empty `GC_INSTRUCTOR_DEPTS` SHALL turn the department rule off. It SHALL never mean "any
  department". Only an instructor SHALL be able to:
  - call POST, PUT or DELETE on any resource
  - read `assignment-admin` (which includes unpublished work) or `stat`

  Any other identity SHALL get 403 `{ MSG }`, and no stored row SHALL change. Attribute headers
  SHALL be read only from the configured names. Values are compared exactly after trimming, and
  multi-valued headers are split on `;`.
- R15. WHILE `AUTH_MODE` is `header` any authenticated identity SHALL be able to read
  `assignment-student`, `assignment-section`, `course`, `word` and `word/spelling`.
- R16. `AUTH_MODE` `none` (no checks, for the local dev stack and tests) SHALL be the default only when
  `NODE_ENV` isn't `production`. IF `NODE_ENV` is `production` and `AUTH_MODE` isn't `header` THEN
  gc-api SHALL refuse to start.
- R17. THE gc-api SHALL log one JSON line per write: time, identity, method, resource, id and
  status. It SHALL log no request bodies, and it SHALL NOT log the identity on reads.
- R18. THE gc-api SHALL send CORS headers only for origins listed in `CORS_ORIGINS` (empty in
  production, where the apps are served from the same origin). It SHALL never reflect an arbitrary
  origin, unlike the mock.

### Import, export and seed
- R19. `npm run import -w gc-api -- <snapshot.json>` SHALL load a snapshot (format in design.md) into
  the database, keeping every id. IF the database already holds content THEN it SHALL refuse
  unless `--replace` is given.
- R20. An import SHALL be all or nothing. IF any record is invalid or references something missing
  THEN nothing SHALL be written, and the report SHALL name every bad record by type and id.
- R21. `npm run export -w gc-api` SHALL write the database out in the same snapshot format.
- R22. [PROPERTY] For any valid generated snapshot, importing it and then exporting SHALL give the same
  snapshot back, and the contract GETs after the import SHALL match the mock backend loaded with
  the same data.
- R23. `npm run seed -w gc-api` SHALL load the mock's `seed.js` dataset (by converting it to a
  snapshot), so the seeded ids that `verify.js` and the demo assignments rely on (`201`, `105`,
  `Kind`, …) exist.

### Operations
- R24. `GET /healthz` SHALL return 200 `{ ok: true, schema: <version> }` when the database answers
  and 503 when it doesn't. It SHALL need no identity and return no content.
- R25. THE gc-api SHALL read its database settings from `DATABASE_URL` and never print the password.
  No credential SHALL be committed. `apps/api/.env.example` SHALL hold placeholders only.

## What changes and what must not
- **New:** `apps/api/` (workspace `gc-api`), its CI workflow, and a `--target api` mode in
  `scripts/contract.sh`.
- **Unchanged:** all of `apps/admin/src` and `apps/student/src`; the Rule Engine; `scripts/dev.sh`'s
  default stack. The mock backend stays the local dev backend and stays the reference in R8.
  Its tests and `verify.js` keep passing untouched.
- **Root lockfile:** gains gc-api's dependencies, installed *inside* `apps/api/node_modules`. The root
  `node_modules` must still hold only workspace links (AGENTS.md "Never").

## Out of scope
- Shibboleth SP configuration, IdP registration and the proxy (the other dev; the seam is R13 to R18).
- Deployment, images, the VM, MySQL server setup and backups (`vm-deploy`).
- ECS's database and anything ECS reads or writes.
- Storing student work. Students' sentences stay in the browser, as today.
- An admin UI for managing instructors; changing the apps' URL scheme (`hash`, version segment).
- Contacting the old API to pull data. A person produces the snapshot (open question 4).
- Retiring the mock backend.
