package at.jtphysio.common.events;

public final class AuditActions {

    public static final String LOGIN = "LOGIN";
    /**
     * Fehlgeschlagene Anmeldung bei bekanntem Benutzernamen (organisationsweit
     * zugeordnet). Unbekannte Benutzernamen koennen keiner Organisation zugeordnet
     * werden und erzeugen bewusst kein Event (kein Rate-Limit-Bypass, keine
     * benutzerübergreifenden Rückschlüsse).
     */
    public static final String LOGIN_FAILED = "LOGIN_FAILED";
    /**
     * Bearbeitungsstand eines Dokumententwurfs serverseitig gespeichert, ohne
     * Freigabe (Entwurfs-Werkstand). Enthaelt KEINEN Patiententext, um das
     * Audit-Log nicht zur zweiten Datenhaltung fuer Patientinnen- und
     * Patiententexte zu machen; protokolliert werden Version und Bearbeiter.
     */
    public static final String DOCUMENT_DRAFT_SAVED = "DOCUMENT_DRAFT_SAVED";
    /**
     * Abgewiesene Autorisierung: ein authentifizierter Benutzer rief einen Endpunkt
     * ohne die erforderliche Permission auf (HTTP 403). Wird an der zentralen
     * Auswertungsstelle {@code PermissionService} protokolliert.
     */
    public static final String ACCESS_DENIED = "ACCESS_DENIED";
    public static final String PATIENT_CREATED = "PATIENT_CREATED";
    public static final String PATIENT_UPDATED = "PATIENT_UPDATED";
    public static final String PATIENT_EXPORTED = "PATIENT_EXPORTED";
    public static final String PATIENT_PURGE = "PATIENT_PURGE";
    public static final String PATIENT_PURGED = "PATIENT_PURGED";
    public static final String AI_DOCUMENT_GENERATED = "AI_DOCUMENT_GENERATED";
    public static final String AI_FALLBACK_USED = "AI_FALLBACK_USED";
    public static final String DOCUMENT_APPROVED = "DOCUMENT_APPROVED";
    public static final String DOCUMENT_REJECTED = "DOCUMENT_REJECTED";
    public static final String COMMUNICATION_GENERATED = "COMMUNICATION_GENERATED";
    public static final String COMMUNICATION_SENT = "COMMUNICATION_SENT";
    public static final String USER_CREATED = "USER_CREATED";
    public static final String USER_UPDATED = "USER_UPDATED";
    public static final String USER_ROLE_CHANGED = "USER_ROLE_CHANGED";
    public static final String USER_ENABLED = "USER_ENABLED";
    public static final String USER_DISABLED = "USER_DISABLED";
    public static final String USER_PERMISSION_GRANTED = "USER_PERMISSION_GRANTED";
    public static final String USER_PERMISSION_REVOKED = "USER_PERMISSION_REVOKED";
    public static final String CONSENT_UPDATED = "CONSENT_UPDATED";
    public static final String USER_PASSWORD_CHANGED = "USER_PASSWORD_CHANGED";
    public static final String USER_PASSWORD_RESET = "USER_PASSWORD_RESET";
    public static final String PROMPT_UPDATED = "PROMPT_UPDATED";
    public static final String AI_INJECTION_SUSPECTED = "AI_INJECTION_SUSPECTED";
    public static final String PROMPT_OPTIMIZED = "PROMPT_OPTIMIZED";
    public static final String PROMPT_CREATED = "PROMPT_CREATED";
    public static final String AI_MODEL_CHANGED = "AI_MODEL_CHANGED";
    public static final String EVALUATION_HISTORY_CLEARED = "EVALUATION_HISTORY_CLEARED";

    private AuditActions() {
    }
}
