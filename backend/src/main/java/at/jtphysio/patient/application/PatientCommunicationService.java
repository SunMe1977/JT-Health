package at.jtphysio.patient.application;

import java.util.List;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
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

    public PatientCommunicationService(PatientCommunicationRepository communicationRepository,
                                       DocumentationRepository documentationRepository,
                                       PatientRepository patientRepository,
                                       AiClientFactory aiClientFactory,
                                       Pseudonymizer pseudonymizer,
                                       ApplicationEventPublisher eventPublisher) {
        this.communicationRepository = communicationRepository;
        this.documentationRepository = documentationRepository;
        this.patientRepository = patientRepository;
        this.aiClientFactory = aiClientFactory;
        this.pseudonymizer = pseudonymizer;
        this.eventPublisher = eventPublisher;
    }

    @Transactional(readOnly = true)
    public List<Communication> list(Long organisationId, Long patientId) {
        requirePatient(organisationId, patientId);
        return communicationRepository
            .findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(organisationId, patientId)
            .stream().map(PatientDtos::communicationOf).toList();
    }

    @Transactional
    public Communication generate(Long organisationId, String actor, Long patientId, Long documentationId) {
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

        DocumentAiClient client = effectiveClient(patient);
        String patientRef = pseudonymizer.patientReference(patientName(patient),
            patient.getOrganisation().isExternalAiConsent());
        AiResult result;
        try {
            result = client.generate(new AiRequest(patientRef, content, COMMUNICATION_PROMPT));
        } catch (RuntimeException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "KI-Anbieter derzeit nicht verfuegbar");
        }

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
        if (communication.getStatus() != CommunicationStatus.DRAFT) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur Entwuerfe koennen freigegeben werden");
        }
        communication.setSubject(subject == null || subject.isBlank()
            ? communication.getSubject() : subject);
        communication.setBody(body == null || body.isBlank() ? communication.getBody() : body);
        communication.setStatus(CommunicationStatus.APPROVED);
        communicationRepository.save(communication);
        return PatientDtos.communicationOf(communication);
    }

    @Transactional
    public Communication send(Long organisationId, String actor, Long patientId, Long communicationId) {
        PatientCommunication communication = requireCommunication(organisationId, patientId, communicationId);
        if (communication.getStatus() != CommunicationStatus.APPROVED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur freigegebene Patienteninformationen koennen versendet werden");
        }
        communication.markSent(actor);
        communicationRepository.save(communication);

        eventPublisher.publishEvent(new AuditEvent(organisationId, actor,
            AuditActions.COMMUNICATION_SENT, "COMMUNICATION", communication.getId(), patientId,
            null, null,
            "Patienteninformation versendet (Delivery: MOCK)"));
        return PatientDtos.communicationOf(communication);
    }

    private DocumentAiClient effectiveClient(Patient patient) {
        DocumentAiClient current = aiClientFactory.current();
        boolean external = !"mock".equals(current.name());
        if (external && !patient.getOrganisation().isExternalAiConsent()) {
            return aiClientFactory.byName("mock");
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
}
