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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.admin.domain.PromptEvaluation;
import at.jtphysio.admin.domain.PromptEvaluationRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:proomeval;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class PromptEvaluationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private PromptEvaluationRepository evaluationRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void seededTestCasesAreListed() throws Exception {
        mockMvc.perform(get("/api/admin/evaluations/test-cases").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3));
    }

    private PromptEvaluation ownEvaluation(String status) {
        PromptEvaluation evaluation = new PromptEvaluation(1L, 1L, "test-model",
            "Output ohne erwartete Marker", status, null);
        evaluation.setOrganisation(appUserRepository.findByUsername("admin").orElseThrow()
            .getOrganisation());
        return evaluationRepository.save(evaluation);
    }

    @Test
    void scoreReviewerCannotBeSpoofed() throws Exception {
        PromptEvaluation eval = ownEvaluation("FAIL");

        mockMvc.perform(put("/api/admin/evaluations/" + eval.getId() + "/score")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"manualScore\":4,\"reviewer\":\"fremder-benutzer\",\"note\":\"x\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.reviewer").value("admin"));
    }

    @Test
    void regressionRunProducesPassResultsAndScoringWorks() throws Exception {
        MvcResult run = mockMvc.perform(post("/api/admin/evaluations/run")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3))
            .andReturn();
        JsonNode evaluations = objectMapper.readTree(run.getResponse().getContentAsString());
        for (JsonNode evaluation : evaluations) {
            org.assertj.core.api.Assertions.assertThat(evaluation.get("regressionStatus").asText())
                .isEqualTo("PASS");
            org.assertj.core.api.Assertions.assertThat(evaluation.get("model").asText())
                .isEqualTo("mock-doc");
            org.assertj.core.api.Assertions.assertThat(evaluation.get("missingMarkers").isEmpty())
                .isTrue();
        }
        long evaluationId = evaluations.get(0).get("id").asLong();

        mockMvc.perform(put("/api/admin/evaluations/" + evaluationId + "/score")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"manualScore\":5,\"note\":\"strukturiert und vollstaendig\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.manualScore").value(5))
            .andExpect(jsonPath("$.reviewer").value("admin"));
    }

    @Test
    void failedRegressionCanBeAcceptedAsValid() throws Exception {
        PromptEvaluation fail = ownEvaluation("FAIL");

        mockMvc.perform(put("/api/admin/evaluations/" + fail.getId() + "/accept")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"neues Modell, Struktur fachlich ok\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.regressionStatus").value("ACCEPTED"))
            .andExpect(jsonPath("$.reviewer").value("admin"))
            .andExpect(jsonPath("$.note").value("neues Modell, Struktur fachlich ok"));
    }

    @Test
    void acceptNonFailedRegressionConflicts() throws Exception {
        MvcResult run = mockMvc.perform(post("/api/admin/evaluations/run")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1}"))
            .andExpect(status().isOk())
            .andReturn();
        long evaluationId = objectMapper.readTree(run.getResponse().getContentAsString())
            .get(0).get("id").asLong();

        mockMvc.perform(put("/api/admin/evaluations/" + evaluationId + "/accept")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"sinnlos bei PASS\"}"))
            .andExpect(status().isConflict());
    }

    @Test
    void testCaseMarkersCanBeUpdated() throws Exception {
        mockMvc.perform(put("/api/admin/evaluations/test-cases/1")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedOutput\":\"Befund;Empfehlung\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(1))
            .andExpect(jsonPath("$.expectedOutput").value("Befund;Empfehlung"));

        mockMvc.perform(get("/api/admin/evaluations/test-cases").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].expectedOutput").value("Befund;Empfehlung"));
    }

    @Test
    void updateUnknownTestCaseYieldsNotFound() throws Exception {
        mockMvc.perform(put("/api/admin/evaluations/test-cases/9999")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedOutput\":\"X\"}"))
            .andExpect(status().isNotFound());
    }

    @Test
    void acceptedOutputIsCarriedForwardToNextRun() throws Exception {
        MvcResult cases = mockMvc.perform(get("/api/admin/evaluations/test-cases").with(as("admin")))
            .andExpect(status().isOk())
            .andReturn();
        String original = objectMapper.readTree(cases.getResponse().getContentAsString())
            .get(0).get("expectedOutput").asText();
        try {
            mockMvc.perform(put("/api/admin/evaluations/test-cases/1")
                    .with(as("admin"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"expectedOutput\":\"Unbekannter-Marker-XYZ\"}"))
                .andExpect(status().isOk());

            MvcResult run1 = mockMvc.perform(post("/api/admin/evaluations/run")
                    .with(as("admin"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"promptVersionId\":1}"))
                .andExpect(status().isOk())
                .andReturn();
            long failId = latestIdForTestCase(
                objectMapper.readTree(run1.getResponse().getContentAsString()), 1L);
            mockMvc.perform(put("/api/admin/evaluations/" + failId + "/accept")
                    .with(as("admin"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"note\":\"Modellwechsel ok\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.regressionStatus").value("ACCEPTED"));

            MvcResult run2 = mockMvc.perform(post("/api/admin/evaluations/run")
                    .with(as("admin"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"promptVersionId\":1}"))
                .andExpect(status().isOk())
                .andReturn();
            JsonNode run2Node = objectMapper.readTree(run2.getResponse().getContentAsString());
            JsonNode carried = null;
            for (JsonNode e : run2Node) {
                if (e.get("testCaseId").asLong() == 1L && e.get("id").asLong() != failId) {
                    carried = e;
                }
            }
            org.assertj.core.api.Assertions.assertThat(carried).isNotNull();
            org.assertj.core.api.Assertions.assertThat(carried.get("regressionStatus").asText())
                .isEqualTo("ACCEPTED");
            org.assertj.core.api.Assertions.assertThat(carried.get("reviewer").asText())
                .isEqualTo("admin");
            org.assertj.core.api.Assertions.assertThat(carried.get("note").asText())
                .contains("Automatisch uebernommen");
        } finally {
            mockMvc.perform(put("/api/admin/evaluations/test-cases/1")
                    .with(as("admin"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.createObjectNode().put("expectedOutput", original).toString()))
                .andExpect(status().isOk());
        }
    }

    private static long latestIdForTestCase(JsonNode evaluations, long testCaseId) {
        long id = -1;
        for (JsonNode e : evaluations) {
            if (e.get("testCaseId").asLong() == testCaseId) {
                id = Math.max(id, e.get("id").asLong());
            }
        }
        return id;
    }

    @Test
    void evaluationsAreAdminOnly() throws Exception {
        mockMvc.perform(get("/api/admin/evaluations").with(as("therapeut")))
            .andExpect(status().isForbidden());
    }

    @Test
    void manualEvaluationCanBeCapturedPerPromptVersion() throws Exception {
        mockMvc.perform(post("/api/admin/prompts/1/evaluations")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"testCaseId\":1,\"manualScore\":4,\"reviewerNote\":\"gute Struktur\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.regressionStatus").value("MANUAL"))
            .andExpect(jsonPath("$.manualScore").value(4))
            .andExpect(jsonPath("$.note").value("gute Struktur"))
            .andExpect(jsonPath("$.reviewer").value("admin"));

        mockMvc.perform(get("/api/admin/prompts/1/evaluations").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].manualScore").value(4));
    }

    @Test
    void runCurrentEvaluatesActivePromptAgainstSeededCases() throws Exception {
        MvcResult run = mockMvc.perform(post("/api/admin/evaluations/run-current")
                .with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3))
            .andReturn();
        JsonNode results = objectMapper.readTree(run.getResponse().getContentAsString());
        for (JsonNode result : results) {
            org.assertj.core.api.Assertions.assertThat(result.get("testKey").asText()).isNotBlank();
            org.assertj.core.api.Assertions.assertThat(result.get("expectedOutput").asText()).isNotBlank();
            org.assertj.core.api.Assertions.assertThat(result.get("actualOutput").asText()).isNotBlank();
            org.assertj.core.api.Assertions.assertThat(result.get("pass").asBoolean()).isTrue();
            org.assertj.core.api.Assertions.assertThat(result.get("score").asInt()).isEqualTo(5);
        }
    }
}
