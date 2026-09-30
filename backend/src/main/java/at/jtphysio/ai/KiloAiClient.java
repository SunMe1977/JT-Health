package at.jtphysio.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class KiloAiClient extends OpenAiChatClientSupport {

    private final KiloModelCatalog modelCatalog;
    private final PromptInjectionGuard injectionGuard;

    public KiloAiClient(@Value("${app.ai.kilo.base-url}") String baseUrl,
                        @Value("${app.ai.kilo.api-key}") String apiKey,
                        KiloModelCatalog modelCatalog,
                        PromptInjectionGuard injectionGuard,
                        @Value("${app.ai.connect-timeout}") int connectTimeout,
                        @Value("${app.ai.read-timeout}") int readTimeout) {
        super(baseUrl, apiKey, connectTimeout, readTimeout);
        this.modelCatalog = modelCatalog;
        this.injectionGuard = injectionGuard;
    }

    @Override
    public String name() {
        return "kilo";
    }

    @Override
    public AiResult generate(AiRequest request) {
        return generate(request, null);
    }

    @Override
    public boolean supportsModelOverride() {
        return true;
    }

    @Override
    public AiResult generate(AiRequest request, String modelOverride) {
        String model = modelCatalog.resolve(modelOverride);
        requireApiKey("KILO_API_KEY");
        // Verbindliche Regeln (System-Rolle) strikt getrennt von nicht
        // vertrauenswuerdigen Eingabedaten (Nutzer-Rolle, gerahmt).
        String system = injectionGuard.systemMessage(request.promptContent());
        String user = injectionGuard.userMessage(request.patientName(), request.sourceNotes());
        return postChat(name(), model, system, user);
    }
}
