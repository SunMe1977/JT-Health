package at.jtphysio.patient.api;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.patient.application.PatientDtos.PatientDetail;
import at.jtphysio.patient.application.PatientQueryService;
import at.jtphysio.patient.application.PatientSummary;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/patients")
public class PatientController {

    private final PatientQueryService patientQueryService;
    private final SecurityService securityService;

    public PatientController(PatientQueryService patientQueryService, SecurityService securityService) {
        this.patientQueryService = patientQueryService;
        this.securityService = securityService;
    }

    @GetMapping
    public List<PatientSummary> listPatients() {
        return patientQueryService.patients(securityService.organisationId());
    }

    @GetMapping("/{patientId}")
    public PatientDetail getPatient(@PathVariable Long patientId) {
        return patientQueryService.detail(securityService.organisationId(), patientId);
    }
}
