import { expect, test } from '@playwright/test'

test.describe('Rollen & Zugriff (Frontend)', () => {
  test('Admin sieht Admin-Bereich mit Benutzern, Prompts und Providern', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill('admin')
    await page.getByLabel('Passwort').fill('ai$7XeL$PWXsLcuPDM')
    await page.getByRole('button', { name: 'Anmelden' }).click()

    await expect(page.getByRole('banner').getByText('Admin', { exact: true })).toBeVisible()
    await page.goto('/admin')

    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Benutzer' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Prompt-Versionen' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'AI-Provider' })).toBeVisible()
    await expect(page.locator('tr', { hasText: 'therapeut' })).toBeVisible()
    await expect(page.locator('tr', { hasText: 'Dokumentation Physiotherapie' })).toBeVisible()
  })

  test('Mitarbeiter sieht kein Audit und keine KI-Funktionen', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill('mitarbeiter')
    await page.getByLabel('Passwort').fill('PULpCoHMu=a9hnYo8y')
    await page.getByRole('button', { name: 'Anmelden' }).click()

    await expect(page.getByText('Mitarbeiter', { exact: true })).toBeVisible()
    await expect(page.getByRole('navigation').getByText('Audit Log')).toHaveCount(0)

    await page.goto('/patients')
    await page.locator('.patient-card', { hasText: 'Lukas Berger' }).getByRole('link', { name: 'Details →' }).click()
    await expect(page.getByRole('heading', { name: 'Lukas Berger' })).toBeVisible()

    await expect(page.getByText('AI-Dokumentation')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Dokumentationsentwurf erstellen' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Notiz speichern' })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Termine' }).click()
    await expect(page.getByRole('button', { name: 'Termin anlegen' })).toBeVisible()
  })

  test('Therapeut sieht keine Admin-Navigation', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill('therapeut')
    await page.getByLabel('Passwort').fill('fz=yyXBVTQgikjfBE=')
    await page.getByRole('button', { name: 'Anmelden' }).click()

    await expect(page.getByRole('navigation').getByText('Admin', { exact: true })).toHaveCount(0)
  })
})
