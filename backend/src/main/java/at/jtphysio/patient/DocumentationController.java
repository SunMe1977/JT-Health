package at.jtphysio.patient;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.patient.PatientDtos.Document;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients/{patientId}/documents")
public class DocumentationController {

    private final DocumentationRepository documentationRepository;
    private final DocumentationService documentationService;
    private final SecurityService securityService;

    public DocumentationController(DocumentationRepository documentationRepository,
                                   DocumentationService documentationService,
                                   SecurityService securityService) {
        this.documentationRepository = documentationRepository;
        this.documentationService = documentationService;
        this.securityService = securityService;
    }

    @GetMapping
    public List<Document> history(@PathVariable Long patientId) {
        Long orgId = securityService.organisationId();
        return documentationRepository.findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(orgId, patientId)
            .stream().map(d -> new Document(d.getId(), d.getPatient().getId(), null,
                d.getSourceNotes(), d.getAiDraft(), d.getContent(), d.getStatus().name(),
                d.getAiProvider(), d.getAiModel(), null, d.getCreatedBy(), d.getApprovedBy(),
                d.getCreatedAt(), d.getUpdatedAt()))
            .toList();
    }

    @PostMapping("/generate")
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN')")
    public Document generate(@PathVariable Long patientId, @RequestBody GenerateRequest request) {
        return documentationService.generate(securityService.organisationId(),
            securityService.username(), patientId, request.sourceNotes());
    }

    @PostMapping("/{documentId}/approve")
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN') and @perm.isDocumentOwner(#patientId, #documentId)")
    public Document approve(@PathVariable Long patientId, @PathVariable Long documentId,
                            @RequestBody ApproveRequest request) {
        return documentationService.approve(securityService.organisationId(),
            securityService.username(), patientId, documentId, request.content());
    }

    @PostMapping("/{documentId}/reject")
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN') and @perm.isDocumentOwner(#patientId, #documentId)")
    public Document reject(@PathVariable Long patientId, @PathVariable Long documentId) {
        return documentationService.reject(securityService.organisationId(),
            securityService.username(), patientId, documentId);
    }

    public record GenerateRequest(String sourceNotes) {
    }

    public record ApproveRequest(String content) {
    }
}
