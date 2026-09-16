package at.jtphysio.audit.application;

import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import at.jtphysio.audit.domain.AuditLogEntry;
import at.jtphysio.audit.domain.AuditLogRepository;
import at.jtphysio.security.SecurityService;
import at.jtphysio.user.AppUserRole;

@Service
public class AuditLogService {

    private static final int DEFAULT_PAGE_SIZE = 50;
    private static final int MAX_PAGE_SIZE = 200;

    private static final List<String> OWN_ACTIVITY_ACTIONS = List.of(
        "AI_DOCUMENT_GENERATED", "DOCUMENT_APPROVED", "DOCUMENT_REJECTED", "LOGIN"
    );

    private final AuditLogRepository auditLogRepository;
    private final SecurityService securityService;

    public AuditLogService(AuditLogRepository auditLogRepository, SecurityService securityService) {
        this.auditLogRepository = auditLogRepository;
        this.securityService = securityService;
    }

    @Transactional(readOnly = true)
    public List<AuditEntry> list(Long organisationId, Integer limit) {
        int effectiveLimit = Math.min(limit != null ? limit : 50, MAX_PAGE_SIZE);
        List<AuditLogEntry> entries = auditLogRepository.findByOrganisation(organisationId,
            PageRequest.of(0, effectiveLimit));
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

    @Transactional(readOnly = true)
    public List<TherapistAuditEntry> ownActivity(Integer limit) {
        Long orgId = securityService.organisationId();
        String actor = securityService.username();
        int effectiveLimit = Math.min(limit != null ? limit : 50, MAX_PAGE_SIZE);
        List<AuditLogEntry> entries = auditLogRepository.findOwnActivity(
            orgId, actor, OWN_ACTIVITY_ACTIONS, PageRequest.of(0, effectiveLimit));
        return entries.stream()
            .map(this::toTherapistEntry)
            .toList();
    }

    private TherapistAuditEntry toTherapistEntry(AuditLogEntry e) {
        // Keine vollen Patientennamen im Therapist-Audit.
        // Nur Aktion, Detail (ohne Interna), Pseudonym-Referenz falls vorhanden, Zeitpunkt.
        String patientRef = e.getPatient() != null ? "Patient #" + e.getPatient().getId() : null;
        return new TherapistAuditEntry(e.getAction(), e.getDetail(), patientRef, e.getCreatedAt());
    }

    private AuditEntry toEntry(AuditLogEntry e) {
        Long patientId = e.getPatient() != null ? e.getPatient().getId() : null;
        return new AuditEntry(e.getId(), e.getActorUserId(), e.getActor(), e.getAction(),
            e.getEntityType(), e.getEntityId(), patientId, e.getModel(), e.getPromptVersion(),
            e.getDetail(), e.getCreatedAt());
    }
}
