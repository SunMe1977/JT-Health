package at.jtphysio.audit.api;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.audit.application.AuditEntry;
import at.jtphysio.audit.application.AuditLogService;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/audit")
public class AuditController {

    private final AuditLogService auditLogService;
    private final SecurityService securityService;

    public AuditController(AuditLogService auditLogService, SecurityService securityService) {
        this.auditLogService = auditLogService;
        this.securityService = securityService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN')")
    public List<AuditEntry> list() {
        return auditLogService.list(securityService.organisationId());
    }
}
