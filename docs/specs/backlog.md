# Backlog

Work found but not done. Managed by `kit-status backlog`: add with `kit-status backlog add`, never by hand.

### B-1: Student AutoComplete opens its list on Escape (same bug T20 fixed in admin)
- **Kind:** follow-up · **Size:** S · **Target:** M4
- **Status:** open · **Filed:** 2026-12-09 by lead
- **Source:** title-ii-ada S13 T20 journal
- **Revisit when:** T15 manual checklist / S15 fix list

apps/student Dropdown.jsx:29 shouldRenderSuggestions always returns true, so Escape (and any focus) can open the suggestion list. T20 fixed the admin copy with an opened ref (react-autosuggest 9.4.3 passes no reason arg). No task owns the student copy; packages/ is empty, so the fix does not carry over. Found in S13 T20 (journal 2026-12-09).

### B-2: Admin required radio/checkbox groups mark only the first control aria-invalid
- **Kind:** follow-up · **Size:** S · **Target:** M4
- **Status:** open · **Filed:** 2026-12-09 by lead
- **Source:** title-ii-ada S13 T21 review (journal 2026-12-09)
- **Revisit when:** T15 manual checklist / S15 fix list

T21's FormContainer handles the native invalid event per control; for a required radio or checkbox group only the first control gets aria-invalid and the aria-describedby message. Also from T21's review: the message host divs are inserted inside React-managed DOM. Check both in the manual audit.

### B-3: Admin edit pages ignore their redirect (this.props vs this.state); EditSection redirects to /admin/section
- **Kind:** follow-up · **Size:** ? · **Target:** none
- **Status:** open · **Filed:** 2026-12-10
- **Source:** none
- **Revisit when:** none

Found by the S14 reviewer (title-ii-ada), pre-existing on feature-gc-2.0-ui, not fixed (out of S14 scope).

Admin edit pages EditCourse, EditModule, EditSection and Assignments check `this.props.redirect` but set `this.state.redirect` in componentDidMount, so loading `/admin/courses/edit/1` or `/admin/modules/edit/1` directly shows an empty edit form instead of redirecting to the list. EditSection also redirects to `/admin/section` (singular), which doesn't exist; since T24 (S14) that path renders the NotFound page instead of a blank page.

Evidence: `.agent/review-title-ii-ada-s14.md` (Dropped section) and the verifier's evidence `.agent/evidence/ship/title-ii-ada-s14-title-ii-ada.md`.
Fix: read `this.state.redirect`, and point EditSection at `/admin/sections`; add an admin e2e check for a direct load of each edit URL.

### B-4: Admin Article view shows Definite: Yes when the record has no definite field
- **Kind:** follow-up · **Size:** ? · **Target:** none
- **Status:** open · **Filed:** 2026-12-10
- **Source:** none
- **Revisit when:** none

Found by the S14 review (Codex, confirmed), pre-existing, not fixed.

Admin `components/PartOfSpeech/Article.jsx` (Definite row, about line 87) renders `Number(props.definite) === 0 ? "No" : "Yes"`, so an article record without a `definite` field (every mock-seeded article, e.g. "ein") shows "Definite: Yes". Affects mock-seed data only as far as we know; admin-created articles send `definite`.

