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
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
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
    public UserEntry create(@Valid @RequestBody CreateUserRequest request) {
        AppUser saved = userManagementService.create(securityService.organisationId(),
            securityService.username(), request.username(), request.displayName(),
            request.role(), request.password());
        return toEntry(saved);
    }

    @PatchMapping("/{id}")
    public UserEntry update(@PathVariable Long id, @Valid @RequestBody UpdateUserRequest request) {
        AppUser saved = userManagementService.update(securityService.organisationId(),
            securityService.username(), id, request.displayName(), request.role(), request.enabled());
        return toEntry(saved);
    }

    @PostMapping("/{id}/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void resetPassword(@PathVariable Long id, @Valid @RequestBody PasswordRequest request) {
        userManagementService.resetPassword(securityService.organisationId(),
            securityService.username(), id, request.password());
    }

    private UserEntry toEntry(AppUser user) {
        return new UserEntry(user.getId(), user.getUsername(), user.getDisplayName(),
            user.getRole().name(), user.getOrganisation().getName(), user.isEnabled());
    }

    public record UserEntry(Long id, String username, String displayName, String role,
                            String organisation, boolean enabled) {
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
        String password) {
    }

    public record UpdateUserRequest(
        @Size(max = 200, message = "Anzeigename zu lang")
        String displayName,
        AppUserRole role,
        Boolean enabled) {
    }

    public record PasswordRequest(
        @NotBlank(message = "Passwort darf nicht leer sein")
        @Size(min = 8, max = 200, message = "Passwort muss 8 bis 200 Zeichen haben")
        String password) {
    }
}
