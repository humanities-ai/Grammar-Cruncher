# Student build passes under CI=true — requirements

Approved by Trevor 2026-10-19.

## Decisions
1. **`--max-warnings 0`: yes** (R7, T4). Once the warnings are gone, a new one would otherwise pass
   `npm run lint` (errors only) and fail only the CI build.
2. **Admin's copies of the a11y warning: follow-up, not here.**
   `apps/admin/src/components/SearchFilter/` has the same `<dt role="heading">` without
   `aria-level` in 7 filters. Admin's eslint 5 doesn't flag it, and that code is reachable there.

## Context
`apps/student` has 16 eslint warnings: 14 `import/no-anonymous-default-export` and 2
`jsx-a11y/role-has-required-aria-props`. (The docs said "16 no-anonymous-default-export";
that's wrong.) Under `CI=true`, CRA 5 promotes warnings to build errors, so:
- `.github/workflows/student.yml` has to build with `CI: false`, a workaround its own comment says
  to remove "once the warnings are fixed";
- `agent-verify full` fails at `build (apps/student)`, because agent-verify exports `CI=true` (it
  needs it to keep `react-scripts test` out of watch mode), so the kit's "done" gate can't pass
  for any change.

Who's affected: developers and agents (CI and verify), not students or instructors. Nothing a
user sees changes.

## Requirements
- R1. WHEN `react-scripts build` runs in `apps/student` with `CI=true` THE build SHALL succeed.
- R2. WHEN `npm run lint -w gc-student` runs THE output SHALL report 0 errors and 0 warnings.
- R3. [PROPERTY] Each of the 12 changed reducers SHALL return exactly the state it returned before
  for any `(state, action)`. In particular, for an action type it doesn't handle, it SHALL return
  the `state` argument unchanged (same reference), and with `state = undefined` its initial state.
- R4. The default export of `src/utils/fontAwesomeIcons.js` SHALL be the same icon definitions in
  the same order, so `library.add(...)` in `src/index.js` registers the same icons.
- R5. The default export of `src/components/DragAndDrop/accessibilityPlugin.js` SHALL keep its
  signature `(grid, container, unmount = false)` and behaviour.
- R6. The two `<dt role="heading">` filter headings (`AlphabeticalFilter.jsx`, `POSFilter.jsx`)
  SHALL carry `aria-level="2"`. That is ARIA's implicit level for `role="heading"`, so the
  accessibility tree doesn't change.
- R7. WHEN a new eslint warning is introduced in `apps/student` THE
  `lint` script SHALL exit non-zero.
- R8. WHEN `student.yml` builds THE job SHALL use GitHub's default `CI=true` (the `CI: false`
  override and its comment removed).
- R9. Docs that describe the warnings or the override (`AGENTS.md`, `apps/student/README.md`,
  `student.yml` comments, `verify.yml` header) SHALL describe the new state.

## What changes and what must not
- Changes: `apps/student/src` (14 files, export shape only; 2 files, one attribute each),
  `apps/student/package.json` (`lint` script only, R7), `.github/workflows/student.yml`, docs.
- Must not change: `apps/admin`; any dependency, `package-lock.json` or `yarn.lock`; eslint
  config or rule severities (no disabling, no `eslint-disable`); runtime behaviour of either app;
  `ConstructSentence.jsx`.

## Out of scope
- Admin's 7 `role="heading"` copies (decision 2: follow-up).
- `demo/web.Dockerfile`'s `CI=false` (it builds both apps; Docker can't run in the agent sandbox to
  verify a change, and nothing breaks if it stays).
- Deleting the 1.0 legacy code (`DragAndDrop/`, `SearchFilter/`, `Tray/`, …) that several of
  these files belong to.
