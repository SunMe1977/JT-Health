import { expect, test } from '@playwright/test'

test.describe('Final UI audit', () => {
  test('mobile navigation opens and closes without taking page space', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Mobile drawer check runs on the mobile project')
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill('therapeut')
    await page.getByLabel('Passwort').fill('fz=yyXBVTQgikjfBE=')
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(page).toHaveURL(/\/$/)

    const open = page.getByRole('button', { name: 'Navigation öffnen' })
    await expect(open).toBeVisible()
    await open.click()
    await expect(page.getByRole('navigation').getByText('Patienten', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Navigation schließen' }).first().click()
    await expect(page.locator('.mobile-nav-backdrop')).toHaveCount(0)
  })

  test('patient tabs support keyboard navigation', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Benutzername').fill('therapeut')
    await page.getByLabel('Passwort').fill('fz=yyXBVTQgikjfBE=')
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await page.goto('/patients/1')
    await expect(page.getByRole('heading', { name: 'Anna Mayer' })).toBeVisible()

    const overview = page.locator('#patient-tab-overview')
    await overview.focus()
    await overview.press('ArrowRight')
    await expect(page.locator('#patient-tab-docs')).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('#patient-panel')).toBeVisible()
  })
})
