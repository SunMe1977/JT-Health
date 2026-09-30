package at.jtphysio.ai;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class Pseudonymizer {

    public static final String ANONYMOUS_PATIENT = "anonymisierte Person";

    private static final String REMOVED_PHONE = "[Telefonnummer entfernt]";
    private static final String REMOVED_EMAIL = "[E-Mail-Adresse entfernt]";
    private static final String REMOVED_INSURANCE = "[Versicherungsnummer entfernt]";
    private static final String REMOVED_SVNR = "[Sozialversicherungsnummer entfernt]";
    private static final String REMOVED_IBAN = "[IBAN entfernt]";
    private static final String REMOVED_BIRTHDATE = "[Geburtsdatum entfernt]";
    private static final String REMOVED_ADDRESS = "[Adresse entfernt]";

    // Generische Muster. Reihenfolge in scrubFreeText ist bewusst: Datums- und
    // Identifikator-Muster zuerst (korrekte Markierung), Telefon-Muster ohne
    // Schraegstrich zuletzt, damit medizinische Messwerte wie "120/80" oder
    // "7/10" erhalten bleiben.
    private static final Pattern BIRTHDATE_LONG =
        Pattern.compile("\\b\\d{2}[./]\\d{2}[./]\\d{4}\\b");
    private static final Pattern BIRTHDATE_SHORT =
        Pattern.compile("\\b\\d{2}[./]\\d{2}[./]\\d{2}\\b");
    private static final Pattern BIRTHDATE_ISO =
        Pattern.compile("\\b\\d{4}-\\d{2}-\\d{2}\\b");
    private static final Pattern SVNR = Pattern.compile("\\b\\d{4}\\s?\\d{6}\\b");
    private static final Pattern IBAN =
        Pattern.compile("\\b[A-Z]{2}\\d{2}(?: ?[A-Z0-9]{4}){2,}\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern INSURANCE = Pattern.compile("\\b[A-Z]{2,3}\\d{6,12}[A-Z0-9]\\b");
    private static final Pattern EMAIL = Pattern.compile("[\\w.+-]+@[\\w-]+\\.[\\w.]+");
    private static final Pattern PHONE_INTL = Pattern.compile("\\+\\d[\\d\\s()./-]*\\d");
    private static final Pattern PHONE_SLASH_AT = Pattern.compile("\\b0\\d{1,4}/\\d[\\d\\s()./-]*\\d");
    private static final Pattern PHONE_LOCAL = Pattern.compile("\\b\\d[\\d .()-]{6,}\\d");

    private static final String SALUTATION =
        "\\b(?:Frau|Herrn?|Fr\\.?|Hr\\.?|Fam(?:ilie)?\\.?|Dr\\.?|Prof\\.?|Mag\\.?|D[IJ]\\.?|Ing\\.?)\\s+";
    private static final String INITIAL = "\\b[A-Z\\u00C4\\u00D6\\u00DC]\\.\\s*";

    /**
     * Bereits vergebene Pseudonyme (altes 8-stelliges wie neues 32-stelliges
     * Format) werden vor der Bereinigung geparkt und danach restauriert, damit
     * Bestandsdokumente bei erneutem Scrubben (z. B. Kommunikation aus alter
     * Doku) unveraendert bleiben.
     */
    private static final Pattern EXISTING_PSEUDONYM = Pattern.compile("PT-[0-9A-Fa-f]{8,}\\b");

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
        this(mode, new PseudonymService(""));
    }

    public String patientReference(String realName, boolean externalAiConsent) {
        if (sendsIdentifiableData(externalAiConsent)) {
            return realName;
        }
        return ANONYMOUS_PATIENT;
    }

    /**
     * Stabile Pseudonym-Referenz pro Patient (PT- plus 32 Hex-Zeichen, HMAC)
     * statt generischem Platzhalter – korrelierbar ueber Dokumente, ohne
     * Klarname. Keine Anonymisierung (Rueckabbildung mit DB-Zugriff trivial).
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
     * sofern keine identifizierbare Uebermittlung erlaubt ist: Namenskombinationen
     * und -varianten (inkl. Umlautschreibweisen, Anreden, Initialen), Adressen
     * (Strasse plus Hausnummer, PLZ plus Ort, bekannte Einzelwerte), Telefon,
     * E-Mail, Sozialversicherungsnummer, IBAN, Versicherungsnummer, Geburtsdatum.
     * Medizinische Messwerte ("120/80", "7/10", "85 kg") bleiben erhalten.
     * Hinweis: Dies ist KEINE vollstaendige Anonymisierung, sondern
     * Best-Effort-Pseudonymisierung – Freitext kann stets Restrisiken enthalten.
     */
    public String scrubFreeText(String text, String firstName, String lastName, boolean externalAiConsent) {
        return scrubFreeText(text, ScrubSubject.namesOnly(firstName, lastName),
            ANONYMOUS_PATIENT, externalAiConsent);
    }

    /**
     * Wie {@link #scrubFreeText(String, String, String, boolean)}, ersetzt Namen
     * aber durch das stabile Pseudonym, damit der KI-Output referenzierbar
     * bleibt ohne zu identifizieren.
     */
    public String scrubFreeText(String text, String firstName, String lastName, String pseudonym,
                                boolean externalAiConsent) {
        return scrubFreeText(text, ScrubSubject.namesOnly(firstName, lastName),
            pseudonym, externalAiConsent);
    }

    public String scrubFreeText(String text, ScrubSubject subject, boolean externalAiConsent) {
        return scrubFreeText(text, subject, ANONYMOUS_PATIENT, externalAiConsent);
    }

    public String scrubFreeText(String text, ScrubSubject subject, String pseudonym,
                                boolean externalAiConsent) {
        if (text == null) {
            return null;
        }
        if (sendsIdentifiableData(externalAiConsent)) {
            return text;
        }
        String replacement = pseudonym == null || pseudonym.isBlank() ? ANONYMOUS_PATIENT : pseudonym;
        int before = text.length();
        ParkedText parked = parkPseudonyms(text);
        String result = scrubNames(parked.text(), subject, replacement);
        result = scrubAddresses(result, subject);
        result = scrubIdentifiers(result, subject);
        result = restorePseudonyms(result, parked.tokens());
        int removed = before - result.replaceAll("\\[.*? entfernt\\]", "").length();
        if (removed > 0) {
            log.warn("Pseudonymisierung: {} Zeichen identifizierender Daten aus Freitext entfernt", removed);
        }
        return result;
    }

    private record ParkedText(String text, List<String> tokens) {
    }

    private static ParkedText parkPseudonyms(String text) {
        List<String> tokens = new ArrayList<>();
        java.util.regex.Matcher matcher = EXISTING_PSEUDONYM.matcher(text);
        StringBuffer sb = new StringBuffer();
        while (matcher.find()) {
            tokens.add(matcher.group());
            matcher.appendReplacement(sb, "PSEUDOTOKEN" + (tokens.size() - 1) + "X");
        }
        matcher.appendTail(sb);
        return new ParkedText(sb.toString(), tokens);
    }

    private static String restorePseudonyms(String text, List<String> tokens) {
        String result = text;
        for (int i = 0; i < tokens.size(); i++) {
            result = result.replace("PSEUDOTOKEN" + i + "X", tokens.get(i));
        }
        return result;
    }

    public boolean sendsIdentifiableData(boolean externalAiConsent) {
        return mode == Mode.IDENTIFIABLE && externalAiConsent;
    }

    private static String scrubNames(String text, ScrubSubject subject, String replacement) {
        List<String> firsts = variants(subject == null ? null : subject.firstName());
        List<String> lasts = variants(subject == null ? null : subject.lastName());
        String first = alternation(firsts);
        String last = alternation(lasts);
        String result = text;
        if (!first.isEmpty() && !last.isEmpty()) {
            // Laengste Kombinationen zuerst, damit "Anna Mayer" als Ganzes
            // ersetzt wird statt in Einzelteilen.
            result = replaceAll(result, "\\b" + first + "\\s+" + last + "\\b", replacement);
            result = replaceAll(result, "\\b" + last + "\\s*,\\s*" + first + "\\b", replacement);
            result = replaceAll(result, "\\b" + last + "\\s+" + first + "\\b", replacement);
        }
        if (!last.isEmpty()) {
            result = replaceAll(result, SALUTATION + last + "\\b", replacement);
            result = replaceAll(result, INITIAL + last + "\\b", replacement);
            result = replaceAll(result, "\\b" + last + "\\b", replacement);
        }
        if (!first.isEmpty()) {
            result = replaceAll(result, "\\b" + first + "\\b", replacement);
        }
        // Bindestrich-/Doppelnamen auch in Einzelteilen ("Anna-Maria" ->
        // zusaetzlich "Anna", "Maria"), damit kein Namensteil stehen bleibt.
        for (String part : nameParts(firsts)) {
            result = replaceAll(result, "\\b" + Pattern.quote(part) + "\\b", replacement);
        }
        for (String part : nameParts(lasts)) {
            result = replaceAll(result, "\\b" + Pattern.quote(part) + "\\b", replacement);
        }
        if (subject != null) {
            result = replaceAll(result, exact(subject.emergencyContactName()), replacement);
        }
        return result;
    }

    private static List<String> nameParts(List<String> values) {
        Set<String> parts = new LinkedHashSet<>();
        for (String value : values) {
            for (String part : value.split("[\\s-]+")) {
                if (part.length() >= 2 && !values.contains(part)) {
                    parts.add(part);
                }
            }
        }
        return new ArrayList<>(parts);
    }

    private static String scrubAddresses(String text, ScrubSubject subject) {
        if (subject == null) {
            return text;
        }
        String result = text;
        String street = alternation(variants(subject.street()));
        String city = alternation(variants(subject.city()));
        String zip = quote(subject.zipCode());
        if (!street.isEmpty()) {
            result = replaceAll(result,
                "\\b" + street + "\\s*\\d+[a-zA-Z]?(?:\\s*/\\s*\\d+[a-zA-Z]?)?\\b", REMOVED_ADDRESS);
            result = replaceAll(result, "\\b" + street + "\\b", REMOVED_ADDRESS);
        }
        if (!zip.isEmpty() && !city.isEmpty()) {
            result = replaceAll(result,
                "\\b(?:A-)?" + zip + "\\s+" + city + "\\b", REMOVED_ADDRESS);
            result = replaceAll(result,
                "\\b" + city + "\\s*,?\\s*(?:A-)?" + zip + "\\b", REMOVED_ADDRESS);
        }
        result = replaceAll(result, "\\bA-\\d{4}\\b", REMOVED_ADDRESS);
        if (!city.isEmpty()) {
            result = replaceAll(result, "\\b" + city + "\\b", REMOVED_ADDRESS);
        }
        if (!zip.isEmpty()) {
            result = replaceAll(result, "(?<!\\w)" + zip + "(?!\\w)", REMOVED_ADDRESS);
        }
        if (!isBlank(subject.phone())) {
            result = replaceAll(result, "(?<!\\w)" + Pattern.quote(subject.phone().trim()) + "(?!\\w)",
                REMOVED_PHONE);
        }
        if (!isBlank(subject.email())) {
            result = replaceAll(result, "(?<!\\w)" + Pattern.quote(subject.email().trim()) + "(?!\\w)",
                REMOVED_EMAIL);
        }
        if (!isBlank(subject.emergencyContactPhone())) {
            result = replaceAll(result,
                "(?<!\\w)" + Pattern.quote(subject.emergencyContactPhone().trim()) + "(?!\\w)",
                REMOVED_PHONE);
        }
        return result;
    }

    private static String scrubIdentifiers(String text, ScrubSubject subject) {
        String result = BIRTHDATE_LONG.matcher(text).replaceAll(REMOVED_BIRTHDATE);
        result = BIRTHDATE_SHORT.matcher(result).replaceAll(REMOVED_BIRTHDATE);
        result = BIRTHDATE_ISO.matcher(result).replaceAll(REMOVED_BIRTHDATE);
        result = SVNR.matcher(result).replaceAll(REMOVED_SVNR);
        result = IBAN.matcher(result).replaceAll(REMOVED_IBAN);
        result = INSURANCE.matcher(result).replaceAll(REMOVED_INSURANCE);
        result = EMAIL.matcher(result).replaceAll(REMOVED_EMAIL);
        result = PHONE_INTL.matcher(result).replaceAll(REMOVED_PHONE);
        result = PHONE_SLASH_AT.matcher(result).replaceAll(REMOVED_PHONE);
        result = PHONE_LOCAL.matcher(result).replaceAll(REMOVED_PHONE);
        return result;
    }

    /**
     * Umlautvarianten eines Werts (z. B. Mueller/Müller, Strasse/Straße),
     * damit Schreibvarianten in Freitext ebenfalls erfasst werden.
     */
    static List<String> variants(String value) {
        Set<String> out = new LinkedHashSet<>();
        if (value != null && !value.isBlank()) {
            out.add(value.trim());
            out.add(expandUmlauts(value.trim()));
            out.add(collapseUmlauts(value.trim()));
        }
        out.removeIf(String::isBlank);
        return new ArrayList<>(out);
    }

    static String expandUmlauts(String value) {
        return value.replace("ä", "ae").replace("ö", "oe").replace("ü", "ue")
            .replace("Ä", "Ae").replace("Ö", "Oe").replace("Ü", "Ue")
            .replace("ß", "ss");
    }

    static String collapseUmlauts(String value) {
        return value.replace("ae", "ä").replace("oe", "ö").replace("ue", "ü")
            .replace("Ae", "Ä").replace("Oe", "Ö").replace("Ue", "Ü");
    }

    /**
     * Regex-Alternation der Varianten, laengste zuerst (kein Teiltreffer).
     * Leer, wenn keine Werte vorhanden.
     */
    private static String alternation(List<String> values) {
        return values.stream()
            .sorted((a, b) -> Integer.compare(b.length(), a.length()))
            .map(Pattern::quote)
            .reduce((a, b) -> a + "|" + b)
            .map(all -> "(?:" + all + ")")
            .orElse("");
    }

    private static String quote(String value) {
        if (value == null || value.isBlank()) {
            return "";
        }
        return Pattern.quote(value.trim());
    }

    private static String exact(String value) {
        if (value == null || value.isBlank()) {
            return "";
        }
        return "(?<!\\w)" + Pattern.quote(value.trim()) + "(?!\\w)";
    }

    private static String replaceAll(String text, String regex, String replacement) {
        if (regex == null || regex.isEmpty()) {
            return text;
        }
        return Pattern.compile("(?i)" + regex).matcher(text).replaceAll(replacement);
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    public Mode mode() {
        return mode;
    }
}
