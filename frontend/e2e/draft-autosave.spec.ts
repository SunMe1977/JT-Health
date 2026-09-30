import { expect, test, type Page } from '@playwright/test'
import { loginAsRole } from './helpers'

/**
 * Serverseitiger Bearbeitungsstand fuer Dokumententwuerfe.
 *
 * Deckt die drei zugesagten Szenarien ab:
 *   1. Neuladen   -> Bearbeitungsstand kommt vom Server zurueck.
 *   2. Netzausfall -> Fehlerstatus, danach Retry/Recovery ohne Textverlust.
 *   3. Parallele Bearbeitung -> verstaendlicher Konflikt statt stillem Ueberschreiben.
 *
 * Der Text wird nie im Browser gespeichert; genau das prueft Szenario 1 mit.
 */

const DRAFT_PANEL = '.card:has-text("Strukturierter Entwurf")'
const DRAFT_TEXTAREA = 'textarea[aria-label="Entwurfstext"]'

async function openDocumentationTab(page: Page) {
  await page.getByRole('tab', { name: 'Dokumentation' }).click()
}

/** Dokumentation oeffnen und einen KI-Entwurf erzeugen, damit ein DRAFT zum Bearbeiten da ist. */
async function createAiDraft(page: Page) {
  await openDocumentationTab(page)
  await page
    .getByPlaceholder(/z\. B\.: Patient klagt/)
    .fill(
      'Patient klagt über Schmerzen im unteren Rücken beim Heben. Heute Mobilisation der LWS und Kräftigung der Rumpfmuskulatur durchgeführt. Verträgt Übungen gut.',
    )
  await page.getByRole('button', { name: 'Dokumentationsentwurf erstellen' }).click()
  await expect(page.locator(DRAFT_PANEL)).toBeVisible()
  await page.locator(DRAFT_PANEL).getByRole('button', { name: 'Bearbeiten', exact: true }).click()
}

/** Einen DRAFT aus der Liste zum Bearbeiten oeffnen (nach Reload / in der zweiten Rolle). */
async function openFirstDraftForEdit(page: Page) {
  await openDocumentationTab(page)
  const reviewPanel = page.locator('.card.approval-panel').first()
  await expect(reviewPanel).toBeVisible()
  await reviewPanel.getByRole('button', { name: 'Bearbeiten' }).click()
  await expect(page.locator(DRAFT_TEXTAREA)).toBeVisible()
}

function saveStatus(page: Page) {
  return page.locator('.draft-save [role="status"]')
}

