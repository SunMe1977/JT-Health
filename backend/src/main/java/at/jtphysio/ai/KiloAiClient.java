package at.jtphysio.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class KiloAiClient extends OpenAiChatClientSupport {

    private final KiloModelCatalog modelCatalog;

    public KiloAiClient(@Value("${app.ai.kilo.base-url}") String baseUrl,
                        @Value("${app.ai.kilo.api-key}") String apiKey,
                        KiloModelCatalog modelCatalog,
                        @Value("${app.ai.connect-timeout}") int connectTimeout,
                        @Value("${app.ai.read-timeout}") int readTimeout) {
        super(baseUrl, apiKey, connectTimeout, readTimeout);
        this.modelCatalog = modelCatalog;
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
        String system = request.promptContent();
        String user = "Patient/in: " + request.patientName() + "\n\nBehandlungsnotizen:\n" + request.sourceNotes();
        return postChat(name(), model, system, user);
    }
}