Fix options: render an empty or "Not set" value when `definite` is missing, and/or add `definite` to the seeded articles (mock-backend is outside the title-ii-ada campaign's scope limits, so this belongs to a separate change).

### B-5: Manual checklist M8(b)/M9 slot-press wording (S14 delta finding 5); land with D-44
- **Kind:** follow-up · **Size:** ? · **Target:** none
- **Status:** done S14 branch, check-in 2026-12-10 · **Filed:** 2026-12-10
- **Source:** none
- **Revisit when:** none

S14 delta re-review finding 5 (Low, docs only, confirmed; repro `.agent/review/ship-title-ii-ada-s14/zz-review-s14-student-m8-delta.spec.ts`, log `run-4-delta-m8.log`). Left open because the stage allows one fix round and D-44's answer rewrites M8(b) anyway.

`docs/accessibility/manual-checklist.md:193-194` (M8(b), M9):
- After (a) the text input sits where the tester pressed, and the only slot is after "weil"; repeating "the same press" in (b) lands on the input and commits nothing, so a tester would record the opposite of what D-44 and the ACR need.
- "Remove denn undoes it" is too strong: the token is deleted but the typed text does not return to the input.
- The state already has "weil" in the input, so "type weil" gives "weilweil".
Fix wording: M8 set-up "The input already holds `weil`; press Enter once." (b) "Type `denn` without Enter, then press the slot (after (a) it is after `weil`; the input is now where you pressed). Move off and release." Expected: "'Remove denn' deletes the token but does not put the text back." M9: same slot wording.

Also (Codex delta item 2): set-up step 4 could say plainly that a mock started by `npm run mock-backend:reset -w gc-admin` isn't tracked by `scripts/dev.sh` (Ctrl-C stops it).

Do this with D-44's answer, before Trevor runs the checklist.

### B-6: Student slot press commits a typed draft on mousedown (WCAG 2.5.2; D-44 option B)
- **Kind:** follow-up · **Size:** M · **Target:** none
- **Status:** open · **Filed:** 2026-12-10 by lead
- **Source:** D-44 C, S14 check-in
- **Revisit when:** none

D-44 option B, deferred by D-44 C (S14 check-in, 2026-12-10). In the student builder, `handleSlotActivate` (ConstructSentence.jsx, mousedown) commits a pending typed draft as a token on the down-event, so WCAG 2.5.2 is Partially Supports in the student ACR. Make a slot press stop committing the draft (or commit only on the up-event), keeping the mousedown-with-preventDefault activation that ARCHITECTURE.md section 7 depends on. Read section 7 first; the S14 review's probe F2 (tokens ["weil","denn"] after press, move off, release) is the repro. When it lands, the ACR's 2.5.2 row moves to Supports and checklist M8(b)/M9(b) go back to P/F.

### B-7: Campaign check-in misses decisions and backlog filed on the unmerged stage branch
- **Kind:** kit-issue · **Size:** S · **Target:** none
- **Status:** open · **Filed:** 2026-12-10 by lead
- **Versions:** core 0.7.0, web-agent-kit 2026.11.25
- **Source:** S14 check-in
- **Revisit when:** none

`moab checkin title-ii-ada` (2026-12-10) printed "Still open: Nothing open" for S14's specs, while D-44 was open. D-44 was filed by the reviewer on the unmerged stage branch (ship/title-ii-ada-s14-title-ii-ada), and the check-in reads decisions.md on the base. The same happened to backlog B-3..B-5, filed on the branch. `kit-status --check` on the base reported the mirror image: "the status file lists open decisions [D-44], but decisions.md has []". Expected: the check-in reads the decision log and backlog from the last stage's ship branch when it isn't merged yet (or at least warns that the branch has decisions the base doesn't).

### B-8: kit-status --check can't see a merged task whose commit says (slug T1)
- **Kind:** kit-issue · **Size:** S · **Target:** none
- **Status:** open · **Filed:** 2026-12-28 by lead
- **Versions:** core 0.9.1, web-agent-kit 2026.11.25
- **Source:** 2026-12-28 re-plan
- **Revisit when:** none

`kit-status --check title-ii-ada` reports T1 as a mismatch that can't be cleared honestly. T1's work is commit 37526b8 "chore(e2e): add @axe-core/playwright 4.13.0 and fast-check 4.10.2 (title-ii-ada T1)", merged via a2c2472 into ship/title-ii-ada-s1r-title-ii-ada and long since into feature-gc-2.0-ui. The check looks for a commit named "(T1)" (this one says "(title-ii-ada T1)") or a branch with commits ahead of the base: pointing the task at its real, fully merged branch (`kit-status set title-ii-ada task T1 done --branch ship/title-ii-ada-s1r-title-ii-ada`, 2026-12-28) gives "has no commits". Expected: a merged branch, or a commit whose subject names the task as "(<slug> T1)", counts as evidence. Impact: S16's exit criterion "`kit-status title-ii-ada --check` is clean" can't pass while this stands; the lead should cite this entry when recording that criterion.

