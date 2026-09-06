package at.jtphysio.patient.application;

import java.util.List;

import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.api.PromptCatalog;
import at.jtphysio.patient.application.PatientDtos.AppointmentDto;
import at.jtphysio.patient.application.PatientDtos.Document;
import at.jtphysio.patient.application.PatientDtos.Note;
import at.jtphysio.patient.application.PatientDtos.PatientDetail;
import at.jtphysio.patient.domain.AppointmentRepository;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientNoteRepository;
import at.jtphysio.patient.domain.PatientRepository;

@Service
public class PatientQueryService {

    private final PatientRepository patientRepository;
    private final AppointmentRepository appointmentRepository;
    private final PatientNoteRepository noteRepository;
    private final DocumentationRepository documentationRepository;
    private final PromptCatalog promptCatalog;

    public PatientQueryService(PatientRepository patientRepository,
                               AppointmentRepository appointmentRepository,
                               PatientNoteRepository noteRepository,
                               DocumentationRepository documentationRepository,
                               PromptCatalog promptCatalog) {
        this.patientRepository = patientRepository;
        this.appointmentRepository = appointmentRepository;
        this.noteRepository = noteRepository;
        this.documentationRepository = documentationRepository;
        this.promptCatalog = promptCatalog;
    }

    @Transactional(readOnly = true)
    public List<PatientSummary> patients(Long organisationId) {
        return patientRepository.findAllWithOrganisation(organisationId, Sort.by("lastName", "firstName"))
            .stream()
            .map(PatientSummary::from)
            .toList();
    }

    @Transactional(readOnly = true)
    public PatientDetail detail(Long organisationId, Long patientId) {
        Patient patient = patientRepository.findByIdAndOrganisationId(patientId, organisationId)
            .orElseThrow(() -> notFound());
        List<AppointmentDto> appointments = appointmentRepository
            .findByOrganisationIdAndPatientIdOrderByOccursAt(organisationId, patientId)
            .stream().map(PatientDtos::appointmentOf).toList();
        List<Note> notes = noteRepository
            .findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(organisationId, patientId)
            .stream().map(PatientDtos::noteOf).toList();
        String patientName = patient.getFirstName() + " " + patient.getLastName();
        List<Document> documents = documentationRepository
            .findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(organisationId, patientId)
            .stream()
            .map(d -> PatientDtos.documentOf(d, patientName, promptLabel(d.getPromptVersionId())))
            .toList();
        return new PatientDetail(patient.getId(), patient.getFirstName(), patient.getLastName(),
            patient.getOrganisation().getName(), appointments, notes, documents);
    }

    @Transactional(readOnly = true)
    public Patient requirePatient(Long organisationId, Long patientId) {
        return patientRepository.findByIdAndOrganisationId(patientId, organisationId)
            .orElseThrow(this::notFound);
    }

    public String patientName(Long organisationId, Long patientId) {
        Patient patient = requirePatient(organisationId, patientId);
        return patient.getFirstName() + " " + patient.getLastName();
    }

    public String promptLabel(Long promptVersionId) {
        return promptCatalog.findById(promptVersionId).map(info -> info.label()).orElse("");
    }

    private ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden");
    }
}
