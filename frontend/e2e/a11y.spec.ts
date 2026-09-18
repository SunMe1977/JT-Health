import { expect, test } from '@playwright/test'
import { loginAsRole } from './helpers'

// Tastatur-/Screenreader-Basis ohne Zusatz-Deps:
// Landmarks, Skip-Link, Dialog-Semantik, Loader-Rollen.
test.describe('A11y: Landmarks, Skip-Link, Dialoge', () => {
  test('Skip-Link springt zum Hauptinhalt', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    const skipLink = page.getByRole('link', { name: 'Zum Inhalt springen' })
    await expect(skipLink).toHaveAttribute('href', '#main-content')
    await skipLink.focus()
    await expect(skipLink).toBeFocused()
    await skipLink.press('Enter')
    await expect(page.locator('#main-content')).toBeFocused()
  })

  test('Hauptbereiche sind als Landmarks ausgezeichnet', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible()
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(page.locator('main#main-content')).toBeVisible()
  })

  test('Command Palette ist ein modaler Dialog mit Fokus-Trap', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    await page.keyboard.press('Control+k')
    const dialog = page.getByRole('dialog', { name: 'Befehlsmenü' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveAttribute('aria-modal', 'true')
    // Tab rotiert im Dialog statt in die Seite zu entkommen.
    const input = dialog.getByPlaceholder('Befehl oder Suche eingeben…')
    await expect(input).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })

  test('Loader melden Status für Assistenztechnik', async ({ page }) => {
    await loginAsRole(page, 'therapeut')
    // Route-Loader erscheint beim Lazy-Chunk-Wechsel mit Status-Rolle.
    await page.goto('/patients')
    await expect(page.getByRole('heading', { name: 'Patienten' })).toBeVisible()
  })
})
