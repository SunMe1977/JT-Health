package at.jtphysio.patient.application;

/**
 * Versionskonflikt beim Speichern eines Dokumententwurfs (HTTP 409).
 *
 * <p>Entsteht, wenn der Client eine {@code draftVersion} mitschickt, die nicht mehr
 * dem Serverstand entspricht — also jemand anderes denselben Entwurf zwischenzeitlich
 * gespeichert hat. Der ausloesende Schreibvorgang wird verworfen; niemals wird
 * ueberschrieben. Der Konflikt traegt den aktuellen Serverstand, damit der Client
 * eine verstaendliche Entscheidung anbieten kann (Serverstand uebernehmen, eigene
 * Fassung bewahren oder beide Fassungen nebeneinander anzeigen).
 */
public class DocumentDraftConflictException extends RuntimeException {

    private final transient DocumentDraftConflict conflict;

    public DocumentDraftConflictException(String message, DocumentDraftConflict conflict) {
        super(message);
        this.conflict = conflict;
    }

    public DocumentDraftConflict getConflict() {
        return conflict;
    }

    /**
     * Serverstand zum Zeitpunkt des Konflikts: Text, Version, letzter Bearbeiter und
     * Speicherzeitpunkt. Reicht dem Client zur Anzeige und zur Konfliktauflösung.
     */
    public record DocumentDraftConflict(String serverContent, long serverVersion, String serverUpdatedBy,
                                        java.time.LocalDateTime serverUpdatedAt, String status) {
    }
}
