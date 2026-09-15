package at.jtphysio.ai;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.stereotype.Component;

@Component
public class AiProviderHealthIndicator implements HealthIndicator {

    private static final Logger log = LoggerFactory.getLogger(AiProviderHealthIndicator.class);

    private final AiClientFactory factory;

    public AiProviderHealthIndicator(AiClientFactory factory) {
        this.factory = factory;
    }

    @Override
    public Health health() {
        try {
            String provider = factory.activeProviderName();
            if ("mock".equals(provider)) {
                return Health.up().withDetail("provider", provider).build();
            }
            if (factory.current() instanceof DeepSeekAiClient) {
                return Health.up().withDetail("provider", provider).build();
            }
            if (factory.current() instanceof KiloAiClient) {
                return Health.up().withDetail("provider", provider).build();
            }
            return Health.unknown().withDetail("provider", provider).build();
        } catch (IllegalStateException e) {
            log.warn("AI-Provider Health-Check fehlgeschlagen: {}", e.getMessage());
            return Health.down(e).build();
        }
    }
}
