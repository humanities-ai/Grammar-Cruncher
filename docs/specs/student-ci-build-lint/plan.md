# Student build passes under CI=true — plan

Spec: `docs/specs/student-ci-build-lint/` (requirements.md, design.md, tasks.md; approved 2026-10-19).
Integration branch: `ship/student-ci-build-lint`. Base: `feature-gc-2.0-ui` (`BASE_BRANCH` in
`.kit/verify.env`; this repo has no main).

## Open questions

Resolved 2026-10-19: Trevor answered yes to 1 and 2, and T5 made both edits (root `README.md` line 40;
AGENTS.md student count 13 → 41). 3 is his to do by hand. 4 needed no answer.

1. **Root `README.md` goes stale after T4, and R9 doesn't list it.** Line 40 says
   `npm run lint` is "eslint in both apps; fails on errors, warnings pass". Once T4 adds
   `--max-warnings 0`, student lint fails on any warning (admin's still doesn't). R9 covers "docs
   that describe the warnings", but its list (`AGENTS.md`, `apps/student/README.md`, `student.yml`,
   `verify.yml`) leaves this file out. **Recommendation:** add `README.md` (that one table row) to
   T5's owned files. T5 lists it as conditional below. Until someone answers, T5 leaves it alone
   and flags it in its hand-off.
2. **The test counts in AGENTS.md go stale after T1.** AGENTS.md's Testing paragraph says "student
   13". T1 adds tests, so that number changes. T5 already owns AGENTS.md and edits that paragraph
   for R9. **Recommendation:** T5 also corrects the student count to whatever `agent-verify full`
   reports. That's a fact correction in a file and paragraph T5 already touches, but it's outside
   R9's wording, so it's listed here.
3. **Stale text outside this repo (FYI, not plannable here).** The workspace-level
   `/home/trevorgross/workspace/tdp/CLAUDE.md` also says "16 `import/no-anonymous-default-export`
   warnings" and "Adding `--max-warnings 0` would turn CI red immediately". It isn't in this repo,
   so no task owns it. Trevor updates it by hand if he wants.
4. **Deviation from tasks.md, resolved (no answer needed).** tasks.md has T5 depending only on T2
   and T3. In this plan T5 also depends on T4, for two reasons. T5's `agent-verify full` is the R1
   gate, and it must run on the integration branch with every source change in, T4's lint script
   included. And T5's doc text has to describe T4's `--max-warnings 0`. T4 and T5 own disjoint
   files, so T5 can be drafted while T4 is in flight, but T5 merges and verifies after T4.

Nothing here needs a production action. No deploy, no hosted data, no dependency or lockfile
change. R8's final proof is the GitHub `student.yml` run on Trevor's PR. `agent-verify full`
(student build with `CI=true`) is the local equivalent.

## Verification notes (per requirement)

| Req | Check | Task |
|---|---|---|
| R1 | `agent-verify full`: `build (apps/student)` passes (agent-verify exports `CI=true`) | T5 |
| R2 | `npm run lint -w gc-student` prints no problems, exit 0 | T2+T3 (counts to 0), T4 (enforced), T5 (in `full`) |
| R3 | `apps/student/src/reducers/defaultExports.test.js`, a seeded property test over all 12 reducers | T1 writes it, T2 must keep it green |
| R4 | Same test file: pinned length and `iconName` order of `fontAwesomeIcons` | T1, T2 |
| R5 | Same test file: default export is a function with `.length === 2` (the default param stops `length` at 2), plus diff review that the body is untouched | T1, T2 |
| R6 | `role-has-required-aria-props` gone from lint, plus a grep for `aria-level="2"`. There are no component tests, and React 16.8 has no testing-library installed | T3 |
| R7 | One-off probe: drop an anonymous default export into `src/`, run lint, expect a non-zero exit, delete it. Nothing in the repo keeps checking this | T4 |
| R8 | Workflow diff, YAML parses, `agent-verify diff` lists the CI path | T5 |
| R9 | A grep for the stale phrases returns nothing (only `demo/web.Dockerfile`, out of scope) | T5 |

