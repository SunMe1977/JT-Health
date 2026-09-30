package at.jtphysio.patient.application;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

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
import at.jtphysio.patient.domain.GenerationRequest;
import at.jtphysio.patient.domain.GenerationRequestRepository;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientRepository;

@Service
public class DocumentationService {

    private static final Logger log = LoggerFactory.getLogger(DocumentationService.class);

    private final DocumentationRepository documentationRepository;
    private final PatientRepository patientRepository;
    private final PromptCatalog promptCatalog;
    private final PromptInjectionGuard injectionGuard;
    private final GenerationRequestRepository generationRequestRepository;
    private final AiClientFactory aiClientFactory;
    private final Pseudonymizer pseudonymizer;
    private final boolean fallbackToMock;
    private final Duration processingTimeout;
    private final ApplicationEventPublisher eventPublisher;
    private final TransactionTemplate tx;

    public DocumentationService(DocumentationRepository documentationRepository,
                                PatientRepository patientRepository,
                                PromptCatalog promptCatalog,
                                PromptInjectionGuard injectionGuard,
                                GenerationRequestRepository generationRequestRepository,
                                AiClientFactory aiClientFactory,
                                Pseudonymizer pseudonymizer,
                                @org.springframework.beans.factory.annotation.Value("${app.ai.fallback-to-mock}") boolean fallbackToMock,
                                @org.springframework.beans.factory.annotation.Value("${app.idempotency.processing-timeout:15m}") Duration processingTimeout,
                                ApplicationEventPublisher eventPublisher,
                                PlatformTransactionManager transactionManager) {
        this.documentationRepository = documentationRepository;
        this.patientRepository = patientRepository;
        this.promptCatalog = promptCatalog;
        this.injectionGuard = injectionGuard;
        this.generationRequestRepository = generationRequestRepository;
        this.aiClientFactory = aiClientFactory;
        this.pseudonymizer = pseudonymizer;
        this.fallbackToMock = fallbackToMock;
        this.processingTimeout = processingTimeout;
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

    public record GenerationStatus(String status, Long documentId) {}

    @Transactional(readOnly = true)
    public GenerationStatus generationStatus(Long organisationId, Long patientId, String key) {
        requirePatient(organisationId, patientId);
        GenerationRequest request = generationRequestRepository
            .findByOrganisationIdAndIdempotencyKey(organisationId, requireIdempotencyKey(key))
            .filter(value -> value.getPatient().getId().equals(patientId))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Auftrag nicht gefunden"));
        return new GenerationStatus(request.getStatus().name(), request.getDocumentationId());
    }

    /**
     * Erzeugt den KI-Entwurf. Externe KI-Aufrufe laufen bewusst ausserhalb einer
     * Datenbank-Transaktion: kurze Transaktionen zum Lesen/Validieren bzw. Speichern,
     * der potenziell langsame Provider-Aufruf dazwischen.
     *
     * <p>Ohne expliziten Idempotency-Key wird pro Aufruf ein frischer Schluessel
     * vergeben (keine Wiederaufnahme moeglich) – der Controller verlangt den
     * Header {@code Idempotency-Key} daher grundsaetzlich.
     */
    public Document generate(Long organisationId, String actor, Long patientId, String sourceNotes) {
        return generate(organisationId, actor, patientId, sourceNotes, null, null,
            newIdempotencyKey());
    }

    public Document generate(Long organisationId, String actor, Long patientId, String sourceNotes,
                             String model) {
        return generate(organisationId, actor, patientId, sourceNotes, model, null,
            newIdempotencyKey());
    }

    public static String newIdempotencyKey() {
        return UUID.randomUUID().toString();
    }

    /**
     * Erzeugt den KI-Entwurf, optional mit explizit gewaehlter Master-Prompt-Version
     * (Selectbox auf der Patientenseite). Ohne Auswahl gilt die aktive Version
     * (Bestand). Unbekannte Versionen liefern 404 statt stillen Fallback.
     *
     * <p>Idempotent je {@code idempotencyKey} und Organisation: Wiederholungen
     * desselben Auftrags (Doppelklick, Verbindungsabbruch, erneuter Request)
     * liefern das gespeicherte Dokument statt eines zweiten; ein laufender
     * Auftrag meldet 409; derselbe Schluessel mit veraendertem Inhalt meldet
     * 409. Fehlgeschlagene Auftraege duerfen mit gleichem Inhalt explizit
     * wiederaufgenommen werden – blindes Wiederholen bei unklarem
     * Provider-Ergebnis (z. B. nach Timeout) gibt es nicht.
     */
    public Document generate(Long organisationId, String actor, Long patientId, String sourceNotes,
                             String model, Long promptVersionId, String idempotencyKey) {
        String key = requireIdempotencyKey(idempotencyKey);
        GenerateContext ctx = tx.execute(status -> prepare(organisationId, patientId, sourceNotes,
            promptVersionId));
        if (ctx == null) {
            throw new IllegalStateException("Vorbereitung der KI-Erstellung fehlgeschlagen");
        }
        String hash = contentHash(patientId, ctx.sourceNotes(), model, ctx.promptVersionId());
        GenerationRequest request = claimRequest(organisationId, patientId, key, hash);
        Document replay = replayCompleted(organisationId, patientId, ctx, request);
        if (replay != null) {
            return replay;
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
            markFailed(request.getId(), translated.getReason());
            throw translated;
        } catch (RuntimeException e) {
            log.warn("AI provider {} failed for organisation {} patient {}",
                client.name(), organisationId, patientId, e);
            if (fallbackToMock && !"mock".equals(client.name())) {
                log.warn("Falling back to mock provider for organisation {} patient {}",
                    organisationId, patientId);
                try {
                    aiResult = aiClientFactory.byName("mock")
                        .generate(new AiRequest(ctx.patientRef(), ctx.sourceNotes(), ctx.promptContent()));
                } catch (RuntimeException fallbackFailed) {
                    markFailed(request.getId(), "KI-Fallback fehlgeschlagen");
                    throw fallbackFailed;
                }
                usedFallback = true;
            } else {
                markFailed(request.getId(), "KI-Anbieter derzeit nicht verfuegbar");
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "KI-Anbieter derzeit nicht verfuegbar");
            }
        }

        final AiResult result = aiResult;
        final boolean fallback = usedFallback;
        final Long requestId = request.getId();
        return tx.execute(status -> persist(organisationId, actor, patientId, ctx, result, fallback,
            requestId));
    }

