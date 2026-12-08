# gc-student — Architecture & Developer Guide

The student-facing half of **Grammar Cruncher**, a University of Florida German-language
learning tool. Students pick a course and section, open an assignment their instructor
built in `gc-admin`, and construct German sentences by dragging vocabulary words into
labeled sentence positions, with live grammar lookup, translation, and example sentences.

- **Stack:** Create React App (react-scripts 5.0.1) · React 16.8 (class components) · Redux + redux-thunk · axios · SCSS
- **Companion apps:** `gc-admin` (instructor authoring tool) · `services/rule-engine/` (FastAPI German NLP service, lives in this repo)
- **Entry point:** `src/index.js` → `src/routes/index.js`

**Program context.** Grammar Cruncher (GC) is one half of **TDP — True Digital Poesis**. The
other half is the **Event Cruncher Stylus (ECS)**, a separate application outside this
repository. The two are intended to be used in tandem eventually; today they remain
independent. The only seam between them in this codebase is the export format and one
disabled button — see §7.

---

## 1. Running it

```bash
npm ci             # at the repo root (npm workspaces), then from apps/student:
cp .env.example .env   # .env is not committed
npm start          # http://localhost:3001 (PORT is hard-coded in the start script)

# Required for word info, translation and examples: the Rule Engine,
# see ../../services/rule-engine/README.md
```

`NODE_OPTIONS=--openssl-legacy-provider` is baked into every npm script; webpack 4 (CRA 3)
cannot start on modern Node without it. `node-sass` is a package alias for `sass` for the
same compatibility reason.

The app also needs the **Grammar Cruncher backend API** (external, not in this repo) for
courses and assignments. Without it the course dropdown is empty and no assignment loads.

### Environment variables (`.env`, copied from the committed `.env.example`)

| Variable | Purpose |
|---|---|
| `REACT_APP_BASE_API_DEV` / `REACT_APP_BASE_API_PROD` | Backend API host, chosen by environment |
| `REACT_APP_DEV_VERSION` / `REACT_APP_VERSION` | API version segment (`v1.1` dev, `v1.2` prod) |
| `REACT_APP_HASH_DEV` | Auth-ish query string appended to every dev API call |
| `REACT_APP_DEV_HARDSET` | `"true"` forces the dev API even in a production build |
| `REACT_APP_RULE_ENGINE_URL` | Rule Engine base URL (default `http://localhost:8000`) |

`services/rule-engine/.env` separately holds `DEEPL_API_KEY` and `ANTHROPIC_API_KEY` (template:
`services/rule-engine/.env.example`). It was committed to the old gc-student repo before its ignore
rule landed, so **those keys are in that repo's history and should be rotated**. The
monorepo's imported history has every `.env` file removed.

---

## 2. Runtime topology

```
                    ┌────────────────────┐
                    │  gc-admin (3000)   │  instructor authors words,
                    │  instructor UI     │  vocab lists, assignments
                    └─────────┬──────────┘
                              │ writes
                    ┌─────────▼──────────┐
   courses ─────────┤  GC backend API    │
   assignments ─────┤  (external)        │
                    └─────────▲──────────┘
                              │ reads (axios, via apiParser)
                    ┌─────────┴──────────┐        ┌──────────────────────┐
                    │  gc-student (3001) │───────▶│  Rule Engine (8000)  │
                    │  THIS APP          │        │  FastAPI + spaCy     │
                    └────────────────────┘        └───────┬──────────────┘
                                                          │
                                        ┌─────────────────┼─────────────────┐
                                        ▼                 ▼                 ▼
                                  de.wiktionary      DeepL API       Anthropic API
                                  german-nouns       (translate)     (Claude Haiku,
                                  (paradigms)                         examples)
```

Two independent HTTP surfaces, deliberately kept separate in the code:

- **Backend API** — content (courses, sections, assignments, words). Always reached through
  `apiParser()` in `src/utils/httpUtils.js`.
- **Rule Engine** — linguistics (POS analysis, paradigms, translation, examples). Reached
  with bare `axios` + `REACT_APP_RULE_ENGINE_URL`. Never goes through `apiParser`.

---

## 3. Bootstrap sequence

`src/index.js`:

1. `library.add(fontAwesomeIcons)` registers the icon set (`src/utils/fontAwesomeIcons.js`).
2. `import "./styles/main.scss"` — the single SCSS entry point.
3. Renders `<Provider store={store}>` around an `Index` class component that, on mount,
   runs a **Bowser browser check** (Chrome ≥57, Safari ≥10.1, Firefox ≥52, Opera ≥44,
   Edge ≥16). Failing browsers get `pages/BrowserNotSupported.jsx`, which has a
   "continue anyway" control that flips `isValidBrowser` locally.
4. On pass, renders `src/routes/index.js`.

`src/store.js` is a plain `createStore(rootReducer, {}, composeWithDevTools(applyMiddleware(thunk)))`.
(Note: `gc-admin` does the same thing via a `utils/configureStore.js` factory — the student
app does not have that file.)

### Layouts and routes

Every route is wrapped by `routes/RouteContainer.jsx`, which composes a **layout** around a
**component**:

```jsx
<RouteContainer exact path="/assignments" layout={MainLayout} component={Assignments} />
```

- `layout/MainLayout.jsx` → `<Navbar/>` + `<MainContainer>{children}</MainContainer>` + `<Footer/>`,
  all inside `#main-root` (a `tabIndex="-1"` focus target).
- `layout/NoLayout.jsx` → a bare fragment, used for `NotFound`.

| Path | Component | Layout |
|---|---|---|
| `/` | `pages/SelectCourse.jsx` | Main |
| `/assignments` | `pages/Assignments.jsx` | Main |
| `/assignment` | `pages/Assignment/index.js` | Main |
| *(anything else)* | `pages/NotFound.jsx` | None |

### The URL contract

All navigation state lives in query parameters, not path segments:

