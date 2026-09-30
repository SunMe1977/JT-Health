package at.jtphysio.ai;

/**
 * Ergebnis eines KI-Aufrufs. {@code finishReason} ist die Abschlussinformation
 * des Providers ("stop" bei vollstaendiger Antwort); nur vollstaendige
 * Antworten werden zu Entwuerfen, alles andere scheitert bereits im Client
 * mit verstaendlicher Meldung (siehe OpenAiChatClientSupport).
 */
public record AiResult(String provider, String model, String content, String finishReason) {
}
