package at.jtphysio.ai;

import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class KiloAiClient implements DocumentAiClient {

    private final RestClient restClient;
    private final String apiKey;
    private final KiloModelCatalog modelCatalog;

    public KiloAiClient(@Value("${app.ai.kilo.base-url}") String baseUrl,
                        @Value("${app.ai.kilo.api-key}") String apiKey,
                        KiloModelCatalog modelCatalog,
                        @Value("${app.ai.connect-timeout}") int connectTimeout,
                        @Value("${app.ai.read-timeout}") int readTimeout) {
        this.apiKey = apiKey;
        this.modelCatalog = modelCatalog;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(connectTimeout);
        factory.setReadTimeout(readTimeout);
        this.restClient = RestClient.builder()
            .baseUrl(baseUrl.replaceAll("/+$", ""))
            .requestFactory(factory)
            .build();
    }

    @Override
    public String name() {
        return "kilo";
    }

    @Override
    public AiResult generate(AiRequest request) {
        return generate(request, null);
    }

    public AiResult generate(AiRequest request, String modelOverride) {
        String model = modelCatalog.resolve(modelOverride);
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalStateException("KILO_API_KEY ist nicht gesetzt");
        }
        String system = request.promptContent();
        String user = "Patient/in: " + request.patientName() + "\n\nBehandlungsnotizen:\n" + request.sourceNotes();
        ChatResponse response = AiProviderErrors.call(name(), () -> restClient.post()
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
            throw new IllegalStateException("Keine Antwort von Kilo erhalten");
        }
        return new AiResult(name(), model, response.choices().get(0).message().content());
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
