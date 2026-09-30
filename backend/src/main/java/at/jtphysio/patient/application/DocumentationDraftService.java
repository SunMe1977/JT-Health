package at.jtphysio.patient.application;

import java.time.LocalDateTime;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.api.PromptCatalog;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.patient.domain.DocumentStatus;
import at.jtphysio.patient.domain.Documentation;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.patient.application.DocumentDraftConflictException.DocumentDraftConflict;
import at.jtphysio.patient.application.PatientDtos.Document;

/**
 * Speichern des Bearbeitungsstands einer Dokumentation (Entwurfs-Werkstand).
 *
 * <p>Getrennt gehalten von {@code DocumentationService} (Generieren/Freigeben), weil
 * diese Klasse einen anderen Fehlervertrag hat: Schreibvorgaenge mit Versionspruefung
 * und 409 statt der Zustandsuebergaenge dort.
 */
@Service
public class DocumentationDraftService {

    /** Obergrenze wie beim Freigeben — dieselbe Textgrenze, damit die DB nicht laeuft. */
    private static final int MAX_CONTENT_LENGTH = 50_000;

    private final DocumentationRepository documentationRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final PromptCatalog promptCatalog;

    public DocumentationDraftService(DocumentationRepository documentationRepository,
                                     ApplicationEventPublisher eventPublisher,
                                     PromptCatalog promptCatalog) {
        this.documentationRepository = documentationRepository;
        this.eventPublisher = eventPublisher;
        this.promptCatalog = promptCatalog;
    }

    /**
     * Speichert den Bearbeitungsstand eines Entwurfs.
     *
     * <p>Ablauf:
     * <ol>
     *   <li>Dokument im Mandantenkontext laden — fremde Mandanten/Patienten ergeben 404
     *       (kein Oracle über Existenz), keine Berechtigungsprüfung hier (macht der
     *       Controller per {@code @PreAuthorize} + Owner-Check).</li>
     *   <li>Status muss DRAFT sein. Ein freigegebener oder abgelehnter Entwurf ist
     *       abgeschlossen und wird nicht mehr überschrieben (409).</li>
     *   <li>Compare-and-set auf {@code draftVersion}. Bei Abweichung 409 mit dem
     *       aktuellen Serverstand, damit der Client den Konflikt auflösen kann.</li>
     * </ol>
     *
     * <p>Das KI-Original ({@code aiDraft}) wird dabei nie angefasst.
     */
    @Transactional
    public Document saveDraft(Long organisationId, String actor, Long patientId, Long documentId,
                              String content, Long expectedVersion) {
        // Der Controller erzwingt @NotNull; im Service ist die Versionspruefung Pflicht,
        // damit kein interner Aufrufer den Schutz umgehen kann.
        if (expectedVersion == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "expectedVersion fehlt (Versionskonflikt kann sonst nicht geprueft werden)");
        }
        Documentation documentation = requireDocument(organisationId, patientId, documentId);
        // Vorab lesen: der JPQL-Update laeuft mit clearAutomatically und wuerde die
        // Entity sonst von der Session trennen (LazyInitialization auf patient).
        String patientName = patientName(documentation);

        if (documentation.getStatus() != DocumentStatus.DRAFT) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur Entwuerfe koennen bearbeitet werden (Status: " + documentation.getStatus() + ")");
        }

        String text = normalize(content, documentation);
        LocalDateTime now = LocalDateTime.now();
        int updated = documentationRepository.saveDraftIfVersionMatches(documentId, organisationId, patientId,
            text, actor, now, DocumentStatus.DRAFT, expectedVersion);
        if (updated == 0) {
            // Entweder hat jemand parallel gespeichert oder der Status hat sich
            // zwischen Lesen und Schreiben geaendert. In beiden Faellen den
            // aktuellen Serverstand fuer die Aufloesung mitgeben.
            Documentation current = requireDocument(organisationId, patientId, documentId);
            throw new DocumentDraftConflictException(
                "Der Entwurf wurde zwischenzeitlich von jemand anderem geaendert",
                new DocumentDraftConflict(current.effectiveDraftText(), current.getDraftVersion(),
                    current.getDraftUpdatedBy(), current.getDraftUpdatedAt(), current.getStatus().name()));
        }

        Documentation saved = requireDocument(organisationId, patientId, documentId);

        // Audit ohne Patiententext: dokumentiert, dass gespeichert wurde (Nachvollziehbarkeit
        // bei parallelen Bearbeitungen), fuehrt den Inhalt aber nicht ein zweites Mal.
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.DOCUMENT_DRAFT_SAVED,
            "DOCUMENTATION", documentId, patientId, null, null,
            "Bearbeitungsstand gespeichert (documentId=" + documentId + ", patientId=" + patientId
                + ", version=" + saved.getDraftVersion() + ")"));

        // Dieselbe Projektion wie in den übrigen Endpunkten: sonst verliert der Client
        // beim ersten Autosave Metadaten, die er gerade geladen hatte.
        String promptLabel = promptCatalog.findById(organisationId, saved.getPromptVersionId())
            .map(info -> info.label())
            .orElse("");
        return PatientDtos.documentOf(saved, patientName, promptLabel);
    }

    private String normalize(String content, Documentation documentation) {
        String text = content == null ? "" : content;
        if (text.length() > MAX_CONTENT_LENGTH) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                "Dokumentation ist zu lang (max. " + MAX_CONTENT_LENGTH + " Zeichen)");
        }
        if (text.isBlank()) {
            // Leerer Werkstand ist kein sinnvoller Zustand: stattdessen loeschen,
            // damit der Client wieder das KI-Original als Ausgangspunkt sieht.
            return null;
        }
        return text;
    }

    private Documentation requireDocument(Long organisationId, Long patientId, Long documentId) {
        return documentationRepository
            .findByIdAndOrganisationIdAndPatientId(documentId, organisationId, patientId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Dokumentation nicht gefunden"));
    }

    private String patientName(Documentation documentation) {
        return documentation.getPatient().getFirstName() + " " + documentation.getPatient().getLastName();
    }
}
