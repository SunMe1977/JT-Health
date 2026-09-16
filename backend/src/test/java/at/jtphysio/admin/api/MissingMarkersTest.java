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
}
