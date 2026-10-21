import { defineConfig, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MOCK_DATA, PORTS, ROOT, URLS, appEnv } from './stack';

// The mock backend writes its data file but doesn't create the directory.
mkdirSync(dirname(MOCK_DATA), { recursive: true });

// CRA's first compile on this 2-core box is slow.
const DEV_SERVER_TIMEOUT = 5 * 60_000;
// Dev-server output (stdout and stderr) is mostly Sass deprecation noise. E2E_SERVER_LOGS=1 shows
// it, compile errors included, when a server won't come up.
const SERVER_OUTPUT = process.env.E2E_SERVER_LOGS ? 'pipe' : 'ignore';

export default defineConfig({
  testDir: './tests',
  // One shared dataset and a small box: run tests one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      name: 'mock',
      command: `node apps/admin/mock-backend/server.js --host 127.0.0.1 --port ${PORTS.mock} --data ${MOCK_DATA} --reset`,
      cwd: ROOT,
      url: `http://127.0.0.1:${PORTS.mock}/v1.1/stat?hash=x`,
      reuseExistingServer: true,
      timeout: 30_000,
    },
    {
      name: 'admin',
      command: 'npm start',
      cwd: join(ROOT, 'apps/admin'),
      env: appEnv('admin'),
      url: `http://127.0.0.1:${PORTS.admin}/admin`,
      reuseExistingServer: true,
      timeout: DEV_SERVER_TIMEOUT,
      stdout: SERVER_OUTPUT,
      stderr: SERVER_OUTPUT,
    },
    {
      // Not `npm start`: the student start script hard-codes PORT=3001.
      name: 'student',
      command: 'npx --no-install react-scripts start',
      cwd: join(ROOT, 'apps/student'),
      env: appEnv('student'),
      url: `http://127.0.0.1:${PORTS.student}/`,
      reuseExistingServer: true,
      timeout: DEV_SERVER_TIMEOUT,
      stdout: SERVER_OUTPUT,
      stderr: SERVER_OUTPUT,
    },
  ],
  projects: [
    // Where per-role logins (storageState) go once the apps have auth; today, a seed check.
    { name: 'setup', testMatch: /setup\/.*\.setup\.ts/ },
    {
      name: 'student',
      testDir: './tests/student',
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], baseURL: URLS.student },
    },
    {
      name: 'admin',
      testDir: './tests/admin',
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], baseURL: URLS.admin },
    },
  ],
});
