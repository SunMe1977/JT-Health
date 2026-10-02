package at.jtphysio.patient.application;

import java.time.Instant;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.security.SecurityService;

@Service
public class PatientExportService {
    private final PatientQueryService patients;
    private final PatientCommunicationService communications;
    private final SecurityService security;
    private final ApplicationEventPublisher events;
    public PatientExportService(PatientQueryService patients, PatientCommunicationService communications,
                                SecurityService security, ApplicationEventPublisher events) {
        this.patients=patients; this.communications=communications; this.security=security; this.events=events;
    }
    public record Export(String format, Instant exportedAt, PatientDtos.PatientDetail patient,
                         List<PatientDtos.Communication> communications, List<String> excluded) {}
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Export export(long patientId) {
        long org=security.organisationId();
        var patient=patients.detail(org,patientId);
        var messages=communications.list(org,patientId);
        events.publishEvent(new AuditEvent(org,security.username(),AuditActions.PATIENT_EXPORTED,"PATIENT",patientId,patientId,
            null,null,"Strukturierte Patientenakte exportiert; ohne private Arbeitsentwürfe, Audit oder Backups"));
        return new Export("jt-health-patient-v1",Instant.now(),patient,messages,
            List.of("private_workspace_drafts","audit_log","backups"));
    }
}
