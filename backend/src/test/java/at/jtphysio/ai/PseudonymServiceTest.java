package at.jtphysio.ai;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class PseudonymServiceTest {

    private static final String TEST_SECRET = "test-secret-fuer-pseudonym-tests-1234567890";

    private final PseudonymService service = new PseudonymService(TEST_SECRET);

    @Test
    void pseudonymIsStablePerPatient() {
        assertThat(service.pseudonym(1L, 42L)).isEqualTo(service.pseudonym(1L, 42L));
    }

    @Test
    void pseudonymDiffersPerPatient() {
        assertThat(service.pseudonym(1L, 1L)).isNotEqualTo(service.pseudonym(1L, 2L));
    }

    @Test
    void pseudonymDiffersPerOrganisation() {
        // Mandantentrennung: gleiche Patienten-ID, andere Organisation.
        assertThat(service.pseudonym(1L, 42L)).isNotEqualTo(service.pseudonym(2L, 42L));
    }

    @Test
    void pseudonymDiffersPerSecret() {
        // Schluesselrotation: neues Secret -> neue Pseudonyme (Bestand bleibt).
        PseudonymService rotated = new PseudonymService("rotiertes-secret-fuer-tests-1234567890");
        assertThat(rotated.pseudonym(1L, 42L)).isNotEqualTo(service.pseudonym(1L, 42L));
        assertThat(rotated.pseudonym(1L, 42L)).isEqualTo(rotated.pseudonym(1L, 42L));
    }

    @Test
    void pseudonymIsLongAndSecretProtected() {
        String token = service.pseudonym(1L, 7L);
        // PT- plus 32 Hex-Zeichen (128 Bit HMAC) statt 8 Zeichen ohne Secret.
        assertThat(token).matches("PT-[0-9A-F]{32}");
        assertThat(token).doesNotContain("Anna").doesNotContain("Mayer");
    }

    @Test
    void nullIdsFallBackToGenericPlaceholder() {
        assertThat(service.pseudonym(null, 7L)).isEqualTo(Pseudonymizer.ANONYMOUS_PATIENT);
        assertThat(service.pseudonym(1L, null)).isEqualTo(Pseudonymizer.ANONYMOUS_PATIENT);
    }

    @Test
    void pseudonymizerUsesStableToken() {
        Pseudonymizer anonymize = new Pseudonymizer(Pseudonymizer.Mode.ANONYMIZE);
        String ref = anonymize.patientReference(1L, 42L, "Anna Mayer", false);
        assertThat(ref).startsWith("PT-");
        String scrubbed = anonymize.scrubFreeText("Frau Anna Mayer berichtet.", "Anna", "Mayer", ref, false);
        assertThat(scrubbed).doesNotContain("Anna").contains(ref);
    }
}
