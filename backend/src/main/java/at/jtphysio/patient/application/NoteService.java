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
        return create(organisationId, author, patientId, body, null);
    }

    @Transactional
    public Note create(Long organisationId, String author, Long patientId, String body, String key) {
        if (key != null && !key.matches("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ungültiger Idempotenz-Schlüssel");
        }
        // Serialize the lookup and insert in one DB transaction, also across server instances.
        Patient patient = patientRepository.lockForNote(patientId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
        if (key != null) {
            var previous = noteRepository.findByOrganisationIdAndPatientIdAndAuthorAndRequestKey(
                organisationId, patientId, author, key);
            if (previous.isPresent()) {
                if (!previous.get().getBody().equals(body)) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Schlüssel bereits für anderen Notiztext verwendet");
                }
                return PatientDtos.noteOf(previous.get());
            }
        }
        PatientNote note = new PatientNote(patient.getOrganisation(), patient, body, author);
        note.setRequestKey(key);
        return PatientDtos.noteOf(noteRepository.save(note));
    }

    private Patient requirePatient(Long organisationId, Long patientId) {
        return patientRepository.findByIdAndOrganisationId(patientId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
    }
}
