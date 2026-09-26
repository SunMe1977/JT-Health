package at.jtphysio.patient.api;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;
import jakarta.validation.constraints.FutureOrPresent;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import at.jtphysio.patient.application.AppointmentService;
import at.jtphysio.patient.application.PatientDtos.AppointmentDto;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients/{patientId}/appointments")
public class AppointmentController {

    private final AppointmentService appointmentService;
    private final SecurityService securityService;

    public AppointmentController(AppointmentService appointmentService, SecurityService securityService) {
        this.appointmentService = appointmentService;
        this.securityService = securityService;
    }

    @GetMapping
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).APPOINTMENT_READ)")
    public List<AppointmentDto> list(@PathVariable Long patientId) {
        return appointmentService.list(securityService.organisationId(), patientId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).APPOINTMENT_CREATE)")
    public AppointmentDto create(@PathVariable Long patientId, @Valid @RequestBody AppointmentRequest request) {
        return appointmentService.create(securityService.organisationId(), securityService.username(),
            patientId, request.occursAt(), request.reason());
    }

    public record AppointmentRequest(
        @NotNull(message = "Terminzeitpunkt ist erforderlich")
        @FutureOrPresent(message = "Terminzeitpunkt muss in der Gegenwart oder Zukunft liegen")
        LocalDateTime occursAt,
        @Size(max = 2000, message = "Terminbegründung ist zu lang")
        String reason) {
    }
}
