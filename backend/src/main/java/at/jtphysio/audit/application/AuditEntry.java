package at.jtphysio.audit.application;

import java.time.LocalDateTime;

public record AuditEntry(Long id, Long actorUserId, String actor, String action, String entityType,
                         Long entityId, Long patientId, String model, String promptVersion,
                         String detail, LocalDateTime createdAt) {
}
