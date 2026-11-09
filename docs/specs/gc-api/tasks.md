# GC API: tasks

Tests come first in every task. All tasks go on one branch, `ship/gc-api`. Owned paths are under
`apps/api/` unless stated otherwise. The ids stay `A1` to `A10` because `docs/specs/vm-deploy/` cites
A8. "DB verify" means `scripts/test-db.sh`, which exists from A3 on and needs Docker (D-3).

- [ ] A1: Scaffold the workspace.
  - Write `package.json` (`gc-api`, scripts as in design.md), `.env.example`, the eslint config,
    and one trivial unit test.
  - Install `mysql2`, `fast-check` and `eslint@8` into `apps/api/node_modules` only.
  - Add the migrations and `auth.js` to `RISK_PATHS` in `.kit/verify.env`.
  - Owns `apps/api/{package.json,.env.example,.eslintrc.json}`, `apps/api/test/unit/smoke.test.js`,
    the root `package-lock.json`, and `.kit/verify.env`.
  - Verify: `ls node_modules` shows only `gc-admin`, `gc-api`, `gc-e2e` and `gc-student`;
    `agent-verify fast` lists gc-api's tests as run; `npm run build -w gc-admin` still passes (CRA 3
    preflight).
- [ ] A2: Pure logic (R2, R3, R5, R7, R31's shape side).
  - Write the unit tests first: the recycle R10 table (port from the mock's
    `recycle-contract.test.js`), shapes, version-segment and `hash` stripping, and error → `{ MSG }`
    mapping, including 503 and "no SQL or stack in the body".
  - Then port `shape.js` and `recycle.js`, and write `server.js` plumbing with a fake repo.
  - Owns `src/{server,shape,recycle}.js`, `test/unit/*`.
  - Verify: `agent-verify fast`.
- [ ] A3: Schema, startup and the test harness (R10, R12, R24 to R30).
  - Write `scripts/test-db.sh` first, then the db tests: an empty database migrates to v1; a second
    run does nothing; with a fixture migration, database > code with floor ≤ code **serves** and floor >
    code refuses; a failing migration exits 1; startup with no database answers 503 and then serves when
    MySQL appears; healthz goes 200, 503, then 200 again across a stop and start with no restart; two
    processes migrating at once apply it once; `information_schema` holds no triggers, routines, events
    or views; a dump with vm-deploy's flags restores to the same version; `M1` ≠ `m1` and `Kind ` ≠ `Kind`.
  - Then write `migrations/001_init.sql`, `src/db.js` and `bin/migrate.js`.
  - Owns `scripts/test-db.sh`, `migrations/`, `src/db.js`, `bin/migrate.js`, `test/db/schema.test.js`.
  - Verify: DB verify.
- [ ] A4: Dictionary and course tree (R1, R3, R6, R7, R11, R30, R31): `word`, `word/spelling`, `course`,
  `module`, `section`, `stat`.
  - Write the db tests first, including `schon`/`schön`, `Straße`/`Strasse`, umlaut and emoji round-trips,
    list order past id `10`, the cascades, a 400 for an unknown or missing `courseid`, a 400 for an
    over-long value, and a `PUT word` body that can't change `id`.
  - Owns `src/repo/{words,courses}.js`, the matching parts of `src/routes.js`,
    `test/db/{words,courses}.test.js`.
  - Verify: DB verify.
- [ ] A5: Vocab lists and assignments (R1, R4, R5, R6, R7, R11, R31).
  - Routes: `vocab`, `vocablist`, `assignment-admin`, `assignment-student`, `assignment-section`.
  - Write the db tests first: published-only, array vs object, recycle keep-on-omit, transactional
    vocablist PUT, the join-reads-current-spelling difference; an assignment with **no** module, section
    or vocab list saves and reads as `null`; a PUT without `moduleid` clears it; `directions` and `passage`
    round-trip `""`, `null`, a string and an object; entry and position order are kept.
  - Owns `src/repo/{vocab,assignments}.js`, the rest of `src/routes.js`,
    `test/db/{vocab,assignments}.test.js`.
  - Verify: DB verify.
- [ ] A6: Auth and CORS (R13 to R18).
  - Write the tests first: a property that no non-instructor identity reaches a write or an instructor-only
    read under any generated route, method or header set (user, department and affiliation values,
    including multi-valued, blank, uppercase and look-alike values such as `LLC2`); D-2's launch settings
    admitting `STAFF` and `FACULTY` from any department and refusing `STUDENT`, `GUEST` and a missing
    affiliation; an empty or unset `GC_INSTRUCTOR_DEPTS`, or an empty `GC_INSTRUCTOR_AFFILIATIONS`, granting
    nobody; `*` dropping only its own test; refusal to start when both are `*`; 401 without the header;
    refusal to start in production without `header` mode; CORS echoes only
    listed origins and preflights need no identity; write logs carry no bodies and include refused
    attempts, and reads carry no identity.
  - Owns `src/auth.js`, `test/unit/auth.test.js`, `test/unit/auth.property.test.js`.
  - Verify: `agent-verify full`.
- [ ] A7: Import, export and seed (R19 to R23).
  - Write the tests first: a round-trip property over generated snapshots, counters included; all-or-nothing
    rejection that lists every bad record; refusal on a non-empty database without `--replace`, and `--replace`
    printing counts; `seed` refusing a non-empty database; numeric ids stored as strings; a stale entry
    spelling counted, not rejected; file order kept; counters past the imported ids, and the seed's counters
    matching the mock's.
  - Owns `bin/{import,export,seed}.js`, `src/snapshot.js`, `test/db/snapshot.test.js`.
  - Verify: DB verify.
- [ ] A8: Differential test and contract (R8, R9). Depends on A4 to A7.
  - Write the generated op-sequence test that runs against the mock (`--data` temp file) and
    gc-api side by side, skipping only the listed differences.
  - Add `--target api` to `scripts/contract.sh` (uses `test-db.sh`'s disposable MySQL, seed, gc-api on
    127.0.0.1:3002, then `verify.js` unchanged). It fails if :3002 is already taken, because the no-argument
    mode's "reuse what's there" would test the mock and report a pass for gc-api.
  - Add `.github/workflows/api.yml` (lint, unit, property, db, differential, contract against a MySQL
    service) and `apps/api/**` to `contract.yml`'s paths.
  - Owns `test/differential/`, `scripts/contract.sh`, `.github/workflows/{api,contract}.yml`.
  - Verify: `scripts/contract.sh --target api` reports 14 passed, 0 failed, and fails with a mock on :3002;
    `scripts/contract.sh` still reports 14 passed; DB verify.
- [ ] A9: Docs.
  - Write `apps/api/README.md` (runbook, env vars, the snapshot format for whoever exports the old
    data).
  - Update AGENTS.md (layout table, test counts, the dev backend vs production backend, that `test-db.sh`
    is part of done for `apps/api`), and the root README's backend notes. Correct AGENTS.md's "the alert
    banner is the only signal": before A10, admin showed nothing.
  - Owns those files.
  - Verify: `agent-verify fast`, then `agent-verify diff`.
- [ ] A10: Admin's failure signal (R32; D-1). Independent of A2 to A9, and needs no database.
  - Write the tests first: Jest for `alertForRejection` (400 with `MSG`, 401, 403, 500, non-JSON body, network
    error), and that a Rule Engine URL dispatches nothing and every case re-rejects. A Playwright spec
    intercepts a backend write with 401 and 403 and checks the banner, no redirect, and that typed values
    remain. It also checks that both bulk-add flows (`BulkAddWords.jsx`, `VocabList.jsx`) still show their
    per-row errors alongside the banner.
  - Then write the interceptor and install it where admin creates its store.
  - Owns `apps/admin/src/utils/backendErrors.js` and its test, `apps/admin/src/utils/configureStore.js` (one
    added call), and one new spec in `e2e/tests/`.
  - Verify: `agent-verify fast`, then `agent-verify e2e`.

## Requirement to task
Every requirement has a check. R-numbers in bold can only be proven with MySQL.

| Requirement | Task | Check |
|---|---|---|
| R1, R3, R4, R5, R6, R7, R11 | A2, **A4**, **A5** | unit and db tests; R8 covers them again end to end |
| R2 | A2 | unit |
| **R8**, **R9** | A8 | differential property; live contract |
| **R10**, **R12**, **R24**, R25, **R26** to **R29** | A3 | db tests; R25 also by `agent-verify full`'s secret scan |
| R13 to R18 | A6 | unit and property |
| **R19** to **R23** | A7 | db tests and round-trip property |
| **R30**, **R31** | A3, A4, A5 | db tests |
| R32 | A10 | Jest and Playwright |
