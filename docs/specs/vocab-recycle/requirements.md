# Vocab Recycle: requirements

Approved by Trevor 2026-10-20, after three revisions that day (frontend-first behind a flag, a
separate N per basket, a 14-call contract check, and `demo/` dropped).

## Open questions
1. **Who owns the real UF backend, and does it reject unknown fields?** Not known yet, and it no
   longer blocks Phase 1. Phase 1 is frontend only. The admin UI stays hidden in production builds
   behind a flag, which sends exactly today's request bodies (R0, R4). The flag is turned on once the
   backend stores the fields (design.md, "Production actions").

## Decisions (from Trevor, 2026-10-20)
1. **Student behavior is a rotating window.** Each basket shows N words at a time. Recycle shows the
   next N the student hasn't seen yet and wraps around once every word has been shown.
2. **It's configured per assignment** in the admin assignment wizard.
3. **Phase 1 recycles from the assignment's own vocab list only.** CEFR levels and the Word Bank are
   later phases (see "Out of scope"). The PM's "Recycle from Vocabulary List" vs "Recycle Randomly"
   becomes Phase 1's *order* setting, either list order or shuffled.
4. **Frontend first, API later.** The contract is written down and implemented in the mock backend
   and both apps. The real backend change waits until someone owns it, and production admin doesn't
   change until then (R0).
5. **Levels are CEFR** (A1, A2, B1, B2, C1, C2). The PM's "A3" was meant as a CEFR level. This
   matters only for Phase 2.
6. **Each basket gets its own N** (Wer?, Was?, Modifiers). A blank N means that basket shows every
   word.
7. **The live contract check gets a 14th call** for the new fields. The existing tests that pin it at
   13 are updated on purpose (Trevor approved).
8. **A new seeded assignment, 105, in the mock backend**, shows Recycle. Seeded assignment 104 (the
   TeKaMoLo one) doesn't change.
9. **Phase 1 is shown to the PM against the mock backend**, using the dev stack
   (`scripts/dev.sh start`) and seeded assignment 105. Recycle is on in every build that writes to the
   mock (R0).
10. **`demo/` is out of this spec, and slated for deletion.** It was a one-off bundle for a
    presentation. Deleting it is a separate change; this spec doesn't touch it.
11. **Whole numbers sent as text count** (Trevor, after planning). This API already sends every id as
    a string, so the real backend may send these settings as text too. `"1"` and `"8"` are read as 1
    and 8 (R10).
12. **A save that omits all five fields leaves the stored settings alone** (Trevor, after planning).
    Without this, a build with the flag off would quietly turn Recycle off on every assignment it
    saves. A backend that ignores missing fields behaves the same way (R7).

## Context
Students build sentences from three baskets: **Wer?** (nouns), **Was?** (verbs) and **Modifiers**.
Every word in the assignment's vocab list is shown at once. With long lists (the TeKaMoLo demo,
assignment 104, has 21 modifiers and 9 verbs), the baskets crowd the builder and push the positions
and sentence field off the screen. The PM wants an optional **Recycle Vocab** button at the bottom
of each basket, so a basket shows a manageable handful and the student cycles through the rest.

Who's affected:
- **Instructors** (admin): per assignment, they choose whether Recycle is on, how many words each
  basket shows, and in what order.
- **Students** (student app): on assignments with Recycle on, they see shorter baskets and a Recycle
  button. Every other assignment looks exactly as it does today.

Why now: the 2.0 builder (`ConstructSentence.jsx`) is the PM's current focus, and longer vocab lists
are coming as the course content grows.

## Requirements

### Admin: feature flag
- R0. THE admin app SHALL treat Recycle as available WHEN `REACT_APP_RECYCLE_VOCAB` is `"true"`, or
  WHEN it is unset or empty and the build talks to the dev API: `NODE_ENV` is `development` or
  `REACT_APP_DEV_HARDSET` is `"true"`, the same condition `apiParser` uses. A `"false"` value SHALL
  turn it off everywhere. WHILE Recycle is unavailable, admin SHALL show no Recycle controls, and
  every assignment POST and PUT body SHALL be exactly what it is today, with none of the R4 fields.
