import { expect, test } from '@playwright/test'
import { loginAs } from './helpers'

test.describe('Demo-Seiten: Dashboard, Termine, AI-Dokumentation', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
  })

  test('Dashboard zeigt KPIs, Heute und AI-Box', async ({ page }) => {
    await expect(page.locator('#dashboard-title')).toBeVisible()
    await expect(page.getByText('Praxis-Puls')).toBeVisible()
    await expect(page.locator('.stat .value')).toHaveCount(4)
    await expect(page.getByText('Heute', { exact: true })).toBeVisible()
    await expect(page.getByText('Lukas Berger').first()).toBeVisible()
    await expect(page.getByText('AI-Status:')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Offene Entwürfe prüfen' })).toBeVisible()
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

    await page.getByRole('button', { name: 'Neuer Patient', exact: true }).click()
    await page.getByPlaceholder('Vorname').fill('E2E')
    await page.getByPlaceholder('Nachname').fill('Testling')
    await page.getByPlaceholder('Ort', { exact: true }).fill('Graz')
    await page.getByPlaceholder('Telefon', { exact: true }).fill('+43 660 111222')
    await page.getByRole('button', { name: 'Anlegen' }).click()
    await expect(page.getByRole('heading', { name: 'E2E Testling' })).toBeVisible()
    // Stammdaten aus der Anlage sind sichtbar ...
    await expect(page.getByText('Graz')).toBeVisible()
    await expect(page.getByText('+43 660 111222')).toBeVisible()
    // ... und nachtraglich bearbeitbar.
    await page.getByRole('button', { name: 'Bearbeiten' }).click()
    await page.getByLabel('E-Mail').fill('e2e@testling.example')
    await page.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(page.getByText('e2e@testling.example')).toBeVisible()
  })
})
