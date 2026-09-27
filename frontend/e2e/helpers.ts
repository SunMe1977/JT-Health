import { expect, type Page } from '@playwright/test'

export type DemoRole = 'admin' | 'therapeut' | 'mitarbeiter'

// Demo-Credentials kommen aus der Umgebung (CI-Secrets/Workflow-Env).
// Fallbacks sind NUR lokale Demo-Seed-Passwörter (nie Produktion) und
// existieren, damit `npx playwright test` lokal ohne Env weiterläuft.
const DEMO_PASSWORD_FALLBACK: Record<DemoRole, string> = {
  admin: 'ai$7XeL$PWXsLcuPDM',
  therapeut: 'fz=yyXBVTQgikjfBE=',
  mitarbeiter: 'PULpCoHMu=a9hnYo8y',
}

const DEMO_USER_FALLBACK: Record<DemoRole, string> = {
  admin: 'admin',
  therapeut: 'therapeut',
  mitarbeiter: 'mitarbeiter',
}

export function demoCredentials(role: DemoRole): { username: string; password: string } {
  const key = role.toUpperCase()
  return {
    username: process.env[`E2E_${key}_USER`] ?? DEMO_USER_FALLBACK[role],
    password: process.env[`E2E_${key}_PASSWORD`] ?? DEMO_PASSWORD_FALLBACK[role],
  }
}

/** Rollen-Login ohne hartcodierte Secrets in den Specs. */
export async function loginAsRole(page: Page, role: DemoRole) {
  const { username, password } = demoCredentials(role)
  await loginAs(page, username, password)
}

export async function loginAs(page: Page, username: string, password: string) {
  // Frischer Start: Falls der Test zuvor als andere Rolle angemeldet war,
  // ist /login als eingeloggter User nicht erreichbar (NotFound/Redirect).
  // Cookies loeschen stellt sicher, dass das Login-Formular erscheint.
  await page.context().clearCookies()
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
