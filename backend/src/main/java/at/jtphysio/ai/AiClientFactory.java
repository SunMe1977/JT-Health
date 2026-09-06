package at.jtphysio.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class AiClientFactory {

    private final String activeProvider;
    private final MockAiClient mockAiClient;
    private final DeepSeekAiClient deepSeekAiClient;

    public AiClientFactory(@Value("${app.ai.provider}") String activeProvider,
                           MockAiClient mockAiClient,
                           DeepSeekAiClient deepSeekAiClient) {
        this.activeProvider = activeProvider;
        this.mockAiClient = mockAiClient;
        this.deepSeekAiClient = deepSeekAiClient;
    }

    public DocumentAiClient current() {
        return switch (activeProvider) {
            case "deepseek" -> deepSeekAiClient;
            case "mock" -> mockAiClient;
            default -> throw new IllegalStateException("Unbekannter AI-Provider: " + activeProvider);
        };
    }
}
