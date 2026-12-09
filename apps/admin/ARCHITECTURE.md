# gc-admin — Architecture & Developer Guide

The instructor-facing half of **Grammar Cruncher**, a University of Florida German-language
learning tool. Instructors build a grammatical dictionary of German words, group those words
into vocabulary lists, and publish assignments that students complete in `gc-student`.

- **Stack:** Create React App 3.0.1 · React 16.8 (class components) · Redux + redux-thunk · axios · SCSS · react-styleguidist
- **Companion apps:** `apps/student` (student app) · `services/rule-engine/` (FastAPI German NLP service)
- **Entry point:** `src/index.js` → `src/routes/index.js`
- **Size:** ~17,300 lines of JS/JSX — roughly twice the student app

**Program context.** Grammar Cruncher (GC) is one half of **TDP — True Digital Poesis**. The
other half is the **Event Cruncher Stylus (ECS)**, a separate application outside this
repository. The two are intended to be used in tandem eventually; today they remain
independent. The seam in this app is the `mapping` field on assignment positions (§6),
added in commit `99df45e` *"implement mapping for ECS"*.

---

## 1. Running it

```bash
npm ci                           # at the repo root (npm workspaces), then from apps/admin:
cp .env.example .env             # .env is not committed
npm start                        # http://localhost:3000/admin

# The backend. Without it every list in the app is empty:
npm run mock-backend             # :3002 — lives in this repo, see mock-backend/README.md

# Optional — the component styleguide:
npx react-styleguidist server    # docs from src/components/*/*.md

# Optional but needed for dictionary autofill and bulk import: the Rule Engine,
# see ../../services/rule-engine/README.md
```

`NODE_OPTIONS=--openssl-legacy-provider` is baked into every npm script (webpack 4 under CRA 3
cannot start on modern Node without it), and `node-sass` is a package alias for `sass`.

**Every route is under `/admin`.** `package.json` sets
`homepage: "https://grammarcruncher.languages.ufl.edu/admin/"`, so the app is served from a
subpath in production, and `routes/index.js` hard-codes `/admin` prefixes to match. Opening
`http://localhost:3000/` shows the NotFound page — go to `/admin`.

The app needs the **Grammar Cruncher backend API** (external, not in this repo) for all of
its data. Without it, every list is empty. For local work, **`mock-backend/` in this repo** is
a zero-dependency stand-in that serves the whole API surface on `:3002` — the port
`REACT_APP_BASE_API_DEV` already points at — and persists writes, so content authored here
shows up in the student app. It serves `gc-student` too. Start it with `npm run mock-backend`
(`npm run mock-backend:reset` to reseed); see `mock-backend/README.md` for the route table.

### Environment variables (`.env`, copied from the committed `.env.example`)

| Variable | Purpose |
|---|---|
| `REACT_APP_BASE_API_DEV` / `REACT_APP_BASE_API_PROD` | Backend API host, chosen by environment |
| `REACT_APP_DEV_VERSION` / `REACT_APP_VERSION` | API version segment (`v1.1` dev, `v1.2` prod) |
| `REACT_APP_HASH_DEV` | Auth-ish query string appended to every dev API call |
| `REACT_APP_DEV_HARDSET` | `"true"` forces the dev API even in a production build |
| `REACT_APP_RULE_ENGINE_URL` | Rule Engine base URL (default `http://localhost:8000`) |
| `REACT_APP_STUDENT_URL` | Student app origin, used by the assignment **Preview** action |
| `REACT_APP_RECYCLE_VOCAB` | Vocab Recycle in the assignment wizard (§7). Leave it unset: see below |

`REACT_APP_RECYCLE_VOCAB` is read by `recycleAvailable()` in `utils/recycleUtils.js`. `"true"`
or `"false"` wins outright. Unset or empty, Recycle is on exactly when the build talks to the
dev API — `NODE_ENV === "development"` or `REACT_APP_DEV_HARDSET === "true"`, the same test
`apiParser` uses to pick the host — so the dev stack (which writes to the mock, which stores the
fields) shows it, and every production build hides it. Keep it that way until the real backend
stores the five fields; then set `"true"` in the production build. Turned on early, the setting
either vanishes on the next edit or the save fails, depending on the backend.

