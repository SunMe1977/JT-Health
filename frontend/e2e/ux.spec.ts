import { expect, test } from '@playwright/test'
import { loginAsRole, openMobileNavIfNeeded } from './helpers'

test.describe('UX: Suche, Kalender, Verlauf, Einstellungen', () => {
  test('Notiz anlegen zeigt und fokussiert das Eingabefeld', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/patients')
    await page
      .locator('.patient-card', { hasText: 'Lukas Berger' })
      .getByRole('link', { name: 'Details →' })
      .click()
    await page.getByRole('tab', { name: 'Verlauf', exact: true }).click()
    await page.getByRole('button', { name: 'Notiz anlegen', exact: true }).click()
    const note = page
      .getByRole('dialog', { name: 'Neue Notiz' })
      .getByRole('textbox', { name: 'Notiztext', exact: true })
    await expect(note).toBeFocused()
    await expect(note).toBeInViewport({ ratio: 1 })
    await note.fill('Synthetischer Testentwurf')
    await expect(page.getByRole('button', { name: 'Notiz speichern' })).toBeEnabled()
  })

  test('Onboarding ist sichtbar und ausblendbar', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    const onboarding = page.locator('.onboarding')
    await expect(onboarding.getByText('Erste Schritte in der Praxis')).toBeVisible()
    // Auf vollstaendig geladenes Dashboard warten, damit beim Klick
    // kein Layout durch nachladende Sektionen mehr springt.
    await expect(page.getByText('AI-Status:')).toBeVisible()
    await onboarding.getByRole('button', { name: 'Ausblenden' }).click()
    await expect(page.locator('.onboarding')).toHaveCount(0)
  })

  test('Schnellsuche findet Patienten', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.getByPlaceholder('Schnellsuche …').fill('Lukas')
    const hit = page.locator('.search-results').getByRole('link', { name: 'Lukas Berger' })
    await expect(hit).toBeVisible()
    await hit.click()
    await expect(page.getByRole('heading', { name: 'Lukas Berger' })).toBeVisible()
  })

  test('Termine Wochenansicht und zurück zur Liste', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/appointments')
    await expect(page.getByRole('heading', { name: 'Termine' })).toBeVisible()
    await page.getByRole('tab', { name: 'Woche' }).click()
    await expect(page.getByRole('button', { name: 'Diese Woche' })).toBeVisible()
    await page.getByRole('tab', { name: 'Liste' }).click()
    await expect(page.getByRole('columnheader', { name: 'Zeitpunkt' })).toBeVisible()
  })

  test('Patienten-Verlauf zeigt Timeline', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/patients')
    await page
      .locator('.patient-card', { hasText: 'Lukas Berger' })
      .getByRole('link', { name: 'Details →' })
      .click()
    await expect(page.getByRole('heading', { name: 'Lukas Berger' })).toBeVisible()
    await page.getByRole('tab', { name: 'Verlauf' }).click()
    await expect(page.getByRole('heading', { name: 'Verlauf' })).toBeVisible()
    await expect(page.locator('.timeline li').first()).toBeVisible()
  })

  test('Audit-Filter und CSV-Export', async ({ page }) => {
    // Org-weites Audit Log ist ADMIN-sache (THERAPIST/MITARBEITER nutzen /activity).
    await loginAsRole(page, 'admin')
    await page.goto('/audit')
    await expect(page.getByRole('heading', { name: 'Audit Log' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'CSV exportieren' })).toBeVisible()
    await page.getByPlaceholder('Audit durchsuchen …').fill('therapeut')
    await expect(page.getByText('Patient #1').first()).toBeVisible()
    await page.getByPlaceholder('Audit durchsuchen …').fill('')
    // Aktions-Filter (serverseitig): nur Freigaben — kleine Treffermenge,
    // Seed-Eintrag Anna Mayer (Patient #1) bleibt sichtbar.
    await page.getByLabel('Aktion').selectOption('DOCUMENT_APPROVED')
    await expect(page.getByText('Patient #1').first()).toBeVisible()
    await page.getByLabel('Aktion').selectOption('ALL')
    // Leere Treffermenge: Filter bleiben bedienbar, Reset stellt alles wieder her.
    await page.getByPlaceholder('Audit durchsuchen …').fill('unmoeglicher-Name-xyz')
    await expect(page.getByText('Keine Treffer für diese Filter.')).toBeVisible()
    await expect(page.getByLabel('Aktion')).toBeVisible()
    await page.getByRole('button', { name: 'Filter zurücksetzen' }).click()
    await expect(page.getByText('Keine Treffer für diese Filter.')).toHaveCount(0)
  })

  test('Dokumentations-Filter', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/documents')
    await expect(page.getByRole('heading', { name: 'AI Dokumentation' })).toBeVisible()
    await page.getByPlaceholder('Entwürfe durchsuchen …').fill('Lukas Berger')
    await expect(page.getByText('Lukas Berger').first()).toBeVisible()
    await page.getByPlaceholder('Entwürfe durchsuchen …').fill('unmöglicher-Name-xyz')
    await expect(page.getByText('Keine Treffer für diese Filter.')).toBeVisible()
  })

  test('Einstellungen zeigen Profil und KI-Verarbeitung', async ({ page }) => {
    await loginAsRole(page, 'admin')
    await openMobileNavIfNeeded(page)
    await page.getByRole('link', { name: 'Einstellungen' }).first().click()
    await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Profil' })).toBeVisible()
    await expect(page.getByText('Pseudonymisierungs-Modus').first()).toBeVisible()
  })

  test('403 für Therapeut im Admin-Bereich', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: 'Kein Zugriff' })).toBeVisible()
  })

  test('KPI-Cards führen in die Bereiche', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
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
    await loginAsRole(page, 'therapeut')
    await page.goto('/patients')
    await expect(page.locator('.patient-card .avatar').first()).toBeVisible()
  })

  test('Tagesablauf zeigt den Praxistag', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await expect(page.getByText('Tagesablauf')).toBeVisible()
  })

  test('Demo-Fall spielt den Ablauf ab', async ({ page }) => {
    test.setTimeout(120_000)
    await loginAsRole(page, 'therapeut')
    await page.getByRole('button', { name: 'Demo-Fall abspielen' }).click()
    await expect(page.getByText('Demo-Fall abgeschlossen').first()).toBeVisible({ timeout: 60_000 })
    await page.getByRole('link', { name: /Zum Demo-Patienten/ }).click()
    await expect(page.getByRole('heading', { name: /Demo Fall/ })).toBeVisible()
  })

  test('Eingabe und Entwurf im Vergleich mit Struktur-Check', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/patients/1')
    await expect(page.getByRole('heading', { name: 'Anna Mayer' })).toBeVisible()
    await page.getByRole('tab', { name: 'Dokumentation' }).click()
    const card = page.locator('.card', { hasText: 'Dokumentation #' }).first()
    await expect(card.getByText('Struktur-Check')).toBeVisible()
    await card.getByRole('tab', { name: 'Vergleich' }).click()
    await expect(card.locator('pre.draft')).toHaveCount(2)
  })

  test('Arztbrief lässt sich öffnen und schließen', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/patients/1')
    await page.getByRole('tab', { name: 'Dokumentation' }).click()
    const cards = page.locator('.card', { hasText: 'Dokumentation #' })
    const approvedCard = cards.filter({ has: page.locator('.badge.approved') }).first()
    await approvedCard.getByRole('button', { name: 'Arztbrief drucken' }).click()
    await expect(page.getByText('Befundbericht / Arztbrief')).toBeVisible()
    await page.getByRole('button', { name: 'Schließen', exact: true }).click()
    await expect(page.getByText('Befundbericht / Arztbrief')).toHaveCount(0)
  })

  test('Logout beendet die Sitzung', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await openMobileNavIfNeeded(page)
    await page.getByRole('button', { name: 'Abmelden', exact: true }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.goto('/patients')
    await expect(page).toHaveURL(/\/login$/)
  })
})
