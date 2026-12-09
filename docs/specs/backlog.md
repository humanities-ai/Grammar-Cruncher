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
