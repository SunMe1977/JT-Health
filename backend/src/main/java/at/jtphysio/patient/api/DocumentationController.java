package at.jtphysio.patient.api;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import at.jtphysio.common.ApiError;
import at.jtphysio.patient.application.DocumentDraftConflictException;
import at.jtphysio.patient.application.DocumentDraftConflictException.DocumentDraftConflict;
import at.jtphysio.patient.application.DocumentationDraftService;
import at.jtphysio.patient.application.DocumentationService;
import at.jtphysio.patient.application.PatientDtos.Document;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients/{patientId}/documents")
public class DocumentationController {

    private final DocumentationService documentationService;
    private final DocumentationDraftService documentationDraftService;
    private final SecurityService securityService;

    public DocumentationController(DocumentationService documentationService,
                                   DocumentationDraftService documentationDraftService,
                                   SecurityService securityService) {
        this.documentationService = documentationService;
        this.documentationDraftService = documentationDraftService;
        this.securityService = securityService;
    }

    @GetMapping
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_READ)")
    public List<Document> history(@PathVariable Long patientId) {
        return documentationService.history(securityService.organisationId(), patientId);
    }

    @GetMapping("/generation/{key}")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_GENERATE_AI)")
    public DocumentationService.GenerationStatus generationStatus(@PathVariable Long patientId, @PathVariable String key) {
        return documentationService.generationStatus(securityService.organisationId(), patientId, key);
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

    /**
     * Speichert den Bearbeitungsstand eines Entwurfs, ohne ihn freizugeben.
     *
     * <p>Automatisch gespeicherte Aenderungen des Menschen wandern hierhin und sind
     * nach einem Neuladen wieder da. Das KI-Original ({@code aiDraft}) bleibt
     * unangetastet, damit der Vergleich KI-Vorschlag vs. menschliche Fassung
     * dauerhaft moeglich bleibt.
     *
     * <p>Erlaubt nur mit {@code DOCUMENT_UPDATE}, nur fuer eigene Entwuerfe
     * ({@link DocumentPermissionService}) und nur im Status DRAFT. Die
     * {@code expectedVersion} schuetzt vor gegenseitigem Ueberschreiben: bei
     * Abweichung antwortet der Server 409 mit dem aktuellen Stand, statt zu
     * ueberschreiben (siehe {@link DocumentationDraftService}).
     */
    @PutMapping("/{documentId}/draft")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_UPDATE) and @perm.isDocumentOwner(#patientId, #documentId)")
    public Document saveDraft(@PathVariable Long patientId, @PathVariable Long documentId,
                              @Valid @RequestBody SaveDraftRequest request) {
        return documentationDraftService.saveDraft(securityService.organisationId(),
            securityService.username(), patientId, documentId, request.content(), request.expectedVersion());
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

    /**
     * Versionskonflikt beim Speichern eines Entwurfs (409).
     *
     * <p>Bewusst lokal im Controller und nicht im globalen Handler: so bleibt die
     * Fehlerbehandlung beim Fachmodul (ArchUnit verbietet {@code common} ->
     * {@code patient}) und die Antwort gehoert zum Vertrag dieses Endpunkts.
     *
     * <p>Antwort im Standard-Fehlerformat plus dem aktuellen Serverstand, damit der
     * Client eine verstaendliche Konfliktaufloesung anbieten kann (Serverstand
     * uebernehmen / eigene Fassung bewahren / beide anzeigen), statt still zu
     * ueberschreiben oder den Fehler in einer Sackgasse zu verstecken.
     */
    @ExceptionHandler(DocumentDraftConflictException.class)
    public ResponseEntity<Map<String, Object>> handleDraftConflict(DocumentDraftConflictException ex) {
        DocumentDraftConflict conflict = ex.getConflict();
        ApiError error = ApiError.of(HttpStatus.CONFLICT.value(), "DRAFT_CONFLICT", ex.getMessage());
        Map<String, Object> body = error.toBody();
        body.put("serverContent", conflict.serverContent());
        body.put("serverVersion", conflict.serverVersion());
        body.put("serverUpdatedBy", conflict.serverUpdatedBy());
        body.put("serverUpdatedAt",
            conflict.serverUpdatedAt() == null ? null : conflict.serverUpdatedAt().toString());
        body.put("documentStatus", conflict.status());
        return ResponseEntity.status(HttpStatus.CONFLICT).body(body);
    }

    /**
     * {@code expectedVersion} ist die zuletzt vom Server gesehene
     * {@code draftVersion}. Sie wird mitgeschickt, damit parallele Bearbeitung
     * erkannt wird. Sie ist Pflicht: ohne sie wuerde der Server den aktuellen Stand
     * einsetzen und damit genau das stille Ueberschreiben erlauben, das die
     * Versionspruefung verhindern soll.
     */
    public record SaveDraftRequest(
        @Size(max = 50000, message = "Dokumentation ist zu lang")
        String content,
        @NotNull(message = "expectedVersion fehlt (Versionskonflikt kann sonst nicht geprüft werden)")
        @PositiveOrZero(message = "expectedVersion ist ungültig")
        Long expectedVersion) {
    }
}
