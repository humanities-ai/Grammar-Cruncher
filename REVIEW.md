# REVIEW.md — what matters when reviewing gc changes

Report a finding only with evidence: a failing test, a repro, or an exact trace. No style comments.

## gc first
1. **Production writes.** Nothing may reach `grammarcruncher.languages.ufl.edu` from a dev, test or
   agent context. The backend has no auth; `apiParser` picks the production host whenever
   `NODE_ENV !== "development"` and `REACT_APP_DEV_HARDSET !== "true"`. Changes to that branch,
   to `.env.example` values, or anything that serves a production build locally are findings.
2. **The student app stays read-only.** A POST/PUT/DELETE (or a write-shaped endpoint) in
   `apps/student` is a finding. Admin is the only writer.
3. **Backend API contract.** A changed URL, query string or payload shape must be matched in the
   other app's copy and in `apps/admin/mock-backend` (`server.js`, `seed.js`, `verify.js`); run
   `agent-verify e2e`. Every backend call goes through `apiParser` (with `devParam: "&"` when the
   endpoint already has a query string); Rule Engine calls never do.
4. **ECS export.** A position with a blank or non-5W1H `mapping` silently vanishes from
   `gc-export-*.json`. Anything touching mapping defaults (admin assignments reducer), the export
   shape, or `source: "grammar_cruncher"` needs a test that pins the exported JSON.
5. **Duplicated code drift.** A fix to one app's copy of a shared-path file (`httpUtils.js`,
   `AutoComplete/`, `PartOfSpeech/`, SCSS partials) — did the other copy need it too?
6. **Fragile builder.** Changes to `ConstructSentence.jsx` that "simplify" the choices listed in
   `apps/student/ARCHITECTURE.md` §7 (mousedown-preventDefault, index corrections, always-rendered
   drop zones, atomic `handleLockClause`) are findings unless the spec asks for them.
7. **Loopback and CORS.** Any bind wider than `127.0.0.1`, or a CORS origin beyond
   `localhost:3000/3001`. CORS comes from `CORS_ORIGINS` in `services/rule-engine/rules/settings.py`
   (production must keep it empty).
8. **Dependency tree.** Lockfile changes that hoist packages to the root `node_modules`, or that
   move either app's react-scripts/webpack/jest/eslint/babel versions, break the admin build.
9. **Paid calls.** New Rule Engine calls per keystroke/drop multiply DeepL and Claude Haiku cost;
   out-of-order responses need a sequence guard like `getExamples`'.
10. **Project idioms** that payload code depends on: `xOptions`/`xSelection` arrays, the four-beat
    write pattern, `originalPos` in word PUTs, action types only in `src/actions/types.js`.

## Generic
1. **Spec mismatch** — the change doesn't do what its spec in docs/specs/ says, or does more.
2. **Authorization** — a route, server action, query or access rule lets a user see or change data
   that isn't theirs (e.g. a student reaching admin data). Check both the UI and the server side.
3. **Data integrity** — migrations that lose data or can't roll back; writes without validation;
   races on concurrent edits.
4. **Injection and XSS** — raw SQL with interpolation, unsanitized HTML, open redirects.
5. **Secrets and config** — secrets in client bundles (NEXT_PUBLIC_/VITE_/REACT_APP_), committed
   .env, missing env validation.
6. **Cross-package breakage** — a shared package change that breaks a consumer, API contract changes
   without matching client changes.
7. **Tests** — tests that assert implementation details instead of requirements; missing tests for
   new behavior; e2e coverage for changed user journeys.
