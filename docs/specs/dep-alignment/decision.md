# Dependency mismatches between admin and student: decision

**Decided by Trevor, 2026-11-04: no change.** The apps won't share code, so the mismatches aren't
fixed unless one of them becomes a real problem. This file records the audit, so the next person
who notices the drift doesn't redo it, and says when to look again. AGENTS.md's rule still applies:
never upgrade or align dependencies between the apps unless that is the task.

## Why the mismatches are harmless as things stand
The apps ship as two separate bundles. They share no code (`packages/` is empty and stays that
way) and never load each other. Two Reacts, two axioses and two webpacks never meet in one browser
tab or one build. The drifted copies (`httpUtils.js`, `AutoComplete/`, `PartOfSpeech/`, the SCSS
partials) are just copies. The two `httpUtils.js` differ only in Prettier formatting.

The root cause of most of the drift is one line: **admin is on react-scripts 3.0.1 and student on
5.0.1.** That brings in webpack 4 vs 5, jest 24 vs 27, eslint 5 vs 8, and two Babel trees, and
it's why the root `node_modules` must stay unhoisted (CRA 3's preflight). That cost is already
paid and documented in AGENTS.md.

## Audit (2026-11-04, from the root `package-lock.json`)
Declared range → resolved version. "Shipped" means the code ends up in a browser bundle.

| Package | admin | student | Shipped | Note |
|---|---|---|---|---|
| react-scripts | 3.0.1 → 3.0.1 | ^5.0.1 → 5.0.1 | no (build) | the root cause; admin's build chain has ~190 dev-time audit findings |
| axios | ^0.19.0 → 0.19.2 | ^1.19.0 → 1.19.0 | yes | different majors; advisories below |
| react / react-dom | ^16.8.6 → 16.8.6 | ^16.8.6 → 16.13.1 | yes | same range, different lock |
| uuid | ^3.3.2 → 3.3.2 | ^14.0.2 → 14.0.2 | yes | different APIs (`import uuid from "uuid"` vs `import { v4 as uuid }`); 14 is ESM-only |
| react-redux, redux, react-router-dom, react-modal, @fortawesome/*, bowser, fuse.js | older minors | newer minors | yes | same majors |
| moment, sass (as `node-sass`), react-autosuggest, redux-thunk, redux-devtools-extension | same | same | — | aligned (`redux-devtools-extension` is deprecated, not urgent) |
| react-dates, react-styleguidist | admin only | — | — | — |
| muuri, react-bootstrap, body-scroll-lock, smoothscroll-polyfill, web-animations-js | — | student only | yes | serve only the unreachable 1.0 legacy (student ARCHITECTURE.md §9) |

## Advisories in shipped code (`npm audit --omit=dev`), accepted for now
- **axios**: student 1.19.0 has 12 advisories, fixed in ≥ 1.20.0. They're in the Node HTTP adapter
  or are prototype-pollution gadgets that need an existing pollution bug to exploit. Admin 0.19.2 has
  an SSRF advisory (Node redirects) and an XSRF-token leak (needs an `XSRF-TOKEN` cookie; neither
  app uses one). Browser exposure is low.
- **moment** 2.30.1 (both): path traversal through the locale name, fixed in 2.31.0. It's a Node
  issue, not reachable in the browser.
- **uuid** 3.3.2 (admin): a bounds check for `v3`/`v5`/`v6` with a `buf` argument. Admin calls only
  `uuid()`, so it isn't reachable.

If any of these needs fixing, the cheap ones are lockfile-only updates within the declared ranges:
`npm update axios moment -w gc-student`, and `moment` in admin. Admin's axios needs a major bump to
1.x. Admin uses only `get`, `post`, `put`, `delete` and `err.response.data.MSG`, and 1.x's browser
build loads under webpack 4 and jest 24. It was checked on 1.19, so recheck on the version installed.

## When to look again
- Code starts being shared between the apps (that would mean moving admin to react-scripts 5 first).
- An advisory that is reachable in the browser appears in a shipped package. Rerun
  `npm audit --omit=dev -w gc-admin` and `-w gc-student`.
- UF IT's security review, or a scanner on the VM images, flags any of the above.
- Admin's CRA 3 toolchain stops working on the Node version `mise.toml` pins.
