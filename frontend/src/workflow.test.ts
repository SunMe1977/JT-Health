import { describe, expect, it } from 'vitest'
import {
  REVIEW_SLA_HOURS,
  completedFromAudit,
  filterTasks,
  priorityFor,
  sortTasks,
  splitMine,
  tasksFromAppointments,
  tasksFromAudit,
  tasksFromCommunications,
  tasksFromOpenDocuments,
  type WorkTask,
} from './workflow'
import type { AuditEntry, DashboardAppointment, OpenDocument } from './types'

const NOW = '2026-09-28T12:00:00'

const docs: OpenDocument[] = [
  {
    id: 1,
    patientId: 10,
    patientName: 'Anna Mayer',
    aiProvider: 'kilo',
    aiModel: 'mock-doc',
    status: 'DRAFT',
    createdAt: '2026-09-28T10:00:00',
  },
  {
    id: 2,
    patientId: 11,
    patientName: 'Lukas Berger',
    aiProvider: 'kilo',
    aiModel: 'mock-doc',
    status: 'DRAFT',
    createdAt: '2026-09-20T10:00:00',
  },
]

const appts: DashboardAppointment[] = [
  { id: 1, patientId: 10, patientName: 'Anna Mayer', occursAt: '2026-09-28T15:00:00', reason: 'Therapie' },
  { id: 2, patientId: 11, patientName: 'Lukas Berger', occursAt: '2026-09-20T09:00:00', reason: 'Kontrolle' },
]

function audit(partial: Partial<AuditEntry> & { id: number; action: string }): AuditEntry {
  return {
    actorUserId: null,
    actor: 'therapeut',
    entityType: null,
    entityId: null,
    patientId: null,
    model: null,
    promptVersion: null,
    detail: 'detail',
    createdAt: NOW,
    ...partial,
  }
}

describe('priorityFor', () => {
  it('overdue schlägt alles', () => {
    expect(priorityFor(null, NOW, true)).toBe('high')
    expect(priorityFor('2026-09-30T12:00:00', NOW, true)).toBe('high')
  })

  it('stufen nach Fälligkeit ab', () => {
    expect(priorityFor(null, NOW, false)).toBe('normal')
    expect(priorityFor('2026-09-28T20:00:00', NOW, false)).toBe('medium')
    expect(priorityFor('2026-10-05T12:00:00', NOW, false)).toBe('normal')
  })
})

describe('tasksFromOpenDocuments', () => {
  it('erzeugt Review-Tasks mit 48h-SLA', () => {
    const tasks = tasksFromOpenDocuments(docs, NOW)
    expect(tasks).toHaveLength(2)
    expect(tasks[0].stage).toBe(3)
    expect(tasks[0].overdue).toBe(false)
    expect(tasks[0].actionTo).toBe('/patients/10')
    // Zweiter Entwurf ist älter als die SLA → überfällig.
    expect(tasks[1].overdue).toBe(true)
    expect(tasks[1].priority).toBe('high')
    expect(tasks[1].dueAt).not.toBeNull()
  })

  it('SLA-Konstante beträgt 48 Stunden', () => {
    expect(REVIEW_SLA_HOURS).toBe(48)
  })
})

describe('tasksFromAppointments', () => {
  it('unterscheidet anstehend und überfällig', () => {
    const tasks = tasksFromAppointments(appts, NOW)
    expect(tasks[0].kind).toBe('appointment')
    expect(tasks[0].overdue).toBe(false)
    expect(tasks[0].priority).toBe('medium')
    expect(tasks[1].kind).toBe('overdue-appointment')
    expect(tasks[1].overdue).toBe(true)
    expect(tasks[1].priority).toBe('high')
  })
})

describe('tasksFromAudit', () => {
  it('erzeugt Rework-Task für abgelehnte Entwürfe', () => {
    const events = [
      audit({
        id: 1,
        action: 'AI_DOCUMENT_GENERATED',
        entityType: 'DOCUMENTATION',
        entityId: 5,
        patientId: 10,
      }),
      audit({
        id: 2,
        action: 'DOCUMENT_REJECTED',
        entityType: 'DOCUMENTATION',
        entityId: 5,
        patientId: 10,
        createdAt: '2026-09-28T11:00:00',
      }),
    ]
    const tasks = tasksFromAudit(events, NOW)
    expect(tasks).toHaveLength(1)
    expect(tasks[0].kind).toBe('rework-draft')
    expect(tasks[0].stage).toBe(2)
    expect(tasks[0].actionTo).toBe('/patients/10')
  })

  it('kein Rework nach späterer Freigabe', () => {
    const events = [
      audit({ id: 1, action: 'DOCUMENT_REJECTED', entityType: 'DOCUMENTATION', entityId: 5, patientId: 10 }),
      audit({ id: 2, action: 'DOCUMENT_APPROVED', entityType: 'DOCUMENTATION', entityId: 5, patientId: 10 }),
    ]
    expect(tasksFromAudit(events, NOW)).toHaveLength(0)
  })

  it('erzeugt Verify-Task für Fallbacks und Review für unversendete Kommunikation', () => {
    const events = [
      audit({
        id: 1,
        action: 'AI_DOCUMENT_GENERATED',
        entityType: 'DOCUMENTATION',
        entityId: 6,
        patientId: 10,
      }),
      audit({ id: 2, action: 'AI_FALLBACK_USED', entityType: 'DOCUMENTATION', entityId: 6, patientId: 10 }),
      audit({
        id: 3,
        action: 'COMMUNICATION_GENERATED',
        entityType: 'COMMUNICATION',
        entityId: 9,
        patientId: 10,
      }),
    ]
    const tasks = tasksFromAudit(events, NOW)
    expect(tasks.map((t) => t.kind).sort()).toEqual(['review-comm', 'verify-draft'])
  })

  it('versendete Kommunikation erzeugt keinen Task', () => {
    const events = [
      audit({
        id: 3,
        action: 'COMMUNICATION_GENERATED',
        entityType: 'COMMUNICATION',
        entityId: 9,
        patientId: 10,
      }),
      audit({ id: 4, action: 'COMMUNICATION_SENT', entityType: 'COMMUNICATION', entityId: 9, patientId: 10 }),
    ]
    expect(tasksFromAudit(events, NOW)).toHaveLength(0)
  })
})

