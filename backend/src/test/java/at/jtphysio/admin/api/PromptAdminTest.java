package at.jtphysio.admin.api;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.audit.domain.AuditLogRepository;
import at.jtphysio.admin.domain.PromptVersionRepository;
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

    @Autowired
    private PromptVersionRepository promptVersionRepository;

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
    @org.springframework.transaction.annotation.Transactional
    void activatingOneVersionDeactivatesOthersExclusively() throws Exception {
        at.jtphysio.admin.domain.PromptVersion second = newVersion(
            "Dokumentation Physiotherapie", 2, "Inhalt v2", false);
        second = promptVersionRepository.save(second);

        mockMvc.perform(put("/api/admin/prompts/" + second.getId()).with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dokumentation Physiotherapie\",\"content\":\"Inhalt v2\",\"active\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.active").value(true));

        // Seed-Version v1 muss jetzt inaktiv sein ...
        mockMvc.perform(get("/api/admin/prompts/1").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.active").value(false));

        // ... und wird fuer die uebrigen Tests wieder aktiviert.
        mockMvc.perform(put("/api/admin/prompts/1").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dokumentation Physiotherapie\",\"content\":\"Inhalt v1\",\"active\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.active").value(true));
    }

    private at.jtphysio.admin.domain.PromptVersion newVersion(
        String name, int version, String content, boolean active) throws Exception {
        java.lang.reflect.Constructor<at.jtphysio.admin.domain.PromptVersion> ctor =
            at.jtphysio.admin.domain.PromptVersion.class.getDeclaredConstructor();
        ctor.setAccessible(true);
        at.jtphysio.admin.domain.PromptVersion pv = ctor.newInstance();
        org.springframework.test.util.ReflectionTestUtils.setField(pv, "name", name);
        org.springframework.test.util.ReflectionTestUtils.setField(pv, "version", version);
        org.springframework.test.util.ReflectionTestUtils.setField(pv, "content", content);
        org.springframework.test.util.ReflectionTestUtils.setField(pv, "active", active);
        return pv;
    }

    @Test
    void cannotDeactivateLastActiveVersion() throws Exception {
        // v1 ist die einzige aktive Version -> Deaktivieren gibt 409, Flag bleibt.
        mockMvc.perform(put("/api/admin/prompts/1").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dokumentation Physiotherapie\",\"content\":\"Inhalt\",\"active\":false}"))
            .andExpect(status().isConflict());
        mockMvc.perform(get("/api/admin/prompts/1").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.active").value(true));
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

    @Test
    @org.springframework.transaction.annotation.Transactional
    void createPromptVersionIncrementsVersion() throws Exception {
        mockMvc.perform(post("/api/admin/prompts").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dokumentation Physiotherapie\",\"content\":\"Neuer Inhalt v2\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.name").value("Dokumentation Physiotherapie"))
            .andExpect(jsonPath("$.version").value(2))
            .andExpect(jsonPath("$.active").value(false));

        mockMvc.perform(post("/api/admin/prompts").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"  \",\"content\":\"Inhalt\"}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void adHocTestRunsWithoutSaving() throws Exception {
        mockMvc.perform(post("/api/admin/evaluations/ad-hoc").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1,\"inputNotes\":\"Schmerzen im Knie beim Treppensteigen.\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.output").isString())
            .andExpect(jsonPath("$.model").value("mock-doc"))
            .andExpect(jsonPath("$.missingMarkers").isArray());

        mockMvc.perform(post("/api/admin/evaluations/ad-hoc").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1,\"inputNotes\":\"   \"}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void clearHistoryDeletesAllEvaluations() throws Exception {
        MvcResult cleared = mockMvc.perform(delete("/api/admin/evaluations/history").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.deleted").isNumber())
            .andReturn();
        String body = cleared.getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(body).doesNotContain("Fehler");

        mockMvc.perform(get("/api/admin/evaluations").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(0));
    }
}
