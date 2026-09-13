import { expect, test } from '@playwright/test'

test.describe('Regressionen: Entwürfe & Freigabe', () => {
  test('Therapeut kann eigenen Entwurf nach Reload aus der Historie freigeben', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill('therapeut')
    await page.getByLabel('Passwort').fill('fz=yyXBVTQgikjfBE=')
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(page).toHaveURL(/\/$/)

    await page.goto('/patients')
    await page.locator('.patient-card', { hasText: 'Lukas Berger' }).getByRole('link', { name: 'Details →' }).click()
    await page.getByRole('tab', { name: 'Dokumentation' }).click()
    await page.getByPlaceholder(/z\. B\.: Patient klagt/).fill('Patient klagt über Schmerzen im Knie.')
    await page.getByRole('button', { name: 'Dokumentationsentwurf erstellen' }).click()
    await expect(page.locator('.card', { hasText: 'Strukturierter Entwurf' })).toBeVisible()

    // Reload: der eigene DRAFT muss in der Historie weiterbearbeitbar sein (Freigeben/Ablehnen sichtbar)
    await page.reload()
    await page.getByRole('tab', { name: 'Dokumentation' }).click()
    await expect(page.getByText(/fachliche Prüfung erforderlich/).first()).toBeVisible()

    const historyCard = page.locator('.card', { hasText: 'Dokumentation #' }).first()
    await expect(historyCard.getByRole('button', { name: 'Freigeben' })).toBeVisible()
    await expect(historyCard.getByRole('button', { name: 'Ablehnen' })).toBeVisible()

    await historyCard.getByRole('button', { name: 'Freigeben' }).click()
    await expect(page.locator('.badge.approved').first()).toBeVisible()
  })

  test('Abgeschlossene Dokumentation zeigt keine Freigabe-/Ablehn-Aktionen', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill('admin')
    await page.getByLabel('Passwort').fill('ai$7XeL$PWXsLcuPDM')
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(page).toHaveURL(/\/$/)

    await page.goto('/patients/1')
    await expect(page.getByRole('heading', { name: 'Anna Mayer' })).toBeVisible()
    await page.getByRole('tab', { name: 'Dokumentation' }).click()

    const docCards = page.locator('.card', { hasText: 'Dokumentation #' })
    const approvedCard = docCards.filter({ has: page.locator('.badge.approved') }).first()
    await expect(approvedCard.getByRole('button', { name: 'Freigeben' })).toHaveCount(0)
    await expect(approvedCard.getByRole('button', { name: 'Ablehnen' })).toHaveCount(0)
  })
})
