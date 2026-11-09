### D-6: What target dates, if any, should gc-api's milestones carry?            [blocks: nothing, can take the default]  [reversible: yes]
**Why it matters now:** `kit-status` forecasts against these targets, and the spec may not invent dates. All four are written as `none` until you say otherwise.
**Context:**
- Proposed in requirements.md: M1 spec approved; M2 gc-api green in CI (A8 and A10); M3 stack usable on the VM behind Shibboleth with a hosts-file override (vm-deploy R17); M4 DNS cutover.
- M3 and M4 also depend on vm-deploy D3 to D7, the UF VM request and the Shibboleth dev. None of those has a date in any spec.
- gc-api has no delivery history, so any forecast would be a guess.
**Options:**
  A. No dates for now. `kit-status` tracks progress only, and you can add dates at any time.
  B. Give dates for M1 and M2 only, which this team controls. M3 and M4 stay `none`.
  C. Give dates for all four, which means getting commitments from UFIT and the Shibboleth dev.
**Recommendation:** B if a semester start or similar is driving this, otherwise A. Confidence: low, because I don't know of an external deadline.
  What would change it: a fixed go-live date (then C, working back from it). If it turns out wrong: edit the table and run `kit-status sync gc-api`.
**Timeline impact:** none; this records dates and moves nothing.
