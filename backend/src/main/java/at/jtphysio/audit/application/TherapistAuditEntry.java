package at.jtphysio.audit.application;

import java.time.LocalDateTime;

public record TherapistAuditEntry(
    String action,
    String detail,
    String patientName,
    LocalDateTime createdAt
) {
}
