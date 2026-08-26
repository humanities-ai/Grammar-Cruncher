# gc-student — Architecture & Developer Guide

The student-facing half of **Grammar Cruncher**, a University of Florida German-language
learning tool. Students pick a course and section, open an assignment their instructor
built in `gc-admin`, and construct German sentences by dragging vocabulary words into
labeled sentence positions, with live grammar lookup, translation, and example sentences.

- **Stack:** Create React App 3.0.1 · React 16.8 (class components) · Redux + redux-thunk · axios · SCSS
- **Companion apps:** `gc-admin` (instructor authoring tool) · `rule-engine/` (FastAPI German NLP service, lives in this repo)
- **Entry point:** `src/index.js` → `src/routes/index.js`

**Program context.** Grammar Cruncher (GC) is one half of **TDP — True Digital Poesis**. The
other half is the **Event Cruncher Stylus (ECS)**, a separate application outside this
repository. The two are intended to be used in tandem eventually; today they remain
independent. The only seam between them in this codebase is the export format and one
disabled button — see §7.

---

## 1. Running it

```bash
npm install
npm start          # http://localhost:3001 (PORT is hard-coded in the start script)

# In a second terminal — required for word info, translation and examples:
cd rule-engine
pip install -r requirements.txt      # pulls the de_core_news_md spaCy model wheel
uvicorn main:app --port 8000
```

`NODE_OPTIONS=--openssl-legacy-provider` is baked into every npm script; webpack 4 (CRA 3)
cannot start on modern Node without it. `node-sass` is a package alias for `sass` for the
same compatibility reason.

The app also needs the **Grammar Cruncher backend API** (external, not in this repo) for
courses and assignments. Without it the course dropdown is empty and no assignment loads.

### Environment variables (`.env`, committed)

| Variable | Purpose |
|---|---|
| `REACT_APP_BASE_API_DEV` / `REACT_APP_BASE_API_PROD` | Backend API host, chosen by environment |
| `REACT_APP_DEV_VERSION` / `REACT_APP_VERSION` | API version segment (`v1.1` dev, `v1.2` prod) |
| `REACT_APP_HASH_DEV` | Auth-ish query string appended to every dev API call |
| `REACT_APP_DEV_HARDSET` | `"true"` forces the dev API even in a production build |
| `REACT_APP_RULE_ENGINE_URL` | Rule Engine base URL (default `http://localhost:8000`) |

`rule-engine/.env` separately holds `DEEPL_API_KEY` and `ANTHROPIC_API_KEY`. That file is
listed in `.gitignore` but was committed before the ignore rule landed, so **live keys are
in git history and should be rotated**.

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

666 lines, the heart of the app. Title "Language Set". Three-column CSS grid
(`22rem | 1fr | 22rem`, see `styles/pages/constructSentence.scss`):

```
┌──────────────┬───────────────────────────────────┬──────────────┐
│  Word Info   │  Sentence Building Field          │ Sentence Log │
│              │   [1 WHO][2 WHAT][3 WHO][4 WHEN]  │              │
│  Professorin │   Translation: …                  │  Current: …  │
│  Noun        │   Examples: …                     │  Copied: …   │
│  Case  Nom.  ├───────────────────────────────────┤              │
│  Gender Fem. │  Wer? │ Was? │ Modifiers/&        │              │
│  [declension]│  word buttons (draggable)         │              │
└──────────────┴───────────────────────────────────┴──────────────┘
```

**Loading gate.** `getReducer` initializes `assignment: []`, so the screen treats
`!assignment || Array.isArray(assignment)` as "still loading" and renders a spinner. This
array-vs-object sniff is the app's loading signal — do not "fix" the initial state to `{}`
without updating the check.

**Baskets** (`buildBaskets()`): for `vocab list` assignments, `nounlist` → **Wer?**,
`verblist` → **Was?**, `modifierlist` → **Modifiers/&** (each word tagged with a `category`).
Otherwise the passage string is split on whitespace, `{braced}` tokens and bare punctuation
are dropped, duplicates removed, and everything lands in a single full-width **Words**
basket.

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
               "WHERE": "", "WHEN": "jeden Tag", "HOW": "", "WHY": "" }
  }
  ```

  Slots are grouped by their `mapping`, and multiple slots sharing a mapping are joined with
  a space. **A slot whose `mapping` is missing or not one of the six 5W1H faces is silently
  dropped from the export** — instructors authoring positions in `gc-admin` must set a
  mapping for the work to survive export.

**On ECS.** The export shape is the handoff format for the *Event Cruncher Stylus*, the
companion half of TDP (see the header). Reducing a sentence to six 5W1H faces is what makes
a GC sentence consumable by ECS, which is why `mapping` matters more than it looks and why
`source: "grammar_cruncher"` is stamped on every payload. The **ECS Switch** button in the
action bar is reserved for the eventual live handoff — passing the current sentence to ECS
directly instead of through a downloaded file. It is permanently `disabled`, labeled
"coming in Phase 2.1", and has no implementation behind it; the exported file is the entire
GC↔ECS integration today.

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

Deleting the legacy tree is a real cleanup opportunity — roughly 2,500 of the app's ~9,600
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
6. **No debounce on live feedback** — one DeepL + one Claude call per keystroke-committed
   edit or drop.
7. **`window.matchMedia` is read at render, not subscribed** in `Assignments.jsx` and
   `AssignmentCards`, so responsive switching lags a resize.
8. **Positions without a `mapping` vanish from exports** (§7).
9. **Commented-out code is load-bearing context, not noise** — `Assignments.jsx` keeps its
   whole previous `getAllAssignments` implementation, and `Assignment/index.js` keeps the
   old stepper. Read before deleting.
10. **`mockData.js` is unused despite its header comment** claiming `getActions.js` injects
    it in development. No import exists; wire it up yourself if you want offline dev.
11. **Right-click is suppressed outside development** (`MainContainer.componentDidMount`
    adds a `contextmenu` preventDefault when `NODE_ENV !== "development"`).
12. **`react-bootstrap`, `muuri`, `body-scroll-lock`, `web-animations-js`,
    `smoothscroll-polyfill`, `fuse.js`** are dependencies of the legacy tree only.

---

## 11. Accessibility and browser support

The 1.0 code invested heavily here — roving `tabIndex` and arrow-key navigation in
`AssignmentTabs`, an ARIA tab/tabpanel pattern, and a full keyboard drag-and-drop plugin.
Most of that is in the legacy tree now.

What the live 2.0 screens carry: a "Skip to main content" link in the Navbar, focus moved to
`#main-root` and `document.title` updated on every page mount (`components/PageTemplate`),
`aria-label`s on position slots that announce index, description and current contents, and
`aria-label`s on chip-remove buttons. Native HTML5 drag-and-drop, however, is **not**
keyboard-operable — chip editing is currently the only non-mouse path into a slot, and it
requires a word to already be there. This is the biggest open accessibility gap.

Unsupported browsers are blocked at `src/index.js` with an override link.

---

## 12. Build and deploy

`npm run build` emits a CRA production bundle into `build/` (gitignored) including a service
worker and precache manifest. `bitbucket-pipelines.yml` does not build anything itself — it
triggers a pipeline in the companion `gc-student-built-files` repository, which performs the
actual build and publish. The student app is served from the site root (no `homepage` field,
unlike `gc-admin`'s `/admin`).

`npm test` starts the CRA/Jest watcher. **There are no test files in the repository** — no
`*.test.js`, no `setupTests.js`. Any testing work starts from zero.