| Param | Meaning |
|---|---|
| `c` | course id |
| `s` | section id |
| `a` | assignment id |
| `bypass` | `true` skips the Directions step and opens the builder directly |

`/assignments?c=1&s=1` → `/assignment?c=1&s=1&a=101`.
`gc-admin`'s assignment table "preview" action opens exactly this URL against
`REACT_APP_STUDENT_URL`, which is how instructors preview student-side rendering.

---

## 4. Redux state atlas

`src/reducers/index.js` combines twelve slices. Only about half are live in the current
2.0 flow — see §9.

| Slice | Reducer file | Holds | Status |
|---|---|---|---|
| `get` | `HTTP-requests/getReducer.js` | Everything fetched: `allCourses`, `sectionAssignments`, `assignment`, `allWords`, `specificWord`, plus rule-engine results `wordInfo`, `paradigm`, `translation`, `sentenceExamples`, and `sessionExpired` | **live** |
| `assignment` | `pages/assignmentReducer.js` | The sentence under construction: `sentence`, `positionsArr`, `positionsObj`, `assignmentName`, `backButtonClick`, `dragClone` | **live** |
| `route` | `routes/routeReducer.js` | `courseID`, `sectionID`, `assignmentID` mirrored out of the URL | **live** |
| `mainContainer` | `components/MainContainerReducer.js` | `pageTitle`, `course`, `section` — drives the page `<h1>` and nav labels | **live** |
| `menuBTN` | `components/menuBTNReducer.js` | Mobile menu open/closed | live (mobile) |
| `tray` | `components/trayReducer.js` | `render`, `toggle`, `bottomGrid`, `deleteGrid` for the 1.0 word tray | legacy |
| `combinedWords` | `components/combinedWordsReducer.js` | 1.0 phrase-builder word stack | legacy |
| `dropContainer` | `components/dropContainerReducer.js` | 1.0 drop-target bookkeeping | legacy |
| `genericToggle` | `components/genericToggleReducer.js` | 1.0 phrase-builder toggles | legacy |
| `dictionary` | `components/dictionaryReducer.js` | 1.0 dictionary search/filter | legacy |
| `searchFilter` | `components/searchFilterReducer.js` | 1.0 alphabetical/POS filters | legacy |
| `tabList` | `components/tabListReducer.js` | 1.0 tab index | legacy |

Action type strings are centralized in `src/actions/types.js` as namespaced objects
(`GetActions`, `AssignmentActions`, `RouteActions`, …) that consumers destructure. There
are no string literals for action types anywhere else in the codebase — keep it that way.

`actions/` and `reducers/` are deliberately parallel trees: `actions/components/x.js` pairs
with `reducers/components/xReducer.js`, and so on for `HTTP-requests/`, `pages/`, `routes/`.

### The `sentence` shape

`state.assignment.sentence` is an object keyed by **position index**, not an array:

```js
{
  0: { text: ["die", "Professorin"], id: 0 },
  1: { text: ["erklärt"],            id: 1 },
  3: { text: [],                     id: 3 },   // cleared
}
```

`updateSentence(position, arr, id)` writes one key. A sentinel: if `arr` contains an empty
string, the reducer stores `text: []` instead — that is how "clear this slot" is expressed
(`updateSentence(idx, [""], idx)`). Consumers therefore must test
`text.length > 0 && text[0] !== ""`, which is what `ConstructSentence.posHasWords()` does.

---

## 5. The data layer

### `src/utils/httpUtils.js`

```js
apiParser(resource, { param2 = "", param3 = "", devParam = "" })
```

Builds every backend URL. It selects dev vs prod from
`process.env.REACT_APP_DEV_HARDSET === "true" || process.env.NODE_ENV === "development"`:

- **dev:** `{BASE_API_DEV}/{DEV_VERSION}/{resource}/{param2}/{param3}?{HASH_DEV}`
- **prod:** `{BASE_API_PROD}/{VERSION}/{resource}/{param2}/{param3}`

The dev branch always appends `REACT_APP_HASH_DEV` as a query string. If your endpoint
already carries a query string you must pass `devParam: "&"` so the hash is appended with
`&` instead of a second `?` — `getSpecificWord` is the one caller that does this. Getting
this wrong produces a URL with two `?` that the dev API rejects.

Also exported: `HTTP200Checker` (first digit of the status is `2`), `urlValidator`, and
`submissionMSG` (builds a success/error alert message; unused on the student side —
`gc-admin` is the writer).

### Backend endpoints used

| Thunk (`actions/HTTP-requests/getActions.js`) | Resource | Dispatches |
|---|---|---|
| `getAllAssignments()` | `assignment-student` | `GET_ALL_ASSIGNMENTS` |
| `getSectionAssignments(sectionId)` | `assignment-section/{id}` | `GET_SECTION_ASSIGNMENTS` |
| `getAssignment(assignmentId)` | `assignment-student/{id}` | `GET_SPECIFIC_ASSIGNMENT` (payload is `res.data[0]`) |
| `getAllCourses()` | `course` | `GET_COURSES` |
| `getAllWords()` | `word` | `GET_ALL_WORDS` + `UPDATE_FILTERED_LIST` |
| `getSpecificWord(spelling)` | `word/spelling?spelling=…` | `GET_SPECIFIC_WORD` |

`getAssignment` is the only thunk with a timeout (5 s) and its own try/catch; the others
let rejections surface as unhandled promise rejections.

### Rule Engine endpoints used

| Thunk | Endpoint | Dispatches |
|---|---|---|
| `getWordInfo(spelling)` | `GET /word-info?spelling=` | `GET_WORD_INFO` |
| `getParadigm(spelling)` | `GET /paradigm?spelling=` | `GET_PARADIGM` |
| `getTranslation(text)` | `GET /translate?text=` | `GET_TRANSLATION` |
| `getExamples(text)` | `GET /examples?text=` | `GET_EXAMPLES` |

