package at.jtphysio.user;

import java.util.Collections;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * Zentrale Permission-Matrix: welche Rolle erhält standardmäßig welche Permissions.
 *
 * <p>Liegt im {@code user}-Paket (siehe {@link AppPermission}): kein Zyklus
 * {@code user <-> security}.
 * Zentrale Permission-Matrix: welche Rolle erhält standardmäßig welche Permissions.
 *
 * <p>Abgeleitet aus dem bestehenden Code (Stand vor RBAC-Ausbau):
 * <ul>
 *   <li>ADMIN: alle bisherigen {@code hasRole('ADMIN')}-Endpunkte (Admin-Bereich,
 *       Audit-Log, AI-Modelle PUT, User-Verwaltung) + fachliche Rechte, die ADMIN
 *       bisher über {@code hasAnyRole('THERAPIST','ADMIN')} hatte.</li>
 *   <li>THERAPIST: bisherige {@code hasAnyRole('THERAPIST','ADMIN')}-Rechte
 *       (Patient purge/delete/import, Doku generate/approve-reject (eigene),
 *       Notes create, Communications, AI-Modelle GET) + Leserechte, die bisher
 *       ohne Annotation für alle galten.</li>
 *   <li>MITARBEITER: nur Leserechte + Termine + eigene Aktivitäten — KEIN
 *       Patient-Create/Update (Backend-Lücke geschlossen, Frontend versteckte
 *       diese Aktionen bereits), KEIN Notes-Create, KEIN AI-Generate,
 *       KEIN Audit-Log, KEIN Admin/AI-Config.</li>
 * </ul>
 *
 * <p>Wichtige Schließungen gegenüber Bestand:
 * <ul>
 *   <li>{@code POST /api/patients} und {@code PATCH /api/patients/{id}} waren ohne
 *       Annotation für MITARBEITER offen, obwohl das Frontend sie versteckte.
 *       Jetzt: PATIENT_CREATE / PATIENT_UPDATE nur ADMIN+THERAPIST.</li>
 *   <li>Dashboard-Endpunkte waren ohne Annotation offen; jetzt explizit an
 *       PATIENT_READ / APPOINTMENT_READ / DOCUMENT_READ gebunden (alle Rollen
 *       behalten Zugriff, aber Enforcement ist explizit).</li>
 * </ul>
 */
public final class RolePermissions {

    private static final Map<AppUserRole, Set<AppPermission>> MATRIX;

