package at.jtphysio.ai;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Startkonfigurations-Matrix fuer den Produktions-Guard: erlaubte und
 * abgelehnte Kombinationen aus Modus, Profil, Provider, Keys, Secrets und
 * CORS-Origins. Reine Unit-Tests ohne Spring-Kontext.
 */
class ProductionGuardTest {

    private static final String STRONG_JWT = "Zufaelliger-64Byte-Wert-fuer-JWT-Signierung-abc123-XYZ789-00";
    private static final String STRONG_DB = "Zufaelliges-Datenbank-Passwort-99";
    private static final String STRONG_BOOTSTRAP = "Einmaliges-Admin-Passwort-7";
    private static final String STRONG_PSEUDONYM = "Zufaelliger-64Byte-HMAC-Schluessel-abc123-XYZ789-00";
    private static final String HTTPS_ORIGIN = "https://praxis.example.com";

    private final ProductionGuard guard = new ProductionGuard();

    private ProductionGuard.Config cleanProduction() {
        return new ProductionGuard.Config(true, false, false, "kilo", "kilo-key-123", "",
            STRONG_JWT, STRONG_DB, "", STRONG_PSEUDONYM, HTTPS_ORIGIN);
    }

    private ProductionGuard.Config with(ProductionGuard.Config base, String field, Object value) {
        return new ProductionGuard.Config(
            field.equals("productionMode") ? (Boolean) value : base.productionMode(),
            field.equals("demoProfile") ? (Boolean) value : base.demoProfile(),
            field.equals("testProfile") ? (Boolean) value : base.testProfile(),
            field.equals("provider") ? (String) value : base.provider(),
            field.equals("kiloApiKey") ? (String) value : base.kiloApiKey(),
            field.equals("deepseekApiKey") ? (String) value : base.deepseekApiKey(),
            field.equals("jwtSecret") ? (String) value : base.jwtSecret(),
            field.equals("dbPassword") ? (String) value : base.dbPassword(),
            field.equals("bootstrapPassword") ? (String) value : base.bootstrapPassword(),
            field.equals("pseudonymSecret") ? (String) value : base.pseudonymSecret(),
            field.equals("corsOrigins") ? (String) value : base.corsOrigins());
    }

    @Test
    void cleanProductionConfigPasses() {
        assertThat(guard.validate(cleanProduction())).isEmpty();
    }

    @Test
    void deepseekWithKeyPasses() {
        ProductionGuard.Config config = with(with(cleanProduction(), "provider", "deepseek"),
            "deepseekApiKey", "sk-test-key");
        assertThat(guard.validate(config)).isEmpty();
    }

    @Test
    void developmentModeIgnoresEverything() {
        ProductionGuard.Config worst = new ProductionGuard.Config(false, true, false, "mock", "", "",
            "", "", "", "", "http://localhost:5173");
        assertThat(guard.validate(worst)).isEmpty();
    }

    @Test
    void demoProfileIsRejectedInProduction() {
        List<String> violations = guard.validate(with(cleanProduction(), "demoProfile", true));
        assertThat(violations).hasSize(1);
        assertThat(violations.get(0)).contains("demo");
    }

    @Test
    void testProfileIsRejectedInProduction() {
        List<String> violations = guard.validate(with(cleanProduction(), "testProfile", true));
        assertThat(violations).hasSize(1);
        assertThat(violations.get(0)).contains("'test'");
    }

    @ParameterizedTest
    @ValueSource(strings = {"mock", "MOCK", "", "  "})
    void mockOrBlankProviderIsRejectedInProduction(String provider) {
        List<String> violations = guard.validate(with(cleanProduction(), "provider", provider));
        assertThat(violations).anyMatch(v -> v.contains("mock"));
    }

    @Test
    void nullProviderIsRejectedInProduction() {
        List<String> violations = guard.validate(with(cleanProduction(), "provider", null));
        assertThat(violations).anyMatch(v -> v.contains("mock"));
    }

