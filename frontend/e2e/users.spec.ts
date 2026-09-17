import { expect, test, type Page } from '@playwright/test'
import { loginAs, openMobileNavIfNeeded } from './helpers'

const uniqueName = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`

async function logout(page: Page) {
  await openMobileNavIfNeeded(page)
  await page.getByRole('button', { name: 'Abmelden' }).click()
  await expect(page.getByRole('button', { name: 'Anmelden' })).toBeVisible()
}

async function openRowMenu(page: Page, username: string) {
  const row = page.locator('tr', { hasText: username })
  await row.getByText('Aktionen', { exact: true }).click()
  return row
}

test.describe('Benutzerverwaltung', () => {
  test('Admin legt Benutzer an, der sich anmelden kann', async ({ page }) => {
    const username = uniqueName('e2e-user')
    await loginAs(page, 'admin', 'ai$7XeL$PWXsLcuPDM')
    await page.goto('/admin/users')
    await expect(page.getByRole('heading', { name: 'Benutzer' })).toBeVisible()

    await page.getByRole('button', { name: 'Neuer Benutzer' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Benutzername').fill(username)
    await dialog.getByLabel('Vorname').fill('E2E')
    await dialog.getByLabel('Nachname').fill('Benutzer')
    await expect(dialog.getByLabel('Anzeigename')).toHaveValue('E2E Benutzer')
    await dialog.getByLabel('Rolle').selectOption('THERAPIST')
    await dialog.getByLabel('E-Mail').fill('e2e-benutzer@example.com')
    await dialog.getByLabel('Ort', { exact: true }).fill('Linz')
    await dialog.getByLabel('Passwort', { exact: true }).fill('e2e-passwort-1')
    await dialog.getByRole('button', { name: 'Benutzer anlegen' }).click()
    await expect(page.locator('tr', { hasText: username })).toBeVisible()
    await expect(page.locator('tr', { hasText: username })).toContainText('e2e-benutzer@example.com')
    await expect(page.locator('tr', { hasText: username })).toContainText('Linz')

    // Stammdaten nachtraglich bearbeiten.
    const userRow = await openRowMenu(page, username)
    await userRow.getByRole('button', { name: 'Bearbeiten' }).click()
    const editDialog = page.getByRole('dialog')
    await editDialog.getByLabel('Telefon').fill('+43 660 000111')
    await editDialog.getByLabel('Straße und Hausnummer').fill('Testgasse 7')
    await editDialog.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(page.locator('tr', { hasText: username })).toContainText('+43 660 000111')

    await logout(page)
    await loginAs(page, username, 'e2e-passwort-1')
    await expect(page.locator('#dashboard-title')).toBeVisible()
  })

  test('Deaktivierter Benutzer kann sich nicht anmelden', async ({ page }) => {
    const username = uniqueName('e2e-deaktiv')
    await loginAs(page, 'admin', 'ai$7XeL$PWXsLcuPDM')
    await page.goto('/admin/users')

    await page.getByRole('button', { name: 'Neuer Benutzer' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Benutzername').fill(username)
    await dialog.getByLabel('Anzeigename').fill('E2E Deaktiviert')
    await dialog.getByLabel('Rolle').selectOption('MITARBEITER')
    await dialog.getByLabel('Passwort', { exact: true }).fill('e2e-passwort-2')
    await dialog.getByRole('button', { name: 'Benutzer anlegen' }).click()
    const row = page.locator('tr', { hasText: username })
    await expect(row).toBeVisible()

    await row.getByText('Aktionen', { exact: true }).click()
    await row.getByRole('button', { name: 'Deaktivieren' }).click()
    // Exakter Badge-Text: wartet den PATCH-Roundtrip ab (Button-Label
    // "Deaktivieren" wuerde als Substring sofort matchen).
    await expect(row.getByText('Deaktiviert', { exact: true })).toBeVisible()

    await logout(page)
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill(username)
    await page.getByLabel('Passwort').fill('e2e-passwort-2')
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(page.getByRole('alert')).toContainText('Ungueltige Anmeldedaten')

    // Aufraeumen: wieder aktivieren
    await loginAs(page, 'admin', 'ai$7XeL$PWXsLcuPDM')
    await page.goto('/admin/users')
    const activeRow = page.locator('tr', { hasText: username })
    await activeRow.getByText('Aktionen', { exact: true }).click()
    await activeRow.getByRole('button', { name: 'Aktivieren' }).click()
    await expect(
      page.locator('tr', { hasText: username }).getByText('Aktiv', { exact: true }),
    ).toBeVisible()
  })

  test('Benutzer aendert eigenes Passwort in den Einstellungen', async ({ page }) => {
    const username = uniqueName('e2e-passwort')
    await loginAs(page, 'admin', 'ai$7XeL$PWXsLcuPDM')
    await page.goto('/admin/users')

    await page.getByRole('button', { name: 'Neuer Benutzer' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Benutzername').fill(username)
    await dialog.getByLabel('Anzeigename').fill('E2E Passwort')
    await dialog.getByLabel('Rolle').selectOption('MITARBEITER')
    await dialog.getByLabel('Passwort', { exact: true }).fill('e2e-passwort-3')
    await dialog.getByRole('button', { name: 'Benutzer anlegen' }).click()
    await expect(page.locator('tr', { hasText: username })).toBeVisible()

    await logout(page)
    await loginAs(page, username, 'e2e-passwort-3')
    await page.goto('/settings')
    await page.getByLabel('Aktuelles Passwort').fill('e2e-passwort-3')
    await page.getByLabel('Neues Passwort', { exact: true }).fill('e2e-passwort-4')
    await page.getByLabel('Neues Passwort wiederholen').fill('e2e-passwort-4')
    await page.getByRole('button', { name: 'Passwort ändern' }).click()
    await expect(page.getByText('Passwort geändert')).toBeVisible()

    await logout(page)
    await loginAs(page, username, 'e2e-passwort-4')
    await expect(page.locator('#dashboard-title')).toBeVisible()
  })
})
