package at.jtphysio.ai;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Gemeinsame Basis fuer OpenAI-kompatible Chat-Provider (Kilo, DeepSeek).
 * Vorher war RestClient-Aufbau, Request/Response-DTOs und Fehler-Mapping in
 * beiden Clients dupliziert – jetzt genau einmal hier.
 *
 * <p>Technische Antwortvalidierung (ausdruecklich je Fall): Fehlende
 * Nachrichten, null-/Leer-Inhalte, Anbieter-Ablehnungen (HTTP-Fehler,
 * Fehler-Objekt in 200-Antworten, Verweigerung, Inhaltsfilter),
 * uebergrosse Antworten (nicht freigebbar) und wegen Tokenlimits abgebrochene
 * Ausgaben scheitern hier mit verstaendlicher, secret-freier Meldung – sie
 * werden niemals als reguläre Entwuerfe zurueckgegeben. Die Abschlussinformation
 * des Providers ({@code finish_reason}) wird in {@link AiResult} erfasst.
 */
public abstract class OpenAiChatClientSupport implements DocumentAiClient {

    /**
     * Obergrenze fuer Provider-Antworten: groessere Inhalte sind ohnehin nicht
     * freigebbar (Freigabe-Limit) und wuerden unvollstaendige Entwuerfe liefern.
     */
    static final int MAX_CONTENT_CHARS = 50_000;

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
        return validatedResult(providerName, model, response);
    }

    /**
     * Prueft die Provider-Antwort Fall fuer Fall. Wirft bei jedem Mangel eine
     * verstaendliche ResponseStatusException (feste Texte, keine
     * Provider-Inhalte, keine Secrets) – der Aufrufer speichert dann keinen
     * Entwurf, die eingegebenen Notizen bleiben im Client erhalten.
     */
    static AiResult validatedResult(String providerName, String model, ChatResponse response) {
        if (response == null) {
            throw providerError("KI-Antwort fehlt (leere Provider-Antwort). Bitte erneut versuchen.");
        }
        if (response.error() != null) {
            throw providerError("KI-Anbieter hat die Anfrage abgelehnt (Provider: " + providerName + ").");
        }
        if (response.choices() == null || response.choices().isEmpty()
            || response.choices().get(0) == null
            || response.choices().get(0).message() == null) {
            throw providerError(
                "KI-Antwort unvollständig (keine Nachricht erhalten). Bitte erneut versuchen.");
        }
        ChatMessage message = response.choices().get(0).message();
        if (message.refusal() != null && !message.refusal().isBlank()) {
            throw providerError("KI-Anbieter hat die Antwort verweigert."
                + " Bitte Eingabe prüfen und erneut versuchen.");
        }
        if (message.content() == null || message.content().isBlank()) {
            throw providerError("KI-Antwort leer. Bitte erneut versuchen.");
        }
        String finishReason = response.choices().get(0).finishReason();
        if ("length".equalsIgnoreCase(finishReason)) {
            throw providerError("KI-Antwort unvollständig (Tokenlimit erreicht)."
                + " Bitte kürzere Eingabe senden oder erneut versuchen.");
        }
        if ("content_filter".equalsIgnoreCase(finishReason)) {
            throw providerError("KI-Anbieter hat die Antwort abgelehnt (Inhaltsfilter)."
                + " Bitte Eingabe prüfen und erneut versuchen.");
        }
        if ("tool_calls".equalsIgnoreCase(finishReason)
            || "function_call".equalsIgnoreCase(finishReason)) {
            throw providerError(
                "KI-Antwort in unerwartetem Format. Bitte erneut versuchen.");
        }
        if (message.content().length() > MAX_CONTENT_CHARS) {
            throw providerError("KI-Antwort zu umfangreich (über " + MAX_CONTENT_CHARS + " Zeichen)"
                + " und damit nicht freigebbar. Bitte kürzere Eingabe senden.");
        }
        return new AiResult(providerName, model, message.content(),
            finishReason == null || finishReason.isBlank() ? "stop" : finishReason);
    }

    private static ResponseStatusException providerError(String message) {
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY, message);
    }

    public record ChatRequest(String model, List<ChatMessage> messages, double temperature, boolean stream) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record ChatMessage(String role, String content, String refusal) {
        public ChatMessage(String role, String content) {
            this(role, content, null);
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record ChatResponse(List<Choice> choices, ProviderError error) {
        public ChatResponse(List<Choice> choices) {
            this(choices, null);
        }

        public record Choice(ChatMessage message, @JsonProperty("finish_reason") String finishReason) {
        }

        public record ProviderError(String message, String type, String code) {
        }
    }
}
