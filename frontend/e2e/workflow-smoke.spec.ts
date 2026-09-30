import { expect, test } from '@playwright/test'
import { demoCredentials, loginAsRole } from './helpers'

test('@deploy Notizfenster, Wiederherstellung und Serverversion', async ({ page, request }, testInfo) => {
  const response = await request.get('/version.json', { headers: { 'Cache-Control': 'no-cache' } })
  expect(response.ok()).toBeTruthy()
  const { version } = await response.json()
  expect(version).toMatch(/^0\.1\.0\+[a-f0-9]{12}$/)
  if (process.env.EXPECTED_APP_VERSION) expect(version).toBe(process.env.EXPECTED_APP_VERSION)
  await loginAsRole(page, 'therapeut')
  await expect(page.getByLabel(`App-Version ${version}`, { exact: true })).toBeVisible()
  await page.goto('/patients')
  await page.getByRole('link', { name: 'Details →', exact: true }).first().click()
  await page.getByRole('button', { name: 'Notiz anlegen', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Neue Notiz', exact: true })
  await expect(dialog).toBeInViewport({ ratio: 1 })
  const note = dialog.getByRole('textbox', { name: 'Notiztext', exact: true })
  await expect(note).toBeFocused()
  await note.fill('Synthetischer Workflow-Test – nicht speichern.')
  await expect(dialog).toBeInViewport({ ratio: 1 })
  await expect(note).toBeFocused()
  await expect(dialog.getByText(/Entwurf auf diesem Gerät gesichert/)).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('note-dialog.png'),
    fullPage: false,
    animations: 'disabled',
  })
  await dialog.getByRole('button', { name: 'Schließen', exact: true }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Notiz anlegen', exact: true }).click()
  await expect(note).toHaveValue('Synthetischer Workflow-Test – nicht speichern.')
  await dialog.getByRole('button', { name: 'Entwurf verwerfen', exact: true }).click()
  await dialog.getByRole('button', { name: 'Entwurf endgültig verwerfen' }).click()
  await expect(note).toHaveValue('')
  await dialog.getByRole('button', { name: 'Schließen', exact: true }).click()
})

test('Gespeicherte Notiz wird ohne KI-Aufruf ins Dokumentationsfeld übernommen', async ({ page }) => {
  await loginAsRole(page, 'therapeut')
  await page.goto('/patients')
  await page
    .locator('.patient-card', { hasText: 'Lukas Berger' })
    .getByRole('link', { name: 'Details →' })
    .click()
  let generations = 0
  await page.route('**/documents/generate', async (route) => {
    generations++
    await route.abort()
  })
  await page.getByRole('button', { name: 'Dokumentation daraus erstellen', exact: true }).first().click()
  const field = page.locator('#notes-input')
  await expect(field).not.toHaveValue('')
  await expect(field).toBeFocused()
  expect(generations).toBe(0)
  await field.fill('Bereits vorhandene Eingabe')
  await page.getByRole('tab', { name: 'Übersicht', exact: true }).click()
  await page.getByRole('button', { name: 'Dokumentation daraus erstellen', exact: true }).first().click()
  const confirm = page.getByRole('dialog', { name: 'Vorhandene Eingabe ersetzen?' })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: 'Abbrechen', exact: true }).click()
  await page.getByRole('tab', { name: /^Dokumentation/ }).click()
  await expect(field).toHaveValue('Bereits vorhandene Eingabe')
})

