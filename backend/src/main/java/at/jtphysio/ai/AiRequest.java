package at.jtphysio.ai;

public record AiRequest(String patientName, String sourceNotes, String promptContent) {
}
