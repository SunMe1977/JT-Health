package at.jtphysio.patient.application;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.patient.application.PatientDtos.AppointmentDto;
import at.jtphysio.patient.domain.Appointment;
import at.jtphysio.patient.domain.AppointmentRepository;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientRepository;

@Service
public class AppointmentService {

    private final AppointmentRepository appointmentRepository;
    private final PatientRepository patientRepository;

    public AppointmentService(AppointmentRepository appointmentRepository,
                              PatientRepository patientRepository) {
        this.appointmentRepository = appointmentRepository;
        this.patientRepository = patientRepository;
    }

    @Transactional(readOnly = true)
    public List<AppointmentDto> list(Long organisationId, Long patientId) {
        requirePatient(organisationId, patientId);
        return appointmentRepository.findByOrganisationIdAndPatientIdOrderByOccursAt(organisationId, patientId)
            .stream().map(PatientDtos::appointmentOf).toList();
    }

    @Transactional
    public AppointmentDto create(Long organisationId, String actor, Long patientId,
                                 LocalDateTime occursAt, String reason) {
        Patient patient = requirePatient(organisationId, patientId);
        if (occursAt != null && appointmentRepository
                .existsByOrganisationIdAndPatientIdAndOccursAt(organisationId, patientId, occursAt)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Doppelbuchung: Für diesen Patienten existiert bereits ein Termin zum selben Zeitpunkt");
        }
        Appointment appointment = new Appointment(patient.getOrganisation(), patient,
            occursAt, reason, actor);
        return PatientDtos.appointmentOf(appointmentRepository.save(appointment));
    }

    private Patient requirePatient(Long organisationId, Long patientId) {
        return patientRepository.findByIdAndOrganisationId(patientId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
    }
}
