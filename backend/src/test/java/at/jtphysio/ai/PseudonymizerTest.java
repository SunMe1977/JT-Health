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

    @Test
    void scrubFreeTextRemovesNamesWhenNotIdentifiable() {
        Pseudonymizer anonymize = new Pseudonymizer(Pseudonymizer.Mode.ANONYMIZE);
        String scrubbed = anonymize.scrubFreeText("Frau Anna Mayer berichtet von Schmerzen.",
            "Anna", "Mayer", true);
        assertThat(scrubbed).doesNotContain("Anna").doesNotContain("Mayer");
        assertThat(scrubbed).contains(Pseudonymizer.ANONYMOUS_PATIENT);
    }

    @Test
    void scrubFreeTextRemovesPhoneAndEmail() {
        Pseudonymizer anonymize = new Pseudonymizer(Pseudonymizer.Mode.ANONYMIZE);
        String scrubbed = anonymize.scrubFreeText("Rueckruf unter 0176 1234567 oder anna@example.com.",
            "Anna", "Mayer", false);
        assertThat(scrubbed).doesNotContain("0176").doesNotContain("anna@example.com");
        assertThat(scrubbed).contains("[Telefonnummer entfernt]").contains("[E-Mail-Adresse entfernt]");
    }

    @Test
    void scrubFreeTextLeavesTextWhenIdentifiableAndConsent() {
        Pseudonymizer identifiable = new Pseudonymizer(Pseudonymizer.Mode.IDENTIFIABLE);
        String text = "Frau Anna Mayer, Telefon 0176 1234567.";
        assertThat(identifiable.scrubFreeText(text, "Anna", "Mayer", true)).isEqualTo(text);
    }

    @Test
    void scrubFreeTextHandlesNull() {
        Pseudonymizer anonymize = new Pseudonymizer(Pseudonymizer.Mode.ANONYMIZE);
        assertThat(anonymize.scrubFreeText(null, "Anna", "Mayer", false)).isNull();
    }
}
