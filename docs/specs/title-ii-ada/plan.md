# Title II ADA: WCAG 2.1 AA conformance: plan

Spec: `requirements.md`, `design.md`, `tasks.md`, `decisions.md` and `campaign.md` in this directory, approved
2026-12-06. D-1 to D-6 are decided and not reopened here. The campaign runs one Hawthorne night per stage (S1 to
S14 after D-8), and each stage is one reviewed merge into `feature-gc-2.0-ui` (campaign.md "Rollback"). The task
ids are tasks.md's, T1 to T19: T18 and T19 come from D-8's split of T7 and T13. Written 2026-12-07 on `worktree-spec-title-ii-ada` at `2a27ec8`.

## Open questions

**None open.** Trevor answered both plan questions on 2026-12-07: **plan-q1 → A** (T1 accepts the
`playwright-core` peer entry) and **plan-q2 → A** (T7 and T13 split, adding T18 and T19 and stages S1 to S14).
The briefs are in `docs/proposals/title-ii-ada/plan-q1.md` and `plan-q2.md`. They become D-7 and D-8 once the lead
files them (`kit-status decision add title-ii-ada --file <it> --by planner`) and records the answers. The briefs
are kept below as the record.

### D-7 (provisional): May T1's lockfile carry the `playwright-core` peer that `@axe-core/playwright` pulls in?            [blocks: T1 (S1)]  [reversible: yes]
**Status:** decided, **A** (Trevor, 2026-12-07).
**Why it matters now:** S1 runs unattended, and the campaign parks "any new dependency beyond S1's two". Without an answer T1 parks, and M1 slips a night.
**Context:**
- Tried on a scratch copy (npm 10.8.2, 2026-12-07): `@axe-core/playwright` 4.13.0 and `fast-check` 4.10.2 add 5 lockfile entries, all under `e2e/`. Nothing is hoisted, removed or changed.
- One of them is `e2e/node_modules/playwright-core` 1.65.2, a `peer`. `@playwright/test` keeps its nested 1.64.1.
- The peer is type-only. `dist/index.js` requires just `assert` and `axe-core`.
- 4.14.x needs Node 22.12 or later, and the repo pins 20.20.2, hence 4.13.0.

**Options:**
  A. Accept the peer entry as part of `@axe-core/playwright`. Nothing loads it.
  B. Also declare `playwright-core: "1.64.1"` in `e2e/package.json`, so one version is locked. That's a third declared dependency.
  (C. defer: T1 parks.)

**Recommendation:** A, because the copy is never loaded. Confidence: medium.
  What would change it: wanting a single Playwright version in the lockfile (then B). If it turns out wrong: B is a one-line follow-up.
**Timeline impact:** A, B: none. C: M1 moves a night.

### D-8 (provisional): Should S5 (T7) and S9 (T13) each become two nights?            [blocks: S5, S9 (campaign re-plan)]  [reversible: yes]
**Status:** decided, **A** (Trevor, 2026-12-07). The stage numbers in this brief are the old ones; the new
stages are in "Stages and size check".
**Why it matters now:** A stage that runs out of time parks half-done in fragile code. Re-cutting is a re-plan you approve, and that's cheapest before S1.
**Context:**
- T7 has about 250 product lines and 4 new specs in `ConstructSentence.jsx`. T13 touches about 60 admin files ("Size check" below).
- Measured 2026-12-07: about 1 minute for the e2e stack to start, 104 s of `npm ci` per new worktree.
- campaign.md "Risks": rerun a stage that doesn't finish. There are about 14 nights of slack.

**Options:**
  A. Split now. T7 keeps focus, structure, `lang` and names, and a new T18 takes announcements, the sequence guard and failure text. T13 keeps the shell, live region and focus, and a new T19 takes form fields, labels, `aria-invalid` and `lang`. Two more nights.
  B. Keep 12 stages, and rerun a stage that overruns.
  (C. defer: B, then reconsider after S1.)

**Recommendation:** A, because each half fits a night with time for review. Confidence: medium.
  What would change it: S3 and S4 finishing well under 8 hours. If it turns out wrong: a spare night.
**Timeline impact:** A: M2 and M3 each move about a night, and M4 keeps about 12 nights of slack. B: each rerun costs a night.

**Requirements with no automated check** (as design.md "Self-critique" says): R1, R29 (the meaning of the wording)
and part of R16 (whether names are meaningful). They go to T15's checklist. R30 is a rationale recorded in T16's
ACR. Neither app needs a production action. Publishing the ACR outside the repo is Trevor's call (design.md).

## Needs attention

e2e has a framework (Playwright, `kit-info slots e2e`), so nothing here is about e2e being unset.

1. **Three campaign exit criteria need a reading for the lead** (campaign.md is being rewritten for S1 to S14;
   these apply if the wording carries over).
   - S2 and S8 (T3/T4 and T10/T11) say `npm test -w gc-student` and `npm test -w gc-admin`. Those run `react-scripts test` in watch
     mode, which never exits without a TTY. Read them as `npm run test:ci -w gc-<app>`.
   - S8's "no DataTable list page has a pending entry for `aria-*`, `duplicate-id*` or `th-has-data-cells`" is
     vacuous: the probe found no violations on any list, and `duplicate-id` is deprecated in axe-core 4.13.
     The real check is T11's `datatable.spec.ts`. Record that in the journal.
   - S1's `-g a11y` works only because every a11y spec titles its `describe` with `a11y` (a rule below).
2. **The axe gate catches little here.** On the probed states, R2 needs only the fixes for
   `aria-prohibited-attr` and `color-contrast`. Most of the audit's defects aren't automatable with these four
   tags: R15, R19, R20 and the keyboard, focus, `lang` and announcements requirements. The rules that would
   catch R20's (`landmark-*`, `page-has-heading-one`, `heading-order`, `empty-heading`, `region`, `skip-link`)
   are `best-practice` in axe-core 4.13. So the conformance evidence is the R-specific specs below plus T15.
   T16's ACR must not cite "axe passes" as evidence for anything beyond what those four tags cover.
3. **The student NotFound page is unreachable today.** `pages/NotFound.jsx:6` calls `props.history.goBack()`
   during render, so the page bounces straight back. The probe saw the previous page, or `about:blank` in a fresh
   tab. T2 can't baseline it. T3 fixes it and adds it to the inventory at zero violations.

## Baseline (measured 2026-12-07 in this worktree)

- `agent-verify paths`:
  - JS packages: `apps/admin` (gc-admin: build, test, lint), `apps/api` (gc-api), `apps/student` (gc-student:
    build, test, lint) and `e2e` (gc-e2e: test:e2e).
  - Python: `services/rule-engine`.
  - e2e slot: `filled playwright (kit)`. `tlc` is not installed.
- `agent-verify fast`: **`VERIFY fast: PASS (4 steps)`**.
  - `npm ci` ran first and took 104 s, because a fresh worktree has no `node_modules`.
  - "no JS/TS package affected by this change".
  - The extra step took 122 s: mock backend `# pass 119`, `deploy/vm` `# pass 369`.
- `agent-verify e2e`: **`VERIFY e2e: PASS (2 steps)`**. `scripts/contract.sh`: `14 passed, 0 failed`.
  Playwright: `13 passed (19.0s)`.
- Box today: 8 CPUs, 9.9 GB RAM and 4 GB swap (`nproc`, `free -m`). The workspace CLAUDE.md's "2 cores" is out
  of date. Sizes below still assume the slow box.
- Toolchain: Node 20.20.2 and npm 10.8.2 from `mise.toml` inside the repo. Outside it, `npm` is 11.19.1, so T1
  runs from the worktree root. The npm registry is reachable from the sandbox: `npm ci`, `npm pack` and
  `npm view` all worked.
- **Axe probe.** A throwaway spec in the gitignored `e2e/.data/`, since removed, ran axe-core 4.13.0 with the
  four R2 tags on 40 states:
  - Student course picker, assignment list, Directions, three builders and NotFound.
  - Admin dashboard, the six lists, four add forms, bulk add and NotFound.
  - Each at 1280 and 320 px, Rule Engine down.

  | State(s) | Rules failed today (targets) |
  |---|---|
  | student builder 201 (empty and word selected) and 101, at both widths; 102 and 105 at 1280 | `aria-prohibited-attr` (`.cs__field`, CS:1291-1294); `color-contrast` (`.cs__clause-source`, `.cs__strip-empty`, `.cs__log-empty`, the Recycle buttons) |
  | admin `/admin/courses` (both widths) | `color-contrast` (`.disabled-link > span`, `button > span`: `pages/courses/Courses.jsx:113,136`) |
  | every other probed state | none |

  The axe gate is thin. Most of the audit's findings are invisible to it (see "Needs attention").
- **jsx-a11y probe.** The design.md rule set was run as errors with `--rule` flags:
  - **Student, 22 violations.** Live code: `components/Navbar/index.js` (4) and
    `pages/Assignment/ConstructSentence.jsx` (11, including `no-autofocus` at CS:764). The other 7 are §9
    legacy (`components/DragAndDrop/*`, `components/PhraseBuilder.js`).
  - **Admin, 18 violations.**
    - `control-has-associated-label`: `DataTable` (4), `CheckboxInput`, `RadioInput`, `SingleInput` (2),
      `Textarea`, `forms/assignments/Publish.jsx`, `forms/dictionary/{Article,Noun,Pronoun,Verb}.jsx`,
      `forms/vocabList/VocabList.jsx` and `pages/dictionary/BulkAddWords.jsx`.
    - `label-has-associated-control`: `DatePicker` (2).

## Corrections to the spec

The plan follows the code where the two differ. Nothing here changes a requirement.

| # | Spec says | What the code or a check says | Plan does |
|---|---|---|---|
| C1 | design "Builder keyboard model": `handleDrop` is refactored so "the §7 index corrections live in one place". | `handleDrop` (CS:243-255) has no index correction. The corrections are in the staged-clause paths, `handleSlotActivate` (CS:410-425) and `handleTokenEdit` (CS:496-519). | T5 extracts `placeWord(idx, word)` from CS:248-253 only. T6's keyboard paths call `handleSlotActivate` and `handleTokenEdit` unchanged. |
| C2 | design: chip Escape "needs a `cancelled` flag so the blur that follows doesn't commit". | Escape-cancel already exists: CS:769 for chips and CS:551 for tokens. Each commit reads state that cancel has already nulled (CS:728-729, 531-532). | T6's test asserts that Escape never commits. The implementer adds a flag only if that test is red. |
| C3 | design: fixtures route `word-info`, `translate` and `examples`. | `selectWord` also calls `/paradigm` (CS:186; `getActions.js:174-186`). Rule Engine calls go to `http://localhost:3103` (`e2e/stack.ts:12`). Probe: `route.fulfill` works cross-origin in Playwright 1.64.1 without a CORS header. | Fixtures route all four paths on that origin. |
| C4 | R5 compares `state.assignment.sentence` and the clause list. | Playwright can't read the Redux store: `window` has no store, and adding one is a product change. | The property compares observables: chip texts per position, the field's segments and clause tiles, "Current:" in the log, and the export JSON from the download. |
| C5 | design "Property tests": fast-check inside student Jest (`announcer.test.js`, the R31 export test). | fast-check is locked only under `apps/api` and, after T1, `e2e`. It can't be resolved from `apps/student`, and adding it there is a new dependency (Must park). | Jest tests are exhaustive instead: every order of 2 to 5 responses (at most 120), and a case table plus a seeded generator written in the test. fast-check stays in the e2e specs. |
| C6 | design: `src/utils/__tests__/contrast.test.js` and `__tests__/announcer.test.js`. | House convention puts tests beside the source (`src/utils/httpUtils.test.js`). CRA picks up both. | `src/utils/contrast.test.js` and `src/utils/announcer.test.js` (May decide: file layout). |
| C7 | R15: "both layouts (desktop and ≤450px)". | The student Navbar switches at `innerWidth <= 1024` (Navbar:39-46). `$mobile` (450px) is a SCSS breakpoint. | Every check runs at 1280 and 320 px, which covers both nav layouts and the 450 px styles. |
| C8 | design: "focus the `<h1>`" in PageTemplate. | The student `<h1>` is in `MainContainer` (52-54), and `PageTemplate:9` focuses `#main-root`. The h1 is empty on a deep-linked `/assignments`, because the course name isn't in state. The mobile Navbar renders a second `<h1>` (178-189). | T3 owns MainContainer, PageTemplate and Navbar, and gives the h1 a fallback text. |
| C9 | design inventory: "NotFound" (student). | It bounces away (Needs attention 3). | T3 adds `student/not-found` to the inventory after its fix. |
| C10 | design inventory: "builder in clause-moving mode". | That mode doesn't exist until T6. | T2 records "builder with a placed clause" instead, and T6 adds `student/builder-clause-moving` at zero violations. |
| C11 | design: the axe tags cover R2. tasks: R15, R19 and R20 via axe. | In axe-core 4.13 the landmark, heading, `region` and `skip-link` rules are `best-practice`, and `duplicate-id*` is deprecated (4.1.1 is obsolete). | Each app gets a `structure.spec.ts` (T7 student, T13 admin). It runs those rules by name over the inventory, plus DOM checks: exactly one h1 and one `main`. T11 checks unique ids itself. |
| C12 | design: "If that baseline differs a lot, the tasks are re-cut before T3." | It differs in the other direction: it's smaller (Baseline). | No re-cut for that reason. D-8 (decided A) re-cut T7 and T13 for night length. |
| C13 | design "Announcer": admin's region "renders `state.alert.message`". | R21 also needs non-alert admin messages: search counts, "No results", reorder, bulk-import rows. T12 (S9) needs them before T13 (S10) builds the layout region. Today `Alert:22-26` also moves focus. | T12 adds `apps/admin/src/utils/announcer.js`, a drifted copy of the student one, which creates its two regions if absent. T13 renders those regions in `MainLayout`, mirrors `state.alert` into them, drops the fallback, and removes Alert's `focus()`. |
| C14 | tasks.md "Owns" lists. | Files the fixes need are owned by no task (probes and greps above). | Assigned in each task's **owns**, listed under C14 in "Ownership map". |
| C15 | T17: "each app's footer component". | `apps/student/src/components/Footer/index.js` already holds a "Report Bug" JotForm link. Admin's is `apps/admin/src/components/Footer/index.js`. NotFound renders through `NoLayout` in both apps, with no footer. | T17 also owns both `layout/NoLayout.jsx`, after T3 and T13. |
| C16 | tasks T4 and T10 verify `npm test -w gc-<app>`. | That's watch mode (`apps/*/package.json` `test`). | `npm run test:ci -w gc-<app>`. |
| C17 | design: "`@axe-core/playwright`", any version. | 4.14.x declares `engines.node >= 22.12.0`, and the repo pins 20.20.2. | Pin **4.13.0**: its `axe-core ~4.13.0` matches `apps/student`'s locked 4.13.0. Pin **`fast-check` 4.10.2**, gc-api's version. The peer is D-7. |
| C18 | design "Lint rules": some may not exist in admin's 6.2.1. | Both tarballs were checked: all 14 rules exist in 6.2.1 (admin) and 6.10.2 (student). Each app loads the plugin through `eslint-config-react-app` (4.0.1 and 7.0.1). | No rule is dropped, and no plugin is declared. |
| C19 | audit: "the skip link targets `#gc-header`, which doesn't exist in the student app". | True for the student app (Navbar:71). Admin's `#gc-header` exists (`Header:7`) but isn't focusable, so R15 "receives focus" fails there too. | T3 fixes the student app, T13 the admin app. Both target `#main` with `tabIndex="-1"`. |
| C20 | R6: "no Rule Engine call that the same drop would not make". | A second drag of the same word re-selects it (`handleDragStart` calls `selectWord`, CS:213), costing 3 more calls. Re-placing by keyboard doesn't. | R6's test asserts the keyboard calls are a sub-multiset of the pointer calls, not equal to them. |
| C21 | R29: instructions name both methods. | Seeded assignment 201's directions say "by dragging words" (`mock-backend/seed.js`). That's instructor-authored, and the mock backend can't change. | R29 covers our own text (T5, T6, T8). T15 gets a checklist row, and T16's ACR a note on authored directions. |
| C22 | design inventory: edit and view routes by URL. | `/admin/vocablist/edit` and `/admin/assignments/edit` take no id (`routes/index.js:198,224`). `/admin/dictionary/view/Hund` and `/edit/Hund` redirect to the list when opened directly (probe). | The inventory reaches them through the list's buttons. |

