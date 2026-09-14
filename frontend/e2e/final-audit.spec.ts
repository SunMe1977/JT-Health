import { expect, test } from '@playwright/test'
import { loginAs } from './helpers'

test.describe('Final UI audit', () => {
  test('mobile navigation opens and closes without taking page space', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Mobile drawer check runs on the mobile project')
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')

    const open = page.getByRole('button', { name: 'Navigation öffnen' })
    await expect(open).toBeVisible()
    await open.click()
    await expect(
      page.getByRole('navigation').getByRole('link', { name: 'Patienten', exact: true }),
    ).toBeVisible()
    // Schliessen per Nav-Link: Der Toggle in der Topbar liegt bei
    // geoeffnetem Drawer unter diesem, der Backdrop-Mittelpunkt ebenso
    // (Drawer ist 280px breit). Link-Klick schliesst den Drawer per onClick.
    await page.getByRole('navigation').getByRole('link', { name: 'Dashboard', exact: true }).click()
    await expect(page.locator('.mobile-nav-backdrop')).toHaveCount(0)
    await expect(page).toHaveURL(/\/$/)
  })

  test('patient tabs support keyboard navigation', async ({ page }) => {
    await loginAs(page, 'therapeut', 'fz=yyXBVTQgikjfBE=')
    await page.goto('/patients/1')
    await expect(page.getByRole('heading', { name: 'Anna Mayer' })).toBeVisible()

    const overview = page.locator('#patient-tab-overview')
    await overview.focus()
    await overview.press('ArrowRight')
    await expect(page.locator('#patient-tab-docs')).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('#patient-panel')).toBeVisible()
  })
})
