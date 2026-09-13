package at.jtphysio.patient;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.patient.application.PatientPurgeService;
import at.jtphysio.patient.domain.AppointmentRepository;
import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientCommunicationRepository;
import at.jtphysio.patient.domain.PatientNoteRepository;
import at.jtphysio.patient.domain.PatientRepository;

class PatientPurgeServiceTest {

    @Test
    void purgeDeletesAllPatientDataPublishesAuditAndDeletesPatient() {
        PatientRepository patients = mock(PatientRepository.class);
        AppointmentRepository appointments = mock(AppointmentRepository.class);
        PatientNoteRepository notes = mock(PatientNoteRepository.class);
        DocumentationRepository documents = mock(DocumentationRepository.class);
        PatientCommunicationRepository communications = mock(PatientCommunicationRepository.class);
        ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
        Patient patient = mock(Patient.class);
        when(patients.findByIdAndOrganisationId(2L, 1L)).thenReturn(Optional.of(patient));
        PatientPurgeService service = new PatientPurgeService(patients, appointments, notes, documents, communications, events);

        service.purge(1L, "admin", 2L);

        verify(appointments).deleteByOrganisationIdAndPatientId(1L, 2L);
        verify(notes).deleteByOrganisationIdAndPatientId(1L, 2L);
        verify(documents).deleteByOrganisationIdAndPatientId(1L, 2L);
        verify(communications).deleteByOrganisationIdAndPatientId(1L, 2L);
        verify(events).publishEvent(new AuditEvent(1L, "admin", "PATIENT_PURGE", "PATIENT", 2L,
            null, null, null, "Patientendaten-Loeschung ausgeloest"));
        verify(patients).delete(patient);
    }

    @Test
    void purgeRejectsUnknownPatientBeforeDeletingAnything() {
        PatientRepository patients = mock(PatientRepository.class);
        AppointmentRepository appointments = mock(AppointmentRepository.class);
        PatientNoteRepository notes = mock(PatientNoteRepository.class);
        DocumentationRepository documents = mock(DocumentationRepository.class);
        PatientCommunicationRepository communications = mock(PatientCommunicationRepository.class);
        ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
        when(patients.findByIdAndOrganisationId(2L, 1L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> new PatientPurgeService(patients, appointments, notes, documents, communications, events)
            .purge(1L, "admin", 2L))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("404 NOT_FOUND");
        verifyNoInteractions(appointments, notes, documents, communications, events);
    }
}
