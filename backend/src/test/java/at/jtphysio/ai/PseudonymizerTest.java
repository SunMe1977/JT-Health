package at.jtphysio.ai;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class PseudonymizerTest {

    @Test
    void anonymizeModeNeverSendsRealName() {
        Pseudonymizer anonymize = new Pseudonymizer(Pseudonymizer.Mode.ANONYMIZE);
        assertThat(anonymize.patientReference("Anna Mayer", true)).isEqualTo(Pseudonymizer.ANONYMOUS_PATIENT);
        assertThat(anonymize.patientReference("Anna Mayer", false)).isEqualTo(Pseudonymizer.ANONYMOUS_PATIENT);
    }

    @Test
    void identifiableModeRequiresConsent() {
        Pseudonymizer identifiable = new Pseudonymizer(Pseudonymizer.Mode.IDENTIFIABLE);
        assertThat(identifiable.patientReference("Anna Mayer", true)).isEqualTo("Anna Mayer");
        assertThat(identifiable.patientReference("Anna Mayer", false)).isEqualTo(Pseudonymizer.ANONYMOUS_PATIENT);
    }
}