- R0a. WHEN the dev stack is running against a freshly seeded mock backend (`npm run
  mock-backend:reset -w gc-admin`, then `scripts/dev.sh start`) THE instructor app SHALL show the
  Recycle controls, and assignment 105 SHALL show paging baskets in the student app.

### Admin: assignment wizard (WHILE Recycle is available)
- R1. WHILE an assignment's type is `vocab list` THE vocab step of the assignment wizard (step 3 of
  5) SHALL show a **Recycle Vocab** checkbox below the vocab-list table. It SHALL be unchecked for a
  new assignment.
- R2. WHEN Recycle Vocab is checked THE vocab step SHALL show three whole-number fields, **Wer?
  (nouns)**, **Was? (verbs)** and **Modifiers**, each prefilled with 8, with the hint "Leave blank
  to show the whole basket". It SHALL also show **Order**, a choice between **From the vocab list**
  (the list's own order, preselected) and **Shuffled** (a new random order each time a student
  opens the assignment).
- R3. IF Recycle Vocab is checked and any basket field holds something that isn't blank and isn't a
  whole number from 1 to 50, or all three fields are blank, THEN THE wizard SHALL not advance past the
  vocab step. It SHALL show a warning alert naming the field and the allowed range, the same way it
  shows "Please select a vocab list."
- R4. WHEN an assignment is saved (add or edit) THE admin app SHALL send `recycle`, `recycleorder`,
  `recyclenoun`, `recycleverb` and `recyclemodifier` (contract in design.md), with a blank field sent
  as `null`. IF Recycle Vocab is unchecked, or the type is not `vocab list`, THEN admin SHALL send
  the off form: `recycle: 0` and `null` for the other four.
- R5. WHEN Edit Assignment loads THE form SHALL show the saved recycle settings. IF the saved
  assignment has no recycle fields, or values that aren't valid (R10), THEN the form SHALL show
  Recycle Vocab unchecked, with the defaults from R2.
- R6. [PROPERTY] For any recycle settings a save can send (R4), reading them back into the edit form
  (R5) and saving again without touching them SHALL send the same five values.

### Backend contract (mock backend now; the real backend later)
- R7. WHEN `assignment-admin` receives a POST or PUT THE mock backend SHALL store the five fields,
  normalized by R10. IF a PUT body has none of the five fields THEN THE mock SHALL keep the
  assignment's stored recycle settings unchanged. IF it has any of them THEN all five SHALL be
  normalized together from the body, with missing fields read as missing. A POST with none of them
  stores the off form.
- R8. THE mock backend SHALL return the five fields on `assignment-admin` (list and detail) and on
  `assignment-student/{id}`, including for assignments saved before this change.
- R9. THE vocab-list resources (`vocab`, `vocablist`) and the dictionary SHALL not change.
- R10. [PROPERTY] The recycle settings SHALL be **on** only WHEN all of these hold: `recycle` is `1`,
  `true` or `"1"`; `recycleorder` is `"list"` or `"shuffle"`; each of `recyclenoun`, `recycleverb` and
  `recyclemodifier` is `null`, missing, or a whole number from 1 to 50; and at least one of the three
  is a number. A whole number is a JSON integer or a string of decimal digits only: `"8"` counts, but
  `" 8"`, `"8.0"`, `"+8"` and `""` don't. Settings that are on SHALL be stored and returned with JSON
  numbers (`recycle: 1`, `recyclenoun: 8`). Any other combination SHALL be treated as **off**, and
  stored and returned as `recycle: 0` with `null` in the other four. The mock backend, the admin form (R5) and the student
  app (R16) SHALL all apply this same rule.
- R11. THE live contract check (`scripts/contract.sh`) SHALL make 14 calls. The new one fetches
  `assignment-student/105` and checks that its recycle fields are on.

### Student: baskets
In this section, a basket's N is its count field (`recyclenoun` → Wer?, `recycleverb` → Was?,
`recyclemodifier` → Modifiers). A basket's *order* is its words in list order, or shuffled once when
the assignment is opened (R15).
- R12. WHILE an assignment's recycle settings are on, and a basket has a non-null N and holds more
  than N words, THE basket SHALL show one *page*: the next N words of its order (the last page may
  hold fewer). Below the words it SHALL show "Showing a–b of P" and a **Recycle Vocab** button.
