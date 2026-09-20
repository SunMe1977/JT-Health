package at.jtphysio.ai;

/**
 * KI-Anfrage. {@code patientName} muss bereits pseudonymisiert sein
 * (PT-XXXXXXXX via {@link PseudonymService}, kein Klarname) – die Services
 * bauen den Request ausschliesslich aus {@code GenerateContext} mit
 * {@link Pseudonymizer}-Scrubbing.
 */
public record AiRequest(String patientName, String sourceNotes, String promptContent) {
}
