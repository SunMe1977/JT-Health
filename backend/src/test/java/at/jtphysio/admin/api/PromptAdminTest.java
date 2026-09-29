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
 * Inhaltsaenderungen an bereits verwendeten Versionen legen eine neue Version
 * an (siehe PromptVersioningTest); hier werden ungenutzte Versionen und
 * reine Aktivierungen geprueft.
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

    @Autowired
    private com.fasterxml.jackson.databind.ObjectMapper objectMapper;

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
    @org.springframework.transaction.annotation.Transactional
    void updateUnusedVersionEditsContentInPlaceAndAudits() throws Exception {
        // Eigene, noch ungenutzte Serie: Inhaltsaenderung wirkt direkt, keine neue Version.
        MvcResult created = mockMvc.perform(post("/api/admin/prompts").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Entwurf-Prompt\",\"content\":\"Entwurf v1\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        long id = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(put("/api/admin/prompts/" + id).with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Entwurf-Prompt\",\"content\":\"Entwurf v1 korrigiert\",\"active\":false}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(id))
            .andExpect(jsonPath("$.version").value(1))
            .andExpect(jsonPath("$.content").value("Entwurf v1 korrigiert"))
            .andExpect(jsonPath("$.active").value(false));

        Long orgId = appUserRepository.findByUsername("admin").orElseThrow()
            .getOrganisation().getId();
        org.assertj.core.api.Assertions.assertThat(auditLogRepository.findByOrganisation(orgId))
            .anyMatch(e -> "PROMPT_UPDATED".equals(e.getAction())
                && Long.valueOf(id).equals(e.getEntityId()));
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
        // Reine Aktivierung (Inhalt unveraendert) wirkt direkt auf der Version,
        // auch wenn sie bereits verwendet wird - es entsteht keine neue Version.
        String seedContent = promptContent(1L);
        at.jtphysio.organisation.Organisation organisation = appUserRepository
            .findByUsername("admin").orElseThrow().getOrganisation();
        at.jtphysio.admin.domain.PromptVersion second = promptVersionRepository.save(
            at.jtphysio.admin.domain.PromptVersion.create(
                "Dokumentation Physiotherapie", 2, "Inhalt v2", organisation));

        mockMvc.perform(put("/api/admin/prompts/" + second.getId()).with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dokumentation Physiotherapie\",\"content\":\"Inhalt v2\",\"active\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(second.getId()))
            .andExpect(jsonPath("$.active").value(true));

        // Seed-Version v1 muss jetzt inaktiv sein, ihr Inhalt bleibt unberuehrt ...
        mockMvc.perform(get("/api/admin/prompts/1").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.active").value(false))
            .andExpect(jsonPath("$.content").value(seedContent));

        // ... und wird fuer die uebrigen Tests wieder aktiviert (Rueckkehr moeglich).
        mockMvc.perform(put("/api/admin/prompts/1").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dokumentation Physiotherapie\",\"content\":"
                    + objectMapper.writeValueAsString(seedContent) + ",\"active\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(1))
            .andExpect(jsonPath("$.active").value(true));
    }

    private String promptContent(long id) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/admin/prompts/" + id).with(as("admin")))
            .andExpect(status().isOk())
            .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("content").asText();
    }

    @Test
    void cannotDeactivateLastActiveVersion() throws Exception {
        // v1 ist die einzige aktive Version -> Deaktivieren gibt 409, Flag bleibt.
        // Inhalt unveraendert mitsenden, damit keine neue Version angelegt wird.
        String seedContent = promptContent(1L);
        mockMvc.perform(put("/api/admin/prompts/1").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dokumentation Physiotherapie\",\"content\":"
                    + objectMapper.writeValueAsString(seedContent) + ",\"active\":false}"))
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