describe('completedFromAudit', () => {
  it('sammelt Freigaben und Versände, neueste zuerst', () => {
    const events = [
      audit({
        id: 1,
        action: 'DOCUMENT_APPROVED',
        entityType: 'DOCUMENTATION',
        entityId: 5,
        patientId: 10,
        createdAt: '2026-09-27T10:00:00',
      }),
      audit({
        id: 2,
        action: 'COMMUNICATION_SENT',
        entityType: 'COMMUNICATION',
        entityId: 9,
        patientId: 10,
        createdAt: '2026-09-28T09:00:00',
      }),
    ]
    const done = completedFromAudit(events)
    expect(done).toHaveLength(2)
    expect(done[0].title).toContain('versendet')
    expect(done[1].patientRef).toBe('Patient #10')
  })
})

describe('tasksFromCommunications', () => {
  it('unterscheidet Entwurf und versandbereite Info', () => {
    const tasks = tasksFromCommunications(
      [
        {
          id: 1,
          status: 'DRAFT',
          subject: 'Info',
          createdBy: 'therapeut',
          createdAt: NOW,
          patientId: 10,
          patientName: 'Anna',
        },
        {
          id: 2,
          status: 'APPROVED',
          subject: 'Brief',
          createdBy: 'therapeut',
          createdAt: NOW,
          patientId: 10,
          patientName: 'Anna',
        },
        {
          id: 3,
          status: 'SENT',
          subject: 'Alt',
          createdBy: 'therapeut',
          createdAt: NOW,
          patientId: 10,
          patientName: 'Anna',
        },
      ],
      NOW,
    )
    expect(tasks.map((t) => t.kind)).toEqual(['review-comm', 'send-comm'])
    expect(tasks[1].stage).toBe(4)
  })
})

describe('splitMine', () => {
  const base: WorkTask = {
    id: 'x',
    kind: 'review-draft',
    title: 't',
    detail: 'd',
    patientId: 1,
    patientName: 'A',
    refId: 1,
    actor: 'therapeut',
    assignee: null,
    createdAt: NOW,
    dueAt: null,
    stage: 3,
    overdue: false,
    priority: 'normal',
    actionTo: '/patients/1',
    actionLabel: 'Review',
  }

  it('eigene und beanspruchbare Pool-Arbeit gehört zu mir', () => {
    const { mine, team } = splitMine(
      [base, { ...base, id: 'y', actor: 'admin' }, { ...base, id: 'z', actor: 'admin', kind: 'appointment' }],
      'therapeut',
      true,
    )
    expect(mine.map((t) => t.id).sort()).toEqual(['x', 'y'])
    expect(team.map((t) => t.id)).toEqual(['z'])
  })

  it('ohne Entscheidungsrecht nur eigene Aufgaben', () => {
    const { mine } = splitMine([base], 'mitarbeiter', false)
    expect(mine).toHaveLength(0)
  })
})

describe('filterTasks und sortTasks', () => {
  const tasks: WorkTask[] = [
    {
      id: 'a',
      kind: 'appointment',
      title: 'Anna Termin',
      detail: '',
      patientId: 1,
      patientName: 'Anna Mayer',
      refId: 1,
      actor: null,
      assignee: null,
      createdAt: NOW,
      dueAt: '2026-10-05T10:00:00',
      stage: 1,
      overdue: false,
      priority: 'normal',
      actionTo: '/patients/1',
      actionLabel: 'Open',
    },
    {
      id: 'b',
      kind: 'review-draft',
      title: 'Lukas Entwurf',
      detail: '',
      patientId: 2,
      patientName: 'Lukas Berger',
      refId: 2,
      actor: null,
      assignee: null,
      createdAt: NOW,
      dueAt: '2026-09-20T10:00:00',
      stage: 3,
      overdue: true,
      priority: 'high',
      actionTo: '/patients/2',
      actionLabel: 'Review',
    },
  ]

  it('filtert nach Text, Art und Überfälligkeit', () => {
    expect(
      filterTasks(tasks, { q: 'lukas', kinds: 'ALL', stages: 'ALL', priorities: 'ALL', overdueOnly: false }),
    ).toHaveLength(1)
    expect(
      filterTasks(tasks, {
        q: '',
        kinds: ['appointment'],
        stages: 'ALL',
        priorities: 'ALL',
        overdueOnly: false,
      }).map((t) => t.id),
    ).toEqual(['a'])
    expect(
      filterTasks(tasks, { q: '', kinds: 'ALL', stages: 'ALL', priorities: 'ALL', overdueOnly: true }).map(
        (t) => t.id,
      ),
    ).toEqual(['b'])
    expect(
      filterTasks(tasks, { q: '', kinds: 'ALL', stages: [1], priorities: 'ALL', overdueOnly: false }).map(
        (t) => t.id,
      ),
    ).toEqual(['a'])
  })

  it('sortiert überfällig und Priorität zuerst', () => {
    expect(sortTasks(tasks).map((t) => t.id)).toEqual(['b', 'a'])
  })
})
