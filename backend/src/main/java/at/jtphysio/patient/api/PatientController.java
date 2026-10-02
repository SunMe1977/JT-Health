package at.jtphysio.patient.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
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
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PastOrPresent;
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
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ)")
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
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_CREATE)")
    public PatientSummary createPatient(@Valid @RequestBody PatientCreateRequest request) {
        return patientService.create(securityService.organisationId(), securityService.username(),
            request.firstName(), request.lastName(), ContactFields.contactOf(request.contact()));
    }

    @GetMapping("/{patientId}")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ)")
    public PatientDetail getPatient(@PathVariable Long patientId) {
        return patientQueryService.detail(securityService.organisationId(), patientId);
    }

    @PatchMapping("/{patientId}")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_UPDATE)")
    public PatientSummary updatePatient(@PathVariable Long patientId,
                                        @Valid @RequestBody PatientUpdateRequest request) {
        return patientService.updateContact(securityService.organisationId(), securityService.username(),
            patientId, ContactFields.contactOf(request.contact()), request.expectedVersion());
    }

    @PostMapping("/{patientId}/purge-data")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_ARCHIVE)")
    public void purgePatient(@PathVariable Long patientId) {
        patientPurgeService.purge(securityService.organisationId(), securityService.username(), patientId);
    }

    @DeleteMapping("/{patientId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_ARCHIVE)")
    public void deletePatient(@PathVariable Long patientId) {
        patientPurgeService.purge(securityService.organisationId(), securityService.username(), patientId);
    }

    @DeleteMapping("/{patientId}/purge")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_ARCHIVE)")
    public void purgePatientHard(@PathVariable Long patientId) {
        patientPurgeService.purge(securityService.organisationId(), securityService.username(), patientId);
    }

    @PostMapping("/import/csv")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_CREATE)")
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
            // Format: Vorname,Nachname[,Strasse,PLZ,Ort,Telefon,Email]
            String[] parts = line.split("[;,]", -1);
            if (parts.length < 2 || parts[0].isBlank() || parts[1].isBlank()
                    || parts[0].trim().length() > 100 || parts[1].trim().length() > 100) {
                errors.add("Zeile " + (i + 1) + ": erwartet Format 'Vorname,Nachname[,Strasse,PLZ,Ort,Telefon,Email]' (je max. 100 Zeichen)");
                continue;
            }
            at.jtphysio.patient.application.PatientService.ContactData contact = null;
            if (parts.length > 2) {
                String street = emptyToNull(parts[2]);
                String zip = parts.length > 3 ? emptyToNull(parts[3]) : null;
                String city = parts.length > 4 ? emptyToNull(parts[4]) : null;
                String phone = parts.length > 5 ? emptyToNull(parts[5]) : null;
                String email = parts.length > 6 ? emptyToNull(parts[6]) : null;
                if (street != null && street.length() > 200
                        || zip != null && zip.length() > 20
                        || city != null && city.length() > 100
                        || phone != null && phone.length() > 50
                        || email != null && (email.length() > 200 || !email.contains("@"))) {
                    errors.add("Zeile " + (i + 1) + ": Kontaktfelder ungueltig (Laengen/E-Mail pruefen)");
                    continue;
                }
                if (isFormula(street) || isFormula(zip) || isFormula(city)
                        || isFormula(phone) || isFormula(email)) {
                    errors.add("Zeile " + (i + 1) + ": Kontaktfelder duerfen nicht mit =,+,-,@ beginnen");
                    continue;
                }
                contact = new at.jtphysio.patient.application.PatientService.ContactData(
                    street, zip, city, null, phone, email, null, null, null);
            }
            patientService.create(securityService.organisationId(), actor,
                parts[0].trim(), parts[1].trim(), contact);
            created++;
        }
        return new ImportResult(created, errors);
    }

    private static String emptyToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static boolean isFormula(String value) {
        if (value == null || value.isEmpty()) {
            return false;
        }
        char first = value.charAt(0);
        return first == '=' || first == '+' || first == '-' || first == '@';
    }

    public record PatientCreateRequest(
        @NotBlank(message = "Vorname darf nicht leer sein")
        @Size(max = 100, message = "Vorname zu lang")
        String firstName,
        @NotBlank(message = "Nachname darf nicht leer sein")
        @Size(max = 100, message = "Nachname zu lang")
        String lastName,
        @Valid
        ContactFields contact) {
    }

    public record PatientUpdateRequest(
        @jakarta.validation.constraints.NotNull
        @jakarta.validation.constraints.PositiveOrZero Long expectedVersion,
        @Valid
        ContactFields contact) {
    }

    /**
     * Optionale Kontakt-/Adressdaten (alle Felder nullable).
     * Leere Strings werden als NULL gespeichert.
     */
    public record ContactFields(
        @Size(max = 200, message = "Strasse zu lang")
        String street,
        @Size(max = 20, message = "PLZ zu lang")
        String zipCode,
        @Size(max = 100, message = "Ort zu lang")
        String city,
        @Size(max = 100, message = "Land zu lang")
        String country,
        @Size(max = 50, message = "Telefonnummer zu lang")
        String phone,
        @Email(message = "E-Mail-Adresse ungueltig")
        @Size(max = 200, message = "E-Mail-Adresse zu lang")
        String email,
        @PastOrPresent(message = "Geburtsdatum darf nicht in der Zukunft liegen")
        java.time.LocalDate birthDate,
        @Size(max = 200, message = "Notfallkontakt zu lang")
        String emergencyContactName,
        @Size(max = 50, message = "Notfall-Telefonnummer zu lang")
        String emergencyContactPhone) {

        PatientService.ContactData contact() {
            return new PatientService.ContactData(street, zipCode, city, country, phone, email,
                birthDate, emergencyContactName, emergencyContactPhone);
        }

        static PatientService.ContactData contactOf(ContactFields fields) {
            return fields == null ? null : fields.contact();
        }
    }

    public record ImportResult(int created, List<String> errors) {
    }
}
