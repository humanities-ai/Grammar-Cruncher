### D-<n>: May T1's lockfile carry the `playwright-core` peer that `@axe-core/playwright` pulls in?            [blocks: T1 (S1)]  [reversible: yes]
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
