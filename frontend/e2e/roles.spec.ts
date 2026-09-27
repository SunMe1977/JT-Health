import { expect, test } from '@playwright/test'
import { loginAsRole } from './helpers'

test.describe('Rollen & Zugriff (Frontend)', () => {
  test('Admin sieht Admin-Bereich mit Benutzern, Prompts und Providern', async ({ page }) => {
    await loginAsRole(page, 'admin')

    await expect(page.getByRole('banner').getByText('Admin', { exact: true })).toBeVisible()
    // /admin leitet auf die Benutzer-Unterseite um.
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/admin\/users$/)
    await expect(page.getByRole('heading', { name: 'Benutzer' })).toBeVisible()
    // Untermenue mit allen Admin-Bereichen.
    for (const label of [
      'Benutzer',
      'Prompt-Versionen',
      'AI-Provider',
      'Datenschutz',
      'Regression & Tests',
    ]) {
      await expect(page.getByRole('navigation').getByText(label, { exact: true })).toBeVisible()
    }

    await page.goto('/admin/users')
    // Benutzername steht in eigenem Element (Display-Name + Kontakt separat).
    await expect(page.getByText('therapeut', { exact: true }).first()).toBeVisible()

    await page.goto('/admin/prompts')
    await expect(page.getByRole('heading', { name: 'Prompt-Versionen' })).toBeVisible()
    await expect(page.locator('tr', { hasText: 'Dokumentation Physiotherapie' })).toBeVisible()

    await page.goto('/admin/providers')
    await expect(page.getByRole('heading', { name: 'AI-Provider' })).toBeVisible()
  })

  test('Mitarbeiter sieht kein Audit und keine KI-Funktionen', async ({ page }) => {
    await loginAsRole(page, 'mitarbeiter')

    await expect(page.getByText('Mitarbeiter', { exact: true })).toBeVisible()
    await expect(page.getByRole('navigation').getByText('Audit Log')).toHaveCount(0)
    // Eigene Aktivitaeten (u. a. Logins) sieht MITARBEITER trotzdem.
    await expect(page.getByRole('navigation').getByText('Aktivitäten')).toBeVisible()
    await page.goto('/activity')
    await expect(page.getByRole('heading', { name: 'Meine Aktivitäten' })).toBeVisible()
    await expect(page.getByText('Login').first()).toBeVisible()

    await page.goto('/patients')
    await page
      .locator('.patient-card', { hasText: 'Lukas Berger' })
      .getByRole('link', { name: 'Details →' })
      .click()
    await expect(page.getByRole('heading', { name: 'Lukas Berger' })).toBeVisible()

    await expect(page.getByText('AI-Dokumentation')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Dokumentationsentwurf erstellen' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Notiz speichern' })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Termine' }).click()
    await expect(page.getByRole('button', { name: 'Termin anlegen' })).toBeVisible()
  })

  test('Therapeut sieht keine Admin-Navigation', async ({ page }) => {
    await loginAsRole(page, 'therapeut')

    await expect(page.getByRole('navigation').getByText('Admin', { exact: true })).toHaveCount(0)
  })

  test('Admin verwaltet Benutzer-Permissions (Overview, Detail, Suche, Vergleich)', async ({ page }) => {
    await loginAsRole(page, 'admin')
    await page.goto('/admin/users')

    // Permissions Overview oben.
    await expect(page.getByRole('heading', { name: 'Users', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Roles', exact: true })).toBeVisible()
    // Listenspalten: letzte Aktivität + effektive Berechtigungen.
    await expect(page.getByRole('columnheader', { name: 'Letzte Aktivität' })).toBeVisible()
    await expect(page.getByRole('columnheader', { name: 'Berechtigungen' })).toBeVisible()

    // Detail öffnen (erster "effektiv"-Link).
    await page
      .getByRole('link', { name: /effektiv/ })
      .first()
      .click()
    await expect(page).toHaveURL(/\/admin\/users\/\d+\/permissions$/)
    await expect(page.getByRole('tab', { name: 'Effective permissions' })).toBeVisible()

    // Rollenvergleich.
    await page.getByRole('tab', { name: 'Role vs user' }).click()
    await expect(page.getByRole('columnheader', { name: 'Role' })).toBeVisible()
    await expect(page.getByRole('columnheader', { name: 'User' })).toBeVisible()

    // Suche filtert Permissions (Key steht mit Beschreibung in einer Zeile).
    await page.getByRole('tab', { name: 'Effective permissions' }).click()
    await page.getByLabel('Search permissions').fill('AUDIT_READ')
    await expect(page.getByText('AUDIT_READ').first()).toBeVisible()
    await expect(page.getByText('PATIENT_READ')).toHaveCount(0)
  })

  test('Therapeut/Mitarbeiter: Permission-Detail ist Forbidden', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/admin/users/2/permissions')
    await expect(page.getByRole('heading', { name: 'Kein Zugriff' })).toBeVisible()

    await loginAsRole(page, 'mitarbeiter')
    await page.goto('/admin/users/2/permissions')
    await expect(page.getByRole('heading', { name: 'Kein Zugriff' })).toBeVisible()
  })
})
