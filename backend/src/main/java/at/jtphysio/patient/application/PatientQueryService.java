package at.jtphysio.patient.application;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.api.PromptCatalog;
import at.jtphysio.common.api.PageResponse;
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
        // Kompatibilitaets-Liste: gedeckelt, damit kein unbegrenzter Full-Table-Scan
        // in der Demo entsteht. Paginiert abfragen fuer grosse Bestaende.
        return patientRepository.findAllWithOrganisation(organisationId, Sort.by("lastName", "firstName"))
            .stream()
            .limit(200)
            .map(PatientSummary::from)
            .toList();
    }

    @Transactional(readOnly = true)
    public PageResponse<PatientSummary> patientsPage(Long organisationId, Integer page, Integer size,
                                                     String q) {
        int pageNo = page == null || page < 0 ? 0 : page;
        int pageSize = size == null || size <= 0 ? 24 : Math.min(size, 200);
        String needle = q == null ? "" : q.trim().toLowerCase();
        var ids = patientRepository.findIdsPage(organisationId, needle,
            PageRequest.of(pageNo, pageSize, Sort.by("lastName", "firstName", "id")));
        if (ids.isEmpty()) {
            return new PageResponse<>(List.of(), ids.getNumber(), ids.getSize(),
                ids.getTotalElements(), ids.getTotalPages());
        }
        // Reihenfolge der ID-Seite beibehalten (IN-Abfrage ist unsortiert).
        Map<Long, Patient> byId = patientRepository.findWithOrganisationByIds(ids.getContent())
            .stream().collect(Collectors.toMap(Patient::getId, Function.identity()));
        List<PatientSummary> content = ids.getContent().stream()
            .map(byId::get)
            .filter(p -> p != null)
            .map(PatientSummary::from)
            .toList();
        var pageResult = new PageImpl<>(content, ids.getPageable(), ids.getTotalElements());
        return PageResponse.of(pageResult, Function.identity());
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
            .map(d -> PatientDtos.documentOf(d, patientName,
                promptLabel(organisationId, d.getPromptVersionId())))
            .toList();
        return new PatientDetail(patient.getId(), patient.getFirstName(), patient.getLastName(),
            patient.getOrganisation().getName(), patient.getStreet(), patient.getZipCode(),
            patient.getCity(), patient.getCountry(), patient.getPhone(), patient.getEmail(),
            patient.getBirthDate(), patient.getEmergencyContactName(), patient.getEmergencyContactPhone(),
            appointments, notes, documents, patient.getContactVersion());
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

    public String promptLabel(Long organisationId, Long promptVersionId) {
        return promptCatalog.findById(organisationId, promptVersionId).map(info -> info.label()).orElse("");
    }

    private ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden");
    }
}
