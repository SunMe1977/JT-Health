package at.jtphysio.ai;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * Fail-fast beim Start: unbekannter Provider scheitert bereits in
 * {@link AiClientFactory}, fehlender Key fuer externe Provider wird hier
 * lautstark geloggt (kein stiller 502 erst beim ersten Dokument).
 */
@Component
public class AiProviderValidator implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AiProviderValidator.class);

    private final AiClientFactory factory;
    private final String kiloApiKey;
    private final String deepseekApiKey;

    public AiProviderValidator(AiClientFactory factory,
                               @Value("${app.ai.kilo.api-key:}") String kiloApiKey,
                               @Value("${app.ai.deepseek.api-key:}") String deepseekApiKey) {
        this.factory = factory;
        this.kiloApiKey = kiloApiKey;
        this.deepseekApiKey = deepseekApiKey;
    }

    @Override
    public void run(ApplicationArguments args) {
        String provider = factory.activeProviderName();
        if (provider == null || "mock".equals(provider)) {
            log.warn("AI-Provider: {} (kein externer Aufruf) — NICHT für Produktion geeignet. "
                + "Für echte KI-Aufrufe AI_PROVIDER=kilo (oder deepseek) plus API-Key konfigurieren.",
                provider);
            return;
        }
        boolean keyMissing = switch (provider) {
            case "kilo" -> kiloApiKey == null || kiloApiKey.isBlank();
            case "deepseek" -> deepseekApiKey == null || deepseekApiKey.isBlank();
            default -> false;
        };
        if (keyMissing) {
            log.error("AI-Provider '{}' aktiv, aber API-Key fehlt – Generierung schlaegt mit 502 fehl. "
                + "Key setzen oder AI_PROVIDER=mock verwenden.", provider);
        } else {
            log.info("AI-Provider: {} (Key konfiguriert)", provider);
        }
    }
}
