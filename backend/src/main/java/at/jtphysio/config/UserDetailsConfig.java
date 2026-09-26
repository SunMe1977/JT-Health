package at.jtphysio.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import at.jtphysio.user.AppPermission;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;
import at.jtphysio.user.UserPermissionOverrideRepository;

@Configuration
public class UserDetailsConfig {

    private final AppUserRepository appUserRepository;
    private final UserPermissionOverrideRepository overrideRepository;

    public UserDetailsConfig(AppUserRepository appUserRepository,
                             UserPermissionOverrideRepository overrideRepository) {
        this.appUserRepository = appUserRepository;
        this.overrideRepository = overrideRepository;
    }

    @Bean
    UserDetailsService userDetailsService() {
        return username -> appUserRepository.findByUsername(username)
            .map(user -> {
                java.util.Map<AppPermission, Boolean> overrides = new java.util.EnumMap<>(AppPermission.class);
                overrideRepository.findByUserId(user.getId())
                    .forEach(o -> overrides.put(o.getPermission(), o.isGranted()));
                return AppUserPrincipal.from(user, overrides);
            })
            .orElseThrow(() -> new UsernameNotFoundException("Unbekannter Benutzer: " + username));
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
