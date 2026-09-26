import { describe, expect, it } from 'vitest'
import { canManageDocument, defineAbilitiesFor } from './abilities'
import type { LoginResponse } from './types'

const user = (role: LoginResponse['role'], username = 'u'): LoginResponse => ({
  username,
  displayName: 'User',
  role,
  organisation: 'Org',
})

describe('defineAbilitiesFor', () => {
  it('ADMIN darf alles', () => {
    const ability = defineAbilitiesFor(user('ADMIN'))
    expect(ability.can('manage', 'all')).toBe(true)
    expect(ability.can('read', 'Activity')).toBe(true)
  })

  it('ADMIN mit Backend-Permissions behält manage-all', () => {
    const admin: LoginResponse = { ...user('ADMIN'), permissions: ['AUDIT_READ', 'USER_READ'] }
    const ability = defineAbilitiesFor(admin)
    expect(ability.can('manage', 'all')).toBe(true)
  })

  it('Backend-Permissions steuern CASL (manipulierte Rolle im Frontend nutzlos)', () => {
    // User behauptet ADMIN, Backend liefert aber nur MITARBEITER-Permissions:
    const forged: LoginResponse = {
      ...user('ADMIN'),
      permissions: ['PATIENT_READ', 'DOCUMENT_READ', 'ACTIVITY_READ_SELF'],
    }
    const ability = defineAbilitiesFor(forged)
    expect(ability.can('manage', 'all')).toBe(false)
    expect(ability.can('read', 'Audit')).toBe(false)
    expect(ability.can('generate', 'Document')).toBe(false)
    expect(ability.can('read', 'Patient')).toBe(true)
  })

  it('THERAPIST und MITARBEITER sehen eigene Aktivitäten, aber kein Audit', () => {
    for (const role of ['THERAPIST', 'MITARBEITER'] as const) {
      const ability = defineAbilitiesFor(user(role))
      expect(ability.can('read', 'Activity')).toBe(true)
      expect(ability.can('read', 'Audit')).toBe(false)
    }
  })

  it('nur THERAPIST darf Dokumente erzeugen', () => {
    expect(defineAbilitiesFor(user('THERAPIST')).can('generate', 'Document')).toBe(true)
    expect(defineAbilitiesFor(user('MITARBEITER')).can('generate', 'Document')).toBe(false)
  })

  it('ohne Benutzer darf man nichts', () => {
    const ability = defineAbilitiesFor(null)
    expect(ability.can('read', 'Patient')).toBe(false)
  })

  it('MITARBEITER sieht Patienten/Dokumente, darf aber nichts erzenzeugen', () => {
    const ability = defineAbilitiesFor(user('MITARBEITER'))
    expect(ability.can('read', 'Patient')).toBe(true)
    expect(ability.can('read', 'Document')).toBe(true)
    expect(ability.can('create', 'Patient')).toBe(false)
    expect(ability.can('create', 'Note')).toBe(false)
    expect(ability.can('generate', 'Document')).toBe(false)
    expect(ability.can('create', 'Appointment')).toBe(true)
  })
})

describe('canManageDocument', () => {
  const doc = (status: string, createdBy: string | null) => ({ status, createdBy })

  it('THERAPIST darf eigene DRAFTs freigeben, fremde nicht', () => {
    const ability = defineAbilitiesFor(user('THERAPIST', 'anna'))
    expect(canManageDocument(ability, doc('DRAFT', 'anna'))).toBe(true)
    expect(canManageDocument(ability, doc('DRAFT', 'bob'))).toBe(false)
  })

  it('kein DRAFT, keine Freigabe — unabhängig vom Ersteller', () => {
    const ability = defineAbilitiesFor(user('THERAPIST', 'anna'))
    expect(canManageDocument(ability, doc('APPROVED', 'anna'))).toBe(false)
    expect(canManageDocument(ability, doc('REJECTED', 'anna'))).toBe(false)
  })

  it('MITARBEITER darf nie freigeben', () => {
    const ability = defineAbilitiesFor(user('MITARBEITER', 'anna'))
    expect(canManageDocument(ability, doc('DRAFT', 'anna'))).toBe(false)
  })

  it('ADMIN darf alles verwalten', () => {
    const ability = defineAbilitiesFor(user('ADMIN'))
    expect(ability.can('manage', 'all')).toBe(true)
  })
})
