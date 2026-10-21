# Browser e2e: tasks

1. [x] **Workspace and config.** Owns `e2e/package.json`, `e2e/stack.ts`, `e2e/playwright.config.ts`,
   root `package.json` (`workspaces`, `test:e2e`), `package-lock.json`, `.gitignore`.
   Verify: `npx playwright test --list` in `e2e/` lists the setup, student and admin tests.
2. [x] **Setup project (R4).** Owns `e2e/tests/setup/`. Verify: `npm run test:e2e -- --project=setup`.
3. [x] **Student and admin smoke tests (R5, R6).** Owns `e2e/tests/student/`, `e2e/tests/admin/smoke.spec.ts`.
   Verify: `npm run test:e2e`.
4. [x] **Cross-app flow (R7).** Owns `e2e/tests/admin/cross-app.spec.ts`. Verify: `npm run test:e2e`.
5. [x] **Kit and docs (R9).** Owns `.kit/verify.env` (`E2E_CMD`), AGENTS.md ("Testing").
   Verify: `agent-verify e2e`, `agent-verify full`.
