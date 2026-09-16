package at.jtphysio.admin.api;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Asynchrone Regressionslaeufe: POST antwortet sofort mit 202 + Ticket
 * (kein Proxy-Timeout bei langsamen KI-Aufrufen), Status per Polling.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:evalrun;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class EvaluationRunAsyncTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private ObjectMapper objectMapper;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void asyncRunReturnsTicketImmediatelyAndCompletes() throws Exception {
        MvcResult started = mockMvc.perform(post("/api/admin/evaluations/run-async").with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1}"))
            .andExpect(status().isAccepted())
            .andExpect(jsonPath("$.runId").isString())
            .andExpect(jsonPath("$.status").value("RUNNING"))
            .andReturn();
        String runId = objectMapper.readTree(started.getResponse().getContentAsString())
            .get("runId").asText();

        // Mock-Provider ist schnell: Lauf muss in wenigen Sekunden DONE sein.
        JsonNode state = null;
        long deadline = System.currentTimeMillis() + 60_000;
        do {
            Thread.sleep(500);
            MvcResult polled = mockMvc.perform(get("/api/admin/evaluations/runs/" + runId).with(as("admin")))
                .andExpect(status().isOk())
                .andReturn();
            state = objectMapper.readTree(polled.getResponse().getContentAsString());
        } while ("RUNNING".equals(state.get("status").asText()) && System.currentTimeMillis() < deadline);

        org.assertj.core.api.Assertions.assertThat(state.get("status").asText()).isEqualTo("DONE");
        org.assertj.core.api.Assertions.assertThat(state.get("total").asInt()).isPositive();
        org.assertj.core.api.Assertions.assertThat(state.get("done").asInt())
            .isEqualTo(state.get("total").asInt());
    }

    @Test
    void unknownRunIdIs404() throws Exception {
        mockMvc.perform(get("/api/admin/evaluations/runs/does-not-exist").with(as("admin")))
            .andExpect(status().isNotFound());
    }

    @Test
    void therapeutCannotStartAsyncRun() throws Exception {
        mockMvc.perform(post("/api/admin/evaluations/run-async").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"promptVersionId\":1}"))
            .andExpect(status().isForbidden());
    }
}
