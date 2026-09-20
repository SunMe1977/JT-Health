package at.jtphysio.ai;

import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class Pseudonymizer {

    public static final String ANONYMOUS_PATIENT = "anonymisierte Person";

    private static final Pattern PHONE = Pattern.compile("\\+?\\d[\\d\\s()./-]{6,}\\d");
    private static final Pattern EMAIL = Pattern.compile("[\\w.+-]+@[\\w-]+\\.[\\w.]+");
    private static final Pattern INSURANCE = Pattern.compile("\\b[A-Z]{2,3}\\d{6,12}[A-Z0-9]\\b");
    private static final Pattern BIRTHDATE = Pattern.compile("\\b\\d{2}[./]\\d{2}[./]\\d{4}\\b");

    private static final Logger log = LoggerFactory.getLogger(Pseudonymizer.class);

    public enum Mode {
        ANONYMIZE,
        IDENTIFIABLE
    }

    private final Mode mode;
    private final PseudonymService pseudonymService;

    @org.springframework.beans.factory.annotation.Autowired
    public Pseudonymizer(@Value("${app.ai.pseudonymization.mode}") Mode mode,
                         PseudonymService pseudonymService) {
        this.mode = mode;
        this.pseudonymService = pseudonymService;
    }

    public Pseudonymizer(Mode mode) {
        this(mode, new PseudonymService());
    }

    public String patientReference(String realName, boolean externalAiConsent) {
        if (sendsIdentifiableData(externalAiConsent)) {
            return realName;
        }
        return ANONYMOUS_PATIENT;
    }

    /**
     * Stabile Pseudonym-Referenz pro Patient (PT-XXXXXXXX) statt generischem
     * Platzhalter – korrelierbar ueber Dokumente, ohne Klarname.
     */
    public String patientReference(Long organisationId, Long patientId, String realName,
                                   boolean externalAiConsent) {
        if (sendsIdentifiableData(externalAiConsent)) {
            return realName;
        }
        return pseudonymService.pseudonym(organisationId, patientId);
    }

    /**
     * Entfernt identifizierende Angaben aus Freitext (Notizen, Dokumentinhalt),
     * sofern keine identifizierbare Uebermittlung erlaubt ist. Ersetzt Name,
     * Telefonnummern, E-Mail-Adressen, Versicherungsnummern und Datumsmuster.
     * Hinweis: Dies ist KEINE vollstaendige Anonymisierung – strukturierte
     * Identifikatoren ausserhalb des Freitexts werden bereits separat behandelt.
     */
    public String scrubFreeText(String text, String firstName, String lastName, boolean externalAiConsent) {
        return scrubFreeText(text, firstName, lastName, ANONYMOUS_PATIENT, externalAiConsent);
    }

    /**
     * Wie {@link #scrubFreeText(String, String, String, boolean)}, ersetzt Namen
     * aber durch das stabile Pseudonym (PT-XXXXXXXX), damit der KI-Output
     * referenzierbar bleibt ohne zu identifizieren.
     */
    public String scrubFreeText(String text, String firstName, String lastName, String pseudonym,
                                boolean externalAiConsent) {
        if (text == null) {
            return null;
        }
        if (sendsIdentifiableData(externalAiConsent)) {
            return text;
        }
        String replacement = pseudonym == null || pseudonym.isBlank() ? ANONYMOUS_PATIENT : pseudonym;
        int before = text.length();
        String result = replaceName(text, firstName, replacement);
        result = replaceName(result, lastName, replacement);
        result = PHONE.matcher(result).replaceAll("[Telefonnummer entfernt]");
        result = EMAIL.matcher(result).replaceAll("[E-Mail-Adresse entfernt]");
        result = INSURANCE.matcher(result).replaceAll("[Versicherungsnummer entfernt]");
        result = BIRTHDATE.matcher(result).replaceAll("[Geburtsdatum entfernt]");
        int removed = before - result.replaceAll("\\[.*? entfernt\\]", "").length();
        if (removed > 0) {
            log.warn("Pseudonymisierung: {} Zeichen identifizierender Daten aus Freitext entfernt", removed);
        }
        return result;
    }

    public boolean sendsIdentifiableData(boolean externalAiConsent) {
        return mode == Mode.IDENTIFIABLE && externalAiConsent;
    }

    private static String replaceName(String text, String name) {
        return replaceName(text, name, ANONYMOUS_PATIENT);
    }

    private static String replaceName(String text, String name, String replacement) {
        if (name == null || name.isBlank()) {
            return text;
        }
        return text.replaceAll("(?i)\\b" + Pattern.quote(name) + "\\b", replacement);
    }

    public Mode mode() {
        return mode;
    }
}
