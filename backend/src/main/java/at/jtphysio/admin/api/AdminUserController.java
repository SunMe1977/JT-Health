package at.jtphysio.admin.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.security.SecurityService;
import at.jtphysio.user.AppUser;
import at.jtphysio.user.AppUserRole;
import at.jtphysio.user.UserManagementService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).USER_READ)")
public class AdminUserController {

    private final UserManagementService userManagementService;
    private final SecurityService securityService;

    public AdminUserController(UserManagementService userManagementService, SecurityService securityService) {
        this.userManagementService = userManagementService;
        this.securityService = securityService;
    }

    @GetMapping
    public List<UserEntry> list() {
        return userManagementService.list(securityService.organisationId())
            .stream().map(this::toEntry).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).USER_CREATE)")
    public UserEntry create(@Valid @RequestBody CreateUserRequest request) {
        AppUser saved = userManagementService.create(securityService.organisationId(),
            securityService.username(), request.username(), request.displayName(),
            request.role(), request.password(), ContactFields.contactOf(request.contact()));
        return toEntry(saved);
    }

    @PatchMapping("/{id}")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).USER_UPDATE)")
    public UserEntry update(@PathVariable Long id, @Valid @RequestBody UpdateUserRequest request) {
        AppUser saved = userManagementService.update(securityService.organisationId(),
            securityService.username(), id, request.displayName(), request.role(), request.enabled(),
            ContactFields.contactOf(request.contact()));
        return toEntry(saved);
    }

    @PostMapping("/{id}/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).USER_PASSWORD_RESET)")
    public void resetPassword(@PathVariable Long id, @Valid @RequestBody PasswordRequest request) {
        userManagementService.resetPassword(securityService.organisationId(),
            securityService.username(), id, request.password());
    }

    private UserEntry toEntry(AppUser user) {
        return new UserEntry(user.getId(), user.getUsername(), user.getDisplayName(),
            user.getFirstName(), user.getLastName(), user.getEmail(), user.getPhone(),
            user.getStreet(), user.getZipCode(), user.getCity(), user.getCountry(),
            user.getRole().name(), user.getOrganisation().getName(), user.isEnabled());
    }

    public record UserEntry(Long id, String username, String displayName,
                            String firstName, String lastName, String email, String phone,
                            String street, String zipCode, String city, String country,
                            String role, String organisation, boolean enabled) {
    }

    public record CreateUserRequest(
        @NotBlank(message = "Benutzername darf nicht leer sein")
        @Size(max = 100, message = "Benutzername zu lang")
        String username,

        @NotBlank(message = "Anzeigename darf nicht leer sein")
        @Size(max = 200, message = "Anzeigename zu lang")
        String displayName,

        @NotNull(message = "Rolle muss angegeben werden")
        AppUserRole role,

        @NotBlank(message = "Passwort darf nicht leer sein")
        @Size(min = 8, max = 200, message = "Passwort muss 8 bis 200 Zeichen haben")
        String password,

        @Valid
        ContactFields contact) {
    }

    public record UpdateUserRequest(
        @Size(max = 200, message = "Anzeigename zu lang")
        String displayName,
        AppUserRole role,
        Boolean enabled,
        @Valid
        ContactFields contact) {
    }

    public record ContactFields(
        @Size(max = 100, message = "Vorname zu lang")
        String firstName,
        @Size(max = 100, message = "Nachname zu lang")
        String lastName,
        @Email(message = "E-Mail-Adresse ungueltig")
        @Size(max = 200, message = "E-Mail-Adresse zu lang")
        String email,
        @Size(max = 50, message = "Telefonnummer zu lang")
        String phone,
        @Size(max = 200, message = "Strasse zu lang")
        String street,
        @Size(max = 20, message = "PLZ zu lang")
        String zipCode,
        @Size(max = 100, message = "Ort zu lang")
        String city,
        @Size(max = 100, message = "Land zu lang")
        String country) {

        static UserManagementService.ContactData contactOf(ContactFields fields) {
            return fields == null ? null
                : new UserManagementService.ContactData(fields.firstName(), fields.lastName(),
                    fields.email(), fields.phone(), fields.street(), fields.zipCode(),
                    fields.city(), fields.country());
        }
    }

    public record PasswordRequest(
        @NotBlank(message = "Passwort darf nicht leer sein")
        @Size(min = 8, max = 200, message = "Passwort muss 8 bis 200 Zeichen haben")
        String password) {
    }
}
