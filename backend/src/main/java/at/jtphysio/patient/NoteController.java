package at.jtphysio.patient;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.patient.PatientDtos.Note;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients/{patientId}/notes")
public class NoteController {

    private final PatientRepository patientRepository;
    private final PatientNoteRepository noteRepository;
    private final SecurityService securityService;

    public NoteController(PatientRepository patientRepository,
                          PatientNoteRepository noteRepository,
                          SecurityService securityService) {
        this.patientRepository = patientRepository;
        this.noteRepository = noteRepository;
        this.securityService = securityService;
    }

    @GetMapping
    public List<Note> list(@PathVariable Long patientId) {
        Long orgId = securityService.organisationId();
        requirePatient(orgId, patientId);
        return noteRepository.findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(orgId, patientId)
            .stream().map(PatientDtos::noteOf).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN')")
    public Note create(@PathVariable Long patientId, @RequestBody NoteRequest request) {
        Long orgId = securityService.organisationId();
        Patient patient = requirePatient(orgId, patientId);
        PatientNote note = new PatientNote(patient.getOrganisation(), patient,
            request.body(), securityService.username());
        return PatientDtos.noteOf(noteRepository.save(note));
    }

    private Patient requirePatient(Long orgId, Long patientId) {
        return patientRepository.findByIdAndOrganisationId(patientId, orgId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
    }

    public record NoteRequest(String body) {
    }
}
