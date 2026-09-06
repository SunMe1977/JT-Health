package at.jtphysio.common.events;

public final class AuditActions {

    public static final String LOGIN = "LOGIN";
    public static final String PATIENT_CREATED = "PATIENT_CREATED";
    public static final String PATIENT_PURGE = "PATIENT_PURGE";
    public static final String PATIENT_PURGED = "PATIENT_PURGED";
    public static final String AI_DOCUMENT_GENERATED = "AI_DOCUMENT_GENERATED";
    public static final String AI_FALLBACK_USED = "AI_FALLBACK_USED";
    public static final String DOCUMENT_APPROVED = "DOCUMENT_APPROVED";
    public static final String DOCUMENT_REJECTED = "DOCUMENT_REJECTED";
    public static final String COMMUNICATION_GENERATED = "COMMUNICATION_GENERATED";
    public static final String COMMUNICATION_SENT = "COMMUNICATION_SENT";

    private AuditActions() {
    }
}