## Ownership map (C14)

New owners for files tasks.md leaves unowned. Each is also in its task's **owns** below.
- **Student** (`apps/student/src/`):
  - T3: `layout/MainLayout.jsx`, `layout/NoLayout.jsx` and `styles/components/mainContainer.scss`. The skip
    link, a single `main`, and the visually hidden announcer class.
  - T8: `components/AutoComplete/`, `components/AssignmentCards/`, `components/DataList/{index.js,List.jsx}`,
    plus those three partials.
  - T17: `components/Footer/` and `styles/components/footer.scss`.
- **Admin** (`apps/admin/src/`):
  - T10: all of `styles/` except `styles/components/dataTable.scss`, which goes to T11.
  - T12: `components/{ModalDialog,VocabPreview,Pagination}/` and the new `utils/announcer.js`.
  - T13: `components/{MainContainer,NavItem}/`, `layout/`, `pages/error/`, `utils/announcer.js` (after T12),
    and the step headings in `forms/` (except `Positions.jsx`).
  - T19: `components/{CheckboxInput,RadioInput,SingleInput,Textarea,DatePicker,Dropdown,FormContainer,DataList,PartOfSpeech}/`,
    the rest of `pages/`, and `forms/` (except `Positions.jsx`) after T13.
  - T17: `components/Footer/`.
  - T20: `components/Alert/AlertAnnouncer.js`, `layout/NoLayout.jsx` and `components/AutoComplete/Dropdown.jsx`,
    after T14 (D-31 A).
  - T21: `components/{FormContainer,SingleInput,Textarea,CheckboxInput,RadioInput,DatePicker}/` (T19's), after T20 (D-34 C, D-36 B).
  - T22: `pages/dictionary/BulkAddWords.jsx`, `pages/assignments/Assignments.jsx` and `forms/vocabList/VocabList.jsx` (T19's),
    after T21 (D-35 B, D-36 B).
  - T23: `components/PartOfSpeech/{Article,Noun}.jsx` (T19's), after T22 (D-36 B).
  - T24: `routes/index.js`, after T23 (D-39 A).
  - T25 (D-45 A): nothing under `apps/`; new `e2e/manual-auto/**` and `docs/accessibility/manual-results-<date>.md`, after T15.

## How the tasks run (rules for every task)

- **One task at a time, in dependency order, even inside a two-task stage.** S2 runs T3 then T4, S7 T8 then T9,
  S8 T10 then T11, S12 T17 then T14, S13 T20 then T21, S14 T22, T23, T24 then T15 (D-42 A). The second task's branch is cut after the first merges into the stage
  branch. Two reasons:
  - **e2e ports are fixed.** Every `webServer` has `reuseExistingServer: true` on 3100-3102
    (`e2e/playwright.config.ts`). A second worktree's e2e run would test the first worktree's dev servers and
    report on the wrong code.
  - **Both tasks edit `e2e/a11y/pending.ts`.**

  The deps in the task index encode this order.
- **Test-writer first, then implementer.** The test-writer owns only the test files listed under **tests first**
  and proves red by assertion, not by a harness error or a missing import.
  - Exceptions: T1 (implementer; its proof is a command), T2 (test-writer only: the harness is the deliverable),
    T9 (config and docs, no new test), and T15 and T16 (docs).
  - A test that already passes must say so in its hand-off (for example C2's Escape test). It's a regression
    pin, not red-first.
- **Implementers never edit test files**, and the test-writer never edits product files. A test that seems wrong
  means stop and report.
- **Never** `test.skip`, `test.fail`, `test.fixme`, `.only`, `AxeBuilder.disableRules`, `.exclude`, or
  `eslint-disable` (CORE-RULES; campaign "Must park"). `forbidOnly` is on under `CI`.
- **The `pending.ts` protocol (D-1).** The file maps each `<state>@<width>` key to an array of rule IDs:
  - **One rule ID per line**, each with a trailing comment naming the task expected to remove it and the audit
    row (format under "Shared test infrastructure").
  - A task removes every line its change makes pass. It must, because the set-equality assertion fails on a
    listed rule that now passes, whichever task "owns" the line. When an array empties, delete the whole key.
  - **Nobody adds a line after S1.** A new failure is a regression to fix in that task, or a park
    (`--kind question`).
  - Because tasks run serially, edits never conflict. If a lead does hit a conflict, keep a line only if both
    sides kept it, then rerun `npm run test:e2e -- -g a11y`.
- **Inventory states added after S1 must pass at zero violations** (campaign "May decide: adding inventory
  states the spec implies"; adding a pending entry is "Must park"). T3 adds `student/not-found`, and T6 adds
  `student/builder-clause-moving`.
- **Every a11y spec puts `a11y` in its top `test.describe` title**, so `-g a11y` selects it. Files go under
  `e2e/tests/<app>/a11y/`, which the existing `student` and `admin` projects already pick up through `testDir`,
  so the config doesn't change. That also proves R4.
- **`ConstructSentence.jsx` tasks (T5, T6, T7, T18) review against `apps/student/ARCHITECTURE.md` §7, item by item, in
  the hand-off.** Keep:
  - `mousedown` `preventDefault` on slots, the lock button, the Recycle button and the token text (CS:828, 853,
    917, 941);
  - the two index corrections (C1);
  - the always-rendered drop zones (CS:1009-1026, `aria-hidden` stays);
  - the single `setState` in `handleLockClause` (CS:559-589);
  - `componentDidUpdate`'s inputs (CS:57-66): no new state key may change `sentence` or `clauses` except a place
    action.
- **Rule Engine calls.** No task adds a call (R6, R22, REVIEW.md #9). Specs that route the Rule Engine count
  requests, and the counts are assertions.
- **Student lint is `--max-warnings 0`.** Any warning a task introduces fails `agent-verify fast`. The jsx-a11y
  rules switch on only in T9 and T14.
- **Hawthorne overlay:** each task's verify is one line, ``- **verify:** (T<n>) `cmd && cmd` ``, run from the
  worktree root; Hawthorne reads only that line and splits it at `&&`. T1 also needs
  `npm install --package-lock-only --install-strategy=nested --no-audit --no-fund`.
- **Time costs to plan around:**
  - A fresh worktree's first `agent-verify fast` runs `npm ci` (104 s measured).
  - While `package-lock.json` differs from `feature-gc-2.0-ui` (S1, until it merges), every package counts as
    affected, so `fast` also runs admin, student and gc-api lint and Jest.
  - The e2e stack's first compile takes about a minute.
- **Synthetic data only.** Fixture JSON uses the seed's own words (Professorin, Hund, erklären). An admin state
  that saves writes only to the e2e mock (`e2e/.data/mock.json`, reseeded each suite start), with names like
  `A11Y Course <n>`.
- **Paths below are relative to the app's `src/` unless they start with `apps/`, `e2e/` or `docs/`.**

## Shared test infrastructure (built by T2, extended later)

- `e2e/a11y/inventory.ts`:
  - `export interface PageState { app: 'student' | 'admin'; name: string; url: string; ruleEngine?: 'down' |
    'fixtures'; setup?: (page: Page) => Promise<void>; ready: (page: Page) => Promise<void>; since?: string }`.
  - `export const WIDTHS = [1280, 320] as const`, `export const INVENTORY: PageState[]`, and
    `export const key = (s, w) => \`${s.app}/${s.name}@${w}\``.
  - `ready` waits on a locator that proves the state: a heading, a chip or an input. Never a bare timeout.
- `e2e/a11y/axe.ts`:
  - `export async function checkA11y(page, stateKey)` runs
    `new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()`.
  - It compares the sorted unique violation ids with `PENDING[stateKey] ?? []` using `toEqual`. The message lists
    each violation's id and its first 5 targets.
  - There's no `exclude` and no `disableRules`. R2's "Allowed exclusions" list is empty.
- `e2e/a11y/pending.ts`: the format.
  ```ts
  // D-1 rule baseline (decisions.md). Key: `<app>/<state>@<width>`. One axe rule ID per line, with
  // the task expected to remove it and the audit row. Lines are only ever removed; must be empty at M4.
  export const PENDING: Readonly<Record<string, readonly string[]>> = {
    'student/builder-empty@1280': [
      'aria-prohibited-attr', // T7 · 1.3.1 · CS:1291 aria-label on the .cs__field div
      'color-contrast',       // T4 · 1.4.3 · constructSentence.scss $black-80 on $white-60
    ],
  };
  ```
- `e2e/a11y/fixtures/`:
  - `rule-engine.ts` exports `routeRuleEngine(page, overrides?)`. It routes
    `new RegExp('^' + NO_RULE_ENGINE)` and answers each of the four paths from JSON. It records the requests in
    an array it returns, for call-count assertions.
  - The JSON files: `word-info.json`, `paradigm-noun.json`, `paradigm-verb.json`, `translate.json` and
    `examples.json`, in the shapes of `apps/student/ARCHITECTURE.md` §5 "What the Rule Engine returns".
    They're synthetic, built from seed words.
  - T2 adds `export` to `const NO_RULE_ENGINE` in `e2e/stack.ts` (today private, line 12). That one word is
    the only edit to that file.
- `e2e/a11y/builder.ts` (T5 creates it, T6 extends it, T7 and T18 read it):
  - `openBuilder(page, { c, s, a })`, the op types and fast-check arbitraries;
  - `runKeyboard(page, ops)` (`locator.focus()` then `keyboard.press('Enter' | 'Space' | 'Escape')`);
  - `runPointer(page, ops)` (`dragTo` and `click`);
  - `capture(page)`, which returns
    `{ positions: string[][], field: string[], current: string, exported: object | null }`. `exported` comes
    from `page.waitForEvent('download')` after Export, and is null when Export is disabled.

  If `dragTo` proves flaky on HTML5 drag, fall back to dispatching `dragstart`, `dragover`, `drop` and `dragend`
  with one shared `DataTransfer` handle. Those are the events the handlers read (design "Property tests").

### Inventory (T2), with seed facts from `apps/admin/mock-backend/seed.js`

Seed URLs:
- Course GER5006 (id 2), section T700 (id 3): assignment 201, `vocab list`, `assessment`, 4 positions, recycle
  off.
- Course GER2340 (id 1), section T600 (id 1): 101 (`practice`, icon-only Export and Copy), 102 (`passage`,
  single Words basket) and 105 (Recycle, paged 4, 4 and 6).

Every state runs at both widths. RE is the Rule Engine; "down" is the default, because the stack never starts it.

| State (`name`) | URL and setup | RE |
|---|---|---|
| `course-picker-empty` | `/` | down |
| `course-picker-filled` | `/`, then choose GER5006 and T700 (as `tests/student/smoke.spec.ts` does) | down |
| `assignments-modules` | `/assignments?c=2&s=3` | down |
| `assignments-due` | as above, then click "Due Date" | down |
| `directions` | `/assignment?c=2&s=3&a=201` | down |
| `builder-empty` | `/assignment?c=2&s=3&a=201&bypass=true` | down |
| `builder-word-selected` | as above, then click "Professorin" (noun tables) | fixtures |
| `builder-verb-selected` | as above, then click "erklären" (conjugation table) | fixtures |
| `builder-filled` | drag "Professorin" to position 1 and "erklären" to position 2 (`dragTo`) | fixtures |
| `builder-rule-engine-down` | as `builder-filled`, unrouted ("Translating…" stuck: R23) | down |
| `builder-chip-edit` | `builder-filled`, then click the chip text "Professorin" | fixtures |
| `builder-staged-clause` | `builder-filled`, then "Clause" and type `weil` | fixtures |
| `builder-locked-clause` | as above, then Enter twice (commit, then lock on an empty draft: CS:432-436) | fixtures |
| `builder-placed-clause` | as above, then drag the locked tile to the first `.cs__zone` | fixtures |
| `builder-practice` | `/assignment?c=1&s=1&a=101&bypass=true` | down |
| `builder-passage` | `/assignment?c=1&s=1&a=102&bypass=true` | down |
| `builder-recycle` | `/assignment?c=1&s=1&a=105&bypass=true` | down |
| *(T3)* `not-found` | `/does-not-exist`, in a fresh page | down |
| *(T6)* `builder-clause-moving` | `builder-placed-clause`, then activate "Move …" | fixtures |

Admin states (URLs under `/admin`):

| State (`name`) | URL and setup |
|---|---|
| `dashboard` | `/admin` |
| `<list>`, `<list>-filters` for `dictionary`, `courses`, `modules`, `sections`, `vocablist`, `assignments` | the list URL; then open its filter toggle (`toggleFilter`, e.g. `pages/dictionary/Dictionary.jsx:48,108`) |
| `dictionary-results` | `/admin/dictionary`, search "Hund" (the list renders no rows until a search) |
| `dictionary-add-<pos>` for noun, verb, modifier, article, preposition, pronoun | `/admin/dictionary/add`, then choose the POS |
| `dictionary-view`, `dictionary-edit` | from `dictionary-results`, the row's View or Edit (C22) |
| `dictionary-bulk`, `dictionary-bulk-looked-up` | `/admin/dictionary/bulk`; then look up "Hund, lesen" (Rule Engine fixtures) |
| `courses-add`, `courses-edit` | `/admin/courses/add`; `/admin/courses/edit/1` |
| `modules-add`, `modules-edit`, `sections-add`, `sections-edit` | the add URL; Edit from the list |
| `vocablist-add-step-<n>`, `vocablist-config`, `vocablist-edit` | `/admin/vocablist/add` and its steps (step 0 POSTs an empty list: accepted on the e2e mock); `/config`; Edit from the list |
| `assignments-add-step-<n>` for each step (GeneralInfo, Directions, Type, Vocab/Passage, Positions, Publish) | `/admin/assignments/add`, filling the minimum to advance |
| `assignments-edit` | Edit on 201 from the list |
| `modal-dialog` | a list's Delete, so the confirm dialog opens (then cancel in teardown) |
| `modal-preview` | the assignment Passage step's Preview |
| `dictionary-modal` | the vocab list form, then open a word |
| `alert-after-save` | `courses-add`, name `A11Y Course <n>`, save, and the redirected list shows the success alert |
| `not-found` | `/admin/nope` |

**If T2 runs out of night,** it lands the student inventory, the harness and the admin states it has. It reports
the rest as unfinished, so S1 is not done. The remaining admin states then run as a short S1 rerun. It never
lands them without a baseline.

## Task index

Sizes count the implementer's hand-written lines. Each test-writer adds a similar amount in test files. Deps
include the serial order inside two-task stages (rules above). Milestones: every task is on M4's path (an empty
`pending.ts` and the ACR need all of them). T1 and T2 gate everything. M5 is a legal date, not work.

| id | size | deps | milestones | goal |
|---|---|---|---|---|
| T1 | S | - | M1,M2,M3,M4 | e2e dev dependencies by the lockfile recipe |
| T2 | L | T1 | M1,M2,M3,M4 | A11y harness, page-state inventory, rule baseline, axe specs |
| T3 | M | T2 | M2,M4 | Student shell: landmarks, h1 focus, skip link, nav buttons, announcer |
| T4 | M | T3 | M2,M4 | Student colour tokens, focus rings, non-colour states |
| T5 | L | T4 | M2,M4 | Builder: place words by keyboard, one placement path |
| T6 | L | T5 | M2,M4 | Builder: clauses, chips and tokens by keyboard |
| T7 | L | T6 | M2,M4 | Builder: focus, structure, language, names |
| T18 | M | T7 | M2,M4 | Builder: announcements, translation guard, failure text |
| T8 | M | T18 | M2,M4 | Student pages and reflow |
| T9 | M | T8 | M2,M4 | Student lint gate and M2 close |
| T10 | M | T2 | M3,M4 | Admin colour tokens and focus rings |
| T11 | L | T10 | M3,M4 | Admin DataTable as a native table |
| T12 | L | T11 | M3,M4 | Admin filters, search, tabs, modals, positions |
| T13 | L | T12 | M3,M4 | Admin shell, live region, route and step focus |
| T19 | L | T13 | M3,M4 | Admin form fields: labels, errors in code, lang |
| T17 | S | T3,T19 | M4 | Accessibility footer link in both apps |
| T14 | M | T9,T17,T19 | M3,M4 | Admin lint gate and M3 close |
| T20 | S | T14 | M3,M4 | Admin follow-ups: F5 announce from 404, AutoComplete Escape |
| T21 | M | T20 | M3,M4 | Admin required fields marked invalid with a visible message (F2) |
| T22 | M | T21 | M3,M4 | Admin S11 Low follow-ups: bulk-add announcements, Assignments, vocab keys |
| T23 | S | T22 | M4 | Admin Article view blank page, Noun case cells |
| T24 | S | T23 | M4 | Admin unknown sub-paths render NotFound |
| T15 | M | T14,T23,T24 | M4 | Manual audit checklist |
| T25 | M | T15 | M4 | Claude's automated checklist pass (D-45 A) |
| T26 | S | T25 | M4 | Admin date picker: focus rings and input names (D-47 A) |
| T27 | S | T26 | M4 | Admin forced-colours states (D-47 A) |
| T28 | S | T27 | M4 | Student forced-colours states (D-47 A) |
| T29 | S | T25 | M4 | Admin "Filters" button named "Filters" (by day; D-47 A) |
| T16 | L | T25,T26,T27,T28,T29 | M4 | ACRs and known exceptions |

## Stages and size check

| Stage | Tasks (in order) | Night estimate | Verdict |
|---|---|---|---|
| S1 | T1, T2 | T1 about 20 min. T2 is the bulk: about 60 states × 2 widths, about 6 min per full a11y run. | Fits, tight. The fallback above keeps it honest. |
| S2 | T3, T4 | Two M tasks in series. Each pays `npm ci` and one student e2e run. | Fits. |
| S3 | T5 | One L task. The property test takes about 15 runs × 2 paths, about 3 min. | Fits alone. |
| S4 | T6 | L, with the most §7 exposure (tokens, slots, clause moves). | Fits alone, tight. |
| S5 | T7 | L: 10 focus rows, `lang` at about 15 sites, headings, names, 3 specs. | Fits alone (D-8 A). |
| S6 | T18 | M: about 8 announce sites, the sequence guard, R23 text, 2 test files. | Fits. |
| S7 | T8, T9 | T8 M; T9 small, but it closes M2 (`agent-verify e2e`). | Fits, if T8's 320 px reflow doesn't open up builder layout work (risk under T8). |
| S8 | T10, T11 | T10 M, T11 L (DataTable is 502 lines with two layouts). | Fits, tight. If T11 overruns, it alone reruns. |
| S9 | T12 | L across about 10 components and 8 `uuid()` key sites. | Fits alone, tight. |
| S10 | T13 | L: layout, live region, Alert, route focus, about 15 one-line step-heading changes, NotFound, 3 specs. | Fits (D-8 A). |
| S11 | T19 | L: the input components, about 13 form and page files, `aria-invalid`, `lang`, disabled-looking controls. | Fits (D-8 A). |
| S12 | T17, T14 | T17 S; T14 M, plus closing M3. | Fits, unless admin 320 px reflow needs real fixes (risk under T14). |
| S13 | T20, T21, T22, T23 | S + M + M + S (D-31 A, D-36 B): four admin e2e runs in series, about 7 min each. | Fits, tight. If it runs short, the last unfinished task moves to S14 ahead of T15. |
| S14 | T22, T23, T24, T15 | T22 finish (D-41 A: one test edit, two merges), T23 S, T24 S (D-39 A): three admin e2e runs; then T15 docs. S13 ran T20, T21 and parked T22 (D-42 A). | Fits, tight. If it runs short, T15 moves to S15's night ahead of T16. |
| S15 | T25 | M: a recorder over 72 states (keyboard walk, two reflow widths, spacing, forced colours, ARIA snapshots, screenshots), one run of roughly 30-60 min (a guess), then the agent's review of about 150 screenshots and the results file. No app code. Added 2026-12-28 (D-45 A). | Fits alone. If the screenshot review runs short, unreviewed WHC cells say "?" and Trevor's Windows pass covers them. |
| S16 | T26, T27, T28 | Three S fixes from T25 (D-47 A): CSS and two props, one new spec each, three admin/student e2e runs of about 7 min, then the recorder rerun on the affected states. | Fits. |
| (day) | T29 | A 2-line rename plus 5 locked spec locators, with Trevor's test-edit override, before S17. | By day. |
| S17 | T16 | Docs, about 500 lines across two ACRs, plus fix tasks from Trevor's cells (added at the check-in, as campaign.md says). | Fits if Trevor's pass finds little. |

## Tasks

### T1. e2e dev dependencies (implementer only)
- **goal:** `@axe-core/playwright` and `fast-check` declared in `e2e/` and locked, with nothing hoisted.
- **requirements:** R2, R4, R5 (infrastructure).
- **size / milestones:** S (3 manifest lines; the lockfile lines are generated). M1, M2, M3, M4.
- **owns:** `e2e/package.json` and `package-lock.json`. Only the 5 entries below and the `e2e` workspace entry may
  change.
- **deps:** none. D-7 is decided A (Trevor, 2026-12-07): the `playwright-core` peer entry is accepted.
- **work:**
  - In `e2e/package.json` `devDependencies`, keys sorted, add `"@axe-core/playwright": "4.13.0"` and
    `"fast-check": "4.10.2"`, exact versions (C17).
  - From the worktree root, with mise's npm 10.8.2 and no `-w`, run
    `npm install --package-lock-only --install-strategy=nested --no-audit --no-fund`.
  - Expected lockfile diff (scratch run, 2026-12-07), and nothing else:
    - added: `e2e/node_modules/@axe-core/playwright` 4.13.0,
      `e2e/node_modules/@axe-core/playwright/node_modules/axe-core` 4.13.0, `e2e/node_modules/fast-check`
      4.10.2, `e2e/node_modules/fast-check/node_modules/pure-rand` 8.4.2, and `e2e/node_modules/playwright-core`
      (peer, latest; 1.65.2 that day; accepted by D-7 A);
    - changed: the `e2e` workspace entry.
  - **Any other added, removed or changed entry means stop and park.** Don't retry with other flags.
- **verify:** (T1) `agent-verify fast && npm run test:e2e -- --list`
- **checks:**
  - `agent-verify fast`: It runs `npm ci`, and with the lockfile changed it also lints and tests every package
  - `ls node_modules` shows only the four workspace links (`gc-admin`, `gc-api`, `gc-e2e`, `gc-student`).
  - `git diff --stat` touches only `e2e/package.json` and `package-lock.json`.
  - `npm run test:e2e -- --list`: lists the 13 existing tests and exits 0
- **risk:** high. A lockfile change that hoists breaks the admin build (AGENTS.md "Never"; REVIEW.md #8).
  `^package-lock\.json$` is a risk path.

### T2. A11y harness, inventory, baseline and axe specs (test-writer only)
- **goal:** every page state in the inventory is checked by axe, and fails exactly its recorded rule IDs (D-1).
- **requirements:** R2, R4. M1.
- **size / milestones:** L (about 450 lines, all test infrastructure and fixtures). M1, M2, M3, M4.
- **owns:**
  - `e2e/a11y/{inventory.ts,axe.ts,pending.ts}` and `e2e/a11y/fixtures/*`;
  - `e2e/tests/student/a11y/axe.spec.ts` and `e2e/tests/admin/a11y/axe.spec.ts`;
  - `e2e/stack.ts`, only the word `export` before `const NO_RULE_ENGINE` (line 12);
  - `AGENTS.md`, a new a11y paragraph under "Testing" → "Browser e2e".
- **deps:** T1.
- **tests to write** (see "Shared test infrastructure"):
  - Each `axe.spec.ts` loops over `INVENTORY` for its app and `WIDTHS`, with one `test` per state key inside
    `test.describe('a11y axe (<app>)')`. For each: `page.setViewportSize({ width, height: 900 })`, route the
    fixtures if `ruleEngine === 'fixtures'`, `goto`, `setup`, `ready`, then `checkA11y`.
  - A meta test: every `PENDING` key is a state key in `INVENTORY`, so a renamed state can't leave an unchecked
    entry.
  - Fill `pending.ts` from the real run. One line per rule, each with its expected owner. The probe predicts:
    - student builder states: `aria-prohibited-attr` (T7) and `color-contrast` (T4);
    - admin courses: `color-contrast` (T10, else T19).

    The fixture-backed states may add rules (an empty `<th>`, CS:1181 and 1210). Record what axe reports, not
    the prediction.
  - The AGENTS.md paragraph covers:
    - what `pending.ts` is and that it only shrinks;
    - how to run one state: `npm run test:e2e -- --project=student -g "builder-empty@320"`;
    - where fixtures live;
    - that a new failing rule is fixed, never added.
- **verify:** (T2) `npm run test:e2e -- -g a11y && agent-verify e2e`
- **report:** The a11y run must pass against the baseline. Paste the counts (states, keys in the
  pending map, total rule lines) into the journal for the S2 course check (campaign S1), and
  re-check the schedule against them (tasks.md T2).
- **risk:** medium. A baseline taken from a flaky state (one not `ready`) would pin noise. Every `ready` waits on
  a locator, and a whole a11y run happens twice before handing off; both runs must agree.

### T3. Student shell (R9, R13, R15, R20, R21 infra)
- **goal:** one `main`, one named `h1` that takes focus on every route, a working skip link in both nav
  layouts, real buttons in the mobile nav, a NotFound that stays put, and the announcer regions.
- **size / milestones:** M (about 150 product lines). M2, M4.
- **owns** (in `apps/student/src/`):
  - new `utils/announcer.js` and `utils/announcer.test.js`;
  - `components/MainContainer/index.js`, `components/PageTemplate/index.js` and `components/Navbar/index.js`;
  - `layout/MainLayout.jsx`, `layout/NoLayout.jsx` and `pages/NotFound.jsx`;
  - `styles/components/navbar.scss` and `styles/components/mainContainer.scss`;
  - new `e2e/tests/student/a11y/focus.spec.ts`;
  - `e2e/a11y/inventory.ts` (adds `not-found`) and `e2e/a11y/pending.ts` (removals only).
- **deps:** T2.
- **tests first:**
  - `announcer.test.js` (Jest 27, jsdom). Waits on real timers (50 ms), so it holds for `requestAnimationFrame`
    or `setTimeout`.
    - `announce('x')` ends with `x` in the `role="status"` region, and `announce('x', { assertive: true })` in
      the `role="alert"` region.
    - The same text twice is cleared in between (a DOM mutation is observed).
    - Neither call moves `document.activeElement`.
    - `ensureRegions()` (or mounting) creates each region once. Calling it twice leaves one of each (R21: one
      region per app).
  - `focus.spec.ts` (`a11y focus (student)`), at 1280 and 320:
    - On `/`, `/assignments?c=2&s=3`, Directions, the builder and NotFound, the first tabbable element in
      document order is a visible-on-focus link named "Skip to main content". Pressing Enter on it focuses
      `#main` (R15). Check document order, not "the first Tab after load": R13 puts focus on the `h1` at load,
      so a first Tab moves past the nav, which is intended.
    - After each navigation (picker Next, an assignment card, Directions Next), `document.activeElement` is the
      page's `h1`, whose text is non-empty (R13).
    - Exactly one `h1` and one `main` on each of those pages (R20, the shell part; T7 handles the builder's
      nested `main`).
    - At 320 px, "Directions" and "Back" in the mobile nav are buttons that work with Enter and Space (R9).
    - NotFound: the URL stays on `/does-not-exist`, and "Previous Page" is a button that goes back (R9).
- **implementation notes:**
  - `MainContainer`:
    - `<main id="main" tabIndex="-1">` (today `id="main-container"`, MainContainer:42). The ConstructSentence
      `main` (CS:1243) belongs to T7.
    - `<h1 id="page-title" tabIndex="-1">`, falling back to the page title when `pageHeading` is empty
      (MainContainer:52-54; Assignments deep links leave `course` blank).
    - Render the two announcer regions once, visually hidden (`.main__announcer` in `mainContainer.scss`).
    - Leave the `Tray` and `PhraseBuilder` gates alone (§9).
  - `PageTemplate:9`: focus `#page-title` instead of `#main-root`. `MainLayout`: keep `#main-root` (other code
    may reference it). Check with grep before removing its `tabIndex`.
  - `Navbar`:
    - The skip link goes in both layouts with `href="#main"` (Navbar:71). Its click handler focuses `#main`,
      because hash navigation under react-router doesn't move focus.
    - The mobile `div onClick` blocks (Navbar:124-176) become `<button type="button">`.
    - The mobile `<h1>` (Navbar:178-189) becomes a non-heading element.
  - `NotFound`: drop the `props.history.goBack()` call from render (NotFound:6). "Previous Page" becomes a
    `<button>` calling `history.goBack()`.
  - `NoLayout`: give NotFound a skip link and a `main`.
  - `announcer.js` is DOM-only (no Redux, no `types.js` change): clear, then set on the next frame (design
    "Announcer").
- **verify:** (T3) `npm run test:ci -w gc-student && npm run test:e2e -- --project=student && agent-verify fast`
- **risk:** medium. PageTemplate and MainContainer are on every route. Moving focus to the h1 changes what screen
  readers read first on every page.

### T4. Student tokens, focus ring, non-colour states (R14, R26, R27)
- **goal:** every pair in the colour table meets its ratio, focus rings are opaque and 2 px, and the selected and
  drag-over states show more than colour.
- **size / milestones:** M (about 120 SCSS lines). M2, M4.
- **owns** (in `apps/student/src/`):
  - `styles/abstracts/variables.scss` and `styles/base/*.scss`;
  - `styles/pages/constructSentence.scss` and `styles/pages/errorPage.scss`;
  - `styles/components/*.scss` except `navbar.scss` and `mainContainer.scss` (T3);
  - new `utils/contrast.test.js`;
  - `e2e/a11y/pending.ts` (removals only).
- **deps:** T3.
- **tests first:**
  - `contrast.test.js` (Jest) parses `variables.scss` with `fs` and a regex over `$name: rgb(r, g, b);`. It
    computes WCAG relative luminance, then asserts every row of a `PAIRS` table:
    `[use, fg, bg, kind: 'text' | 'large' | 'ui', min]`.
  - Rows:
    - design.md's table: `$black-60` on `$white-60` ≥ 4.5; `$blue-40` on `#fff`, `$white-60` and `$blue-60`
      ≥ 3 (ring);
    - the badge `$orange-30`;
    - the chip ×;
    - the pairs the probe flagged: `.cs__clause-source`, `.cs__strip-empty`, `.cs__log-empty` and
      `.cs__recycle-btn`, at their real tokens.
  - A sanity row asserts the parser found at least 30 tokens, so an empty parse can't pass.
- **implementation notes:**
  - Add `$blue-40: rgb(31, 100, 150)`. Muted text `$black-80` becomes `$black-60` on light backgrounds (design.md
    "Colour pair table"; ratios checked by the planner: 6.19, 7.08, 6.32, 5.53, 4.54, 6.31).
  - Replace each `outline: none` focus rule with `outline: 2px solid $blue-40; outline-offset: 2px`
    (constructSentence.scss:40-42, 434, 493, 709, 797, 1002, plus `base/button.scss`).
  - The chip × gets a 24 × 24 px hit area. `.cs__word-btn--selected`, `.cs__position-slot--dragover` and
    `.group-btn__*--selected` get a 2 px border or icon as well as colour (R27).
  - Colour changes only. Layout or brand changes are Must park.
  - Remove the `color-contrast` lines this fixes from `pending.ts`.
- **verify:** (T4) `npm run test:ci -w gc-student && npm run test:e2e -- --project=student && agent-verify fast`
- **risk:** low to medium. Global SCSS. The visual change is signed off in T15's checklist.

### T5. Builder: place words by keyboard (R5, R6, R29, R31)
- **goal:** a selected word is placed by an always-rendered place button through the same method a drop uses,
  and the export is byte-identical.
- **size / milestones:** L (product about 120 lines; tests about 300). M2, M4.
- **owns:**
  - `apps/student/src/pages/Assignment/ConstructSentence.jsx` (sequential T5 → T6 → T7) and
    `styles/pages/constructSentence.scss` (sequential, after T4);
  - new `apps/student/src/utils/exportUtils.js` and `exportUtils.test.js`;
  - new `e2e/a11y/builder.ts` and `e2e/tests/student/a11y/keyboard-builder.spec.ts`;
  - `e2e/a11y/pending.ts` (removals only).
- **deps:** T4.
- **tests first:**
  - `exportUtils.test.js` (Jest), for R31:
    - The oracle is a verbatim copy, inside the test, of today's export logic: `handleExport` CS:277-307 with
      `eachSentencePart` CS:93-104, `posHasWords` CS:77-81 and `clauseText` CS:87-89, as pure functions.
    - Cases: a table (empty slots, the `[""]` sentinel, two positions sharing a mapping, a blank and an unknown
      mapping, punctuation, clauses at -1 and mid) plus 200 cases from a seeded generator in the test (C5).
    - Assert `buildExportPayload(...)` deep-equals the oracle and `JSON.stringify` is identical, key order
      included.
  - `keyboard-builder.spec.ts` (`a11y keyboard builder`), on assignment 201 with fixtures routed:
    - **R5 (word ops):**
      `fc.assert(fc.asyncProperty(fc.array(wordOp, { minLength: 1, maxLength: 8 }), ...), { numRuns: 15, seed: Number(process.env.FC_SEED ?? 20261207) })`.
      `wordOp` is one of: place(wordIdx, posIdx), removeChip(posIdx, i), clearPosition(posIdx), clearAll.
      Each run loads the builder, runs the ops by keyboard, captures, reloads, runs the same ops by pointer,
      captures, and asserts the two `capture()` results are equal (C4). On failure, print the seed and the ops.
    - **R6:** for a fixed sequence, the multiset of Rule Engine request paths and queries on the keyboard path
      is contained in the pointer path's (C20). One place by keyboard after selecting adds exactly one
      `/translate?text=<sentence>` and one `/examples?...`.
    - **Reachable by Tab alone (R5, 2.1.1):** starting from "Professorin" with a word selected, `Shift+Tab`
      presses only (the positions come before the baskets in DOM order, CS:1310 vs 1357; never `focus()` or a
      click) reach "Place Professorin in position 1, Subjekt (Wer?)". Enter places it.
    - **The place button's state:** with nothing selected it has `aria-disabled="true"`, and activating it
      changes nothing.
    - **R29:** the builder hint names a keyboard method and a pointer method. Assert both "select" and "drag"
      appear in `.cs__builder-hint` (CS:1311-1313).
    - **R31 end to end:** after a keyboard sequence, the downloaded `gc-export-201.json` deep-equals the payload
      the oracle builds from `capture().positions` and the seed's position list.
- **implementation notes:**
  - `placeWord(idx, word)` holds CS:248-253: read `sentence`, append or start the array, `updateSentence`.
    `handleDrop` keeps its guards (`dragKind`, `preventDefault`, `dragOverPosition: null`, CS:244-247), then
    calls `this.placeWord(idx, this.draggedWord)` and clears `draggedWord`.
  - Every position renders a `<button type="button" className="cs__place-btn">` inside `.cs__position`, outside
    the drop slot so drops are unchanged. Its name is "Place {word} in position {n}, {description}" when a word
    is selected. Otherwise it has `aria-disabled="true"` and the name "Position {n}, {description}: select a
    word first". Its click returns early while disabled.
  - `selectedWord` is not cleared after placing (design "State machine").
  - `handleExport` calls `buildExportPayload({ assignment, sentence, positionList, clauses })` from
    `utils/exportUtils.js`. The blob and download code stays in the component.
  - Hint text (CS:1311-1313): select a word, then choose a position's Place button, or drag the word onto a
    position.
  - No announcement yet (T18). No `lang` yet (T7).
  - Review the diff against §7 in the hand-off (rules above).
- **verify:** (T5) `npm run test:ci -w gc-student && npm run test:e2e -- --project=student && agent-verify fast`
- **risk:** high. `ConstructSentence.jsx` is a risk path and the core screen. The ECS export shape is involved
  (REVIEW.md #4, #6).

### T6. Builder: clauses, chips and tokens by keyboard (R5, R7, R8, R30)
- **goal:** every clause and chip operation has a keyboard path through the same methods as the pointer, chips
  and tokens are buttons, and Escape cancels.
- **size / milestones:** L (product about 180 lines; tests about 250). M2, M4.
- **owns:**
  - `ConstructSentence.jsx` and `constructSentence.scss` (sequential);
  - `e2e/a11y/builder.ts` (extend it with clause and chip ops);
  - new `e2e/tests/student/a11y/keyboard-clauses.spec.ts`;
  - `e2e/a11y/inventory.ts` (adds `builder-clause-moving`) and `e2e/a11y/pending.ts` (removals only).
- **deps:** T5.
- **tests first** (`a11y keyboard clauses`):
  - **R5, extended.** A second property with the same harness. The op set adds:
    - editChip(pos, i, text), with Enter;
    - compose(text);
    - lock;
    - discard;
    - placeLocked(anchor) and moveClause(i, anchor);
    - reopen;
    - recycle(basket), on assignment 105 (`c=1&s=1&a=105`);
    - copy, with the context granted `clipboard-read` and `clipboard-write` for the student origin.

    Keyboard and pointer captures are equal, including the export.
  - **R7.** Lock a clause, activate "Move {clause}", then "Place clause here" at each anchor. The field order
    matches the same drop. "Edit this clause" reopens it into the clause input, with the text intact. Escape in
    moving mode changes nothing (design "State machine": `clauseMoving` never changes `sentence`).
  - **R8.**
    - Chips and clause tokens are reachable with Tab and are `button`s.
    - Enter opens an input labelled "Edit word, position {n}". Enter commits.
    - Escape restores the old text and leaves `sentence` unchanged, with no `/translate` request fired (C2).
    - The same holds for staged tokens, by Enter on the token button.
  - **§7 pins (R30, R33):**
    - With a pending draft, mousedown on a slot after the caret commits once and lands the caret at index + 1.
    - Mousedown on a token edits the right token after the draft commits.
    - The lock button folds an in-flight token edit and a draft into one lock.

    Each pin gets a pointer test and a keyboard test.
- **implementation notes:**
  - The chip text `span onClick` (CS:776-782) and the token text `span onMouseDown` (CS:915-921) become
    `<button type="button">`. Keep `onMouseDown={e => this.handleTokenEdit(n, e)}` on the token button, because
    §7 depends on mousedown. Enter and Space then go through `onClick`, which calls `handleTokenEdit(n)` with no
    event.
  - The chip input gets `aria-label="Edit word, position {n}"`. Replace `autoFocus` (CS:764, a `no-autofocus`
    hit) with a ref focus in `componentDidUpdate` keyed on `editingChip`.
  - Moving mode: `movingClause: { id, placed } | null` in component state. It holds the invariant "at most one of
    `selectedWord` and `movingClause` is set".
    - "Move {text}" buttons on locked tiles (staged and placed, CS:970-1007).
    - While moving, render a `<button className="cs__place-clause-btn">` "Place clause here" beside each
      `renderDropZone` (the zones stay `aria-hidden`, CS:1023). The "Clause" button's place gets "Edit this
      clause" while moving a placed clause and `staged` is null (CS:1266-1288).
  - Factor the `setState` bodies of `handleZoneDrop` (CS:636-655) and `handleEditTargetDrop` (CS:680-699) into
    `placeClause(kind, id, anchor)` and `reopenClause(id)`. The drop handlers and the buttons both call them.
    `dragKind` and `movingClauseId` handling stays in the drop handlers.
  - Escape in moving mode clears `movingClause` (a `keydown` handler on the builder root).
  - Hint text (CS:1298-1306): "press the checkmark" becomes "select Lock clause", and "Drag it into the
    sentence" names "Move" too (R29).
  - Add `builder-clause-moving` to the inventory. It must pass at zero violations.
- **verify:** (T6) `npm run test:ci -w gc-student && npm run test:e2e -- --project=student && agent-verify fast`
- **report:** Re-read the diff against §7 in the hand-off.
- **risk:** high. The fragile part of a fragile file (REVIEW.md #6). The §7 pins above are the guard.

### T7. Builder: focus, structure, language, names (R12, R16, R17, R20, R25)
Split from the original T7 by D-8 A (Trevor, 2026-12-07). Announcements, the sequence guard and R23 are T18's.
- **goal:** the builder satisfies the focus successor table, marks German as `de`, has one `main` and real
  headings, and names every control by its visible label.
- **size / milestones:** L (product about 150 lines; tests about 250). M2, M4.
- **owns:**
  - `ConstructSentence.jsx` and `constructSentence.scss` (sequential: T5 → T6 → T7 → T18);
  - new specs in `e2e/tests/student/a11y/`: `focus-builder.spec.ts`, `lang.spec.ts` and `structure.spec.ts`;
  - `e2e/a11y/pending.ts` (removals only).
- **deps:** T6.
- **tests first:**
  - `focus-builder.spec.ts` (R12). One test per row of design.md's "Focus successor table" for the builder:
    place, remove chip, clear position, Clear All, chip commit, chip cancel, chip emptied, lock, discard, delete
    clause, place or move clause, reopen, and cancel clause move with Escape (D-13: S4 left focus dropping to
    `body` there, because the Place buttons unmount; test Escape from a Place button and from the action bar).
    - Each starts from a random reachable state: fast-check over T5's and T6's ops, `numRuns: 5`.
    - Each asserts `document.activeElement` matches the successor's locator and is never `body`.
  - `lang.spec.ts` (R25). After fast-check op sequences, `numRuns: 10`, every element matching the German
    selectors has `closest('[lang]').getAttribute('lang') === 'de'`, and the English ones `'en'`.
    - German: `.cs__word-btn`, the chip buttons and inputs, the token buttons and inputs, `#staged-clause-input`,
      `.cs__clause-text`, `.cs__seg`, `.cs__log-sentence`, `.cs__info-word`, `.cs__paradigm-table td`,
      `.cs__example-de`, the "Wer?" and "Was?" in `.cs__basket-title`.
    - English: `.cs__translation-value`, `.cs__example-en`, `.cs__info-translation`, `.cs__basket-subtitle`.
  - `structure.spec.ts` (`a11y structure (student)`, C11). For every student inventory state:
    - exactly one `h1` (named) and one `main`;
    - no skipped heading level;
    - `AxeBuilder.withRules(['landmark-one-main','landmark-no-duplicate-main','landmark-main-is-top-level','page-has-heading-one','heading-order','empty-heading','empty-table-header'])`
      reports nothing.

    No pending entries: these must all pass when T7 lands.
  - **Names (R16, R17)**, in `focus-builder.spec.ts`:
    - the selected word button has `aria-pressed="true"`, and the others `false`;
    - Recycle's accessible name contains "Recycle Vocab";
    - Export and Copy have names containing any visible text.
- **implementation notes:**
  - **Focus.** Each successor in design.md's table. Use `setState` callbacks and element ids, the same pattern as
    CS:359-362. "Remove chip" picks the next chip, else the previous, else that position's place button.
  - **Language.** `lang="de"` on each German selector above. The info-panel word block (CS:1146, 1154), the
    paradigm tables (CS:1178, 1207) and the example `p` (CS:1447). The `(Actors)` subtitles get `lang="en"`.
  - **Structure.**
    - `<main className="cs__center">` (CS:1243) becomes a `div`.
    - "Translation" and "Sentence" (CS:1246, 1262) become `h2`. The panel and basket titles are re-levelled
      under the page `h1` (`h3` → `h2`, `h4` → `h3`; CS:1138, 1361, 1376, 1391, 1411, 1433).
    - The `.cs__field` `aria-label` (CS:1291-1294) gets `role="group"`, or the label goes. That's the probe's
      `aria-prohibited-attr`.
    - Paradigm tables: the empty `<th>` gets visually hidden text ("Person" or "Case"), and the row labels
      become `<th scope="row">`.
  - **Names and states.**
    - `aria-pressed` on the selected word button (CS:801-810).
    - Recycle's visible text and name agree: "Recycle Vocab" visible, name "Recycle Vocab, {label}" (CS:827).
    - Export and Copy (CS:1115-1130) get `aria-label`s containing any visible text.
    - The disabled ECS Switch keeps `disabled` (exempt).
  - No `announce()` call and no change to `getActions.js`: both are T18's.
  - Remove the `pending.ts` lines this fixes (the probe's `aria-prohibited-attr` on the builder states).
- **verify:** (T7) `npm run test:e2e -- --project=student && agent-verify fast`
- **checks:**
  - The hand-off reviews the diff against §7.
- **risk:** high. `ConstructSentence.jsx` is a risk path, and the focus moves sit beside the §7 handlers.

### T18. Builder: announcements, translation sequence guard, failure text (R21, R22, R23; R12 token row)
Split from the original T7 by D-8 A (Trevor, 2026-12-07). Also carries the token-edit focus row (D-17 A, Trevor,
2026-12-08), about 0.5 h more.
- **goal:** the builder announces results without moving focus, shows only the latest translation, and replaces
  stuck pending text with a visible, announced error. No Rule Engine call is added.
- **size / milestones:** M (product about 100 lines; tests about 200). M2, M4.
- **owns:**
  - `ConstructSentence.jsx` (sequential, after T7);
  - `apps/student/src/actions/HTTP-requests/getActions.js`, only `getTranslation` (lines 146-160) and a new
    `translationSeq` beside `examplesSeq`;
  - new `apps/student/src/actions/HTTP-requests/getActions.test.js`;
  - new `e2e/tests/student/a11y/announce.spec.ts`;
  - `e2e/tests/student/a11y/focus-builder.spec.ts`, only the new token-edit test (D-17);
  - `e2e/a11y/pending.ts` (removals only).
- **deps:** T7, and T3 through it (the announcer).
- **tests first:**
  - `getActions.test.js` (Jest, R22). `jest.mock('axios')`.
    - For every permutation of resolution order for 2 to 5 calls of `getTranslation(text_i)`, exhaustive with
      no fast-check (C5): the last dispatched `GET_TRANSLATION` payload is call n's, and `axios.get` was called
      exactly n times.
    - A rejected call n dispatches `{ translation: null, error: true }`. A rejected stale call dispatches
      nothing.
  - `announce.spec.ts` (`a11y announce (student)`):
    - **R21.** After place, copy, export, word selection, and the translation and examples arriving (routed),
      the `role="status"` region's text matches "{word} placed in position {n}", "Copied to clipboard",
      "Exported gc-export-201.json", "Word info for {word}", "Translation: …" and "3 example sentences ready".
      Focus is unchanged.
    - **R22.** fast-check permutations of 2 to 5 routed `/translate` responses, each held with a random delay
      (`route` awaits a promise). The displayed `.cs__translation-value` and the last announced translation
      equal the last request's. The count of `/translate` requests equals the count of sentence changes.
    - **R23.** With the Rule Engine down, after a placement "Translating…" and "Looking for examples…" give way
      to a visible error message, and the `role="alert"` region carries it.
  - `focus-builder.spec.ts`, **R12 token row (D-17).** In a staged clause, Enter and Escape in a token edit
    leave focus on that token's button; a commit that empties the token leaves it on the clause input. Never
    on `<body>`.
- **implementation notes:**
  - **Token edit focus (D-17).** `handleTokenEditCommit`/`Cancel` (CS:592-610 at 68c1970) queue the successor
    through T7's `queueFocus` and ids, as the chip-edit row does. Only focus changes; the §7 `handleTokenEdit`
    index logic stays untouched.
  - **Announce.** `import { announce } from "../../utils/announcer"`.
    - Placement, copy (CS:320-345), export (CS:276-318), word info loaded (CS:183-185).
    - Translation and examples: announce them when the props change in `componentDidUpdate`. Never add a call,
      and don't add `componentDidUpdate` inputs that change `sentence` or `clauses` (§7).
  - **R22 guard.** `translationSeq` in `getActions.js`, mirroring `examplesSeq` (getActions.js:123-144). The
    empty-text branch also bumps the sequence, so a stale response can't overwrite a cleared sentence.
  - **R23.** CS:1247-1255 and 1452-1456 show "Translation unavailable" or "Examples unavailable" when
    `translation.error` (or an empty `examples` with a matching `query`) arrives, and announce it assertively.
    The spinner (CS:1069) gets `role="status"` and "Loading assignment…" as hidden text.
  - Remove any builder lines still left in `pending.ts`.
- **verify:** (T18) `npm run test:ci -w gc-student && npm run test:e2e -- --project=student && agent-verify fast`
- **risk:** high. Same file, plus `src/actions/HTTP-requests/` (a risk path). The paid-call count is asserted
  (REVIEW.md #9).

### T8. Student pages and reflow (R17, R18, R28, R29)
- **goal:** the picker, the assignment list and Directions expose their states, reflow at 320 px, survive text
  spacing and 200% text, and Directions names both input methods.
- **size / milestones:** M (product about 100 lines; tests about 120). M2, M4.
- **owns:**
  - `apps/student/src/pages/SelectCourse.jsx`, `pages/Assignments.jsx` and `pages/Assignment/Directions.jsx`;
  - `components/AutoComplete/*`, `components/AssignmentCards/index.js` and `components/DataList/{index.js,List.jsx}`;
  - `styles/components/{autoComplete,assignmentCards,dataList}.scss`, `styles/base/button.scss` (after T4), and
    `styles/pages/constructSentence.scss` (after T18; only for 320 px reflow);
  - new `e2e/tests/student/a11y/visual.spec.ts`;
  - `e2e/a11y/pending.ts` (removals only).
- **deps:** T18.
- **tests first** (`a11y visual (student)` and `a11y states (student)`):
  - **R28.** For every student inventory state at 320 px, `document.documentElement.scrollWidth <= 320`
    (tables may scroll inside their container: assert the container has `overflow-x: auto`). Then:
    - With the WCAG 1.4.12 text-spacing stylesheet injected (`line-height: 1.5`, `letter-spacing: .12em`,
      `word-spacing: .16em`, `p { margin-bottom: 2em }`), no element with text has `scrollHeight >
      clientHeight` unless it scrolls.
    - At `html { font-size: 200% }` (20 px root against the 10 px base), the same checks hold at 1280 px.
  - **R17.**
    - The picker's "Next" has `aria-disabled="true"` until a section is chosen, and activating it then does
      not navigate.
    - The three sort buttons carry `aria-pressed`, with exactly one `true`.
  - **R29.** Directions' "How to use" list names both the keyboard and pointer methods (Directions.jsx:55-64).
- **implementation notes:**
  - "Next" stays a `Link`. When nothing is selected, `aria-disabled="true"` and an `onClick` that calls
    `preventDefault` (SelectCourse.jsx:106-123).
  - The sort group: `role="group"` with the "Sort by" text as its label, `aria-pressed` on each button.
    Replace the desktop branch's inline `whiteSpace: "nowrap"` (Assignments.jsx:256-260) so it can wrap.
  - Directions: headings already exist (`h2`, `h3`), so check their level under the page `h1`. Update the
    instruction text.
  - If 320 px reflow needs builder layout changes beyond a media query or two, park with a brief. A layout
    change is "Must park" beyond the colour table, and stage S7 would overrun.
- **verify:** (T8) `npm run test:e2e -- --project=student && agent-verify fast`
- **risk:** medium. The R28 checks are new and may reveal builder reflow work the audit didn't size.

### T9. Student lint gate and M2 close (R3)
- **goal:** the jsx-a11y rules are errors in student lint, no student entry is left in `pending.ts`, and the
  docs describe the keyboard model.
- **size / milestones:** M (about 40 config lines and 80 doc lines). M2, M4.
- **owns:** `apps/student/package.json` (only `eslintConfig`), `e2e/a11y/pending.ts` and
  `apps/student/ARCHITECTURE.md` (§7 keyboard model, §11 accessibility, §9 note on the lint override).
- **deps:** T8.
- **work:**
  - `eslintConfig.rules`: the 14 rules from design.md "Lint rules" as `"error"` (C18: all exist).
  - `overrides`: the §9 legacy files with those rules `"off"`. Those are `components/PhraseBuilder.js`,
    `components/DragAndDrop/**`, `components/Tray/**`, `components/Dictionary/**`, `components/VocabList/**`,
    `components/Passage/**`, `components/FreeForm/**`, `components/WordInfo/**`, `components/PartOfSpeech/**`,
    `components/SearchFilter/**`, `components/Pagination/**`, `components/TabList/**`,
    `components/TwoColumnList/**`, `components/AssignmentTabs/**` and `components/Submission.js`, exactly
    ARCHITECTURE.md §9's table. An override that covers a live file is a finding.
  - Probe: only Navbar and ConstructSentence had live violations, and T3, T6, T7 and T18 fix them. Any left means a
    task missed one. Fix it only if the file is unowned by a later task; otherwise park.
  - `pending.ts` has no `student/` key.
- **verify:** (T9) `npm run lint -w gc-student && agent-verify fast && agent-verify e2e`
- **checks:**
  - `agent-verify e2e`: whose `scripts/contract.sh` step is R32
  - The lead runs `agent-verify full` on the stage branch after merging. That includes the student production
    build, where CRA 5 under `CI=true` turns warnings into errors.
- **risk:** low. Config and docs.

### T10. Admin tokens and focus (R14, R26, R27)
- **goal:** admin colour pairs meet their ratios, rings are opaque and 2 px, the `:invalid` override is gone,
  and the checked radio and selected filter show more than colour.
- **size / milestones:** M. M3, M4.
- **owns:** in `apps/admin/src/`, `styles/**` except `styles/components/dataTable.scss`; new
  `utils/contrast.test.js` (Jest 24); `e2e/a11y/pending.ts` (removals only).
- **deps:** T2.
- **tests first:** `contrast.test.js` as T4's, over admin's `variables.scss`, which has drifted copies of the same
  tokens (`diff` shows only font sizes and line heights differ, plus student-only `$visited-color` and
  `$active-color`).
  - Rows:
    - checked radio: `$orange-40` fill with a `$black-60` border, ≥ 3 against white;
    - selected filter border `$black-60` ≥ 3;
    - focus ring `$blue-40` ≥ 3 on each background;
    - `.disabled-btn` text (the probe's courses entry), if T10 fixes it by token.
- **implementation notes:**
  - Remove `textarea:invalid { box-shadow: none }` (`textarea.scss:16-18`).
  - Radio: `radioInput.scss:12-25`. Ring: `base/button.scss`, `navItem.scss`.
  - The courses `color-contrast` entry: if `.disabled-btn` on a link is meant to look inactive, the honest fix
    is T19's (make it inoperable and `aria-disabled`, which axe exempts). T10 fixes it only if a token change
    meets 4.5:1 without making an inoperable-looking control look active.
- **verify:** (T10) `npm run test:ci -w gc-admin && npm run test:e2e -- --project=admin && agent-verify fast`
- **risk:** low. Global SCSS. `styleguide/` isn't touched (vendored).

### T11. DataTable (R16, R19, R25, R12 row delete)
- **goal:** a native table with real header names, `aria-sort`, item-specific action names, unique ids at every
  width, and a `lang` column prop.
- **size / milestones:** L (`components/DataTable/index.js` is 502 lines with two layouts). M3, M4.
- **owns:** `apps/admin/src/components/DataTable/{index.js,DataTable.md}` and
  `styles/components/dataTable.scss`; new `e2e/tests/admin/a11y/datatable.spec.ts`; `e2e/a11y/pending.ts`
  (removals only).
- **deps:** T10.
- **tests first** (`a11y datatable`), on each list page (`assignments`, `vocablist`, `courses` after a course is
  chosen, `dictionary` after a search), at 1280 and 320:
  - no `[role="grid"]`;
  - every `th` has an accessible name equal to its visible column text, with no `aria-label` override;
  - the sorted column's `th` has `aria-sort`, and the sort control is a `button` inside it;
  - `document.querySelectorAll('[id]')` has no duplicates (C11: axe no longer checks this);
  - each row action's name contains the row's item ("Edit Hund", "Preview Komplexe Sätze…"), and no action is
    named "Config row" or "Edit row" (DataTable:186-329);
  - a column declared `lang: 'de'` renders `lang="de"` on its cells (the prop exists; T19 wires the callers);
  - **R12, row delete:** delete a row on the e2e mock through ModalDialog. After the refetch, focus is on the
    next row's first control, else the previous row's, else the page `h1`.
- **implementation notes:**
  - Drop `role="grid"` (DataTable:62). `<th>` text is the column name; the sort `<button>` sits inside it, and
    `aria-sort` goes on the `th` (DataTable:110-113).
  - One layout across widths: hide the table at narrow widths with CSS only (`display: none`), so ids stay
    unique. Or give the mobile copy distinct ids (`${row.id}-m`). Choose whichever keeps the existing visual.
  - The action names (DataTable:186-329) come from the row's display column.
  - Update `DataTable.md` to describe the new props and the a11y contract.
  - **Don't touch `apps/admin/styleguide/`.** In the hand-off, name its rebuild
    (`cd apps/admin && npx styleguidist build`) as a step for Trevor (stage S8).
- **verify:** (T11) `npm run test:e2e -- --project=admin && agent-verify fast`
- **risk:** medium. A shared design-system component on every list page.

### T12. SearchFilter, Search, TabList, modals, PositionCard (R10-R12, R16-R18, R21, R23, R25)
- **goal:** filters keep focus, search is labelled and says "No results", tabs follow the ARIA pattern, modals
  trap focus and name their close buttons, and position moves keep focus and are announced.
- **size / milestones:** L. M3, M4.
- **owns:**
  - in `apps/admin/src/`:
    - `components/{SearchFilter,AutoComplete,TabList,ModalPreview,DictionaryModal,ModalDialog,PositionCard,MenuButton,VocabPreview,Pagination}/`;
    - `forms/assignments/Positions.jsx`;
    - new `utils/announcer.js` and `utils/announcer.test.js` (C13);
  - new `e2e/tests/admin/a11y/focus.spec.ts` and `e2e/tests/admin/a11y/announce-search.spec.ts`;
  - `e2e/a11y/pending.ts` (removals only).
- **deps:** T11.
- **tests first:**
  - `announcer.test.js`: as T3's student one. Also, regions are created once if `#gc-announcer` is missing.
  - `focus.spec.ts` (`a11y focus (admin)`):
    - **R11.** DictionaryModal, ModalPreview and ModalDialog each keep Tab inside while open. Escape closes
      them, and focus returns to the opener.
    - **R10.** On a TabList (the vocab list form's `VocabPreview`), the arrow keys move focus and
      `aria-selected` together, and a click selects (`TabList:28-60` today handles keys only through a
      document listener, and only when focus is already on a tab).
    - **R12.**
      - Moving position 3 up keeps focus on that card's "Move position 2 up" button, or "down" when "up" is
        gone (design table).
      - Toggling a filter leaves focus on the toggled button. Today `key={uuid()}` remounts it
        (`AssignmentFilter.jsx:33,64`, `AppliedFilters.jsx:21-98`).
      - Each assignment step heading (Positions only; T13 does the rest) receives focus.
  - `announce-search.spec.ts`:
    - **R21.** A search announces "{n} results".
    - **R23.** A search with no match shows and announces "No results", not an endless spinner.
    - **R21.** A reorder announces "Moved to position 2 of 6".
- **implementation notes:**
  - Stable keys from the item's id or label instead of `uuid()` in every SearchFilter file.
  - `aria-expanded` on the filter toggle, `aria-pressed` on the filter buttons.
  - `AutoComplete/Search.jsx:32-38` gets a visible or programmatic label.
  - TabList: roving `tabIndex`, `onKeyDown` on the tablist (not `document`), click sets the index,
    `aria-controls`.
  - Named close buttons: `ModalPreview:30`, `DictionaryModal:58` and the ModalDialog buttons.
  - `lang="de"` on the spelling heading in `DictionaryModal/WordView.jsx:30` (R25; the audit row).
  - PositionCard: "Move position {n} up" and "down" (PositionCard:31-38) with stable `name`s instead of
    `uuid()` (PositionCard:47, 79). Positions.jsx: after a move, focus follows the card (its `id` is from the
    position index after the move), and announce.
  - `utils/announcer.js`: a drifted copy of the student one. It creates the regions if missing; T13 moves them
    into the layout.
- **verify:** (T12) `npm run test:ci -w gc-admin && npm run test:e2e -- --project=admin && agent-verify fast`
- **risk:** medium. Many shared components, and `AutoComplete/` is a drifted copy of the student's (REVIEW.md #5).
  Student AutoComplete belongs to T8; say in the hand-off whether it needs the same label fix.

### T13. Admin shell: live region, route and step focus, structure (R13, R15, R20, R21)
Split from the original T13 by D-8 A (Trevor, 2026-12-07). Form fields are T19's.
- **goal:** one persistent live region announces alerts across the four-beat redirect, route and step changes
  focus their headings, the skip link works, and every page has one `h1` and one `main`.
- **size / milestones:** L (product about 150 lines across about 25 files, mostly one-line focus targets; tests
  about 200). M3, M4.
- **owns** (in `apps/admin/src/`):
  - `components/{Alert,PageTemplate,Navbar,Header,MainContainer,NavItem}/`;
  - `layout/MainLayout.jsx` and `layout/NoLayout.jsx`;
  - `pages/error/` (NotFound, BrowserNotSupported);
  - `utils/announcer.js` (after T12; removes the fallback);
  - the step-heading markup and its `focus()` call in each `forms/**` step file, except
    `forms/assignments/Positions.jsx` (T12). This is *sequential* with T19, which owns `forms/**` next;
  - new specs in `e2e/tests/admin/a11y/`: `announce.spec.ts`, `structure.spec.ts` and `focus-steps.spec.ts`;
  - `e2e/a11y/pending.ts` (removals only).
- **deps:** T12.
- **tests first:**
  - `announce.spec.ts` (`a11y announce (admin)`), **R21.** Save a new course (`A11Y Course <n>`). After the
    redirect, the persistent `role="status"` region contains "Success: …" and focus is on the page `h1`, not
    `#alertmsg`. A warning alert (assignment step 0 with no course) reaches the region too.
  - `focus-steps.spec.ts`:
    - **R13.** After each admin route change (dashboard → a list → add), the focus is the `h1`.
    - **R13.** In the assignment, dictionary and vocab list forms, each step change focuses an `h2`
      (`tabIndex="-1"`) that names the step.
  - `structure.spec.ts` (`a11y structure (admin)`): as T7's, over every admin inventory state. It includes the
    skip link: the first tabbable element in document order is "Skip to main content", and Enter on it focuses
    `#main` (R15).
- **implementation notes:**
  - `MainLayout` renders the region pair once (`#gc-announcer`, role `status`, and an alert twin). A connected
    child mirrors `state.alert.message` into them: `error` goes assertive, the rest polite. `announcer.js`
    finds them by id and drops T12's create-if-missing fallback.
  - `Alert` keeps its banner but loses `aria-live`, `role` and the `focus()` call (Alert:22-26, 32). The
    four-beat write order is untouched.
  - `PageTemplate:16`: focus `#page-title` (the `h1` in `Header:11`, given `tabIndex="-1"`).
  - Skip link (Navbar:40): `href="#main"`, with `MainContainer:6` getting `id="main" tabIndex="-1"`.
  - Step headings: each `document.getElementById(...).focus()` in `forms/` (assignments:
    `GeneralInfo.jsx:22`, `Directions.jsx:8`, `Vocab.jsx:50`, `Passage.jsx:12`, `FreeForm.jsx:12`,
    `Publish.jsx:12`; dictionary: `Shared.jsx:24`, `Noun.jsx:11` and the other POS files; vocabList:
    `VocabList.jsx:46`, `Intermediary.jsx:7`) targets an `h2 tabIndex="-1"` whose text names the step. Change
    nothing else in those files; T19 follows.
  - NotFound (`pages/error/NotFound.jsx`, `NoLayout`): a `main` and a skip link.
- **verify:** (T13) `npm run test:ci -w gc-admin && npm run test:e2e -- --project=admin && agent-verify fast && agent-verify e2e`
- **checks:**
  - `agent-verify e2e`: the cross-app flow plus R32's contract check
- **risk:** high. Alert and PageTemplate are on every admin page, and the four-beat redirect depends on alert
  timing (REVIEW.md #10).

### T19. Admin form fields: labels, errors in code, language (R17, R18, R21, R24, R25)
Split from the original T13 by D-8 A (Trevor, 2026-12-07).
- **goal:** every field is labelled and reports errors in code, German is marked, bulk-import rows are
  announced, and disabled-looking controls are inoperable.
- **size / milestones:** L (product about 150 lines across about 25 files; tests about 150). M3, M4.
- **owns** (in `apps/admin/src/`):
  - `components/{CheckboxInput,RadioInput,SingleInput,Textarea,DatePicker,Dropdown,FormContainer,DataList,PartOfSpeech}/`;
  - `forms/**` except `forms/assignments/Positions.jsx` (sequential, after T13);
  - `pages/**` except `pages/error/`;
  - new `e2e/tests/admin/a11y/forms.spec.ts`;
  - `e2e/a11y/pending.ts` (removals only).
- **deps:** T13.
- **tests first** (`forms.spec.ts`, `a11y forms (admin)`):
  - **R24.** Advance the assignment form from GeneralInfo with no course. The course field has
    `aria-invalid="true"` and an `aria-describedby` pointing to visible text, and the alert names the step and
    the field.
  - **R18.** Every visible input, select and textarea on the inventory's form states has a label from
    `label[for]`, a wrapping `label`, or `aria-labelledby` that points to visible text. A placeholder doesn't
    count.
  - **R17.** With nothing selected, the disabled-looking Edit link and Delete button on courses, modules and
    sections (`Courses.jsx:108-145`, `Modules.jsx:147,171`, `Sections.jsx:147,171`) have
    `aria-disabled="true"` (or `disabled` on the button) and do nothing when activated.
  - **R25.** On `dictionary-view`, a word's spelling and the noun paradigm cells have
    `closest('[lang]').lang === 'de'`, and the dictionary list's spelling column cells do too.
  - **R21.** A dictionary bulk-add lookup (Rule Engine fixtures) announces each row's result through the
    persistent region.
- **implementation notes:**
  - R24: the validation in `forms/assignments/index.js:107-137` keeps raising its alert. It also records the
    invalid field names in component state, passed to the step, so the inputs render `aria-invalid` and
    `aria-describedby`. No reducer, payload-builder or `xOptions`/`xSelection` change, and the four-beat order
    stays.
  - Lint: label the inputs in the 5 components and 8 form and page files the probe listed (Baseline).
  - Missing `lang="de"`: `pages/dictionary/ViewWord.jsx:21`, `components/PartOfSpeech/Article.jsx:33` and
    `forms/dictionary/Noun.jsx:72`. Also set the DataTable `lang` prop (T11) on spelling columns in the pages.
  - Bulk add (`pages/dictionary/BulkAddWords.jsx`): label the input (:285) and `announce()` each row result.
  - Remove the courses `color-contrast` line from `pending.ts` if T10 didn't: inoperable controls with
    `aria-disabled` are exempt.
- **verify:** (T19) `npm run test:ci -w gc-admin && npm run test:e2e -- --project=admin && agent-verify fast`
- **risk:** high. `forms/` holds the payload paths (REVIEW.md #10), and the input components are on every form.

### T17. Accessibility footer link (R35, D-6 B)
- **goal:** an "Accessibility" link to `https://accessibility.ufl.edu/` in both apps' footers, on every page and
  in both layouts.
- **size / milestones:** S. M4.
- **owns:**
  - `apps/student/src/components/Footer/index.js` and `apps/admin/src/components/Footer/index.js`;
  - `styles/components/footer.scss` in both apps;
  - `layout/NoLayout.jsx` in both apps, so NotFound shows the footer too (C15), after T3 and T13;
  - `e2e/tests/student/a11y/axe.spec.ts` and `e2e/tests/admin/a11y/axe.spec.ts`, adding a footer test (an
    exception to "new files only", as tasks.md T17 asks).
- **deps:** T3, T19 (T13 through it; serial before T14 in S12).
- **tests first:** in each `axe.spec.ts`, a `test` that loops over every inventory state at both widths. It
  asserts `getByRole('contentinfo').getByRole('link', { name: 'Accessibility' })` exists with
  `href="https://accessibility.ufl.edu/"`.
- **implementation notes:** a plain `<a href>` with visible text "Accessibility". Student keeps its "Report Bug"
  link. If the link opens a new tab, its name says so. No new route.
- **verify:** (T17) `npm run test:e2e -- -g a11y && agent-verify fast`
- **risk:** low.

### T14. Admin lint gate, admin reflow, M3 close (R3, R28)
- **goal:** the jsx-a11y rules are errors in admin lint, admin reflows at 320 px, and `pending.ts` is empty.
- **size / milestones:** M. M3, M4.
- **owns:** `apps/admin/package.json` (only `eslintConfig`), new `e2e/tests/admin/a11y/visual.spec.ts`,
  `e2e/a11y/pending.ts` and `apps/admin/ARCHITECTURE.md` (an accessibility section). For reflow fixes found by
  `visual.spec.ts`: admin `styles/**`, which is free by S12. Also `apps/admin/src/components/DataTable/index.js`
  (T11's), only to add `aria-labelledby` to the 4 select checkboxes (lines 221, 302, 383, 414 at c44959a) that
  `jsx-a11y/control-has-associated-label` flags, pointing at their existing label text so the accessible names
  stay the same (D-37 B, Trevor, 2026-12-09). The rule keeps no options.
- **deps:** T9, T17, T19.
- **tests first:** `visual.spec.ts` as T8's, over the admin inventory. Data tables may scroll inside an
  `overflow-x: auto` container (R28).
- **work:**
  - The 14 rules as `"error"`. Admin has no legacy override.
  - `pending.ts` ends as `export const PENDING = {}` with the header comment kept.
  - If reflow needs component changes beyond SCSS, park with a brief rather than reach into T11 to T13 or T19's files.
- **verify:** (T14) `npm run lint -w gc-admin && agent-verify fast && agent-verify e2e`
- **checks:**
  - The lead runs `agent-verify full` after merging (both production builds, sequentially).
- **risk:** medium. Admin lint gates on errors, so a missed violation turns CI red. The probe's list is the
  checklist.

### T20. Admin follow-ups: alert announced from the 404, AutoComplete Escape (R10, R21; D-30 B, D-31 A)
Added at the 2026-12-09 check-in (D-31 A, Trevor): S10 review finding F5, accepted as a follow-up by D-30 B,
and the AutoComplete Escape bug from the S10 journal. Both land before Trevor runs T15's checklist.
- **goal:** a backend alert that arrives while no MainLayout is mounted is still announced once, and Escape in
  an admin AutoComplete never opens a list.
- **size / milestones:** S (product about 25 lines; tests about 80). M3, M4.
- **owns** (in `apps/admin/src/`, after T14):
  - `components/Alert/AlertAnnouncer.js` (T13's);
  - `layout/NoLayout.jsx` (T13's, then T17's);
  - `components/AutoComplete/Dropdown.jsx` (T12's);
  - new `e2e/tests/admin/a11y/followups.spec.ts`. `announce.spec.ts` stays as T13 left it.
- **deps:** T14 (first of S13's four, before T21; D-36 B).
- **tests first** (`followups.spec.ts`, `a11y followups (admin)`):
  - **F5 (R21).** The review's D6 journey (`.agent/review/ship-title-ii-ada-s10/zz-review-s10-delta.spec.ts`):
    `/admin/nope` → Home → Courses → `/admin/courses/add`, submit with the POST held about 2 s, go Back to the
    404 before it answers, then Home. The success text reaches `#gc-announcer` exactly once. Also an unmatched
    sub-path (`/admin/courses/x`) with a held write.
  - **F1 pin.** An alert already shown before a route change is not announced again on the next page.
  - **Escape (R10).** On the add-assignment course field with no list open, Escape leaves no suggestion list
    rendered, and the controls below stay reachable by pointer. With a list open, Escape closes it.
- **implementation notes:**
  - F5: keep the last-seen alert in module scope in `AlertAnnouncer.js`. A mounting announcer announces an alert
    that has a message and differs from the module's last-seen one. The first mount on page load only records.
    Mount `<AlertAnnouncer />` in `NoLayout.jsx` too. Unmatched sub-paths that render no layout may need the
    module-scope check alone; if they need a file in `routes/`, park with a brief.
  - Escape: `shouldRenderSuggestions` returns true only once the user has typed or focused with an explicit open
    (arrow key), following react-autosuggest's `reason` argument. Don't change `updateSearch` or the
    `controlUpdate` payloads.
  - The student AutoComplete is a drifted copy (REVIEW.md #5). Say in the hand-off whether it has the same bug;
    don't fix it here.
- **verify:** (T20) `npm run test:e2e -- --project=admin && agent-verify fast`
- **risk:** medium. AlertAnnouncer is on every admin page, and the course AutoComplete feeds the assignment form.

### T21. Admin required fields: marked invalid, with a visible message (R24; D-34 C, D-36 B)
Added at the 2026-12-09 check-in. S11 review F2 (Medium), accepted as a follow-up by D-34 C, fixed the way its
option A describes.
- **goal:** when Next or Submit is blocked because a native-`required` field is blank (or otherwise fails
  native validation), every such field carries `aria-invalid="true"` and an `aria-describedby` to a visible
  message under it, and both clear once the field is valid again. Any admin form, single- or multi-page.
- **size / milestones:** M (product about 60 lines; tests about 150). M3, M4.
- **owns** (in `apps/admin/src/`, after T20): `components/{FormContainer,SingleInput,Textarea,CheckboxInput,RadioInput,DatePicker}/`,
  and the new `e2e/tests/admin/a11y/required-fields.spec.ts`. `forms.spec.ts` stays as T19 left it.
- **deps:** T20 (serial in S13).
- **tests first** (`required-fields.spec.ts`, `a11y required fields (admin)`):
  - The review's "probe C4" (`.agent/review/ship-title-ii-ada-s11/zz-review-s11-codex.spec.ts`): Next on the
    add-assignment General Info step with Course blank, then the field has `aria-invalid="true"`, its
    `aria-describedby` resolves to visible text, and the AX tree reports it invalid.
  - The same for one single-page form (add course, Name blank, Submit) and one text area.
  - Typing a valid value clears `aria-invalid` and removes the message; the step advances as before.
  - T19's R24 path (unmatched course text) still behaves as `forms.spec.ts` pins it: no double message.
- **implementation notes:**
  - Keep `reportValidity()`: the browser bubble stays. After it fails, mark `form.querySelectorAll(":invalid")`;
    the fields' own `invalid` events (React's `onInvalid`) are the other route. Either is fine inside owned files.
  - The visible message uses the look of T19's General Info errors (`reg--sm mt-5`, GeneralInfo.jsx:110-114),
    so no new visual pattern; the text is "<Label> is required." for `valueMissing`, else the browser's
    `validationMessage`. Trevor signs off on it in the T15 audit's colour/visual row.
  - Fields rendered by AutoComplete (T20's `Dropdown.jsx`) get `aria-invalid` from the FormContainer pass and
    their message from the form level, or park with a brief if that needs `Dropdown.jsx`.
  - Converting a function component in owned files to a class is allowed (house rule: no hooks).
- **verify:** (T21) `npm run test:e2e -- --project=admin && agent-verify fast`
- **risk:** medium. FormContainer and the inputs are on every admin form; payloads and step logic must not change.

### T22. Admin S11 Low follow-ups (R19, R21, R23; D-35 B, D-36 B)
Added at the 2026-12-09 check-in. The six Low findings of the S11 delta review
(`.agent/review-title-ii-ada-s11.md`, "New findings"), each with a failing repro in
`.agent/review/ship-title-ii-ada-s11/`.
- **goal:** bulk-add announcements arrive once, in order, as each row finishes; a failed course GET doesn't hide
  the assignments; repeated vocab words get unique row keys; failed lookups are announced as alerts.
- **size / milestones:** M (product about 70 lines; tests about 150). M3, M4.
- **owns** (in `apps/admin/src/`, after T21): `pages/dictionary/BulkAddWords.jsx`, `pages/assignments/Assignments.jsx`,
  `forms/vocabList/VocabList.jsx`, and the new `e2e/tests/admin/a11y/s11-followups.spec.ts`.
- **deps:** T21. First in S14 (D-42 A): S13 merged at T21 with T22 parked on D-41.
- **tests first** (`s11-followups.spec.ts`, `a11y s11 follow-ups (admin)`), ported from the review repros:
  - **D2** ("repro D2"): Import while lookup "Ready" lines are still queued, then no "Ready" line after the first "Added".
  - **X1** ("repro X1"): Analyze right after "Import complete." and every import row is still announced (10 of 10).
  - **X2** ("repro X2"): with the second POST held, the first row's "Added" is announced before it answers.
  - **X3** ("repro X3"): `GET /course` refused, then the assignments still list; the banner shows the course error.
  - **X4** ("probe X4"): a `/vocab` answer repeating a noun gives no duplicate-key console warning, and both rows render.
  - **X5** ("repro X5"): Rule Engine refused, then "Analysis failed" reaches the alert region, not `#gc-announcer`.
- **implementation notes:** the review's suggested fixes. D2/X1/X2 share one: two timer lists (lookup, import);
  `handleAnalyze` and `handleImport` cancel only the lookup list; each row queues its own announcement when it
  finishes, at max(now + 300 ms, last scheduled + 150 ms), after the interceptor's banner; unmount clears both.
  X3: the two GETs independent. X4: key by occurrence (`${posid}-${n}`). X5: `assertive` for `analyze-error`
  rows; one assertive summary when every row fails is acceptable. Payloads and the four-beat order don't change.
- **finishing in S14 (D-41 A, D-42 A):** the tests (81f92f4, branch `worktree-agent-a186e32e554cc78ab`) and the code
  (b588cd1, branch `worktree-agent-a48b1f060ab4fd4a6`) are written; admin e2e there is 683 passed, 1 failed. The one
  failure is T19's `e2e/tests/admin/a11y/forms.spec.ts:776`, which pins "Quarkel: Analysis failed" in `#gc-announcer`.
  A test-writer changes that test to expect the failing row exactly once in the alert region and not in
  `#gc-announcer` (D-41 A, R21); then the lead merges both branches into the S14 ship branch and runs verify.
- **verify:** (T22) `npm run test:e2e -- --project=admin && agent-verify fast`
- **risk:** low-medium. Announcement timing only, plus one key change in a DataTable-fed list.

### T23. Admin part-of-speech views: Article blank page, Noun case cells (D-36 B)
Added at the 2026-12-09 check-in from the S11 journal quirk. Not a WCAG finding, but T15's audit opens every
dictionary view, and the Article bug blanks the app.
- **goal:** opening a seeded article ("der") from the dictionary renders its view, and a noun view's case cells
  keep the article ("des Hundes").
- **size / milestones:** S (product about 15 lines; tests about 60). M4.
- **owns** (in `apps/admin/src/`, after T22): `components/PartOfSpeech/Article.jsx`, `components/PartOfSpeech/Noun.jsx`,
  and the new `e2e/tests/admin/pos-views.spec.ts`.
- **deps:** T22 (serial in S14, D-42 A).
- **tests first** (`pos-views.spec.ts`): the seeded article's view shows its heading and no page error;
  a seeded noun's genitive singular cell reads with its article; the Edit link still carries the article-less
  forms it carries today (the edit form's input is unchanged).
- **implementation notes:** Article.jsx:17 reads `props.singular.length` and capitalizes gender/case without a
  guard; guard them for the shapes the mock seeds. Noun.jsx `pluralityObj` rewrites `props.singular`/`plural`
  in place; build a new object instead. Check the mock data before guessing shapes.
- **verify:** (T23) `npm run test:e2e -- --project=admin && agent-verify fast`
- **risk:** low. View-only; the Edit link's state must stay as it is.

### T24. Admin unknown sub-paths render NotFound (D-39 A)
Added at the 2026-12-09 check-in from the S12 journal lesson and review probe. Not a WCAG finding on its own, but
a mistyped admin URL shows a page with no heading, landmarks, footer or 404 message, and T15's audit would meet it.
- **goal:** an unknown path under a known admin section (`/admin/dictionary/nope`, `/admin/courses/nope`, and the
  same under sections, vocab lists and assignments) renders the same NotFound page, in `NoLayout`, that
  `/admin/nope` renders today; every known route renders as before.
- **size / milestones:** S (product about 20 lines; tests about 40). M4.
- **owns** (in `apps/admin/src/`, after T23): `routes/index.js`; in `e2e/`, new inventory states in
  `e2e/a11y/inventory.ts` (a harness file, editable under D-9 A) and the new `e2e/tests/admin/routes.spec.ts`.
- **deps:** T23 (S13 merged, or S14 stacked on it).
- **tests first:**
  - `routes.spec.ts` (`admin routes`): for one unknown sub-path per section, the NotFound heading shows, there is
    exactly one `main` and one `contentinfo`, and the footer's Accessibility link is present; each section's index
    and one deeper known route (`/admin/dictionary/add`, `/admin/assignments/add`) still render their page heading.
    The review probe (`.agent/review/ship-title-ii-ada-s12/zz-review-s12-admin-subpath.spec.ts`) shows the shape.
  - Add `/admin/dictionary/nope` (and at most one more section) to the admin inventory, with a `ready` locator on
    the NotFound heading. As a new state it must pass axe, `structure.spec.ts`, `footer.spec.ts` and the admin
    `visual.spec.ts` with no `pending.ts` entry.
- **implementation notes:** each section's `Route` (`path="/admin/<section>"`) renders a `React.Fragment` of exact
  `RouteContainer`s, so an unknown sub-path matches the section and renders nothing; the outer `Switch` never
  reaches its NotFound fallback. Replace each `React.Fragment` with a `Switch` that ends in the same
  `<RouteContainer component={NotFound} layout={NoLayout} />` (react-router-dom 5). Keep the `/admin` prefixes and
  `package.json` `homepage` exactly as they are (AGENTS.md: change both or neither).
- **verify:** (T24) `npm run test:e2e -- --project=admin && agent-verify fast`
- **risk:** low. Routing only; every existing route keeps its path and layout, and the admin e2e suite covers them.

### T15. Manual audit checklist (R1, R34; D-5 A)
- **goal:** a checklist Trevor can run in a day, covering what no automated check covers.
- **size / milestones:** M (docs). M4.
- **owns:** `docs/accessibility/manual-checklist.md`. `manual-results-<date>.md` is Trevor's.
- **deps:** T14, T23, T24 (after T24 in S14; D-36 B, D-39 A). The checklist covers T24's new inventory state.
- **content:**
  - One row per inventory state × method:
    - keyboard only;
    - NVDA with Firefox and with Chrome;
    - VoiceOver with Safari, on macOS and iOS;
    - 200% and 400% zoom;
    - the text-spacing bookmarklet;
    - Windows high contrast;
    - a voice-control spot check.
  - The rows axe can't judge:
    - R1;
    - R16's meaningful names;
    - R29's wording, including the instructor-authored directions note (C21);
    - R30's 2.5.2 behaviour;
    - colour sign-off for T4's and T10's changes.
  - Each row has a pass, fail or N/A column, a notes column and a "found by" date. Results go in
    `manual-results-<date>.md` in the same format.
- **verify:** (T15) `agent-verify fast`
- **report:** Review that every inventory state appears in the checklist.
- **risk:** low.

### T25. Claude's automated checklist pass (R1, R34; D-45 A)
Added at the 2026-12-28 re-plan. D-45 A supersedes D-5 A: Claude fills the checklist cells headless Chromium can
check, and Trevor adds NVDA + Chrome, real Windows high contrast and C1-C9 by day.
- **goal:** a first `docs/accessibility/manual-results-<date>.md` (the run's date), in the checklist's own table
  format, with every automatable cell filled from evidence and every failure reproducible.
- **size / milestones:** M (a recorder of about 300 lines, plus the results document). M4.
- **owns:** new `e2e/manual-auto/**` (its own `playwright.config.ts` and recorder spec, outside every project's
  `testDir`, so `npm run test:e2e` never runs it) and new `docs/accessibility/manual-results-<date>.md`. Reads,
  never edits, `e2e/a11y/inventory.ts`, `e2e/a11y/fixtures/` and the checklist. Writes run output only under the
  gitignored `e2e/test-results/manual-auto/`. No file under `apps/`, `e2e/tests/` or `e2e/a11y/` changes, and no
  dependency is added (Playwright 1.64.1 has everything below).
- **deps:** T15 (S14, merged).
- **method, per inventory state** (each state's `ready` locator, the Rule Engine refused or answered from the
  fixtures exactly as `axe.spec.ts` does; requests to non-local hosts aborted):
  - **Kbd:** Tab from the document start until focus wraps or 200 stops; record each stop's role and accessible
    name, and whether a focus indicator is drawn (computed outline or box-shadow differs from the unfocused
    state). F if an interactive element in the accessibility tree is never reached (unless reached by the
    arrow keys of a composite widget the checklist names), if focus stops showing, or if focus cycles without
    returning to the start (a trap); Escape must close any dialog or open list the state shows.
  - **200% / 400%:** viewport 640 x 400 and 320 x 256 CSS px (the same CSS width as 200% and 400% of 1280).
    F if the page scrolls horizontally outside a data table, or a visible element's text is clipped
    (`scrollWidth > clientWidth` with overflow hidden or clip) or covered (`elementFromPoint` at its centre is
    another element).
  - **Spacing:** inject the WCAG 1.4.12 values (line height 1.5, paragraph spacing 2em, letter spacing 0.12em,
    word spacing 0.16em, all `!important`) at 1280; the same clip and cover checks; save a screenshot.
  - **WHC:** `emulateMedia({ forcedColors: 'active' })` at 1280; screenshot; the agent reviews each image for
    controls, borders, focus rings and selected states that vanish. Cells say "emulated forced colours", never
    "Windows".
  - **M2-M4:** the state's ARIA snapshot (`locator('body').ariaSnapshot()`); the agent reviews button and control
    names against M2-M4's pass criteria.
  - **M8:** the mouse sequence in the checklist ((a) empty input, (b) typed `denn`); (b) is "F (D-44 C)".
  - **M10, M11:** focus-ring screenshots on the listed states; grayscale (`filter: grayscale(1)`) screenshots.
  - **C1-C9:** screenshots of the listed elements with Claude's notes; the sign-off cells stay blank for Trevor.
- **results file:** the checklist's columns and row order. Automated cells are P, F or N/A followed by
  "(auto)"; WHC "(emulated)"; NVDA-Ch, WHC-on-Windows and C1-C9 sign-off blank for Trevor; NVDA-FF, VO-iOS, M9
  and voice control "not tested (D-45 A)"; VO-mac blank (Trevor's, optional). A header gives the Chromium and
  Playwright versions, the commit and the date. Each F has a note with the steps and the screenshot or focus-order
  file name. Where the recorder can't decide (an unusual widget, an ambiguous image), the cell says "?" with a
  note: never a P it didn't check.
- **verify:** (T25) `agent-verify fast && npm run test:e2e -- -c manual-auto/playwright.config.ts`
  (the recorder runs to completion: it records failures, it doesn't assert on them); the results file has all 72
  state rows.
- **report:** the list of Fs, grouped by likely cause, as candidate fix tasks for the check-in before S16. No
  fixes in this task.
- **risk:** medium in what it claims: a P from the recorder is weaker than a human's. Every automated cell is
  labelled, and the ACR (T16) cites them as automated evidence.

### T26. Admin date picker: focus rings and input names (2.4.7, 1.3.1, 2.5.3; D-47 A)
Added at the 2026-12-28 re-plan from T25's candidate fixes 1 and 3 (`manual-results-2026-12-28.md`).
- **goal:** on `admin/assignments-add-step-5-published`, every calendar day, both date inputs and the two month
  buttons draw a focus outline or box-shadow (not only a colour or border change), and the two date inputs are
  named "Start Date" and "End Date", not their shared placeholder.
- **size / milestones:** S (product about 30 lines; tests about 60). M4.
- **owns:** `apps/admin/src/components/DatePicker/index.js`, `apps/admin/src/styles/components/datePicker.scss`,
  new `e2e/tests/admin/a11y/datepicker.spec.ts`.
- **deps:** T25 (S15 merged).
- **tests first:** `datepicker.spec.ts` (title holds `a11y`): reach the state as `inventory.ts` does; the inputs
  are found by `getByRole('textbox', { name: 'Start Date' })` and `'End Date'`; Tab to each input, open the
  calendar, and for a calendar day, each input and each month button, the focused element draws a ring: a
  computed `outline-style` other than `none` with a width of at least 2px, or a focused `box-shadow` that is not
  `none`, and no ancestor with `overflow: hidden` clips it (screenshot the element's box plus 4px). Don't reuse
  T25's `indicator()` as is: the S15 review showed it passes a focus that only removes a shadow, or an outline
  clipped by its parent.
- **implementation notes:** react-dates 20.2.0's `DateInput` uses `aria-label={ariaLabel ?? placeholder}`
  (`node_modules/react-dates/lib/components/DateInput.js:316`), so pass `ariaLabel="Start Date"` and
  `"End Date"` to the two `SingleDatePicker`s; keep the `<label>`s and ids. Focus rules go in `datePicker.scss`
  with the admin focus token T10 added. Never edit `apps/admin/styleguide/` (vendored).
- **verify:** (T26) `agent-verify fast && npm run test:e2e -- --project=admin`
- **risk:** low. Styles and two props; admin `visual.spec.ts` captures no focused date control (check it still passes).

### T27. Admin forced-colours states (WHC; D-47 A)
Added at the 2026-12-28 re-plan from T25's candidate fix 4 (admin rows).
- **goal:** under forced colours, a checked radio, the selected tab, an unavailable (`.disabled-btn`) button and an
  unavailable page button (`aria-disabled`, added from the S15 review) each differ from their plain state in a property forced colours keep (border style or width, outline, text
  decoration, or a different system colour such as `Highlight` or `GrayText`).
- **size / milestones:** S (product about 50 lines of SCSS; tests about 90). M4.
- **owns:** `apps/admin/src/styles/components/radioInput.scss`, `apps/admin/src/styles/components/tabList.scss`,
  `apps/admin/src/styles/base/button.scss`, `apps/admin/src/styles/components/pagination.scss`, new `e2e/tests/admin/a11y/forced-colors.spec.ts`.
- **deps:** T26 (serial in S16).
- **tests first:** `forced-colors.spec.ts` (`a11y`): `page.emulateMedia({ forcedColors: 'active' })`; on
  `admin-dictionary-edit` (checked radio), `admin-vocablist-edit` (selected tab), `admin-courses` (unavailable
  button) and `admin-dictionary` ("Page 1 of 4": the unavailable previous-page button against the usable next), compare the computed border, outline, text-decoration and colour of the selected element with a plain
  sibling; at least one must differ. Without forced colours the same pages render as before (`visual.spec.ts`).
- **implementation notes:** every rule goes inside `@media (forced-colors: active) { ... }` in the partial that
  styles the state, so nothing changes outside forced colours. Use system colours (`Highlight`, `GrayText`,
  `CanvasText`), not palette tokens.
- **verify:** (T27) `agent-verify fast && npm run test:e2e -- --project=admin`
- **risk:** low. Rules apply only in forced colours.

### T28. Student forced-colours states (WHC; D-47 A)
Added at the 2026-12-28 re-plan from T25's candidate fix 4 (student rows).
- **goal:** under forced colours, the selected sort button, the selected basket word, the current-page nav link
  and an unavailable (`.disabled-btn`) button each differ from their plain state as in T27.
- **size / milestones:** S (product about 40 lines of SCSS; tests about 80). M4.
- **owns:** `apps/student/src/styles/base/button.scss`, `apps/student/src/styles/pages/constructSentence.scss`,
  `apps/student/src/styles/components/navbar.scss`, new `e2e/tests/student/a11y/forced-colors.spec.ts`.
- **deps:** T27 (serial in S16).
- **tests first:** as T27, on `student-assignments-modules` (sort button), `student-builder-word-selected`
  (basket word; the Rule Engine refused or from fixtures, as `axe.spec.ts` does), `student-course-picker-empty`
  (current page link, and the unavailable Next).
- **implementation notes:** as T27. CSS only: nothing in `ConstructSentence.jsx` changes (`ARCHITECTURE.md` §7).
- **verify:** (T28) `agent-verify fast && npm run test:e2e -- --project=student`
- **risk:** low.

### T29. Admin "Filters" button named "Filters" (2.5.3; D-47 A)
Added at the 2026-12-28 re-plan from T25's candidate fix 2. **Runs by day, not in a night stage:** five existing
specs find the button as "Filter menu", and editing them needs Trevor's test-edit override, which Hawthorne's
preflight refuses.
- **goal:** both Filters buttons (desktop and mobile) are named "Filters", which contains the visible label.
- **size / milestones:** S (product 2 lines; 5 spec locators). M4.
- **owns:** `apps/admin/src/components/SearchFilter/SearchFilterView.jsx`; the `'Filter menu'` locators in
  `e2e/tests/admin/a11y/{focus,review-s6,review-s6-n1,review-s6-n1-failed,review-s6-n1-keys}.spec.ts` (a rename
  only: no assertion changes). The student copy is unreachable 1.0 legacy (scope limits) and stays.
- **deps:** T25. Independent of T26-T28.
- **implementation notes:** `aria-label="Filters"` on both buttons; the label stays because the mobile button is
  icon-only below 1024 px.
- **verify:** (T29) `agent-verify fast && npm run test:e2e -- --project=admin`
- **risk:** low.

### T16. ACRs (R30, R34)
- **goal:** one ACR per app listing all 50 WCAG 2.1 A and AA criteria with evidence.
- **size / milestones:** L (docs; two parallel documents of about 250 lines each). M4.
- **owns:** `docs/accessibility/acr-student.md`, `docs/accessibility/acr-admin.md` and
  `docs/accessibility/README.md` (with the known-exceptions list).
- **deps:** T25 (D-45 A), T26-T29 (D-47 A), then Trevor's cells in the same results file must be committed. The fix tasks they raise are added at the check-in before
  S17 (campaign; S16 before D-47 A, S15 before D-45 A, S14 before D-36 B).
- **content:**
  - Per criterion: Supports, Partially Supports, Does Not Support or Not Applicable.
  - Evidence: a spec file and test name, or a checklist row and date. Cite axe only for what the four tags cover
    (Needs attention 2).
  - R30's 2.5.2 rationale (design.md "Notes"). The authored-content note (C21).
- **verify:** (T16) `agent-verify fast && agent-verify e2e`
- **checks:**
  - `kit-status title-ii-ada --check`, which the lead runs
  - `pending.ts` is empty.
- **risk:** low technically, high in what it claims. The ACR is a self-attested legal statement (D-5).

## Requirement coverage

| R | Task(s) | Check |
|---|---|---|
| R1 | T15 | manual checklist |
| R2 | T2 → every task → T14 | `axe.spec.ts` (both apps), empty `pending.ts` |
| R3 | T9, T14 | `npm run lint -w gc-<app>` |
| R4 | T2 | a11y specs under the projects' `testDir`; `agent-verify e2e` |
| R5 | T5, T6 | `keyboard-builder.spec.ts`, `keyboard-clauses.spec.ts` (fast-check) |
| R6 | T5 | `keyboard-builder.spec.ts` (request multiset, Tab reachability) |
| R7, R8 | T6 | `keyboard-clauses.spec.ts` |
| R9 | T3 | `focus.spec.ts` (student) |
| R10, R11 | T12 | `focus.spec.ts` (admin) |
| R12 | T7, T11, T12, T18 (token row) | `focus-builder.spec.ts`, `datatable.spec.ts`, `focus.spec.ts` (admin) |
| R13 | T3, T13 | `focus.spec.ts` (student), `focus-steps.spec.ts`; Positions in T12 |
| R14 | T4, T10 | `contrast.test.js` (ring rows), T15 checklist |
| R15 | T3, T13 | `focus.spec.ts` (student), `structure.spec.ts` (admin) |
| R16 | T7, T11, T12 | the specs' name assertions; T15 for meaning |
| R17 | T5, T7, T8, T12, T19 | `keyboard-builder`, `focus-builder`, `visual`/`states`, `focus` (admin), `forms` |
| R18 | T6, T12, T19 | `keyboard-clauses`, `announce-search`, `forms.spec.ts`; lint |
| R19 | T11 | `datatable.spec.ts` |
| R20 | T3, T7, T13 | `structure.spec.ts` (both apps) |
| R21 | T3 (infra), T12, T13, T18, T19 | `announcer.test.js` (both), `announce*.spec.ts`, `forms.spec.ts` (bulk rows) |
| R22 | T18 | `getActions.test.js` (exhaustive), `announce.spec.ts` (fast-check) |
| R23 | T12, T18 | `announce.spec.ts`, `announce-search.spec.ts` |
| R24 | T19 | `forms.spec.ts` |
| R25 | T7, T11, T12, T19 | `lang.spec.ts`, `datatable.spec.ts`, `forms.spec.ts` |
| R26, R27 | T4, T10 | `contrast.test.js` (both); T15 sign-off |
| R28 | T8, T14 | `visual.spec.ts` (both) |
| R29 | T5, T6, T8 | hint and Directions assertions; T15 |
| R30 | T6 (pins), T16 | §7 pin tests; ACR rationale |
| R31 | T5 (T6, T7, T18 re-run it) | `exportUtils.test.js`, the export in each `capture()` |
| R32 | T9, T13, T14, T16 | `agent-verify e2e` (`scripts/contract.sh`, 14 calls) |
| R33 | every CS task | existing suites unchanged; §7 review |
| R34 | T15, T16 | docs |
| R35 | T17 | footer test in both `axe.spec.ts` |

## Before the run (lead and Trevor)

- D-7 and D-8 are answered (A, A). File both briefs and record the answers.
- Commit this plan (and the two briefs' files) before launching task agents, so worktrees contain it.
- Ports 3100-3102 must be free during every e2e step (`scripts/dev.sh` uses 3000-3002, so the dev stack can
  stay up). Nothing else may listen there, or `reuseExistingServer` tests it.
- Hawthorne overlay: the T1 recipe command (above), and the verify lines as written.

## Morning actions

- After S1: put T2's counts (states, keys, rule lines) in the journal, and compare them with this plan's
  expectation: few rules, mostly student builder states.
- After S8: the `styleguide/` rebuild for Trevor (T11's hand-off step).
- After S14: Trevor runs T15's checklist and commits `manual-results-<date>.md` before S15.
- Status marks stay Trevor's (`kit-status mark title-ii-ada …`).

## DAG

```mermaid
graph TD
  T1[T1 e2e deps] --> T2[T2 harness + baseline]
  T2 --> T3[T3 student shell]
  T3 --> T4[T4 student tokens]
  T4 --> T5[T5 keyboard words]
  T5 --> T6[T6 keyboard clauses/chips]
  T6 --> T7[T7 focus/structure/lang]
  T7 --> T18[T18 announce/seq guard]
  T18 --> T8[T8 student pages]
  T8 --> T9[T9 student lint, M2]
  T2 --> T10[T10 admin tokens]
  T10 --> T11[T11 DataTable]
  T11 --> T12[T12 filters/tabs/modals]
  T12 --> T13[T13 admin shell/live region]
  T13 --> T19[T19 admin form fields]
  T3 --> T17[T17 footer link]
  T19 --> T17
  T9 --> T14[T14 admin lint, M3]
  T19 --> T14
  T17 --> T14
  T14 --> T15[T15 manual checklist]
  T15 --> T16[T16 ACRs, M4]
```
