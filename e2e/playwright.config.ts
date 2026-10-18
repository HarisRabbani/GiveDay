import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against a running GiveDay instance seeded with demo data.
 *
 * Start the application first, for example:
 *   CREATE_WITH_DUMMY_DATA=true docker compose up --build
 *
 * then:
 *   cd e2e && npm install && npx playwright install chromium && npm test
 *
 * Set GIVEDAY_BASE_URL to point at a different instance.
 */
const baseURL = process.env.GIVEDAY_BASE_URL ?? 'http://localhost:8080';

export default defineConfig({
  testDir: './tests',
  // Flows share one seeded database, so running them in parallel would let one test's
  // booking change what another test sees. Serial execution keeps them independent.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Generous enough that a sign-in retried after the rate-limit window still fits.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    // The application issues a same-origin session cookie; nothing to configure beyond
    // letting the context keep cookies, which is the default.
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
