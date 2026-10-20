# GC mock backend

A zero-dependency stand-in for the Grammar Cruncher backend API, so both apps can be
developed without access to the real UF backend.

It lives in `apps/admin` because admin is the only writer in the system — but it serves
**both** apps. `apps/student` reads from it too.

## Running it

```bash
cd apps/admin
npm run mock-backend           # http://localhost:3002
npm run mock-backend:reset     # discard local edits, reseed from seed.js
npm run mock-backend:verify    # contract check against a running server
```

`mock-backend:verify` is the regression guard. It re-implements `apiParser()`, reads both
apps' `.env` files (or the `.env.example` beside each when `.env` is missing or unreadable, with a
`note:` line), calls all 13 endpoints the apps actually use, and asserts the
response shape each consumer depends on — so a changed URL, `.env` value or payload shape
fails loudly instead of showing up as an empty list in the UI. It skips the student half
gracefully if `apps/student` has neither file, exits 1 if admin has neither, if an `.env.example`
exists but cannot be read (either app), or if a needed `REACT_APP_*`
value is missing, and prints `<REACT_APP_HASH_DEV>` rather than the hash.

No `npm install` needed for this — it uses only Node's standard library. Requires Node 14+.

It binds to **`127.0.0.1` only**. This fixture has no authentication and neither do the apps
it backs, so it should not be reachable off-box. Pass `--host 0.0.0.0` if you deliberately
need that (e.g. serving a VM's browser from elsewhere), and understand what you are opening.

If you develop on a remote/headless box, forward the port to your machine over SSH instead —
`ssh -L 3002:127.0.0.1:3002 …`. Use `127.0.0.1` rather than `localhost` as the forward
destination: `localhost` may resolve to `::1` on the remote side, where nothing is listening.

Both apps already ship `REACT_APP_BASE_API_DEV = "http://localhost:3002"` in their
`.env.example`, so once each is copied to `.env` **nothing needs configuring**. Start this,
then start either app (from the repo root, or just run `scripts/dev.sh start`):

```bash
cd apps/admin   && npm run mock-backend    # terminal 1  :3002
cd apps/admin   && npm start               # terminal 2  :3000/admin
cd apps/student && npm start               # terminal 3  :3001
```

The Rule Engine (`apps/student/rule-engine`) is separate and optional — it handles linguistics,
never content. Both apps degrade gracefully when it is down.

## What it stores

Writes persist to `mock-backend/data.json` (gitignored), so a word you author in the instructor app
shows up in the student app on the next request. Delete that file or run `mock-backend:reset` to
get back to the seed.

> If you have a `data.json` created before 2026-09-08, run `npm run mock-backend:reset`. Its
> vocab lists use the old broken posid scheme and will not resolve.

`seed.js` uses the same IDs as `apps/admin/src/mockData.js` and `apps/student/src/mockData.js`, so
gc-admin's assignment **Preview** action opens the matching assignment in gc-student.

| Seed | Contents |
|---|---|
| Courses | `1` GER2340, `2` GER5006 |
| Sections | `1` T600, `2` T601 (GER2340), `3` T700 (GER5006) |
| Modules | `m1` Nouns, `m2` Verbs, `m4` Word Order (GER2340), `m3` Complex Sentence Structure (GER5006) |
| Words | 69 — 18 nouns, 18 verbs, 28 modifiers, 5 articles |
| Vocab lists | `vl1` Komplexe Sätze, `vl2` Nominative Case, `vl3` Alltag & Uni: TeKaMoLo |
| Assignments | `104` vocab/assessment **(demo)**, `105` same as 104 with Recycle on, `201` vocab/assessment, `101` vocab/practice, `102` passage, `103` free form **(unpublished)** |

Assignment `104` is the one to **demo**: a first-year TeKaMoLo word-order exercise in
GER2340/T600 whose six positions cover all six 5W1H faces, so its Export file shows the whole
ECS mapping. Student URL: `/assignment?c=1&s=1&a=104`.

Assignment `105`, "Mein Alltag (Recycle)", copies 104 (same vocab list `vl3`: 8 nouns, 9 verbs, 21
modifiers) with Recycle on: list order, 4 nouns, 4 verbs and 6 modifiers per page. Student URL:
`/assignment?c=1&s=1&a=105`.

> A `data.json` created before assignment 105 existed has no 105 and reads every assignment as
> Recycle off. Run `npm run mock-backend:reset` to reseed (this discards local edits).

### Assignment fields

Every assignment read (`assignment-admin` list and detail, `assignment-student`,
`assignment-section`) carries these five Recycle fields. POST and PUT on `assignment-admin` store
them, normalized by the R10 rule below.

| Field | Values |
|---|---|
| `recycle` | `1` (on) or `0` (off) |
| `recycleorder` | `"list"` or `"shuffle"`; `null` when off |
| `recyclenoun`, `recycleverb`, `recyclemodifier` | whole number 1 to 50 per page, or `null`; `null` when off |

Settings are on only when `recycle` is `1`, `true` or `"1"`, `recycleorder` is `"list"` or
`"shuffle"`, each count is `null`, missing or a whole number from 1 to 50 (a JSON integer or a
string of decimal digits only), and at least one count is a number. Anything else is stored and
returned as off: `recycle: 0` and `null` in the other four. Records saved before this change read
as off. A PUT whose body has none of the five keys keeps the stored settings; a PUT with any of
them normalizes all five from the body alone. A POST with none of them stores off.

Assignment `103` is unpublished **on purpose**: it appears in gc-admin but not in gc-student,
which is how you exercise the publish toggle end to end.

## Routes

URLs follow `apiParser()` in `src/utils/httpUtils.js`:

```
http://localhost:3002/{version}/{resource}[/{param2}][/{param3}]?hash=...
```

The version segment (`v1.1`/`v1.2`) and the `hash` query string are accepted and ignored.
This is a local development fixture, not an auth boundary.

### Instructor (gc-admin)

| Method | Path | Notes |
|---|---|---|
| GET | `stat` | `{ words, drafts, delayedPublishes }` — note the resource is `stat`, **not** `stats` |
| GET | `word` | `{ words: [...] }` — wrapped, both apps read `data.words` |
| GET | `word/spelling?spelling=X` | POS-keyed buckets; one spelling can have several entries per bucket |
| POST | `word/{pos}` | creates; server assigns `id` and `posid` |
| PUT | `word/{originalPos}/{id}` | the **old** pos is in the path, the **new** one in the body |
| DELETE | `word/{pos}/{id}` | also drops the word from any vocab list referencing it |
| GET/POST | `course`, `course/{id}` (PUT/DELETE) | deleting a course cascades to its modules and sections |
| GET/POST/PUT/DELETE | `module`, `module/{id}` | body `{ courseid, name }` |
| GET/POST/PUT/DELETE | `section`, `section/{id}` | body `{ courseid, name }` |
| GET/POST/PUT/DELETE | `vocab`, `vocab/{id}` | list **metadata** — name and module assignments |
| PUT | `vocablist/{id}` | list **contents** — a different resource from `vocab` |
| GET/POST/PUT/DELETE | `assignment-admin`, `assignment-admin/{id}` | detail returns an **object** |

### Student (gc-student)

| Method | Path | Notes |
|---|---|---|
| GET | `assignment-student` | published assignments only |
| GET | `assignment-student/{id}` | returns an **array** — the app unwraps `res.data[0]` |
| GET | `assignment-section/{id}` | published assignments for one section |
| GET | `course`, `word`, `word/spelling?spelling=X` | shared with admin |

## Details that are easy to get wrong

These are the places where a naive mock silently breaks one of the apps.

- **A vocab entry's `posid` is the dictionary entry's `id`.** They are the same value under
  two names. `gc-admin` proves it both ways: `WordView.jsx` decides "already in this list" with
  `item.posid !== word.id`, and `VocabList.jsx`'s bulk add stores `{ posid: entry.id }`.
  Nothing in either app ever reads a *word's* own `posid`, so words here carry `posid === id`.

  Giving words a separate posid namespace (`"n1"` beside id `"1"`) looks tidier and breaks
  everything silently: `PUT vocablist/{id}` resolves nothing, so every save writes an empty
  list, and duplicate detection never matches. This mock shipped that bug on 2026-09-08 —
  vocab lists saved blank with no error anywhere.
- **The student app keys basket buttons off `word.id`.** The server emits vocab entries as
  `{ id, spelling, pos }` when joining into `assignment-student/{id}`, mapping the stored
  `posid` onto `id`. Skip that and every basket renders with an undefined React key.
- **All six POS buckets are always present in `word/spelling`, empty ones included** — that is
  the real API's shape too. An empty array is truthy, so `if (data.noun || …)` is always true;
  test `.length`. This exact bug made bulk add report every unknown word as "already in list".
- **`assignment-student/{id}` returns an array; `assignment-admin/{id}` returns an object.**
  The student app does `res.data[0]`; the admin app reads `data` directly.
- **`POST vocab` must return `{ id }` as a string.** `addVocabList` re-fetches the collection
  and filters with `item.id === id`, so a number id there silently matches nothing and the
  vocab wizard stalls at step 1.
- **`PUT vocablist/{id}` receives only `{ posid }`** (plus `pos` for modifiers). The server
  re-attaches `spelling` from the dictionary, because the student app has nothing to render
  otherwise.
- **Articles, prepositions and pronouns all belong in `modifierlist`** — the student app has
  exactly three baskets. Entries there carry a `pos` field to remember what they were.
- **Failed writes return `{ MSG }`.** `submissionMSG()` in both apps reads `data.data.MSG`
  when building the error alert.
- **A position whose `mapping` is not one of the six 5W1H faces is dropped from the student's
  ECS export.** The server prints a warning at startup if any seeded assignment has one, since
  a blank mapping in admin becomes missing student work downstream.

## Files

| File | Role |
|---|---|
| `server.js` | the whole server — routing, denormalisation, persistence |
| `seed.js` | the seed dataset; edit this to change what a fresh start looks like |
| `verify.js` | contract check — hits every endpoint both apps use and asserts response shapes |
| `data.json` | runtime state, gitignored, regenerated on `--reset` |
