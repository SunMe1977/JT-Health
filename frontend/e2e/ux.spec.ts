import { expect, test } from '@playwright/test'

async function loginAs(
  page: import('@playwright/test').Page,
  username: string,
  password: string,
) {
  await page.goto('/login')
  await page.getByLabel('Benutzername').fill(username)
  await page.getByLabel('Passwort').fill(password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page).toHaveURL(/\/$/)
}

test.describe('UX: Suche, Kalender, Verlauf, Einstellungen', () => {
  test('Onboarding ist sichtbar und ausblendbar', async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
    const onboarding = page.locator('.onboarding')
    await expect(onboarding.getByText('Erste Schritte in der Praxis')).toBeVisible()
    await onboarding.getByRole('button', { name: 'Ausblenden' }).click()
    await expect(page.locator('.onboarding')).toHaveCount(0)
  })

  test('Schnellsuche findet Patienten', async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
    await page.getByPlaceholder('Schnellsuche …').fill('Lukas')
    const hit = page.locator('.search-results').getByRole('link', { name: 'Lukas Berger' })
    await expect(hit).toBeVisible()
    await hit.click()
    await expect(page.getByRole('heading', { name: 'Lukas Berger' })).toBeVisible()
  })

  test('Termine Wochenansicht und zurück zur Liste', async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
    await page.goto('/appointments')
    await expect(page.getByRole('heading', { name: 'Termine' })).toBeVisible()
    await page.getByRole('tab', { name: 'Woche' }).click()
    await expect(page.getByRole('button', { name: 'Diese Woche' })).toBeVisible()
    await page.getByRole('tab', { name: 'Liste' }).click()
    await expect(page.getByRole('columnheader', { name: 'Zeitpunkt' })).toBeVisible()
  })

  test('Patienten-Verlauf zeigt Timeline', async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
    await page.goto('/patients')
    await page.locator('.patient-card', { hasText: 'Lukas Berger' }).getByRole('link', { name: 'Details →' }).click()
    await expect(page.getByRole('heading', { name: 'Lukas Berger' })).toBeVisible()
    await page.getByRole('tab', { name: 'Verlauf' }).click()
    await expect(page.getByRole('heading', { name: 'Verlauf' })).toBeVisible()
    await expect(page.locator('.timeline li').first()).toBeVisible()
  })

  test('Audit-Filter und CSV-Export', async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
    await page.goto('/audit')
    await expect(page.getByRole('heading', { name: 'Audit Log' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'CSV exportieren' })).toBeVisible()
    await page.getByPlaceholder('Audit durchsuchen …').fill('Lukas Berger')
    await expect(page.getByText('Lukas Berger').first()).toBeVisible()
    await page.getByPlaceholder('Audit durchsuchen …').fill('')
  })

  test('Dokumentations-Filter', async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
    await page.goto('/documents')
    await expect(page.getByRole('heading', { name: 'AI Dokumentation' })).toBeVisible()
    await page.getByPlaceholder('Entwürfe durchsuchen …').fill('Lukas Berger')
    await expect(page.getByText('Lukas Berger').first()).toBeVisible()
    await page.getByPlaceholder('Entwürfe durchsuchen …').fill('unmöglicher-Name-xyz')
    await expect(page.getByText('Keine Treffer für diese Filter.')).toBeVisible()
  })

  test('Einstellungen zeigen Profil und KI-Verarbeitung', async ({ page }) => {
    await loginAs(page, 'admin', 'ai$7XeL$PWXsLcuPDM')
    await page.getByRole('link', { name: 'Einstellungen' }).first().click()
    await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Profil' })).toBeVisible()
    await expect(page.getByText('Pseudonymisierungs-Modus').first()).toBeVisible()
  })

  test('403 für Therapeut im Admin-Bereich', async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: 'Kein Zugriff' })).toBeVisible()
  })

  test('KPI-Cards führen in die Bereiche', async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
    await page.getByRole('link', { name: 'Zu den Patienten' }).click()
    await expect(page).toHaveURL(/\/patients$/)
    await page.goto('/')
    await page.getByRole('link', { name: 'Zu den Terminen' }).click()
    await expect(page).toHaveURL(/\/appointments$/)
    await page.goto('/')
    await page.getByRole('link', { name: 'Zu den Dokumentationsentwürfen' }).click()
    await expect(page).toHaveURL(/\/documents$/)
    await page.goto('/')
    await page.getByRole('link', { name: 'Zu den ausstehenden Freigaben' }).click()
    await expect(page).toHaveURL(/\/documents$/)
  })

  test('Patienten-Cards zeigen Avatare', async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
    await page.goto('/patients')
    await expect(page.locator('.patient-card .avatar').first()).toBeVisible()
  })
})