    /**
     * Vergibt oder uebernimmt den Auftrag zum Schluessel. Parallele
     * Erstanlagen serialisiert der Unique-Constraint (der Verlierer liest den
     * Gewinner-Stand). Jede Variante laeuft in eigener Transaktion, damit eine
     * Constraint-Verletzung nur ihren Versuch zurueckrollt.
     */
    private GenerationRequest claimRequest(Long organisationId, Long patientId, String key,
                                           String hash) {
        Optional<GenerationRequest> existing = tx.execute(status ->
            generationRequestRepository.findByOrganisationIdAndIdempotencyKey(organisationId, key));
        if (existing.isPresent()) {
            return reenter(existing.get(), hash);
        }
        try {
            return tx.execute(status -> {
                Patient patient = requirePatient(organisationId, patientId);
                return generationRequestRepository.saveAndFlush(new GenerationRequest(
                    patient.getOrganisation(), patient, key, hash));
            });
        } catch (org.springframework.dao.DataIntegrityViolationException race) {
            return tx.execute(status -> generationRequestRepository
                .findByOrganisationIdAndIdempotencyKey(organisationId, key)
                .map(found -> reenter(found, hash))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT,
                    "Auftrag wird bereits verarbeitet - bitte spaeter erneut versuchen")));
        }
    }

    private GenerationRequest reenter(GenerationRequest found, String hash) {
        if (!found.getContentHash().equals(hash)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Idempotency-Key wurde bereits mit anderem Inhalt verwendet"
                    + " - fuer geaenderte Notizen einen neuen Auftrag starten");
        }
        if (found.getStatus() == GenerationRequest.Status.COMPLETED) {
            return found;
        }
        if (found.getStatus() == GenerationRequest.Status.FAILED) {
            return tx.execute(status -> {
                GenerationRequest retry =
                    generationRequestRepository.findById(found.getId()).orElseThrow(
                        () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Auftrag nicht gefunden"));
                retry.setStatus(GenerationRequest.Status.PROCESSING);
                retry.setError(null);
                return retry;
            });
        }
        if (isStale(found)) {
            return tx.execute(status -> {
                GenerationRequest resumed =
                    generationRequestRepository.findById(found.getId()).orElseThrow(
                        () -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                            "Auftrag nicht gefunden"));
                // Sichere Wiederaufnahme nach Absturz/Neustart: Heartbeat erneuern.
                resumed.touch();
                return resumed;
            });
        }
        throw new ResponseStatusException(HttpStatus.CONFLICT,
            "Auftrag wird bereits verarbeitet - bitte spaeter erneut versuchen");
    }

    /**
     * Liefert das gespeicherte Dokument eines abgeschlossenen Auftrags (stille
     * Wiederholung ohne neuen KI-Aufruf, ohne neues Audit). Fehlt das Dokument
     * (z. B. nach Purge), wird null geliefert und der Auftrag neu ausgefuehrt.
     */
    private Document replayCompleted(Long organisationId, Long patientId, GenerateContext ctx,
                                     GenerationRequest request) {
        if (request.getStatus() != GenerationRequest.Status.COMPLETED
            || request.getDocumentationId() == null) {
            return null;
        }
        Documentation existing = documentationRepository
            .findByIdAndOrganisationIdAndPatientId(request.getDocumentationId(), organisationId,
                patientId)
            .orElse(null);
        if (existing == null) {
            tx.execute(status -> {
                GenerationRequest retry =
                    generationRequestRepository.findById(request.getId()).orElseThrow(
                        () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Auftrag nicht gefunden"));
                retry.setStatus(GenerationRequest.Status.PROCESSING);
                retry.setDocumentationId(null);
                retry.setError(null);
                return null;
            });
            return null;
        }
        return toDocument(existing, ctx.patientName());
    }

    private boolean isStale(GenerationRequest request) {
        return Duration.between(request.getUpdatedAt(), LocalDateTime.now())
            .compareTo(processingTimeout) > 0;
    }

    private void markFailed(Long requestId, String error) {
        try {
            tx.execute(status -> {
                generationRequestRepository.findById(requestId).ifPresent(request -> {
                    request.setStatus(GenerationRequest.Status.FAILED);
                    request.setError(error == null || error.isBlank() ? "Unbekannter Fehler"
                        : error.substring(0, Math.min(error.length(), 500)));
                });
                return null;
            });
        } catch (RuntimeException e) {
            log.error("Auftrag {} konnte nicht als fehlgeschlagen markiert werden", requestId, e);
        }
    }

    private String requireIdempotencyKey(String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Idempotenz-Schlüssel fehlt (Header Idempotency-Key mit UUID senden)");
        }
        String key = idempotencyKey.trim();
        if (key.length() > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Idempotenz-Schlüssel zu lang (max. 100 Zeichen)");
        }
        return key;
    }

    /**
     * Inhalts-Hash eines Auftrags (Patient, Notizen, Modell, Prompt-Version).
     * Gleicher Schluessel plus gleicher Hash = derselbe Auftrag; Abweichung =
     * Konflikt. Oeffentlich fuer Tests.
     */
    public static String contentHash(Long patientId, String sourceNotes, String model,
                                     Long promptVersionId) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            String input = patientId + "\n" + (sourceNotes == null ? "" : sourceNotes) + "\n"
                + (model == null ? "" : model) + "\n" + promptVersionId;
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(64);
            for (byte b : hash) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 nicht verfuegbar", e);
        }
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
                             AiResult aiResult, boolean usedFallback, Long requestId) {
        Patient patient = requirePatient(organisationId, patientId);
        Documentation documentation = new Documentation(patient.getOrganisation(), patient, ctx.sourceNotes(),
            aiResult.content(), DocumentStatus.DRAFT, aiResult.provider(), aiResult.model(),
            ctx.promptVersionId(), actor);
        Documentation saved = documentationRepository.save(documentation);
        // Auftrag und Dokument atomar in derselben Transaktion abschliessen:
        // Kein Fenster, in dem das Dokument existiert, der Auftrag aber nicht.
        generationRequestRepository.findById(requestId).ifPresent(request -> {
            request.setStatus(GenerationRequest.Status.COMPLETED);
            request.setDocumentationId(saved.getId());
            request.setError(null);
        });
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
