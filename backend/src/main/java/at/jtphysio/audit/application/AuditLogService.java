package at.jtphysio.audit.application;

import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import at.jtphysio.audit.domain.AuditLogEntry;
import at.jtphysio.audit.domain.AuditLogRepository;

@Service
public class AuditLogService {

    private final AuditLogRepository auditLogRepository;

    public AuditLogService(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    @Transactional(readOnly = true)
    public List<AuditEntry> list(Long organisationId) {
        return auditLogRepository.findByOrganisation(organisationId).stream()
            .map(this::toEntry)
            .toList();
    }

    private AuditEntry toEntry(AuditLogEntry e) {
        String patientName = e.getPatient() != null
            ? e.getPatient().getFirstName() + " " + e.getPatient().getLastName()
            : null;
        return new AuditEntry(e.getId(), e.getActorUserId(), e.getActor(), e.getAction(),
            e.getEntityType(), e.getEntityId(), patientName, e.getModel(), e.getPromptVersion(),
            e.getDetail(), e.getCreatedAt());
    }
}
