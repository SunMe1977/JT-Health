package at.jtphysio.ai;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/**
 * Synthetische Freitext-Tests fuer die Pseudonymisierung (kein Spring-Kontext,
 * keine echten Patientendaten): Datenlecks (Namen, Adressen, Identifikatoren),
 * Fehl-Ersetzungen (Wortgrenzen, Messwerte) und stabile Pseudonyme.
 * Ausdruecklich KEIN Anonymisierungsnachweis – Best-Effort-Pseudonymisierung.
 */
class PseudonymScrubTest {

    private static final ScrubSubject ANNA_MUELLER = new ScrubSubject(
        "Anna-Maria", "Müller", "Musterstraße", "6020", "Innsbruck",
        "+43 664 123456", "anna.mueller@example.com", "Peter Huber", "0664 987654");

    private final Pseudonymizer scrubber =
        new Pseudonymizer(Pseudonymizer.Mode.ANONYMIZE, new PseudonymService("test-secret-1234567890"));

    private String scrub(String text) {
        return scrubber.scrubFreeText(text, ANNA_MUELLER, "PT-TESTPSEUDONYM", false);
    }

    @Test
    void nameCombinationsAndVariantsAreRemoved() {
        String scrubbed = scrub("Frau Anna-Maria Müller und Herr Müller, also Müller, Anna-Maria,"
            + " berichten. A. Müller nickt. Dr. Müller bestätigt. Anna Mueller war auch da.");
        assertThat(scrubbed)
            .doesNotContain("Anna").doesNotContain("Maria").doesNotContain("Müller")
            .doesNotContain("Mueller");
        assertThat(scrubbed).contains("PT-TESTPSEUDONYM");
    }

    @Test
    void addressesPhoneAndEmailAreRemoved() {
        String scrubbed = scrub("wohnt in der Musterstraße 12/3, 6020 Innsbruck (A-6020)."
            + " Kontakt +43 664 123456 und anna.mueller@example.com.");
        assertThat(scrubbed)
            .doesNotContain("Musterstraße").doesNotContain("Musterstrasse")
            .doesNotContain("6020").doesNotContain("Innsbruck").doesNotContain("A-6020")
            .doesNotContain("+43 664 123456").doesNotContain("anna.mueller@example.com");
        assertThat(scrubbed)
            .contains("[Adresse entfernt]")
            .contains("[Telefonnummer entfernt]")
            .contains("[E-Mail-Adresse entfernt]");
    }

    @Test
    void emergencyContactIsRemoved() {
        String scrubbed = scrub("Notfallkontakt Peter Huber, Tel. 0664 987654.");
        assertThat(scrubbed).doesNotContain("Peter Huber").doesNotContain("0664 987654");
    }

    @Test
    void identifiersAreRemovedWithCorrectMarkers() {
        String scrubbed = scrub("SVNR 1234 010180, IBAN AT61 1904 3002 3457 3201,"
            + " Vers-Nr AB123456C, geb. 01.02.1980 bzw. 1980-02-01.");
        assertThat(scrubbed)
            .doesNotContain("1234 010180").doesNotContain("AT61 1904 3002 3457 3201")
            .doesNotContain("AB123456C").doesNotContain("01.02.1980").doesNotContain("1980-02-01");
        assertThat(scrubbed)
            .contains("[Sozialversicherungsnummer entfernt]")
            .contains("[IBAN entfernt]")
            .contains("[Versicherungsnummer entfernt]")
            .contains("[Geburtsdatum entfernt]");
    }

    @Test
    void medicalMeasurementsArePreserved() {
        ScrubSubject plain = ScrubSubject.namesOnly("Anna", "Mayer");
        String text = "Blutdruck 120/80 mmHg, VAS 7/10, Gewicht 85 kg, Groesse 180 cm,"
            + " 3x10 Wiederholungen, seit 2020 beschwerdefrei, Kontrolle 14:30 Uhr.";
        String scrubbed = scrubber.scrubFreeText(text, plain, "PT-TESTPSEUDONYM", false);
        assertThat(scrubbed).isEqualTo(text);
    }

    @Test
    void wordBoundariesPreventFalseReplacements() {
        ScrubSubject tricky = new ScrubSubject("Li", "Au", null, null, "Hall",
            null, null, null, null);
        String text = "Autobahn und Halluzinationen, Progression der Therapie.";
        String scrubbed = scrubber.scrubFreeText(text, tricky, "PT-TESTPSEUDONYM", false);
        assertThat(scrubbed).isEqualTo(text);
    }

    @Test
    void existingPseudonymsSurviveRescrub() {
        // Bestandsdokumente (altes 8-stelliges wie neues 32-stelliges Format)
        // duerfen bei erneuter Bereinigung (z. B. Kommunikation aus alter Doku)
        // nicht veraendert werden.
        String text = "Wie in PT-A1B2C3D4 und PT-0123456789ABCDEF0123456789ABCDEF dokumentiert.";
        String scrubbed = scrub(text);
        assertThat(scrubbed).isEqualTo(text);
    }

    @Test
    void consentBypassesScrubbing() {
        Pseudonymizer identifiable = new Pseudonymizer(Pseudonymizer.Mode.IDENTIFIABLE,
            new PseudonymService("test-secret-1234567890"));
        String text = "Anna-Maria Müller, Musterstraße 12, 0176 1234567.";
        assertThat(identifiable.scrubFreeText(text, ANNA_MUELLER, "PT-TESTPSEUDONYM", true))
            .isEqualTo(text);
    }

    @Test
    void nullTextStaysNull() {
        assertThat(scrubber.scrubFreeText(null, ANNA_MUELLER, "PT-TESTPSEUDONYM", false)).isNull();
    }
}
