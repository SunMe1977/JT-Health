import { createMongoAbility, type MongoAbility, type RawRuleOf } from '@casl/ability'
import type { LoginResponse } from './types'

type Action = 'read' | 'create' | 'generate' | 'approve' | 'reject' | 'manage'
type SubjectName = 'Patient' | 'Document' | 'Audit' | 'Admin' | 'Note' | 'Appointment' | 'all'

export interface DocumentInstance {
  type: 'Document'
  status: string
  createdBy: string | null
}

export type AppSubjects = SubjectName | DocumentInstance
export type AppAbility = MongoAbility<[Action, AppSubjects]>

const noRules: RawRuleOf<AppAbility>[] = []

export function defineAbilitiesFor(user: LoginResponse | null): AppAbility {
  if (!user) {
    return createMongoAbility<AppAbility>(noRules)
  }

  if (user.role === 'ADMIN') {
    return createMongoAbility<AppAbility>([{ action: 'manage', subject: 'all' }])
  }

  const rules: RawRuleOf<AppAbility>[] = [
    { action: 'read', subject: 'Patient' },
    { action: 'read', subject: 'Document' },
    { action: 'create', subject: 'Appointment' },
  ]

  if (user.role === 'THERAPIST') {
    rules.push(
      { action: 'read', subject: 'Audit' },
      { action: 'create', subject: 'Note' },
      { action: 'generate', subject: 'Document' },
      {
        action: ['approve', 'reject'],
        subject: 'Document',
        conditions: { status: 'DRAFT', createdBy: user.username },
      },
    )
  }

  return createMongoAbility<AppAbility>(rules)
}

export function canManageDocument(
  ability: AppAbility,
  doc: { status: string; createdBy: string | null },
): boolean {
  return ability.can('approve', { type: 'Document', status: doc.status, createdBy: doc.createdBy })
}
