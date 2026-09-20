package at.jtphysio.ai;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.stereotype.Component;

@Component
public class AiProviderHealthIndicator implements HealthIndicator {

    private static final Logger log = LoggerFactory.getLogger(AiProviderHealthIndicator.class);

    private final AiClientFactory factory;
    private final String kiloApiKey;
    private final String deepseekApiKey;

    public AiProviderHealthIndicator(AiClientFactory factory,
                                     @Value("${app.ai.kilo.api-key:}") String kiloApiKey,
                                     @Value("${app.ai.deepseek.api-key:}") String deepseekApiKey) {
        this.factory = factory;
        this.kiloApiKey = kiloApiKey;
        this.deepseekApiKey = deepseekApiKey;
    }

    @Override
    public Health health() {
        try {
            String provider = factory.activeProviderName();
            if ("mock".equals(provider)) {
                return Health.up().withDetail("provider", provider).build();
            }
            boolean keyConfigured = switch (provider) {
                case "kilo" -> kiloApiKey != null && !kiloApiKey.isBlank();
                case "deepseek" -> deepseekApiKey != null && !deepseekApiKey.isBlank();
                default -> true;
            };
            if (!keyConfigured) {
                return Health.down()
                    .withDetail("provider", provider)
                    .withDetail("reason", "API-Key fehlt")
                    .build();
            }
            return Health.up().withDetail("provider", provider).build();
        } catch (IllegalStateException e) {
            log.warn("AI-Provider Health-Check fehlgeschlagen: {}", e.getMessage());
            return Health.down(e).build();
        }
    }
}
