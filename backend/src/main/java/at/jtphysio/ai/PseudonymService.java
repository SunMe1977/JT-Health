package at.jtphysio.ai;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

import org.springframework.stereotype.Component;

/**
 * Stabile, nicht-identifizierende Patientenreferenz fuer externe KI-Aufrufe.
 * Vorher ging immer die generische Konstante "anonymisierte Person" raus –
 * damit waren Verlaeufe mehrerer Dokumente nicht korrelierbar und jede
 * Freitext-Ersetzung landete auf demselben Platzhalter.
 * Jetzt: deterministisches Token PT-XXXXXXXX aus (organisationId, patientId),
 * ohne Klarname, ohne Geburtsdatum, ohne Mapping-Tabelle (kein Re-Ident
 * ohne DB-Zugriff). Rueckabbildung nur lokal via patientId.
 */
@Component
public class PseudonymService {

    public String pseudonym(Long organisationId, Long patientId) {
        if (organisationId == null || patientId == null) {
            return Pseudonymizer.ANONYMOUS_PATIENT;
        }
        return "PT-" + sha8(organisationId + ":" + patientId);
    }

    static String sha8(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(8);
            for (int i = 0; i < 4; i++) {
                sb.append(String.format("%02X", hash[i]));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 nicht verfuegbar", e);
        }
    }
}
