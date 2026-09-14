import { expect, test } from '@playwright/test'
import { loginAs } from './helpers'

const isFreeModel = (value: string) => value.endsWith(':free') || value.endsWith('/free')

test.describe('Admin: Kilo-Modell und Regression', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'admin', 'ai$7XeL$PWXsLcuPDM')
    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible()
    // Auf vollstaendigen Daten-Load warten, damit waehrend der Interaktion
    // kein Layout mehr springt (Tabellen oberhalb laden asynchron nach).
    await expect(page.getByRole('cell', { name: 'therapeut', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Regression gegen alle Testfälle ausführen' })).toBeVisible()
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
    // Auf geladene Prompt-Daten warten (Button ist bis dahin deaktiviert),
    // sonst wuerde der Klick ins Leere laufen
    const runButton = page.getByRole('button', { name: 'Regression gegen alle Testfälle ausführen' })
    await expect(runButton).toBeEnabled()
    await runButton.click()

    const table = page.getByTestId('evaluations-table')
    // Mock-Provider (CI/E2E-Stack): frische Zeilen tragen das echte Mock-Modell
    const mockRows = table.locator('tbody tr', { hasText: 'mock-doc' })
    await expect(mockRows.first()).toBeVisible({ timeout: 30_000 })
    await expect(mockRows.first()).toContainText('PASS')

    await mockRows.first().locator('summary').scrollIntoViewIfNeeded()
    // Force-Click: Das Summary liegt in einer horizontal scrollbaren Tabelle;
    // auf schmalen Viewports landet der Klickpunkt am Container-Rand, wo der
    // Hit-Test danebenliegende Elemente trifft, obwohl das Summary sichtbar ist.
    await mockRows.first().locator('summary').click({ force: true })
    await expect(mockRows.first().getByText('Meldung (Eingabe)')).toBeVisible()
    await expect(mockRows.first().getByText('Vorschlag (KI-Output)')).toBeVisible()
    await expect(mockRows.first().getByRole('button', { name: 'Bewerten' })).toBeVisible()
  })

  test('Testfall-Marker anpassen und zuruecksetzen (Roundtrip)', async ({ page }) => {
    const block = page.locator('details:has(#markers-1)')
    await block.locator('summary').click()
    const area = page.locator('#markers-1')
    const original = await area.inputValue()
    const modified = original ? `${original};E2E-Marker` : 'E2E-Marker'

    await area.fill(modified)
    // Auf abgeschlossenen PUT warten, sonst ist die folgende Assertion
    // vom Server-Roundtrip abhaengig (pre + textarea zeigen dann beide den Marker).
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/test-cases/') && r.request().method() === 'PUT',
      ),
      block.getByRole('button', { name: 'Marker speichern' }).click(),
    ])
    await expect(block.locator('pre', { hasText: 'E2E-Marker' })).toBeVisible()

    await page.reload()
    const reloaded = page.locator('details:has(#markers-1)')
    await reloaded.locator('summary').click()
    await expect(page.locator('#markers-1')).toHaveValue(modified)

    await page.locator('#markers-1').fill(original)
    await reloaded.getByRole('button', { name: 'Marker speichern' }).click()
    await page.reload()
    const restored = page.locator('details:has(#markers-1)')
    await restored.locator('summary').click()
    await expect(page.locator('#markers-1')).toHaveValue(original)
  })
})
