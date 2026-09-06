package at.jtphysio.ai;

public interface DocumentAiClient {

    String name();

    AiResult generate(AiRequest request);
}