---

## 2. Where it sits

```
   ┌──────────────────────┐                    ┌──────────────────────┐
   │  gc-admin (3000)     │  ── preview ─────▶ │  gc-student (3001)   │
   │  THIS APP            │                    │                      │
   └───┬──────────────┬───┘                    └───────────┬──────────┘
       │ CRUD         │ word lookup                        │ reads
       ▼              ▼                                    ▼
 ┌───────────────┐  ┌──────────────────────┐       ┌───────────────┐
 │ GC backend    │  │  Rule Engine (8000)  │       │ GC backend    │
 │ API           │  │  spaCy + paradigms   │       │ API           │
 └───────────────┘  └──────────────────────┘       └───────────────┘
```

Admin is the **only writer** in the system. The student app never POSTs, PUTs, or DELETEs —
everything a student sees was authored here.

Two HTTP surfaces, kept separate in code:

- **Backend API** — all content CRUD, always through `apiParser()` in `src/utils/httpUtils.js`.
- **Rule Engine** — German analysis used to prefill and bulk-import words, called with bare
  axios against `REACT_APP_RULE_ENGINE_URL`. Optional: the app degrades to manual entry when
  it is down.

---

## 3. Bootstrap

`src/index.js`:

1. Registers FontAwesome icons and imports `react-dates/initialize` — **required** before any
   `react-dates` component renders; it is imported here and nowhere else.
2. Imports `./styles/main.scss`, the single SCSS entry point.
3. Builds the store with `utils/configureStore.js` (thunk + devtools; the student app inlines
   the same thing in `store.js`).
4. Renders a Bowser browser check (Chrome ≥57, Safari ≥10.1, Firefox ≥52, Opera ≥44, Edge ≥16)
   with `pages/error/BrowserNotSupported.jsx` and a "continue anyway" override, then `<Routes/>`.

### Layout

`layout/MainLayout.jsx` wraps every real page:

```
#main-root (tabIndex="-1")
├── <Navbar/>          side navigation, driven by routes/globalRoutes.js
├── <Header/>          <h1> page title + optional primary action button
├── <MainContainer/>   page content
└── <Footer/>
```

`Header` renders entirely from Redux (`state.header.pageTitle`, `state.header.primaryBtn`).
Pages never render their own `<h1>` or "Add …" button — they declare them by passing `title`
and `primaryBTN` to `components/PageTemplate`, which dispatches them on mount and clears them
on unmount. `PageTemplate` also renders the global `<Alert/>` and sets `document.title`.

### Routes

`routes/index.js` is one `<Switch>` of section-level `<Route path render>` blocks, each
returning a `<React.Fragment>` of `exact` `RouteContainer`s. `RouteContainer` composes
`layout` around `component`.

| Section | Routes |
|---|---|
| Dashboard | `/admin` |
| Dictionary | `/admin/dictionary`, `/add`, `/bulk`, `/edit/:spelling`, `/view/:spelling` |
| Vocab lists | `/admin/vocablist`, `/add`, `/config`, `/edit` |
| Assignments | `/admin/assignments`, `/add`, `/edit` |
| Courses | `/admin/courses`, `/add`, `/edit/:id` |
| Modules | `/admin/modules`, `/add`, `/edit/:id` |
| Sections | `/admin/sections`, `/add`, `/edit/:id` |
| Fallback | `NotFound` with `NoLayout` |

Note the asymmetry: dictionary edit/view carry the word in the URL (`:spelling`), but vocab
list and assignment edit do **not** — they read the row the user clicked out of Redux. Deep
linking to `/admin/assignments/edit` therefore lands on an empty form, and several pages
guard against that by redirecting when their form state is empty. `ViewWord` additionally
depends on `location.state.spelling` being passed by the link, and redirects if it is missing.

---

## 4. Redux state atlas

`reducers/index.js` combines twelve slices. Unlike the student app, essentially all of them
are live.

