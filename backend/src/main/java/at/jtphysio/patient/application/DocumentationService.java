package at.jtphysio.patient.application;

import java.time.LocalDateTime;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.api.PromptCatalog;
import at.jtphysio.admin.api.PromptInfo;
import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.PromptInjectionGuard;
import at.jtphysio.ai.AiRequest;
import at.jtphysio.ai.AiResult;
import at.jtphysio.ai.DocumentAiClient;
import at.jtphysio.ai.Pseudonymizer;
import at.jtphysio.ai.ScrubSubject;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.common.events.PromptVersionUsedEvent;
import at.jtphysio.patient.application.PatientDtos.Document;
import at.jtphysio.patient.domain.DocumentStatus;
import at.jtphysio.patient.domain.Documentation;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientRepository;

@Service
public class DocumentationService {

    private static final Logger log = LoggerFactory.getLogger(DocumentationService.class);

    private final DocumentationRepository documentationRepository;
    private final PatientRepository patientRepository;
    private final PromptCatalog promptCatalog;
    private final PromptInjectionGuard injectionGuard;
    private final AiClientFactory aiClientFactory;
    private final Pseudonymizer pseudonymizer;
    private final boolean fallbackToMock;
    private final ApplicationEventPublisher eventPublisher;
    private final TransactionTemplate tx;

    public DocumentationService(DocumentationRepository documentationRepository,
                                PatientRepository patientRepository,
                                PromptCatalog promptCatalog,
                                PromptInjectionGuard injectionGuard,
                                AiClientFactory aiClientFactory,
                                Pseudonymizer pseudonymizer,
                                @org.springframework.beans.factory.annotation.Value("${app.ai.fallback-to-mock}") boolean fallbackToMock,
                                ApplicationEventPublisher eventPublisher,
                                PlatformTransactionManager transactionManager) {
        this.documentationRepository = documentationRepository;
        this.patientRepository = patientRepository;
        this.promptCatalog = promptCatalog;
        this.injectionGuard = injectionGuard;
        this.aiClientFactory = aiClientFactory;
        this.pseudonymizer = pseudonymizer;
        this.fallbackToMock = fallbackToMock;
        this.eventPublisher = eventPublisher;
        this.tx = new TransactionTemplate(transactionManager);
    }

    @Transactional(readOnly = true)
    public List<Document> history(Long organisationId, Long patientId) {
        Patient patient = requirePatient(organisationId, patientId);
        String patientName = patientName(patient);
        return documentationRepository
            .findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(organisationId, patientId)
            .stream()
            .map(d -> toDocument(d, patientName))
            .toList();
    }

    /**
     * Erzeugt den KI-Entwurf. Externe KI-Aufrufe laufen bewusst ausserhalb einer
     * Datenbank-Transaktion: kurze Transaktionen zum Lesen/Validieren bzw. Speichern,
     * der potenziell langsame Provider-Aufruf dazwischen.
     */
    public Document generate(Long organisationId, String actor, Long patientId, String sourceNotes) {
        return generate(organisationId, actor, patientId, sourceNotes, null, null);
    }

    public Document generate(Long organisationId, String actor, Long patientId, String sourceNotes,
                             String model) {
        return generate(organisationId, actor, patientId, sourceNotes, model, null);
    }

