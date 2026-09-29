package at.jtphysio.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.HashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.MapPropertySource;

import at.jtphysio.JTHealthApplication;

/**
 * Echte Startkonfigurationen gegen die lauffaehige Anwendung: Eine
 * Produktionskonfiguration mit Mock-Provider wird beim Start abgelehnt
 * (Guard-Meldung im Fehler), dieselbe Konfiguration ohne Produktionsmodus
 * startet normal (Demo/lokale Entwicklung bleiben funktionsfaehig).
 * Eigene H2-Datenbanken je Fall, Migrationen nur aus db/migration.
 * Properties per Initializer mit hoechster Prioritaet (Builder-Properties
 * allein wuerden gegen application.yml verlieren).
 */
class ProductionStartupTest {

    private static final String STRONG_JWT = "Zufaelliger-64Byte-Wert-fuer-JWT-Signierung-abc123-XYZ789-00";
    private static final String STRONG_DB = "Zufaelliges-Datenbank-Passwort-99";

    private Map<String, Object> baseProperties(String dbName) {
        Map<String, Object> properties = new HashMap<>();
        properties.put("spring.datasource.url",
            "jdbc:h2:mem:" + dbName + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1");
        properties.put("spring.datasource.driver-class-name", "org.h2.Driver");
        properties.put("spring.datasource.username", "sa");
        properties.put("spring.datasource.password", STRONG_DB);
        properties.put("spring.flyway.locations", "classpath:db/migration");
        properties.put("app.jwt.secret", STRONG_JWT);
        properties.put("app.cors.allowed-origins", "https://praxis.example.com");
        properties.put("app.ai.provider", "mock");
        properties.put("server.port", "0");
        return properties;
    }

    private SpringApplicationBuilder application(Map<String, Object> properties) {
        return new SpringApplicationBuilder(JTHealthApplication.class)
            .initializers(context -> context.getEnvironment().getPropertySources()
                .addFirst(new MapPropertySource("production-startup-test", properties)));
    }

    @Test
    void productionWithMockProviderIsRejectedAtStartup() {
        Map<String, Object> properties = baseProperties("startupreject");
        properties.put("app.environment", "production");

        assertThatThrownBy(() -> application(properties).run())
            .hasStackTraceContaining("Produktions-Start abgebrochen")
            .hasStackTraceContaining("mock");
    }

    @Test
    void developmentWithMockProviderStartsNormally() {
        try (ConfigurableApplicationContext context = application(
                baseProperties("startupallow")).run()) {
            assertThat(context.isRunning()).isTrue();
        }
    }
}