    @Test
    void missingApiKeyIsRejectedInProduction() {
        assertThat(guard.validate(with(cleanProduction(), "kiloApiKey", "")))
            .anyMatch(v -> v.contains("KILO_API_KEY"));
        assertThat(guard.validate(with(cleanProduction(), "kiloApiKey", "   ")))
            .anyMatch(v -> v.contains("KILO_API_KEY"));
        ProductionGuard.Config deepseek = with(with(cleanProduction(), "provider", "deepseek"),
            "deepseekApiKey", "");
        assertThat(guard.validate(deepseek)).anyMatch(v -> v.contains("DEEPSEEK_API_KEY"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "",
        "kurz",
        "bitte-einen-langen-zufaelligen-secret-wert-eingeben-2026",
        "CHANGEME-mindestens-32-Zeichen-langer-zufaelliger-Wert-ABC"})
    void weakJwtSecretsAreRejectedInProduction(String secret) {
        assertThat(guard.validate(with(cleanProduction(), "jwtSecret", secret)))
            .anyMatch(v -> v.contains("JWT_SECRET"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "jthealth", "bitte-aendern", "CHANGEME-stark-und-einmalig"})
    void weakDbPasswordsAreRejectedInProduction(String password) {
        assertThat(guard.validate(with(cleanProduction(), "dbPassword", password)))
            .anyMatch(v -> v.contains("DB_PASSWORD"));
    }

    @Test
    void blankBootstrapPasswordIsAllowedBecauseBootstrapStaysInactive() {
        assertThat(guard.validate(with(cleanProduction(), "bootstrapPassword", ""))).isEmpty();
        assertThat(guard.validate(with(cleanProduction(), "bootstrapPassword", null))).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"kurz", "CHANGEME-mindestens-8-Zeichen", "bitte-starkes-passwort-9"})
    void weakBootstrapPasswordsAreRejectedInProduction(String password) {
        assertThat(guard.validate(with(cleanProduction(), "bootstrapPassword", password)))
            .anyMatch(v -> v.contains("BOOTSTRAP_ADMIN_PASSWORD"));
    }

    @Test
    void strongBootstrapPasswordPasses() {
        assertThat(guard.validate(with(cleanProduction(), "bootstrapPassword", STRONG_BOOTSTRAP)))
            .isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "",
        "http://localhost:5173",
        "https://localhost:8443",
        "https://127.0.0.1",
        "http://praxis.example.com",
        "praxis.example.com",
        "*",
        "https://*.example.com"})
    void unsuitableCorsOriginsAreRejectedInProduction(String origins) {
        assertThat(guard.validate(with(cleanProduction(), "corsOrigins", origins)))
            .anyMatch(v -> v.contains("CORS"));
    }

    @Test
    void httpsOriginsWithPortAndPathPass() {
        assertThat(guard.validate(with(cleanProduction(), "corsOrigins",
            "https://praxis.example.com:8443, https://www.example.com/app"))).isEmpty();
    }

    @Test
    void weakPseudonymSecretsAreRejectedInProduction() {
        assertThat(guard.validate(with(cleanProduction(), "pseudonymSecret", "")))
            .anyMatch(v -> v.contains("PSEUDONYM_SECRET"));
        assertThat(guard.validate(with(cleanProduction(), "pseudonymSecret", "zu-kurz")))
            .anyMatch(v -> v.contains("PSEUDONYM_SECRET"));
        assertThat(guard.validate(with(cleanProduction(), "pseudonymSecret",
            "CHANGEME-pseudonym-secret-fuer-tests-1234567890")))
            .anyMatch(v -> v.contains("PSEUDONYM_SECRET"));
    }

    @Test
    void violationsAreAggregatedNotShortCircuited() {
        ProductionGuard.Config worst = new ProductionGuard.Config(true, true, false, "mock", "", "",
            "", "", "", "", "");
        List<String> violations = guard.validate(worst);
        assertThat(violations).hasSize(6);
        String joined = String.join(" ", violations);
        assertThat(joined).contains("demo").contains("mock").contains("JWT_SECRET")
            .contains("DB_PASSWORD").contains("PSEUDONYM_SECRET").contains("CORS");
    }
}