All four swallow errors and dispatch a shaped fallback (`{ error: true }`, empty examples,
etc.) so the UI degrades to "Rule Engine unavailable" rather than crashing.

`getExamples` guards against out-of-order responses with a module-level `examplesSeq`
counter: each call increments it, and a resolved response is only dispatched if its
sequence number is still the newest. `getParadigm` clears to `null` before fetching so the
panel shows "Loading table…" rather than the previous word's table. `getTranslation` has
**neither** guard — a slow response for an earlier sentence can overwrite a newer one.

### What the Rule Engine returns

- `/word-info` → `{ spelling, tokens: [{ text, lemma, pos, features: { Case, Gender, Number, … } }] }`
  — spaCy `de_core_news_md`, with POS and morphology relabeled into English teaching terms.
- `/paradigm` → for nouns, a declension table (`singular`/`plural` × four cases, articles
  included) from the `german-nouns` lexicon; for verbs, `present` / `simple_past` tables plus
  `partizip_ii` and `hilfsverb`, scraped from the de.wiktionary conjugation template.
  Anything else returns `{ type: "unsupported" }`.
- `/translate` → `{ translation, error }` via DeepL DE→EN.
- `/examples` → `{ examples: [{ de, en }], query }` from Claude Haiku, prompted for three
  A1–B1 sentences that begin with the student's partial sentence.

---

## 6. Domain data shapes

`src/mockData.js` is the best available spec for what the backend returns — it was written
against real responses and its comments record real gotchas (all IDs are **strings**;
`start`/`due` are **milliseconds**, consumed as `moment.unix(ts / 1000)`). Nothing imports
it today; treat it as documentation and as a fixture to paste into a reducer when working
offline.

**Course** (from `course`):

```js
{ id: "1", name: "GER2340", section: [ { id: "1", name: "T600" } ] }
```

**Assignment summary** (from `assignment-section/{id}`) adds `type`, `grade`, `start`,
`due`, `module.name`, `course`, `section`.

**Assignment detail** (from `assignment-student/{id}`, unwrapped from `data[0]`):

```js
{
  id, name,
  type: "vocab list" | "passage" | "free form",
  grade: "practice" | "assessment",
  directions: "…prose shown on the Directions screen…",
  course, section, module,
  passage: "…space-separated tokens; {braced} tokens are headers…" | null,
  position: [
    { description: "Subjekt (Wer?)", punctuation: "none" | "period" | "comma", mapping: "WHO" },
    …
  ],
  vocab: {                    // null for passage / free form
    nounlist:     [ { id, spelling } ],
    verblist:     [ { id, spelling } ],
    modifierlist: [ { id, spelling } ],
  },
  // Vocab Recycle (docs/specs/vocab-recycle). Missing on assignments saved before it.
  recycle: 0 | 1,
  recycleorder: "list" | "shuffle" | null,
  recyclenoun: 1–50 | null,       // page size of Wer?;  null = show the whole basket
  recycleverb: 1–50 | null,       // page size of Was?
  recyclemodifier: 1–50 | null,   // page size of Modifiers
}
```

Two fields drive most of the UI's branching:

- **`type`** decides where words come from — `vocab list` uses the three `vocab` lists;
  `passage` and `free form` fall back to unique whitespace-split tokens of `passage`.
- **`grade`** decides the finish action — `assessment` shows a labeled **Export** button,
  `practice` shows an icon-only export plus the clipboard copy affordance, and the
  Directions screen tailors its instructions to match.

**`position[].mapping`** is the 5W1H tag (`WHO`, `WHAT`, `WHERE`, `WHEN`, `HOW`, `WHY`) the
instructor assigned in `gc-admin`. It is displayed as a badge on each slot and is the key
used to group text in the export payload.

