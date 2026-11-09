### D-1: Should gc-api's branch also make admin show rejected requests?            [blocks: A10, spec approval]  [reversible: yes]
**Why it matters now:** gc-api adds 401, 403 and 400 responses, and admin shows nothing for any of them. An instructor whose session expires clicks Save, sees no change, and may leave believing it saved.
**Context:**
- `apps/admin/src/actions/HTTP-requests/*.js`: 55 `.then`, 0 `.catch`. `apps/admin/src` has no interceptor or `validateStatus` (grep, 2026-11-09). Axios rejects non-2xx, so `submissionMSG`'s error branch never runs.
- The 2026-10-28 draft said "neither app changes" and "the apps show their usual error alert". The second is false.
- Bare axios also serves the Rule Engine, which must keep degrading quietly, so a global handler must filter by URL.
**Options:**
  A. Add task A10 here: one axios interceptor for backend URLs. It shows `MSG` in the alert banner, and a 401 says the session expired and to sign in from a new tab. No reload, which would lose the form. About 50 lines plus an e2e spec. Only the student app stays unchanged.
  B. Same fix as a separate spec, required before cutover. Cleaner scope, but easy to miss.
  C. Leave it. No app change; saves can fail silently in production.
**Recommendation:** A, because gc-api creates these failures and they should land together. Confidence: high.
  What would change it: Shibboleth sessions outlasting any working day (ask the Shibboleth dev), though 403 and 400 still need it. If it turns out wrong: delete one file.
**Timeline impact:** A adds about half a day before M2; B adds the same before M4; C none.
