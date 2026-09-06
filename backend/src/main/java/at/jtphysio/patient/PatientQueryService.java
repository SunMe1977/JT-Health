package at.jtphysio.patient;

import java.util.List;

import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.PromptVersionRepository;
import at.jtphysio.patient.PatientDtos.Appointment;
import at.jtphysio.patient.PatientDtos.Document;
import at.jtphysio.patient.PatientDtos.Note;
import at.jtphysio.patient.PatientDtos.PatientDetail;

@Service
public class PatientQueryService {

    private final PatientRepository patientRepository;
    private final AppointmentRepository appointmentRepository;
    private final PatientNoteRepository noteRepository;
    private final DocumentationRepository documentationRepository;
    private final PromptVersionRepository promptVersionRepository;

    public PatientQueryService(PatientRepository patientRepository,
                               AppointmentRepository appointmentRepository,
                               PatientNoteRepository noteRepository,
                               DocumentationRepository documentationRepository,
                               PromptVersionRepository promptVersionRepository) {
        this.patientRepository = patientRepository;
        this.appointmentRepository = appointmentRepository;
        this.noteRepository = noteRepository;
        this.documentationRepository = documentationRepository;
        this.promptVersionRepository = promptVersionRepository;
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
        List<Appointment> appointments = appointmentRepository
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

    private String promptLabel(Long promptVersionId) {
        if (promptVersionId == null) {
            return "";
        }
        return promptVersionRepository.findById(promptVersionId)
            .map(version -> version.label())
            .orElse("");
    }

    @Transactional(readOnly = true)
    public Patient requirePatient(Long organisationId, Long patientId) {
        return patientRepository.findByIdAndOrganisationId(patientId, organisationId)
            .orElseThrow(this::notFound);
    }

    private ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden");
    }
}
