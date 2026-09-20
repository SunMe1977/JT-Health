package at.jtphysio.ai;

import java.util.List;

import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * Gemeinsame Basis fuer OpenAI-kompatible Chat-Provider (Kilo, DeepSeek).
 * Vorher war RestClient-Aufbau, Request/Response-DTOs und Fehler-Mapping in
 * beiden Clients dupliziert – jetzt genau einmal hier.
 */
public abstract class OpenAiChatClientSupport implements DocumentAiClient {

    protected final RestClient restClient;
    protected final String apiKey;

    protected OpenAiChatClientSupport(String baseUrl, String apiKey, int connectTimeout, int readTimeout) {
        this.apiKey = apiKey;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(connectTimeout);
        factory.setReadTimeout(readTimeout);
        this.restClient = RestClient.builder()
            .baseUrl(baseUrl == null ? "" : baseUrl.replaceAll("/+$", ""))
            .requestFactory(factory)
            .build();
    }

    protected void requireApiKey(String envName) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalStateException(envName + " ist nicht gesetzt");
        }
    }

    protected AiResult postChat(String providerName, String model, String system, String user) {
        ChatResponse response = AiProviderErrors.call(providerName, () -> restClient.post()
            .uri("/chat/completions")
            .header("Authorization", "Bearer " + apiKey)
            .contentType(MediaType.APPLICATION_JSON)
            .body(new ChatRequest(model, List.of(
                new ChatMessage("system", system),
                new ChatMessage("user", user)
            ), 0.3, false))
            .retrieve()
            .body(ChatResponse.class));
        if (response == null || response.choices() == null || response.choices().isEmpty()) {
            throw new IllegalStateException("Keine Antwort von " + providerName + " erhalten");
        }
        return new AiResult(providerName, model, response.choices().get(0).message().content());
    }

    public record ChatRequest(String model, List<ChatMessage> messages, double temperature, boolean stream) {
    }

    public record ChatMessage(String role, String content) {
    }

    public record ChatResponse(List<Choice> choices) {
        public record Choice(ChatMessage message) {
        }
    }
}
