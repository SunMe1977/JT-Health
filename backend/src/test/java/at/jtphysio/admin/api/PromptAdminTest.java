package at.jtphysio.admin.api;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.audit.domain.AuditLogRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Prompt-Verwaltung (nur ADMIN): Inhalt ansehen, Name/Inhalt/Aktiv-Flag
 * aendern, pro Version testen (Regression) und KI-Optimierungsvorschlag.
 * Jede Aenderung wird auditiert (PROMPT_UPDATED / PROMPT_OPTIMIZED).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:promptadmin;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class PromptAdminTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void promptDetailExposesContentForAdmin() throws Exception {
        mockMvc.perform(get("/api/admin/prompts/1").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Dokumentation Physiotherapie"))
            .andExpect(jsonPath("$.content").isString());
    }

    @Test
    void updatePromptChangesNameContentAndActiveAndAudits() throws Exception {
        mockMvc.perform(put("/api/admin/prompts/1").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dokumentation Physiotherapie\",\"content\":\"1. Befund\\n2. Behandlung\\n3. Verlauf\\n4. Empfehlung\",\"active\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content").value("1. Befund\n2. Behandlung\n3. Verlauf\n4. Empfehlung"))
            .andExpect(jsonPath("$.active").value(true));

        Long orgId = appUserRepository.findByUsername("admin").orElseThrow()
            .getOrganisation().getId();
        org.assertj.core.api.Assertions.assertThat(auditLogRepository.findByOrganisation(orgId))
            .anyMatch(e -> "PROMPT_UPDATED".equals(e.getAction()));
    }

    @Test
    void updatePromptRejectsBlankNameAndBlankContent() throws Exception {
        mockMvc.perform(put("/api/admin/prompts/1").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"  \",\"content\":\"Inhalt\",\"active\":true}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/admin/prompts/1").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Name\",\"content\":\"  \"}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void updatePromptUnknownIdIs404() throws Exception {
        mockMvc.perform(put("/api/admin/prompts/9999").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Name\",\"content\":\"Inhalt\"}"))
            .andExpect(status().isNotFound());
    }

    @Test
    void therapeutCannotUpdateOrOptimizePrompts() throws Exception {
        mockMvc.perform(put("/api/admin/prompts/1").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Name\",\"content\":\"Inhalt\"}"))
            .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/prompts/1/optimize").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void optimizeReturnsSuggestionWithMockClient() throws Exception {
        // Ohne externe KI-Einwilligung laeuft die Optimierung ueber den Mock-Provider.
        mockMvc.perform(post("/api/admin/prompts/1/optimize").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.suggestion").isString())
            .andExpect(jsonPath("$.model").value("mock-doc"))
            .andExpect(jsonPath("$.failuresConsidered").isNumber());
    }
}
