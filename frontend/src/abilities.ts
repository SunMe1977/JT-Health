import { createMongoAbility, type MongoAbility, type RawRuleOf } from '@casl/ability'
import type { LoginResponse } from './types'
import { effectivePermissions } from './rolePermissions'

type Action = 'read' | 'create' | 'generate' | 'update' | 'approve' | 'reject' | 'manage'
type SubjectName = 'Patient' | 'Document' | 'Audit' | 'Admin' | 'Note' | 'Appointment' | 'Activity' | 'all'

export interface DocumentInstance {
  type: 'Document'
  status: string
  createdBy: string | null
}

export type AppSubjects = SubjectName | DocumentInstance
export type AppAbility = MongoAbility<[Action, AppSubjects]>

const noRules: RawRuleOf<AppAbility>[] = []

function detectSubjectType(subject: AppSubjects): SubjectName {
  return typeof subject === 'string' ? subject : subject.type
}

/**
 * CASL-Abilities — NUR UX-Hiding, kein Security-Enforcement.
 * Quelle: Backend-Permissions (LoginResponse.permissions) wenn vorhanden,
 * sonst Rollen-Fallback über rolePermissions.ts (Spiegel der Backend-Matrix).
 *
 * Mapping Backend-Permission -> CASL (bestehende Action/Subject-Semantik erhalten):
 * - PATIENT_READ -> read Patient, PATIENT_CREATE/UPDATE -> create Patient (UX)
 * - DOCUMENT_READ -> read Document, DOCUMENT_GENERATE_AI/AI_DOCUMENT_GENERATE -> generate Document
 * - DOCUMENT_APPROVE/REJECT -> approve/reject Document (eigene DRAFTs, ADMIN: alle)
 * - DOCUMENT_UPDATE -> update Document (eigene DRAFTs: Bearbeitungsstand speichern)
 * - NOTE_CREATE -> create Note, APPOINTMENT_CREATE -> create Appointment
 * - AUDIT_READ -> read Audit + manage Admin, USER_READ -> manage Admin (Navi-Gate)
 * - ACTIVITY_READ_SELF -> read Activity (ADMIN: Backend 403 für my-activity, daher KEIN read Activity)
 */
export function defineAbilitiesFor(user: LoginResponse | null): AppAbility {
  if (!user) {
    return createMongoAbility<AppAbility>(noRules, { detectSubjectType })
  }

  const perms = effectivePermissions(user)
  const has = (p: string) => perms.has('*') || perms.has(p)
  const isAdmin = has('AUDIT_READ') || user.role === 'ADMIN'

  if (isAdmin && (perms.has('*') || has('USER_READ'))) {
    // ADMIN behält manage-all (bestehende Tests/Routen bauen darauf).
    // WICHTIG: ADMIN hat backend-seitig KEIN ACTIVITY_READ_SELF (my-activity -> 403).
    // CASL gibt ihm trotzdem read Activity für konsistente UX-Gates; die Route
    // /activity leitet Admins nach /audit um (App.tsx) — kein Security-Versprechen.
    return createMongoAbility<AppAbility>([{ action: 'manage', subject: 'all' }], {
      detectSubjectType,
    })
  }

  const rules: RawRuleOf<AppAbility>[] = []

  if (has('PATIENT_READ')) rules.push({ action: 'read', subject: 'Patient' })
  if (has('PATIENT_CREATE') || has('PATIENT_UPDATE')) rules.push({ action: 'create', subject: 'Patient' })
  if (has('DOCUMENT_READ')) rules.push({ action: 'read', subject: 'Document' })
  if (has('APPOINTMENT_READ')) rules.push({ action: 'read', subject: 'Appointment' })
  if (has('APPOINTMENT_CREATE')) rules.push({ action: 'create', subject: 'Appointment' })
  if (has('NOTE_READ')) rules.push({ action: 'read', subject: 'Note' })
  if (has('NOTE_CREATE')) rules.push({ action: 'create', subject: 'Note' })
  if (has('ACTIVITY_READ_SELF')) rules.push({ action: 'read', subject: 'Activity' })
  if (has('DOCUMENT_GENERATE_AI') || has('AI_DOCUMENT_GENERATE'))
    rules.push({ action: 'generate', subject: 'Document' })

  // Bearbeitungsstand speichern: nur eigene Entwuerfe im Status DRAFT — genau die
  // Bedingung, die das Backend (DOCUMENT_UPDATE + isDocumentOwner + DRAFT) prüft.
  if (has('DOCUMENT_UPDATE')) {
    rules.push({
      action: 'update',
      subject: 'Document',
      conditions: { status: 'DRAFT', createdBy: user.username },
    })
  }

  const canApprove = has('DOCUMENT_APPROVE') || has('DOCUMENT_REJECT')
  if (canApprove) {
    rules.push({
      action: ['approve', 'reject'],
      subject: 'Document',
      conditions: { status: 'DRAFT', createdBy: user.username },
    })
  }

  return createMongoAbility<AppAbility>(rules, { detectSubjectType })
}

/**
 * Darf dieser Entwurf bearbeitet (und damit der Bearbeitungsstand gespeichert) werden?
 * Serverseitig abgesichert; hier nur, um nicht editierbare Felder auch nur anzubieten.
 */
export function canEditDraft(
  ability: AppAbility,
  doc: { status: string; createdBy: string | null },
): boolean {
  if (doc.status !== 'DRAFT') return false
  return ability.can('update', { type: 'Document', status: doc.status, createdBy: doc.createdBy })
}

export function canManageDocument(
  ability: AppAbility,
  doc: { status: string; createdBy: string | null },
): boolean {
  if (doc.status !== 'DRAFT') return false
  return ability.can('approve', { type: 'Document', status: doc.status, createdBy: doc.createdBy })
}
