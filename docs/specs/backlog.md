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
- **Status:** open · **Filed:** 2026-12-10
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
