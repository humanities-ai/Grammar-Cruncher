# Vocab Recycle: plan

Source: `requirements.md`, `design.md` and `tasks.md` in this directory (approved by Trevor
2026-10-20). Written by the planner on 2026-10-20 against `feature-gc-2.0-ui` at `3838aba`.

The plan keeps tasks.md's T1 to T8 and their order. It makes three changes, each explained where it
happens:
- Each task that has tests is split into a test-writer half (`a`) and an implementer half (`b`).
- T4 gains T1 as a dependency, because its walkthrough needs assignment 105.
- T7 runs last among the code tasks, because it shares `AGENTS.md` with T2 and needs the final
  test counts.

## Open questions

None of these blocks Phase 1. Items 1 to 6 are gaps or bugs in the spec. The plan resolves each
one in a stated way, and the reviewer or Trevor should confirm it. Items 7 to 9 need a decision
from Trevor (or, later, the backend owner). Until then the plan follows the spec as written.

1. **The 14th check in design.md throws on a non-array response, which breaks existing exact
   tests.** design.md writes it as `d => d[0].recycle === 1 && …`. Against the echo stub in
   `test/verify-env.test.js` (`{ url }`), `d[0]` is `undefined`, so the check throws. The throw
   lands in `verify.js`'s `catch` branch, which prints `FAIL  student getAssignment(105) Cannot
   read properties of undefined…`. That line has no URL and no `got:` line, so the R10 property
   (`results.every(l => l.includes(PLACEHOLDER))`, `got.length === N`) fails no matter how the
   counts are updated. **Plan:** guard the check like its neighbours:
   `(d) => Array.isArray(d) && d[0] && d[0].recycle === 1 && typeof d[0].recyclemodifier === "number"`.
2. **The spec doesn't say where the 14th call goes, and the tests pin call order exactly.**
   `verify-env.test.js` `deepEqual`s the request list and the result lines, and splits admin from
   student by index (`n < 7`). **Plan:** insert it in the student half, directly after
   `["student", "getAssignment(201)", …]` and before `["student", "getSpecificWord(Kind)", …]`. The
   admin half stays at 7 calls, so the `7`s in `verify-env.test.js` (lines 330 and 332) and
   `verify-env-unusable.test.js:128` stay as they are, and that file isn't touched.
3. **Two rules in the design live where no test can reach them.** "Does this basket page?"
   (R16, R17) is in the component's `visibleBasket`. The flag-gated request body (R0's "none of the
   R4 fields") is built inline in `handleSubmit`. There are no component tests, so tasks.md's
   "per-basket null means identity" and design.md's "`handleSubmit`-shaped payload test" would have
   nothing to call. **Plan:** add one pure function to each app's util, following design.md's own
   rule that the logic lives in the utils and the components only call them:
   - student `basketView(words, count, order, page)`. The component's `visibleBasket` becomes a
     thin wrapper around it.
   - admin `recycleBodyFields(form, env = process.env)`, which returns `{}` when Recycle is
     unavailable. `handleSubmit` spreads it into `obj`.
4. **R14 is stated for P ≥ 1, but design.md's test domain starts at P = 0, where
   `nextPage(page, 0)` is `NaN`.** **Plan:** `pageView` and `nextPage` are tested for P ≥ 1 only.
   P = 0 goes through `basketView`, which never pages an empty basket (R17), so the result is no
   footer and the "—" shown today.
5. **design.md's page reset on an assignment-id change would need `setState` during render.**
   The orders are built lazily in render, and resetting `recyclePage` there is illegal: React
   warns, and the reset itself doesn't happen. **Plan:** key the page state by assignment.
   `recyclePage: { assignmentId: null, wer: 0, was: 0, grabBag: 0 }` is read as all zeros whenever
   its `assignmentId` isn't the current one, and the Recycle handler writes the current id back. No
   new condition goes into `componentDidUpdate`, so R18 still holds there. This is a small change
   from design.md's `{ wer, was, grabBag }`.
6. **The contract check reuses any server already on :3002.** `scripts/contract.sh` does this, and
   design.md's failure-modes table doesn't mention it. If that server runs pre-T1 code, or a
   `data.json` from before 105, the 14th check fails. That would be stale state, not a bug.
   **Plan:** every `agent-verify e2e` in this plan (T2b, T8) runs with :3002 free, so the script
   starts a throwaway server from the checked-out code. The alternative is to stop the dev mock,
   reseed, and restart it on the integration branch first.
7. **R10 and numeric strings. Decided (Trevor, 2026-10-20): accept them.** `"1"` and
   digit-only count strings such as `"8"` read as numbers. `" 8"`, `"8.0"`, `"+8"` and `""` don't.
   Settings that are on always normalize to JSON numbers. R10 and the table below are updated to
   match.
8. **A PUT without the recycle fields. Decided (Trevor, 2026-10-20): keep the stored settings.** A
   PUT with none of the five keys leaves them unchanged. A PUT with any of them normalizes all five
   from the body. A POST with none stores `OFF`. R7 is updated to match, so a flag-off save of 105
   no longer wipes its settings.
9. **Requirements with no automated check.** The hand-off must name all of these:
   - **R18, R19, R20, R21**: no automated test. They hold by construction and review, and are
     checked in the W4 walkthrough (T4).
   - **R0a**: manual, in T8.
   - **R1, R2** (where the controls sit, their labels and hint, the prefilled 8s, which choice is
     preselected): manual, in W6. Only the reducer defaults behind them are unit-tested (T5).
   - **R22**: by construction. The plan adds one automated half of it: T1 asserts that
     `assignment-student/105` still carries all 8, 9 and 21 words.
   - **R9**: no new test. It is covered by the existing `vocab` and `vocablist` server tests, plus
     `agent-verify diff` showing those routes untouched.
   - **R23**: review only.

**Production actions.** This plan needs none. design.md's production actions 1 (the backend
schema) and 2 (`REACT_APP_RECYCLE_VOCAB=true` in the admin production build) are outside this
repo, and no task here performs them. No task builds admin for production with the flag on, or
points anything at `grammarcruncher.languages.ufl.edu`.

## How the tasks run

- **Pairs merge together.** An `a` task (test-writer) owns only test files. Its verify is "the new
  tests fail for the stated reason, and every existing test still passes". Its `b` task
  (implementer) branches from the `a` commit, makes the tests pass, and doesn't edit the test
  file. If it believes a test is wrong, it stops and says so. The lead merges `a` and `b` onto the
  integration branch together, so the branch is never red. Every `agent-verify fast` runs the mock
  suite (`EXTRA_FAST_CMD`).
- **Existing tests are only added to, never edited, with one exception: T2a.** T2a changes the
  pinned `13`s to `14` (Trevor approved this 2026-10-20). Each assertion stays exact. T1a and T5a
  put their tests in **new** files (`mock-backend/test/recycle-contract.test.js`,
  `reducers/forms/assignmentsReducer.recycle.test.js`; Trevor, 2026-10-20, after the kit's
  existing-test guard blocked appending), so no existing test changes; they don't touch an existing
  assertion. `agent-verify diff` will list these files, and the hand-off quotes this paragraph.
- **No new dependencies.** No `fast-check` and no `@testing-library/react`. Properties are
  exhaustive bounded loops. Shuffled cases use mulberry32, inlined in each test. Copy the lint-clean
  version in `apps/student/src/reducers/defaultExports.test.js` (or `verify-env.test.js`); its
  shifts are parenthesized. A bare `t ^ t >>> 15` trips CRA's `no-mixed-operators` warning, and
  student lint is `--max-warnings 0`.
- **Toolchains differ.** Admin is react-scripts **3.0.1** (Babel without optional chaining or
  `??`, jest 24, eslint 5). Student is **5.0.1** (jest 27, eslint 8, `--max-warnings 0`; under
  `CI=true` a warning fails the build). Use React 16.8 class components only. Action types go only
  in `src/actions/types.js`.
- **`full` runs only on the integration branch**, never in a worktree. The lead runs it after
  merging T4 and T6, and again in T8, with the dev stack stopped (`scripts/dev.sh stop`). It is
  never run beside another build. The box has 2 CPUs and 3.9 GB of RAM.
- **Walkthroughs (W4, W6, R0a) run on the integration branch.** A human or the verifier runs them
  in the main checkout, using a reseeded mock (see T8 for the exact reset steps), and records them
  in the evidence bundle. They are not run in worktrees.
- **Out of bounds for every task:** `demo/`, `packages/`, `apps/student/rule-engine/`,
  `.github/`, `bitbucket-pipelines.yml`, `.kit/`, `package.json` and `package-lock.json` (both
  root and app), and both `src/mockData.js` files.

## The shared R10 table

R10 says the mock backend, admin and student must apply the same rule, and design.md says the
same table goes into all three test files. T1a, T3a and T5a run in parallel, so the table is fixed
here, and each test-writer pastes it verbatim. Every value is JSON-safe, because the mock tests
send it over HTTP.

```js
// R10 (vocab-recycle plan.md). Identical in mock-backend/test/recycle-contract.test.js,
// apps/admin/src/utils/recycleUtils.test.js and apps/student/src/utils/recycleUtils.test.js.
const OFF = { recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null };
const on = (recycleorder, recyclenoun, recycleverb, recyclemodifier) =>
  ({ recycle: 1, recycleorder, recyclenoun, recycleverb, recyclemodifier });
