package at.jtphysio.ai;

import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.NoSuchAlgorithmException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Stabile Patienten-Pseudonyme fuer externe KI-Aufrufe – aus
 * (organisationId, patientId) abgeleitet, ohne Klarname, ohne Mapping-Tabelle.
 *
 * <p>Format {@code PT-} plus 32 Hex-Zeichen (128 Bit) aus HMAC-SHA256 mit
 * geheimem Schluessel ({@code PSEUDONYM_SECRET}). Der Vorgaenger (8 Hex-Zeichen
 * SHA-256 ohne Secret) war bei vorhersehbaren IDs (fortlaufende Nummern)
 * per Brute-Force rueckrechenbar – das geht mit Secret nicht mehr.
 *
 * <p>Mandantentrennung: Die Organisations-ID ist Bestandteil der HMAC-Eingabe
 * (Domaenentrennung) – gleiche Patienten-IDs verschiedener Mandanten ergeben
 * verschiedene Pseudonyme.
 *
 * <p>Schluesselrotation: Secret wechseln, danach erhalten neue Dokumente neue
 * Pseudonyme. Bestandsdokumente und Audit-Eintraege bleiben unveraendert;
 * eine Rueckrechnung alter Pseudonyme ist ohne das alte Secret und ohne
 * DB-Zugriff nicht moeglich (kein serverseitiges Mapping noetig).
 *
 * <p>Ausdruecklich KEINE Anonymisierung: Mit DB-Zugriff ist die Zuordnung
 * trivial (patientId steckt deterministisch drin). Externe Uebertragung nur
 * mit Mandanten-Consent fuer externe KI.
 */
@Component
public class PseudonymService {

    static final String DEV_SECRET = "jt-health-dev-pseudonym-secret-NICHT-PRODUKTIV";
    static final int PSEUDONYM_HEX_CHARS = 32;

    private static final Logger log = LoggerFactory.getLogger(PseudonymService.class);

    private final String secret;

    public PseudonymService(@Value("${app.ai.pseudonymization.secret:}") String secret) {
        if (secret == null || secret.isBlank()) {
            this.secret = DEV_SECRET;
            log.warn("PSEUDONYM_SECRET nicht gesetzt - Entwicklungs-Fallback aktiv."
                + " NIEMALS produktiv nutzen; der ProductionGuard verlangt es in Produktion.");
        } else {
            this.secret = secret.trim();
        }
    }

    public String pseudonym(Long organisationId, Long patientId) {
        if (organisationId == null || patientId == null) {
            return Pseudonymizer.ANONYMOUS_PATIENT;
        }
        return "PT-" + hmacHex("patient:" + organisationId + ":" + patientId);
    }

    private String hmacHex(String input) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] hash = mac.doFinal(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(PSEUDONYM_HEX_CHARS);
            for (int i = 0; i < PSEUDONYM_HEX_CHARS / 2; i++) {
                sb.append(String.format("%02X", hash[i]));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException | InvalidKeyException e) {
            throw new IllegalStateException("HMAC-SHA256 nicht verfuegbar", e);
        }
    }
}