| Slice | Reducer | Holds |
|---|---|---|
| `get` | `HTTP-requests/getReducer.js` | Everything fetched: `allWords`, `allVocab`, `allAssignments`, `allCourses`, `specificWord`, `specificAssignment`, `stats` |
| `dictionaryForm` | `forms/dictionaryReducer.js` | The word being authored — 960 lines, one sub-object per part of speech |
| `assignmentsForm` | `forms/assignmentsReducer.js` | The assignment wizard's five steps |
| `vocabListForm` | `forms/vocabListReducer.js` | List metadata, course/module assignment, and the three word lists |
| `coursesForm` / `modulesForm` / `sectionsForm` | `forms/*Reducer.js` | Small single-field forms |
| `searchFilter` | `components/searchFilterReducer.js` | 492 lines of list filtering — see §7 |
| `dictionaryModal` | `components/dictionaryModalReducer.js` | The word-picker modal's search and selection |
| `alert` | `components/alertReducer.js` | The single global success/warning/error banner |
| `header` | `components/headerReducer.js` | `pageTitle`, `primaryBtn` |
| `menuBTN` | `components/menuBTNReducer.js` | Mobile menu open/closed |

Action types live in `actions/types.js` (246 lines) as namespaced objects that consumers
destructure. `actions/` and `reducers/` are parallel trees: `components/`, `forms/`,
`HTTP-requests/`.

### The options/selection idiom

The dictionary reducer is the app's largest file, and it is repetitive by design. Every
grammatical attribute is stored as a **pair**: an `xOptions` array of the legal values and an
`xSelection` array holding what the user picked.

```js
noun: {
  genderOptions:   ["Feminine", "Masculine", "Neuter"],
  genderSelection: [],                 // e.g. ["Feminine"]
  weakOptions:     ["Is a weak noun"],
  weakSelection:   [],                 // empty = false, non-empty = true
  singular: { nominative: "", dative: "", genitive: "", accusative: "" },
  plural:   { nominative: "", dative: "", genitive: "", accusative: "" },
}
```

Selections are **always arrays**, even for single-select radios, and checkboxes encode
booleans as array length. This is why write payloads are full of
`!word.posInfo.weakSelection.length ? 0 : 1` and `selection[0].toLowerCase()`. The options
arrays double as the source for rendering the radio groups, so adding a grammatical value
means adding it to `xOptions` in the reducer, not to the form component.

---

## 5. The data layer

### `utils/httpUtils.js`

`apiParser(resource, { param2, param3, devParam })` builds every backend URL:

- **dev:** `{BASE_API_DEV}/{DEV_VERSION}/{resource}/{param2}/{param3}?{HASH_DEV}`
- **prod:** `{BASE_API_PROD}/{VERSION}/{resource}/{param2}/{param3}`

The dev branch always appends `REACT_APP_HASH_DEV`. If the endpoint already has a query
string, pass `devParam: "&"` — `getSpecificWord` and both bulk-import paths do this. Forget
it and the dev URL gets two `?` and fails.

`HTTP200Checker(status)` tests the first digit; `submissionMSG(action, name, data)` builds a
standard alert message from an axios response.

### Write conventions

`postActions.js`, `putActions.js`, and `deleteActions.js` all follow the same four-beat
pattern, and new writes should match it:

```js
request
  .then(data => dispatch({ type: UPDATE_ALERT, payload: { message, type, status, statusText } }))
  .then(() => dispatch(getAllWords()))                       // refetch the list
  .then(() => dispatch(updateDictionarySubmissionStatus(true)));  // flip the form's flag
```

1. Fire the request.
2. Dispatch `UPDATE_ALERT` — success or failure, with the message that tells the user to mail
   `webmaster@ufl.edu` and the HTTP status when it fails.
3. Refetch the affected collection, so the list the user returns to is fresh.
4. Set the form's `submitted` flag, which is what the form component watches to `<Redirect>`.

There is **no optimistic updating and no error boundary** — a rejected promise silently skips
the whole chain, leaving the form stuck with `submitted: false`.

### Endpoints

