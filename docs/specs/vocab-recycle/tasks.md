# Vocab Recycle: tasks

The contract comes first; then, for each app, tests come before the implementation. Each task is
about 200 lines or fewer, and all of them go on one branch because the change spans both apps.

- [ ] **T1. Contract in the mock backend** (R7–R10).
  - Write the tests first, in a new `test/recycle-contract.test.js`: POST and PUT round trips, the R10 table,
    legacy records reading as off, and `assignment-student/105`.
  - Then add `recycleFields` to `server.js`, assignment 105 and the explicit off form to `seed.js`,
    and the field table to `README.md`.
  - Owns `apps/admin/mock-backend/{server.js,seed.js,README.md,test/recycle-contract.test.js}`.
  - Verify: `npm run test:mock -w gc-admin`.
- [ ] **T2. Live contract check, 14 calls** (R11). Depends on T1.
  - Update `test/verify-env.test.js` first: each pinned 13 becomes 14, and the stub answers
    `assignment-student/105`. The assertions stay exact; this update was approved 2026-10-20.
  - Then add the check to `verify.js`, and change "13" to "14" in `README.md` line 20 and
    `AGENTS.md`.
  - Owns `apps/admin/mock-backend/{verify.js,test/verify-env.test.js}`, plus those two doc lines.
  - Verify: `npm run test:mock -w gc-admin`, then `agent-verify e2e`, which should report 14
    passed, 0 failed.
- [ ] **T3. Student pure util** (R10, R14–R17).
  - Write `recycleUtils.test.js` first: the R10 table, then an exhaustive bounded check of coverage,
    page sizes, a stable shuffle that's a true permutation, per-basket null meaning identity, and off
    meaning identity.
  - Then write `recycleUtils.js`.
  - Owns `apps/student/src/utils/recycleUtils{,.test}.js`.
  - Verify: `agent-verify fast`.
- [ ] **T4. Student baskets UI** (R12, R13, R17–R22). Depends on T3.
  - Read ARCHITECTURE.md §7 first. Touch only the basket blocks, plus the new helpers, state and
    instance field. Student lint is `--max-warnings 0`.
  - Owns `apps/student/src/pages/Assignment/ConstructSentence.jsx`,
    `apps/student/src/styles/pages/constructSentence.scss`.
  - Verify: `agent-verify fast`. Then walk through `/assignment?c=1&s=1&a=105` by hand: page each
    basket independently, check the modifiers wrap 6/6/6/3, use only the keyboard, keep the
    staged-clause draft focused while recycling, check Word Info keeps its word, and check the export
    is unchanged. Confirm that 104 looks as it does today.
- [ ] **T5. Admin pure util, flag and reducer** (R0, R3–R6, R10).
  - Write the tests first. In `recycleUtils.test.js`: `recycleAvailable` across the env matrix, the
    R10 table, the off payload (including when the type isn't vocab list), the R6 round trip, and the
    R3 messages. In a new `assignmentsReducer.recycle.test.js`: defaults, the three actions, reset, and populate.
  - Then write the util, the types, the action creators and the reducer.
  - Owns `apps/admin/src/utils/recycleUtils{,.test}.js`, `src/actions/types.js`,
    `src/actions/forms/assignmentsActions.js`, `src/reducers/forms/assignmentsReducer.js`, `src/reducers/forms/assignmentsReducer.recycle.test.js`.
  - Verify: `agent-verify fast`.
- [ ] **T6. Admin wizard UI** (R0–R5). Depends on T1 and T5.
  - Add the Recycle block to `Vocab.jsx`, the flag-gated payload and step-3 validation to
    `forms/assignments/index.js`, the populate step to `EditAssignment.jsx`, and the flag line to
    `.env.example`.
  - Owns `apps/admin/src/forms/assignments/{Vocab.jsx,index.js}`,
    `apps/admin/src/pages/assignments/EditAssignment.jsx`, `apps/admin/.env.example`.
  - Verify: `agent-verify fast`. Then check by hand against the mock:
    - Create an assignment with different counts and one left blank, and use Preview to see it in
      the student app.
    - Edit it and check the values are kept.
    - Uncheck the box and check the off form is stored.
    - Check that 0, 51, 2.5 or all-blank blocks step 3.
    - Set `REACT_APP_RECYCLE_VOCAB=false`, restart, and check the block is gone and the request
      body has no `recycle*` keys.
- [ ] **T7. Docs** (R23).
  - Owns `apps/student/ARCHITECTURE.md`, `apps/admin/ARCHITECTURE.md`, and the `AGENTS.md` test
    counts. T1 owns `mock-backend/README.md`, including the reseed note; T2 owns the contract-call
    lines.
  - Verify: review only.
- [ ] **T8. Evidence.**
  - Run `agent-verify full`, `agent-verify e2e` and `agent-verify diff`, and attach the manual
    walkthrough notes from T4 and T6.
  - Check R0a: run `npm run mock-backend:reset -w gc-admin` and `scripts/dev.sh start`, then confirm
    the Recycle block shows in the admin wizard and that 105 pages in the student app.
  - State that R18–R21 have no automated tests, and that production admin stays flagged off until
    production actions 1 and 2 are done.
