package at.jtphysio.admin.api;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.web.server.ResponseStatusException;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.AiRequest;
import at.jtphysio.ai.AiResult;
import at.jtphysio.ai.DocumentAiClient;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Transienter Provider-Fehler (z. B. 502/Rate-Limit bei Free-Modellen) wird einmal
 * wiederholt, statt sofort als ERROR zu gelten. Echte Client-Fehler (4xx) nicht.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:evalretry;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class EvaluationRetryTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @MockBean
    private AiClientFactory aiClientFactory;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void transient502IsRetriedAndPasses() throws Exception {
        DocumentAiClient flaky = org.mockito.Mockito.mock(DocumentAiClient.class);
        when(flaky.name()).thenReturn("mock");
        // Provide output that includes ALL relevant entities from the first test case (KNIE_SCHMERZ)
        // Input: "Patient klagt ueber Schmerzen im linken Knie beim Treppensteigen nach Laufbelastung. 
        //         Heute Mobilisation und Krafstraining durchgefuehrt. Uebungen werden gut vertragen."
        String goodOutput = "1. Befund / Anamnese\n"
            + "Patient klagt ueber Schmerzen im linken Knie beim Treppensteigen nach Laufbelastung.\n"
            + "2. Behandlung / Massnahmen\n"
            + "Mobilisation und Krafstraining durchgefuehrt.\n"
            + "3. Verlauf und Reaktion des Patienten\n"
            + "Uebungen werden gut vertragen.\n"
            + "4. Empfehlung / naechste Schritte\n"
            + "Uebungsprogramm fortsetzen, Belastung schrittweise steigern.";
        when(flaky.generate(any(AiRequest.class), any()))
            .thenThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Proxy Timeout"))
            .thenAnswer(inv -> new AiResult("mock", "mock-doc", goodOutput, "stop"));
        when(aiClientFactory.current()).thenReturn(flaky);

        String json = mockMvc.perform(post("/api/admin/evaluations/run")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3))
            .andReturn().getResponse().getContentAsString();

        JsonNode evaluations = objectMapper.readTree(json);
        // Erster Testfall schlug einmal fehl und wurde wiederholt → PASS statt ERROR.
        org.assertj.core.api.Assertions.assertThat(evaluations.get(0).get("regressionStatus").asText())
            .isEqualTo("PASS");
        org.assertj.core.api.Assertions.assertThat(evaluations.get(0).get("model").asText())
            .isEqualTo("mock-doc");
    }

    @Test
    void persistentFailureStillBecomesErrorWithRetryNote() throws Exception {
        DocumentAiClient broken = org.mockito.Mockito.mock(DocumentAiClient.class);
        when(broken.name()).thenReturn("mock");
        when(broken.generate(any(AiRequest.class), any()))
            .thenThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Proxy Timeout"));
        when(aiClientFactory.current()).thenReturn(broken);

        String json = mockMvc.perform(post("/api/admin/evaluations/run")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1}"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();

        JsonNode evaluations = objectMapper.readTree(json);
        org.assertj.core.api.Assertions.assertThat(evaluations.get(0).get("regressionStatus").asText())
            .isEqualTo("ERROR");
        org.assertj.core.api.Assertions.assertThat(evaluations.get(0).get("note").asText())
            .contains("(trotz Wiederholung)");
    }

    @Test
    void clientErrorIsNotRetried() throws Exception {
        DocumentAiClient broken = org.mockito.Mockito.mock(DocumentAiClient.class);
        when(broken.name()).thenReturn("mock");
        when(broken.generate(any(AiRequest.class), any()))
            .thenThrow(new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unbekanntes Kilo-Modell: x"));
        when(aiClientFactory.current()).thenReturn(broken);

        String json = mockMvc.perform(post("/api/admin/evaluations/run")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1}"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();

        JsonNode evaluations = objectMapper.readTree(json);
        org.assertj.core.api.Assertions.assertThat(evaluations.get(0).get("regressionStatus").asText())
            .isEqualTo("ERROR");
        org.assertj.core.api.Assertions.assertThat(evaluations.get(0).get("note").asText())
            .doesNotContain("(trotz Wiederholung)");
    }
}
