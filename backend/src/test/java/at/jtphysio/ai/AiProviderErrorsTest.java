package at.jtphysio.ai;

import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.server.ResponseStatusException;

class AiProviderErrorsTest {

    private static RuntimeException tooManyRequests() {
        return HttpClientErrorException.TooManyRequests.create(
            HttpStatus.TOO_MANY_REQUESTS, "Too Many Requests", HttpHeaders.EMPTY, null, null);
    }

    @Test
    void rateLimitMapsTo429AfterRetries() {
        AtomicInteger attempts = new AtomicInteger();
        ResponseStatusException thrown = org.assertj.core.api.Assertions.catchThrowableOfType(
            () -> AiProviderErrors.call("kilo", () -> {
                attempts.incrementAndGet();
                throw tooManyRequests();
            }),
            ResponseStatusException.class);
        org.assertj.core.api.Assertions.assertThat(thrown.getStatusCode())
            .isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        org.assertj.core.api.Assertions.assertThat(thrown.getReason()).contains("Rate-Limit");
        org.assertj.core.api.Assertions.assertThat(attempts.get()).isEqualTo(3);
    }

    @Test
    void unauthorizedMapsTo502WithoutRetry() {
        AtomicInteger attempts = new AtomicInteger();
        ResponseStatusException thrown = org.assertj.core.api.Assertions.catchThrowableOfType(
            () -> AiProviderErrors.call("kilo", () -> {
                attempts.incrementAndGet();
                throw HttpClientErrorException.create(
                    HttpStatus.UNAUTHORIZED, "Unauthorized", HttpHeaders.EMPTY, null, null);
            }),
            ResponseStatusException.class);
        org.assertj.core.api.Assertions.assertThat(thrown.getStatusCode())
            .isEqualTo(HttpStatus.BAD_GATEWAY);
        org.assertj.core.api.Assertions.assertThat(thrown.getReason()).contains("API-Key");
        org.assertj.core.api.Assertions.assertThat(attempts.get()).isEqualTo(1);
    }

    @Test
    void timeoutMapsTo504AfterRetries() {
        AtomicInteger attempts = new AtomicInteger();
        ResponseStatusException thrown = org.assertj.core.api.Assertions.catchThrowableOfType(
            () -> AiProviderErrors.call("kilo", () -> {
                attempts.incrementAndGet();
                throw new ResourceAccessException("Read timed out");
            }),
            ResponseStatusException.class);
        org.assertj.core.api.Assertions.assertThat(thrown.getStatusCode())
            .isEqualTo(HttpStatus.GATEWAY_TIMEOUT);
        org.assertj.core.api.Assertions.assertThat(attempts.get()).isEqualTo(3);
    }

    @Test
    void transientServerErrorRecoversOnRetry() {
        AtomicInteger attempts = new AtomicInteger();
        String result = AiProviderErrors.call("kilo", () -> {
            if (attempts.incrementAndGet() < 3) {
                throw HttpServerErrorException.create(
                    HttpStatus.BAD_GATEWAY, "Bad Gateway", HttpHeaders.EMPTY, null, null);
            }
            return "ok";
        });
        org.assertj.core.api.Assertions.assertThat(result).isEqualTo("ok");
        org.assertj.core.api.Assertions.assertThat(attempts.get()).isEqualTo(3);
    }

    @Test
    void existingResponseStatusPassesThroughUntouched() {
        ResponseStatusException original =
            new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unbekanntes Kilo-Modell: x");
        AtomicInteger attempts = new AtomicInteger();
        ResponseStatusException thrown = org.assertj.core.api.Assertions.catchThrowableOfType(
            () -> AiProviderErrors.call("kilo", () -> {
                attempts.incrementAndGet();
                throw original;
            }),
            ResponseStatusException.class);
        org.assertj.core.api.Assertions.assertThat(thrown).isSameAs(original);
        org.assertj.core.api.Assertions.assertThat(attempts.get()).isEqualTo(1);
    }
}
