package at.jtphysio.patient;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.patient.PatientDtos.Appointment;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients/{patientId}/appointments")
public class AppointmentController {

    private final PatientRepository patientRepository;
    private final AppointmentRepository appointmentRepository;
    private final SecurityService securityService;

    public AppointmentController(PatientRepository patientRepository,
                                 AppointmentRepository appointmentRepository,
                                 SecurityService securityService) {
        this.patientRepository = patientRepository;
        this.appointmentRepository = appointmentRepository;
        this.securityService = securityService;
    }

    @GetMapping
    public List<Appointment> list(@PathVariable Long patientId) {
        Long orgId = securityService.organisationId();
        requirePatient(orgId, patientId);
        return appointmentRepository.findByOrganisationIdAndPatientIdOrderByOccursAt(orgId, patientId)
            .stream().map(PatientDtos::appointmentOf).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Appointment create(@PathVariable Long patientId, @RequestBody AppointmentRequest request) {
        Long orgId = securityService.organisationId();
        Patient patient = requirePatient(orgId, patientId);
        at.jtphysio.patient.Appointment appointment = new at.jtphysio.patient.Appointment(
            patient.getOrganisation(), patient, request.occursAt(), request.reason(),
            securityService.username());
        return PatientDtos.appointmentOf(appointmentRepository.save(appointment));
    }

    private Patient requirePatient(Long orgId, Long patientId) {
        return patientRepository.findByIdAndOrganisationId(patientId, orgId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
    }

    public record AppointmentRequest(LocalDateTime occursAt, String reason) {
    }
}
