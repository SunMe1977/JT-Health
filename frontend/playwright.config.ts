import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // Tests run against docker stack (frontend on 5173, backend on 8095)
  // Seriell: alle Tests teilen sich einen Backend-/DB-Stack. Parallele
  // Workers wuerden sich ueber fremde Datensaetze gegenseitig beeinflussen
  // (z. B. Freigabe eines DRAFTs, den ein anderer Test gerade prueft).
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'mobile', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
  ],
})