- R13. WHEN the student presses a basket's Recycle Vocab THE basket SHALL show its next page, or its
  first page after the last one. The other two baskets SHALL not change.
- R14. [PROPERTY] For any basket of P ≥ 1 words, any N from 1 to 50 and either order: the first page
  plus ⌈P/N⌉ − 1 presses SHALL have shown every word in the basket exactly once, and the next press
  SHALL show the first page again. Every page SHALL hold between 1 and N words.
- R15. IF the order is `shuffle` THEN THE order of each basket SHALL be one random permutation,
  chosen when the assignment opens and kept until the student leaves it. Pressing Recycle SHALL not
  reshuffle. This is what makes R14 hold for shuffled baskets.
- R16. [PROPERTY] IF the recycle settings are off by R10, or the assignment is a `passage` or `free
  form` assignment, THEN THE baskets SHALL show exactly the words they show today, in the same order,
  with no counter and no button.
- R17. IF a basket's N is null, or the basket holds N or fewer words, THEN THE basket SHALL show all
  its words with no counter and no button. This holds even while other baskets recycle, and even when
  the order is `shuffle`, so a basket that doesn't page is never reordered. An empty basket SHALL
  show "—" as today.
- R18. Pressing Recycle SHALL only change which words are visible. It SHALL not change the sentence,
  the staged or placed clauses, or the export file, and it SHALL not send any request to the backend
  or the Rule Engine.
- R19. WHEN the word selected in Word Info rotates out of view THE Word Info panel SHALL keep
  showing it.
- R20. WHEN the student presses Recycle while editing the staged clause THE text input SHALL keep
  focus and its draft.
- R21. THE Recycle Vocab button SHALL be a native `<button>` that works from the keyboard, with an
  accessible name that names its basket (e.g. "Recycle Wer? words"). THE "Showing a–b of P" text
  SHALL be in a polite live region.
- R22. Recycle reduces clutter. It doesn't hide words: the student app SHALL still receive the whole
  vocab list, and nothing SHALL treat hidden words as unavailable.

### Docs
- R23. `apps/student/ARCHITECTURE.md` (§6 data shapes, §7 baskets), `apps/admin/ARCHITECTURE.md`
  (assignment wizard, the flag), `apps/admin/mock-backend/README.md` (assignment fields, 14 calls),
  `apps/admin/.env.example` (the flag, commented) and `AGENTS.md` (test and call counts) SHALL
  describe the change. `mock-backend/README.md` SHALL also say that an existing `data.json`
  predates 105, so `mock-backend:reset` is needed before 105 appears.

## What changes and what must not
| Changes | Must not change |
|---|---|
| `apps/admin`: the assignment wizard (vocab step, submit, edit), the assignments form reducer, `types.js`, a new util, `.env.example` | Vocab lists, the dictionary, both "Bulk Add"s, the courses, modules and sections forms; any request body while the flag is off |
| `apps/admin/mock-backend`: assignment normalization and shapes, the seed, `server.test.js`, `verify.js`, `verify-env.test.js` | The `vocab`, `vocablist` and `word` routes |
| `apps/student`: the baskets in `ConstructSentence.jsx`, a new pure util, SCSS | Drag-and-drop, chip editing, the clause composer (§7's fragile choices), the export format, the `sentence` shape, the loading gate |
| Docs (R23) | The Rule Engine, `packages/`, `demo/`, CI workflows, `bitbucket-pipelines.yml`, dependencies |

## Out of scope
- **The real backend change.** It isn't in this repo, and no one owns it yet (open question 1).
- **Phase 2, CEFR levels:** a `level` field (A1–C2) on dictionary words, a level picker in the
  admin dictionary form, and a "Recycle randomly at level X" source that draws words from outside the
  assignment's list.
- **Phase 3, the Word Bank:** a new admin area that groups vocab lists across courses, sections and
  assignments, and a Recycle source that draws from it.
- Recycle for `passage` and `free form` assignments.
- Remembering a student's page across a refresh. Nothing in the student app is persisted.
- Letting the student choose N or turn Recycle off.
- `demo/` (the Docker presentation bundle). It is slated for deletion in a separate change and isn't
  updated, built or tested here.
