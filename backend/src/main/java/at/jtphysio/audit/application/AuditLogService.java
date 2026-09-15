package at.jtphysio.audit.application;

import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import at.jtphysio.audit.domain.AuditLogEntry;
import at.jtphysio.audit.domain.AuditLogRepository;

@Service
public class AuditLogService {

    private static final int DEFAULT_PAGE_SIZE = 50;
    private static final int MAX_PAGE_SIZE = 200;

    private final AuditLogRepository auditLogRepository;

    public AuditLogService(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    @Transactional(readOnly = true)
    public List<AuditEntry> list(Long organisationId, Integer limit) {
        List<AuditLogEntry> entries = limit != null && limit > 0
            ? auditLogRepository.findByOrganisation(organisationId, PageRequest.of(0, limit))
            : auditLogRepository.findByOrganisation(organisationId);
        return entries.stream()
            .map(this::toEntry)
            .toList();
    }

    @Transactional(readOnly = true)
    public AuditPage page(Long organisationId, Integer page, Integer size, String q, String action) {
        int pageNo = page == null || page < 0 ? 0 : page;
        int pageSize = size == null || size <= 0 ? DEFAULT_PAGE_SIZE : Math.min(size, MAX_PAGE_SIZE);
        String needle = q == null ? "" : q.trim().toLowerCase();
        String actionCode = action == null || action.isBlank() || action.equals("ALL") ? "" : action.trim();
        Page<AuditLogEntry> result = auditLogRepository.searchPage(organisationId, needle, actionCode,
            PageRequest.of(pageNo, pageSize));
        return new AuditPage(result.getContent().stream().map(this::toEntry).toList(),
            result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    private AuditEntry toEntry(AuditLogEntry e) {
        // Datensparsamkeit: Die API liefert nur die patient_id (strukturierte
        // Referenz), niemals den rehydrierten Klarnamen. Namen stehen weder in
        // `detail` noch in anderen Audit-Spalten.
        Long patientId = e.getPatient() != null ? e.getPatient().getId() : null;
        return new AuditEntry(e.getId(), e.getActorUserId(), e.getActor(), e.getAction(),
            e.getEntityType(), e.getEntityId(), patientId, e.getModel(), e.getPromptVersion(),
            e.getDetail(), e.getCreatedAt());
    }
}
