package at.jtphysio.patient.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.common.api.PageResponse;
import at.jtphysio.patient.application.PatientDtos.PatientDetail;
import at.jtphysio.patient.application.PatientPurgeService;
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
    private final PatientPurgeService patientPurgeService;
    private final SecurityService securityService;

    public PatientController(PatientQueryService patientQueryService,
                             PatientService patientService,
                             PatientPurgeService patientPurgeService,
                             SecurityService securityService) {
        this.patientQueryService = patientQueryService;
        this.patientService = patientService;
        this.patientPurgeService = patientPurgeService;
        this.securityService = securityService;
    }

    /**
     * Listen-Variante (Kompatibilitaet) oder paginierte Variante mit
     * serverseitiger Namenssuche ({@code q} ueber Vor-/Nachname). Sobald
     * {@code page}, {@code size} oder {@code q} gesetzt ist, wird ein
     * {@link PageResponse}-Envelope zurueckgegeben.
     */
    @GetMapping
    public Object listOrPage(@RequestParam(required = false) Integer page,
                             @RequestParam(required = false) Integer size,
                             @RequestParam(required = false) String q) {
        Long organisationId = securityService.organisationId();
        if (page != null || size != null || q != null) {
            return patientQueryService.patientsPage(organisationId, page, size, q);
        }
        return patientQueryService.patients(organisationId);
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

    @PostMapping("/{patientId}/purge-data")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN')")
    public void purgePatient(@PathVariable Long patientId) {
        patientPurgeService.purge(securityService.organisationId(), securityService.username(), patientId);
    }

    @DeleteMapping("/{patientId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN')")
    public void deletePatient(@PathVariable Long patientId) {
        patientPurgeService.purge(securityService.organisationId(), securityService.username(), patientId);
    }

    @DeleteMapping("/{patientId}/purge")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN')")
    public void purgePatientHard(@PathVariable Long patientId) {
        patientPurgeService.purge(securityService.organisationId(), securityService.username(), patientId);
    }

    @PostMapping("/import/csv")
    @PreAuthorize("hasAnyRole('THERAPIST','ADMIN')")
    public ImportResult importCsv(@RequestBody String csv) {
        if (csv == null || csv.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "CSV darf nicht leer sein");
        }
        if (csv.length() > 100_000) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "CSV ist zu gross (max. 100 KB)");
        }
        String actor = securityService.username();
        List<String> errors = new java.util.ArrayList<>();
        int created = 0;
        String[] lines = csv.split("\\r?\\n");
        if (lines.length > 1000) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                "CSV enthaelt zu viele Zeilen (max. 1000)");
        }
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].trim();
            if (line.isEmpty()) {
                continue;
            }
            String[] parts = line.split("[;,]");
            if (parts.length < 2 || parts[0].isBlank() || parts[1].isBlank()
                    || parts[0].trim().length() > 100 || parts[1].trim().length() > 100) {
                errors.add("Zeile " + (i + 1) + ": erwartet Format 'Vorname,Nachname' (je max. 100 Zeichen)");
                continue;
            }
            patientService.create(securityService.organisationId(), actor,
                parts[0].trim(), parts[1].trim());
            created++;
        }
        return new ImportResult(created, errors);
    }

    public record PatientCreateRequest(
        @NotBlank(message = "Vorname darf nicht leer sein")
        @Size(max = 100, message = "Vorname zu lang")
        String firstName,
        @NotBlank(message = "Nachname darf nicht leer sein")
        @Size(max = 100, message = "Nachname zu lang")
        String lastName) {
    }

    public record ImportResult(int created, List<String> errors) {
    }
}
