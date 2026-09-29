package at.jtphysio.user;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.common.events.OrganisationProvisionedEvent;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;

/**
 * Erstellt beim ersten Start (leere Benutzer-Tabelle, z. B. Produktion ohne
 * Demo-Seeds) Organisation und initialen Admin. Das Passwort kommt aus
 * BOOTSTRAP_ADMIN_PASSWORD (Pflicht, min. 8 Zeichen) und steht danach nur
 * als BCrypt-Hash in der DB.
 */
@Component
public class AdminBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminBootstrap.class);

    private final AppUserRepository appUserRepository;
    private final OrganisationRepository organisationRepository;
    private final PasswordEncoder passwordEncoder;
    private final ApplicationEventPublisher eventPublisher;
    private final String orgName;
    private final String adminUsername;
    private final String adminDisplayName;
    private final String adminPassword;

    public AdminBootstrap(AppUserRepository appUserRepository,
                          OrganisationRepository organisationRepository,
                          PasswordEncoder passwordEncoder,
                          ApplicationEventPublisher eventPublisher,
                          @Value("${bootstrap.org-name:JT Health}") String orgName,
                          @Value("${bootstrap.admin-username:admin}") String adminUsername,
                          @Value("${bootstrap.admin-display-name:Administrator}") String adminDisplayName,
                          @Value("${bootstrap.admin-password:}") String adminPassword) {
        this.appUserRepository = appUserRepository;
        this.organisationRepository = organisationRepository;
        this.passwordEncoder = passwordEncoder;
        this.eventPublisher = eventPublisher;
        this.orgName = orgName;
        this.adminUsername = adminUsername;
        this.adminDisplayName = adminDisplayName;
        this.adminPassword = adminPassword;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (appUserRepository.count() > 0) {
            return;
        }
        if (adminPassword == null || adminPassword.isBlank()) {
            log.warn("Keine Benutzer vorhanden und BOOTSTRAP_ADMIN_PASSWORD nicht gesetzt - "
                + "es wird kein Admin angelegt. Anmeldung unmoeglich, bis ein Benutzer existiert.");
            return;
        }
        if (adminPassword.length() < UserManagementService.PASSWORD_MIN_LENGTH) {
            throw new IllegalStateException("BOOTSTRAP_ADMIN_PASSWORD muss mindestens "
                + UserManagementService.PASSWORD_MIN_LENGTH + " Zeichen haben");
        }
        Organisation organisation = organisationRepository.save(new Organisation(orgName.trim()));
        AppUser admin = new AppUser(organisation, adminUsername.trim(),
            passwordEncoder.encode(adminPassword), adminDisplayName.trim(), AppUserRole.ADMIN);
        AppUser saved = appUserRepository.save(admin);
        eventPublisher.publishEvent(new AuditEvent(organisation.getId(), "system",
            AuditActions.USER_CREATED, "USER", saved.getId(), null, null, null,
            "Initialer Admin angelegt: " + saved.getUsername()));
        // Mandanteneigene Grundausstattung (Default-Prompt, Testfaelle) bereitstellen.
        eventPublisher.publishEvent(new OrganisationProvisionedEvent(organisation.getId()));
        log.info("Initialer Admin '{}' fuer Organisation '{}' angelegt.", saved.getUsername(), orgName);
    }
}
