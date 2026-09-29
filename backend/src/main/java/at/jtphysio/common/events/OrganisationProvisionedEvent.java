package at.jtphysio.common.events;

/**
 * Eine Organisation wurde neu angelegt (derzeit nur AdminBootstrap bei
 * Frischinstallation ohne Demo-Seeds). Die Admin-Seite stellt daraufhin die
 * mandanteneigene Grundausstattung bereit (aktiver Default-Prompt,
 * Evaluierungs-Testfaelle), damit der neue Mandant sofort autark arbeiten
 * kann. Als Event gekapselt, damit die Benutzer-Verwaltung keine
 * Admin-Interna (Repositories) kennen muss (ArchitectureTest).
 */
public record OrganisationProvisionedEvent(Long organisationId) {
}
