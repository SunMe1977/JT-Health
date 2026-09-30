package at.jtphysio.ai;

/**
 * KI-Anfrage. {@code patientName} muss bereits pseudonymisiert sein
 * (PT- plus 32 Hex-Zeichen via {@link PseudonymService}, kein Klarname) –
 * die Services bauen den Request ausschliesslich aus {@code GenerateContext}
 * mit {@link Pseudonymizer}-Scrubbing. Pseudonym, kein Anonymat:
 * Rueckabbildung mit DB-Zugriff jederzeit moeglich.
 */
public record AiRequest(String patientName, String sourceNotes, String promptContent) {
}
