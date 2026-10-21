# Vocab Recycle: design

## API contract (the shared change; lands first)
Five new fields on the **assignment** resource. They're flat and lowercase, matching `vocabid` and
`published`, so each maps to one column in the real backend. The per-basket names follow the vocab
list's `nounlist`, `verblist` and `modifierlist`.

| Field | Type | Meaning |
|---|---|---|
| `recycle` | `0 \| 1` | Recycle is on. Sent as a number, like `published`. |
| `recycleorder` | `"list" \| "shuffle"`, or `null` | The order the baskets page through. |
| `recyclenoun` | integer 1–50, or `null` | Page size of the Wer? basket. `null` shows the whole basket. |
| `recycleverb` | integer 1–50, or `null` | Page size of the Was? basket. |
| `recyclemodifier` | integer 1–50, or `null` | Page size of the Modifiers basket. |

```js
// POST assignment-admin, PUT assignment-admin/{id}: request body, existing fields unchanged.
// Sent only while the admin flag is on (R0).
{ …, vocabid, position, directions,
  recycle: 1, recycleorder: "shuffle", recyclenoun: 8, recycleverb: null, recyclemodifier: 6 }
// off: recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null

// GET assignment-admin, GET assignment-admin/{id}, GET assignment-student/{id}: each assignment
// object carries the same five fields, normalized (R10).
```

**Normalization (R10)** is identical in all three places. Each app keeps its own copy, because
`packages/` is empty and neither app imports the other (AGENTS.md). Each copy's tests run the same
table of cases, so the copies can't drift apart unnoticed.

Phase 2 keeps the source separate from the order. A later `recyclesource: "list" | "level"` plus
`recyclelevel` (CEFR A1–C2) can be added without changing what these five fields mean.

## Components

### `apps/admin/mock-backend`
- `server.js`: `normalizeAssignment(body)` adds the five fields through a new `recycleFields(x)`.
  On PUT, if the body has none of the five keys, the stored values are kept (R7, decision 12).
  `assignmentBase(a)` returns `recycleFields(a)` too, so the admin list, the admin detail and the
  student detail all carry them, and a `data.json` saved before this change reads as off.
- `seed.js`: a new assignment **105**, "Mein Alltag (Recycle)". It copies 104 (vl3, section 1, module
  m4, the same six positions) and adds `recycle: 1, recycleorder: "list", recyclenoun: 4,
  recycleverb: 4, recyclemodifier: 6`. vl3 has 8 nouns, 9 verbs and 21 modifiers, so all three
  baskets page and the modifiers wrap on a short last page (21 = 6+6+6+3). The other seeded
  assignments write out the off form, so the seed documents the shape.
- `test/server.test.js`: POST and PUT round trips, malformed input stored as off, old records without
  the fields read as off, and `assignment-student/105` carrying the fields next to `vocab`.
- `verify.js`: a 14th check, `["student", "getAssignment(105)", p("assignment-student", { param2:
  "105" }), d => d[0].recycle === 1 && typeof d[0].recyclemodifier === "number"]`.
- `test/verify-env.test.js`: every pinned `13` becomes `14`, and the stub server answers the new
  call. This is a deliberate update that Trevor approved, not a loosening: the assertions stay exact.
- `README.md`: the assignment field table, and "all 14 endpoints".

### `apps/admin`
- `src/utils/recycleUtils.js` (new, pure; these rules live nowhere else):
  - `recycleAvailable(env = process.env)`: R0. An explicit `REACT_APP_RECYCLE_VOCAB` of `"true"` or
    `"false"` wins. Otherwise it returns `env.NODE_ENV === "development" ||
    env.REACT_APP_DEV_HARDSET === "true"`, the same test `apiParser` (`src/utils/httpUtils.js:24`)
    uses to choose the dev host. In short, Recycle is on exactly when admin writes to the mock, which
    stores the fields, and off for any build that writes to the production API, which doesn't yet. It
    takes `env` as a parameter so tests can pass their own.
  - `normalizeRecycle(x)`: the five normalized fields (R10).
  - `recyclePayload({ typeSelection, recycle, recycleOrderSelection, recycleCounts })`: the five body
    fields (R4).
  - `recycleFormFromAssignment(assignment)`: the reducer keys (R5).
  - `recycleCountError(recycle, recycleCounts)`: an alert message, or `null` (R3).
- `src/actions/types.js` (`AssignmentsFormActions`): `UPDATE_ASSIGNMENT_RECYCLE`,
  `UPDATE_ASSIGNMENT_RECYCLE_ORDER`, `UPDATE_ASSIGNMENT_RECYCLE_COUNT` (payload `{ basket, value }`).