No e2e task. No user-visible journey, API, backend call or Rule Engine call changes, and
`SearchFilter/` and `DragAndDrop/` are unreachable 1.0 legacy (student ARCHITECTURE.md §9).
`agent-verify e2e` (`scripts/contract.sh`) isn't needed.

Sandbox reminders for every task: never run `npm install` / `npm ci`. Worktrees use the lead's
symlinked `apps/*/node_modules`. agent-verify picks up `.agent/verify.local.env` from the main
checkout. Prefix `PATH="$HOME/.local/share/mise/shims:$PATH"` if `node` is missing.

## Tasks

### T1: Characterization tests for the default exports (test-writer)
- **goal:** Pin reducer, icon-list and plugin-signature behaviour before the export rename, with no
  new dependency.
- **requirements:** R3, R4, R5
- **owns:**
  - `apps/student/src/reducers/defaultExports.test.js` (new)
- **deps:** none
- **what:** Write a seeded, hand-rolled PRNG (e.g. mulberry32, fixed seed printed in the test name)
  that generates a few hundred action types not present in any exported object of
  `src/actions/types.js`, plus random plain-object states. For each of the 12 reducers in the
  design table:
  - (a) `reducer(state, { type })` returns `state` by reference (`toBe`) for every generated pair;
  - (b) `reducer(undefined, { type })` returns a defined value.

  Plus:
  - `fontAwesomeIcons` from `src/utils/fontAwesomeIcons.js` is an array whose `iconName`s,
    in order, equal a pinned literal list (read from today's file);
  - the default export of `src/components/DragAndDrop/accessibilityPlugin.js` is a function with
    `.length === 2`. If importing that file (it imports `src/store`) fails under jest/jsdom, report
    it to the lead and leave that check out. Don't mock around it.

  These tests pass **before** T2, by design: this is a behaviour-preserving refactor, and the red
  check before the change is lint/build (tasks.md T1). Don't touch the existing
  `getReducer.test.js` / `assignmentReducer.test.js`.
- **verify:**
  - `agent-verify fast` passes.
  - `npm run test:ci -w gc-student -- src/reducers/defaultExports.test.js` passes, and passes
    identically on a second run (seed determinism).
- **size:** ~120–180 lines, all test code.
- **risk:** low. It's a new test file only, and it changes no product code.

### T2: Name the 14 anonymous default exports (implementer)
- **goal:** Clear all 14 `import/no-anonymous-default-export` warnings by adding a name to each
  default export, changing nothing else.
- **requirements:** R2 (partial), R3, R4, R5
- **owns:**
  - `apps/student/src/reducers/HTTP-requests/getReducer.js`
  - `apps/student/src/reducers/components/MainContainerReducer.js` (name: `MainContainerReducer`, capital M)
  - `apps/student/src/reducers/components/combinedWordsReducer.js`
  - `apps/student/src/reducers/components/dictionaryReducer.js`
  - `apps/student/src/reducers/components/dropContainerReducer.js`
  - `apps/student/src/reducers/components/genericToggleReducer.js`
  - `apps/student/src/reducers/components/menuBTNReducer.js`
  - `apps/student/src/reducers/components/searchFilterReducer.js`
  - `apps/student/src/reducers/components/tabListReducer.js`
  - `apps/student/src/reducers/components/trayReducer.js`
  - `apps/student/src/reducers/pages/assignmentReducer.js`
  - `apps/student/src/reducers/routes/routeReducer.js`
  - `apps/student/src/components/DragAndDrop/accessibilityPlugin.js` (name: `accessibilityPlugin`)
  - `apps/student/src/utils/fontAwesomeIcons.js` (`const fontAwesomeIcons = [ … ];` + `export default fontAwesomeIcons;`)
- **deps:** T1
- **what:**
  - In each function file: `export default function (state = initialState, action) {` becomes
    `export default function <name>(state = initialState, action) {`. Names are as in design.md's
    table. The lead has confirmed there are no binding clashes.
  - `fontAwesomeIcons.js`: the same elements in the same order.
  - Don't touch `reducers/index.js`, `src/index.js`, `DropContainer.jsx` or any consumer.
- **verify:**
  - `agent-verify fast` passes, including T1's `defaultExports.test.js` and the existing reducer
    tests.
  - `npm run lint -w gc-student 2>&1 | grep -c no-anonymous-default-export` prints `0`.
  - Every changed line is an export line:
    `git diff -U0 $(git merge-base HEAD ship/student-ci-build-lint) -- apps/student/src | grep -E '^[+-][^+-]' | grep -vE 'export default|const fontAwesomeIcons'`
    prints nothing.
- **size:** ~16 changed lines across 14 files.
- **risk:** low–medium. The 12 reducers are the student app's entire Redux state, but the change
  is only a name on the function. The T1 property test and the build catch a slip. It doesn't
  touch `ConstructSentence.jsx` or any risk path.

### T3: aria-level on the two filter headings (implementer)
- **goal:** Clear both `jsx-a11y/role-has-required-aria-props` warnings by adding ARIA's implicit
  heading level.
- **requirements:** R2 (partial), R6
- **owns:**
  - `apps/student/src/components/SearchFilter/AlphabeticalFilter.jsx`
  - `apps/student/src/components/SearchFilter/POSFilter.jsx`
- **deps:** none, and no test-writer task. There are no component tests in this app (React 16.8,
  no testing-library), and lint is the check. It runs in parallel with T1/T2. tasks.md gives it no
  dependencies, and the lead plans to start it after T1, which is fine either way.
- **what:** Add `aria-level="2"` to the `<dt role="heading" …>` at line 35 of each file. Nothing
  else changes. Admin's 7 copies are out of scope (decision 2).
- **verify:**
  - `agent-verify fast` passes.
  - `npm run lint -w gc-student 2>&1 | grep -c role-has-required-aria-props` prints `0`.
  - `grep -n 'role="heading"' apps/student/src/components/SearchFilter/AlphabeticalFilter.jsx apps/student/src/components/SearchFilter/POSFilter.jsx`
    shows `aria-level="2"` on both lines.
- **size:** 2 changed lines.
- **risk:** low. It's unreachable 1.0 legacy, and `aria-level="2"` is the implicit value, so the
  accessibility tree doesn't change.

### T4: Make student lint fail on warnings (implementer)
- **goal:** Lock in zero warnings so a new one fails `npm run lint`, not just the CI build.
- **requirements:** R7, R2 (enforcement)
- **owns:**
  - `apps/student/package.json` (the `lint` script line only)
- **deps:** T2, T3
- **what:** `"lint": "eslint src --ext .js,.jsx"` becomes
  `"lint": "eslint src --ext .js,.jsx --max-warnings 0"`. No other key changes. Don't touch either
  lockfile. It's a script change, and npm doesn't rewrite the lockfiles for it, so don't run npm
  install.
- **verify:**
  - `agent-verify fast` passes (student lint: 0 problems, exit 0).
  - R7 probe, transient (the probe file must not be committed):
    `printf 'export default function () {}\n' > apps/student/src/__lint_probe__.js; npm run lint -w gc-student; echo "exit=$?"; rm apps/student/src/__lint_probe__.js`
    prints `exit=1`. Afterwards `git status --short` shows only `apps/student/package.json`.
  - `git diff --quiet $(git merge-base HEAD ship/student-ci-build-lint) -- package-lock.json apps/student/yarn.lock`
    exits 0.
- **size:** 1 changed line.
- **risk:** low–medium. It tightens a gate that CI, `ci.sh` and agent-verify all run. It's safe
  only once T2 and T3 have taken the count to 0, hence the dependencies.

### T5: CI back to CI=true, docs updated, full gate (implementer)
- **goal:** Remove the `CI: false` workaround, make the docs describe the zero-warning state, and
  prove R1 with `agent-verify full`.
- **requirements:** R1, R2, R8, R9
- **owns:**
  - `.github/workflows/student.yml`: remove `env: CI: false` and its five-line comment from Build.
    Rewrite the Lint step's "16 eslint warnings" comment, which is now zero warnings, and lint fails
    on any warning.
  - `.github/workflows/verify.yml`: header comment only. Drop "CI=false for the student build".
  - `AGENTS.md`: the Testing paragraph, lines ~120–122. Student is warning-clean and lint fails on
    warnings. Remove the `CI=false` / "agent-verify can't" clause, and the student test count if
    open question 2 is answered yes.
  - `apps/student/README.md`: line 135 (`npm run lint` comment).
  - `README.md` (root), line 40, **only if open question 1 is answered yes**.
- **deps:** T2, T3, T4 (see open question 4)
- **what:** Text and YAML edits only. Leave `demo/web.Dockerfile`'s `CI=false` alone (out of scope).
- **verify:** run on the integration branch with T1–T4 merged.
  - `agent-verify full`: it must show `build (apps/student)` passing under `CI=true`. Paste the
    summary line. Builds run sequentially. Stop the dev stack first if it's up
    (`scripts/dev.sh stop`), because of the box's memory.
  - `agent-verify diff`: the expected "Needs attention" item is CI (`.github/workflows/`). Nothing
    else is expected.
  - `node -e "const y=require('./apps/student/node_modules/js-yaml');for(const f of ['student','verify'])y.safeLoad(require('fs').readFileSync('.github/workflows/'+f+'.yml','utf8'))"`
    exits 0 (YAML parses).
  - `grep -rnE 'CI: false|CI=false|16 (eslint |`import/no-anonymous-default-export` )?warnings' .github AGENTS.md apps/student/README.md README.md`
    prints nothing.
- **size:** ~20–30 changed lines.
- **risk:** medium. It's CI config and a risk path in `agent-verify diff`, and the only real proof
  of R8 is GitHub's run on the PR. There's no production or deploy impact: `bitbucket-pipelines.yml`
  is untouched.

## Ownership check

| Task | Files | Shares with a parallel task? |
|---|---|---|
| T1 | `apps/student/src/reducers/defaultExports.test.js` | no |
| T2 | 12 reducers, `accessibilityPlugin.js`, `fontAwesomeIcons.js` | no (T3 owns only SearchFilter/*.jsx) |
| T3 | `SearchFilter/AlphabeticalFilter.jsx`, `SearchFilter/POSFilter.jsx` | no |
| T4 | `apps/student/package.json` | no (T5 owns workflows, AGENTS.md, READMEs) |
| T5 | `.github/workflows/student.yml`, `.github/workflows/verify.yml`, `AGENTS.md`, `apps/student/README.md`, (`README.md`) | no |

Nothing touches `apps/admin`, `package-lock.json`, `apps/student/yarn.lock`, eslint config, or
`ConstructSentence.jsx`. Total is about 170–230 changed lines, most of it T1's test.

## DAG

```mermaid
graph TD
  T1["T1 tests: defaultExports.test.js (R3,R4,R5)"]
  T2["T2 name 14 default exports (R3,R4,R5)"]
  T3["T3 aria-level on 2 headings (R6)"]
  T4["T4 lint --max-warnings 0 (R7)"]
  T5["T5 CI=true + docs + agent-verify full (R1,R2,R8,R9)"]
  T1 --> T2
  T2 --> T4
  T3 --> T4
  T4 --> T5
  T2 --> T5
  T3 --> T5
```
