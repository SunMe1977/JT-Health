package at.jtphysio.security;

import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import at.jtphysio.user.AppPermission;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.RolePermissions;

/**
 * Alleinige Backend-Sicherheitsinstanz für granulare Permissions.
 *
 * <p>Verwendung in Controllern (keine String-Literale verstreuen, Enum via SpEL):
 * <pre>
 * &#64;PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ)")
 * </pre>
 * Für Objekt-Level zusätzlich mit {@code @perm} kombinieren:
 * <pre>
 * &#64;PreAuthorize("@permissionService.has(authentication, T(...AppPermission).DOCUMENT_APPROVE) and @perm.isDocumentOwner(#patientId, #documentId)")
 * </pre>
 *
 * <p>Architektur-Reserve: aktuell gilt ROLE -&gt; PERMISSIONS. Falls später individuelle
 * Overrides nötig werden, wird nur diese Klasse erweitert
 * (ROLE + USER OVERRIDES -&gt; EFFECTIVE PERMISSIONS) — Controller bleiben unverändert.
 */
@Service("permissionService")
public class PermissionService {

    /**
     * Effektive Permissions eines Principals: Rolle + individuelle Overrides.
     * Einstiegspunkt für spätere Erweiterungen — Controller bleiben unverändert.
     */
    public Set<AppPermission> effectivePermissions(AppUserPrincipal principal) {
        if (principal == null || principal.getRole() == null) {
            return Set.of();
        }
        return RolePermissions.effective(principal.getRole(), principal.getPermissionOverrides());
    }

    public Set<String> effectivePermissionNames(AppUserPrincipal principal) {
        return effectivePermissions(principal).stream()
            .map(AppPermission::name)
            .collect(Collectors.toUnmodifiableSet());
    }

    /** Typ-sichere Prüfung (bevorzugt). */
    public boolean has(Authentication authentication, AppPermission permission) {
        if (authentication == null || permission == null) {
            return false;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof AppUserPrincipal appPrincipal) {
            return effectivePermissions(appPrincipal).contains(permission);
        }
        return false;
    }

    /** Prüfung gegen den aktuellen SecurityContext (für Services/Tests). */
    public boolean has(AppPermission permission) {
        return has(SecurityContextHolder.getContext().getAuthentication(), permission);
    }

    /**
     * String-Variante für einfache SpEL-Nutzung.
     * Unbekannte Namen ergeben {@code false} (fail-closed) statt Exception.
     */
    public boolean hasByName(Authentication authentication, String permissionName) {
        if (permissionName == null || permissionName.isBlank()) {
            return false;
        }
        AppPermission permission;
        try {
            permission = AppPermission.valueOf(permissionName.trim());
        } catch (IllegalArgumentException e) {
            return false;
        }
        return has(authentication, permission);
    }

    public boolean hasByName(String permissionName) {
        return hasByName(SecurityContextHolder.getContext().getAuthentication(), permissionName);
    }
}
