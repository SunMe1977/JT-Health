package at.jtphysio.ai;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import org.springframework.stereotype.Component;

/**
 * Startpruefung fuer den Produktionsbetrieb. Nur aktiv, wenn
 * {@code APP_ENV=production} gesetzt ist - Demo, lokale Entwicklung und Tests
 * bleiben bewusst tolerant (kein Key-, Secret- oder CORS-Zwang).
 *
 * <p>In Produktion scheitert der Start mit einer verstaendlichen Meldung bei:
 * Demo-/Test-Profil, Mock-Provider, fehlendem API-Key zum aktiven Provider,
 * Demo-/Platzhalter-Secrets (JWT, DB-Passwort, Bootstrap-Passwort,
 * Pseudonym-Secret) sowie ungeeigneten CORS-Origins (leer, Wildcard, http
 * oder localhost).
 *
 * <p>Reine Prueflogik ohne Spring-Abhaengigkeiten, damit jede Konfiguration
 * direkt per Unit-Test abdeckbar ist (siehe ProductionGuardTest).
 */
@Component
public class ProductionGuard {

    static final int JWT_MIN_BYTES = 32;
    static final int DB_PASSWORD_MIN_LENGTH = 12;
    static final int BOOTSTRAP_PASSWORD_MIN_LENGTH = 8;
    static final int PSEUDONYM_MIN_LENGTH = 32;

    /**
     * Platzhalter-Marker aus .env.example / secrets-template.yaml (klein
     * geschrieben, Vergleich case-insensitiv per Enthaltensein).
     */
    private static final List<String> PLACEHOLDER_MARKERS = List.of("changeme", "bitte", "example");

    /**
     * Bekannte schwache Werte (exakter Vergleich, case-insensitiv, getrimmt).
     */
    private static final List<String> KNOWN_WEAK_VALUES = List.of(
        "password", "passwort", "admin", "secret", "jthealth", "postgres", "test", "demo",
        "bitte-aendern",
        "test-only-jwt-secret-key-with-at-least-32-chars",
        "bitte-einen-langen-zufaelligen-secret-wert-eingeben-2026",
        "CHANGEME-mindestens-8-Zeichen",
        "CHANGEME-stark-und-einmalig",
        "CHANGEME-mindestens-32-Zeichen-langer-zufaelliger-Wert",
        "CHANGEME-optional-nur-bei-deepseek-provider",
        "CHANGEME-key-vom-kilo-gateway");

    public record Config(boolean productionMode, boolean demoProfile, boolean testProfile,
                         String provider, String kiloApiKey, String deepseekApiKey,
                         String jwtSecret, String dbPassword, String bootstrapPassword,
                         String pseudonymSecret, String corsOrigins) {
    }

    /**
     * Prueft eine Startkonfiguration. Gibt die Liste der Verstoesse zurueck
     * (leer = Start erlaubt). Ausserhalb des Produktionsmodus immer leer.
     */
    public List<String> validate(Config config) {
        List<String> violations = new ArrayList<>();
        if (!config.productionMode()) {
            return violations;
        }
        if (config.demoProfile()) {
            violations.add("Spring-Profil 'demo' ist in Produktion verboten (APP_ENV=production):"
                + " Demo-Seeds enthalten bekannte Passwoerter und synthetische Daten."
                + " Ohne 'demo' starten, z. B. SPRING_PROFILES_ACTIVE=postgres.");
        }
        if (config.testProfile()) {
            violations.add("Spring-Profil 'test' ist in Produktion verboten (APP_ENV=production).");
        }
        validateProvider(config, violations);
        validateSecret("JWT_SECRET", config.jwtSecret(), JWT_MIN_BYTES, violations,
            "JWT_SECRET stark und einmalig waehlen (mindestens 32 Byte Zufallswert).");
        validateSecret("DB_PASSWORD", config.dbPassword(), DB_PASSWORD_MIN_LENGTH, violations,
            "DB_PASSWORD aus .env/ Vault setzen (mindestens "
                + DB_PASSWORD_MIN_LENGTH + " Zeichen, kein Platzhalter).");
        if (config.bootstrapPassword() != null && !config.bootstrapPassword().isBlank()) {
            validateSecret("BOOTSTRAP_ADMIN_PASSWORD", config.bootstrapPassword(),
                BOOTSTRAP_PASSWORD_MIN_LENGTH, violations,
                "BOOTSTRAP_ADMIN_PASSWORD stark und einmalig waehlen (mindestens "
                    + BOOTSTRAP_PASSWORD_MIN_LENGTH + " Zeichen).");
        }
        validateSecret("PSEUDONYM_SECRET", config.pseudonymSecret(), PSEUDONYM_MIN_LENGTH, violations,
            "PSEUDONYM_SECRET stark und einmalig setzen (mindestens " + PSEUDONYM_MIN_LENGTH
                + " Zeichen, z. B. openssl rand -hex 32) - sonst sind Patienten-Pseudonyme"
                + " nicht geheimnisgeschuetzt.");
        validateCorsOrigins(config.corsOrigins(), violations);
        return violations;
    }

