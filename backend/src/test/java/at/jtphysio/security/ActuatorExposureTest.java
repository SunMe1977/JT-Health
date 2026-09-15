package at.jtphysio.security;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Prod-Defaults: nur health/info exponiert, Swagger deaktiviert.
 * Fehlkonfiguration (versehentlich exponierte Endpunkte) faellt hier auf.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:actexposure;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class ActuatorExposureTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void healthIsPublic() throws Exception {
        mockMvc.perform(get("/actuator/health"))
            .andExpect(status().isOk());
    }

    @Test
    void nonExposedActuatorEndpointsAreNotMapped() throws Exception {
        // Authentifiziert: 404 beweist fehlendes Mapping (kein Leak),
        // nicht nur fehlende Rechte.
        mockMvc.perform(get("/actuator/env").with(as("admin")))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/actuator/beans").with(as("admin")))
            .andExpect(status().isNotFound());
    }

    @Test
    void swaggerIsDisabledByDefault() throws Exception {
        mockMvc.perform(get("/swagger-ui.html").with(as("admin")))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/v3/api-docs").with(as("admin")))
            .andExpect(status().isNotFound());
    }
}
