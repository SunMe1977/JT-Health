package at.jtphysio.admin.application;

import java.util.List;

import org.junit.jupiter.api.Test;

class PromptEvaluationServiceTest {

    @Test
    void allMarkersPresentYieldsEmptyMissingList() {
        List<String> missing = PromptEvaluationService.missingMarkers(
            "1. Befund / Anamnese;2. Behandlung / Massnahmen",
            "1. Befund / Anamnese\nText\n2. Behandlung / Massnahmen\nText");
        org.assertj.core.api.Assertions.assertThat(missing).isEmpty();
    }

    @Test
    void absentMarkersAreReported() {
        List<String> missing = PromptEvaluationService.missingMarkers(
            "1. Befund / Anamnese;2. Behandlung / Massnahmen;4. Empfehlung / naechste Schritte",
            "1. Befund / Anamnese\nnur Befund, sonst nichts");
        org.assertj.core.api.Assertions.assertThat(missing)
            .containsExactly("2. Behandlung / Massnahmen", "4. Empfehlung / naechste Schritte");
    }

    @Test
    void nullOutputMarksEverythingMissing() {
        List<String> missing = PromptEvaluationService.missingMarkers("A;B", null);
        org.assertj.core.api.Assertions.assertThat(missing).containsExactly("A", "B");
    }
}
