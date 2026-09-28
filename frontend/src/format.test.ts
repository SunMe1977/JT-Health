import { describe, expect, it } from 'vitest'
import {
  auditActionClass,
  auditActionLabel,
  auditSentence,
  formatDate,
  formatDateTime,
  normalizeLineBreaks,
} from './format'

describe('formatDateTime', () => {
  it('formatiert ISO deutsch mit Uhrzeit', () => {
    const out = formatDateTime('2026-09-15T14:30:00')
    expect(out).toContain('15.09.2026')
    expect(out).toContain('14:30')
  })

  it('gibt Strich bei leerem Wert zurück', () => {
    expect(formatDateTime(null)).toBe('–')
    expect(formatDateTime(undefined)).toBe('–')
    expect(formatDate('')).toBe('–')
  })

  it('gibt unverständliche Werte unverändert zurück', () => {
    expect(formatDateTime('kein-datum')).toBe('kein-datum')
  })
})

describe('auditActionLabel', () => {
  it('kennt LOGIN und Freigabe', () => {
    expect(auditActionLabel('LOGIN')).toBe('Login')
    expect(auditActionLabel('DOCUMENT_APPROVED')).toBe('Freigegeben')
  })

  it('kennt Security-Events und Fallback', () => {
    expect(auditActionLabel('LOGIN_FAILED')).toBe('Login fehlgeschlagen')
    expect(auditActionLabel('ACCESS_DENIED')).toBe('Zugriff verweigert')
    expect(auditActionLabel('AI_FALLBACK_USED')).toBe('KI-Fallback verwendet')
  })

  it('fällt lesbar auf den Code zurück', () => {
    expect(auditActionLabel('IRGENDWAS')).toBe('Irgendwas')
    expect(auditActionLabel('GENERATE')).toBe('KI-Entwurf erstellt')
    expect(auditActionLabel('APPROVE')).toBe('Freigegeben')
  })
})

describe('auditActionClass', () => {
  it('ordnet Ablehnung und Freigabe zu', () => {
    expect(auditActionClass('DOCUMENT_REJECTED')).toBe('rejected')
    expect(auditActionClass('DOCUMENT_APPROVED')).toBe('approved')
    expect(auditActionClass('LOGIN')).toBe('action')
  })

  it('markiert Security-Verletzungen als rejected', () => {
    expect(auditActionClass('LOGIN_FAILED')).toBe('rejected')
    expect(auditActionClass('ACCESS_DENIED')).toBe('rejected')
    expect(auditActionClass('AI_FALLBACK_USED')).toBe('rejected')
  })
})

describe('normalizeLineBreaks', () => {
  it('wandelt maskierte Umbrüche in echte um', () => {
    expect(normalizeLineBreaks('a\\nb\\nc')).toBe('a\nb\nc')
  })

  it('lässt normale Texte unverändert', () => {
    expect(normalizeLineBreaks('a\nb')).toBe('a\nb')
    expect(normalizeLineBreaks('plain')).toBe('plain')
  })

  it('gibt Leerstring bei null zurück', () => {
    expect(normalizeLineBreaks(null)).toBe('')
    expect(normalizeLineBreaks(undefined)).toBe('')
  })
})

describe('auditSentence', () => {
  it('formuliert Freigabe und Login menschlich', () => {
    expect(
      auditSentence({ actor: 'therapeut', action: 'DOCUMENT_APPROVED', entityId: 5, patientId: 1 }),
    ).toBe('therapeut hat Dokumentation #5 freigegeben (Patient #1)')
    expect(auditSentence({ actor: 'therapeut', action: 'LOGIN' })).toBe('therapeut hat sich angemeldet')
  })

  it('kommuniziert Verweigerung und Fehler klar', () => {
    expect(auditSentence({ actor: 'x', action: 'ACCESS_DENIED' })).toBe('Zugriff verweigert für x')
    expect(auditSentence({ actor: 'x', action: 'LOGIN_FAILED' })).toBe('Anmeldung fehlgeschlagen für x')
  })

  it('fällt lesbar auf das Label zurück', () => {
    expect(auditSentence({ actor: 'admin', action: 'IRGENDWAS' })).toBe('admin: Irgendwas')
  })
})