test('Dokumentprüfung zeigt Ausgangsnotiz und bearbeitbaren Text zusammen', async ({ page }) => {
  await loginAsRole(page, 'therapeut')
  // Isolated read fixture: the live demo may have no pending drafts. No document is written.
  await page.route(/\/api\/(?:v1\/)?patients\/2(?:\?.*)?$/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.abort()
      return
    }
    const response = await route.fetch()
    const patient = await response.json()
    await route.fulfill({
      json: {
        ...patient,
        documents: [
          {
            id: 900002,
            patientId: 2,
            patientName: 'Demo',
            sourceNotes: 'Synthetische Ausgangsnotiz',
            aiDraft: 'Synthetischer KI-Entwurf',
            content: null,
            status: 'DRAFT',
            aiProvider: 'mock',
            aiModel: 'mock-doc',
            promptVersion: null,
            createdBy: demoCredentials('therapeut').username,
            approvedBy: null,
            createdAt: '2026-09-30T10:00:00Z',
            updatedAt: '2026-09-30T10:00:00Z',
            draftContent: null,
            draftVersion: 0,
          },
        ],
      },
    })
  })
  await page.goto('/patients/2')
  await page.getByRole('tab', { name: /^Dokumentation/ }).click()
  await expect(page.getByRole('heading', { name: 'Zur Prüfung (1)', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).first().click()
  await expect(page.getByRole('region', { name: 'Ausgangsnotiz', exact: true })).toBeVisible()
  await expect(
    page
      .getByRole('region', { name: 'Dokumentation prüfen', exact: true })
      .getByRole('textbox', { name: 'Entwurfstext' }),
  ).toBeEditable()
})

test('Mehrere Tabs erhalten beide Notizentwürfe bis zur bewussten Auswahl', async ({ page, context }) => {
  await loginAsRole(page, 'therapeut')
  await page.goto('/patients/2')
  await page.getByRole('button', { name: 'Notiz anlegen', exact: true }).click()
  const first = page.getByRole('textbox', { name: 'Notiztext', exact: true })
  await first.fill('Synthetischer Entwurf in Tab A')
  const other = await context.newPage()
  await other.goto('/patients/2')
  await other.getByRole('button', { name: 'Notiz anlegen', exact: true }).click()
  const second = other.getByRole('textbox', { name: 'Notiztext', exact: true })
  await expect(second).toHaveValue('Synthetischer Entwurf in Tab A')
  await second.fill('Synthetischer Entwurf in Tab B')
  await expect(page.getByRole('button', { name: 'Notiz speichern', exact: true })).toBeDisabled()
  await expect(first).toHaveValue('Synthetischer Entwurf in Tab A')
  await page.getByRole('button', { name: 'Entwurf aus anderem Tab übernehmen' }).click()
  await expect(first).toHaveValue('Synthetischer Entwurf in Tab B')
  await other.close()
  await context.setOffline(true)
  await expect(page.getByText(/Offline – der Entwurf bleibt/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Notiz speichern', exact: true })).toBeDisabled()
  await context.setOffline(false)
  await expect(page.getByRole('button', { name: 'Notiz speichern', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Entwurf verwerfen', exact: true }).click()
  await page.getByRole('button', { name: 'Entwurf endgültig verwerfen' }).click()
  await page.getByRole('button', { name: 'Verwerfen rückgängig machen' }).click()
  await expect(first).toHaveValue('Synthetischer Entwurf in Tab B')
  await page.getByRole('button', { name: 'Entwurf verwerfen', exact: true }).click()
  await page.getByRole('button', { name: 'Entwurf endgültig verwerfen' }).click()
  await page.getByRole('button', { name: 'Schließen', exact: true }).click()
})

test('KI-Eingabe überlebt Neuladen und überlange Notizen bleiben ungekürzt', async ({ page }) => {
  await loginAsRole(page, 'therapeut')
  await page.goto('/patients/2')
  await page.getByRole('tab', { name: /^Dokumentation/ }).click()
  await page.locator('#notes-input').fill('Synthetische KI-Eingabe ohne KI-Aufruf')
  await page.reload()
  await page.getByRole('tab', { name: /^Dokumentation/ }).click()
  await expect(page.locator('#notes-input')).toHaveValue('Synthetische KI-Eingabe ohne KI-Aufruf')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Gesicherte KI-Eingabe löschen' }).click()
  await expect(page.locator('#notes-input')).toHaveValue('')
  await page.getByRole('button', { name: 'Notiz anlegen', exact: true }).click()
  const note = page.getByRole('textbox', { name: 'Notiztext', exact: true })
  await note.fill('x'.repeat(10001))
  await expect(note).toHaveValue('x'.repeat(10001))
  await expect(page.getByRole('button', { name: 'Notiz speichern', exact: true })).toBeDisabled()
  await expect(page.getByRole('alert')).toContainText('kürzen')
  await note.fill('')
  await page.getByRole('button', { name: 'Schließen', exact: true }).click()
})
