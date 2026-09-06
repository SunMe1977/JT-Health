package at.jtphysio.security;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.patient.Documentation;
import at.jtphysio.patient.DocumentationRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRole;

@Component("perm")
public class PermissionService {

    private final SecurityService securityService;
    private final DocumentationRepository documentationRepository;

    public PermissionService(SecurityService securityService,
                             DocumentationRepository documentationRepository) {
        this.securityService = securityService;
        this.documentationRepository = documentationRepository;
    }

    public boolean isDocumentOwner(Long patientId, Long documentId) {
        AppUserPrincipal principal = securityService.principal();
        if (principal.getRole() == AppUserRole.ADMIN) {
            return true;
        }
        Documentation documentation = documentationRepository
            .findByIdAndOrganisationIdAndPatientId(documentId, securityService.organisationId(), patientId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Dokumentation nicht gefunden"));
        return principal.getUsername().equals(documentation.getCreatedBy());
    }
}
