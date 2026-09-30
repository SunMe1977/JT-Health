package at.jtphysio.ai;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/**
 * Verdrahtung des ProductionGuardRunner: verstaendlicher Startabbruch bei
 * produktionsuntauglicher Konfiguration, stiller Start sonst.
 */
class ProductionGuardRunnerTest {

    private static final String STRONG_JWT = "Zufaelliger-64Byte-Wert-fuer-JWT-Signierung-abc123-XYZ789-00";
    private static final String STRONG_DB = "Zufaelliges-Datenbank-Passwort-99";
    private static final String STRONG_PSEUDONYM = "Zufaelliger-64Byte-HMAC-Schluessel-abc123-XYZ789-00";
    private static final String HTTPS_ORIGIN = "https://praxis.example.com";

    private MockEnvironment productionEnv() {
        return new MockEnvironment()
            .withProperty("app.environment", "production")
            .withProperty("app.ai.kilo.api-key", "kilo-key-123")
            .withProperty("app.jwt.secret", STRONG_JWT)
            .withProperty("spring.datasource.password", STRONG_DB)
            .withProperty("app.ai.pseudonymization.secret", STRONG_PSEUDONYM)
            .withProperty("app.cors.allowed-origins", HTTPS_ORIGIN);
    }

    private ProductionGuardRunner runner(MockEnvironment environment, String provider) {
        AiClientFactory factory = mock(AiClientFactory.class);
        when(factory.activeProviderName()).thenReturn(provider);
        return new ProductionGuardRunner(new ProductionGuard(), factory, environment);
    }

    @Test
    void cleanProductionConfigStartsSilently() {
        assertThatCode(() -> runner(productionEnv(), "kilo").run(null)).doesNotThrowAnyException();
    }

    @Test
    void mockProviderAbortsProductionStartWithUnderstandableMessage() {
        assertThatThrownBy(() -> runner(productionEnv(), "mock").run(null))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("Produktions-Start abgebrochen")
            .hasMessageContaining("mock");
    }

    @Test
    void missingKeyAbortsProductionStart() {
        MockEnvironment environment = productionEnv();
        environment.setProperty("app.ai.kilo.api-key", "");
        assertThatThrownBy(() -> runner(environment, "kilo").run(null))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("KILO_API_KEY");
    }

    @Test
    void developmentModeStartsDespiteMockProvider() {
        MockEnvironment environment = new MockEnvironment()
            .withProperty("app.cors.allowed-origins", "http://localhost:5173");
        assertThatCode(() -> runner(environment, "mock").run(null)).doesNotThrowAnyException();
    }
}
