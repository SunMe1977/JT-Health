package at.jtphysio.patient.application;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.AiRequest;
import at.jtphysio.ai.AiResult;
import at.jtphysio.ai.DocumentAiClient;
import at.jtphysio.ai.Pseudonymizer;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.patient.application.PatientDtos.Communication;
import at.jtphysio.patient.domain.CommunicationStatus;
import at.jtphysio.patient.domain.Documentation;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.patient.domain.DocumentStatus;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientCommunication;
import at.jtphysio.patient.domain.PatientCommunicationRepository;
import at.jtphysio.patient.domain.PatientRepository;

@Service
public class PatientCommunicationService {

    private static final String COMMUNICATION_PROMPT =
        "Fasse den folgenden fachlichen Dokumentationsinhalt zu einer kurzen, "
        + "verstaendlichen und freundlichen Patienteninformation in deutscher Sprache zusammen. "
        + "Keine Diagnosen, keine Fachbegriffe ohne Erklaerung, kein medizinischer Rat ueber das "
        + "Dokumentierte hinaus.";

    private final PatientCommunicationRepository communicationRepository;
    private final DocumentationRepository documentationRepository;
    private final PatientRepository patientRepository;
    private final AiClientFactory aiClientFactory;
    private final Pseudonymizer pseudonymizer;
    private final ApplicationEventPublisher eventPublisher;
    private final TransactionTemplate tx;

    public PatientCommunicationService(PatientCommunicationRepository communicationRepository,
                                       DocumentationRepository documentationRepository,
                                       PatientRepository patientRepository,
                                       AiClientFactory aiClientFactory,
                                       Pseudonymizer pseudonymizer,
                                       ApplicationEventPublisher eventPublisher,
                                       PlatformTransactionManager transactionManager) {
        this.communicationRepository = communicationRepository;
        this.documentationRepository = documentationRepository;
        this.patientRepository = patientRepository;
        this.aiClientFactory = aiClientFactory;
        this.pseudonymizer = pseudonymizer;
        this.eventPublisher = eventPublisher;
        this.tx = new TransactionTemplate(transactionManager);
    }

    @Transactional(readOnly = true)
    public List<Communication> list(Long organisationId, Long patientId) {
        requirePatient(organisationId, patientId);
        return communicationRepository
            .findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(organisationId, patientId)
            .stream().map(PatientDtos::communicationOf).toList();
    }

    /**
     * Erzeugt die Patienteninformation. Der externe KI-Aufruf laeuft ausserhalb einer
     * Datenbank-Transaktion; Lesen/Validieren bzw. Speichern in kurzen Transaktionen.
     */
    public Communication generate(Long organisationId, String actor, Long patientId, Long documentationId) {
        CommGenerateContext ctx = tx.execute(status -> prepare(organisationId, patientId, documentationId));
        if (ctx == null) {
            throw new IllegalStateException("Vorbereitung der Patienteninfo fehlgeschlagen");
        }

        DocumentAiClient client = effectiveClient(ctx.externalConsent());
        AiResult result;
        try {
            result = client.generate(new AiRequest(ctx.patientRef(), ctx.content(), COMMUNICATION_PROMPT));
        } catch (ResponseStatusException rse) {
            throw rse;
        } catch (RuntimeException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "KI-Anbieter derzeit nicht verfuegbar");
        }

