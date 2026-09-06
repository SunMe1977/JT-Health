package at.jtphysio.common.events;

public record AuditEvent(Long organisationId, String actor, String action, String entityType,
                         Long entityId, Long patientId, String model, String promptVersion,
                         String detail) {
}
