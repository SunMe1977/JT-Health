package at.jtphysio.audit.application;

import java.time.LocalDateTime;

public record AuditEntry(Long id, String actor, String action, String model, String promptVersion,
                         String patientName, Long documentationId, String detail,
                         LocalDateTime createdAt) {
}
