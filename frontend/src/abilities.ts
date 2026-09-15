import { createMongoAbility, type MongoAbility, type RawRuleOf } from '@casl/ability'
import type { LoginResponse } from './types'

type Action = 'read' | 'create' | 'generate' | 'approve' | 'reject' | 'manage'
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

export function defineAbilitiesFor(user: LoginResponse | null): AppAbility {
  if (!user) {
    return createMongoAbility<AppAbility>(noRules, { detectSubjectType })
  }

  if (user.role === 'ADMIN') {
    return createMongoAbility<AppAbility>(
      [{ action: 'manage', subject: 'all' }],
      { detectSubjectType },
    )
  }

  const rules: RawRuleOf<AppAbility>[] = [
    { action: 'read', subject: 'Patient' },
    { action: 'read', subject: 'Document' },
    { action: 'create', subject: 'Appointment' },
    { action: 'read', subject: 'Activity' },
  ]

  if (user.role === 'THERAPIST') {
     rules.push(
       { action: 'read', subject: 'Activity' },
       { action: 'create', subject: 'Note' },
      { action: 'generate', subject: 'Document' },
      {
        action: ['approve', 'reject'],
        subject: 'Document',
        conditions: { status: 'DRAFT', createdBy: user.username },
      },
    )
  }

  return createMongoAbility<AppAbility>(rules, { detectSubjectType })
}

export function canManageDocument(
  ability: AppAbility,
  doc: { status: string; createdBy: string | null },
): boolean {
  if (doc.status !== 'DRAFT') return false
  return ability.can('approve', { type: 'Document', status: doc.status, createdBy: doc.createdBy })
}
