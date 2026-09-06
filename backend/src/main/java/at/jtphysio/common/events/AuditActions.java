package at.jtphysio.common.events;

public final class AuditActions {

    public static final String LOGIN = "LOGIN";
    public static final String PATIENT_CREATED = "PATIENT_CREATED";
    public static final String AI_DOCUMENT_GENERATED = "AI_DOCUMENT_GENERATED";
    public static final String DOCUMENT_APPROVED = "DOCUMENT_APPROVED";
    public static final String DOCUMENT_REJECTED = "DOCUMENT_REJECTED";

    private AuditActions() {
    }
}
