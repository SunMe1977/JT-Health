package at.jtphysio.patient.application;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.patient.domain.Documentation;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.patient.domain.PatientCommunication;
import at.jtphysio.patient.domain.PatientCommunicationRepository;
import at.jtphysio.security.SecurityService;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRole;

@Component("perm")
public class DocumentPermissionService {

    private final SecurityService securityService;
    private final DocumentationRepository documentationRepository;
    private final PatientCommunicationRepository communicationRepository;

    public DocumentPermissionService(SecurityService securityService,
                                     DocumentationRepository documentationRepository,
                                     PatientCommunicationRepository communicationRepository) {
        this.securityService = securityService;
        this.documentationRepository = documentationRepository;
        this.communicationRepository = communicationRepository;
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

    /**
     * Owner-Prüfung für Patientenkommunikation (approve/send): ADMIN-Bypass,
     * sonst muss der Ersteller übereinstimmen. Fremd-Org → 404 (kein Oracle).
     */
    public boolean isCommunicationOwner(Long patientId, Long communicationId) {
        AppUserPrincipal principal = securityService.principal();
        if (principal.getRole() == AppUserRole.ADMIN) {
            return true;
        }
        PatientCommunication communication = communicationRepository
            .findByIdAndOrganisationIdAndPatientId(communicationId, securityService.organisationId(),
                patientId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Patienteninformation nicht gefunden"));
        return principal.getUsername().equals(communication.getCreatedBy());
    }
}
