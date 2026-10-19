# Student build passes under CI=true — design

## Components touched (apps/student only)

**Anonymous default exports → named (R3, R5).** Each `export default function (state = initialState,
action) {` becomes `export default function <name>(state = initialState, action) {`. Only the
name is added; the body, signature and default values are untouched. Imports are default imports,
so no consumer changes (`reducers/index.js`'s `combineReducers` keys come from its own import
names).

| File | Name |
|---|---|
| `src/reducers/HTTP-requests/getReducer.js` | `getReducer` |
| `src/reducers/components/MainContainerReducer.js` | `MainContainerReducer` (matches its import in `reducers/index.js`) |
| `src/reducers/components/combinedWordsReducer.js` | `combinedWordsReducer` |
| `src/reducers/components/dictionaryReducer.js` | `dictionaryReducer` |
| `src/reducers/components/dropContainerReducer.js` | `dropContainerReducer` |
| `src/reducers/components/genericToggleReducer.js` | `genericToggleReducer` |
| `src/reducers/components/menuBTNReducer.js` | `menuBTNReducer` |
| `src/reducers/components/searchFilterReducer.js` | `searchFilterReducer` |
| `src/reducers/components/tabListReducer.js` | `tabListReducer` |
| `src/reducers/components/trayReducer.js` | `trayReducer` |
| `src/reducers/pages/assignmentReducer.js` | `assignmentReducer` |
| `src/reducers/routes/routeReducer.js` | `routeReducer` |
| `src/components/DragAndDrop/accessibilityPlugin.js` | `accessibilityPlugin` |

**Icon list (R4).** `export default [ … ];` in `src/utils/fontAwesomeIcons.js` becomes
`const fontAwesomeIcons = [ … ];` followed by `export default fontAwesomeIcons;`. Same elements, same
order.

**Filter headings (R6).** Add `aria-level="2"` to the `<dt role="heading" …>` in
`src/components/SearchFilter/AlphabeticalFilter.jsx` and `POSFilter.jsx`.

**Lint script (R7).** `"lint": "eslint src --ext .js,.jsx --max-warnings 0"` in
`apps/student/package.json`. That's a script change, not a dependency change, so lockfiles are unaffected.

**CI (R8).** In `.github/workflows/student.yml`, remove `env: CI: false` from the Build step and
its five-line comment, and update the Lint step's "16 eslint warnings" comment. Update the
`verify.yml` header ("CI=false for the student build").

**Docs (R9).** `AGENTS.md` Testing paragraph; `apps/student/README.md` line 135.

## Data, API, auth
None. No data model, API contract, backend call, Rule Engine call or permission changes. No
shared-package changes (`packages/` is empty).

## Failure modes
- **A rename shadows a local identifier.** For example, a module-level `const getReducer` would
  collide with the new function name. Mitigation: lint (`no-redeclare`) and the build catch it;
  the implementer checks each file for an existing binding with the chosen name.
- **The icon array gains or loses an entry while being edited.** R4's test pins the length and
  order.
- **A warning remains or a new one appears.** R1/R2 are checked by `agent-verify full` (student
  build under `CI=true`) and by lint output.
- **CI on GitHub differs from local.** `student.yml` already sets Node 20 and copies
  `.env.example`; with the override removed, its Build step matches `agent-verify full`'s.

## Security and privacy
None. No production action needed from Trevor; merging the PR runs `student.yml` with `CI=true`.

## Formal model
None. There's no state machine or concurrency; this is a rename.
