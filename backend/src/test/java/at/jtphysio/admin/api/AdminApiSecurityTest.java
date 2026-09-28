package at.jtphysio.admin.api;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:adminsec;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class AdminApiSecurityTest {

    private static final String SEED_PROMPT_CONTENT_MARKER = "Befund / Anamnese";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void promptsEndpointExposesMetadataOnlyAndNeverPromptContent() throws Exception {
        var result = mockMvc.perform(get("/api/admin/prompts").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].name").value("Dokumentation Physiotherapie"))
            .andExpect(jsonPath("$[0].version").value(1))
            .andExpect(jsonPath("$[0].active").value(true))
            .andExpect(jsonPath("$[0].createdAt").isString())
            .andExpect(jsonPath("$[0].content").doesNotExist())
            .andReturn();

        String body = result.getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(body).doesNotContain(SEED_PROMPT_CONTENT_MARKER);
        org.assertj.core.api.Assertions.assertThat(body).doesNotContain("Du bist eine unterstuetzende KI");
    }

    @Test
    void providersEndpointNeverExposesApiKeys() throws Exception {
        var result = mockMvc.perform(get("/api/admin/providers").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].name").exists())
            .andExpect(jsonPath("$[0].baseUrl").exists())
            .andExpect(jsonPath("$[0].apiKey").doesNotExist())
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getContentAsString())
            .doesNotContain("sk-")
            .doesNotContain("DEEPSEEK_API_KEY");
    }

    @Test
    void usersEndpointNeverExposesPasswordHashes() throws Exception {
        var result = mockMvc.perform(get("/api/admin/users").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].username").exists())
            .andExpect(jsonPath("$[0].passwordHash").doesNotExist())
            .andReturn();

        org.assertj.core.api.Assertions.assertThat(result.getResponse().getContentAsString())
            .doesNotContain("$2a$");
    }

    @Test
    void promptsEndpointIsRestrictedToAdminRole() throws Exception {
        mockMvc.perform(get("/api/admin/prompts").with(as("therapeut")))
            .andExpect(status().isForbidden());
    }

    @Test
    void deniedAuthorizationCreatesAccessDeniedAuditEvent() throws Exception {
        mockMvc.perform(get("/api/admin/prompts").with(as("therapeut")))
            .andExpect(status().isForbidden());

        // ACCESS_DENIED ist organisationsweit für ADMIN sichtbar (AUDIT_READ).
        mockMvc.perform(get("/api/audit").param("action", "ACCESS_DENIED").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[?(@.action=='ACCESS_DENIED' && @.actor=='therapeut')]").exists());
    }
}
