import { defineConfig, devices } from '@playwright/test'
import { E2E_URL } from './e2e/settings.ts'

/** Browser tests against the built app (`npm run test:e2e` builds it first) and the server in fake mode. */
export default defineConfig({
  testDir: 'e2e',
  // One server with state (a fake sign-in lasts): the tests run one after the other, each in a fresh browser context.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: E2E_URL, trace: 'retain-on-failure', viewport: { width: 1280, height: 900 } },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 900 },
        // No test reaches the internet: every host name but the server's fails to resolve.
        launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] },
      },
    },
  ],
  webServer: { command: 'node e2e/serve.ts', url: `${E2E_URL}/`, reuseExistingServer: false, timeout: 30_000 },
})
