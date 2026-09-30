package at.jtphysio.ai;

import java.util.function.Supplier;

import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

/**
 * Einheitliche Behandlung von KI-Provider-Fehlern: transiente Fehler
 * (Timeouts, 429, 5xx) werden mit Backoff wiederholt, danach bzw. bei
 * dauerhaften Fehlern wird auf eine aussagekraeftige (secret-freie) Meldung
 * mit passendem HTTP-Status gemappt statt pauschal 502.
 */
public final class AiProviderErrors {

    private static final int MAX_ATTEMPTS = 3;
    private static final long[] BACKOFF_MS = {500, 1500};
    private static final long MAX_RETRY_AFTER_MS = 10_000;

    private AiProviderErrors() {
    }

    public static <T> T call(String provider, Supplier<T> call) {
        RuntimeException last = null;
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                return call.get();
            } catch (RuntimeException e) {
                if (e instanceof ResponseStatusException) {
                    throw e;
                }
                if (!isTransient(e) || attempt == MAX_ATTEMPTS) {
                    throw translate(e, provider);
                }
                last = e;
                sleep(waitBeforeRetry(e, attempt), provider, e);
            }
        }
        throw translate(last, provider);
    }

    static boolean isTransient(RuntimeException e) {
        return e instanceof ResourceAccessException
            || e instanceof HttpServerErrorException
            || e instanceof HttpClientErrorException.TooManyRequests
            || hasNetworkCause(e);
    }

    /**
     * Netzfehler, die RestClient nicht als ResourceAccessException verpackt
     * (z. B. Timeout beim Lesen des Antwort-Bodys kommt als schlichtes
     * RestClientException mit SocketTimeoutException in der Cause-Kette).
     */
    static boolean hasNetworkCause(RuntimeException e) {
        Throwable cause = e;
        while (cause != null) {
            if (cause instanceof java.net.SocketTimeoutException
                || cause instanceof java.net.ConnectException) {
                return true;
            }
            cause = cause.getCause();
        }
        return false;
    }

    static ResponseStatusException translate(RuntimeException e, String provider) {
        if (e instanceof ResponseStatusException rse) {
            return rse;
        }
        if (e instanceof RestClientResponseException rse) {
            HttpStatusCode status = rse.getStatusCode();
            if (status.value() == HttpStatus.TOO_MANY_REQUESTS.value()) {
                return new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "KI-Anbieter ist ausgelastet (Rate-Limit). Bitte kurz warten und erneut versuchen.");
            }
            if (status.is4xxClientError()) {
                if (status.value() == HttpStatus.UNAUTHORIZED.value()
                    || status.value() == HttpStatus.FORBIDDEN.value()) {
                    return new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "KI-Zugang abgelehnt – API-Key und Modell prüfen (Provider: " + provider + ").");
                }
                if (status.value() == HttpStatus.NOT_FOUND.value()) {
                    return new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "KI-Modell derzeit nicht verfügbar (Provider: " + provider + ").");
                }
                return new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "KI-Anbieter hat die Anfrage abgelehnt (Provider: " + provider + ").");
            }
            if (status.is5xxServerError()) {
                return new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "KI-Anbieter meldet einen Fehler. Bitte später erneut versuchen.");
            }
        }
        if (e instanceof ResourceAccessException || hasNetworkCause(e)) {
            return new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT,
                "KI-Anbieter antwortet nicht (Timeout). Bitte erneut versuchen.");
        }
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY,
            "KI-Anbieter derzeit nicht verfügbar");
    }

    private static long waitBeforeRetry(RuntimeException e, int attempt) {
        long wait = BACKOFF_MS[Math.min(attempt - 1, BACKOFF_MS.length - 1)];
        if (e instanceof RestClientResponseException rse) {
            wait = Math.max(wait, retryAfterMs(rse));
        }
        return wait;
    }

    private static long retryAfterMs(RestClientResponseException e) {
        try {
            if (e.getResponseHeaders() == null) {
                return 0;
            }
            String value = e.getResponseHeaders().getFirst("Retry-After");
            if (value == null) {
                return 0;
            }
            return Math.min(Long.parseLong(value.trim()) * 1000L, MAX_RETRY_AFTER_MS);
        } catch (RuntimeException ex) {
            return 0;
        }
    }

    private static void sleep(long millis, String provider, RuntimeException cause) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw translate(cause, provider);
        }
    }
}