    /**
     * Erzeugt den KI-Entwurf, optional mit explizit gewaehlter Master-Prompt-Version
     * (Selectbox auf der Patientenseite). Ohne Auswahl gilt die aktive Version
     * (Bestand). Unbekannte Versionen liefern 404 statt stillen Fallback.
     */
    public Document generate(Long organisationId, String actor, Long patientId, String sourceNotes,
                             String model, Long promptVersionId) {
        GenerateContext ctx = tx.execute(status -> prepare(organisationId, patientId, sourceNotes,
            promptVersionId));
        if (ctx == null) {
            throw new IllegalStateException("Vorbereitung der KI-Erstellung fehlgeschlagen");
        }

        DocumentAiClient client = selectClient(ctx.externalConsent());
        AiResult aiResult;
        boolean usedFallback = false;
        try {
            aiResult = client.generate(new AiRequest(ctx.patientRef(), ctx.sourceNotes(), ctx.promptContent()), model);
        } catch (ResponseStatusException translated) {
            // Bereits vortranslatiert (AiProviderErrors/Validierung): verstaendliche,
            // secret-freie Meldung direkt durchreichen statt zu maskieren, damit die
            // Notizen im Client erhalten bleiben und der Fehler erkennbar ist.
            throw translated;
        } catch (RuntimeException e) {
            log.warn("AI provider {} failed for organisation {} patient {}",
                client.name(), organisationId, patientId, e);
            if (fallbackToMock && !"mock".equals(client.name())) {
                log.warn("Falling back to mock provider for organisation {} patient {}",
                    organisationId, patientId);
                aiResult = aiClientFactory.byName("mock")
                    .generate(new AiRequest(ctx.patientRef(), ctx.sourceNotes(), ctx.promptContent()));
                usedFallback = true;
            } else {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "KI-Anbieter derzeit nicht verfuegbar");
            }
        }

