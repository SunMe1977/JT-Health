import { Page } from '@playwright/test'

export async function loginAs(
  page: Page,
  username: string,
  password: string,
) {
  await page.goto('/login')
  await page.getByLabel('Benutzername').fill(username)
  await page.getByLabel('Passwort').fill(password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await page.waitForURL(/\/$/, { timeout: 30000 })
  // Wait for dashboard to be fully loaded
  await expect(page.getByText('JT Health', { exact: true })).toBeVisible({ timeout: 10000 })
}