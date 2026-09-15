package at.jtphysio.audit.api;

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

    /**
     * Listen-Variante (Kompatibilitaet, z.B. Dashboard-Widget) oder paginierte
     * Variante mit serverseitiger Suche ({@code q} ueber Akteur, Aktion, Detail,
     * Modell; {@code action} als exakter Aktions-Code). Sobald {@code page},
     * {@code size}, {@code q} oder {@code action} gesetzt ist, wird ein
     * {@link AuditPage}-Envelope zurueckgegeben.
     */
    @GetMapping
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN')")
    public Object listOrPage(@RequestParam(required = false) Integer limit,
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

    @PutMapping("/{id}")
    public void updateRejected() {
        throw new ResponseStatusException(HttpStatus.METHOD_NOT_ALLOWED,
            "Audit-Eintraege sind unveraenderbar (append-only)");
    }

    @DeleteMapping("/{id}")
    public void deleteRejected() {
        throw new ResponseStatusException(HttpStatus.METHOD_NOT_ALLOWED,
            "Audit-Eintraege sind unveraenderbar (append-only)");
    }
}
