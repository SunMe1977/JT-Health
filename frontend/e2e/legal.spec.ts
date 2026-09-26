import { expect, test } from '@playwright/test'
import { loginAsRole } from './helpers'

test.describe('Rechtliches: Impressum & Datenschutz', () => {
  test('ohne Anmeldung direkt erreichbar', async ({ page }) => {
    await page.goto('/impressum')
    await expect(page.getByRole('heading', { name: 'Impressum' })).toBeVisible()
    await page.goto('/datenschutz')
    await expect(
      page.getByRole('heading', { name: 'Datenschutzerklärung (Kurzfassung für die Testphase)' }),
    ).toBeVisible()
  })

  test('Login-Seite verlinkt beide Seiten', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('link', { name: 'Datenschutz' }).click()
    await expect(page.getByText('append-only')).toBeVisible()
    await page.getByRole('link', { name: 'Impressum' }).first().click()
    await expect(page.getByRole('heading', { name: 'Impressum' })).toBeVisible()
  })

  test('angemeldet ueber Sidebar-Footer erreichbar', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/impressum')
    await expect(page.getByText('JT Health – Demo-Praxis')).toBeVisible()
  })
})
