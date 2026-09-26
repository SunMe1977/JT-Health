package at.jtphysio.user;

import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;

/**
 * Individuelle Permission-Overrides: Lesen, Ersetzen, Overview.
 *
 * <p>Bewusst ohne Abhängigkeit auf {@code security}: Der Aufrufer (Admin-API)
 * übergibt die bereits ausgewerteten Actor-Permissions
 * ({@code PermissionService}), damit der Paketzyklus {@code user <-> security}
 * nicht entsteht. Alle Fremd-Checks (Cross-Tenant → 404, Self-Edit, Dangerous,
 * letzter Admin) werden hier erzwungen — zusätzlich zu {@code @PreAuthorize}
 * auf den Controllern.
 */
@Service
public class UserPermissionService {

    private static final Set<AppPermission> LAST_ADMIN_PROTECTED = Set.of(
        AppPermission.USER_READ, AppPermission.USER_UPDATE, AppPermission.USER_ROLE_ASSIGN);

    private final AppUserRepository appUserRepository;
    private final UserPermissionOverrideRepository overrideRepository;
    private final ApplicationEventPublisher eventPublisher;

    public UserPermissionService(AppUserRepository appUserRepository,
                                 UserPermissionOverrideRepository overrideRepository,
                                 ApplicationEventPublisher eventPublisher) {
        this.appUserRepository = appUserRepository;
        this.overrideRepository = overrideRepository;
        this.eventPublisher = eventPublisher;
    }

    @Transactional(readOnly = true)
    public Map<AppPermission, Boolean> overridesOf(Long userId) {
        Map<AppPermission, Boolean> result = new EnumMap<>(AppPermission.class);
        overrideRepository.findByUserId(userId)
            .forEach(o -> result.put(o.getPermission(), o.isGranted()));
        return result;
    }

    @Transactional(readOnly = true)
    public AppUser requireOrganisationUser(Long organisationId, Long userId) {
        AppUser user = appUserRepository.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Benutzer nicht gefunden"));
        if (!user.getOrganisation().getId().equals(organisationId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Benutzer nicht gefunden");
        }
        return user;
    }

    public record PermissionOverview(int users, int roles, long customOverrides, int admins,
                                     long usersWithCustomPermissions) {
    }

    @Transactional(readOnly = true)
    public PermissionOverview overview(Long organisationId) {
        List<AppUser> users = appUserRepository.findByOrganisationIdOrderByUsername(organisationId);
        int admins = (int) users.stream()
            .filter(u -> u.getRole() == AppUserRole.ADMIN && u.isEnabled())
            .count();
        return new PermissionOverview(users.size(), AppUserRole.values().length,
            overrideRepository.countByOrganisationId(organisationId), admins,
            overrideRepository.countDistinctUsersByOrganisationId(organisationId));
    }

    /**
     * Ersetzt die Override-Map eines Benutzers vollständig (Replace-Semantik:
     * gewünschter Endzustand). Auditiert jede einzelne Änderung
     * (GRANTED/REVOKED inkl. Wiederherstellung von Vererbung).
     */
    @Transactional
    public Map<AppPermission, Boolean> replaceOverrides(Long organisationId, String actorUsername,
                                                        Set<AppPermission> actorPermissions,
                                                        Long userId, Map<String, Boolean> desired) {
        AppUser target = requireOrganisationUser(organisationId, userId);
        if (target.getUsername().equals(actorUsername)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Eigene Berechtigungen können nicht geändert werden");
        }
        Map<AppPermission, Boolean> wanted = parseDesired(desired);

        boolean actorMayAssignSensitive = actorPermissions != null
            && actorPermissions.contains(AppPermission.USER_ROLE_ASSIGN);
        for (AppPermission permission : wanted.keySet()) {
            if (PermissionCatalog.isDangerous(permission) && !actorMayAssignSensitive) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Sensible Berechtigung erfordert USER_ROLE_ASSIGN: " + permission.name());
            }
        }

        Map<AppPermission, Boolean> current = overridesOf(userId);
        // Last-Admin-Schutz: Der letzte aktive ADMIN darf nicht alle
        // Verwaltungsrechte (USER_READ/UPDATE/ROLE_ASSIGN) verlieren.
        Set<AppPermission> effectiveAfter = RolePermissions.effective(target.getRole(), wanted);
        if (isLastEnabledAdmin(organisationId, target)
            && LAST_ADMIN_PROTECTED.stream().noneMatch(effectiveAfter::contains)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Letzter aktiver Admin darf nicht alle Verwaltungsrechte verlieren");
        }

        // Anwenden: gesetzt/geändert + entfernt (Vererbung wiederhergestellt).
        Map<AppPermission, Boolean> result = new EnumMap<>(AppPermission.class);
        for (Map.Entry<AppPermission, Boolean> e : wanted.entrySet()) {
            Boolean old = current.get(e.getKey());
            if (!e.getValue().equals(old)) {
                upsert(target, e.getKey(), e.getValue());
                auditChange(organisationId, actorUsername, target, e.getKey(),
                    stateOf(target.getRole(), e.getKey(), old), stateOf(target.getRole(), e.getKey(), e.getValue()));
            }
            result.put(e.getKey(), e.getValue());
        }
        for (Map.Entry<AppPermission, Boolean> e : current.entrySet()) {
            if (!wanted.containsKey(e.getKey())) {
                overrideRepository.deleteByUserIdAndPermission(userId, e.getKey());
                auditChange(organisationId, actorUsername, target, e.getKey(),
                    stateOf(target.getRole(), e.getKey(), e.getValue()),
                    inheritedState(target.getRole(), e.getKey()));
            }
        }
        return result;
    }

