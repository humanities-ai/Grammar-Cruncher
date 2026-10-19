# Contract check runs without a readable .env — requirements

Approved by Trevor 2026-10-19, with R10 added.

## Decisions
1. **A `.env` that exists but can't be read, outside the sandbox: fall back** with the visible note
   (R2, R3). verify.js can't tell it from the sandbox's mask, and the values are the public ones CI
   uses.
2. **A missing `apps/student/.env`: run the student half from its template** (R2). The skip remains
   only for when neither file exists (R4).
3. **Stop printing the dev token** (R10): each result line printed its URL with `?hash=<token>`, which
   put a real `.env`'s token into logs.

## Context
`agent-verify e2e` runs `scripts/contract.sh`. That starts a throwaway mock backend and runs
`apps/admin/mock-backend/verify.js`, which reads `apps/admin/.env` and `apps/student/.env` to
build the same URLs `apiParser()` builds. Inside Claude Code's sandbox those files are masked:
`fs.existsSync` says they exist, `fs.readFileSync` throws `EACCES`, and the check dies before
making a single call. So the e2e gate can't run for any agent, and it's the only check of the
backend contract between both apps.

The values verify.js needs (`REACT_APP_BASE_API_DEV`, `REACT_APP_DEV_VERSION`,
`REACT_APP_HASH_DEV`) are public and live in each app's committed `.env.example`. CI
(`contract.yml`) already copies the templates to `.env` before running verify.js. Unit tests got the
same fallback in `c3f72e0` (`ENV_FALLBACK_FROM`), but verify.js reads the files itself, so that
doesn't reach it.

Who's affected: developers and agents running the contract check. Students and instructors see no
change.

## Requirements
- R1. WHEN an app's `.env` is a regular, readable file THE contract check SHALL take that app's
  values from it alone, exactly as today.
- R2. IF an app's `.env` is missing, unreadable, or not a regular file THEN THE contract check SHALL
  take that app's values from the `.env.example` beside it.
- R3. WHEN the contract check uses an app's `.env.example` THE output SHALL say so before the
  results, naming the app and the file.
- R4. IF an app has neither a usable `.env` nor a `.env.example` THEN THE contract check SHALL, for
  student, skip the student half with a note (as today), and for admin, exit non-zero with a message
  naming the missing files. When the `.env` exists but can't be used, the note or message SHALL
  say it is unreadable rather than missing.
- R4a. (Added 2026-10-19, after review.) IF an app's `.env.example` exists but can't be read, and
  the app has no usable `.env`, THEN THE contract check SHALL exit non-zero for either app, before
  any call, naming that file as unreadable. This is not R4's "neither" case, so student isn't skipped.
- R5. IF the values in use lack `REACT_APP_BASE_API_DEV`, `REACT_APP_DEV_VERSION` or
  `REACT_APP_HASH_DEV` THEN THE contract check SHALL exit non-zero with a message naming the app and
  the missing keys, before making any call. (Today it requests `undefined/undefined/…` and reports
  13 confusing failures.)
- R6. [PROPERTY] For any set of `KEY=value` lines in a usable `.env` and any different set in
  `.env.example`, the values used SHALL be exactly the `.env`'s: never a mix of the two files.
- R7. WHEN `agent-verify e2e` runs inside Claude Code's sandbox THE contract check SHALL make all 13
  calls and pass against the seeded mock backend.
- R8. Loading SHALL not change: the same `KEY = value` / quoted-value parsing as today's `loadEnv`,
  the same 13 calls, URLs and shape checks, and the same exit code (0 only when every call passes).
  Only what's printed changes (R3, R4, R5, R10).
- R10. [PROPERTY] For any `REACT_APP_HASH_DEV` value, no line the contract check prints (results,
  `got:` lines, errors, notes) SHALL contain that value; result lines SHALL show
  `<REACT_APP_HASH_DEV>` where it appeared. The requests themselves still send the real value (R8).
- R9. Docs that say verify.js needs `.env` (`mock-backend/README.md`, `scripts/contract.sh` comments,
  `verify.js` header) SHALL describe the fallback.

## What changes and what must not
- Changes: `apps/admin/mock-backend/verify.js` (choosing the env file, a required-keys check,
  redacted output, and a `require.main` guard so its helpers can be tested), one new test file in
  `apps/admin/mock-backend/test/`, and the docs in R9.
- Must not change: `server.js`, `seed.js` or any endpoint; the 13 calls and their checks; either app's
  `src/`; `scripts/contract.sh` behaviour (comment only); `contract.yml`; any dependency (verify.js and
  the mock backend stay zero-dependency); `.env.example` contents.
- Never: read real `.env` files in tests. Tests use temp directories with synthetic files only.

## Out of scope
- Making `verify.js` a test of `apiParser` itself (it re-implements it; the drift between the two is a
  separate issue).
- The Rule Engine's `.env` (DeepL and Anthropic keys). It has no template values that would work, and
  the contract check doesn't call it.
- `scripts/dev.sh` and `scripts/ci.sh`, which create a missing `.env` from the template themselves.
