package at.jtphysio.ai;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Fail-fast beim Start: In Produktion ({@code APP_ENV=production}) bricht der
 * Start mit einer verstaendlichen Meldung ab, sobald die Konfiguration
 * produktionsuntauglich ist (Demo-Profil, Mock-Provider, fehlender API-Key,
 * Demo-Secrets inkl. Pseudonym-Secret, ungeeignete CORS-Origins). Laeuft bewusst zuerst
 * ({@link Ordered#HIGHEST_PRECEDENCE}), damit ein ungeeigneter Start weder
 * Bootstrap-Daten anlegt noch Traffic annimmt.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ProductionGuardRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(ProductionGuardRunner.class);

    private final ProductionGuard guard;
    private final AiClientFactory aiClientFactory;
    private final Environment environment;

    public ProductionGuardRunner(ProductionGuard guard, AiClientFactory aiClientFactory,
                                 Environment environment) {
        this.guard = guard;
        this.aiClientFactory = aiClientFactory;
        this.environment = environment;
    }

    @Override
    public void run(ApplicationArguments args) {
        List<String> profiles = List.of(environment.getActiveProfiles());
        ProductionGuard.Config config = new ProductionGuard.Config(
            "production".equalsIgnoreCase(environment.getProperty("app.environment", "dev")),
            profiles.contains("demo"),
            profiles.contains("test"),
            aiClientFactory.activeProviderName(),
            environment.getProperty("app.ai.kilo.api-key", ""),
            environment.getProperty("app.ai.deepseek.api-key", ""),
            environment.getProperty("app.jwt.secret", ""),
            environment.getProperty("spring.datasource.password", ""),
            environment.getProperty("bootstrap.admin-password", ""),
            environment.getProperty("app.ai.pseudonymization.secret", ""),
            environment.getProperty("app.cors.allowed-origins", ""));
        List<String> violations = guard.validate(config);
        if (!violations.isEmpty()) {
            throw new IllegalStateException("Produktions-Start abgebrochen (APP_ENV=production) - "
                + "Konfiguration produktionsuntauglich:\n  - " + String.join("\n  - ", violations));
        }
        if (config.productionMode()) {
            log.info("Produktions-Pruefung bestanden (APP_ENV=production, Profile: {})", profiles);
        } else {
            log.debug("Produktions-Pruefung deaktiviert (APP_ENV={}, Profile: {})",
                environment.getProperty("app.environment", "dev"), profiles);
        }
    }
}
