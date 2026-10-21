# Browser e2e: design

## Components
`e2e/` is its own npm workspace (`gc-e2e`), so `@playwright/test` lands in neither app's tree. CRA 3's
preflight checks only `webpack`/`jest`/`eslint`/`babel-*`, and Playwright brings none of them.

| File | Role |
|---|---|
| `e2e/stack.ts` | Ports, URLs, the scratch data path, and each app's dev-server env |
| `e2e/playwright.config.ts` | Three `webServer`s, projects `setup` → `student`, `admin` |
| `e2e/tests/setup/stack.setup.ts` | R4: the mock backend serves the seed |
| `e2e/tests/student/*.spec.ts` | R5 |
| `e2e/tests/admin/*.spec.ts` | R6, R7 (the cross-app flow starts in admin, the writer) |

## The e2e stack
| Service | Port | Started as |
|---|---|---|
| mock backend | 3102 | `node apps/admin/mock-backend/server.js --host 127.0.0.1 --port 3102 --data e2e/.data/mock.json --reset` |
| admin | 3100 | `npm start` in `apps/admin` (its script reads `PORT`) |
| student | 3101 | `react-scripts start` in `apps/student` (its `start` script hard-codes `PORT=3001`) |

Each dev server gets its `REACT_APP_*` values from **its `.env.example`** (never the real `.env`),
overridden in the process env, which CRA's dotenv never overrides:
- `REACT_APP_BASE_API_DEV=http://localhost:3102`, `REACT_APP_DEV_HARDSET=false` (dev server ⇒
  `NODE_ENV=development` ⇒ `apiParser` uses the dev host: R3)
- admin `REACT_APP_STUDENT_URL=http://localhost:3101` (Preview opens the e2e student app)
- `REACT_APP_RULE_ENGINE_URL=http://localhost:3103`: nothing listens there, so behavior is the
  documented "Rule Engine down" path even when a dev Rule Engine is up on :8000. Its CORS allow-list
  would reject :3100/:3101 anyway.
- `HOST=127.0.0.1`, `BROWSER=none`, `NODE_OPTIONS=--openssl-legacy-provider`, mise's Node 20 first on
  `PATH` (as `scripts/dev.sh` does).

`reuseExistingServer: true`. A mock backend that's reused keeps its data, so R7 names its course
uniquely (`E2E` + base-36 time, within the form's 12-character limit). `workers: 1`: the box is small
and the tests share one dataset. `webServer` timeouts are 5 minutes: CRA's first compile on 2 cores
is slow.

## Sandbox note
A sandboxed Claude Code command has its own loopback. It can't reuse servers started outside the
sandbox (yours, or the Playwright MCP's view of them) and starts its own. That's harmless: the
ports belong to its own namespace.

## Failure modes
- Chromium or its system libraries missing → Playwright's own error names `npx playwright install
  --with-deps chromium`.
- A dev server fails to compile → `webServer` times out. Its output, which is mostly Sass
  deprecation noise, is shown with `E2E_SERVER_LOGS=1`.
- Seed changed (`mock-backend/seed.js`) → `setup` fails with R4's message before any UI test runs.

## Security and privacy
Synthetic seed only; no secrets read. All three servers bind 127.0.0.1. Reports and traces contain
only seeded data. View them over Tailscale by binding `show-report` to the Tailscale IP, never
0.0.0.0 (AGENTS.md, "Never").

## Later: auth
When a login exists, add per-role logins to `stack.setup.ts`, save `e2e/.auth/<role>.json`
(gitignored), and set `storageState` on each project, with test accounts in the mock seed and
credentials in a gitignored `.env.test` (+ committed `.env.test.example`).

## Formal model
None. No concurrent state here.
