package at.jtphysio.user;

/**
 * Zentrale granulare Permissions für das JT-Health RBAC-System.
 *
 * <p>Liegt bewusst im {@code user}-Paket (nicht {@code security}): so hängt
 * {@code user} nicht von {@code security} ab und der Architektur-Test
 * (keine Paketzyklen) bleibt grün. {@link at.jtphysio.security.PermissionService}
 * ist die alleinige Auswertungsinstanz.
 *
 * <p>Konzept: ROLE -&gt; PERMISSIONS (Standard-Matrix in {@link RolePermissions}).
 * Individuelle User-Overrides sind bewusst NICHT in der DB abgebildet (PoC-Entscheidung,
 * siehe docs/SECURITY-PERMISSIONS.md). Die Architektur ({@link PermissionService})
 * erlaubt später ROLE + USER OVERRIDES -&gt; EFFECTIVE PERMISSIONS ohne
 * Controller-Änderungen.
 *
 * <p>Namenskonvention: DOMAIN_VERB bzw. DOMAIN_SUBVERB.
 */
public enum AppPermission {
    // Patient
    PATIENT_READ,
    PATIENT_CREATE,
    PATIENT_UPDATE,
    PATIENT_ARCHIVE,

    // Dokumentation
    DOCUMENT_READ,
    DOCUMENT_GENERATE_AI,
    /** Alias für DOCUMENT_GENERATE_AI (Frontend-Kompatibilität). */
    AI_DOCUMENT_GENERATE,
    DOCUMENT_APPROVE,
    DOCUMENT_REJECT,
    DOCUMENT_UPDATE,
    DOCUMENT_DELETE,

    // Notizen
    NOTE_READ,
    NOTE_CREATE,
    NOTE_UPDATE,
    NOTE_DELETE,

    // Termine
    APPOINTMENT_READ,
    APPOINTMENT_CREATE,
    APPOINTMENT_UPDATE,
    APPOINTMENT_DELETE,

    // Patientenkommunikation
    COMMUNICATION_READ,
    COMMUNICATION_CREATE,
    COMMUNICATION_SEND,

    // Aktivitäten / Audit
    ACTIVITY_READ_SELF,
    ACTIVITY_READ_ORGANISATION,
    AUDIT_READ,

    // Benutzerverwaltung
    USER_READ,
    USER_CREATE,
    USER_UPDATE,
    USER_DISABLE,
    USER_PASSWORD_RESET,
    USER_ROLE_ASSIGN,

    // AI-Konfiguration
    AI_MODEL_READ,
    AI_PROVIDER_MANAGE,
    AI_PROMPT_READ,
    AI_PROMPT_MANAGE,
    AI_EVALUATION_RUN,

    // Einstellungen / Consent
    SETTINGS_READ,
    SETTINGS_MANAGE,
    CONSENT_READ,
    CONSENT_MANAGE
}