test.describe('Dokumententwurf: serverseitiger Bearbeitungsstand', () => {
  test('Neuladen stellt den Bearbeitungsstand wieder her, ohne Freigabe', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/patients')
    await page
      .locator('.patient-card', { hasText: 'Lukas Berger' })
      .getByRole('link', { name: 'Details →' })
      .click()
    await expect(page.getByRole('heading', { name: 'Lukas Berger' })).toBeVisible()
    await createAiDraft(page)

    const editor = page.locator(DRAFT_TEXTAREA)
    const workingCopy = `${await editor.inputValue()}\n\nErgänzung des Therapeuten.`
    await editor.fill(workingCopy)

    // "Nicht gespeichert" ist ein eigener, sichtbarer Zustand …
    await expect(saveStatus(page)).toContainText('Nicht gespeichert', { timeout: 5000 })
    // … und danach wird serverseitig gesichert (ohne Freigabe).
    await expect(saveStatus(page)).toContainText('Gespeichert', { timeout: 20000 })

    await page.reload()
    await openFirstDraftForEdit(page)

    await expect(page.locator(DRAFT_TEXTAREA)).toHaveValue(workingCopy)
    // Ohne Freigabe: der Entwurf steht weiterhin unter Pruefung, nicht freigegeben.
    await expect(page.getByText('Draft').first()).toBeVisible()
  })

  test('Netzausfall: Fehler wird angezeigt und nach Retry geht nichts verloren', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/patients')
    await page
      .locator('.patient-card', { hasText: 'Lukas Berger' })
      .getByRole('link', { name: 'Details →' })
      .click()
    await expect(page.getByRole('heading', { name: 'Lukas Berger' })).toBeVisible()
    await createAiDraft(page)

    const editor = page.locator(DRAFT_TEXTAREA)
    await editor.fill(`${await editor.inputValue()}\n\nGesicherter Ausgangsstand.`)
    await expect(saveStatus(page)).toContainText('Gespeichert', { timeout: 20000 })

    // Speicherpfad blockieren, als wäre die Verbindung weg.
    await page.route('**/documents/*/draft', (route) => route.abort('internetdisconnected'))
    const offlineCopy = `${await editor.inputValue()}\n\nOffline getippt.`
    await editor.fill(offlineCopy)

    await expect(saveStatus(page)).toContainText('Speichern fehlgeschlagen', { timeout: 20000 })
    // Der Text bleibt sichtbar und im Speicherstatus als ungesichert gekennzeichnet.
    await expect(page.locator(DRAFT_TEXTAREA)).toHaveValue(offlineCopy)
    await expect(page.locator('.draft-save')).toHaveClass(/draft-save-error/)

    // Verbindung wieder da, Retry: der Stand wird serverseitig uebernommen.
    await page.unroute('**/documents/*/draft')
    await page.getByRole('button', { name: 'Erneut versuchen' }).click()
    await expect(saveStatus(page)).toContainText('Gespeichert', { timeout: 20000 })

    await page.reload()
    await openFirstDraftForEdit(page)
    await expect(page.locator(DRAFT_TEXTAREA)).toHaveValue(offlineCopy)
  })

  test('parallele Bearbeitung: Konflikt wird gezeigt, nichts wird stille ueberschrieben', async ({
    page,
    browser,
  }) => {
    await loginAsRole(page, 'therapeut')
    await page.goto('/patients')
    await page
      .locator('.patient-card', { hasText: 'Lukas Berger' })
      .getByRole('link', { name: 'Details →' })
      .click()
    await expect(page.getByRole('heading', { name: 'Lukas Berger' })).toBeVisible()
    await createAiDraft(page)

    const editor = page.locator(DRAFT_TEXTAREA)
    const mine = `${await editor.inputValue()}\n\nFassung Therapeut.`
    await editor.fill(mine)
    await expect(saveStatus(page)).toContainText('Gespeichert', { timeout: 20000 })

    // Zweiter Bearbeiter im zweiten Browser-Kontext (Admin darf fremde Entwuerfe korrigieren)
    // speichert denselben Entwurf mit der bereits veralteten Version.
    const otherContext = await browser.newContext()
    const other = await otherContext.newPage()
    await loginAsRole(other, 'admin')
    await other.goto('/patients')
    await other
      .locator('.patient-card', { hasText: 'Lukas Berger' })
      .getByRole('link', { name: 'Details →' })
      .click()
    await openFirstDraftForEdit(other)
    const otherEditor = other.locator(DRAFT_TEXTAREA)
    await otherEditor.fill(`${await otherEditor.inputValue()}\n\nFassung Admin.`)
    await expect(saveStatus(other)).toContainText('Gespeichert', { timeout: 20000 })
    await otherContext.close()

    // Der erste Tab kennt die neue Version nicht: 409 -> Konfliktdialog, kein Ueberschreiben.
    await editor.fill(`${mine}\n\nWeiter getippt.`)
    const conflictDialog = page.getByRole('alertdialog')
    await expect(conflictDialog).toBeVisible({ timeout: 20000 })
    await expect(conflictDialog).toContainText('Fassung im System')
    await expect(conflictDialog).toContainText('Meine Fassung')
    await expect(saveStatus(page)).toContainText('Konflikt')

    // Bewusste Aufloesung: Serverfassung uebernehmen.
    await conflictDialog.getByRole('button', { name: 'Fassung aus dem System übernehmen' }).click()
    await expect(page.locator(DRAFT_TEXTAREA)).toHaveValue(/Fassung Admin\./)
    await expect(page.locator(DRAFT_TEXTAREA)).not.toHaveValue(/Weiter getippt\./)
  })
})