    private Map<AppPermission, Boolean> parseDesired(Map<String, Boolean> desired) {
        Map<AppPermission, Boolean> wanted = new EnumMap<>(AppPermission.class);
        if (desired == null) {
            return wanted;
        }
        for (Map.Entry<String, Boolean> e : desired.entrySet()) {
            if (e.getKey() == null || e.getKey().isBlank()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ungültige Permission");
            }
            AppPermission permission;
            try {
                permission = AppPermission.valueOf(e.getKey().trim());
            } catch (IllegalArgumentException ex) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Unbekannte Permission: " + e.getKey());
            }
            if (e.getValue() == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Ungültiger Wert für Permission: " + e.getKey());
            }
            wanted.put(permission, e.getValue());
        }
        return wanted;
    }

    private void upsert(AppUser target, AppPermission permission, boolean granted) {
        UserPermissionOverride existing = overrideRepository
            .findByUserIdAndPermission(target.getId(), permission).orElse(null);
        if (existing == null) {
            overrideRepository.save(new UserPermissionOverride(target, permission, granted));
        } else {
            existing.setGranted(granted);
            overrideRepository.save(existing);
        }
    }

    private boolean isLastEnabledAdmin(Long organisationId, AppUser target) {
        if (target.getRole() != AppUserRole.ADMIN || !target.isEnabled()) {
            return false;
        }
        return appUserRepository.findByOrganisationIdOrderByUsername(organisationId).stream()
            .noneMatch(u -> !u.getId().equals(target.getId())
                && u.getRole() == AppUserRole.ADMIN && u.isEnabled());
    }

    private String stateOf(AppUserRole role, AppPermission permission, Boolean override) {
        if (Boolean.TRUE.equals(override)) {
            return "GRANTED";
        }
        if (Boolean.FALSE.equals(override)) {
            return "DENIED";
        }
        return inheritedState(role, permission);
    }

    private String inheritedState(AppUserRole role, AppPermission permission) {
        return RolePermissions.forRole(role).contains(permission)
            ? "INHERITED_GRANTED" : "INHERITED_DENIED";
    }

    private void auditChange(Long organisationId, String actor, AppUser target,
                             AppPermission permission, String oldState, String newState) {
        boolean granted = "GRANTED".equals(newState)
            || ("INHERITED_GRANTED".equals(newState) && "DENIED".equals(oldState));
        String action = granted ? AuditActions.USER_PERMISSION_GRANTED : AuditActions.USER_PERMISSION_REVOKED;
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, action, "USER",
            target.getId(), null, null, null,
            "Permission " + permission.name() + " für " + target.getUsername()
                + " (" + oldState + " -> " + newState + ")"));
    }

    /** Detail-Sicht für die Admin-UI: Rolle, Overrides, effektive States. */
    public record PermissionDetailEntry(String key, String category, String label, String description,
                                        boolean dangerous, boolean roleGranted, Boolean override,
                                        boolean effective, String source) {
    }

    @Transactional(readOnly = true)
    public List<PermissionDetailEntry> detail(Long organisationId, Long userId) {
        AppUser target = requireOrganisationUser(organisationId, userId);
        Map<AppPermission, Boolean> overrides = overridesOf(userId);
        Set<AppPermission> effective = RolePermissions.effective(target.getRole(), overrides);
        return PermissionCatalog.all().stream()
            .map(meta -> {
                Boolean override = overrides.get(meta.key());
                RolePermissions.PermissionSource source =
                    RolePermissions.sourceOf(target.getRole(), overrides, meta.key());
                return new PermissionDetailEntry(meta.key().name(), meta.category().displayName(),
                    meta.label(), meta.description(), meta.dangerous(),
                    RolePermissions.forRole(target.getRole()).contains(meta.key()),
                    override, effective.contains(meta.key()), source.name());
            })
            .toList();
    }

    public record RoleEntry(String role, int permissionCount, List<String> permissions) {
    }

    public List<RoleEntry> roles() {
        Map<AppUserRole, Set<AppPermission>> matrix = RolePermissions.matrix();
        return matrix.entrySet().stream()
            .map(e -> new RoleEntry(e.getKey().name(), e.getValue().size(),
                e.getValue().stream().map(AppPermission::name).sorted().toList()))
            .toList();
    }

    /** Kompakte Override-Map für Listen (Anzahl + Änderungszähler). */
    public record OverrideSummary(int total, Map<String, Boolean> overrides) {
    }

    @Transactional(readOnly = true)
    public OverrideSummary overrideSummary(Long organisationId, Long userId) {
        requireOrganisationUser(organisationId, userId);
        Map<AppPermission, Boolean> overrides = overridesOf(userId);
        Map<String, Boolean> flat = new LinkedHashMap<>();
        overrides.entrySet().stream()
            .sorted(Map.Entry.comparingByKey())
            .forEach(e -> flat.put(e.getKey().name(), e.getValue()));
        return new OverrideSummary(flat.size(), flat);
    }
}
