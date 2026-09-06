package at.jtphysio.patient.application;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.api.PromptCatalog;
import at.jtphysio.admin.api.PromptInfo;
import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.AiRequest;
import at.jtphysio.ai.AiResult;
import at.jtphysio.ai.DocumentAiClient;
import at.jtphysio.ai.Pseudonymizer;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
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
    private final AiClientFactory aiClientFactory;
    private final Pseudonymizer pseudonymizer;
    private final boolean fallbackToMock;
    private final ApplicationEventPublisher eventPublisher;

    public DocumentationService(DocumentationRepository documentationRepository,
                                PatientRepository patientRepository,
                                PromptCatalog promptCatalog,
                                AiClientFactory aiClientFactory,
                                Pseudonymizer pseudonymizer,
                                @org.springframework.beans.factory.annotation.Value("${app.ai.fallback-to-mock}") boolean fallbackToMock,
                                ApplicationEventPublisher eventPublisher) {
        this.documentationRepository = documentationRepository;
        this.patientRepository = patientRepository;
        this.promptCatalog = promptCatalog;
        this.aiClientFactory = aiClientFactory;
        this.pseudonymizer = pseudonymizer;
        this.fallbackToMock = fallbackToMock;
        this.eventPublisher = eventPublisher;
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

    @Transactional
    public Document generate(Long organisationId, String actor, Long patientId, String sourceNotes) {
        Patient patient = requirePatient(organisationId, patientId);
        PromptInfo prompt = promptCatalog.findActive()
            .orElseThrow(() -> new IllegalStateException("Keine aktive Prompt-Version vorhanden"));

        DocumentAiClient client = selectClient(patient);
        String patientRef = pseudonymizer.patientReference(patientName(patient),
            patient.getOrganisation().isExternalAiConsent());

        AiResult aiResult;
        boolean usedFallback = false;
        try {
            aiResult = client.generate(new AiRequest(patientRef, sourceNotes, prompt.content()));
        } catch (RuntimeException e) {
            log.warn("AI provider {} failed for organisation {} patient {}",
                client.name(), organisationId, patientId, e);
            if (fallbackToMock && !"mock".equals(client.name())) {
                log.warn("Falling back to mock provider for organisation {} patient {}",
                    organisationId, patientId);
                aiResult = aiClientFactory.byName("mock")
                    .generate(new AiRequest(patientRef, sourceNotes, prompt.content()));
                usedFallback = true;
            } else {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "KI-Anbieter derzeit nicht verfuegbar");
            }
        }

        Documentation documentation = new Documentation(patient.getOrganisation(), patient, sourceNotes,
            aiResult.content(), DocumentStatus.DRAFT, aiResult.provider(), aiResult.model(),
            prompt.id(), actor);
        Documentation saved = documentationRepository.save(documentation);

        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.AI_DOCUMENT_GENERATED,
            "DOCUMENTATION", saved.getId(), patientId, aiResult.model(), prompt.label(),
            "KI-Dokumentation als Entwurf erstellt fuer " + patientName(patient)));
        if (usedFallback) {
            eventPublisher.publishEvent(new AuditEvent(organisationId, actor,
                AuditActions.AI_FALLBACK_USED, "DOCUMENTATION", saved.getId(), patientId,
                "mock", prompt.label(),
                "KI-Fallback auf Mock verwendet (externer Anbieter nicht verfuegbar)"));
        }
        return toDocument(saved, patientName(patient));
    }

    private DocumentAiClient selectClient(Patient patient) {
        DocumentAiClient client = aiClientFactory.current();
        boolean external = !"mock".equals(client.name());
        if (external && !patient.getOrganisation().isExternalAiConsent()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                "Mandant hat die Verarbeitung durch externe KI-Provider nicht freigegeben");
        }
        return client;
    }

    @Transactional
    public Document approve(Long organisationId, String actor, Long patientId, Long documentId, String content) {
        Documentation documentation = requireDocument(organisationId, patientId, documentId);
        if (documentation.getStatus() != DocumentStatus.DRAFT) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur Entwuerfe koennen freigegeben werden");
        }
        Patient patient = documentation.getPatient();
        documentation.setContent(content == null || content.isBlank() ? documentation.getAiDraft() : content);
        documentation.setStatus(DocumentStatus.APPROVED);
        documentation.setApprovedBy(actor);
        documentation.touch();
        documentationRepository.save(documentation);

        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.DOCUMENT_APPROVED,
            "DOCUMENTATION", documentation.getId(), patientId, documentation.getAiModel(),
            promptLabel(documentation.getPromptVersionId()),
            "Dokumentation freigegeben fuer " + patientName(patient)));
        return toDocument(documentation, patientName(patient));
    }

    @Transactional
    public Document reject(Long organisationId, String actor, Long patientId, Long documentId) {
        Documentation documentation = requireDocument(organisationId, patientId, documentId);
        if (documentation.getStatus() != DocumentStatus.DRAFT) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur Entwuerfe koennen abgelehnt werden");
        }
        Patient patient = documentation.getPatient();
        documentation.setStatus(DocumentStatus.REJECTED);
        documentation.touch();
        documentationRepository.save(documentation);

        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.DOCUMENT_REJECTED,
            "DOCUMENTATION", documentation.getId(), patientId, documentation.getAiModel(),
            promptLabel(documentation.getPromptVersionId()),
            "Dokumentation abgelehnt fuer " + patientName(patient)));
        return toDocument(documentation, patientName(patient));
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

    private String promptLabel(Long promptVersionId) {
        return promptCatalog.findById(promptVersionId).map(info -> info.label()).orElse("");
    }

    private Document toDocument(Documentation documentation, String patientName) {
        return PatientDtos.documentOf(documentation, patientName,
            promptLabel(documentation.getPromptVersionId()));
    }
}
