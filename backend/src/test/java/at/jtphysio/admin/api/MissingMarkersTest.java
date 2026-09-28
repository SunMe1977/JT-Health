package at.jtphysio.admin.api;

import org.assertj.core.api.Assertions;
import org.junit.jupiter.api.Test;

import at.jtphysio.admin.application.PromptEvaluationService;

/**
 * Marker-Vergleich ist Umlaut-tolerant: Modelle schreiben "nächste Schritte"
 * oder "Maßnahmen", Marker sind ASCII ("naechste", "Massnahmen").
 */
class MissingMarkersTest {

    private static final String MARKERS =
        "1. Befund / Anamnese;2. Behandlung / Massnahmen;4. Empfehlung / naechste Schritte";

    @Test
    void umlautOutputMatchesAsciiMarkers() {
        String output = "### 1. Befund / Anamnese\nText\n### 2. Behandlung / Maßnahmen\nText\n"
            + "### 4. Empfehlung / nächste Schritte\nText";
        Assertions.assertThat(PromptEvaluationService.missingMarkers(MARKERS, output)).isEmpty();
    }

    @Test
    void reallyMissingSectionIsStillReported() {
        String output = "### 1. Befund / Anamnese\nText\n### 2. Behandlung / Maßnahmen\nText";
        Assertions.assertThat(PromptEvaluationService.missingMarkers(MARKERS, output))
            .containsExactly("4. Empfehlung / naechste Schritte");
    }

    @Test
    void nullOutputReportsAllMarkers() {
        Assertions.assertThat(PromptEvaluationService.missingMarkers(MARKERS, null)).hasSize(3);
    }

    @Test
    void markdownBoldDoesNotBreakMatch() {
        String output = "1. **Findings / Medical History**\nText\n"
            + "2. **Treatment / Interventions**\nText\n";
        Assertions.assertThat(PromptEvaluationService.missingMarkers(
            "1. Findings / Medical History;2. Treatment / Interventions", output)).isEmpty();
    }

    @Test
    void caseAndSlashSpacingDoNotBreakMatch() {
        String output = "## 3. Progress and Patient Response\nText\n"
            + "## 4. Recommendations / Next Steps\nText\n";
        Assertions.assertThat(PromptEvaluationService.missingMarkers(
            "Progress and patient response;Recommendations/Next Steps", output)).isEmpty();
    }

    @Test
    void numberedMarkersMatchUnnumberedOutputAndViceVersa() {
        Assertions.assertThat(PromptEvaluationService.missingMarkers(
            "1. Befund / Anamnese", "Befund / Anamnese\nText")).isEmpty();
        Assertions.assertThat(PromptEvaluationService.missingMarkers(
            "Befund / Anamnese", "1. Befund / Anamnese\nText")).isEmpty();
    }

    @Test
    void typoInMarkerIsStillReported() {
        String output = "3. Progress and Patient Response\nText\n";
        Assertions.assertThat(PromptEvaluationService.missingMarkers(
            "Progression and Patient Response", output)).containsExactly("Progression and Patient Response");
    }

    @Test
    void wrongLanguageIsStillReported() {
        String output = "1. Findings / Medical History\nText\n";
        Assertions.assertThat(PromptEvaluationService.missingMarkers(
            "1. Befund / Anamnese", output)).containsExactly("1. Befund / Anamnese");
    }

    @Test
    void safetyShortCircuitHasNoMarkers() {
        Assertions.assertThat(PromptEvaluationService.missingMarkers(
            "1. Befund / Anamnese;2. Behandlung / Massnahmen", "User Safety: safe"))
            .hasSize(2);
    }
}
