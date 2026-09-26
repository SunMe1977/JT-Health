package at.jtphysio.user;

import java.util.List;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;

/**
 * Benutzerverwaltung innerhalb eines Mandanten: Anlegen, Rolle/Status aendern,
 * Passwort zuruecksetzen (Admin) und eigenes Passwort aendern.
 * Loeschen gibt es bewusst nicht (Deaktivieren statt Loeschen, Audit-Integritaet).
 */
@Service
public class UserManagementService {

    public static final int PASSWORD_MIN_LENGTH = 8;
    public static final int PASSWORD_MAX_LENGTH = 200;

    private final AppUserRepository appUserRepository;
    private final OrganisationRepository organisationRepository;
    private final PasswordEncoder passwordEncoder;
    private final ApplicationEventPublisher eventPublisher;

    public UserManagementService(AppUserRepository appUserRepository,
                                 OrganisationRepository organisationRepository,
                                 PasswordEncoder passwordEncoder,
                                 ApplicationEventPublisher eventPublisher) {
        this.appUserRepository = appUserRepository;
        this.organisationRepository = organisationRepository;
        this.passwordEncoder = passwordEncoder;
        this.eventPublisher = eventPublisher;
    }

    @Transactional(readOnly = true)
    public List<AppUser> list(Long organisationId) {
        return appUserRepository.findByOrganisationIdOrderByUsername(organisationId);
    }

    @Transactional
    public AppUser create(Long organisationId, String actorUsername, String username,
                          String displayName, AppUserRole role, String rawPassword) {
        return create(organisationId, actorUsername, username, displayName, role, rawPassword, null);
    }

