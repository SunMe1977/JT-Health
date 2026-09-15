package at.jtphysio.patient.application;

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
        Organisation organisation = organisationRepository.findById(organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organisation nicht gefunden"));
        Patient patient = patientRepository.save(new Patient(organisation, firstName, lastName));
        // Audit-Detail bewusst ohne Klarnamen: Identitaet steht strukturiert in
        // patient_id; Freitext-Namen wuerden Gesundheits-/Audit-Daten vermischen
        // und die Loeschkette (Purge) unterlaufen.
        eventPublisher.publishEvent(new AuditEvent(
            organisationId, actor, AuditActions.PATIENT_CREATED, "PATIENT", patient.getId(),
            patient.getId(), null, null, "Patient angelegt (patientId=" + patient.getId() + ")"));
        return PatientSummary.from(patient);
    }
}