### B-9: Hawthorne's plan verify parser misses headings like '### T25. Title'
- **Kind:** kit-issue · **Size:** S · **Target:** none
- **Status:** open · **Filed:** 2026-12-28 by lead
- **Versions:** core 0.9.1, web-agent-kit 2026.11.25
- **Source:** S15 prep, 2026-12-28
- **Revisit when:** none

hw_plan_verifies (core lib/hawthorne/run.sh:368) takes the task id as the second word of a heading after stripping *`:,()[] but not ".", so the planner's own heading style "### T25. Title" yields "T25." and never matches. Every title-ii-ada task (T16, T24, T25 checked by hand, 2026-12-28) reads as having no verify command; init warns "no verify command in plan.md for T25". Runs still worked (S14 ran T23, T24, T15 with their plan verify lines), so it is a false warning, but it hides a real missing verify. Fix: also strip a trailing "." (or match ^T[0-9]+) in the heading word.

### B-10: Hawthorne parks a finished task when an optional read-only lookup is refused
- **Kind:** kit-issue · **Size:** ? · **Target:** none
- **Status:** open · **Filed:** 2026-12-28 by lead
- **Versions:** core 0.9.1, web-agent-kit 2026.11.25
- **Source:** S15 run 20261228T165232Z
- **Revisit when:** none

Run 20261228T165232Z (title-ii-ada S15): T25's recorder and 72-row results file were done, but the lead parked the task because the run guard refused an optional read-only lookup (`git -C $M ...` with a shell variable in the path). The rule "a blocked command parks the task" made a cosmetic lookup cost the night: no review, no hand-off, exit criteria 1, 2, 3 and 5 failed. A second lead session then could not record the park from inside a task worktree (hawthorne refuses parks outside the main checkout).

Suggested: let the lead drop an optional read-only step after a refusal (record it in the journal) instead of parking, when the task's verify already passed; and have the run guard's refusal message say to use literal paths. Workaround used: D-46 A, the lead finished T25 by day.

### B-11: T25 recorder detectors that pass without checking (S15 review lows)
- **Kind:** follow-up · **Size:** S · **Target:** M4
- **Status:** open · **Filed:** 2026-12-28 by lead
- **Source:** S15 review
- **Revisit when:** none

The S15 review (`.agent/review-title-ii-ada-s15.md`, repros in `.agent/review-title-ii-ada-s15/repro.spec.ts`, all 8 failing with verdict P) found T25 recorder detector paths in `e2e/manual-auto/probes.ts` that return P without checking. No real row was shown affected, but a rerun of the recorder (S16's exit criterion 3) relies on them:
- `indicator()` counts any outline or box-shadow change as a ring: a focus that only removes a resting shadow, or an outline clipped by an `overflow: hidden` parent, passes.
- Radios sharing a name count as reached once one is, without arrow keys (`:318`).
- Focus that Tabs out of a modal dialog into the page behind passes (`:281`).
- A text-less button pushed off screen at 320 px under `overflow-x: hidden` passes (`:600-602, :640-646`).
- Text under an opaque `::before`/`::after` overlay isn't reported as covered (`:605-616`).
- The walk leaves the start control before collecting options, so combobox options are never checked (`:202-208`, `:304-323`; dictionary-suggestions was checked by hand instead).
- The zoom fallback (`lib.ts:91-94`) doesn't re-run `state.ready` after resizing; Escape isn't tested on popups the walk itself opens.
- `extras.ts:4` imports `save` and never uses it.

### B-12: Builder word placement at 200% and 400% is unchecked
- **Kind:** follow-up · **Size:** S · **Target:** M4
- **Status:** open · **Filed:** 2026-12-28 by lead
- **Source:** S15 review
- **Revisit when:** none

T25's recorder couldn't set up the builder states at 640x400 or 320x256 (the drag setup fails), so it set them up at 1280 and resized; each row's note says so. Placing a word in the builder at 200% and 400% is therefore unchecked. Trevor's pass, or a task before the ACR (S17), should place one word by keyboard at 320 px (manual-checklist.md, set-up for the builder rows) and record the result in manual-results-2026-12-28.md. Source: S15 review.

### B-13: Student logo and mobile back arrow vanish in some forced-colours palettes
- **Kind:** follow-up · **Size:** ? · **Target:** none
- **Status:** open · **Filed:** 2026-12-28
- **Source:** none
- **Revisit when:** none

Found while doing T28 (S16), in Chromium's emulated forced colours only; not checked on real Windows high contrast.

1. The white student logo is almost invisible on the light forced palette (assignments page, 1280 px).
2. The mobile back arrow in `apps/student/src/components/Navbar/index.js` is hard-coded `color="black"`, so it does not show on the dark forced palette (320 px).

T25's recorder uses the light palette only, so other icons with hard-coded colours may have the same problem on the dark one.

### B-14: Date picker keyboard-shortcuts button and panel: focus ring unchecked
- **Kind:** follow-up · **Size:** ? · **Target:** none
- **Status:** open · **Filed:** 2026-12-28
- **Source:** none
- **Revisit when:** none

T26 (S16) gave the admin date picker's inputs, month buttons and calendar days a focus ring. The react-dates "keyboard shortcuts" button in the same calendar, and the panel it opens, were outside T26's goal: they were neither changed nor checked. T25's notes could not read that button's focus indicator either. Check them by keyboard on `admin/assignments-add-step-5-published`, and add a ring in `datePicker.scss` if they lack one.

### B-15: Admin publish checkbox and calendar days lose their state in forced colours; Clear Date focus ring unmeasured
- **Kind:** follow-up · **Size:** ? · **Target:** none
- **Status:** open · **Filed:** 2026-12-28
- **Source:** none
- **Revisit when:** none

Found by the S16 review in Chromium's emulated forced colours; all present before S16, none in T25's candidate fixes. Details in the S16 review file, section Backlog.

1. Admin Publish checkbox: when checked it looks unchecked on a dark forced palette, because the tick is a dark image. T25's recorder uses the light palette only, so the ACR (T16) should not cite a forced-colours pass for that state until this is fixed.
2. Admin date picker: selected and unavailable calendar days lose their cues under forced colours.
3. Admin date picker "Clear Date" button: only the browser's default focus outline; not measured against R14. Check it together with B-14.

### B-16: Choosing a date by keyboard in the admin date picker drops focus to the page body
- **Kind:** follow-up · **Size:** ? · **Target:** none
- **Status:** open · **Filed:** 2026-12-28
- **Source:** none
- **Revisit when:** none

Seen in one probe during the S16 review fixes, not investigated further. In the admin date picker, pressing Enter on a calendar day closes the calendar and leaves `document.activeElement` on `<body>`, not on the date input. A keyboard user loses their place, which may fail WCAG 2.4.3. No test covers it, and it predates S16 (S16 only changed styles and two names there).

### B-17: Date picker spec onFill mode rejects focus rings thicker than 2px
- **Kind:** limit · **Size:** ? · **Target:** none
- **Status:** open · **Filed:** 2026-12-28
- **Source:** none
- **Revisit when:** none

From the S16 follow-up review. The `onFill` measuring mode in `e2e/tests/admin/a11y/datepicker.spec.ts` (`isRing`, about lines 189-192), used only by the selected-calendar-day test, fails a compliant 3px or 4px focus ring. The product's ring is 2px and passes, so this matters only if someone thickens it; the test would then fail visibly, not pass wrongly.
