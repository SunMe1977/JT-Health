import type { Role } from './types'

/**
 * Frontend-Spiegel der Backend-Matrix (RolePermissions.java).
 * NUR FÜR UX (Navigation/Buttons) — niemals Sicherheitsersatz.
 * Das Backend erzwingt jede Permission erneut (403 bei fehlender Berechtigung).
 *
 * Wenn LoginResponse.permissions vorhanden ist, wird diese verwendet,
 * sonst diese Matrix als Fallback (z.B. alte Session).
 */
export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  ADMIN: ['*'],
  THERAPIST: [
    'PATIENT_READ',
    'PATIENT_CREATE',
    'PATIENT_UPDATE',
    'PATIENT_ARCHIVE',
    'DOCUMENT_READ',
    'DOCUMENT_GENERATE_AI',
    'AI_DOCUMENT_GENERATE',
    'DOCUMENT_APPROVE',
    'DOCUMENT_REJECT',
    // Bearbeitungsstand eigener Entwuerfe speichern (ohne Freigabe).
    'DOCUMENT_UPDATE',
    'NOTE_READ',
    'NOTE_CREATE',
    'APPOINTMENT_READ',
    'APPOINTMENT_CREATE',
    'COMMUNICATION_READ',
    'COMMUNICATION_CREATE',
    'COMMUNICATION_SEND',
    'ACTIVITY_READ_SELF',
    'AI_MODEL_READ',
    'SETTINGS_READ',
  ],
  MITARBEITER: [
    'PATIENT_READ',
    'DOCUMENT_READ',
    'NOTE_READ',
    'APPOINTMENT_READ',
    'APPOINTMENT_CREATE',
    'COMMUNICATION_READ',
    'ACTIVITY_READ_SELF',
    'SETTINGS_READ',
  ],
}

/** Effektive Permissions eines Users (Backend-Werte bevorzugt, sonst Rollen-Fallback). */
export function effectivePermissions(
  user: {
    role: Role
    permissions?: string[]
  } | null,
): Set<string> {
  if (!user) return new Set()
  if (user.permissions && user.permissions.length > 0) return new Set(user.permissions)
  const perms = ROLE_PERMISSIONS[user.role] ?? []
  return new Set(perms)
}

/** UX-Helper: hat der User diese Backend-Permission? ADMIN mit '*' hat alle. */
export function hasPermission(
  user: { role: Role; permissions?: string[] } | null,
  permission: string,
): boolean {
  if (!user) return false
  const perms = effectivePermissions(user)
  return perms.has('*') || perms.has(permission)
}
