package at.jtphysio.patient.application;

import java.time.LocalDate;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientRepository;

@Service
public class PatientService {

    private final PatientRepository patientRepository;
    private final OrganisationRepository organisationRepository;
    private final ApplicationEventPublisher eventPublisher;

    public PatientService(PatientRepository patientRepository,
                          OrganisationRepository organisationRepository,
                          ApplicationEventPublisher eventPublisher) {
        this.patientRepository = patientRepository;
        this.organisationRepository = organisationRepository;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public PatientSummary create(Long organisationId, String actor, String firstName, String lastName) {
        return create(organisationId, actor, firstName, lastName, null);
    }

    @Transactional
    public PatientSummary create(Long organisationId, String actor, String firstName, String lastName,
                                 ContactData contact) {
        Organisation organisation = organisationRepository.findById(organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organisation nicht gefunden"));
        Patient patient = new Patient(organisation, firstName, lastName);
        applyContact(patient, contact);
        patient = patientRepository.save(patient);
        // Audit-Detail bewusst ohne Klarnamen und ohne Kontaktdaten: Identitaet
        // steht strukturiert in patient_id; Freitext/PII wuerden Gesundheits-/
        // Audit-Daten vermischen und die Loeschkette (Purge) unterlaufen.
        eventPublisher.publishEvent(new AuditEvent(
            organisationId, actor, AuditActions.PATIENT_CREATED, "PATIENT", patient.getId(),
            patient.getId(), null, null, "Patient angelegt (patientId=" + patient.getId() + ")"));
        return PatientSummary.from(patient);
    }

    @Transactional
    public PatientSummary updateContact(Long organisationId, String actor, Long patientId,
                                       ContactData contact, long expectedVersion) {
        Patient patient = patientRepository.lockForNote(patientId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient nicht gefunden"));
        if (patient.getContactVersion() != expectedVersion)
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Stammdaten wurden zwischenzeitlich geändert. Eigene Eingaben sichern und den aktuellen Stand neu laden.");
        if (contact != null && contact.birthDate() != null && contact.birthDate().isAfter(LocalDate.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Geburtsdatum darf nicht in der Zukunft liegen");
        }
        applyContact(patient, contact);
        patient = patientRepository.save(patient);
        eventPublisher.publishEvent(new AuditEvent(
            organisationId, actor, AuditActions.PATIENT_UPDATED, "PATIENT", patient.getId(),
            patient.getId(), null, null, "Stammdaten aktualisiert (patientId=" + patient.getId() + ")"));
        return PatientSummary.from(patient);
    }

    private static void applyContact(Patient patient, ContactData contact) {
        if (contact == null) {
            return;
        }
        patient.setStreet(blankToNull(contact.street()));
        patient.setZipCode(blankToNull(contact.zipCode()));
        patient.setCity(blankToNull(contact.city()));
        patient.setCountry(blankToNull(contact.country()));
        patient.setPhone(blankToNull(contact.phone()));
        patient.setEmail(blankToNull(contact.email()));
        patient.setBirthDate(contact.birthDate());
        patient.setEmergencyContactName(blankToNull(contact.emergencyContactName()));
        patient.setEmergencyContactPhone(blankToNull(contact.emergencyContactPhone()));
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /**
     * Optionale Kontakt-/Adressdaten. Alle Felder nullable; leere Strings
     * werden als NULL gespeichert.
     */
    public record ContactData(String street, String zipCode, String city, String country,
                              String phone, String email, LocalDate birthDate,
                              String emergencyContactName, String emergencyContactPhone) {
    }
}
