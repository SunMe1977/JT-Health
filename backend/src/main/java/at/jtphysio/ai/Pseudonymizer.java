package at.jtphysio.ai;

import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class Pseudonymizer {

    public static final String ANONYMOUS_PATIENT = "anonymisierte Person";

    private static final Pattern PHONE = Pattern.compile("\\+?\\d[\\d\\s()./-]{6,}\\d");
    private static final Pattern EMAIL = Pattern.compile("[\\w.+-]+@[\\w-]+\\.[\\w.]+");

    public enum Mode {
        ANONYMIZE,
        IDENTIFIABLE
    }

    private final Mode mode;

    public Pseudonymizer(@Value("${app.ai.pseudonymization.mode}") Mode mode) {
        this.mode = mode;
    }

    public String patientReference(String realName, boolean externalAiConsent) {
        if (sendsIdentifiableData(externalAiConsent)) {
            return realName;
        }
        return ANONYMOUS_PATIENT;
    }

    /**
     * Entfernt identifizierende Angaben aus Freitext (Notizen, Dokumentinhalt),
     * sofern keine identifizierbare Uebermittlung erlaubt ist. Ersetzt Name,
     * Telefonnummern und E-Mail-Adressen. Hinweis: Dies ist KEINE vollstaendige
     * Anonymisierung – strukturierte Identifikatoren ausserhalb des Freitexts
     * werden bereits separat behandelt.
     */
    public String scrubFreeText(String text, String firstName, String lastName, boolean externalAiConsent) {
        if (text == null) {
            return null;
        }
        if (sendsIdentifiableData(externalAiConsent)) {
            return text;
        }
        String result = replaceName(text, firstName);
        result = replaceName(result, lastName);
        result = PHONE.matcher(result).replaceAll("[Telefonnummer entfernt]");
        result = EMAIL.matcher(result).replaceAll("[E-Mail-Adresse entfernt]");
        return result;
    }

    public boolean sendsIdentifiableData(boolean externalAiConsent) {
        return mode == Mode.IDENTIFIABLE && externalAiConsent;
    }

    private static String replaceName(String text, String name) {
        if (name == null || name.isBlank()) {
            return text;
        }
        return text.replaceAll("(?i)\\b" + Pattern.quote(name) + "\\b", ANONYMOUS_PATIENT);
    }

    public Mode mode() {
        return mode;
    }
}
