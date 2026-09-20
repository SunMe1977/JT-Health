package at.jtphysio.ai;

public interface DocumentAiClient {

    String name();

    AiResult generate(AiRequest request);

    /**
     * Optionales Modell-Override (z. B. Kilo-Selectbox). Standard: wird ignoriert.
     * Entfernt die instanceof-Verzweigungen in den Services – polymorph statt
     * {@code if (client instanceof KiloAiClient)}.
     */
    default AiResult generate(AiRequest request, String modelOverride) {
        return generate(request);
    }

    default boolean supportsModelOverride() {
        return false;
    }
}
