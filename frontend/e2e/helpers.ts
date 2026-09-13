import { Page } from '@playwright/test'

export async function loginAs(
  page: Page,
  username: string,
  password: string,
) {
  await page.goto('/login')
  await page.getByLabel('Benutzername').fill(username)
  await page.getByLabel('Passwort').fill(password)
  await Promise.all([
    page.waitForURL(/\/$/),
    page.getByRole('button', { name: 'Anmelden' }).click()
  ])
}