| Resource | Verbs | Notes |
|---|---|---|
| `word/{pos}` | POST | Create — POS is part of the path |
| `word/{originalPos}/{id}` | PUT | Edit — the *old* POS is in the URL, the new one in the body, so a word can be re-typed |
| `word/{pos}/{id}` | DELETE | One entry, not one spelling |
| `word/spelling?spelling=` | GET | Returns POS-keyed buckets, see §6 |
| `word` | GET | The whole dictionary |
| `vocab`, `assignment-admin`, `course`, `module`, `section` | GET/POST/PUT/DELETE | Standard CRUD |
| `stats` | GET | Dashboard counters |

---

## 6. Domain model

### Words

A **spelling is not a word**. The backend stores entries per part of speech, and
`GET word/spelling?spelling=X` returns buckets:

```js
{ noun: [ {...} ], verb: [], modifier: [ {...} ], article: [], preposition: [], pronoun: [] }
```

One spelling can have several entries in one bucket (e.g. a noun in different cases), which
is why `pages/dictionary/ViewWord.jsx` renders each bucket as a section with an entry count
and offers per-entry deletion.

The six parts of speech and the fields each one adds beyond the shared
`spelling` / `definition` / `link[]`:

| POS | Fields |
|---|---|
| **Article** | case, number, gender, person, proximity (near/far), interrogative, definite, negative |
| **Pronoun** | gender, number, case, person, reflexive |
| **Noun** | gender, weak, and the eight declension slots (4 cases × singular/plural) |
| **Verb** | auxiliary flag, present and simple-past forms for all six persons, perfect helper + participle |
| **Preposition** | governed case (Dative / Accusative / Two Way / Genitive) |
| **Modifier** | type — Time / Manner / Space (`tmp` in the payload); no Reason type — see §11 |

`forms/dictionary/` holds the authoring form for each; `components/PartOfSpeech/` holds the
read-only display for each, reused by `ViewWord` and by the word-picker modal's `WordView`.

### Vocab lists

```js
{ id, name, module: [{ id, name, courseid }], nounlist: [], verblist: [], modifierlist: [] }
```

Three buckets — and only three, which is the crucial mapping: the student app's baskets are
**Wer? / Was? / Modifiers**, so *articles, prepositions and pronouns all land in
`modifierlist`* (commit `ce0b6a2`, "route all POS to modifier basket"). `modifierlist` entries
therefore carry a `pos` field to remember what they really were; noun and verb entries only
need `posid`.

### Assignments

```js
{
  name, moduleid, sectionid,
  grade: "practice" | "assessment",
  type: "passage" | "vocab list" | "free form",
  published: 0 | 1,
  start, due,                    // ms epoch, or null
  vocabid,                       // for type "vocab list"
  passage,                       // for "passage" / "free form"
  directions,
  position: [ { description, punctuation, mapping } ],
  // Vocab Recycle — only while recycleAvailable() (§1); otherwise none of these keys is sent.
  recycle: 0 | 1,
  recycleorder: "list" | "shuffle" | null,
  recyclenoun, recycleverb, recyclemodifier,   // 1–50, or null = show that basket whole
}
```

The recycle fields are the per-basket page sizes for the student's **Wer? / Was? / Modifiers**
baskets. Anything short of a complete, valid setting is sent, and read back, as the off form
(`recycle: 0`, four `null`s); `normalizeRecycle()` is the rule, shared with the student app and
the mock backend (see the student `ARCHITECTURE.md` §6). A non-`vocab list` assignment, or an
unchecked box, always saves the off form. **While the flag is off the request body is exactly
what it was before Recycle existed** — `recycleBodyFields()` returns `{}` — and the mock keeps
an assignment's stored settings when a PUT carries none of the five keys, so a flag-off save
does not switch Recycle off.

**Positions** are the sentence slots the student fills. `reducers/forms/assignmentsReducer.js`
seeds six 5W1H defaults:

```js
Wer? (Who?) → WHO      Was? (What?) → WHAT     Wann? (When?) → WHEN
Wo? (Where?) → WHERE   Wie? (How?) → HOW       Warum? (Why?) → WHY
```