        final AiResult result = aiResult;
        final boolean fallback = usedFallback;
        return tx.execute(status -> persist(organisationId, actor, patientId, ctx, result, fallback));
    }

    private GenerateContext prepare(Long organisationId, Long patientId, String sourceNotes,
                                      Long promptVersionId) {
        Patient patient = requirePatient(organisationId, patientId);
        PromptInfo prompt = promptVersionId != null
            ? promptCatalog.findById(organisationId, promptVersionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                    "Prompt-Version nicht gefunden"))
            : promptCatalog.findActive(organisationId)
                .orElseThrow(() -> new IllegalStateException("Keine aktive Prompt-Version vorhanden"));
        boolean externalConsent = patient.getOrganisation().isExternalAiConsent();
        String patientRef = pseudonymizer.patientReference(organisationId, patientId,
            patientName(patient), externalConsent);
        String safeNotes = pseudonymizer.scrubFreeText(sourceNotes, scrubSubject(patient),
            patientRef, externalConsent);
        return new GenerateContext(patientName(patient), patientRef, safeNotes, externalConsent,
            prompt.content(), prompt.id(), prompt.label());
    }

    private Document persist(Long organisationId, String actor, Long patientId, GenerateContext ctx,
                             AiResult aiResult, boolean usedFallback) {
        Patient patient = requirePatient(organisationId, patientId);
        Documentation documentation = new Documentation(patient.getOrganisation(), patient, ctx.sourceNotes(),
            aiResult.content(), DocumentStatus.DRAFT, aiResult.provider(), aiResult.model(),
            ctx.promptVersionId(), actor);
        Documentation saved = documentationRepository.save(documentation);
        PromptInjectionGuard.ScanResult scan =
            injectionGuard.scanDraft(ctx.promptContent(), aiResult.content());
        if (scan.flagged()) {
            // Heuristik fuer Review/Audit: Der Entwurf bleibt Entwurf (menschliche
            // Freigabe unveraendert Pflicht), das Signal wird nachgewiesen.
            eventPublisher.publishEvent(new AuditEvent(organisationId, actor,
                AuditActions.AI_INJECTION_SUSPECTED, "DOCUMENTATION", saved.getId(), patientId,
                aiResult.model(), ctx.promptLabel(),
                "Verdaechtige KI-Ausgabe (Injektions-Signale: " + scan.signals()
                    + ", documentId=" + saved.getId() + ")"));
        }
        if (ctx.promptVersionId() != null) {
            // Die verwendete Prompt-Version wird unveraenderbar: Ihr Inhalt darf
            // danach nicht mehr ueberschrieben werden (Copy-on-Write bei Aenderung).
            // Als Event, damit patient.application keine Admin-Interna kennt.
            eventPublisher.publishEvent(new PromptVersionUsedEvent(ctx.promptVersionId()));
        }

        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.AI_DOCUMENT_GENERATED,
            "DOCUMENTATION", saved.getId(), patientId, aiResult.model(), ctx.promptLabel(),
            "KI-Dokumentation als Entwurf erstellt (documentId=" + saved.getId()
                + ", patientId=" + patientId + ", Abschluss: " + aiResult.finishReason() + ")"));
        if (usedFallback) {
            eventPublisher.publishEvent(new AuditEvent(organisationId, actor,
                AuditActions.AI_FALLBACK_USED, "DOCUMENTATION", saved.getId(), patientId,
                "mock", ctx.promptLabel(),
                "KI-Fallback auf Mock verwendet (externer Anbieter nicht verfuegbar)"));
        }
        return toDocument(saved, ctx.patientName());
    }

    private DocumentAiClient selectClient(boolean externalConsent) {
        DocumentAiClient client = aiClientFactory.current();
        boolean external = !"mock".equals(client.name());
        if (external && !externalConsent) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                "Mandant hat die Verarbeitung durch externe KI-Provider nicht freigegeben");
        }
        return client;
    }

    @Transactional
    public Document approve(Long organisationId, String actor, Long patientId, Long documentId, String content) {
        Documentation documentation = requireDocument(organisationId, patientId, documentId);
        Patient patient = documentation.getPatient();
        String patientName = patientName(patient);
        String model = documentation.getAiModel();
        Long promptVersionId = documentation.getPromptVersionId();
        String effectiveContent = content == null || content.isBlank() ? documentation.getAiDraft() : content;

        int updated = documentationRepository.transitionToApproved(documentId, organisationId, patientId,
            DocumentStatus.DRAFT, DocumentStatus.APPROVED, effectiveContent, actor, LocalDateTime.now());
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur Entwuerfe koennen freigegeben werden");
        }

        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.DOCUMENT_APPROVED,
            "DOCUMENTATION", documentId, patientId, model,
            promptLabel(organisationId, promptVersionId),
            "Dokumentation freigegeben (documentId=" + documentId + ", patientId=" + patientId + ")"));
        return toDocument(requireDocument(organisationId, patientId, documentId), patientName);
    }

    @Transactional
    public Document reject(Long organisationId, String actor, Long patientId, Long documentId) {
        Documentation documentation = requireDocument(organisationId, patientId, documentId);
        Patient patient = documentation.getPatient();
        String patientName = patientName(patient);
        String model = documentation.getAiModel();
        Long promptVersionId = documentation.getPromptVersionId();

        int updated = documentationRepository.transitionToRejected(documentId, organisationId, patientId,
            DocumentStatus.DRAFT, DocumentStatus.REJECTED, LocalDateTime.now());
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur Entwuerfe koennen abgelehnt werden");
        }

        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.DOCUMENT_REJECTED,
            "DOCUMENTATION", documentId, patientId, model,
            promptLabel(organisationId, promptVersionId),
            "Dokumentation abgelehnt (documentId=" + documentId + ", patientId=" + patientId + ")"));
        return toDocument(requireDocument(organisationId, patientId, documentId), patientName);
    }

    private Documentation requireDocument(Long organisationId, Long patientId, Long documentId) {
        return documentationRepository
            .findByIdAndOrganisationIdAndPatientId(documentId, organisationId, patientId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Dokumentation nicht gefunden"));
    }

    private Patient requirePatient(Long organisationId, Long patientId) {
        return patientRepository.findByIdAndOrganisationId(patientId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
    }

    private String patientName(Patient patient) {
        return patient.getFirstName() + " " + patient.getLastName();
    }

    static ScrubSubject scrubSubject(Patient patient) {
        return new ScrubSubject(patient.getFirstName(), patient.getLastName(),
            patient.getStreet(), patient.getZipCode(), patient.getCity(), patient.getPhone(),
            patient.getEmail(), patient.getEmergencyContactName(), patient.getEmergencyContactPhone());
    }

    private String promptLabel(Long organisationId, Long promptVersionId) {
        return promptCatalog.findById(organisationId, promptVersionId).map(info -> info.label()).orElse("");
    }

    private Document toDocument(Documentation documentation, String patientName) {
        return PatientDtos.documentOf(documentation, patientName,
            promptLabel(documentation.getOrganisation().getId(), documentation.getPromptVersionId()));
    }

    private record GenerateContext(String patientName, String patientRef, String sourceNotes,
                                   boolean externalConsent, String promptContent,
                                   Long promptVersionId, String promptLabel) {
    }
}
