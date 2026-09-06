package at.jtphysio.patient.application;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.patient.application.PatientDtos.Note;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientNote;
import at.jtphysio.patient.domain.PatientNoteRepository;
import at.jtphysio.patient.domain.PatientRepository;

@Service
public class NoteService {

    private final PatientNoteRepository noteRepository;
    private final PatientRepository patientRepository;

    public NoteService(PatientNoteRepository noteRepository, PatientRepository patientRepository) {
        this.noteRepository = noteRepository;
        this.patientRepository = patientRepository;
    }

    @Transactional(readOnly = true)
    public List<Note> list(Long organisationId, Long patientId) {
        requirePatient(organisationId, patientId);
        return noteRepository.findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(organisationId, patientId)
            .stream().map(PatientDtos::noteOf).toList();
    }

    @Transactional
    public Note create(Long organisationId, String author, Long patientId, String body) {
        Patient patient = requirePatient(organisationId, patientId);
        PatientNote note = new PatientNote(patient.getOrganisation(), patient, body, author);
        return PatientDtos.noteOf(noteRepository.save(note));
    }

    private Patient requirePatient(Long organisationId, Long patientId) {
        return patientRepository.findByIdAndOrganisationId(patientId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
    }
}
