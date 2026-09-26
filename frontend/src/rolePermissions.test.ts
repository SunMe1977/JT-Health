import { describe, expect, it } from 'vitest'
import { effectivePermissions, hasPermission, ROLE_PERMISSIONS } from './rolePermissions'

describe('rolePermissions (UX-Spiegel der Backend-Matrix)', () => {
  it('ADMIN hat Wildcard', () => {
    expect(ROLE_PERMISSIONS.ADMIN).toContain('*')
    expect(hasPermission({ role: 'ADMIN' }, 'AUDIT_READ')).toBe(true)
    expect(hasPermission({ role: 'ADMIN' }, 'AI_PROVIDER_MANAGE')).toBe(true)
  })

  it('THERAPIST darf AI generieren, aber kein Admin', () => {
    const u = { role: 'THERAPIST' as const }
    expect(hasPermission(u, 'AI_DOCUMENT_GENERATE')).toBe(true)
    expect(hasPermission(u, 'DOCUMENT_APPROVE')).toBe(true)
    expect(hasPermission(u, 'AUDIT_READ')).toBe(false)
    expect(hasPermission(u, 'USER_READ')).toBe(false)
    expect(hasPermission(u, 'AI_PROVIDER_MANAGE')).toBe(false)
    expect(hasPermission(u, 'AI_PROMPT_MANAGE')).toBe(false)
  })

  it('MITARBEITER hat nur Basis-Rechte', () => {
    const u = { role: 'MITARBEITER' as const }
    expect(hasPermission(u, 'PATIENT_READ')).toBe(true)
    expect(hasPermission(u, 'APPOINTMENT_CREATE')).toBe(true)
    expect(hasPermission(u, 'ACTIVITY_READ_SELF')).toBe(true)
    expect(hasPermission(u, 'PATIENT_CREATE')).toBe(false)
    expect(hasPermission(u, 'NOTE_CREATE')).toBe(false)
    expect(hasPermission(u, 'AI_DOCUMENT_GENERATE')).toBe(false)
    expect(hasPermission(u, 'AUDIT_READ')).toBe(false)
    expect(hasPermission(u, 'USER_READ')).toBe(false)
    expect(hasPermission(u, 'AI_PROVIDER_MANAGE')).toBe(false)
  })

  it('Backend-Permissions überschreiben die Rollen-Matrix', () => {
    const u = { role: 'MITARBEITER' as const, permissions: ['AUDIT_READ'] }
    expect(hasPermission(u, 'AUDIT_READ')).toBe(true)
    expect(hasPermission(u, 'PATIENT_READ')).toBe(false)
    expect(effectivePermissions(u).has('AUDIT_READ')).toBe(true)
  })

  it('null hat keine Rechte', () => {
    expect(hasPermission(null, 'PATIENT_READ')).toBe(false)
    expect(effectivePermissions(null).size).toBe(0)
  })
})
