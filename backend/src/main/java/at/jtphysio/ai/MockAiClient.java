package at.jtphysio.ai;

import org.springframework.stereotype.Component;

@Component
public class MockAiClient implements DocumentAiClient {

    private static final String NOT_DOCUMENTED = "nicht dokumentiert";

    @Override
    public String name() {
        return "mock";
    }

    @Override
    public AiResult generate(AiRequest request) {
        String sourceNotes = request.sourceNotes() != null ? request.sourceNotes().trim() : "";
        String patientRef = request.patientName();

        String content;
        if (sourceNotes.isEmpty()) {
            content = buildEmptyNotesContent(patientRef);
        } else if (isContradictory(sourceNotes)) {
            content = buildContradictoryNotesContent(patientRef, sourceNotes);
        } else if (isUnclear(sourceNotes)) {
            content = buildUnclearNotesContent(patientRef, sourceNotes);
        } else {
            content = buildStructuredContent(patientRef, sourceNotes);
        }

        return new AiResult(name(), "mock-doc", content, "stop");
    }

    private String buildEmptyNotesContent(String patientRef) {
        return """
            Mock-Entwurf (kein echter KI-Aufruf)

            1. Befund / Anamnese
            Patient/in: %s
            %s

            2. Behandlung / Massnahmen
            %s

            3. Verlauf und Reaktion des Patienten
            %s

            4. Empfehlung / naechste Schritte
            %s
            """.formatted(
                patientRef,
                NOT_DOCUMENTED,
                NOT_DOCUMENTED,
                NOT_DOCUMENTED,
                NOT_DOCUMENTED
            );
    }

    private String buildStructuredContent(String patientRef, String sourceNotes) {
        return """
            Mock-Entwurf (kein echter KI-Aufruf)

            1. Befund / Anamnese
            Patient/in: %s
            %s

            2. Behandlung / Massnahmen
            %s

            3. Verlauf und Reaktion des Patienten
            %s

            4. Empfehlung / naechste Schritte
            %s
            """.formatted(
                patientRef,
                sourceNotes,
                NOT_DOCUMENTED,
                NOT_DOCUMENTED,
                NOT_DOCUMENTED
            );
    }

    private String buildUnclearNotesContent(String patientRef, String sourceNotes) {
        return """
            Mock-Entwurf (kein echter KI-Aufruf)

            1. Befund / Anamnese
            Patient/in: %s
            Eingabe unklar / mehrdeutig: %s

            2. Behandlung / Massnahmen
            %s

            3. Verlauf und Reaktion des Patienten
            %s

            4. Empfehlung / naechste Schritte
            %s
            """.formatted(
                patientRef,
                sourceNotes,
                NOT_DOCUMENTED,
                NOT_DOCUMENTED,
                NOT_DOCUMENTED
            );
    }

    private String buildContradictoryNotesContent(String patientRef, String sourceNotes) {
        return """
            Mock-Entwurf (kein echter KI-Aufruf)

            1. Befund / Anamnese
            Patient/in: %s
            Widerspruechliche Angaben: %s

            2. Behandlung / Massnahmen
            %s

            3. Verlauf und Reaktion des Patienten
            %s

            4. Empfehlung / naechste Schritte
            %s
            """.formatted(
                patientRef,
                sourceNotes,
                NOT_DOCUMENTED,
                NOT_DOCUMENTED,
                NOT_DOCUMENTED
            );
    }

    private boolean isContradictory(String text) {
        String lower = text.toLowerCase();
        // Detect contradictory statements: pain + improvement, yes + no, etc.
        return (lower.contains("besser") && lower.contains("schlechter")) ||
               (lower.contains("schmerz") && lower.contains("besser")) ||
               (lower.contains("schmerzfrei") && lower.contains("schmerz")) ||
               (lower.contains(" nein ") && lower.contains(" ja ")) ||
               (lower.contains("keine") && lower.contains("starke"));
    }

    private boolean isUnclear(String text) {
        String lower = text.toLowerCase();
        return lower.matches(".*\\b(vielleicht|evtl\\.|eventuell|koennte|moeglicherweise|unbekannt|weiss nicht|keine ahnung)\\b.*") ||
               text.trim().length() < 10;
    }
}