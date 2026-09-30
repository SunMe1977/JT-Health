// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { AiProvenanceLine, AiWorkflowBanner, aiProvenanceSuffix } from './AiProvenance'
import type { Document } from '../types'

afterEach(cleanup)

const doc: Document = {
  id: 7,
  patientId: 1,
  patientName: 'Anna Mayer',
  sourceNotes: 'Notizen',
  aiDraft: 'Entwurf',
  content: null,
  status: 'DRAFT',
  aiProvider: 'kilo',
  aiModel: 'mock-doc',
  promptVersion: 'Dokumentation v3',
  createdBy: 'therapeut',
  approvedBy: null,
  createdAt: '2026-09-20T10:00:00',
  updatedAt: '2026-09-20T10:00:00',
  draftContent: null,
  draftVersion: 0,
  draftUpdatedBy: null,
  draftUpdatedAt: null,
}

describe('AiProvenanceLine', () => {
  it('zeigt KI-Herkunft, Modell, Prompt, Status und Reviewer-Hinweis', () => {
    const { container } = render(<AiProvenanceLine doc={doc} />)
    const text = container.textContent ?? ''
    expect(text).toContain('KI-generiert')
    expect(text).toContain('kilo/mock-doc')
    expect(text).toContain('Dokumentation v3')
    expect(text).toContain('Entwurf')
    expect(text).toContain('Prüfung ausstehend')
  })

  it('zeigt den Reviewer bei Freigabe', () => {
    const { container } = render(
      <AiProvenanceLine doc={{ ...doc, status: 'APPROVED', approvedBy: 'admin' }} />,
    )
    expect(container.textContent ?? '').toContain('geprüft von admin')
  })
})

describe('aiProvenanceSuffix', () => {
  it('fasst Provider, Modell und Prompt kompakt zusammen', () => {
    expect(aiProvenanceSuffix(doc)).toBe('KI-generiert (kilo/mock-doc) · Prompt Dokumentation v3')
  })

  it('verträgt fehlende Prompt-Version', () => {
    expect(aiProvenanceSuffix({ aiProvider: 'mock', aiModel: 'mock-doc', promptVersion: null })).toBe(
      'KI-generiert (mock/mock-doc) · Prompt –',
    )
  })
})

describe('AiWorkflowBanner', () => {
  it('rendert alle Workflow-Schritte mit prominentem Mensch-Schritt', () => {
    const { container } = render(<AiWorkflowBanner stage={1} />)
    const steps = container.querySelectorAll('.gov-step')
    expect(steps).toHaveLength(5)
    expect(container.querySelectorAll('.gov-step-human')).toHaveLength(3)
    expect(container.querySelectorAll('.gov-human-tag')).toHaveLength(3)
    expect(container.querySelector('.gov-step-current')?.textContent).toContain('Menschliche Prüfung')
  })

  it('markiert abgeschlossene Schritte und blendet Hinweis kompakt aus', () => {
    const { container } = render(<AiWorkflowBanner stage={4} compact />)
    expect(container.querySelectorAll('.gov-step-done')).toHaveLength(4)
    expect(container.querySelector('.gov-note')).toBeNull()
  })
})
