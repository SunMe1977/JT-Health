package at.jtphysio.user;

import java.util.Collection;
import java.util.List;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

public class AppUserPrincipal implements UserDetails {

    private final Long id;
    private final String username;
    private final String passwordHash;
    private final String displayName;
    private final AppUserRole role;
    private final Long organisationId;
    private final String organisationName;
    private final boolean enabled;
    /**
     * Individuelle Overrides: Permission -&gt; true (grant) / false (deny).
     * Leer = reine Rollen-Matrix. Wird beim Laden (UserDetailsService, Refresh)
     * frisch aus der DB befüllt, daher pro Request aktuell.
     */
    private final java.util.Map<AppPermission, Boolean> permissionOverrides;

    private AppUserPrincipal(Long id, String username, String passwordHash, String displayName,
                             AppUserRole role, Long organisationId, String organisationName,
                             boolean enabled, java.util.Map<AppPermission, Boolean> permissionOverrides) {
        this.id = id;
        this.username = username;
        this.passwordHash = passwordHash;
        this.displayName = displayName;
        this.role = role;
        this.organisationId = organisationId;
        this.organisationName = organisationName;
        this.enabled = enabled;
        this.permissionOverrides = permissionOverrides == null
            ? java.util.Map.of()
            : java.util.Map.copyOf(permissionOverrides);
    }

    public static AppUserPrincipal from(AppUser user) {
        return from(user, java.util.Map.of());
    }

    public static AppUserPrincipal from(AppUser user, java.util.Map<AppPermission, Boolean> permissionOverrides) {
        return new AppUserPrincipal(
            user.getId(),
            user.getUsername(),
            user.getPasswordHash(),
            user.getDisplayName(),
            user.getRole(),
            user.getOrganisation().getId(),
            user.getOrganisation().getName(),
            user.isEnabled(),
            permissionOverrides
        );
    }

    @Override
    public boolean isEnabled() {
        return enabled;
    }

    public Long getId() {
        return id;
    }

    public String getDisplayName() {
        return displayName;
    }

    public AppUserRole getRole() {
        return role;
    }

    public Long getOrganisationId() {
        return organisationId;
    }

    public String getOrganisationName() {
        return organisationName;
    }

    public java.util.Map<AppPermission, Boolean> getPermissionOverrides() {
        return permissionOverrides;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        java.util.List<SimpleGrantedAuthority> authorities = new java.util.ArrayList<>();
        authorities.add(new SimpleGrantedAuthority("ROLE_" + role.name()));
        for (AppPermission permission : RolePermissions.effective(role, permissionOverrides)) {
            authorities.add(new SimpleGrantedAuthority("PERM_" + permission.name()));
        }
        return java.util.List.copyOf(authorities);
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public String getUsername() {
        return username;
    }

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isAccountNonLocked() {
        return true;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }
}
