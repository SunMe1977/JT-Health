package at.jtphysio.admin.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.admin.application.UserActivityService;
import at.jtphysio.security.PermissionService;
import at.jtphysio.security.SecurityService;
import at.jtphysio.user.AppPermission;
import at.jtphysio.user.AppUser;
import at.jtphysio.user.AppUserRole;
import at.jtphysio.user.RolePermissions;
import at.jtphysio.user.UserManagementService;
import at.jtphysio.user.UserPermissionService;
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
    private final UserPermissionService userPermissionService;
    private final UserActivityService userActivityService;
    private final PermissionService permissionService;
    private final SecurityService securityService;

    public AdminUserController(UserManagementService userManagementService,
                               UserPermissionService userPermissionService,
                               UserActivityService userActivityService,
                               PermissionService permissionService,
                               SecurityService securityService) {
        this.userManagementService = userManagementService;
        this.userPermissionService = userPermissionService;
        this.userActivityService = userActivityService;
        this.permissionService = permissionService;
        this.securityService = securityService;
    }

    @GetMapping
    public List<UserEntry> list() {
        Long organisationId = securityService.organisationId();
        java.util.Map<String, java.time.LocalDateTime> activities =
            userActivityService.lastActivities(organisationId);
        return userManagementService.list(organisationId)
            .stream().map(user -> toEntry(user, activities)).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).USER_CREATE)")
    public UserEntry create(@Valid @RequestBody CreateUserRequest request) {
        Long organisationId = securityService.organisationId();
        AppUser saved = userManagementService.create(organisationId,
            securityService.username(), request.username(), request.displayName(),
            request.role(), request.password(), ContactFields.contactOf(request.contact()));
        return toEntry(saved, userActivityService.lastActivities(organisationId));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).USER_UPDATE)"
        + " and (#request.role() == null"
        + " or @permissionService.has(authentication, T(at.jtphysio.user.AppPermission).USER_ROLE_ASSIGN))")
    public UserEntry update(@PathVariable Long id, @Valid @RequestBody UpdateUserRequest request) {
        Long organisationId = securityService.organisationId();
        AppUser saved = userManagementService.update(organisationId,
            securityService.username(), id, request.displayName(), request.role(), request.enabled(),
            ContactFields.contactOf(request.contact()));
        return toEntry(saved, userActivityService.lastActivities(organisationId));
    }

    @PostMapping("/{id}/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).USER_PASSWORD_RESET)")
    public void resetPassword(@PathVariable Long id, @Valid @RequestBody PasswordRequest request) {
        userManagementService.resetPassword(securityService.organisationId(),
            securityService.username(), id, request.password());
    }

    /** Permissions-Detail eines Benutzers (Rolle, Overrides, effektive States). */
    @GetMapping("/{id}/permissions")
    public UserPermissionsDetail permissions(@PathVariable Long id) {
        Long organisationId = securityService.organisationId();
        AppUser user = userPermissionService.requireOrganisationUser(organisationId, id);
        return new UserPermissionsDetail(user.getId(), user.getUsername(), user.getDisplayName(),
            user.getRole().name(), user.getOrganisation().getName(), user.isEnabled(),
            userPermissionService.detail(organisationId, id));
    }

    /** Overrides ersetzen (Replace-Semantik). Auditiert jede Änderung. */
    @PutMapping("/{id}/permissions")
    @PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).USER_UPDATE)")
    public UserPermissionsDetail replacePermissions(@PathVariable Long id,
                                                    @RequestBody PermissionsRequest request) {
        Long organisationId = securityService.organisationId();
        java.util.Map<String, Boolean> desired = request == null || request.overrides() == null
            ? java.util.Map.of() : request.overrides();
        userPermissionService.replaceOverrides(organisationId, securityService.username(),
            permissionService.effectivePermissions(securityService.principal()), id, desired);
        return permissions(id);
    }

    private UserEntry toEntry(AppUser user,
                              java.util.Map<String, java.time.LocalDateTime> activities) {
        java.util.Map<AppPermission, Boolean> overrides =
            userPermissionService.overridesOf(user.getId());
        int effectiveCount =
            RolePermissions.effective(user.getRole(), overrides).size();
        java.time.LocalDateTime last = activities.get(user.getUsername());
        return new UserEntry(user.getId(), user.getUsername(), user.getDisplayName(),
            user.getFirstName(), user.getLastName(), user.getEmail(), user.getPhone(),
            user.getStreet(), user.getZipCode(), user.getCity(), user.getCountry(),
            user.getRole().name(), user.getOrganisation().getName(), user.isEnabled(),
            last == null ? null : last.toString(), effectiveCount, overrides.size());
    }

    public record UserEntry(Long id, String username, String displayName,
                            String firstName, String lastName, String email, String phone,
                            String street, String zipCode, String city, String country,
                            String role, String organisation, boolean enabled,
                            String lastActivityAt, int permissionCount, int customOverrideCount) {
    }

    public record UserPermissionsDetail(Long id, String username, String displayName,
                                        String role, String organisation, boolean enabled,
                                        java.util.List<UserPermissionService.PermissionDetailEntry> permissions) {
    }

    public record PermissionsRequest(java.util.Map<String, Boolean> overrides) {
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
