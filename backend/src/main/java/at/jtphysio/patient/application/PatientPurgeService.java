package at.jtphysio.patient.application;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.patient.domain.AppointmentRepository;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientCommunicationRepository;
import at.jtphysio.patient.domain.PatientNoteRepository;
import at.jtphysio.patient.domain.PatientRepository;

@Service
public class PatientPurgeService {

    private final PatientRepository patientRepository;
    private final AppointmentRepository appointmentRepository;
    private final PatientNoteRepository noteRepository;
    private final DocumentationRepository documentationRepository;
    private final PatientCommunicationRepository communicationRepository;
    private final ApplicationEventPublisher eventPublisher;

    public PatientPurgeService(PatientRepository patientRepository,
                               AppointmentRepository appointmentRepository,
                               PatientNoteRepository noteRepository,
                               DocumentationRepository documentationRepository,
                               PatientCommunicationRepository communicationRepository,
                               ApplicationEventPublisher eventPublisher) {
        this.patientRepository = patientRepository;
        this.appointmentRepository = appointmentRepository;
        this.noteRepository = noteRepository;
        this.documentationRepository = documentationRepository;
        this.communicationRepository = communicationRepository;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public void purge(Long organisationId, String actor, Long patientId) {
        Patient patient = patientRepository.findByIdAndOrganisationId(patientId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));

        // Reihenfolge beachten: patient_communication.documentation_id verweist auf
        // documentation(id) ohne ON DELETE CASCADE — Kommunikationen daher ZUERST
        // loeschen, sonst verletzt der Purge die FK-Pruefung sobald Kommunikationen
        // existieren.
        appointmentRepository.deleteByOrganisationIdAndPatientId(organisationId, patientId);
        noteRepository.deleteByOrganisationIdAndPatientId(organisationId, patientId);
        communicationRepository.deleteByOrganisationIdAndPatientId(organisationId, patientId);
        documentationRepository.deleteByOrganisationIdAndPatientId(organisationId, patientId);

        eventPublisher.publishEvent(new AuditEvent(
            organisationId, actor, AuditActions.PATIENT_PURGE, "PATIENT", patientId, null,
            null, null, "Patientendaten-Loeschung ausgeloest"));

        patientRepository.delete(patient);
    }
}
