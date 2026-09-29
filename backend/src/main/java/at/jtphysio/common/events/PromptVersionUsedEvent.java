package at.jtphysio.common.events;

/**
 * Eine Prompt-Version wurde von einem Dokument verwendet
 * (documentation.prompt_version_id). Die Admin-Seite markiert die Version
 * daraufhin als unveraenderbar - Inhaltsaenderungen legen danach eine neue
 * Version an. Als Event gekapselt, damit die Patienten-Anwendungsschicht
 * keine Admin-Interna (Repositories) kennen muss (ArchitectureTest).
 */
public record PromptVersionUsedEvent(Long promptVersionId) {
}
