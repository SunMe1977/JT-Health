package at.jtphysio.common;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Einheitliches API-Fehlerformat fuer die gesamte Applikation.
 * Alle vom GlobalExceptionHandler ausgelieferten Fehler nutzen diese Struktur,
 * damit das Frontend unabhaengig vom Fehlerursprung ein stabiles Kontrakt hat.
 */
public record ApiError(int status, String error, String message, Instant timestamp,
                       Map<String, String> violations) {

    public static ApiError of(int status, String error, String message) {
        return new ApiError(status, error, message, Instant.now(), null);
    }

    public static ApiError withViolations(int status, String error, String message,
                                          Map<String, String> violations) {
        return new ApiError(status, error, message, Instant.now(),
            violations == null || violations.isEmpty() ? null : violations);
    }

    public Map<String, Object> toBody() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", status);
        body.put("error", error);
        body.put("message", message);
        body.put("timestamp", timestamp.toString());
        if (violations != null) {
            body.put("violations", violations);
        }
        return body;
    }
}