        final AiResult aiResult = result;
        return tx.execute(status -> persist(organisationId, actor, patientId, documentationId, aiResult));
    }

    private CommGenerateContext prepare(Long organisationId, Long patientId, Long documentationId) {
        Patient patient = requirePatient(organisationId, patientId);
        Documentation documentation = documentationRepository
            .findByIdAndOrganisationIdAndPatientId(documentationId, organisationId, patientId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Dokumentation nicht gefunden"));
        if (documentation.getStatus() != DocumentStatus.APPROVED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur freigegebene Dokumentationen koennen als Patienteninformation genutzt werden");
        }
        String content = documentation.getContent() != null
            ? documentation.getContent() : documentation.getAiDraft();
        boolean externalConsent = patient.getOrganisation().isExternalAiConsent();
        String patientRef = pseudonymizer.patientReference(organisationId, patientId,
            patientName(patient), externalConsent);
        String safeContent = pseudonymizer.scrubFreeText(content, patient.getFirstName(),
            patient.getLastName(), patientRef, externalConsent);
        return new CommGenerateContext(patientRef, safeContent, externalConsent);
    }

    private Communication persist(Long organisationId, String actor, Long patientId, Long documentationId,
                                  AiResult result) {
        Patient patient = requirePatient(organisationId, patientId);
        Documentation documentation = documentationRepository
            .findByIdAndOrganisationIdAndPatientId(documentationId, organisationId, patientId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Dokumentation nicht gefunden"));

        PatientCommunication communication = communicationRepository.save(
            new PatientCommunication(patient.getOrganisation(), patient, documentation,
                "Zusammenfassung Ihrer Behandlung", result.content(),
                CommunicationStatus.DRAFT, actor));

        eventPublisher.publishEvent(new AuditEvent(organisationId, actor,
            AuditActions.COMMUNICATION_GENERATED, "COMMUNICATION", communication.getId(),
            patientId, result.model(), null,
            "Patienteninformation als Entwurf erstellt"));
        return PatientDtos.communicationOf(communication);
    }

    @Transactional
    public Communication approve(Long organisationId, String actor, Long patientId, Long communicationId,
                                 String subject, String body) {
        PatientCommunication communication = requireCommunication(organisationId, patientId, communicationId);
        String effectiveSubject = subject == null || subject.isBlank()
            ? communication.getSubject() : subject;
        String effectiveBody = body == null || body.isBlank() ? communication.getBody() : body;

        int updated = communicationRepository.transitionToApproved(communicationId, organisationId, patientId,
            CommunicationStatus.DRAFT, CommunicationStatus.APPROVED, effectiveSubject, effectiveBody);
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur Entwuerfe koennen freigegeben werden");
        }
        return PatientDtos.communicationOf(requireCommunication(organisationId, patientId, communicationId));
    }

    @Transactional
    public Communication send(Long organisationId, String actor, Long patientId, Long communicationId) {
        requireCommunication(organisationId, patientId, communicationId);
        LocalDateTime now = LocalDateTime.now();
        int updated = communicationRepository.transitionToSent(communicationId, organisationId, patientId,
            CommunicationStatus.APPROVED, CommunicationStatus.SENT, actor, now, now);
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur freigegebene Patienteninformationen koennen versendet werden");
        }

        eventPublisher.publishEvent(new AuditEvent(organisationId, actor,
            AuditActions.COMMUNICATION_SENT, "COMMUNICATION", communicationId, patientId,
            null, null,
            "Patienteninformation versendet (Delivery: MOCK)"));
        return PatientDtos.communicationOf(requireCommunication(organisationId, patientId, communicationId));
    }

    private DocumentAiClient effectiveClient(boolean externalConsent) {
        DocumentAiClient current = aiClientFactory.current();
        boolean external = !"mock".equals(current.name());
        if (external && !externalConsent) {
            // Konsistent mit DocumentationService: kein stiller Downgrade auf
            // Mock (der Nutzer saehe Mock-Output obwohl ein externes Modell
            // gewaehlt war), sondern explizites 403.
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                "Mandant hat die Verarbeitung durch externe KI-Provider nicht freigegeben");
        }
        return current;
    }

    private PatientCommunication requireCommunication(Long organisationId, Long patientId, Long communicationId) {
        return communicationRepository.findById(communicationId)
            .filter(c -> c.getOrganisation().getId().equals(organisationId))
            .filter(c -> c.getPatient().getId().equals(patientId))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Patienteninformation nicht gefunden"));
    }

    private Patient requirePatient(Long organisationId, Long patientId) {
        return patientRepository.findByIdAndOrganisationId(patientId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
    }

    private String patientName(Patient patient) {
        return patient.getFirstName() + " " + patient.getLastName();
    }

    private record CommGenerateContext(String patientRef, String content, boolean externalConsent) {
    }
}
