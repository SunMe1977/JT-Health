package at.jtphysio.ai;

import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;

@Component
public class AiClientFactory {

    private final String activeProvider;
    private final Map<String, DocumentAiClient> clients;

    public AiClientFactory(@Value("${app.ai.provider}") String activeProvider,
                           java.util.List<DocumentAiClient> clients) {
        this.activeProvider = activeProvider == null ? "mock" : activeProvider.trim().toLowerCase();
        this.clients = clients.stream().collect(Collectors.toUnmodifiableMap(
            DocumentAiClient::name, Function.identity()));
        if (!this.clients.containsKey(this.activeProvider)) {
            throw new IllegalStateException("Unbekannter AI-Provider: " + activeProvider
                + " (verfuegbar: " + String.join(",", this.clients.keySet()) + ")");
        }
    }

    public DocumentAiClient current() {
        return byName(activeProvider);
    }

    public String activeProviderName() {
        return activeProvider;
    }

    public DocumentAiClient byName(String name) {
        DocumentAiClient client = clients.get(name);
        if (client == null) {
            throw new IllegalStateException("Unbekannter AI-Provider: " + name);
        }
        return client;
    }
}
