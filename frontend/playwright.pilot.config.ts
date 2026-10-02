import { defineConfig, devices } from '@playwright/test'
export default defineConfig({
  testDir: './e2e',
  testMatch: ['pilot-security.spec.ts', 'poc-workflow.spec.ts', 'integration-studio.spec.ts'],
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'https://pilot.jt-health.test:15443',
    ignoreHTTPSErrors: process.env.PILOT_TEST_TLS === 'true',
    launchOptions:
      process.env.PILOT_TEST_TLS === 'true'
        ? { args: ['--host-resolver-rules=MAP pilot.jt-health.test 127.0.0.1'] }
        : {},
    trace: 'off',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'mobile', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
  ],
})
