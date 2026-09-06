package at.jtphysio.ai;

import org.springframework.stereotype.Component;

@Component
public class MockAiClient implements DocumentAiClient {

    @Override
    public String name() {
        return "mock";
    }

    @Override
    public AiResult generate(AiRequest request) {
        String content = """
            Mock-Entwurf (kein echter KI-Aufruf)

            1. Befund / Anamnese
            Patient/in: %s
            %s

            2. Behandlung / Massnahmen
            Behandlung gem. Notizen; konkrete Massnahmen sind nach Freigabe zu ergaenzen.

            3. Verlauf und Reaktion des Patienten
            Noch zu erfassen.

            4. Empfehlung / naechste Schritte
            Behandlungsplan mit Patient/in abstimmen und Verlauf kontrollieren.
            """.formatted(request.patientName(), request.sourceNotes());
        return new AiResult(name(), "mock-doc", content);
    }
}