Adding a position reuses the next default until all six are used, then appends a blank one
with `mapping: ""`. In the submitted payload, `description` comes from the form's `helpText`
and `punctuation` from `selectedOption` (`none` / `period` / `comma`).

**`mapping` is the ECS field.** The student app groups the finished sentence by it when
exporting, and a position whose mapping is blank is silently dropped from that export — so a
blank mapping here becomes missing student work downstream. Worth validating if ECS
integration moves forward.

### Courses, modules, sections

`course → module[]` and `course → section[]`. Assignments attach to one module and one
section; vocab lists attach to any number of course+module pairs. The forms for all three are
single-field and share the same shape (`forms/courses`, `forms/modules`, `forms/sections`).

---

## 7. Screen by screen

### Dashboard (`/admin`)

Three counters from `GET stats` — words in the dictionary, unpublished assignments, delayed
publishes — plus quick links to the three "add" flows.

### Dictionary

- **List** (`/admin/dictionary`) — `SearchFilter` + `Pagination` over every word. Typing an
  exact match redirects straight to that word's view page.
- **View** (`/view/:spelling`) — every entry for the spelling, grouped by POS, each rendered
  by its `PartOfSpeech` component with edit and delete affordances. Deletion goes through
  `ModalDialog` for confirmation.
- **Add / Edit** (`/add`, `/edit/:spelling`) — `forms/dictionary/index.js`, a **two-step**
  wizard: `Shared.jsx` (spelling, definition, definition links, POS radio) then the POS-specific
  form chosen by `POSSelection[0]`. On submit, `submitWord` builds a POS-specific payload and
  either POSTs to `word/{pos}` or PUTs to `word/{originalPos}/{id}` with the new POS in the
  body. Edit redirects back to the word's view page; add returns to the list.
- **Bulk add** (`/bulk`) — see §8.

### Vocab lists

`AddVocabList.jsx` is a **three-stage** flow with an unusual property: the list is created
before its words are chosen.

```
step 0  ConfigList     name + course/module assignments   ── POST vocab ──▶ list now exists
step 1  Intermediary   "Vocab list has been created!"     (confirmation screen)
step 2  VocabList      pick words into three tabs         ── PUT vocab ───▶ list populated
```

Because step 0 already wrote to the server, **abandoning the flow at step 1 or 2 leaves an
empty list behind**. `EditVocabList` re-enters at step 2 for an existing list.

Word picking uses `DictionaryModal` — a `react-modal` containing `DictionaryView` (search +
filter over the whole dictionary) and `WordView` (the entry detail, with the button that adds
it to the list). `TabList` switches between the noun, verb and modifier tables; each is a
`DataTable` with independent sort state.

The list editor also has its own **Bulk Add** (§8), separate from the dictionary's.

### Assignments

`forms/assignments/index.js` is a **five-step** wizard:

```
0  GeneralInfo   name, course → module → section, type, grade
1  Directions    the prose the student reads
2  Type          Passage | Vocab | FreeForm, chosen by assignment type
3  Positions     the sentence slots, via PositionCard
4  Publish       publish checkbox + start/due dates (react-dates)
```

Guards inside `renderStep()` bounce the user back with a warning alert: step 1 requires
course + module + section, and step 3 requires a selected vocab list when the type is
`vocab list` (plus the Recycle check below). `published` is submitted as `publish.length` — the checkbox is stored as an
array, so its length is the 0/1 the API expects.

