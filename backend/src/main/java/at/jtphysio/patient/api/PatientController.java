package at.jtphysio.patient.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.patient.application.PatientDtos.PatientDetail;
import at.jtphysio.patient.application.PatientQueryService;
import at.jtphysio.patient.application.PatientService;
import at.jtphysio.patient.application.PatientSummary;
import at.jtphysio.security.SecurityService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/patients")
public class PatientController {

    private final PatientQueryService patientQueryService;
    private final PatientService patientService;
    private final SecurityService securityService;

    public PatientController(PatientQueryService patientQueryService,
                             PatientService patientService,
                             SecurityService securityService) {
        this.patientQueryService = patientQueryService;
        this.patientService = patientService;
        this.securityService = securityService;
    }

    @GetMapping
    public List<PatientSummary> listPatients() {
        return patientQueryService.patients(securityService.organisationId());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PatientSummary createPatient(@Valid @RequestBody PatientCreateRequest request) {
        return patientService.create(securityService.organisationId(), securityService.username(),
            request.firstName(), request.lastName());
    }

    @GetMapping("/{patientId}")
    public PatientDetail getPatient(@PathVariable Long patientId) {
        return patientQueryService.detail(securityService.organisationId(), patientId);
    }

    public record PatientCreateRequest(
        @NotBlank(message = "Vorname darf nicht leer sein")
        @Size(max = 100, message = "Vorname zu lang")
        String firstName,
        @NotBlank(message = "Nachname darf nicht leer sein")
        @Size(max = 100, message = "Nachname zu lang")
        String lastName) {
    }
}
