import { expect, type Page } from '@playwright/test'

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
  // Dashboard-Titel ist fuer alle Rollen und Viewports (Desktop/Mobil) sichtbar
  // (Sidebar-Brand ist mobil per CSS ausgeblendet und daher kein Ready-Signal).
  await page.waitForSelector('#dashboard-title', { state: 'visible', timeout: 15000 })
  await expect(page.locator('#dashboard-title')).toBeVisible({ timeout: 10000 })
}

export async function openMobileNavIfNeeded(page: Page) {
  // Auf Desktop gibt es keinen Hamburger-Button; mobil ist die Sidebar
  // hinter ihm versteckt und muss vor Nav-Klicks geoeffnet werden.
  const open = page.getByRole('button', { name: 'Navigation öffnen' })
  if (await open.isVisible()) {
    await open.click()
  }
}