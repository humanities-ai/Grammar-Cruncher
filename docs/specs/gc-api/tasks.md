# GC API: tasks

Tests come first in every task. All tasks go on one branch, `ship/gc-api`, and the apps don't
change. Owned paths are under `apps/api/` unless stated otherwise.

- [ ] **A1. Scaffold the workspace.**
  - Write `package.json` (`gc-api`, scripts as in design.md), `.env.example`, the eslint config,
    and one trivial unit test.
  - Install `mysql2`, `fast-check` and `eslint@8` into `apps/api/node_modules` only.
  - Owns `apps/api/{package.json,.env.example,.eslintrc.json}`, `apps/api/test/unit/smoke.test.js`,
    and the root `package-lock.json`.
  - Verify: `ls node_modules` shows only `gc-admin`, `gc-student` and `gc-api`; `agent-verify fast`;
    `npm run build -w gc-admin` still passes (CRA 3 preflight).
- [ ] **A2. Pure logic** (R2, R3, R5, R7).
  - Write the unit tests first: the recycle R10 table (port from the mock's
    `recycle-contract.test.js`), shapes, version-segment and `hash` stripping, and error → `{ MSG }`
    mapping.
  - Then port `shape.js` and `recycle.js`, and write `server.js` plumbing with a fake repo.
  - Owns `src/{server,shape,recycle}.js`, `test/unit/*`.
  - Verify: `agent-verify fast`.
- [ ] **A3. Schema and migrator** (R10, R12, R24, R25).
  - Write the db tests first: an empty database migrates to v1; a second run does nothing;
    `db > code` refuses to start; a failing migration exits 1; healthz returns 200 and then 503
    with the DB stopped.
  - Then write `migrations/001_init.sql`, `src/db.js` and `bin/migrate.js`.
  - Owns `migrations/`, `src/db.js`, `bin/migrate.js`, `test/db/schema.test.js`.
  - Verify: `npm run test:db -w gc-api` against a throwaway MySQL.
- [ ] **A4. Dictionary and course tree** (R1, R3, R6, R7, R11): `word`, `word/spelling`, `course`,
  `module`, `section`, `stat`.
  - Write the db tests first, including `schon`/`schön` and `Straße`/`Strasse`, the cascades, and
    a 400 for an unknown `courseid`.
  - Owns `src/repo/{words,courses}.js`, the matching parts of `src/routes.js`,
    `test/db/{words,courses}.test.js`.
  - Verify: `npm run test:db -w gc-api`.
- [ ] **A5. Vocab lists and assignments** (R1, R4, R5, R6, R11).
  - Routes: `vocab`, `vocablist`, `assignment-admin`, `assignment-student`, `assignment-section`.
  - Write the db tests first: published-only, array vs object, recycle keep-on-omit, transactional
    vocablist PUT, the join-reads-current-spelling difference.
  - Owns `src/repo/{vocab,assignments}.js`, the rest of `src/routes.js`,
    `test/db/{vocab,assignments}.test.js`.
  - Verify: `npm run test:db -w gc-api`.
- [ ] **A6. Auth and CORS** (R13 to R18).
  - Write the unit tests first: a property that no non-instructor identity reaches a write or an
    admin read under any generated route, method or header set (eppn, department and affiliation
    values, including multi-valued, blank and look-alike values); an empty `GC_INSTRUCTOR_DEPTS`
    granting nobody; 401 without the header; refusal to
    start in production without `header` mode; CORS echoes only listed origins; write logs carry
    no bodies, and reads carry no identity.
  - Owns `src/auth.js`, `test/unit/auth.test.js`.
  - Verify: `agent-verify fast`.
- [ ] **A7. Import, export and seed** (R19 to R23).
  - Write the tests first: a round-trip property over generated snapshots, all-or-nothing
    rejection that lists every bad record, refusal on a non-empty database without `--replace`,
    and counters past the imported ids.
  - Owns `bin/{import,export,seed}.js`, `src/snapshot.js`, `test/db/snapshot.test.js`.
  - Verify: `npm run test:db -w gc-api`.
- [ ] **A8. Differential test and contract** (R8, R9). Depends on A4 to A7.
  - Write the generated op-sequence test that runs against the mock (`--data` temp file) and
    gc-api side by side, skipping only the listed differences.
  - Add `--target api` to `scripts/contract.sh` (a disposable `mysql:8.4` container, seed, gc-api
    on 127.0.0.1:3002, then `verify.js` unchanged).
  - Add `.github/workflows/api.yml` (lint, unit, db, differential, contract against a MySQL
    service).
  - Owns `test/differential/`, `scripts/contract.sh`, `.github/workflows/api.yml`.
  - Verify: `scripts/contract.sh --target api` reports 14 passed, 0 failed; the mock target still
    reports 14 passed.
- [ ] **A9. Docs.**
  - Write `apps/api/README.md` (runbook, env vars, the snapshot format for whoever exports the old
    data).
  - Update AGENTS.md (layout table, test counts, the dev backend vs production backend) and the
    root README's backend notes.
  - Owns those files.
  - Verify: `agent-verify fast`, then `agent-verify diff`.