    static {
        Map<AppUserRole, Set<AppPermission>> m = new EnumMap<>(AppUserRole.class);

        // ADMIN: alles (fachlich + organisatorisch) — AUSNAHME: ACTIVITY_READ_SELF.
        // GET /api/audit/my-activity bleibt für ADMIN 403 (Bestand: hasAnyRole('THERAPIST','MITARBEITER')).
        // ADMIN nutzt stattdessen den organisationsweiten Audit-Log (AUDIT_READ).
        java.util.EnumSet<AppPermission> adminPerms = java.util.EnumSet.allOf(AppPermission.class);
        adminPerms.remove(AppPermission.ACTIVITY_READ_SELF);
        m.put(AppUserRole.ADMIN, Collections.unmodifiableSet(adminPerms));

        // THERAPIST: fachliche Arbeit + eigene Aktivitäten, kein User-/Audit-/AI-Config-Management.
        m.put(AppUserRole.THERAPIST, Collections.unmodifiableSet(EnumSet.of(
            // Patient
            AppPermission.PATIENT_READ,
            AppPermission.PATIENT_CREATE,
            AppPermission.PATIENT_UPDATE,
            AppPermission.PATIENT_ARCHIVE,
            // Dokumentation
            AppPermission.DOCUMENT_READ,
            AppPermission.DOCUMENT_GENERATE_AI,
            AppPermission.AI_DOCUMENT_GENERATE,
            AppPermission.DOCUMENT_APPROVE,
            AppPermission.DOCUMENT_REJECT,
            // Bearbeitungsstand eigener Entwuerfe serverseitig speichern, ohne Freigabe
            // (PUT /patients/{id}/documents/{docId}/draft). MITARBEITER bleibt bewusst
            // draussen: nur Lesen.
            AppPermission.DOCUMENT_UPDATE,
            // Notizen
            AppPermission.NOTE_READ,
            AppPermission.NOTE_CREATE,
            // Termine (lesen + anlegen; update/delete derzeit kein Endpunkt)
            AppPermission.APPOINTMENT_READ,
            AppPermission.APPOINTMENT_CREATE,
            // Kommunikation
            AppPermission.COMMUNICATION_READ,
            AppPermission.COMMUNICATION_CREATE,
            AppPermission.COMMUNICATION_SEND,
            // Aktivitäten / AI-Modelle lesen
            AppPermission.ACTIVITY_READ_SELF,
            AppPermission.AI_MODEL_READ,
            // Eigene Einstellungen lesen (Route /settings ist für alle offen;
            // Consent/Prompts/Provider bleiben ADMIN-vorbehalten)
            AppPermission.SETTINGS_READ)));

        // MITARBEITER: organisatorisch/fachlich minimal — lesen + Termine + eigene Aktivitäten.
        m.put(AppUserRole.MITARBEITER, Collections.unmodifiableSet(EnumSet.of(
            AppPermission.PATIENT_READ,
            AppPermission.DOCUMENT_READ,
            AppPermission.NOTE_READ,
            AppPermission.APPOINTMENT_READ,
            AppPermission.APPOINTMENT_CREATE,
            AppPermission.COMMUNICATION_READ,
            AppPermission.ACTIVITY_READ_SELF,
            AppPermission.SETTINGS_READ)));

        MATRIX = Collections.unmodifiableMap(m);
    }

    private RolePermissions() {
    }

    public static Set<AppPermission> forRole(AppUserRole role) {
        Set<AppPermission> perms = MATRIX.get(role);
        return perms == null ? Set.of() : perms;
    }

    /** Für Doku/Tests: unmodifizierbare Gesamtmatrix. */
    public static Map<AppUserRole, Set<AppPermission>> matrix() {
        return MATRIX;
    }

    public static boolean has(AppUserRole role, AppPermission permission) {
        return forRole(role).contains(permission);
    }

    /**
     * Effektive Permissions: Rollen-Defaults überlagert mit individuellen Overrides.
     * Grant fügt hinzu, Deny entfernt (Deny gewinnt — auch gegenüber ADMIN-Defaults).
     * Leere/null-Overrides = reine Rollen-Matrix.
     */
    public static Set<AppPermission> effective(AppUserRole role,
                                               java.util.Map<AppPermission, Boolean> overrides) {
        if (overrides == null || overrides.isEmpty()) {
            return forRole(role);
        }
        java.util.EnumSet<AppPermission> result = java.util.EnumSet.noneOf(AppPermission.class);
        result.addAll(forRole(role));
        for (java.util.Map.Entry<AppPermission, Boolean> e : overrides.entrySet()) {
            if (e.getKey() == null) {
                continue;
            }
            if (Boolean.TRUE.equals(e.getValue())) {
                result.add(e.getKey());
            } else {
                result.remove(e.getKey());
            }
        }
        return Collections.unmodifiableSet(result);
    }

    /** Herkunft einer Permission für Detail-Ansichten: Rolle vs. Override. */
    public enum PermissionSource {
        INHERITED_GRANTED,
        INHERITED_DENIED,
        OVERRIDE_GRANTED,
        OVERRIDE_DENIED
    }

    public static PermissionSource sourceOf(AppUserRole role,
                                            java.util.Map<AppPermission, Boolean> overrides,
                                            AppPermission permission) {
        Boolean override = overrides == null ? null : overrides.get(permission);
        if (Boolean.TRUE.equals(override)) {
            return PermissionSource.OVERRIDE_GRANTED;
        }
        if (Boolean.FALSE.equals(override)) {
            return PermissionSource.OVERRIDE_DENIED;
        }
        return forRole(role).contains(permission)
            ? PermissionSource.INHERITED_GRANTED
            : PermissionSource.INHERITED_DENIED;
    }
}
