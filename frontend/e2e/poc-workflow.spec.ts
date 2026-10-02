import { expect, test, type Page } from '@playwright/test'
import type { Document, PatientDetail } from '../src/types'

// Stateful synthetic API: runs the real browser UI without touching patient data or an AI provider.
async function fixture(page: Page) {
  const patient: PatientDetail = {
    id: 901,
    firstName: 'Test',
    lastName: 'Workflow',
    organisation: 'Testpraxis',
    street: null,
    zipCode: null,
    city: null,
    country: null,
    phone: null,
    email: null,
    birthDate: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    appointments: [],
    documents: [],
    notes: [],
  }
  const state = { patient, keys: [] as string[], delay: null as Promise<void> | null, failPrompts: false }
  const privateDrafts = new Map<string, { key: string; content: string | null; revision: string }>()
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '/api')
    const method = route.request().method()
    const json = (data: unknown, status = 200) => route.fulfill({ status, json: data })
    if (path === '/api/workspace-drafts') {
      if (method === 'GET') return json([...privateDrafts.values()])
      const request = route.request().postDataJSON()
      if ((privateDrafts.get(request.key)?.revision ?? null) !== request.expectedRevision)
        return json({ message: 'Versionskonflikt' }, 409)
      const entry = { key: request.key, content: request.content, revision: crypto.randomUUID() }
      privateDrafts.set(entry.key, entry)
      return json(entry)
    }
    if (path === '/api/auth/me')
      return json({
        username: 'tester',
        displayName: 'Tester',
        role: 'ADMIN',
        organisation: 'Testpraxis',
        permissions: ['*'],
      })
    if (path === '/api/ai/models') return json({ defaultModel: 'mock', models: ['mock'] })
    if (path === '/api/admin/prompts/options')
      return state.failPrompts
        ? json({ message: 'Vorlagen nicht erreichbar' }, 400)
        : json([{ id: 1, label: 'Testvorlage', active: true }])
    if (path.endsWith('/communications')) return json([])
    if (path === '/api/patients')
      return json({
        content: [patient, { ...patient, id: 902, firstName: 'Andere' }],
        page: 0,
        size: 20,
        totalElements: 2,
        totalPages: 1,
      })
    if (path === '/api/patients/901' && method === 'GET') return json(patient)
    if (path === '/api/patients/902' && method === 'GET')
      return json({ ...patient, id: 902, firstName: 'Andere', documents: [], notes: [] })
    if (path === '/api/patients/901/notes' && method === 'POST') {
      const note = {
        id: 51,
        patientId: 901,
        body: route.request().postDataJSON().body,
        author: 'tester',
        createdAt: new Date().toISOString(),
      }
      patient.notes.push(note)
      return json(note, 201)
    }
    if (path === '/api/patients/901/documents/generate') {
      state.keys.push(route.request().headers()['idempotency-key'])
      const body = route.request().postDataJSON()
      if (state.delay) await state.delay
      const doc: Document = {
        id: 71,
        patientId: 901,
        patientName: 'Test Workflow',
        sourceNotes: body.sourceNotes,
        aiDraft: 'Synthetische KI-Testantwort',
        content: null,
        status: 'DRAFT',
        aiProvider: 'mock',
        aiModel: 'mock',
        promptVersion: '1',
        createdBy: 'tester',
        approvedBy: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      if (!patient.documents.length) patient.documents.push(doc)
      return json(patient.documents[0])
    }
    if (path === '/api/patients/901/documents/71/draft' && method === 'PUT') {
      const body = route.request().postDataJSON()
      const doc = patient.documents[0]
      if (body.expectedVersion !== (doc.draftVersion ?? 0))
        return json(
          {
            message: 'Konflikt',
            serverContent: doc.draftContent,
            serverVersion: doc.draftVersion,
            documentStatus: doc.status,
          },
          409,
        )
      Object.assign(doc, {
        draftContent: body.content,
        draftVersion: (doc.draftVersion ?? 0) + 1,
        draftUpdatedBy: 'tester',
        draftUpdatedAt: new Date().toISOString(),
      })
      return json(doc)
    }
    if (path.includes('/documents/generation/')) return json({ status: 'COMPLETED', documentId: 71 })
    if (path === '/api/patients/901/documents/71/approve') {
      Object.assign(patient.documents[0], {
        content: route.request().postDataJSON().content,
        status: 'APPROVED',
        approvedBy: 'tester',
      })
      return json(patient.documents[0])
    }
    return json({ message: `Unconfigured synthetic endpoint: ${path}` }, 404)
  })
  await page.goto('/patients/901')
  await expect(page.getByRole('button', { name: 'Notiz anlegen', exact: true })).toBeVisible()
  return state
}
async function docs(page: Page) {
  await page.getByRole('tab', { name: /^Dokumentation/ }).click()
}

