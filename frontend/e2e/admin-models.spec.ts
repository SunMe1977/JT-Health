import { expect, test } from '@playwright/test'

const isFreeModel = (value: string) => value.endsWith(':free') || value.endsWith('/free')

test.describe('Admin: Kilo-Modell und Regression', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill('admin')
    await page.getByLabel('Passwort').fill('ai$7XeL$PWXsLcuPDM')
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible()
  })

  test('Kilo-Modell waehlen, speichern, bleibt nach Reload erhalten', async ({ page }) => {
    const select = page.getByLabel(/Kilo-Modell/)
    await expect(select).toBeVisible()

    const values: string[] = await select.evaluate((el) =>
      Array.from((el as HTMLSelectElement).options).map((o) => o.value),
    )
    expect(values.length).toBeGreaterThanOrEqual(1)
    for (const value of values) {
      expect(isFreeModel(value), `nur Free-Modelle erwartet: ${value}`).toBe(true)
    }

    const current = await select.inputValue()
    const target = values.find((v) => v !== current) ?? current
    if (target !== current) {
      await select.selectOption(target)
      await page.getByRole('button', { name: 'Modell speichern' }).click()
      await expect(page.getByText(/Gespeichert/)).toBeVisible()
    }

    await page.reload()
    await expect(page.getByLabel(/Kilo-Modell/)).toHaveValue(target)
  })

  test('Regression zeigt echtes Modell, Meldung und Vorschlag', async ({ page }) => {
    await page
      .getByRole('button', { name: 'Regression gegen alle Testfälle ausführen' })
      .click()

    const table = page.getByTestId('evaluations-table')
    // Mock-Provider (CI/E2E-Stack): frische Zeilen tragen das echte Mock-Modell
    const mockRows = table.locator('tbody tr', { hasText: 'mock-doc' })
    await expect(mockRows.first()).toBeVisible()
    await expect(mockRows.first()).toContainText('PASS')

    await mockRows.first().locator('summary').click()
    await expect(mockRows.first().getByText('Meldung (Eingabe)')).toBeVisible()
    await expect(mockRows.first().getByText('Vorschlag (KI-Output)')).toBeVisible()
    await expect(mockRows.first().getByRole('button', { name: 'Bewerten' })).toBeVisible()
  })
})
