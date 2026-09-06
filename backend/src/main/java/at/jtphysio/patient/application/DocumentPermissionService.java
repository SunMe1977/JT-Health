package at.jtphysio.patient.application;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.patient.domain.Documentation;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.security.SecurityService;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRole;

@Component("perm")
public class DocumentPermissionService {

    private final SecurityService securityService;
    private final DocumentationRepository documentationRepository;

    public DocumentPermissionService(SecurityService securityService,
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
