import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // Seriell: alle Tests teilen sich einen Backend-/DB-Stack. Parallele
  // Workers wuerden sich ueber fremde Datensaetze gegenseitig beeinflussen
  // (z. B. Freigabe eines DRAFTs, den ein anderer Test gerade prueft).
  workers: 1,
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 5174',
    url: 'http://localhost:5174',
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'mobile', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
  ],
})
