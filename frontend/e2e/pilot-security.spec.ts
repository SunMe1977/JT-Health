import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'

test('Pilot: MFA, Sitzungserneuerung und Entwurflöschung in zwei Tabs', async ({
  page,
  context,
}, testInfo) => {
  test.skip(
    !process.env.PILOT_E2E_ENV || testInfo.project.name !== 'chromium',
    'Isolierte synthetische Pilotumgebung erforderlich',
  )
  const env = Object.fromEntries(
    readFileSync(process.env.PILOT_E2E_ENV!, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.includes('='))
      .map((line) => {
        const index = line.indexOf('=')
        return [line.slice(0, index), line.slice(index + 1)]
      }),
  )
  await page.goto('/login')
  await expect(page.getByText('Pilotversion · Nur freigegebene Testfälle')).toBeVisible()
  await page.getByLabel('Benutzername', { exact: true }).fill(env.BOOTSTRAP_ADMIN_USERNAME)
  await page.getByLabel('Passwort', { exact: true }).fill(env.BOOTSTRAP_ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.locator('#login-error')).toBeVisible()
  expect((await context.cookies()).some((cookie) => cookie.name === 'jthealth_access')).toBe(false)
  await page.waitForTimeout(5200) // Persisted per-account MFA attempt interval.
  const step = Buffer.alloc(8)
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const mac = createHmac('sha1', Buffer.from('12345678901234567890')).update(step).digest()
  const offset = mac[19] & 15
  const otp = String((mac.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0')
  await page.getByLabel('Sicherheitscode', { exact: false }).fill(otp)
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.locator('#dashboard-title')).toBeVisible()
  expect(
    await page.evaluate(async () => (await fetch('/api/v1/auth/refresh', { method: 'POST' })).status),
  ).toBe(200)
  await page.evaluate(() =>
    localStorage.setItem(
      'jt-health:note-draft:["Synthetic Pilot Verification","pilot-admin",1]',
      JSON.stringify({ text: 'Synthetischer Entwurf', savedAt: new Date().toISOString() }),
    ),
  )
  const second = await context.newPage()
  await second.goto('/')
  await expect(second.locator('#dashboard-title')).toBeVisible()
  await page.getByRole('button', { name: /Abmelden/ }).click()
  await expect(page.locator('#username')).toBeVisible()
  await expect(second.locator('#username')).toBeVisible()
  expect(
    await second.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith('jt-health:note-draft:')),
    ),
  ).toEqual([])
  expect(await second.evaluate(async () => (await fetch('/api/v1/auth/me')).status)).toBe(401)
})