    @Transactional
    public AppUser create(Long organisationId, String actorUsername, String username,
                          String displayName, AppUserRole role, String rawPassword,
                          ContactData contact) {
        String cleanUsername = username == null ? "" : username.trim();
        if (cleanUsername.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Benutzername darf nicht leer sein");
        }
        if (displayName == null || displayName.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Anzeigename darf nicht leer sein");
        }
        if (role == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Rolle muss angegeben werden");
        }
        checkPasswordPolicy(rawPassword);
        if (appUserRepository.findByUsername(cleanUsername).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Benutzername bereits vergeben");
        }
        Organisation organisation = organisationRepository.findById(organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organisation nicht gefunden"));
        AppUser user = new AppUser(organisation, cleanUsername, passwordEncoder.encode(rawPassword),
            displayName.trim(), role);
        applyContact(user, contact);
        AppUser saved = appUserRepository.save(user);
        publish(organisationId, actorUsername, AuditActions.USER_CREATED, saved,
            "Benutzer angelegt: " + cleanUsername + " (" + role.name() + ")");
        return saved;
    }

    @Transactional
    public AppUser update(Long organisationId, String actorUsername, Long userId,
                          String displayName, AppUserRole role, Boolean enabled) {
        return update(organisationId, actorUsername, userId, displayName, role, enabled, null);
    }

    @Transactional
    public AppUser update(Long organisationId, String actorUsername, Long userId,
                          String displayName, AppUserRole role, Boolean enabled,
                          ContactData contact) {
        AppUser user = requireOrganisationUser(organisationId, userId);
        boolean self = user.getUsername().equals(actorUsername);
        AppUserRole oldRole = user.getRole();
        boolean oldEnabled = user.isEnabled();

        if (displayName != null) {
            if (displayName.isBlank()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Anzeigename darf nicht leer sein");
            }
            user.setDisplayName(displayName.trim());
        }
        if (role != null && role != user.getRole()) {
            if (self && user.getRole() == AppUserRole.ADMIN) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Eigene Admin-Rolle kann nicht entzogen werden");
            }
            if (user.getRole() == AppUserRole.ADMIN && user.isEnabled()) {
                requireOtherEnabledAdmin(organisationId, user);
            }
            user.setRole(role);
        }
        if (enabled != null && enabled != user.isEnabled()) {
            if (self && !enabled) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Eigenes Konto kann nicht deaktiviert werden");
            }
            if (!enabled && user.getRole() == AppUserRole.ADMIN) {
                requireOtherEnabledAdmin(organisationId, user);
            }
            user.setEnabled(enabled);
        }
        applyContact(user, contact);
        AppUser saved = appUserRepository.save(user);
        publish(organisationId, actorUsername, AuditActions.USER_UPDATED, saved,
            "Benutzer aktualisiert: " + saved.getUsername());
        if (role != null && role != oldRole) {
            publish(organisationId, actorUsername, AuditActions.USER_ROLE_CHANGED, saved,
                "Rolle geaendert: " + saved.getUsername() + " (" + oldRole.name() + " -> " + role.name() + ")");
        }
        if (enabled != null && enabled != oldEnabled) {
            publish(organisationId, actorUsername,
                enabled ? AuditActions.USER_ENABLED : AuditActions.USER_DISABLED, saved,
                (enabled ? "Benutzer aktiviert: " : "Benutzer deaktiviert: ") + saved.getUsername());
        }
        return saved;
    }

    @Transactional
    public void resetPassword(Long organisationId, String actorUsername, Long userId, String rawPassword) {
        AppUser user = requireOrganisationUser(organisationId, userId);
        checkPasswordPolicy(rawPassword);
        user.setPasswordHash(passwordEncoder.encode(rawPassword));
        appUserRepository.save(user);
        eventPublisher.publishEvent(new UserPasswordChangedEvent(user.getId()));
        publish(organisationId, actorUsername, AuditActions.USER_PASSWORD_RESET, user,
            "Passwort zurueckgesetzt fuer: " + user.getUsername());
    }

    @Transactional
    public void changePassword(String username, String currentPassword, String newPassword) {
        AppUser user = appUserRepository.findByUsername(username)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Nicht angemeldet"));
        if (currentPassword == null || !passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Aktuelles Passwort ist falsch");
        }
        checkPasswordPolicy(newPassword);
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        appUserRepository.save(user);
        eventPublisher.publishEvent(new UserPasswordChangedEvent(user.getId()));
        publish(user.getOrganisation().getId(), username, AuditActions.USER_PASSWORD_CHANGED, user,
            "Eigenes Passwort geaendert");
    }

    private AppUser requireOrganisationUser(Long organisationId, Long userId) {
        AppUser user = appUserRepository.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Benutzer nicht gefunden"));
        if (!user.getOrganisation().getId().equals(organisationId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Benutzer nicht gefunden");
        }
        return user;
    }

    private void requireOtherEnabledAdmin(Long organisationId, AppUser excluded) {
        boolean otherAdminExists = appUserRepository.findByOrganisationIdOrderByUsername(organisationId)
            .stream()
            .anyMatch(u -> !u.getId().equals(excluded.getId())
                && u.getRole() == AppUserRole.ADMIN && u.isEnabled());
        if (!otherAdminExists) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Letzter aktiver Admin kann nicht entfernt werden");
        }
    }

    private void checkPasswordPolicy(String rawPassword) {
        if (rawPassword == null || rawPassword.length() < PASSWORD_MIN_LENGTH) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Passwort muss mindestens " + PASSWORD_MIN_LENGTH + " Zeichen haben");
        }
        if (rawPassword.length() > PASSWORD_MAX_LENGTH) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Passwort zu lang");
        }
    }

    private void publish(Long organisationId, String actor, String action, AppUser user, String detail) {
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, action, "USER",
            user.getId(), null, null, null, detail));
    }

    private static void applyContact(AppUser user, ContactData contact) {
        if (contact == null) {
            return;
        }
        user.setFirstName(blankToNull(contact.firstName()));
        user.setLastName(blankToNull(contact.lastName()));
        user.setEmail(blankToNull(contact.email()));
        user.setPhone(blankToNull(contact.phone()));
        user.setStreet(blankToNull(contact.street()));
        user.setZipCode(blankToNull(contact.zipCode()));
        user.setCity(blankToNull(contact.city()));
        user.setCountry(blankToNull(contact.country()));
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /**
     * Optionale Stammdaten. Alle Felder nullable; leere Strings loeschen
     * den Wert (NULL). E-Mail-Format prueft der Controller per Bean-Validation.
     * Beim Update ersetzt der Block die Werte (Frontend sendet immer alle Felder).
     */
    public record ContactData(String firstName, String lastName, String email, String phone,
                              String street, String zipCode, String city, String country) {
    }
}
