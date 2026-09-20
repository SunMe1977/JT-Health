package at.jtphysio.ai;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class PseudonymServiceTest {

    private final PseudonymService service = new PseudonymService();

    @Test
    void pseudonymIsStablePerPatient() {
        assertThat(service.pseudonym(1L, 42L)).isEqualTo(service.pseudonym(1L, 42L));
    }

    @Test
    void pseudonymDiffersPerPatient() {
        assertThat(service.pseudonym(1L, 1L)).isNotEqualTo(service.pseudonym(1L, 2L));
    }

    @Test
    void pseudonymContainsNoRealName() {
        String token = service.pseudonym(1L, 7L);
        assertThat(token).startsWith("PT-").doesNotContain("Anna").doesNotContain("Mayer");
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