**Recycle Vocab** (only while `recycleAvailable()`, §1). For `vocab list` assignments,
`Vocab.jsx` (step 2's vocab-list picker, headed "Step 3 of 5") renders a block below the
`DataTable`: a **Recycle Vocab** checkbox and, once checked, three count fields — **Wer?
(nouns)**, **Was? (verbs)**, **Modifiers**, each prefilled `8`, hint "Leave blank to show the
whole basket" — and an **Order** radio, *From the vocab list* or *Shuffled*. It isn't rendered
while `VocabPreview` is showing. The reducer keys follow the options/selection idiom:

```js
recycle: [],                                   // checkbox: on = ["on"], so a boolean by length
recycleOrders: ["list", "shuffle"],            // the options
recycleOrderSelection: ["list"],
recycleCounts: { noun: "8", verb: "8", modifier: "8" },   // raw input strings; "" = show all
```

All but `recycleOrders` are reset in `RESET_ASSIGNMENT_FORM` and replaced in
`UPDATE_ASSIGNMENT_FORM`, or one assignment's settings would carry into the next.
`CheckboxInput` and `RadioInput` render each option's value as its label, so `Vocab.jsx` maps
the labels to and from `list` / `shuffle`.

The count fields are **text inputs, not `type="number"`**, on purpose: `FormContainer` calls
`form.reportValidity()` before it lets a step advance, and a number input's own `min`/`max`
would block the step with the browser's tooltip instead of the app's alert. As text, every bad
value reaches the step-3 guard, right after the vocab-list check:
`recycleCountError()` rejects a count that isn't blank or a whole number from 1 to 50, or all
three blank, with a warning alert naming the field and the range, and bounces back to step 2 —
the same way as "Please select a vocab list." On submit, `handleSubmit` spreads
`recycleBodyFields(…)` into the body (§6). `EditAssignment.jsx` spreads
`recycleFormFromAssignment(assignment)` into the form payload, so invalid or missing saved
settings open unchecked with the defaults; that is harmless with the flag off.

The list page (`/admin/assignments`) adds a **Preview** row action that opens
`{REACT_APP_STUDENT_URL}/assignment?c=…&s=…&a=…` in a new tab — the student app's real
rendering of the assignment, which is the only way to see what you built.

### Courses / Modules / Sections

Straightforward list + add + edit, sharing `DataTable`, `SearchFilter`, `Pagination` and
`ModalDialog` with the rest of the app.

---

## 8. Rule Engine integration

Three features depend on the Rule Engine, all added in the 2.0 work
(`8e7b717`, `7ac1cba`):

**1. Word lookup in the authoring form** (`forms/dictionary/Shared.jsx`).
A "look up" control fires `/word-info` and `/paradigm` in parallel via `Promise.allSettled`,
storing the result in `dictionaryForm.shared.wordLookup`. The POS forms read it to prefill
gender, declension and conjugation fields. `/paradigm` failing is tolerated; `/word-info`
failing shows *"Rule Engine unavailable — start the server and try again."*

**2. Bulk dictionary import** (`pages/dictionary/BulkAddWords.jsx`).
Paste spellings one per line → each is analyzed in parallel → a table shows the detected POS
with a dropdown to override it → import posts them one at a time.

- `SPACY_TO_POS` collapses spaCy's tags into the app's three importable buckets: Noun and
  Proper Noun → **Noun**; Verb and Auxiliary Verb → **Verb**; Adjective, Adverb and
  Preposition → **Modifier**. Anything else must be entered by hand.
- A **leading preposition wins** the token selection, so *in der Bibliothek* is imported as a
  Modifier rather than being classified by its head noun.
- Each word is checked against `word/spelling?spelling=` first and marked "Already in
  dictionary" rather than duplicated.
- **Imported entries are deliberately thin**: `definition: ""`, an empty link, nouns default
  to `gender: "Neuter"` when the paradigm lookup found nothing, and modifiers default to
  `tmp: "Manner"`. Bulk import gets words into a list quickly; someone still has to edit them
  for correctness.

**3. Bulk add to a vocab list** (`forms/vocabList/VocabList.jsx`).
Despite the similar name this does **not** call the Rule Engine — it looks each spelling up in
the existing dictionary and routes the entry into the right bucket: `noun` → nounlist,
`verb` → verblist, and modifier/article/preposition/pronoun → modifierlist. It tracks added
ids in local `Set`s while it loops, because Redux batching would otherwise let duplicates
through, and reports per-word `added` / `already in list` / `not found in dictionary` /
`error`.

---

## 9. The shared component library

`src/components/` is a genuine design system, and this is where the app's reuse lives. Before
building UI, check whether one of these already does it:

| Component | Role |
|---|---|
| `PageTemplate` | Wraps every page: title, primary button, global alert, focus and `document.title` (22 importers) |
| `FormContainer` | `<form>` plus Back/Next/Submit. Multi-step forms use `form.reportValidity()` between steps, so HTML5 `required` is the validation layer |
| `DataTable` | The workhorse table: sorting, row select, and edit/delete/preview/config actions via an `addOns` array; announces horizontal scrollability with a roving `tabIndex` |
| `SearchFilter` | Fuzzy search (fuse.js) plus alphabetical, POS, course/module/section, date, grade and published filters, with removable `AppliedFilters` chips |
| `Pagination`, `TabList`, `ModalDialog`, `DictionaryModal`, `ModalPreview`, `VocabPreview`, `PositionCard` | Composite widgets |
| `AutoComplete`, `SingleInput`, `Textarea`, `RadioInput`, `CheckboxInput`, `Dropdown`, `DatePicker` | Form primitives (`DatePicker` wraps react-dates) |
| `Navbar`, `NavItem`, `Header`, `Footer`, `MainContainer`, `Alert` | App chrome |

Each component is a directory with `index.js` (the default export) plus `.jsx` subviews where
it needs them. **22 of them ship a styleguidist `.md` doc** with live examples;
`styleguide.config.js` sets `ignore: ["**/*.jsx"]` so only the `index.js` entry points appear.
Run `npx react-styleguidist server` to browse them — it is the fastest way to learn the props
of `DataTable` or `SearchFilter`.

`CheckboxInput` is the one orphan: documented, styled, and imported by nothing.

---

## 10. Styling

SCSS partials under `src/styles/`, imported by `main.scss` in order: `abstracts/variables`
(colors, spacing) → `base/*` (reset, typography, grid, buttons, forms, utilities like `mb-25`,
`flex`, `bold--md`, `col-4--desktop`) → `components/*` → `pages/*`. All classes are global and
BEM-ish (`datatable__cell`, `form-container__btn--right`, `alert--warning`). The grid classes
(`col-N--desktop|tablet|mobile`) are the app's layout system and are used directly in JSX.

---

## 11. Gotchas

1. **No authentication.** There is no login screen and no auth code anywhere. Anyone who can
   reach `/admin` can create, edit and delete content. Access control is entirely a
   deployment concern.
2. **Everything is `/admin`-prefixed** — both in `routes/index.js` and in `homepage`. Changing
   one without the other breaks the build's asset paths or the routes.
3. **The `devParam: "&"` trap** when an endpoint already carries a query string (§5).
4. **Selections are arrays.** `genderSelection[0]`, `weakSelection.length`, `publish.length` —
   any new field must follow the same idiom or the payload builders in `postActions.js` will
   not know how to read it.
5. **Vocab lists are created before they're filled**, so abandoned flows leave empty lists
   (§7).
6. **Word edits need the original POS** — `putActions`/`submitWord` build the URL from
   `originalPOS` and put the new POS in the body. A form that loses `originalPOS` will PUT to
   the wrong path.
7. **A blank position `mapping` silently costs the student their export** (§6).
8. **Bulk-imported words are placeholders**, with empty definitions and guessed gender/type
   (§8).
9. **Failures are alerts, not exceptions.** A rejected request leaves the form's `submitted`
   flag false and no redirect happens; the only signal is the alert banner.
10. **Two different "Bulk Add" features exist** with different sources and different behavior
    (§8) — be specific about which one a bug report means.
11. **`src/mockData.js` is unused.** Its IDs deliberately match the student app's mock data so
    the Preview link lines up, but nothing imports it.
12. **Leftovers in the tree:** a `console.log(assignedTo)` in `AddVocabList.jsx`, a
    `submittied` typo on that file's mapped prop, and `npm run deploy` pointing at a `test.sh`
    that does not exist.
13. **Modifiers have no Reason (causal) type — open, flagged 2026-09-23.** `typeOptions` in
    `reducers/forms/dictionaryReducer.js` is Time / Manner / Space, yet assignments carry a
    `WHY` mapping and TeKaMoLo teaching needs causal phrases (*wegen des Regens*, *aus Spaß*).
    Instructors cannot classify such a word correctly. In the mock seed, `mod9`/`mod10` use
    `"Reason"` (which the edit form cannot show — no radio is checked, and re-saving writes
    whatever is picked), while the demo assignment's `mod17`–`mod20` use `Manner` to stay
    editable. To fix: confirm the real backend accepts `Reason` for `tmp`, add it to
    `typeOptions`, then move `mod17`–`mod20` in `mock-backend/seed.js` to it. The student app
    does not read `tmp`, so it is unaffected.

---

## 12. Accessibility

The target is WCAG 2.1 AA (spec `docs/specs/title-ii-ada/`). What the screens carry: `PageTemplate`
updates `document.title` and moves focus to the page `h1` on every page; backend alerts are spoken
by `components/Alert/AlertAnnouncer` through the body-level live regions in `utils/announcer.js`
(polite for success and warning, assertive for errors; they outlive route remounts, and mounting
only records the current alert); `DataTable` uses real `<caption>`/`scope` markup, exposes
horizontal scrolling to keyboard users with a conditional `tabIndex`, and names every select
checkbox through `aria-labelledby` pointing at its label (ids end in `-label`, and `-m-label`
for the mobile list, so they stay unique per row); `TabList` implements the ARIA tab pattern;
`ModalDialog` and `DictionaryModal` use `react-modal` with `contentLabel` and `setAppElement`.
Every multi-step form focuses its step container on mount. Every page's footer has an
Accessibility link (`NoLayout` included).

**Gates.**

- **axe.** `e2e/tests/admin/a11y/axe.spec.ts` runs axe (tags `wcag2a`, `wcag2aa`, `wcag21a`,
  `wcag21aa`, no rule disabled) on every admin state in `e2e/a11y/inventory.ts`, at 1280 and
  320 px. `e2e/a11y/pending.ts` is the baseline of rules a state still fails. It only shrinks, a
  new failure is fixed and never added, and it is now empty (`PENDING = {}`).
- **Lint.** `eslintConfig.rules` in `package.json` sets 14 `jsx-a11y` rules to `error`
  (click-events-have-key-events, no-static-element-interactions, interactive-supports-focus,
  label-has-associated-control, control-has-associated-label, alt-text and so on; the list is in
  the spec's design.md "Lint rules"). Admin lint gates on errors, so a violation turns CI red.
  There is no legacy override and no rule option. Never add an `eslint-disable`.
- **Behaviour specs**, all in `e2e/tests/admin/a11y/`: focus and focus-steps (focus moves),
  announce and announce-search (live regions), forms, datatable, structure, footer, and visual
  (320 px reflow, text spacing and 200% text).

Run them all with `npm run test:e2e -- -g a11y` from the repo root (or `agent-verify e2e`, which
also runs the contract check). Admin only: `npm run test:e2e -- --project=admin -g a11y`.

**Reflow (R28).** The page never scrolls sideways at 320 px or at 200% text. The layout columns use
`minmax(0, 1fr)` (`base/grid.scss`) so a wide child cannot stretch `.main` or a `.grid` track;
`.datalist` is capped at its container; long words in dashboard cards and bulk-import cells wrap
(`overflow-wrap: anywhere`). A data table may scroll inside its own `overflow-x: auto` container
(`.table-container`), never on the page. Give new tables one, and give new fixed `height`s a
`min-height` instead: text must not be clipped at 200%.

---

## 13. Build and deploy

`npm run build` emits a CRA production bundle into `build/` (gitignored) with a service worker
and precache manifest. The root `bitbucket-pipelines.yml` builds nothing itself — it triggers a
pipeline in the companion `gc-admin-built-files` repository, which performs the real build and
publish to `https://grammarcruncher.languages.ufl.edu/admin/`.

`npm test` starts the CRA/Jest watcher. **There are no test files in the repository.** For a
17,000-line app that is the sole writer to the production database, that is the largest
structural risk in this codebase.
