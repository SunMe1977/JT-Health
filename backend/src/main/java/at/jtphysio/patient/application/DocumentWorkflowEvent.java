package at.jtphysio.patient.application;

public record DocumentWorkflowEvent(Long organisationId, Long patientId, String actor, String action,
                                    String model, String promptVersion, Long documentationId, String detail) {
}
