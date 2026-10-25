package at.jtphysio.config;

import java.util.Arrays;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import at.jtphysio.security.HttpSecurityHeadersFilter;
import at.jtphysio.security.JwtAuthFilter;
import at.jtphysio.security.AiCostRateLimitFilter;
import at.jtphysio.security.AuthRateLimitFilter;
import at.jtphysio.security.OriginValidationFilter;
import at.jtphysio.security.RequestIdMdcFilter;
import at.jtphysio.security.TenantContextMdcFilter;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;
    private final AuthRateLimitFilter authRateLimitFilter;
    private final AiCostRateLimitFilter aiCostRateLimitFilter;
    private final RequestIdMdcFilter requestIdMdcFilter;
    private final TenantContextMdcFilter tenantContextMdcFilter;
    private final HttpSecurityHeadersFilter httpSecurityHeadersFilter;
    private final OriginValidationFilter originValidationFilter;
    private final String allowedOrigins;

    public SecurityConfig(JwtAuthFilter jwtAuthFilter,
                          AuthRateLimitFilter authRateLimitFilter,
                          AiCostRateLimitFilter aiCostRateLimitFilter,
                          RequestIdMdcFilter requestIdMdcFilter,
                          TenantContextMdcFilter tenantContextMdcFilter,
                          HttpSecurityHeadersFilter httpSecurityHeadersFilter,
                          OriginValidationFilter originValidationFilter,
                          @Value("${app.cors.allowed-origins}") String allowedOrigins) {
        this.jwtAuthFilter = jwtAuthFilter;
        this.authRateLimitFilter = authRateLimitFilter;
        this.aiCostRateLimitFilter = aiCostRateLimitFilter;
        this.requestIdMdcFilter = requestIdMdcFilter;
        this.tenantContextMdcFilter = tenantContextMdcFilter;
        this.httpSecurityHeadersFilter = httpSecurityHeadersFilter;
        this.originValidationFilter = originValidationFilter;
        this.allowedOrigins = allowedOrigins;
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            // Kein Spring-CSRF-Token: Auth laeuft stateless ueber Cookies, daher
            // greift der synchronizer-token-Mechanismus nicht. CSRF-Schutz kommt
            // aus zwei unabhaengigen Kontrollen, die ein Reviewer pruefen muss:
            //  1. AuthCookies: HttpOnly + Secure + SameSite=Strict (Browser sendet
            //     Cookies bei Cross-Site-Requests gar nicht erst mit).
            //  2. OriginValidationFilter: POST/PUT/PATCH/DELETE mit fremdem
            //     Origin/Referer werden mit 403 abgelehnt — wirkt auch dann noch,
            //     falls SameSite vom Operator je gelockert wuerde.
            // WARNUNG: AUTH_COOKIE_SAME_SITE darf nicht auf Lax/None geaendert
            // werden, ohne einen Token-basierten CSRF-Mechanismus einzufuehren.
            .csrf(csrf -> csrf.disable())
            .cors(Customizer.withDefaults())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(
                    "/api/auth/login",
                    "/api/auth/refresh",
                    "/api/auth/logout",
                    // Dedicated controllers validate scoped opaque credentials independently.
                    "/api/connect/**",
                    "/api/reference-events",
                    "/api/provider-events/*",
                    "/api/patient-portal",
                    "/api/patient-portal/**",
                    "/actuator/health",
                    // K8s-Probes (liveness/readiness) — nur Health-Details, keine Daten.
                    "/actuator/health/**",
                    "/actuator/info",
                    "/v3/api-docs/**",
                    "/swagger-ui.html",
                    "/swagger-ui/**"
                ).permitAll()
                .anyRequest().authenticated())
            .exceptionHandling(ex -> ex.authenticationEntryPoint((request, response, authException) -> {
                response.setStatus(401);
                response.setContentType("application/json");
                response.getWriter().write("{\"message\":\"Nicht angemeldet\"}");
            }))
            .addFilterBefore(requestIdMdcFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterBefore(httpSecurityHeadersFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterBefore(authRateLimitFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterBefore(originValidationFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class)
            // Kosten-Limit NACH der Authentifizierung: Key ist der Benutzer,
            // nicht die (ggf. geteilte) IP. Method-Security greift danach.
            .addFilterAfter(aiCostRateLimitFilter, JwtAuthFilter.class)
            .addFilterAfter(tenantContextMdcFilter, JwtAuthFilter.class);
        return http.build();
    }

    @Bean
    AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(Arrays.stream(allowedOrigins.split(","))
            .map(String::trim).filter(s -> !s.isEmpty()).toList());
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Content-Type", "Accept", "X-Requested-With", "X-Request-Id"));
        config.setExposedHeaders(List.of("X-Request-Id", "X-RateLimit-Remaining", "Retry-After", "X-API-Version"));
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }
}
