package at.jtphysio.patient.api;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import at.jtphysio.patient.application.DocumentationService;
import at.jtphysio.patient.application.PatientDtos.Document;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients/{patientId}/documents")
public class DocumentationController {

    private final DocumentationService documentationService;
    private final SecurityService securityService;

    public DocumentationController(DocumentationService documentationService,
                                   SecurityService securityService) {
        this.documentationService = documentationService;
        this.securityService = securityService;
    }

    @GetMapping
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_READ)")
    public List<Document> history(@PathVariable Long patientId) {
        return documentationService.history(securityService.organisationId(), patientId);
    }

    /**
     * Idempotent je {@code Idempotency-Key} (UUID pro Auftrag): Wiederholungen
     * liefern das gespeicherte Dokument, laufende Auftraege melden 409,
     * Schluessel-Wiederverwendung mit anderem Inhalt meldet 409.
     */
    @PostMapping("/generate")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_GENERATE_AI)")
    public Document generate(@PathVariable Long patientId, @Valid @RequestBody GenerateRequest request,
                             @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        return documentationService.generate(securityService.organisationId(),
            securityService.username(), patientId, request.sourceNotes(), request.model(),
            request.promptVersionId(), idempotencyKey);
    }

    @PostMapping("/{documentId}/approve")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_APPROVE) and @perm.isDocumentOwner(#patientId, #documentId)")
    public Document approve(@PathVariable Long patientId, @PathVariable Long documentId,
                            @Valid @RequestBody ApproveRequest request) {
        return documentationService.approve(securityService.organisationId(),
            securityService.username(), patientId, documentId, request.content());
    }

    @PostMapping("/{documentId}/reject")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_REJECT) and @perm.isDocumentOwner(#patientId, #documentId)")
    public Document reject(@PathVariable Long patientId, @PathVariable Long documentId) {
        return documentationService.reject(securityService.organisationId(),
            securityService.username(), patientId, documentId);
    }

    public record GenerateRequest(
        @NotBlank(message = "Behandlungsnotizen dürfen nicht leer sein")
        @Size(max = 20000, message = "Behandlungsnotizen sind zu lang")
        String sourceNotes,
        @Size(max = 200, message = "Modellname ist zu lang")
        String model,
        Long promptVersionId) {
    }

    public record ApproveRequest(
        @Size(max = 50000, message = "Dokumentation ist zu lang")
        String content) {
    }
}
