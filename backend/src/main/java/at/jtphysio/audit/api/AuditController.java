package at.jtphysio.audit.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.audit.application.AuditLogService;
import at.jtphysio.audit.application.AuditPage;
import at.jtphysio.audit.application.TherapistAuditEntry;
import at.jtphysio.security.SecurityService;
import at.jtphysio.user.AppUserRole;

@RestController
@RequestMapping("/api/audit")
public class AuditController {

    private final AuditLogService auditLogService;
    private final SecurityService securityService;

    public AuditController(AuditLogService auditLogService, SecurityService securityService) {
        this.auditLogService = auditLogService;
        this.securityService = securityService;
    }

    /**
     * Organisationweiter Audit-Log (nur ADMIN).
     */
    @GetMapping
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AUDIT_READ)")
    public Object adminLog(@RequestParam(required = false) Integer limit,
                              @RequestParam(required = false) Integer page,
                              @RequestParam(required = false) Integer size,
                              @RequestParam(required = false) String q,
                              @RequestParam(required = false) String action) {
        Long organisationId = securityService.organisationId();
        if (page != null || size != null || q != null || action != null) {
            return auditLogService.page(organisationId, page, size, q, action);
        }
        return auditLogService.list(organisationId, limit);
    }

    /**
     * Eigene Aktivitäten des angemeldeten Benutzers (THERAPIST und MITARBEITER).
     * Zeigt nur eigene KI-Entwürfe, Freigaben, Ablehnungen, Logins.
     * Keine Modelle, Provider, interne IDs, fremde Events.
     */
    @GetMapping("/my-activity")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).ACTIVITY_READ_SELF)")
    public List<TherapistAuditEntry> myActivity(@RequestParam(required = false) Integer limit) {
        return auditLogService.ownActivity(limit);
    }

    @PutMapping("/{id}")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AUDIT_READ)")
    public void updateRejected() {
        throw new ResponseStatusException(HttpStatus.METHOD_NOT_ALLOWED,
            "Audit-Eintraege sind unveraenderbar (append-only)");
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AUDIT_READ)")
    public void deleteRejected() {
        throw new ResponseStatusException(HttpStatus.METHOD_NOT_ALLOWED,
            "Audit-Eintraege sind unveraenderbar (append-only)");
    }
}