- `src/actions/forms/assignmentsActions.js`: the three creators.
- `src/reducers/forms/assignmentsReducer.js`, following the reducer's options/selection idiom:
  `recycle: []` (a checkbox, so a boolean by its length); `recycleOrders: ["list", "shuffle"]`;
  `recycleOrderSelection: ["list"]`; and `recycleCounts: { noun: "8", verb: "8", modifier: "8" }`
  (the raw input strings, where `""` means show all). These go into `initialState`,
  `RESET_ASSIGNMENT_FORM` and `UPDATE_ASSIGNMENT_FORM`. All three are needed, or editing one
  assignment carries its settings into the next.
- `src/forms/assignments/Vocab.jsx`: when `recycleAvailable()`, a "Recycle Vocab" block below the
  `DataTable`. It uses `CheckboxInput`, three `SingleInput`s (`inputType="text"`, so the R3 alert is the
  only error a teacher sees; a number input's browser validity bubble pre-empts it, and `SingleInput`
  has no `min`/`max` props) and `RadioInput`, from the design system (see their styleguidist docs for props). It isn't rendered
  while `VocabPreview` is showing.
- `src/forms/assignments/index.js`: when `recycleAvailable()`, `handleSubmit` spreads
  `recyclePayload(...)` into `obj`, and `renderStep` case 3 adds the `recycleCountError` check next to
  "Please select a vocab list.", with the same alert and the same return to step 2. When it isn't
  available, `obj` is built exactly as today (R0). There's no new step.
- `src/pages/assignments/EditAssignment.jsx`: spreads `recycleFormFromAssignment(assignment)` into
  the `updateAssignmentForm` payload. This is harmless when the flag is off.
- `.env.example`: a commented `REACT_APP_RECYCLE_VOCAB=` line, left blank. It's on when the build
  talks to the mock, off when it talks to production.- The four-beat write pattern doesn't change.

### `apps/student`
No flag is needed: when the fields are missing, Recycle is off (R16), so production students see no
change until admin starts sending them.
- `src/utils/recycleUtils.js` (new, pure):
  - `readRecycle(assignment) → { order, counts: { wer, was, grabBag } } | null`: R10, mapped onto the
    basket keys `buildBaskets()` uses. It's `null` when the settings are off or `assignment.vocab` is
    falsy.
  - `basketOrder(length, order, random = Math.random) → number[]`: indices. `list` is the identity;
    `shuffle` is Fisher–Yates with `random` passed in, so tests can control it.
  - `pageView(order, page, count) → { indices, start, end, total, pages }`.
  - `nextPage(page, pages) → (page + 1) % pages`.
- `src/pages/Assignment/ConstructSentence.jsx`:
  - New state `recyclePage: { wer: 0, was: 0, grabBag: 0 }`. A new instance field,
    `this.recycleOrders = { assignmentId, wer, was, grabBag }`, is built the first time the baskets
    render for an assignment id. It can't live in `buildBaskets()`, which runs on every render (R15).
    It stays out of `state` so that `componentDidUpdate` still reacts only to `sentence` and
    `clauses` (R18).
  - `buildBaskets()` doesn't change. A new `visibleBasket(key, words)` applies the order and the page
    when that basket pages, and passes the words through untouched otherwise (R17). It returns
    `{ words, footer }`.
  - A new `renderBasketFooter(key, label, footer)` renders `<p aria-live="polite">Showing a–b of
    P</p>` and `<button type="button" aria-label="Recycle {label} words" onMouseDown={e =>
    e.preventDefault()} onClick={…}>`. The mousedown `preventDefault` is the trick the staged slots
    already use, so the staged input keeps focus (R20). `onClick` makes the button work from the
    keyboard (R21).
  - The three basket blocks (around lines 1271–1312) map over `visibleBasket(...).words` and render
    the footer after `.cs__basket-words`. Nothing else changes. Drag handlers, `renderWordBtn` and
    `selectedWord` are untouched, so R19 holds because `selectedWord` doesn't depend on what's
    visible.
- `src/styles/pages/constructSentence.scss`: `cs__basket-footer`, `cs__basket-count`,
  `cs__recycle-btn`.

## Authorization
No change. There's no authentication anywhere (AGENTS.md). Admin is the only writer of the settings,
and the student app only reads them. Recycle is a display preference, not access control (R22).

## State machine
Each paging basket, during one visit to an assignment:

```
   open assignment (or assignment id changes)
                │  order := basketOrder(P, recycleorder)   page := 0
                ▼
   ┌──────── Page(k) ────────┐
   │  Recycle pressed:       │
   │    k := (k+1) mod ⌈P/N⌉ │   other baskets unchanged
   └─────────────────────────┘
   leave or refresh → discarded (nothing persisted)
```
`ShowAll` has no transitions. A basket is in it when `readRecycle` is `null`, its N is `null`, or
P ≤ N.

Admin form: `Off ⇄ On(order, counts)` via the checkbox. An `On` with an invalid count is blocked at
step 3 (R3), and `Off` is saved as the off form. Above both sits the flag (R0): while it's off, the
form never reaches these states.

## Failure modes
| Situation | Behavior |
|---|---|
| A production build, before the backend stores the fields | The flag is off: no controls, and today's request bodies (R0). Students see today's baskets (R16). |
| The mock runs on a `data.json` from before this change | Assignment 105 is missing, and older assignments read as off. The controls still show, and a newly saved assignment works. `npm run mock-backend:reset -w gc-admin` reseeds, which discards local edits. |
| The flag is turned on before the backend stores the fields | If the backend ignores them, the instructor's setting disappears on the next edit (R5 shows it off), which is visible. If the backend rejects them, saves fail with an alert. Either way it's a release-order mistake, and production action 2 guards against it. |
| Malformed values from the backend | Normalized to off (R10). |
| A basket with 0 words | "—", no footer (R17). |
| The Rule Engine is down | Not involved (R18). |
| The assignment changes while the builder is mounted | `recycleOrders.assignmentId` doesn't match, so the orders are rebuilt and the pages reset. |
| Duplicate word ids in a basket | Pages are by position, so R14 still holds. React key collisions already happen today and stay as they are. |

## Security and privacy
No new data about students, nothing persisted, no new requests or origins. The five fields are
instructor settings, and the seed stays synthetic. `REACT_APP_RECYCLE_VOCAB` is a public build-time
flag, not a secret.

## Production actions (outside this repo; for Trevor or whoever owns the backend, when known)
1. **The backend owner** adds the five fields to the assignment record: `recycle` int 0/1 default 0,
   `recycleorder` string nullable, and `recyclenoun`, `recycleverb`, `recyclemodifier` int nullable.
   They're accepted on `POST assignment-admin` and `PUT assignment-admin/{id}`, and returned on all
   three GETs. Existing rows default to off. A PUT that omits them keeps the stored values. Numbers
   may come back as JSON numbers or digit strings (R10). `mock-backend/server.js` and `test/server.test.js` are
   the reference.
2. **After step 1 is live**, set `REACT_APP_RECYCLE_VOCAB=true` in the admin production build's
   environment (the `gc-admin-built-files` pipeline) and rebuild admin. Don't do it before step 1.
3. The student app needs nothing. It can ship at any time.

## Formal model
None. There's one user, everything is synchronous, and there are no jobs or races. The coverage
invariant (R14) belongs to a pure function, and the exhaustive bounded test checks it directly.

## Testing approach
There are no component tests and no browser e2e (AGENTS.md), so the logic lives in the two pure
`recycleUtils.js` modules, and the components only call them.
- **Properties without a new dependency.** Neither app has `fast-check`, and CRA 3's preflight makes
  adding dependencies risky. Each `[PROPERTY]` is checked exhaustively over a bounded domain: P from 0
  to 60, N from 1 to 50, both orders, and 25 seeds of a small deterministic PRNG (mulberry32, inlined
  in the test). That's about 150k pure cases, well under a second. Admin's R6 enumerates every valid
  count triple from a representative set ({null, 1, 2, 8, 49, 50}³ minus all-null) × both orders.
- R10's table of cases is copied verbatim into the admin, student and mock-backend tests.
- R0 is tested through `recycleAvailable(env)` over the full matrix: the flag unset, `"true"` or
  `"false"`, × `NODE_ENV` development, test or production, × `DEV_HARDSET` true or false. The dev
  stack's case (development + unset → on) and production's (production + `DEV_HARDSET=false` +
  unset → off) are named cases. A `handleSubmit`-shaped payload test checks that with the flag off,
  the body has no `recycle*` keys.
- R0a is the T4 and T6 walkthroughs, run against a reseeded mock in the dev stack.
- R18–R21 are UI behaviors with no component-test harness. They hold by construction and review, and
  are checked in a manual walkthrough of assignment 105 that goes into the evidence bundle. **No
  automated test covers them, and the hand-off will say so.**
