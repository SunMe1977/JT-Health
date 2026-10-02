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
  // Shared synthetic admin: wait past both throttle and the previous test's consumed TOTP step.
  await page.waitForTimeout(Math.max(5200, 31000 - (Date.now() % 30000)))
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
  const patient = await page.evaluate(async () => {
    const response = await fetch('/api/v1/patients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firstName: 'Synthetic', lastName: 'PrivateDraft' }),
    })
    if (!response.ok) throw new Error('Synthetic patient creation failed')
    return response.json() as Promise<{ id: number }>
  })
  await page.goto(`/patients/${patient.id}`)
  await page.getByRole('button', { name: /Neue Notiz/ }).click()
  await page.getByLabel('Notiztext', { exact: true }).fill('Synthetischer privater Serverentwurf')
  await expect(
    page.getByText('Privater Entwurf auf dem Server gesichert. Noch nicht als Notiz gespeichert.'),
  ).toBeVisible()
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith('jt-health:note-draft:')),
    ),
  ).toEqual([])
  await page.reload()
  await page.getByRole('button', { name: /Neue Notiz/ }).click()
  await expect(page.getByLabel('Notiztext', { exact: true })).toHaveValue(
    'Synthetischer privater Serverentwurf',
  )
  await page.getByRole('button', { name: 'Dialog schließen' }).click()
  await page.evaluate(() =>
    localStorage.setItem(
      'jt-health:note-draft:["Synthetic Pilot Verification","pilot-admin",1]',
      JSON.stringify({ text: 'Synthetischer Entwurf', savedAt: new Date().toISOString() }),
    ),
  )
  const second = await context.newPage()
  await second.goto(`/patients/${patient.id}`)
  await second.getByRole('button', { name: /Neue Notiz/ }).click()
  await second.getByLabel('Notiztext', { exact: true }).fill('Synthetische Fassung aus zweitem Fenster')
  await expect(
    second.getByText('Privater Entwurf auf dem Server gesichert. Noch nicht als Notiz gespeichert.'),
  ).toBeVisible()
  await page.getByRole('button', { name: /Neue Notiz/ }).click()
  await page.getByLabel('Notiztext', { exact: true }).fill('Synthetische eigene Konfliktfassung')
  await expect(
    page.getByText('Der Entwurf wurde in einem anderen Tab geändert. Deine Eingabe bleibt hier erhalten.'),
  ).toBeVisible()
  await expect(page.getByLabel('Notiztext', { exact: true })).toHaveValue(
    'Synthetische eigene Konfliktfassung',
  )
  await page.getByRole('button', { name: 'Meine Eingabe behalten und sichern' }).click()
  await expect(
    page.getByText('Privater Entwurf auf dem Server gesichert. Noch nicht als Notiz gespeichert.'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Dialog schließen' }).click()
  const exported = await page.evaluate(
    async (id) => (await fetch(`/api/v1/patients/${id}/export`)).json(),
    patient.id,
  )
  expect(exported.format).toBe('jt-health-patient-v1')
  expect(exported.patient.id).toBe(patient.id)
  expect(JSON.stringify(exported)).not.toContain('eigene Konfliktfassung')
  expect(await page.evaluate(async () => (await (await fetch('/healthz')).json()).status)).toBe('UP')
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
