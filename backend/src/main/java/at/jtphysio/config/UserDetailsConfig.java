package at.jtphysio.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@Configuration
public class UserDetailsConfig {

    private final AppUserRepository appUserRepository;

    public UserDetailsConfig(AppUserRepository appUserRepository) {
        this.appUserRepository = appUserRepository;
    }

    @Bean
    UserDetailsService userDetailsService() {
        return username -> appUserRepository.findByUsername(username)
            .map(AppUserPrincipal::from)
            .orElseThrow(() -> new UsernameNotFoundException("Unbekannter Benutzer: " + username));
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
