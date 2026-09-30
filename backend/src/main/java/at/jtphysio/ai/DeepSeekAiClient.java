package at.jtphysio.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class DeepSeekAiClient extends OpenAiChatClientSupport {

    private final String model;
    private final PromptInjectionGuard injectionGuard;

    public DeepSeekAiClient(@Value("${app.ai.deepseek.base-url}") String baseUrl,
                            @Value("${app.ai.deepseek.api-key}") String apiKey,
                            @Value("${app.ai.deepseek.model}") String model,
                            PromptInjectionGuard injectionGuard,
                            @Value("${app.ai.connect-timeout}") int connectTimeout,
                            @Value("${app.ai.read-timeout}") int readTimeout) {
        super(baseUrl, apiKey, connectTimeout, readTimeout);
        this.model = model;
        this.injectionGuard = injectionGuard;
    }

    @Override
    public String name() {
        return "deepseek";
    }

    @Override
    public AiResult generate(AiRequest request) {
        requireApiKey("DEEPSEEK_API_KEY");
        // Verbindliche Regeln (System-Rolle) strikt getrennt von nicht
        // vertrauenswuerdigen Eingabedaten (Nutzer-Rolle, gerahmt).
        String system = injectionGuard.systemMessage(request.promptContent());
        String user = injectionGuard.userMessage(request.patientName(), request.sourceNotes());
        return postChat(name(), model, system, user);
    }
}