test('Kompletter synthetischer Ablauf: Notiz → KI → Bearbeiten → Freigabe → Wiederöffnen', async ({
  page,
}) => {
  const state = await fixture(page)
  await page.getByRole('button', { name: 'Notiz anlegen', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Neue Notiz', exact: true })
  await dialog.getByText('Strukturierte Notizvorlage', { exact: true }).click()
  await dialog.getByLabel('Befund', { exact: true }).fill('Synthetischer Befund')
  await dialog.getByLabel('Maßnahme', { exact: true }).fill('Synthetische Maßnahme')
  await dialog.getByRole('button', { name: 'Vorlage an Notiz anhängen' }).click()
  await expect(dialog.getByRole('textbox', { name: 'Notiztext', exact: true })).toHaveValue(
    /Synthetischer Befund/,
  )
  await dialog.getByRole('button', { name: 'Speichern und Dokumentation vorbereiten' }).click()
  await expect(page.locator('#notes-input')).toHaveValue(/Synthetischer Befund/)
  await page.getByRole('button', { name: 'Dokumentationsentwurf erstellen', exact: true }).click()
  const editor = page.locator('.workflow-review').locator('textarea')
  await page.locator('.workflow-review').getByRole('button', { name: 'Bearbeiten', exact: true }).click()
  await editor.fill('Geprüfte synthetische Dokumentation')
  await page.locator('.workflow-review').getByRole('button', { name: 'Freigeben', exact: true }).click()
  await expect.poll(() => state.patient.documents[0]?.status).toBe('APPROVED')
  await page.reload()
  await docs(page)
  await expect(page.getByText('Geprüfte synthetische Dokumentation', { exact: true })).toBeVisible()
  expect(state.patient.notes).toHaveLength(1)
  expect(state.keys).toHaveLength(1)
})

test('Während der KI-Anfrage ergänzter Text bleibt erhalten', async ({ page }) => {
  const state = await fixture(page)
  await docs(page)
  let complete!: () => void
  state.delay = new Promise((resolve) => {
    complete = resolve
  })
  await page.locator('#notes-input').fill('Ursprüngliche Notiz')
  await page.getByRole('button', { name: 'Dokumentationsentwurf erstellen', exact: true }).click()
  await expect.poll(() => state.keys.length).toBe(1)
  await page.locator('#notes-input').fill('Neue Ergänzung während der Anfrage')
  complete()
  await expect(
    page.getByRole('button', { name: 'Dokumentationsentwurf erstellen', exact: true }),
  ).toBeEnabled()
  await expect(page.locator('#notes-input')).toHaveValue('Neue Ergänzung während der Anfrage')
})

test('Neuladen findet den Auftrag wieder und verwendet denselben Schlüssel', async ({ page }) => {
  const state = await fixture(page)
  await docs(page)
  let complete!: () => void
  state.delay = new Promise((resolve) => {
    complete = resolve
  })
  await page.locator('#notes-input').fill('Wiederaufnehmbarer Auftrag')
  await page.getByRole('button', { name: 'Dokumentationsentwurf erstellen', exact: true }).click()
  await expect.poll(() => state.keys.length).toBe(1)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Auftrag wiederaufnehmen' })).toBeVisible()
  complete()
  state.delay = null
  await page.getByRole('button', { name: 'Auftragsstatus prüfen' }).click()
  await expect(page.getByText(/Dokument fertig/)).toBeVisible()
  await page.getByRole('button', { name: 'Auftrag wiederaufnehmen' }).click()
  await expect.poll(() => state.keys.length).toBe(2)
  expect(state.keys[1]).toBe(state.keys[0])
  await expect(page.getByRole('button', { name: 'Auftrag wiederaufnehmen' })).toHaveCount(0)
})

test('Patientenwechsel isoliert verspätete KI-Antworten', async ({ page }) => {
  const state = await fixture(page)
  await docs(page)
  let complete!: () => void
  state.delay = new Promise((resolve) => {
    complete = resolve
  })
  await page.locator('#notes-input').fill('Nur für Patient 901')
  await page.getByRole('button', { name: 'Dokumentationsentwurf erstellen', exact: true }).click()
  await expect.poll(() => state.keys.length).toBe(1)
  await page.evaluate(() => {
    history.pushState({}, '', '/patients/902')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await docs(page)
  await page.locator('#notes-input').fill('Patient 902 bleibt unverändert')
  complete()
  await expect(page.locator('#notes-input')).toHaveValue('Patient 902 bleibt unverändert')
  await expect(page.getByText('Synthetische KI-Testantwort', { exact: true })).toHaveCount(0)
})

test('Vorlagenfehler sind sichtbar und können neu geladen werden', async ({ page }) => {
  const state = await fixture(page)
  state.failPrompts = true
  await page.reload()
  await expect(page.getByRole('alert').filter({ hasText: 'Vorlagen nicht erreichbar' })).toBeVisible()
  state.failPrompts = false
  await page.getByRole('button', { name: 'Erneut laden' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Vorlagen nicht erreichbar' })).toHaveCount(0)
})

test('Alle Dokumente laden, filtern und ausgewählte Notizen bündeln', async ({ page }) => {
  const state = await fixture(page)
  state.patient.documents = Array.from({ length: 8 }, (_, i) => ({
    id: i + 1,
    patientId: 901,
    patientName: 'Test Workflow',
    sourceNotes: '',
    aiDraft: `Archivtext ${i + 1}`,
    content: null,
    status: 'APPROVED',
    aiProvider: 'mock',
    aiModel: 'mock',
    promptVersion: null,
    createdBy: 'tester',
    approvedBy: 'tester',
    createdAt: '2026-09-30T10:00:00',
    updatedAt: '2026-09-30T10:00:00',
  }))
  state.patient.documents.push({
    ...state.patient.documents[0],
    id: 9,
    aiDraft: 'Offener Entwurf',
    status: 'DRAFT',
  })
  state.patient.notes = [1, 2].map((id) => ({
    id,
    patientId: 901,
    body: `Bündelnotiz ${id}`,
    author: 'tester',
    createdAt: `2026-09-0${id}T10:00:00`,
  }))
  await page.reload()
  await docs(page)
  await expect(page.getByText('Archivtext 8', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: /Weitere Dokumente laden/ }).click()
  await expect(page.getByText('Archivtext 8', { exact: true })).toBeVisible()
  await page.getByLabel('Dokumente durchsuchen').fill('Archivtext 8')
  await expect(page.getByText('1 Dokumente gefunden')).toBeVisible()
  await page.getByLabel('Dokumentstatus').selectOption('DRAFT')
  await expect(page.getByText('0 Dokumente gefunden')).toBeVisible()
  await expect(page.getByRole('tab', { name: /Dokumentation.*1/ })).toBeVisible()
  await page.getByText('Mehrere Notizen zusammenführen', { exact: true }).click()
  await page.getByRole('checkbox', { name: /Bündelnotiz 1/ }).check()
  await page.getByRole('checkbox', { name: /Bündelnotiz 2/ }).check()
  await page.getByRole('button', { name: 'Ausgewählte Notizen übernehmen' }).click()
  await expect(page.locator('#notes-input')).toHaveValue(/Bündelnotiz 1[\s\S]*Bündelnotiz 2/)
})
