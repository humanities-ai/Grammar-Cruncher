# Browser e2e: requirements

Approved by Trevor 2026-10-21 (plan review in chat): seed setup instead of auth, a dedicated e2e
stack on its own ports and dataset, test infra only.

## Open questions
None blocking. When either app gets a login, the `setup` project is where per-role `storageState`
goes (design.md, "Later: auth").

## Decisions (from Trevor, 2026-10-21)
1. **No auth setup.** Neither app has a login (AGENTS.md, "Known traps"), so there are no test
   accounts, no `storageState` and no `.env.test`. The `setup` project checks the e2e stack serves
   the synthetic seed instead.
2. **A dedicated e2e stack**: mock backend :3102, admin :3100, student :3101, on a scratch dataset
   reset when the suite starts it. It never touches the developer's dev data and can run beside
   `scripts/dev.sh` (3000/3001/3002). Already-running e2e servers are reused.
3. **The Rule Engine isn't started.** Both apps degrade gracefully without it, and it costs ~600 MB
   and needs API keys.
4. **Short spec, built directly** (no planner/implementer pipeline): test infrastructure only.

## Context
Agents can check pure logic (Jest), the mock backend (`node:test`) and the API contract
(`scripts/contract.sh`), but nothing proves a page renders or that admin's writes reach the student
app. Browser checks that agents can repeat, headless on the droplet, close that gap for UI changes.
Users: instructors (admin app) and students (student app). Both are exercised.

## Requirements
R1. WHEN `npm run test:e2e` runs from the repo root THE suite SHALL start the mock backend, admin
    and student dev servers on 3102/3100/3101 (reusing any already listening there), run every
    project headless in Chromium, and exit non-zero if any test fails.
R2. WHEN the suite starts the mock backend itself THE mock backend SHALL serve a freshly reseeded
    scratch dataset (`e2e/.data/`), never `apps/admin/mock-backend/data.json`.
R3. THE apps started by the suite SHALL talk only to the e2e mock backend (:3102), never to the
    production API or the dev mock (:3002), and SHALL bind 127.0.0.1 only.
R4. WHEN the `setup` project runs THE suite SHALL fail with a message naming the cause IF the mock
    backend doesn't serve the seeded courses (GER2340, GER5006).
R5. WHEN the `student` project runs THE suite SHALL show that the course picker (`/`) loads and lists
    the seeded courses, and that seeded assignment 201 opens by deep link
    (`/assignment?c=2&s=3&a=201`).
R6. WHEN the `admin` project runs THE suite SHALL show that the dashboard (`/admin`) loads and that
    Course Management (`/admin/courses`) lists the seeded courses.
R7. WHEN an instructor adds a course in the admin app THE student app's course picker SHALL list it
    (cross-app flow; the course name is unique per run, so reused servers don't break it).
R8. IF a test fails THEN THE suite SHALL keep its trace and screenshot (`trace: retain-on-failure`,
    `screenshot: only-on-failure`) and write the HTML report.
R9. WHEN `agent-verify e2e` runs THE kit SHALL run the browser suite after the contract check.

## What changes
- New workspace `e2e/` (`gc-e2e`): `@playwright/test`, config, tests. Root `package.json` adds it
  to `workspaces` and gets a `test:e2e` script; `package-lock.json` gains Playwright only.
- `.gitignore` (Playwright output, scratch data), `.kit/verify.env` (`E2E_CMD`), AGENTS.md (Testing).
- **Must not change:** anything under `apps/` (no app code, deps or scripts), `scripts/`, `demo/`.

## Out of scope
- Auth / per-role `storageState` (no login exists).
- Rule Engine-backed behavior (word info, paradigms, translations, examples).
- Drag-and-drop sentence building in `ConstructSentence.jsx`. A later spec, once smoke tests are stable.
- Running the suite in GitHub Actions. That needs a CI job with browsers installed; a follow-up.