const R10_CASES = [
  // [name, input, normalized]
  ["on: list, three counts",           { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: 8 }, on("list", 8, 8, 8)],
  ["on: true reads as 1, bounds 1/50", { recycle: true, recycleorder: "shuffle", recyclenoun: 1, recycleverb: null, recyclemodifier: 50 }, on("shuffle", 1, null, 50)],
  ["on: missing counts read as null",  { recycle: 1, recycleorder: "list", recyclenoun: 4 }, on("list", 4, null, null)],
  ["on: only modifiers page",          { recycle: 1, recycleorder: "shuffle", recyclenoun: null, recycleverb: null, recyclemodifier: 6 }, on("shuffle", null, null, 6)],
  ["on: seed 105",                     { recycle: 1, recycleorder: "list", recyclenoun: 4, recycleverb: 4, recyclemodifier: 6 }, on("list", 4, 4, 6)],
  ["off: empty",                       {}, OFF],
  ["off: the off form",                { ...OFF }, OFF],
  ["off: recycle 0, rest valid",       { recycle: 0, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: 8 }, OFF],
  ["off: recycle false",               { recycle: false, recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: recycle 2",                   { recycle: 2, recycleorder: "list", recyclenoun: 8 }, OFF],
  ["on: recycle \"1\" reads as 1",     { recycle: "1", recycleorder: "list", recyclenoun: 8 }, on("list", 8, null, null)],
  ["on: digit strings read as numbers", { recycle: 1, recycleorder: "shuffle", recyclenoun: "8", recycleverb: "50", recyclemodifier: null }, on("shuffle", 8, 50, null)],
  ["off: recycle \"true\"",            { recycle: "true", recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: recycle \"0\"",               { recycle: "0", recycleorder: "list", recyclenoun: 8 }, OFF],
  ["off: unknown order",               { recycle: 1, recycleorder: "random", recyclenoun: 8 }, OFF],
  ["off: order is case-sensitive",     { recycle: 1, recycleorder: "List", recyclenoun: 8 }, OFF],
  ["off: null order",                  { recycle: 1, recycleorder: null, recyclenoun: 8 }, OFF],
  ["off: missing order",               { recycle: 1, recyclenoun: 8 }, OFF],
  ["off: all counts null",             { recycle: 1, recycleorder: "list", recyclenoun: null, recycleverb: null, recyclemodifier: null }, OFF],
  ["off: all counts missing",          { recycle: 1, recycleorder: "shuffle" }, OFF],
  ["off: count 0",                     { recycle: 1, recycleorder: "list", recyclenoun: 0, recycleverb: 8, recyclemodifier: 8 }, OFF],
  ["off: count 51",                    { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 51, recyclemodifier: 8 }, OFF],
  ["off: count -1",                    { recycle: 1, recycleorder: "list", recyclenoun: 8, recycleverb: 8, recyclemodifier: -1 }, OFF],
  ["off: count 2.5",                   { recycle: 1, recycleorder: "list", recyclenoun: 2.5 }, OFF],
  ["off: count \"51\"",                { recycle: 1, recycleorder: "list", recyclenoun: "51" }, OFF],
  ["off: count \"0\"",                 { recycle: 1, recycleorder: "list", recyclenoun: "0" }, OFF],
  ["off: count \"8.0\"",               { recycle: 1, recycleorder: "list", recyclenoun: "8.0" }, OFF],
  ["off: count \" 8\"",                { recycle: 1, recycleorder: "list", recyclenoun: " 8" }, OFF],
  ["off: count \"+8\"",                { recycle: 1, recycleorder: "list", recyclenoun: "+8" }, OFF],
  ["off: count true",                  { recycle: 1, recycleorder: "list", recycleverb: true }, OFF],
  ["off: count \"\"",                  { recycle: 1, recycleorder: "list", recyclenoun: 8, recyclemodifier: "" }, OFF],
];
```

How each app reads the table:
- **Mock.** POST or PUT `{ ...validBody, ...input }`. The five fields on every GET equal
  `normalized`.
- **Admin.** `normalizeRecycle(input)` deep-equals `normalized`.
- **Student.** `readRecycle({ ...input, vocab: EMPTY_VOCAB })` is `null` when `normalized` is `OFF`.
  Otherwise it is `{ order, counts: { wer, was, grabBag } }`, mapped from `normalized`.

## Tasks

### T1a. Mock backend contract tests (test-writer)
- **goal:** pin the five-field assignment contract in the mock backend before any code changes.
- **requirements:** R7, R8, R10, R22 (the backend half), and R9 (unchanged; existing tests already
  cover it).
- **owns:** `apps/admin/mock-backend/test/recycle-contract.test.js` (new; its own server spawn and
  `api` helper, in `server.test.js`'s style).
- **deps:** none.
- **tests to add:**
  - For each R10 row, the five fields equal `normalized` on all three reads:
    - POST `assignment-admin`, then GET `assignment-admin/{id}`.
    - The `assignment-admin` list.
    - `assignment-student/{id}` (create the assignment published).
  - The same rows through PUT on an existing assignment.
  - A legacy record with no recycle fields reads as `OFF` on every read. Start the server on a
    temp `--data` file that holds a pre-change assignment.
  - A PUT with none of the five recycle keys keeps the stored settings. PUT 105 with its other
    fields only, and it still reads as seed 105's settings. A PUT with just `recycle: 0` stores
    `OFF`. A POST with none of them stores `OFF` (open question 8, decided).
  - `assignment-student/105`:
    - It is an array.
    - `[0]` carries the five fields of seed 105 next to `vocab`.
    - `vocab` holds all 8 nouns, 9 verbs and 21 modifiers (R22).
  - 105 appears in `assignment-section/1` and on the admin list.
  - Every other seeded assignment (101, 102, 103, 104, 201) reads as `OFF`.
- **verify:** `npm run test:mock -w gc-admin` exits 1. The only failures are the new tests, and
  the 43 existing tests pass. The test file passes `node --check`.
- **risk:** medium. This pins the API contract that production action 1 will copy. A test that's
  too loose here becomes the real backend's spec.
- **size:** about 130 lines.

### T1b. Mock backend contract (implementer)
- **goal:** the mock stores and returns the five fields, and seeds assignment 105.
- **requirements:** R7, R8, R10, R23 (the mock README part).
- **owns:**
  - `apps/admin/mock-backend/server.js`
  - `apps/admin/mock-backend/seed.js`
  - `apps/admin/mock-backend/README.md`, **except line 20** (T2b owns that line).
- **deps:** T1a.
- **work:**
  - `server.js`:
    - Add `recycleFields(x)`, implementing R10 exactly as in the table.
    - `normalizeAssignment` spreads `recycleFields(body)`.
    - `assignmentBase` spreads `recycleFields(a)`, so the list, the detail and the student view
      all carry the fields, and old records read as off.
    - Don't touch the `vocab`, `vocablist` or `word` routes (R9).
  - `seed.js`:
    - Add assignment 105, "Mein Alltag (Recycle)". It copies 104 (vl3, `sectionid` "1", `moduleid`
      "m4", the same six positions, published) and adds `recycle: 1, recycleorder: "list",
      recyclenoun: 4, recycleverb: 4, recyclemodifier: 6`.
    - The other five seeded assignments write out the off form.
    - 104 is otherwise unchanged. Leave `counters` alone, since 300 is already above 105.
  - `README.md`:
    - Add 105 to the seed table, with its student URL `/assignment?c=1&s=1&a=105`.
    - Add an assignment-fields table for the five fields and R10's rule.
    - Add a note under "What it stores": a `data.json` from before this change has no 105 and
      reads every assignment as off, so run `mock-backend:reset` (R23).
- **verify:** `npm run test:mock -w gc-admin` passes all tests, then `agent-verify fast`.
- **risk:** high. `apps/admin/mock-backend/` is a risk path, and the contract serves both apps.
  The seed change also shifts the published-assignment lists that both apps show locally.
- **size:** about 110 lines.

### T2a. Contract check pinned at 14 (test-writer; Trevor's approved update)
- **goal:** move the live contract check's exact pins from 13 to 14 calls.
- **requirements:** R11.
- **owns:** `apps/admin/mock-backend/test/verify-env.test.js` only.
- **deps:** T1b. This isn't a file conflict; it is the contract-first ordering Trevor asked for.
  T2a owns only this file, so it could start in wave 1 if the lead prefers.
- **work:**
  - Change every pinned `13` (lines 66, 298, 372, 396, 428, 432, 437, 462, 464, 486, 500, 524,
    556, 558, 617, 627 and 631) to `14`. That includes the test titles and the comment at line 66.
  - Add `"/assignment-student/105": [{ recycle: 1, recyclemodifier: 6, vocab: { nounlist: [] } }]`
    to `shaped()`.
  - In the R8 test, insert `"assignment-student/105"` into the `student` URL list, and
    `["student", "getAssignment(105)"]` into `names`, both right after the 201 entries (open
    question 2).
  - Leave the `7`s alone; the admin half is unchanged.
  - Leave `-13` at line 536 alone; it is an errno.
  - Every assertion stays exact. None becomes `>=`, and none is skipped.
- **verify:** `npm run test:mock -w gc-admin` exits 1. Only the tests changed here fail, each
  with "expected 14, got 13" or a missing `getAssignment(105)` line. The `verify-env-unusable`
  tests pass.
- **risk:** medium. It edits existing exact tests, which is approved but has to be visible.
  `agent-verify diff` will flag the file. The hand-off cites requirements.md decision 7.
- **size:** about 30 lines.

### T2b. Contract check, 14th call (implementer)
- **goal:** `verify.js` checks that `assignment-student/105` carries recycle settings that are on.
- **requirements:** R11, R23 (call counts).
- **owns:**
  - `apps/admin/mock-backend/verify.js`
  - `apps/admin/mock-backend/README.md` **line 20 only** ("all 13 endpoints" becomes 14)
  - `AGENTS.md` **line 116 only** ("13 live calls" becomes 14)
- **deps:** T2a (and T1b through it).
- **work:** add
  `["student", "getAssignment(105)", (p) => p("assignment-student", { param2: "105" }), (d) => Array.isArray(d) && d[0] && d[0].recycle === 1 && typeof d[0].recyclemodifier === "number"]`
  after the student `getAssignment(201)` entry. The guard is the fix from open question 1.
- **verify:**
  1. `npm run test:mock -w gc-admin` passes all tests.
  2. Confirm nothing is listening on :3002: `curl -sf --max-time 2
     http://127.0.0.1:3002/v1.1/stat?hash=x` must fail (open question 6).
  3. `agent-verify e2e` reports `14 passed, 0 failed`.
- **risk:** medium. The contract check is CI's cross-app guard (`contract.yml`).
- **size:** about 5 lines.

### T3a. Student recycle util tests (test-writer)
- **goal:** pin the student-side rule and the paging properties.
- **requirements:** R10, R14, R15, R16, R17.
- **owns:** `apps/student/src/utils/recycleUtils.test.js` (new).
- **deps:** none.
- **API under test** (`apps/student/src/utils/recycleUtils.js`):
  - `readRecycle(assignment)` returns `{ order, counts: { wer, was, grabBag } }` or `null`. It is
    `null` when R10 says off, or when `assignment` or `assignment.vocab` is falsy.
  - `basketOrder(length, order, random = Math.random)` returns an index array: the identity for
    `"list"`, and Fisher–Yates using `random` for `"shuffle"`.
  - `pageView(order, page, count)` returns `{ indices, start, end, total, pages }`, where `start`
    and `end` are 1-based, inclusive and display-ready, and `pages = ⌈total / count⌉`. Tested for
    `total ≥ 1`.
  - `nextPage(page, pages)` returns `(page + 1) % pages`.
  - `basketView(words, count, order, page)` returns `{ words, footer }` (open question 3):
    - When `count == null` or `words.length <= count`, it returns `{ words, footer: null }` with
      the *same* array.
    - Otherwise it returns the page's words in `order`, with `footer = { start, end, total,
      pages }`. `page` is taken modulo `pages`.
- **tests:**
  - The R10 table.
  - `readRecycle` is `null` for passage and free-form shapes (`vocab: null`), even when the
    settings are on.
  - **R14 [PROPERTY]**, exhaustively for P 1–60, N 1–50, `list` and 25 mulberry32 seeds of
    `shuffle`: the first page plus ⌈P/N⌉ − 1 `nextPage` steps cover every index exactly once,
    every page holds between 1 and N indices, and the next step returns to page 0.
  - **R15**: `basketOrder(P, "shuffle", rnd)` is a permutation of 0…P−1. The same `rnd` seed
    gives the same order, and paging never calls `random`.
  - **R16 [PROPERTY]**: `readRecycle` off, or no vocab, means `basketView` returns the words
    untouched (`toBe`) with `footer: null`, for P 0–60.
  - **R17**: a null N, or P ≤ N, means identity and no footer, including under `shuffle`. P = 0
    returns `[]` and no footer.
  - The footer counts for vl3's modifiers: 21 words at N = 6 give `1–6`, `7–12`, `13–18`, `19–21`,
    then wrap back to the start.
- **verify:**
  - `npm run test:ci -w gc-student -- recycleUtils` fails, because the module doesn't exist yet.
  - `npm run lint -w gc-student` passes with 0 warnings (mulberry32 parenthesized).
- **risk:** low. It's a new test file.
- **size:** about 170 lines.

### T3b. Student recycle util (implementer)
- **goal:** a pure module implementing T3a's API.
- **requirements:** R10, R14, R15, R16, R17.
- **owns:** `apps/student/src/utils/recycleUtils.js` (new).
- **deps:** T3a.
- **verify:** `npm run test:ci -w gc-student -- recycleUtils` passes, then `agent-verify fast`.
- **risk:** low. It's a new pure file with no imports from the rest of the app.
- **size:** about 80 lines.

### T4. Student baskets UI (implementer; no test-writer, see below)
- **goal:** paging baskets, each with a counter and a Recycle Vocab button, on assignments with
  recycle on.
- **requirements:** R12, R13, R17, R18, R19, R20, R21, R22.
- **owns:**
  - `apps/student/src/pages/Assignment/ConstructSentence.jsx`. Only the three basket blocks
    (about lines 1271–1312), plus the new helpers, the new state key and the new instance field.
  - `apps/student/src/styles/pages/constructSentence.scss` (new rules `cs__basket-footer`,
    `cs__basket-count`, `cs__recycle-btn`).
- **deps:** T3b (code). T1b is also a dependency, because the walkthrough needs seed 105. This dep
  is the one change from tasks.md.
- **work:**
  - **Read `apps/student/ARCHITECTURE.md` §7 first.**
  - **New state.** `recyclePage: { assignmentId: null, wer: 0, was: 0, grabBag: 0 }`, keyed by
    assignment (open question 5).
  - **New instance field.** `this.recycleOrders = { assignmentId, wer, was, grabBag }`, built
    from `basketOrder` the first time the baskets render for an assignment id.
  - **`visibleBasket(key, words)`.** Delegates to `basketView`.
  - **`renderBasketFooter(key, label, footer)`.** Renders:
    - `<p className="cs__basket-count" aria-live="polite">Showing a–b of P</p>`
    - `<button type="button" className="cs__recycle-btn" aria-label="Recycle {label} words"
      onMouseDown={e => e.preventDefault()} onClick={…}>Recycle Vocab</button>`
  - **The Recycle handler** calls `setState` with a function, so it never touches `sentence`,
    `clauses`, `staged` or `selectedWord`.
  - **The three basket blocks** map over `visibleBasket(...).words` and render the footer after
    `.cs__basket-words`.
  - **Leave alone:**
    - `buildBaskets()`, `renderWordBtn`, the drag handlers and `componentDidUpdate`.
    - The loading gate, the clause composer and the export.
  - **CRA 5 lint traps.** Watch for `no-unused-vars` and `jsx-a11y`, which become warnings
    (lint) and then build errors under `CI=true`.
- **verify:**
  - In the worktree: `agent-verify fast`. Student lint runs with `--max-warnings 0`.
  - **Needs a production build to prove** that `CI=true` raises no new warnings. The lead runs
    `agent-verify full` on the integration branch after merging, with the dev stack stopped.
  - **W4 (manual, on the integration branch, a human or the verifier).** Reseed the mock as in T8,
    then open `/assignment?c=1&s=1&a=105`:
    1. Each basket pages on its own: Wer? 4/4, Was? 4/4/1, Modifiers 6/6/6/3, and each wraps back.
       The other baskets don't move (R13).
    2. The counter text is right, and a screen reader announces it (R21).
    3. Tab to each Recycle button and press it with Enter or Space. The accessible name includes
       the basket (R21).
    4. Start a staged clause and type a draft. Pressing Recycle keeps focus and the draft (R20).
    5. Select a word in Word Info, recycle it out of view, and Word Info keeps it (R19).
    6. Fill the positions and place a clause. Recycling changes neither, and no DeepL, Haiku or
       backend request fires in DevTools' Network panel (R18).
    7. Export before and after recycling; the JSON is identical (R18).
    8. Drag a word in from a page after the first one; it works (R22).
    9. `/assignment?c=1&s=1&a=104` and passage assignment 102 look as they do today (R16).
- **why no test-writer:** there is no component-test harness, and adding one would mean a new
  dependency. All the testable logic is in T3. R18–R21 have **no automated coverage**.
- **risk:** high. `ConstructSentence.jsx` is a risk path and the most fragile file in the
  student app (§7's mousedown activation, the off-by-one corrections, the always-rendered drop
  zones). It is user-visible.
- **size:** about 120 lines.

### T5a. Admin recycle util and reducer tests (test-writer)
- **goal:** pin the flag, the rule, the payload, the round trip and the reducer slice.
- **requirements:** R0, R3, R4, R5, R6, R10.
- **owns:**
  - `apps/admin/src/utils/recycleUtils.test.js` (new)
  - `apps/admin/src/reducers/forms/assignmentsReducer.recycle.test.js` (new)
- **deps:** none.
- **API under test** (`apps/admin/src/utils/recycleUtils.js`). `form` is
  `{ typeSelection, recycle, recycleOrderSelection, recycleCounts }`, with the reducer's shapes.
  - `recycleAvailable(env = process.env)` (R0).
  - `normalizeRecycle(x)` returns the five fields (R10).
  - `recyclePayload(form)` returns the five fields. Counts `""` become `null`, and `"8"` becomes
    `8`. The result goes through `normalizeRecycle`, so it is always valid or the off form. A type
    other than `vocab list`, or `recycle` unchecked, gives the off form (R4).
  - `recycleBodyFields(form, env = process.env)` returns `{}` when `!recycleAvailable(env)`, and
    `recyclePayload(form)` otherwise (open question 3).
  - `recycleFormFromAssignment(a)` returns `{ recycle, recycleOrderSelection, recycleCounts }`:
    - On: `["on"]`, `[order]`, and the counts as strings (`null` becomes `""`).
    - Otherwise: `[]`, `["list"]`, `{ noun: "8", verb: "8", modifier: "8" }` (R5).
  - `recycleCountError(recycle, recycleCounts)` returns `null` or one of these exact strings
    (R3), checking noun, then verb, then modifier, and returning the first failure:
    - `"Wer? (nouns) must be a whole number from 1 to 50, or blank."`
    - `"Was? (verbs) must be a whole number from 1 to 50, or blank."`
    - `"Modifiers must be a whole number from 1 to 50, or blank."`
    - `"Enter a number from 1 to 50 for at least one basket, or uncheck Recycle Vocab."`

    A value is valid when it is blank after `trim()`, or matches `/^[0-9]+$/` with a value from 1
    to 50. It returns `null` whenever `recycle` is empty.
- **`recycleUtils.test.js` tests:**
  - **R0 matrix.** `REACT_APP_RECYCLE_VOCAB` (unset, `""`, `"true"`, `"false"`) ×
    `NODE_ENV` (`development`, `test`, `production`) × `REACT_APP_DEV_HARDSET` (`"true"`,
    `"false"`). Pass `env` explicitly in every case. Named cases:
    - "dev stack": development, unset → on.
    - "production build": production, `DEV_HARDSET` `"false"`, unset → off.
    - "explicit false wins": development, `"false"` → off.
  - **R0 body.** Build today's `handleSubmit` `obj` shape, and spread
    `recycleBodyFields(form, offEnv)` into it. The result deep-equals today's `obj` and has no key
    starting with `recycle`.
  - **The R10 table.**
  - **R4.** The off form when unchecked, and when the type is `passage` or `free form`, even
    with valid counts.
  - **R5.** Missing or invalid saved fields give unchecked plus the defaults.
  - **R6 [PROPERTY].** Every count triple from `{null, 1, 2, 8, 49, 50}³` except all-null, ×
    `list` and `shuffle` (430 cases): `recyclePayload` → `normalizeRecycle` →
    `recycleFormFromAssignment` → `recyclePayload` returns the same five values. Then the off
    round trip.
  - **R3.** `"0"`, `"51"`, `"2.5"`, `"-1"`, `"abc"` and all-blank give the exact messages.
    `" 8 "`, `"50"` and `"1"` with two blanks give `null`. Unchecked with garbage gives `null`.
- **`assignmentsReducer.recycle.test.js` tests:**
  - The defaults: `recycle: []`, `recycleOrders: ["list", "shuffle"]`,
    `recycleOrderSelection: ["list"]`, `recycleCounts: { noun: "8", verb: "8", modifier: "8" }`.
  - `UPDATE_ASSIGNMENT_RECYCLE` toggles `[]` and `["on"]`.
  - `UPDATE_ASSIGNMENT_RECYCLE_ORDER` sets `[value]`.
  - `UPDATE_ASSIGNMENT_RECYCLE_COUNT` with `{ basket, value }` replaces only that key, in a new
    object.
  - `RESET_ASSIGNMENT_FORM` restores the defaults with fresh objects (a mutation before the reset
    doesn't leak through).
  - `UPDATE_ASSIGNMENT_FORM` takes the payload's recycle keys, and falls back to the defaults when
    they are absent.
  - Editing one assignment and then resetting doesn't carry its settings into the next.
- **verify:**
  - `npm run test:ci -w gc-admin -- recycleUtils assignmentsReducer` fails only in the new
    tests. The existing reducer tests still pass.
  - `npm run lint -w gc-admin` passes.
- **risk:** medium. These tests define what reaches production request bodies (R0).
- **size:** about 200 lines.

### T5b. Admin recycle util, types, actions and reducer (implementer)
- **goal:** implement T5a's API and the reducer slice.
- **requirements:** R0, R3, R4, R5, R6, R10.
- **owns:**
  - `apps/admin/src/utils/recycleUtils.js` (new)
  - `apps/admin/src/actions/types.js` (`AssignmentsFormActions`: `UPDATE_ASSIGNMENT_RECYCLE`,
    `UPDATE_ASSIGNMENT_RECYCLE_ORDER`, `UPDATE_ASSIGNMENT_RECYCLE_COUNT`)
  - `apps/admin/src/actions/forms/assignmentsActions.js` (`updateAssignmentRecycle(value)`,
    `updateAssignmentRecycleOrder(value)`, `updateAssignmentRecycleCount(basket, value)`)
  - `apps/admin/src/reducers/forms/assignmentsReducer.js`
- **deps:** T5a.
- **work:**
  - The reducer gets the four new keys in `initialState`, in `RESET_ASSIGNMENT_FORM` (fresh
    copies) and in `UPDATE_ASSIGNMENT_FORM`, plus the three new cases.
  - Leave `DEFAULT_POSITIONS`, `ADD_ASSIGNMENT_POSITION` and the mapping behavior alone; the
    existing tests pin them.
  - No optional chaining and no `??` (CRA 3.0.1).
- **verify:** `npm run test:ci -w gc-admin -- recycleUtils assignmentsReducer` passes, then
  `agent-verify fast`.
- **risk:** medium. `assignmentsReducer.js` is a risk path, because it feeds the ECS mapping
  defaults. `types.js` is shared by the whole admin app.
- **size:** about 150 lines.

### T6. Admin wizard UI (implementer; no test-writer, see below)
- **goal:** the Recycle Vocab block in step 3, the flag-gated payload and validation, and the
  populate step on edit.
- **requirements:** R0, R1, R2, R3, R4, R5, R23 (the `.env.example` part).
- **owns:**
  - `apps/admin/src/forms/assignments/Vocab.jsx`
  - `apps/admin/src/forms/assignments/index.js`
  - `apps/admin/src/pages/assignments/EditAssignment.jsx`
  - `apps/admin/.env.example`
- **deps:** T5b. T1b is also a dependency: the walkthrough needs a mock that stores the fields.
- **work:**
  - **`Vocab.jsx`**, when `recycleAvailable()`, shows a block below the `DataTable` with:
    - a `CheckboxInput` labelled "Recycle Vocab"
    - when it's checked: three `SingleInput`s, `type="number"`, `min=1`, `max=50`, labelled
      "Wer? (nouns)", "Was? (verbs)" and "Modifiers", with the hint "Leave blank to show the whole
      basket"
    - a `RadioInput` with "From the vocab list" (`list`) and "Shuffled" (`shuffle`)

    Check each component's styleguidist `.md` for its props. The block doesn't render while
    `VocabPreview` is showing.
  - **`index.js`:**
    - Map the four recycle keys into props.
    - `handleSubmit` spreads `recycleBodyFields({ typeSelection: assignmentTypeSelection, recycle,
      recycleOrderSelection, recycleCounts })` into `obj`. The existing keys and their order stay
      as they are.
    - `renderStep` case 3 runs the vocab-list check first. Then, only when `recycleAvailable()`
      and the type is `vocab list`, it runs `recycleCountError`. On an error it calls
      `updateAlert({ message, type: "warning" })` and goes back to step 2, like "Please select a
      vocab list."
  - **`EditAssignment.jsx`** spreads `recycleFormFromAssignment(assignment)` into `obj`.
  - **`.env.example`** gets a commented, blank `# REACT_APP_RECYCLE_VOCAB =` line with a
    two-line comment explaining R0 (blank means on against the dev API and off in production;
    `true` or `false` overrides).
  - The four-beat write pattern doesn't change.
- **verify:**
  - In the worktree: `agent-verify fast`. Admin's production build is proven by the lead's
    `agent-verify full` after merging.
  - **W6 (manual, on the integration branch).** Use the dev stack with a reseeded mock, and
    DevTools' Network panel for the bodies:
    1. **R1.** A new vocab-list assignment shows the box unchecked.
    2. **R2.** Checking it shows three 8s, the hint, and "From the vocab list" preselected.
    3. **R3.** `0`, `51`, `2.5` and all-blank each block step 3 with the exact alert.
    4. **R4.** Save with `5`, blank and `6` under Shuffled. The POST body carries `recycle: 1,
       recycleorder: "shuffle", recyclenoun: 5, recycleverb: null, recyclemodifier: 6`. Preview
       opens it in the student app and it pages.
    5. **R5.** Edit it, and the values are kept. Save without touching anything, and the PUT
       body is identical (R6 by hand).
    6. **R4.** Uncheck the box and save. The PUT carries the off form.
    7. **R4.** Change an assignment's type to passage and save. The off form is sent.
    8. **R0.** Set `REACT_APP_RECYCLE_VOCAB=false` in `apps/admin/.env` (Trevor sets it; agents
       don't read or write real `.env` files), then `scripts/dev.sh stop admin && scripts/dev.sh
       start`. The block is gone, and a POST or PUT body has no `recycle*` key. Save 105 from here,
       and its recycle settings must still be on afterwards (R7, open question 8).
- **why no test-writer:** there is no component-test harness. Every rule this task calls is
  tested in T5, including the flag-off body.
- **risk:** high. A mistake in the `recycleAvailable` gating changes production request bodies,
  which go to an unauthenticated API (R0). It is user-visible.
- **size:** about 110 lines.

### T7. Docs (review only)
- **goal:** document the change where R23 says, with the final counts.
- **requirements:** R23.
- **owns:**
  - `apps/student/ARCHITECTURE.md` (§6 data shapes: the five fields; §7 baskets: `basketView`,
    `recyclePage` keyed by assignment, `recycleOrders`, and why neither touches
    `componentDidUpdate`)
  - `apps/admin/ARCHITECTURE.md` (§1 environment variables: the flag; §6 the Assignments shape;
    §7 Assignments: the Recycle block in step 3 and its validation)
  - `AGENTS.md` **lines 114–115 only**: the admin, student and mock test counts, taken from the
    actual `agent-verify fast` output on the integration branch.
- **deps:** T1b, T2b, T3b, T4, T5b and T6. It needs the final test counts and the shipped
  behaviour. It shares `AGENTS.md` with T2b (line 116, adjacent to lines 114–115, so a parallel
  merge would conflict). That shared file is the ownership conflict that puts T7 last.
- **verify:**
  - `git diff --stat` shows only these three files.
  - `agent-verify fast` is green.
  - The reviewer reads the docs against the code.
- **risk:** low.
- **size:** about 80 lines.

### T8. Evidence (lead or verifier)
- **goal:** the evidence bundle for Trevor's PR.
- **requirements:** R0a, and every requirement through the bundle.
- **owns:** nothing in the repo. Evidence goes in the bundle.
- **deps:** T7.
- **steps (in this order, one heavy job at a time):**
  1. Stop the dev stack (`scripts/dev.sh stop`), then run `agent-verify full`. Both production
     builds run sequentially, plus the scanners.
  2. Make sure :3002 is free (open question 6), then run `agent-verify e2e`. Expect
     `14 passed, 0 failed`.
  3. `agent-verify diff`. Its "Needs attention" items go first in the hand-off. Expect it to list:
     - the risk paths `mock-backend/`, `assignmentsReducer.js` and `ConstructSentence.jsx`
     - modified existing tests: only `verify-env.test.js` (13 → 14, approved). T1a and T5a add new
       test files and change no existing one.
     - no dependency changes
  4. **R0a.** Reseed and start the stack:
     - `scripts/dev.sh stop mock`
     - `npm run mock-backend:reset -w gc-admin`. It reseeds and then **keeps serving in the
       foreground**, so stop it with Ctrl-C once it prints "listening".
     - `scripts/dev.sh start`

     Then confirm the Recycle block shows in the admin wizard at `/admin`, and that 105 pages in
     the student app.
  5. Attach the W4 and W6 notes.
  6. State plainly in the hand-off:
     - R18–R21 have no automated tests (walkthrough only). R0a, R1 and R2's presentation are
       manual. R22 is by construction, plus one server test.
     - The Rule Engine is untested and unchanged.
     - Production admin stays flagged off until design.md's production actions 1 and 2, which
       nobody in this plan performs.
     - Open questions 7 and 8 are still open.
- **verify:** the three summary lines are pasted, and the bundle is complete.
- **risk:** low. Running builds beside the dev stack would OOM the box, which is why step 1
  stops it first.

## Requirement coverage

| Req | Automated | Manual |
|---|---|---|
| R0 | T5a (env matrix; `recycleBodyFields` flag-off body) | W6 step 8 |
| R0a | none | T8 step 4 |
| R1, R2 | T5a (reducer defaults) | W6 steps 1–2 |
| R3 | T5a (exact messages) | W6 step 3 |
| R4 | T5a | W6 steps 4, 6, 7 |
| R5 | T5a | W6 step 5 |
| R6 | T5a [PROPERTY], 430 cases | W6 step 5 |
| R7, R8 | T1a | none |
| R9 | existing server tests, diff | none |
| R10 | T1a, T3a, T5a (the same table) | none |
| R11 | T2a, T2b (`agent-verify e2e`) | none |
| R12, R13 | T3a (`basketView`, `nextPage`) | W4 steps 1–2 |
| R14 | T3a [PROPERTY], exhaustive | W4 step 1 |
| R15 | T3a | none |
| R16 | T3a [PROPERTY] | W4 step 9 |
| R17 | T3a | W4 step 1 (Wer? has no short page; empty baskets aren't seeded) |
| R18, R19, R20, R21 | **none** | W4 steps 2–7 |
| R22 | T1a (105 carries every word) | W4 step 8 |
| R23 | none | T1b, T2b, T6, T7 review |

## Parallelism

- **Wave 1:** T1a, T3a, T5a (disjoint test files, in three apps or areas).
- **Wave 2:** T1b, T3b, T5b, each after its own `a` task.
- **Wave 3:** T2a (after T1b), T4 (after T3b and T1b), T6 (after T5b and T1b). Their files are
  disjoint.
- **Wave 4:** T2b. The lead runs `agent-verify full` once T4 and T6 are merged.
- **Then serial:** T7, then T8.

```mermaid
graph TD
  T1a["T1a mock contract tests"] --> T1b["T1b mock contract + seed 105"]
  T1b --> T2a["T2a verify-env 13→14"]
  T2a --> T2b["T2b verify.js 14th call"]
  T3a["T3a student util tests"] --> T3b["T3b student util"]
  T3b --> T4["T4 student baskets UI + W4"]
  T1b --> T4
  T5a["T5a admin util + reducer tests"] --> T5b["T5b admin util, types, actions, reducer"]
  T5b --> T6["T6 admin wizard UI + W6"]
  T1b --> T6
  T1b --> T7["T7 docs"]
  T2b --> T7
  T3b --> T7
  T4 --> T7
  T5b --> T7
  T6 --> T7
  T7 --> T8["T8 evidence: full, e2e, diff, R0a"]
```
