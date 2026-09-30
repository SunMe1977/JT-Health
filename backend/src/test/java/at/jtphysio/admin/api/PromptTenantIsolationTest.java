package at.jtphysio.admin.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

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

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.organisation.Organisation;
import at.jtphysio.user.AppUser;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;
import at.jtphysio.user.AppUserRole;

/**
 * Mandantentrennung fuer Prompt-Verwaltung: Jede Organisation sieht nur eigene
 * Prompts, Testfaelle und Evaluationen. Fremde IDs liefern 404 (kein
 * Existenz-Leak), clearHistory loescht nur eigene Eintraege. Demo-Seeds
 * enthalten zwei Organisationen, deren Dokumente vor der Trennung (V22) auf
 * dieselbe globale Prompt-Version zeigten.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:prompttenant;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class PromptTenantIsolationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    /**
     * Mandant B hat in den Seeds keinen Admin - fuer die Tests wird einer
     * angelegt (Anmeldung laeuft ueber gemockte Authentifizierung, Hash egal).
     */
    private RequestPostProcessor asAdminB() {
        if (appUserRepository.findByUsername("adminB").isEmpty()) {
            Organisation orgB = appUserRepository.findByUsername("therapeutB").orElseThrow()
                .getOrganisation();
            appUserRepository.save(new AppUser(orgB, "adminB", "test", "Admin B", AppUserRole.ADMIN));
        }
        return as("adminB");
    }

    private JsonNode bodyOf(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode promptList(RequestPostProcessor user) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/admin/prompts").with(user))
            .andExpect(status().isOk())
            .andReturn();
        return bodyOf(result);
    }

    private long ownPromptId(RequestPostProcessor user, String name, int version) throws Exception {
        for (JsonNode entry : promptList(user)) {
            if (name.equals(entry.get("name").asText()) && version == entry.get("version").asInt()) {
                return entry.get("id").asLong();
            }
        }
        throw new IllegalStateException("Eigener Prompt " + name + " v" + version + " fehlt");
    }

    private JsonNode testCaseList(RequestPostProcessor user) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/admin/evaluations/test-cases").with(user))
            .andExpect(status().isOk())
            .andReturn();
        return bodyOf(result);
    }

    private long ownTestCaseId(RequestPostProcessor user, String testKey) throws Exception {
        for (JsonNode entry : testCaseList(user)) {
            if (testKey.equals(entry.get("testKey").asText())) {
                return entry.get("id").asLong();
            }
        }
        throw new IllegalStateException("Eigener Testfall " + testKey + " fehlt");
    }

    private JsonNode evaluationList(RequestPostProcessor user) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/admin/evaluations").with(user))
            .andExpect(status().isOk())
            .andReturn();
        return bodyOf(result);
    }

    private long createManualEvaluation(RequestPostProcessor admin, long promptId, long testCaseId)
        throws Exception {
        MvcResult result = mockMvc.perform(post("/api/admin/prompts/" + promptId + "/evaluations")
                .with(admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"testCaseId\":" + testCaseId
                    + ",\"manualScore\":4,\"reviewerNote\":\"Mandantentest\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.regressionStatus").value("MANUAL"))
            .andReturn();
        return bodyOf(result).get("id").asLong();
    }

    @Test
    void organisationsSeeOnlyOwnPrompts() throws Exception {
        JsonNode listA = promptList(as("admin"));
        JsonNode listB = promptList(asAdminB());
        assertThat(listA.size()).isPositive();
        assertThat(listB.size()).isPositive();

        Set<Long> idsA = new HashSet<>();
        listA.forEach(e -> idsA.add(e.get("id").asLong()));
        Set<Long> idsB = new HashSet<>();
        listB.forEach(e -> idsB.add(e.get("id").asLong()));
        assertThat(idsA).doesNotContainAnyElementsOf(idsB);

        // Beide Mandanten behalten ihren Katalog (Migrierte Klone, gleiche Namen).
        assertThat(listA.toString()).contains("Dokumentation Physiotherapie");
        assertThat(listB.toString()).contains("Dokumentation Physiotherapie");
    }

    @Test
    void foreignPromptIdsYieldNotFound() throws Exception {
        long promptA = ownPromptId(as("admin"), "Dokumentation Physiotherapie", 1);
        long promptB = ownPromptId(asAdminB(), "Dokumentation Physiotherapie", 1);
        assertThat(promptA).isNotEqualTo(promptB);

        // Lesen fremder Versionen -> 404 statt Leak.
        mockMvc.perform(get("/api/admin/prompts/" + promptA).with(asAdminB()))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/admin/prompts/" + promptB).with(as("admin")))
            .andExpect(status().isNotFound());

        // Aendern fremder Versionen -> 404 (kein Fork, kein Flag-Wechsel).
        mockMvc.perform(put("/api/admin/prompts/" + promptA).with(asAdminB())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Dokumentation Physiotherapie\",\"content\":\"Cross-Tenant\",\"active\":false}"))
            .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/admin/prompts/" + promptB + "/optimize").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isNotFound());

        // Unbekannte ID bleibt 404 (kein Unterschied zu fremder ID erkennbar).
        mockMvc.perform(get("/api/admin/prompts/999999").with(as("admin")))
            .andExpect(status().isNotFound());
    }

    @Test
    void promptCreationIsOrganisationScoped() throws Exception {
        String name = "Mandanten-Prompt-" + UUID.randomUUID().toString().substring(0, 8);
        MvcResult created = mockMvc.perform(post("/api/admin/prompts").with(asAdminB())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":" + objectMapper.writeValueAsString(name)
                    + ",\"content\":\"Nur Mandant B\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        long id = bodyOf(created).get("id").asLong();

        assertThat(promptList(asAdminB()).toString()).contains(name);
        assertThat(promptList(as("admin")).toString()).doesNotContain(name);
        mockMvc.perform(get("/api/admin/prompts/" + id).with(as("admin")))
            .andExpect(status().isNotFound());
    }

    @Test
    void evaluationWorkflowIsOrganisationScoped() throws Exception {
        long promptA = ownPromptId(as("admin"), "Dokumentation Physiotherapie", 1);
        long promptB = ownPromptId(asAdminB(), "Dokumentation Physiotherapie", 1);
        long caseA = ownTestCaseId(as("admin"), "KNIE_SCHMERZ");
        long caseB = ownTestCaseId(asAdminB(), "KNIE_SCHMERZ");
        assertThat(caseA).isNotEqualTo(caseB);

        // Testfall-Listen sind getrennt (je 3 Eintraege, disjunkte IDs).
        assertThat(testCaseList(as("admin")).size()).isEqualTo(3);
        assertThat(testCaseList(asAdminB()).size()).isEqualTo(3);

        long evalA = createManualEvaluation(as("admin"), promptA, caseA);

        // Mandant B sieht die Evaluation von A nicht ...
        for (JsonNode entry : evaluationList(asAdminB())) {
            assertThat(entry.get("id").asLong()).isNotEqualTo(evalA);
        }
        // ... und kann sie weder bewerten noch uebernehmen ...
        mockMvc.perform(put("/api/admin/evaluations/" + evalA + "/score").with(asAdminB())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"manualScore\":1,\"note\":\"Cross-Tenant\"}"))
            .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/admin/evaluations/" + evalA + "/accept").with(asAdminB())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"Cross-Tenant\"}"))
            .andExpect(status().isNotFound());
        // ... noch auf fremdem Prompt oder mit fremdem Testfall anlegen.
        mockMvc.perform(post("/api/admin/prompts/" + promptA + "/evaluations").with(asAdminB())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"testCaseId\":" + caseB + ",\"manualScore\":4}"))
            .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/admin/prompts/" + promptB + "/evaluations").with(asAdminB())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"testCaseId\":" + caseA + ",\"manualScore\":4}"))
            .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/admin/evaluations/test-cases/" + caseA).with(asAdminB())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedOutput\":\"Cross-Tenant\"}"))
            .andExpect(status().isNotFound());
    }

    @Test
    void clearHistoryDeletesOnlyOwnEvaluations() throws Exception {
        long promptA = ownPromptId(as("admin"), "Dokumentation Physiotherapie", 1);
        long promptB = ownPromptId(asAdminB(), "Dokumentation Physiotherapie", 1);
        long evalA = createManualEvaluation(as("admin"), promptA,
            ownTestCaseId(as("admin"), "RUECKEN_AKUT"));
        long evalB = createManualEvaluation(asAdminB(), promptB,
            ownTestCaseId(asAdminB(), "RUECKEN_AKUT"));

        int sizeBeforeA = evaluationList(as("admin")).size();
        assertThat(sizeBeforeA).isPositive();

        MvcResult cleared = mockMvc.perform(delete("/api/admin/evaluations/history").with(as("admin")))
            .andExpect(status().isOk())
            .andReturn();
        // Genau die eigenen Eintraege wurden gezaehlt und geloescht.
        assertThat(bodyOf(cleared).get("deleted").asLong()).isEqualTo(sizeBeforeA);

        assertThat(evaluationList(as("admin")).size()).isZero();
        boolean evalBIntact = false;
        for (JsonNode entry : evaluationList(asAdminB())) {
            if (entry.get("id").asLong() == evalB) {
                evalBIntact = true;
            }
            assertThat(entry.get("id").asLong()).isNotEqualTo(evalA);
        }
        assertThat(evalBIntact).isTrue();
    }

    @Test
    void promptOptionsAndGenerateAreOrganisationScoped() throws Exception {
        long promptA = ownPromptId(as("admin"), "Dokumentation Physiotherapie", 1);

        // Therapeut B sieht in der Auswahl nur eigene Prompts (Metadaten only).
        MvcResult options = mockMvc.perform(get("/api/admin/prompts/options").with(as("therapeutB")))
            .andExpect(status().isOk())
            .andReturn();
        for (JsonNode entry : bodyOf(options)) {
            assertThat(entry.get("id").asLong()).isNotEqualTo(promptA);
        }
        assertThat(options.getResponse().getContentAsString()).doesNotContain("\"content\"");

        // Generierung mit fremder Version -> 404 ...
        mockMvc.perform(post("/api/patients/4/documents/generate").with(as("therapeutB"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"Cross-Tenant-Notizen.\",\"promptVersionId\":" + promptA + "}"))
            .andExpect(status().isNotFound());

        // ... ohne Wahl gilt der eigene aktive Prompt (Klon mit gleicher Nummer).
        mockMvc.perform(post("/api/patients/4/documents/generate").with(as("therapeutB"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"Regulaere Notizen Mandant B.\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.promptVersion").value("Dokumentation Physiotherapie v1"));
    }

    @Test
    void documentHistoryKeepsOwnPromptLabelAfterMigration() throws Exception {
        // Beide Mandanten behielten durch Klon+Remap (V22) ihre Historie.
        mockMvc.perform(get("/api/patients/1/documents").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].promptVersion").value("Dokumentation Physiotherapie v1"));
        mockMvc.perform(get("/api/patients/4/documents").with(as("therapeutB")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].promptVersion").value("Dokumentation Physiotherapie v1"));
    }
}
