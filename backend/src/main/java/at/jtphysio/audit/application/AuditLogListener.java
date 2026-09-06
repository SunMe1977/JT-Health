package at.jtphysio.audit.application;

import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import at.jtphysio.audit.domain.AuditLogEntry;
import at.jtphysio.audit.domain.AuditLogRepository;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientRepository;
import at.jtphysio.user.AppUser;
import at.jtphysio.user.AppUserRepository;

@Component
public class AuditLogListener {

    private final AuditLogRepository auditLogRepository;
    private final PatientRepository patientRepository;
    private final AppUserRepository appUserRepository;
    private final OrganisationRepository organisationRepository;

    public AuditLogListener(AuditLogRepository auditLogRepository,
                            PatientRepository patientRepository,
                            AppUserRepository appUserRepository,
                            OrganisationRepository organisationRepository) {
        this.auditLogRepository = auditLogRepository;
        this.patientRepository = patientRepository;
        this.appUserRepository = appUserRepository;
        this.organisationRepository = organisationRepository;
    }

    @EventListener
    public void onAuditEvent(AuditEvent event) {
        if (AuditActions.PATIENT_PURGE.equals(event.action())) {
            handlePurge(event);
            return;
        }
        Organisation organisation = organisationRepository.findById(event.organisationId())
            .orElseThrow(() -> new IllegalStateException(
                "Unbekannte Organisation fuer Audit-Event: " + event.organisationId()));
        Patient patient = event.patientId() == null ? null
            : patientRepository.findByIdAndOrganisationId(event.patientId(), event.organisationId())
                .orElse(null);
        Long actorUserId = appUserRepository.findByUsername(event.actor())
            .filter(u -> u.getOrganisation().getId().equals(event.organisationId()))
            .map(AppUser::getId)
            .orElse(null);
        Long documentationId = "DOCUMENTATION".equals(event.entityType()) ? event.entityId() : null;

        auditLogRepository.save(new AuditLogEntry(
            organisation, patient, actorUserId, event.actor(), event.action(), event.entityType(),
            event.entityId(), event.model(), event.promptVersion(), documentationId,
            event.detail()));
    }

    private void handlePurge(AuditEvent event) {
        auditLogRepository.deleteByOrganisationIdAndPatientId(event.organisationId(), event.entityId());
        Organisation organisation = organisationRepository.findById(event.organisationId())
            .orElseThrow(() -> new IllegalStateException(
                "Unbekannte Organisation fuer Purge-Event: " + event.organisationId()));
        auditLogRepository.save(new AuditLogEntry(
            organisation, null, null, event.actor(), AuditActions.PATIENT_PURGED, "PATIENT",
            event.entityId(), null, null, null, "Patientendaten geloescht (Purge)"));
    }
}
