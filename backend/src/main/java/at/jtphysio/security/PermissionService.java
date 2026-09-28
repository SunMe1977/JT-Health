package at.jtphysio.security;

import java.util.Set;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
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

    private static final Logger log = LoggerFactory.getLogger(PermissionService.class);

    private final ApplicationEventPublisher eventPublisher;

    public PermissionService(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }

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
            boolean granted = effectivePermissions(appPrincipal).contains(permission);
            if (!granted) {
                auditDenial(appPrincipal, permission);
            }
            return granted;
        }
        return false;
    }

    /**
     * Protokolliert eine abgewiesene Autorisierung als {@code ACCESS_DENIED}-Event.
     * Reine Beobachtung: schlägt niemals fehl (fail-safe) und verändert das
     * Autorisierungsergebnis nicht. Anonyme/unauthentifizierte Aufrufe werden
     * nicht protokolliert (keine Organisationszuordnung möglich, 401-Pfad).
     */
    private void auditDenial(AppUserPrincipal principal, AppPermission permission) {
        try {
            eventPublisher.publishEvent(new AuditEvent(
                principal.getOrganisationId(), principal.getUsername(), AuditActions.ACCESS_DENIED,
                "AUTH", null, null, null, null,
                "Zugriff verweigert: fehlende Permission " + permission.name()
                    + " (username=" + principal.getUsername() + ")"));
        } catch (RuntimeException e) {
            log.warn("ACCESS_DENIED-Audit konnte nicht gespeichert werden (username={})",
                principal.getUsername(), e);
        }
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
