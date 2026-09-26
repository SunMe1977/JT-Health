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

    private AppUserPrincipal(Long id, String username, String passwordHash, String displayName,
                             AppUserRole role, Long organisationId, String organisationName,
                             boolean enabled) {
        this.id = id;
        this.username = username;
        this.passwordHash = passwordHash;
        this.displayName = displayName;
        this.role = role;
        this.organisationId = organisationId;
        this.organisationName = organisationName;
        this.enabled = enabled;
    }

    public static AppUserPrincipal from(AppUser user) {
        return new AppUserPrincipal(
            user.getId(),
            user.getUsername(),
            user.getPasswordHash(),
            user.getDisplayName(),
            user.getRole(),
            user.getOrganisation().getId(),
            user.getOrganisation().getName(),
            user.isEnabled()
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

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        java.util.List<SimpleGrantedAuthority> authorities = new java.util.ArrayList<>();
        authorities.add(new SimpleGrantedAuthority("ROLE_" + role.name()));
        for (AppPermission permission : RolePermissions.forRole(role)) {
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
