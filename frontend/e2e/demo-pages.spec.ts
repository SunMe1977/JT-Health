import { expect, test } from '@playwright/test'

test.describe('Demo-Seiten: Dashboard, Termine, AI-Dokumentation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill('therapeut')
    await page.getByLabel('Passwort').fill('fz=yyXBVTQgikjfBE=')
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(page).toHaveURL(/\/$/)
  })

  test('Dashboard zeigt KPIs, Heute und AI-Box', async ({ page }) => {
    await expect(page.getByText('AI-gestützte Praxisorganisation')).toBeVisible()
    await expect(page.locator('.stat .value')).toHaveCount(4)
    await expect(page.getByText('Heute', { exact: true })).toBeVisible()
    await expect(page.getByText('Lukas Berger').first()).toBeVisible()
    await expect(page.getByText('AI Documentation')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Entwürfe ansehen →' })).toBeVisible()
  })

  test('Termine-Seite listet anstehende Termine', async ({ page }) => {
    await page.goto('/appointments')
    await expect(page.getByRole('heading', { name: 'Termine' })).toBeVisible()
    await expect(page.getByText('Lukas Berger').first()).toBeVisible()
    await expect(page.getByText('Elena Wagner').first()).toBeVisible()
  })

  test('AI-Dokumentation listet offene Entwürfe', async ({ page }) => {
    await page.goto('/documents')
    await expect(page.getByRole('heading', { name: 'AI Dokumentation' })).toBeVisible()
    await expect(page.getByText('Lukas Berger').first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Prüfen →' }).first()).toBeVisible()
  })

  test('Patienten-Cards mit Suche und Neuer-Patient-Dialog', async ({ page }) => {
    await page.goto('/patients')
    await page.getByPlaceholder(/Patienten suchen/).fill('Wagner')
    await expect(page.locator('.patient-card', { hasText: 'Elena Wagner' })).toBeVisible()
    await expect(page.locator('.patient-card', { hasText: 'Lukas Berger' })).toHaveCount(0)
    await page.getByPlaceholder(/Patienten suchen/).fill('')
    await expect(page.locator('.patient-card', { hasText: 'Lukas Berger' })).toBeVisible()

    await page.getByRole('button', { name: '+ Neuer Patient' }).click()
    await page.getByPlaceholder('Vorname').fill('E2E')
    await page.getByPlaceholder('Nachname').fill('Testling')
    await page.getByRole('button', { name: 'Anlegen' }).click()
    await expect(page.getByRole('heading', { name: 'E2E Testling' })).toBeVisible()
  })
})
