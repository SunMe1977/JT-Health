package at.jtphysio.integration;
import static org.assertj.core.api.Assertions.assertThat;
import java.time.Instant;
import org.junit.jupiter.api.Test;
class WebhookEnvelopeTest {
    @Test void timestampBodyAndKeyAreAuthenticatedAndOldEnvelopesAreRejected() {
        Instant now=Instant.parse("2026-10-02T10:00:00Z"); long time=now.getEpochSecond();
        String signature=WebhookEnvelope.sign("synthetic-key",time,"{\"id\":\"synthetic\"}");
        assertThat(WebhookEnvelope.verify("synthetic-key",time,"{\"id\":\"synthetic\"}",signature,now)).isTrue();
        assertThat(WebhookEnvelope.verify("other-key",time,"{\"id\":\"synthetic\"}",signature,now)).isFalse();
        assertThat(WebhookEnvelope.verify("synthetic-key",time,"tampered",signature,now)).isFalse();
        assertThat(WebhookEnvelope.verify("synthetic-key",time,"{\"id\":\"synthetic\"}",signature,now.plusSeconds(301))).isFalse();
        assertThat(WebhookEnvelope.verify("synthetic-key",time,"{\"id\":\"synthetic\"}",signature,now.minusSeconds(31))).isFalse();
    }
}
