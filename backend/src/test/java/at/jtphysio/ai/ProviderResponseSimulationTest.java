package at.jtphysio.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.web.server.ResponseStatusException;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;

import at.jtphysio.patient.domain.DocumentationRepository;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

/**
 * Simulierter Provider ueber lokalem HTTP-Server (JDK-bordmittel, kein Netz):
 * gueltige und fehlerhafte Antworten (429, 5xx, Timeout, Trunkierung,
 * Ablehnung) gegen den echten {@link DeepSeekAiClient} inkl. Retry-Mapping
 * sowie Generierungs-Flow (kein Entwurf bei Fehlern, Notizen erhalten).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:providerresp;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class ProviderResponseSimulationTest {

    private static final String API_KEY = "SECRET-KEY-123";
    private static final String NOTES = "Geheime-Notiz-XYZ ueber Knieschmerzen.";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private DocumentationRepository documentationRepository;

    @MockBean
    private AiClientFactory aiClientFactory;

    private final PromptInjectionGuard guard = new PromptInjectionGuard();

    private HttpServer server;
    private String baseUrl;

    private volatile int statusToSend = 200;
    private volatile String bodyToSend = "{}";
    private volatile String retryAfter;
    private volatile long delayMs;

    @BeforeEach
    void startStubServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(Executors.newCachedThreadPool(r -> {
            Thread thread = new Thread(r);
            thread.setDaemon(true);
            return thread;
        }));
        server.createContext("/chat/completions", exchange -> {
            try {
                if (delayMs > 0) {
                    Thread.sleep(delayMs);
                }
                if (retryAfter != null) {
                    exchange.getResponseHeaders().add("Retry-After", retryAfter);
                }
                byte[] body = bodyToSend.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(statusToSend, body.length);
                try (OutputStream out = exchange.getResponseBody()) {
                    out.write(body);
                }
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } finally {
                exchange.close();
            }
        });
        server.start();
        baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
        statusToSend = 200;
        bodyToSend = "{}";
        retryAfter = null;
        delayMs = 0;
    }

    @AfterEach
    void stopStubServer() {
        if (server != null) {
            server.stop(0);
        }
    }

    private DeepSeekAiClient client(int readTimeoutMs) {
        return new DeepSeekAiClient(baseUrl, API_KEY, "stub-model", guard, 1000, readTimeoutMs);
    }

    private static String chatBody(String content, String finishReason) {
        String safeContent = content == null ? "null"
            : "\"" + content.replace("\\", "\\\\").replace("\"", "\\\"")
                .replace("\n", "\\n") + "\"";
        return "{\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":" + safeContent + "},"
            + "\"finish_reason\":" + (finishReason == null ? "null" : "\"" + finishReason + "\"")
            + "}]}";
    }

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void validStopResponseYieldsResult() {
        bodyToSend = chatBody("Strukturierter Entwurf", "stop");
        AiResult result = client(2000).generate(new AiRequest("PT-X", NOTES, "Prompt"));
        assertThat(result.content()).isEqualTo("Strukturierter Entwurf");
        assertThat(result.finishReason()).isEqualTo("stop");
        assertThat(result.model()).isEqualTo("stub-model");
    }

    @Test
    void truncatedResponseFailsWithoutLeakingSecretsOrNotes() {
        bodyToSend = chatBody("Angefangen, aber", "length");
        assertThatThrownBy(() -> client(2000).generate(new AiRequest("PT-X", NOTES, "Prompt")))
            .isInstanceOf(ResponseStatusException.class)
            .hasFieldOrPropertyWithValue("status", HttpStatus.BAD_GATEWAY)
            .hasMessageContaining("Tokenlimit")
            .hasMessageNotContaining(API_KEY)
            .hasMessageNotContaining(NOTES);
    }

    @Test
    void refusedResponseFails() {
        bodyToSend = "{\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":null,"
            + "\"refusal\":\"blocked\"},\"finish_reason\":\"stop\"}]}";
        assertThatThrownBy(() -> client(2000).generate(new AiRequest("PT-X", NOTES, "Prompt")))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("verweigert");
    }

    @Test
    void errorObjectResponseFails() {
        bodyToSend = "{\"error\":{\"message\":\"bad key\",\"type\":\"auth\",\"code\":401}}";
        assertThatThrownBy(() -> client(2000).generate(new AiRequest("PT-X", NOTES, "Prompt")))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("abgelehnt")
            .hasMessageNotContaining("bad key");
    }

    @Test
    void rateLimit429MapsToTooManyRequests() {
        statusToSend = 429;
        retryAfter = "1";
        bodyToSend = "{\"error\":{\"message\":\"slow down\"}}";
        assertThatThrownBy(() -> client(2000).generate(new AiRequest("PT-X", NOTES, "Prompt")))
            .isInstanceOf(ResponseStatusException.class)
            .hasFieldOrPropertyWithValue("status", HttpStatus.TOO_MANY_REQUESTS)
            .hasMessageContaining("Rate-Limit")
            .hasMessageNotContaining(API_KEY);
    }

    @Test
    void serverError500MapsToBadGateway() {
        statusToSend = 500;
        bodyToSend = "interner Provider-Fehler mit SECRET-KEY-123 im Body";
        assertThatThrownBy(() -> client(2000).generate(new AiRequest("PT-X", NOTES, "Prompt")))
            .isInstanceOf(ResponseStatusException.class)
            .hasFieldOrPropertyWithValue("status", HttpStatus.BAD_GATEWAY)
            .hasMessageNotContaining(API_KEY)
            .hasMessageNotContaining("interner Provider-Fehler");
    }

    @Test
    void timeoutMapsToGatewayTimeout() {
        bodyToSend = chatBody("zu spaet", "stop");
        delayMs = 3000;
        assertThatThrownBy(() -> client(500).generate(new AiRequest("PT-X", NOTES, "Prompt")))
            .isInstanceOf(ResponseStatusException.class)
            .hasFieldOrPropertyWithValue("status", HttpStatus.GATEWAY_TIMEOUT)
            .hasMessageContaining("Timeout");
    }

    @Test
    void truncatedGenerateFailsWithoutDraftAndKeepsNotes() throws Exception {
        bodyToSend = chatBody("Angefangen, aber", "length");
        DeepSeekAiClient stub = client(2000);
        when(aiClientFactory.current()).thenReturn(stub);
        long before = documentationRepository.count();

        MvcResult failed = mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(as("therapeut"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(java.util.Map.of("sourceNotes", NOTES))))
            .andExpect(status().isBadGateway())
            .andReturn();
        String message = failed.getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(message).contains("Tokenlimit");
        org.assertj.core.api.Assertions.assertThat(message).doesNotContain(API_KEY);
        // Kein Entwurf persistiert, keine Teildaten: Die Notizen bleiben
        // ausschliesslich im Client-Feld erhalten und gehen nicht verloren.
        org.assertj.core.api.Assertions.assertThat(documentationRepository.count()).isEqualTo(before);
    }

    @Test
    void validStubGenerateYieldsDraft() throws Exception {
        bodyToSend = chatBody("1. Befund / Anamnese\nKnieschmerzen.\n\n2. Behandlung / Massnahmen\n"
            + "Training.\n\n3. Verlauf und Reaktion des Patienten\nGut.\n\n"
            + "4. Empfehlung / naechste Schritte\nFortsetzen.", "stop");
        when(aiClientFactory.current()).thenReturn(client(2000));
        mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(as("therapeut"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(java.util.Map.of("sourceNotes", NOTES))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("DRAFT"));
    }
}