    private void validateProvider(Config config, List<String> violations) {
        String provider = config.provider() == null ? "" : config.provider().trim();
        if (provider.isEmpty() || "mock".equalsIgnoreCase(provider)) {
            violations.add("AI_PROVIDER=mock ist in Produktion verboten (keine echten KI-Aufrufe,"
                + " nur synthetische Mock-Entwuerfe). AI_PROVIDER=kilo (oder deepseek) plus API-Key setzen.");
            return;
        }
        if (!List.of("kilo", "deepseek").contains(provider.toLowerCase(Locale.ROOT)))
            violations.add("Unbekannter AI_PROVIDER: nur kilo oder deepseek sind zugelassen.");
        if ("kilo".equalsIgnoreCase(provider) && isBlank(config.kiloApiKey())) {
            violations.add("AI_PROVIDER=kilo, aber KILO_API_KEY fehlt oder ist leer."
                + " Key vom Kilo-Gateway setzen oder Provider wechseln.");
        }
        if ("deepseek".equalsIgnoreCase(provider) && isBlank(config.deepseekApiKey())) {
            violations.add("AI_PROVIDER=deepseek, aber DEEPSEEK_API_KEY fehlt oder ist leer."
                + " Key setzen oder Provider wechseln.");
        }
    }

    private void validateSecret(String name, String value, int minLength, List<String> violations,
                                String hint) {
        if (isBlank(value)) {
            violations.add(name + " fehlt oder ist leer. " + hint);
            return;
        }
        String trimmed = value.trim();
        if (trimmed.length() < minLength) {
            violations.add(name + " ist zu kurz (mindestens " + minLength + " Zeichen erforderlich). "
                + hint);
            return;
        }
        if (isPlaceholder(trimmed)) {
            violations.add(name + " sieht nach Demo-/Platzhalter-Wert aus. " + hint);
        }
    }

    private void validateCorsOrigins(String origins, List<String> violations) {
        if (isBlank(origins)) {
            violations.add("CORS_ALLOWED_ORIGINS fehlt oder ist leer: mindestens die oeffentliche"
                + " https-Frontend-Domain eintragen (Komma-getrennt).");
            return;
        }
        for (String raw : origins.split(",")) {
            String origin = raw.trim();
            if (origin.isEmpty()) {
                continue;
            }
            if (origin.contains("*")) {
                violations.add("CORS-Origin '" + origin + "' enthaelt einen Wildcard ('*'):"
                    + " explizite https-Domains eintragen.");
                continue;
            }
            if (!origin.toLowerCase(Locale.ROOT).startsWith("https://")) {
                violations.add("CORS-Origin '" + origin + "' ist nicht https:"
                    + " In Produktion nur https-Origins der oeffentlichen Domain zulassen"
                    + " (kein http, keine localhost-URIs).");
                continue;
            }
            String host = origin.substring("https://".length());
            int end = host.length();
            for (int i = 0; i < host.length(); i++) {
                char c = host.charAt(i);
                if (c == '/' || c == ':' || c == '?') {
                    end = i;
                    break;
                }
            }
            host = host.substring(0, end);
            if (isLocalHost(host)) {
                violations.add("CORS-Origin '" + origin + "' zeigt auf localhost:"
                    + " In Produktion nur die oeffentliche https-Domain zulassen.");
            }
        }
    }

    private boolean isLocalHost(String host) {
        String lower = host.toLowerCase(Locale.ROOT);
        return lower.equals("localhost") || lower.endsWith(".localhost")
            || lower.equals("127.0.0.1") || lower.startsWith("127.")
            || lower.equals("0.0.0.0") || lower.equals("::1") || lower.equals("[::1]");
    }

    private boolean isPlaceholder(String value) {
        String lower = value.toLowerCase(Locale.ROOT);
        for (String marker : PLACEHOLDER_MARKERS) {
            if (lower.contains(marker)) {
                return true;
            }
        }
        for (String weak : KNOWN_WEAK_VALUES) {
            if (lower.equals(weak.toLowerCase(Locale.ROOT))) {
                return true;
            }
        }
        return false;
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

}
