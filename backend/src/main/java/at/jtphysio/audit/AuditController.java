package at.jtphysio.audit;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/audit")
public class AuditController {

    private final AuditLogRepository auditLogRepository;
    private final SecurityService securityService;

    public AuditController(AuditLogRepository auditLogRepository, SecurityService securityService) {
        this.auditLogRepository = auditLogRepository;
        this.securityService = securityService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN')")
    public List<AuditEntry> list() {
        Long orgId = securityService.organisationId();
        return auditLogRepository.findByOrganisation(orgId).stream().map(this::toEntry).toList();
    }

    private AuditEntry toEntry(AuditLogEntry e) {
        String patientName = e.getPatient() != null
            ? e.getPatient().getFirstName() + " " + e.getPatient().getLastName()
            : null;
        return new AuditEntry(e.getId(), e.getActor(), e.getAction(), e.getModel(),
            e.getPromptVersion(), patientName, e.getDocumentationId(), e.getDetail(), e.getCreatedAt());
    }

    public record AuditEntry(Long id, String actor, String action, String model, String promptVersion,
                             String patientName, Long documentationId, String detail,
                             LocalDateTime createdAt) {
    }
}
