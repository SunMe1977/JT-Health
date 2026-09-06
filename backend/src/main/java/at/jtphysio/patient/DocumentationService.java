package at.jtphysio.patient;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.PromptVersion;
import at.jtphysio.admin.PromptVersionRepository;
import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.AiRequest;
import at.jtphysio.ai.AiResult;
import at.jtphysio.audit.AuditLogEntry;
import at.jtphysio.audit.AuditLogRepository;
import at.jtphysio.patient.PatientDtos.Document;

@Service
public class DocumentationService {

    private final DocumentationRepository documentationRepository;
    private final PatientRepository patientRepository;
    private final PromptVersionRepository promptVersionRepository;
    private final AiClientFactory aiClientFactory;
    private final AuditLogRepository auditLogRepository;

    public DocumentationService(DocumentationRepository documentationRepository,
                                PatientRepository patientRepository,
                                PromptVersionRepository promptVersionRepository,
                                AiClientFactory aiClientFactory,
                                AuditLogRepository auditLogRepository) {
        this.documentationRepository = documentationRepository;
        this.patientRepository = patientRepository;
        this.promptVersionRepository = promptVersionRepository;
        this.aiClientFactory = aiClientFactory;
        this.auditLogRepository = auditLogRepository;
    }

    @Transactional
    public Document generate(Long organisationId, String actor, Long patientId, String sourceNotes) {
        Patient patient = requirePatient(organisationId, patientId);
        PromptVersion prompt = promptVersionRepository.findTopByActiveTrueOrderByIdDesc()
            .orElseThrow(() -> new IllegalStateException("Keine aktive Prompt-Version vorhanden"));

        AiResult aiResult;
        try {
            aiResult = aiClientFactory.current().generate(new AiRequest(
                patientName(patient), sourceNotes, prompt.getContent()));
        } catch (RuntimeException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "KI-Anbieter nicht verfuegbar: " + e.getMessage(), e);
        }

        Documentation documentation = new Documentation(patient.getOrganisation(), patient, sourceNotes,
            aiResult.content(), DocumentStatus.DRAFT, aiResult.provider(), aiResult.model(),
            prompt.getId(), actor);
        Documentation saved = documentationRepository.save(documentation);

        auditLogRepository.save(new AuditLogEntry(
            patient.getOrganisation(), patient, actor, "GENERATE", aiResult.model(), prompt.label(),
            saved.getId(), "AI-Entwurf generiert fuer " + patientName(patient)));

        return toDocument(saved, patient);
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

        auditLogRepository.save(new AuditLogEntry(
            patient.getOrganisation(), patient, actor, "APPROVE", documentation.getAiModel(),
            promptLabel(documentation.getPromptVersionId()), documentation.getId(),
            "Dokumentation freigegeben fuer " + patientName(patient)));
        return toDocument(documentation, patient);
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

        auditLogRepository.save(new AuditLogEntry(
            patient.getOrganisation(), patient, actor, "REJECT", documentation.getAiModel(),
            promptLabel(documentation.getPromptVersionId()), documentation.getId(),
            "Dokumentation abgelehnt fuer " + patientName(patient)));
        return toDocument(documentation, patient);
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
        if (promptVersionId == null) {
            return "";
        }
        return promptVersionRepository.findById(promptVersionId).map(PromptVersion::label).orElse("");
    }

    private Document toDocument(Documentation documentation, Patient patient) {
        return PatientDtos.documentOf(documentation, patientName(patient),
            promptLabel(documentation.getPromptVersionId()));
    }
}
