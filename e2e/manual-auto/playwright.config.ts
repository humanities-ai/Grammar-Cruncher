// The T25 audit run (docs/specs/title-ii-ada/plan.md "### T25."), kept out of `npm run test:e2e`:
//   npm run test:e2e -- -c manual-auto/playwright.config.ts
import { defineConfig, devices } from '@playwright/test';
import base from '../playwright.config';

export default defineConfig({
  testDir: '.',
  testMatch: ['probes.spec.ts', 'recorder.spec.ts'],
  // Playwright empties this at the start of a run, so it must not hold the evidence
  // (../test-results/manual-auto), which a sharded run adds to.
  outputDir: '../test-results/manual-auto-run',
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // One test is a state's whole set of page loads, or a few hundred Tab presses.
  timeout: 10 * 60_000,
  reporter: [['list']],
  // Without this a setup step that cannot run at a zoom width would wait out the whole test.
  use: { ...devices['Desktop Chrome'], actionTimeout: 15_000 },
  webServer: base.webServer,
});
