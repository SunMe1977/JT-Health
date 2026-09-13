package at.jtphysio.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import io.jsonwebtoken.JwtException;

class JwtServiceTest {

    private static final String SECRET = "test-only-jwt-secret-key-with-at-least-32-chars";

    @Test
    void generatedTokenContainsRequiredClaimsAndRoundTripsUsername() {
        JwtService service = new JwtService(SECRET, 15, "jt-health", "jt-health-web");

        String token = service.generateToken("therapeut", "THERAPIST");

        assertThat(service.extractUsername(token)).isEqualTo("therapeut");
    }

    @Test
    void tokenWithWrongAudienceIsRejected() {
        JwtService issuer = new JwtService(SECRET, 15, "jt-health", "expected-audience");
        JwtService otherAudience = new JwtService(SECRET, 15, "jt-health", "other-audience");
        String token = issuer.generateToken("therapeut", "THERAPIST");

        assertThatThrownBy(() -> otherAudience.extractUsername(token))
            .isInstanceOf(JwtException.class);
    }
}