**The recycle fields** are instructor settings, read once by `readRecycle(assignment)` in
`utils/recycleUtils.js`. The rule (R10) is shared word for word with the admin form and the
mock backend, each of which keeps its own copy: the settings are **on** only when `recycle` is
`1`, `true` or `"1"`; `recycleorder` is `"list"` or `"shuffle"`; each count is `null`, missing,
or a whole number from 1 to 50 (a JSON integer, or a string of digits only — `"8"` counts,
`" 8"`, `"8.0"`, `"+8"` and `""` don't); and at least one count is a number. Anything else is
**off**, silently. `readRecycle` also returns `null` whenever `vocab` is falsy, so passage and
free-form assignments never recycle. Off means today's baskets exactly, so the app needs no
flag: production students see no change until admin starts sending the fields.

---

## 7. Screen-by-screen

### `/` — SelectCourse (`pages/SelectCourse.jsx`)

Fetches `getAllCourses()` on mount. Two `AutoComplete` dropdowns: the course list comes from
the API, and the section list is read off the selected course object (`courseSearchObj.section`),
so clearing the course clears the section. Choosing either writes both to `state.route`
(ids, used to build the next URL) and to `state.mainContainer` (names, displayed in the
header and mobile nav). "Next" is a `<Link>` that is styled `disabled-btn disabled-link`
until a section is chosen — it is a link, not a button, so the disabled state is cosmetic.

`components/AutoComplete/` wraps `react-autosuggest`: `Search.jsx` is the input,
`Dropdown.jsx` the suggestion list, and `utils/autoCompleteUtils.js` supplies prefix
matching (`filterList`, capped at 9 results when `limit` is set).

### `/assignments` — Assignments (`pages/Assignments.jsx`)

On mount, reads `s` from the URL, calls `getSectionAssignments(sectionId)`, then filters the
result again client-side on `course.id === c && section.id === s`. (The API already filters
by section; the second pass exists because this screen was converted from an older
`getAllAssignments()` fetch — the original code is still present, commented out.)

`parseAssignments()` then builds three groupings of the same assignments:

- **modules** — keyed by `module.name`
- **due** — bucketed by ISO week of `due`, labeled `"Mar 03, 2026 - Mar 09, 2026"`
- **start** — same, by `start`

Assignments with no date land in a `noexp` bucket labeled "No Expiration Date" / "No Start
Date". `organizeAssignments()` sorts bucket keys with a numeric-aware `localeCompare`.
A three-way button group swaps `state.filter` between the groupings; **modules** is the
default. `components/AssignmentCards/index.js` renders each bucket as a card grid, with each
card linking to `/assignment?c=…&s=…&a=…`.

Layout is chosen by a one-shot `window.matchMedia("(max-width: 1024px)")` read at render
time — it does not re-evaluate on resize, so a desktop↔mobile resize needs a re-render to
take effect.

### `/assignment` — Assignment container (`pages/Assignment/index.js`)

The gatekeeper. On mount it fetches the section's assignments, then `validAssignment()`
checks that the `a` in the URL exists **and** that its `course.id` / `section.id` match the
`c` / `s` in the URL. Mismatch → `<Redirect to="/" />`. This is the app's only access
control; there is no login. (`state.get.sessionExpired` and the `SESSION_EXPIRED` action
type exist and are wired through the reducer, but nothing ever dispatches them.)

On success it stores the course/section ids, fetches the assignment detail, and runs
`createPositionObj()` — which walks `assignment.position` into the numbered
`positionsArr` / `positionsObj` used by the Directions list, mapping
`punctuation: "period" | "comma" | "none"` to `"." | "," | null`.

`step` chooses between `<Directions/>` (0) and `<ConstructSentence/>` (1), initialized to 1
when `bypass=true`. In practice the step machine is mostly vestigial: Directions' own
"Next" button flips a **local** `showComponent` flag and renders `<ConstructSentence/>`
itself. The route back is `state.assignment.backButtonClick`, toggled by a control that only
exists in the **mobile** Navbar (≤1024px) — on desktop there is no way back to Directions
short of a reload. A large block of the older two-button stepper is commented out in place.

`componentWillUnmount` dispatches `resetAssignment()`, clearing the in-progress sentence.
**Nothing is persisted** — a refresh loses the student's work.

### Directions (`pages/Assignment/Directions.jsx`)

Renders `assignment.directions` from the instructor, the numbered position list via
`components/DataList`, and a static "How to use" article whose wording branches on
`type === "vocab list"` (three baskets vs. one) and on `grade` (Export vs. Copy).

### ConstructSentence (`pages/Assignment/ConstructSentence.jsx`) — the core screen

The heart of the app. Title "Language Set". Three-column CSS grid
(`22rem | 1fr | 22rem`, see `styles/pages/constructSentence.scss`). Centre column order
follows the PM sketch — translation, sentence field, positions, baskets — with the example
sentences moved into the right rail to give the middle more height:

```
┌──────────────┬───────────────────────────────────┬──────────────┐
│  Word Info   │  Translation: …                   │ Sentence Log │
│              ├───────────────────────────────────┤  Current: …  │
│  Professorin │  Sentence          ⟦+ Clause⟧     │  Copied: …   │
│  Noun        │   ⟦die Professorin⟧ ⟦erklärt⟧ …   ├──────────────┤
│  Case  Nom.  ├───────────────────────────────────┤ Examples     │
│  Gender Fem. │  [1 WHO][2 WHAT][3 WHO][4 WHEN]   │  …           │
│  [declension]├───────────────────────────────────┤              │
│              │  Wer? │ Was? │ Modifiers          │              │
│              │  word buttons (draggable)         │              │
└──────────────┴───────────────────────────────────┴──────────────┘
```

**The sentence field** is a row of tiles, not a text box. It renders one read-only segment
per *filled* position — positions remain the single source of truth, and a segment is edited
in its position slot, not in the field. Between segments sit **clause tiles**, built in the
field header, in place of the + Clause button,
and then dragged in.

Clauses are **two-phase**, and the two phases live in different pieces of state:

| Phase | State | Editable | In the sentence |
|---|---|---|---|
| Composing | `staged` (at most one, shown in place of the button) | yes | no |
| Locked, not yet placed | `staged.locked === true` | no | no |
| Placed | an entry in `clauses[]` | no | yes |

`staged` is `{ id, tokens, draft, caret, locked, editing }`; a placed clause is
`{ id, after, tokens }`,
where `after` is the index of the position it follows (`-1` = before the first). A token is
`{ id, kind: "word" | "text", value }`.

**The flow.** Clicking **+ Clause** replaces the button itself with the clause being built —
same spot in the header, still tile-sized (`.cs__compose`, capped at 32rem so it never spans
the column). There the student types and drags basket words in; the layout is
`slot 0, token 0, slot 1, token 1, …` with a trailing slot, and the single text input renders
at whichever slot `caret` points to, so typing and word drops both land wherever the caret is
rather than only at the end. The input opens at a 17rem basis (`--initial`) so the placeholder
is legible in an empty tile, and narrows to 6rem once there is a token to show. The green
**Every token is click-to-edit while composing**, the same as a position chip: vocab words
arrive in their base form (`lesen`, not `liest`), so inflecting them in place is the exercise,
not an extra. Clearing a token's text deletes it. The green
checkmark — deliberately *outside* the tile, on the left — locks it. A locked clause collapses
to a single run of text and becomes draggable; dropping it on an insertion zone in the field
moves it out of `staged` and into `clauses`. Placed clauses can be dragged between zones, or
dragged back onto the button (which relabels to **Edit Clause** while a placed clause is in
hand) to reopen them for editing. The X deletes at any phase.

Consequences worth knowing:

- **Composing costs nothing.** `componentDidUpdate` refires translation and examples on
  `clauses` changes only, and nothing on that path is debounced. Because `staged` is separate,
  typing a clause fires no API calls at all — the sentence changes once, when it is placed.
- **Only one clause is editable at a time**, which is why `draft` and `caret` sit on `staged`
  rather than in maps keyed by clause id. The button is not disabled while composing — it is
  not rendered at all, because the clause has taken its place.
- **Slots activate on `mousedown` with `preventDefault()`, not on click.** That stops the
  input from blurring, so a pending draft commits exactly once, at the old caret — and
  `handleSlotActivate` then shifts the target index by one if the clicked slot sat after the
  commit point. Switching to `onClick` reintroduces a double-commit and an off-by-one.
- **Drop targets are always rendered** — `renderDropZone` between segments at 0.6rem,
  `renderStagedSlot` inside the staged clause at 0.5rem — and widen only while the matching
  drag is in flight (`draggingClause` / `draggingWord`). Rendering them on demand would reflow
  the field the instant a drag begins and move the targets out from under the cursor.
- **Locking an empty clause is refused** (the checkmark is `disabled`), so no empty clause can
  reach the sentence or the export.
- **`handleLockClause` is a single atomic `setState`** that folds an in-flight token edit *and*
  a pending draft into the token list before locking. It has to: the checkmark suppresses blur
  via `onMouseDown` `preventDefault`, so neither would have committed on its own, and locking
  in two steps would drop whichever the student was mid-way through.
- **`handleTokenEdit` corrects the token index by one** when a pending draft commits ahead of
  it (`index >= caret`), for the same reason `handleSlotActivate` does — the commit inserts a
  token and shifts everything after it.

Drags carry a kind (`this.dragKind`, an instance field rather than state so it does not
re-render), and every handler guards on it:

| Target | Accepts | Effect |
|---|---|---|
| Position slot | `"word"` | appends to that position |
| Slot in the staged clause | `"word"` | inserts at that index |
| Staged clause body | `"word"` | appends at the end |
| Insertion zone in the field | `"place-clause"`, `"move-clause"` | places or re-anchors |
| The + Clause / Edit Clause button | `"move-clause"` | reopens a placed clause for editing |

**Loading gate.** `getReducer` initializes `assignment: []`, so the screen treats
`!assignment || Array.isArray(assignment)` as "still loading" and renders a spinner. This
array-vs-object sniff is the app's loading signal — do not "fix" the initial state to `{}`
without updating the check.

**Baskets** (`buildBaskets()`): for `vocab list` assignments, `nounlist` → **Wer?**,
`verblist` → **Was?**, `modifierlist` → **Modifiers** (each word tagged with a `category`).
The headers carry English glosses from the PM sketch — *Wer? (Actors)*, *Was? (Actions)*.
Otherwise the passage string is split on whitespace, `{braced}` tokens and bare punctuation
are dropped, duplicates removed, and everything lands in a single full-width **Words**
basket.

**Recycle Vocab.** When `readRecycle()` is on (§6) and a basket has a count N and more than N
words, `visibleBasket(key, words, recycle)` shows one *page* of it: N words (the last page may
be short), then a footer with "Showing a–b of P" and a **Recycle Vocab** button. Each press
shows that basket's next page, wrapping to the first; the other two baskets keep theirs. A
basket with a `null` N, or N or fewer words, gets back the very same array and no footer — it
is never reordered, even under `shuffle`. `buildBaskets()` is unchanged; the paging rules live
in `utils/recycleUtils.js` (`basketView`, `pageView`, `nextPage`, `basketOrder`), and
`visibleBasket` is a thin wrapper that supplies the order and page.

- **The page is state, keyed by assignment.** `recyclePage: { assignmentId, wer, was,
  grabBag }`. `recyclePageFor()` reads it as all zeros whenever `assignmentId` isn't the
  current assignment's, and `handleRecycle` writes the current id back. That is how a new
  assignment starts on page 0 without a reset: the orders are built during render, and
  resetting the page there would mean a `setState` in render.
- **The order is a lazy instance field.** `this.recycleOrders = { assignmentId, wer, was,
  grabBag }`, built by `recycleOrder()` the first time each basket renders for an assignment id
  (and rebuilt if the basket's length changes). It can't be computed in `buildBaskets()`,
  which runs on every render and would reshuffle a `shuffle` basket each time — the student
  would see repeats and miss words. One permutation per visit is what guarantees every word
  shows exactly once per cycle.
- **Neither touches `componentDidUpdate`'s inputs.** That method refires translation and
  examples when `sentence` or `clauses` changes. Recycle changes neither: `recyclePage` is a
  separate key the method doesn't compare, and `recycleOrders` isn't state at all. So a press
  only changes which words are rendered — no DeepL or Claude call, no backend request, and the
  sentence, staged clause and export are untouched. Keep paging out of those two values.
- **The button suppresses `mousedown`** (`onMouseDown={e => e.preventDefault()}`), the same
  trick as the staged slots, so a student mid-way through a staged draft or chip edit keeps
  focus and the draft. `onClick` does the work, so Enter and Space work too. The button's
  `aria-label` names its basket ("Recycle Wer? words"), and the counter is
  `aria-live="polite"`.
- **Recycle hides nothing.** The app still receives the whole list; Word Info keeps showing a
  selected word after it pages out, because `selectedWord` doesn't depend on what is visible.
- Seeded assignment **105** (`/assignment?c=1&s=1&a=105`; 104's list, paged 4 / 4 / 6) pages
  all three baskets, with the 21 modifiers wrapping on a short last page. A `data.json` from
  before it needs `npm run mock-backend:reset -w gc-admin`.

**Selecting a word** (`selectWord`) fires three requests at once: `getWordInfo`,
`getParadigm`, and a direct `/translate` call for the single word (kept in local state as
`wordTranslation`, separate from the sentence translation in Redux). The left panel then
renders each token's POS and features (`VerbForm` is filtered out as noise), plus a
conjugation table (`ich`…`sie/Sie` × Present/Simple Past, with a Perfekt line built from
`hilfsverb` + `partizip_ii`) or a declension table (four cases × singular/plural).

**Drag and drop** is plain HTML5 DnD — `draggable` buttons, `onDragStart` stashing the word
on `this.draggedWord`, and slots handling `onDragOver`/`onDragLeave`/`onDrop`. This is
*not* the Muuri-based system in `components/DragAndDrop/` (§9). Dropping appends the word's
`spelling` to that slot's array, so a slot can hold several words. Dragging also selects the
word, so the info panel follows the drag.

**Chips.** Each word in a slot renders as a chip. Clicking the text turns it into an inline
`<input>` (Enter/Tab commit, Escape cancel, blur commits) — this is how a student inflects
a base form: drag `Professorin`, then edit it to `die Professorin`. Committing an empty
value deletes the chip; the `×` removes it directly.

**Derived text.** `buildSentenceText()` joins filled slots in order, appending each slot's
punctuation (`period` → `.`, `comma` → `,`), and skipping empty slots entirely.

**Live feedback.** `componentDidUpdate` compares `prevProps.sentence !== this.props.sentence`
and, on any change, calls `getTranslation()` and `getExamples()` with the rebuilt text.
There is **no debounce** — every chip edit, drop, and removal triggers a DeepL call and a
Claude Haiku call. That is fine for a classroom but worth knowing before scaling.

**Finishing.** Two actions, both always available (the Directions text presents them per
`grade`, but the UI does not gate them):

- **Copy** — writes `buildSentenceText()` to the clipboard (with a `document.execCommand`
  fallback for older browsers), flashes a checkmark for 700 ms, and prepends the sentence
  to the in-memory **Sentence Log** with a timestamp. The log is component state only; it
  dies on unmount.
- **Export** — builds an **ECS entry** JSON and triggers a client-side download named
  `gc-export-{assignmentId}.json`:

  ```json
  {
    "source": "grammar_cruncher",
    "assignment_id": "201",
    "assignment_name": "Komplexe Sätze…",
    "position_schema": [{ "description": "Subjekt (Wer?)", "mapping": "WHO" }],
    "entry": { "WHO": "die Professorin den Studenten", "WHAT": "erklärt",
               "WHERE": "", "WHEN": "jeden Tag", "HOW": "", "WHY": "" },
    "clauses": [{ "after": 1, "text": "weil die Grammatik schwer ist" }]
  }
  ```

  Slots are grouped by their `mapping`, and multiple slots sharing a mapping are joined with
  a space. **A slot whose `mapping` is missing or not one of the six 5W1H faces is silently
  dropped from the export** — instructors authoring positions in `gc-admin` must set a
  mapping for the work to survive export.

  `clauses` carries the student-inserted clause tiles (see §7). A clause has no 5W1H mapping,
  so it sits beside `entry` rather than inside it: the faces stay clean, and a reader that
  does not know about clauses can ignore the key. `after` is the index of the position the
  clause follows, with `-1` meaning it precedes the first. Clauses appear in reading order,
  and empty ones are omitted.

**On ECS.** The export shape is the handoff format for the *Event Cruncher Stylus*, the
companion half of TDP (see the header). Reducing a sentence to six 5W1H faces is what makes
a GC sentence consumable by ECS, which is why `mapping` matters more than it looks and why
`source: "grammar_cruncher"` is stamped on every payload. The **ECS Switch** button in the
action bar is reserved for the eventual live handoff — passing the current sentence to ECS
directly instead of through a downloaded file. It is permanently `disabled`, labeled
"coming in Phase 2.1", and has no implementation behind it; the exported file is the entire
GC↔ECS integration today.

### Keyboard model (title-ii-ada)

Every builder operation has a keyboard path that gives the same `sentence`, `clauses` and export
JSON as the pointer path (`e2e/tests/student/a11y/keyboard-builder.spec.ts` compares them). The
drag-and-drop handlers are unchanged; the keyboard paths sit beside them.

| Operation | Keyboard | Focus lands on |
|---|---|---|
| Choose a word | Enter or Space on a basket word button | stays on the word |
| Place it | the position's **Place** button (visible text "Place", or "Select a word first" while none is selected; the full name is in `aria-label`) | the new chip (`cs-chip-<pos>-<n>`) |
| Edit a chip | Enter on the chip opens its input; Enter or Tab commits, Escape cancels | the chip, or the Place button if the edit emptied it |
| Remove a chip | the chip's remove button | the next chip, else the position's Place button |
| Clear a position / Clear all | the position's clear button / `cs-clear-all` | Place button / first basket word |
| Compose a clause | **+ Clause** button, then type; arrows move the caret between tokens, Backspace removes the token to the left, Enter commits the draft (on an empty input it locks) | the clause input |
| Edit a token | Enter on a token opens it; Enter commits, Escape cancels | the token button, or the clause input when emptied |
| Lock / discard | **Lock clause** / **Discard this clause** | the moving clause's button, or the clause input or **+ Clause** |
| Place or move a clause | **Move clause** on the clause, then a **Place clause here** anchor | that clause's Move button |
| Edit a placed clause | **Move clause**, then **Edit this clause** | the clause input |
| Cancel moving | Escape anywhere in the action bar or layout (`handleBuilderKeyDown`) | that clause's Move button |
| Delete a clause | its delete button | next placed clause, else the previous, else the clause input |

Focus successors go through `queueFocus` (resolve an element after the state change commits), so
focus never falls to `body`. A blur commit (clicking elsewhere) deliberately does not move focus.
Results are spoken by `utils/announcer.js`: two persistent, visually hidden live regions,
`role="status"` (polite: word and clause placed, word info, translation, examples ready, copied,
exported) and `role="alert"` (assertive: translation or examples unavailable). The announcer is DOM
only and never moves focus. German-bearing text (for example the sentence log) carries `lang="de"`;
`lang.spec.ts` checks the selectors.

---

## 8. Styling

SCSS partials under `src/styles/`, all imported by `main.scss` in a fixed order:
`abstracts/variables.scss` (colors like `$white-70`, `$blue-50`, spacing) → `base/*`
(reset, typography, buttons, grid, loader, form elements, utility classes such as `mb-25`,
`flex`, `bold--md`) → `components/*` → `pages/*`.

Class naming is BEM-ish and namespaced per feature; the 2.0 builder uses a `cs__` prefix
throughout (`cs__layout`, `cs__position-slot`, `cs__chip`, `cs__paradigm-table`). Layout
values are in `rem` against a 10px root, so `1.5rem` is 15px.

There are no CSS modules and no styled-components — every class is global, so a new
component's classes must carry their own prefix.

---

## 9. Live code vs. 1.0 legacy

The app was rebuilt for 2.0. `ConstructSentence.jsx` (HTML5 drag-and-drop, three columns)
replaced a Muuri-powered grid builder, but the 1.0 modules were left in the tree. Knowing
which is which saves a lot of time.

**Reachable from the router today:**

```
routes/index.js
├── SelectCourse ── AutoComplete ── Dropdown
├── Assignments ─── AssignmentCards
├── Assignment ──┬─ Directions ── DataList ── (DragList → legacy DragContainer)
│                └─ ConstructSentence
└── NotFound
MainLayout ──┬── Navbar
             ├── MainContainer ──┬── Tray          (gated off, see below)
             │                   └── PhraseBuilder  (gated off, see below)
             └── Footer
```

**Unreferenced by anything reachable — 1.0 leftovers:**

| Module | Was |
|---|---|
| `components/PhraseBuilder.js` (305 lines, Muuri) | 1.0 word-combining grid |
| `components/DragAndDrop/*` (`DragContainer`, `DropContainer`, `DeleteContainer`, `EditModal`, `accessibilityPlugin`) | 1.0 drag system, incl. keyboard-accessible dragging |
| `components/Tray/` | 1.0 slide-up word tray |
| `components/Dictionary/`, `VocabList/`, `Passage/`, `FreeForm/`, `Submission.js` | 1.0 assignment-type screens |
| `components/WordInfo/` + `components/PartOfSpeech/*` | 1.0 word detail panel (replaced by the left panel in `ConstructSentence`) |
| `components/SearchFilter/*`, `Pagination/`, `TabList/`, `TwoColumnList/`, `AssignmentTabs/` | 1.0 list chrome |
| `utils/dndUtils.js`, `utils/searchFilterUtils.js`, `utils/arrUtils.js`, `utils/stringUtils.js` | helpers for the above |

`MainContainer` still *imports* `Tray` and `PhraseBuilder`, but both are gated on state that
nothing in the 2.0 flow ever sets: `tray.render` stays `false` (only
`Assignment/index.js` touches it, and only to set it `false`), and `combinedWords.combinedWordsList`
initializes to the string `""` while the render guard requires
`typeof combinedWords === "object"` with keys — only the legacy `DragContainer` ever
dispatches `UPDATE_COMBINED_WORDS`. So neither renders in practice.

`components/DataList/DragList.jsx` is the one live-ish bridge: `DataList/index.js` chooses
between `List.jsx` and `DragList.jsx`, and `DragList` pulls in the legacy `DragContainer`.
Directions uses `DataList` with a plain object, which takes the `List` path, so the legacy
container is imported but not exercised.

**Lint.** The legacy paths above (all of `components/` in that table) sit under an `overrides` block
in `package.json`'s `eslintConfig` with the 14 `jsx-a11y` rules turned `off`. They are out of scope
for the accessibility work and do not render, so this excludes dead code and does not loosen a live
check. Everything else, including `ConstructSentence.jsx`, has those rules at `error`. If you
revive a legacy component, remove its override and fix it first. Note that `MainContainer` imports
`Tray` and `PhraseBuilder` (and `DataList/DragList` imports `DragContainer`), so they are reached by
the import graph although gated off at render time; the override covers them for that reason.

Deleting the legacy tree is a real cleanup opportunity — roughly 1,800 of the app's ~10,300
source lines — but it also removes the only keyboard-accessible dragging implementation
(`accessibilityPlugin.js`), which the 2.0 builder has not replaced.

---

## 10. Gotchas and known rough edges

1. **No persistence.** Sentences live in Redux and die on unmount or refresh. Nothing is
   submitted to the backend from the student app; the only outputs are the clipboard and
   the exported JSON file.
2. **No authentication.** Access control is the `c`/`s`/`a` consistency check in
   `Assignment/index.js`. Anyone with a valid id triple can open an assignment.
3. **`SESSION_EXPIRED` is dead wiring.** The type, reducer case, and the `<Redirect>` in
   `Assignment/index.js` all exist; no action ever dispatches it.
4. **The clear sentinel.** `updateSentence(idx, [""], idx)` means "clear", not "insert an
   empty word". Any new consumer of `state.assignment.sentence` needs `posHasWords`-style
   guards.
5. **Unguarded translation races.** `getExamples` has a sequence guard; `getTranslation`
   does not.
6. **No debounce on live feedback** — one DeepL + one Claude call per committed edit or drop.
   This is why a clause under composition is held in `staged` rather than `clauses` (§7):
   composing fires nothing, and the sentence changes once, when the clause is placed.
7. **`window.matchMedia` is read at render, not subscribed** in `Assignments.jsx` and
   `AssignmentCards`, so responsive switching lags a resize.
8. **Positions without a `mapping` vanish from exports** (§7).
9. **Commented-out code is load-bearing context, not noise** — `Assignments.jsx` keeps its
   whole previous `getAllAssignments` implementation, and `Assignment/index.js` keeps the
   old stepper. Read before deleting.
10. **`mockData.js` is unused despite its header comment** claiming `getActions.js` injects
    it in development. No import exists. Its shapes were transcribed into the mock backend at
    `apps/admin/mock-backend/`, which serves them over HTTP on `:3002` — that is the supported
    way to run offline. Start it with `cd ../admin && npm run mock-backend`.
11. **Right-click is suppressed outside development** (`MainContainer.componentDidMount`
    adds a `contextmenu` preventDefault when `NODE_ENV !== "development"`).
12. **`react-bootstrap`, `muuri`, `body-scroll-lock`, `web-animations-js`,
    `smoothscroll-polyfill`, `fuse.js`** are dependencies of the legacy tree only.
13. **`uuid` has no default export.** Since v7 it is named-only; every import here is
    `import { v4 as uuid } from "uuid"`, which keeps the bare `uuid()` call sites working.
14. **SCSS `url()` paths are resolved against the partial that declares them**, not against
    `main.scss`. Under react-scripts 5 the paths in `styles/components/` must be
    `../../assets/…`; the older loader resolved from the entry file and masked the error.
15. **Sass intercepts `min()` and `max()`** as its own functions, and they cannot mix units —
    `max-width: min(34rem, 100%)` fails to compile. Restructure, or interpolate the CSS.
16. **Bad recycle settings fail silently to "off"** (§6). A count of `51` or an order of
    `"random"` shows the whole basket with no error anywhere. The rule has three copies (here,
    admin's `recycleUtils.js`, `mock-backend/server.js`); change all three, and the
    `R10_CASES` table each one's tests copy, together.
17. **Recycle paging is component state and resets on unmount or refresh**, like everything
    else here (§7). A shuffled basket gets a new order on every visit, by design.

---

## 11. Accessibility and browser support

The 1.0 code invested heavily here — roving `tabIndex` and arrow-key navigation in
`AssignmentTabs`, an ARIA tab/tabpanel pattern, and a full keyboard drag-and-drop plugin.
Most of that is in the legacy tree now.

What the live 2.0 screens carry: a "Skip to main content" link in the Navbar, focus moved to
`#main-root` and `document.title` updated on every page mount (`components/PageTemplate`),
`aria-label`s on position slots that announce index, description and current contents, and
`aria-label`s on chip-remove buttons. The builder is fully keyboard-operable (§7, "Keyboard
model"): drag-and-drop remains for the pointer, and every operation has a button path with a
named focus successor and a live-region announcement.

**Target and gates.** The target is WCAG 2.1 AA (spec `docs/specs/title-ii-ada/`). Three gates
hold it:

- **axe.** `e2e/tests/student/a11y/axe.spec.ts` runs axe (tags `wcag2a`, `wcag2aa`, `wcag21a`,
  `wcag21aa`, no rule disabled) on every state in `e2e/a11y/inventory.ts`, at 1280 and 320 px.
  `e2e/a11y/pending.ts` is the baseline of rules a state still fails. It only shrinks, and a
  new failure is fixed, never added. No `student/` key is left in it.
- **Lint.** `eslintConfig.rules` in `package.json` sets 14 `jsx-a11y` rules to `error`
  (click-events-have-key-events, no-static-element-interactions, interactive-supports-focus,
  label-has-associated-control, alt-text and so on; the full list is in the spec's design.md
  "Lint rules"). Lint runs with `--max-warnings 0`, and CRA 5 turns warnings into build errors under
  `CI=true`. The §9 legacy paths are overridden `off` (see §9). Never add an `eslint-disable`.
  One rule carries an option (D-24): `no-noninteractive-tabindex` allows `tags: ["aside"]`, because
  the builder's two scrollable side panels (Word Info, Sentence Log) need `tabIndex="0"` to be
  keyboard reachable (axe `scrollable-region-focusable`). In `ConstructSentence.jsx`, elements that
  only take pointer drops or catch a bubbling Escape (`.cs__slot`, the staged and locked clause
  spans, `.cs__action-bar`, `.cs__layout`, `.cs__position-slot`) are `role="presentation"`: their
  keyboard paths are the Place and Move buttons. Each position's label (`Position N: …`) sits on
  the `.cs__position` wrapper as `role="group"`, which also holds its Place button.
- **Behaviour specs.** In `e2e/tests/student/a11y/`: keyboard-builder and keyboard-clauses
  (keyboard equals pointer), focus, focus-builder and focus-token-edit (focus successors),
  announce (live regions), lang, structure, states, pages, and visual (320 px reflow, text spacing
  and 200% text).

Run them all with `npm run test:e2e -- -g a11y` from the repo root (or `agent-verify e2e`, which
also runs the contract check). One project: `npm run test:e2e -- --project=student -g a11y`.
Colour contrast is also pinned by `src/utils/contrast.test.js` (Jest).

Unsupported browsers are blocked at `src/index.js` with an override link.

---

## 12. Build and deploy

`npm run build` emits a CRA production bundle into `build/` (gitignored) including a service
worker and precache manifest. The root `bitbucket-pipelines.yml` does not build anything itself — it
triggers a pipeline in the companion `gc-student-built-files` repository, which performs the
actual build and publish. The student app is served from the site root (no `homepage` field,
unlike `gc-admin`'s `/admin`).

`npm test` starts the CRA/Jest watcher. Jest tests live beside the code (`*.test.js`, e.g.
`utils/exportUtils.test.js`); `npm run test:ci` is the single-pass form. Browser tests are in `e2e/`.

The app is on **react-scripts 5** (webpack 5). Two consequences beyond the gotchas above: the
build no longer splits a vendor chunk, emitting a single `main.*.js`; and the dev overlay
surfaces unhandled promise rejections, which is what exposed the missing `.catch()` handlers
on the backend thunks in `actions/HTTP-requests/getActions.js`.

For local development the backend is the mock backend that ships inside **apps/admin** —
`cd ../admin && npm run mock-backend` serves the whole API surface on `:3002` (see
`apps/admin/mock-backend/README.md` for the route table). Both apps' `.env.example` already
point `REACT_APP_BASE_API_DEV` at that port, so no configuration is needed.

The Rule Engine's venv, Python and run instructions are in
[`services/rule-engine/README.md`](../../services/rule-engine/README.md).
