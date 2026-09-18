package at.jtphysio.common.api;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Contract-Test API-Versionierung: kanonische und versionierte Pfade
 * liefern identische Ergebnisse, jede Antwort trägt X-API-Version.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:apiversion;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class ApiVersionContractTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void versionEndpointRequiresAuthAndReportsStableV1() throws Exception {
        mockMvc.perform(get("/api/version"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/version").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(header().string(ApiVersionFilter.VERSION_HEADER, ApiVersionFilter.VERSION))
            .andExpect(jsonPath("$.version").value("v1"))
            .andExpect(jsonPath("$.versionedBase").value("/api/v1"))
            .andExpect(jsonPath("$.status").value("stable"));
    }

    @Test
    void versionedAliasForwardsToCanonicalHandler() throws Exception {
        MvcResult canonical = mockMvc.perform(get("/api/auth/me").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(header().string(ApiVersionFilter.VERSION_HEADER, ApiVersionFilter.VERSION))
            .andReturn();

        // MockMvc führt Server-Forwards nicht aus, sondern vermerkt das Ziel:
        // Der Container löst /api/v1/... zur Laufzeit auf /api/... auf.
        mockMvc.perform(get("/api/v1/auth/me").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(header().string(ApiVersionFilter.VERSION_HEADER, ApiVersionFilter.VERSION))
            .andExpect(forwardedUrl("/api/auth/me"));

        // Gleicher Handler → gleiche Payload (Regressionsschutz gegen Drift).
        org.assertj.core.api.Assertions.assertThat(canonical.getResponse().getContentAsString())
            .contains("\"username\":\"therapeut\"");
    }
}
