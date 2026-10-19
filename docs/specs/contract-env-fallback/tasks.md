# Contract check runs without a readable .env — tasks

- [ ] **T1 — tests first (R1–R6, R8, R10).** New `apps/admin/mock-backend/test/verify-env.test.js`, per
  design.md. It fails before T2: `verify.js` exports nothing, and requiring it runs the check and
  exits. Owns: that file. Verify: `agent-verify fast` (the mock suite fails for the right reason:
  missing exports or behaviour, not a syntax error).
- [ ] **T2 — implement (R1–R5, R8, R10).** `apps/admin/mock-backend/verify.js`: `envSource`,
  `missingKeys`, exported `loadEnv`, the `require.main` guard, the `--apps-dir` flag, notes, exit
  codes, and all output through the redacting `say()`.
  Depends on T1. Owns: `verify.js`. Verify: `agent-verify fast` (T1's tests pass; still 15 server
  tests), then `agent-verify e2e`: 13 passed inside the sandbox (R7).
- [ ] **T3 — docs (R9).** `apps/admin/mock-backend/README.md` (lines 18–22, 35),
  `scripts/contract.sh` (comment only), the `AGENTS.md` "Data and environments" bullet (not the
  Testing paragraph, which the open PR edits). Depends on T2. Owns: those three files. Verify:
  `agent-verify fast`, `agent-verify diff` (expected attention: `mock-backend/` and `scripts/contract.sh`
  risk paths, both explained by this spec).
