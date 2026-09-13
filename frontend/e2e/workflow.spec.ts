import { expect, test } from '@playwright/test'

test.describe('Demo-Workflow', () => {
  test('Therapeut: Login -> Dashboard -> Patient -> AI-Entwurf -> Freigabe -> Audit', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill('therapeut')
    await page.getByLabel('Passwort').fill('fz=yyXBVTQgikjfBE=')
    await Promise.all([
      page.waitForURL(/\/$/),
      page.getByRole('button', { name: 'Anmelden' }).click()
    ])
    await expect(page.getByText('JT Health', { exact: true })).toBeVisible()
    await expect(page.getByText('Therapeut', { exact: true })).toBeVisible()
    await expect(page.locator('.stat .value').first()).toBeVisible()

    await page.goto('/patients')
    const lukasCard = page.locator('.patient-card', { hasText: 'Lukas Berger' })
    await expect(lukasCard).toBeVisible()
    await lukasCard.getByRole('link', { name: 'Details →' }).click()

    await expect(page.getByRole('heading', { name: 'Lukas Berger' })).toBeVisible()
    await page.getByRole('tab', { name: 'Dokumentation' }).click()

    await page.getByPlaceholder(/z\. B\.: Patient klagt/).fill(
      'Patient klagt über Schmerzen im unteren Rücken beim Heben. Heute Mobilisation der LWS und Kräftigung der Rumpfmuskulatur durchgeführt. Verträgt Übungen gut.',
    )
    await page.getByRole('button', { name: 'Dokumentationsentwurf erstellen' }).click()

    const draftPanel = page.locator('.card', { hasText: 'Strukturierter Entwurf' })
    await expect(draftPanel).toBeVisible()
    await expect(draftPanel).toContainText('1. Befund')
    await expect(page.getByText(/fachliche Prüfung erforderlich/).first()).toBeVisible()

    await draftPanel.getByRole('button', { name: 'Freigeben' }).click()
    await expect(page.locator('.badge.approved').first()).toBeVisible()
    await expect(page.getByText('Freigegeben').first()).toBeVisible()

    await page.goto('/audit')
    await expect(page.getByRole('heading', { name: 'Audit Log' })).toBeVisible()
    const timeline = page.locator('.timeline')
    await expect(timeline.getByText('KI-Entwurf erstellt').first()).toBeVisible()
    await expect(timeline.getByText('Freigegeben').first()).toBeVisible()
    await expect(timeline.getByText('Lukas Berger').first()).toBeVisible()
  })
})
