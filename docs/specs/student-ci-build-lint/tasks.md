# Student build passes under CI=true — tasks

- [ ] **T1 — regression tests first (R3, R4).** New file
  `apps/student/src/reducers/defaultExports.test.js`. R3 is a property test without a new
  dependency (fast-check would change the lockfile). A seeded, hand-rolled generator produces a few
  hundred random action types that aren't in `actions/types.js` and random plain-object states. For
  each of the 12 reducers, the property is that a given state comes back as the same reference
  (`toBe`). With `state = undefined` it must return a defined initial state. Every reducer
  has a `default: return state` branch, so this holds before and after the change. That's on
  purpose: this is a behaviour-preserving refactor, and the failing check before the change is
  R1/R2 (lint and build), not a unit test. The existing `assignmentReducer` and `getReducer` tests
  cover the handled actions. Plus: `fontAwesomeIcons` is an array of the same length, in the same
  order of `iconName`s, as today (pinned values). Owns: that test file. Verify: `agent-verify fast`.
- [ ] **T2 — name the default exports (R3, R4, R5).** Owns the 12 reducer files,
  `src/components/DragAndDrop/accessibilityPlugin.js` and `src/utils/fontAwesomeIcons.js` (see the
  design table). Depends on T1. Verify: `agent-verify fast`, and student lint shows no
  `import/no-anonymous-default-export`.
- [ ] **T3 — filter heading levels (R6).** Owns `src/components/SearchFilter/AlphabeticalFilter.jsx`
  and `POSFilter.jsx`. Verify: `agent-verify fast`, and student lint shows no
  `jsx-a11y/role-has-required-aria-props`.
- [ ] **T4 — lock it in (R7).** Owns `apps/student/package.json` (the `lint` script
  only). Depends on T2 and T3. Verify: `agent-verify fast` (lint passes with 0 warnings).
- [ ] **T5 — CI and docs (R1, R2, R8, R9).** Owns `.github/workflows/student.yml`,
  `.github/workflows/verify.yml`, `AGENTS.md`, `apps/student/README.md`. Depends on T2 and T3.
  Verify: `agent-verify full` (the student build passes under `CI=true`), then `agent-verify diff`
  (expected attention item: CI).
