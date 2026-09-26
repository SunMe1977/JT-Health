package at.jtphysio.admin.api;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.security.SecurityService;
import at.jtphysio.user.PermissionCatalog;
import at.jtphysio.user.UserPermissionService;

/**
 * Lese-APIs für das Permissions-Admin-Interface (Single Source of Truth für die UI).
 *
 * <p>Alle Endpunkte erfordern {@code USER_READ}; das Backend prüft jeden Request
 * (Frontend-Hiding ist kein Enforcement). Schreibzugriffe liegen bei
 * {@link AdminUserController} ({@code USER_UPDATE}, sensible Rechte zusätzlich
 * {@code USER_ROLE_ASSIGN}).
 */
@RestController
@RequestMapping("/api/admin/permissions")
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).USER_READ)")
public class PermissionsAdminController {

    private final UserPermissionService userPermissionService;
    private final SecurityService securityService;

    public PermissionsAdminController(UserPermissionService userPermissionService,
                                      SecurityService securityService) {
        this.userPermissionService = userPermissionService;
        this.securityService = securityService;
    }

    /** Zentraler Katalog: alle Permissions mit Kategorie, Label, Beschreibung, dangerous-Flag. */
    @GetMapping("/catalog")
    public List<CatalogEntry> catalog() {
        return PermissionCatalog.all().stream()
            .map(m -> new CatalogEntry(m.key().name(), m.category().name(),
                m.category().displayName(), m.label(), m.description(), m.dangerous()))
            .toList();
    }

    /** Rollen-Vorlagen: Rolle → Standard-Permissions (aus RolePermissions). */
    @GetMapping("/roles")
    public List<UserPermissionService.RoleEntry> roles() {
        return userPermissionService.roles();
    }

    /** Überblicks-Kennzahlen für das Admin-Dashboard. */
    @GetMapping("/overview")
    public Overview overview() {
        UserPermissionService.PermissionOverview o =
            userPermissionService.overview(securityService.organisationId());
        return new Overview(o.users(), o.roles(), o.customOverrides(), o.admins(),
            o.usersWithCustomPermissions());
    }

    public record CatalogEntry(String key, String category, String categoryLabel, String label,
                               String description, boolean dangerous) {
    }

    public record Overview(int users, int roles, long customOverrides, int admins,
                           long usersWithCustomPermissions) {
    }
}
