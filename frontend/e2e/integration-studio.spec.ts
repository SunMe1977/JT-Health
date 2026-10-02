import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'

test('Integration Studio und getrenntes Patientenportal mit echter Pilot-API', async ({ page, context }) => {
  test.skip(!process.env.PILOT_E2E_ENV, 'Isolierte synthetische Pilotumgebung erforderlich')
  test.setTimeout(120000)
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
  // New TOTP step avoids replaying another test's already-consumed admin code.
  await page.waitForTimeout(31000 - (Date.now() % 30000))
  const step = Buffer.alloc(8)
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const mac = createHmac('sha1', Buffer.from('12345678901234567890')).update(step).digest()
  const offset = mac[19] & 15
  const code = String((mac.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0')
  await page.getByLabel('Benutzername', { exact: true }).fill(env.BOOTSTRAP_ADMIN_USERNAME)
  await page.getByLabel('Passwort', { exact: true }).fill(env.BOOTSTRAP_ADMIN_PASSWORD)
  await page.getByLabel('Sicherheitscode', { exact: false }).fill(code)
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.locator('#dashboard-title')).toBeVisible()
  const patient = await page.evaluate(async () => {
    const response = await fetch('/api/v1/patients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firstName: 'Synthetic', lastName: `Integration-${Date.now()}` }),
    })
    if (!response.ok) throw new Error('Synthetic patient creation failed')
    return response.json() as Promise<{ id: number; firstName: string; lastName: string }>
  })
  await page.goto('/integrations')
  await expect(page.getByRole('heading', { name: 'Systeme verbinden' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Modul', exact: true }).selectOption('voice')
  await page.getByRole('button', { name: 'Testvorgang anlegen' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'HANDOVER_REQUIRED' })).toBeVisible()
  const operation = page
    .locator('.integration-operation')
    .filter({ has: page.getByRole('heading', { name: 'Telefonie · HANDOVER_REQUIRED' }) })
    .last()
  await operation.getByRole('button', { name: 'Übergabe übernehmen' }).click()
  await expect(page.getByRole('heading', { name: 'Telefonie · ACCEPTED' }).last()).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Synthetic Browser Client')
  await page.getByLabel('Zweck', { exact: true }).fill('Synthetic browser verification')
  await page.getByRole('button', { name: 'Zugang ausstellen' }).click()
  await expect(page.getByLabel('Einmaliges Geheimnis')).toHaveValue(/^jti_/)
  await page.getByRole('button', { name: 'Geheimnis ausblenden' }).click()
  await page.getByRole('combobox', { name: 'Patient', exact: true }).selectOption(String(patient.id))
  await page.getByLabel('Identität und sicheren Übergabeweg geprüft').check()
  await page.getByRole('button', { name: 'Einladung erstellen' }).click()
  const invitation = await page.getByLabel('Einladungscode (vertraulich)').inputValue()
  expect(invitation).toMatch(/^jtp_/)
  const portal = await context.newPage()
  await portal.goto('/patient-portal')
  await portal.getByLabel('Einladungscode', { exact: true }).fill(invitation)
  await portal.getByRole('button', { name: 'Portal öffnen' }).click()
  await expect(
    portal.getByRole('heading', { name: `${patient.firstName} ${patient.lastName}` }),
  ).toBeVisible()
  await portal.getByLabel('Titel', { exact: true }).fill('Synthetischer Patientenbericht')
  await portal
    .getByLabel('Text', { exact: true })
    .fill('Ausschließlich synthetischer Inhalt für den Integrationstest.')
  await portal.getByRole('button', { name: 'Unterlage speichern' }).click()
  await expect(portal.getByRole('heading', { name: 'Synthetischer Patientenbericht' })).toBeVisible()
  await portal.getByRole('button', { name: 'Quellenauszug erstellen' }).click()
  await expect(portal.getByRole('heading', { name: 'Entwurf zur fachlichen Prüfung' })).toBeVisible()
  await portal.getByRole('button', { name: 'Unterlagen freigeben' }).first().click()
  await page.getByRole('button', { name: 'Für mich freigegebene Berichte' }).click()
  await expect(page.getByRole('heading', { name: 'Synthetischer Patientenbericht' })).toBeVisible()
  const staffReports = await context.newPage()
  await staffReports.goto(`/patients/${patient.id}/shared`)
  await staffReports.getByRole('button', { name: 'Freigabe prüfen und Unterlagen abrufen' }).click()
  await expect(staffReports.getByRole('heading', { name: 'Synthetischer Patientenbericht' })).toBeVisible()
  await staffReports.close()
  await portal.getByRole('button', { name: 'Freigabe widerrufen' }).click()
  await page.getByRole('button', { name: 'Für mich freigegebene Berichte' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Keine aktuelle Patientenfreigabe' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Synthetischer Patientenbericht' })).toHaveCount(0)
  expect(await portal.evaluate(() => Object.keys(localStorage).some((key) => key.includes('portal')))).toBe(
    false,
  )
  await portal.getByRole('button', { name: 'Abmelden', exact: true }).click()
  await expect(portal.getByRole('heading', { name: 'Einladung einlösen' })).toBeVisible()
  await portal.close()
  await page.getByRole('combobox', { name: 'Patient', exact: true }).selectOption('0')
  await page.screenshot({
    path: `test-results/integration-studio-${test.info().project.name}.png`,
    fullPage: true,
  })
})
