package at.jtphysio.audit.application;

import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import at.jtphysio.audit.domain.AuditLogEntry;
import at.jtphysio.audit.domain.AuditLogRepository;
import at.jtphysio.patient.application.DocumentWorkflowEvent;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientRepository;

@Component
public class AuditLogListener {

    private final AuditLogRepository auditLogRepository;
    private final PatientRepository patientRepository;

    public AuditLogListener(AuditLogRepository auditLogRepository, PatientRepository patientRepository) {
        this.auditLogRepository = auditLogRepository;
        this.patientRepository = patientRepository;
    }

    @EventListener
    public void onDocumentWorkflow(DocumentWorkflowEvent event) {
        patientRepository.findByIdAndOrganisationId(event.patientId(), event.organisationId())
            .ifPresent(patient -> auditLogRepository.save(new AuditLogEntry(
                patient.getOrganisation(), patient, event.actor(), event.action(), event.model(),
                event.promptVersion(), event.documentationId(), event.detail())));
    }
}
