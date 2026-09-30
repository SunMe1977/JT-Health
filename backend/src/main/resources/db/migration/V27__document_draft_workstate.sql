-- Serverseitiger Bearbeitungsstand fuer Dokumententwuerfe ("Entwurfs-Werkstand").
--
-- Ziel: Aenderungen an einem Entwurf (Status DRAFT) koennen gespeichert werden,
-- ohne freigegeben zu werden, und nach einem Neuladen wiederhergestellt werden.
--
-- Wichtig zur Trennung der Texte:
-- - ai_draft bleibt der unveraenderliche Original-Entwurf der KI (Provenienz).
-- - draft_content ist der bearbeitbare Arbeitsstand des Menschen.
-- - content bleibt der freigegebene Endbestand (Status APPROVED/REJECTED).
-- Ein Bearbeiten ueberschreibt niemals ai_draft; DocCompare/Vergleich bleiben
-- dadurch dauerhaft aussagekraeftig (was KI vorschlug vs. was der Mensch daraus machte).
--
-- draft_version ist der Optimistic-Locking-Zaehler: jeder gespeicherte
-- Bearbeitungsstand erhoeht ihn um 1. Der Client schickt die zuletzt gesehene
-- Version mit; passt sie nicht, lehnt der Server den Schreibvorgang mit 409 ab
-- (kein gegenseitiges Ueberschreiben bei paralleler Bearbeitung).
--
-- Bestehende Zeilen: draft_version startet bei 0, draft_content ist NULL, d.h.
-- "kein gespeicherter Bearbeitungsstand". Der Client faellt dann auf
-- ai_draft/content zurueck (Altbestand bleibt vollstaendig lesbar).
ALTER TABLE documentation ADD COLUMN draft_content TEXT;
ALTER TABLE documentation ADD COLUMN draft_version BIGINT NOT NULL DEFAULT 0;
ALTER TABLE documentation ADD COLUMN draft_updated_by VARCHAR(100);
ALTER TABLE documentation ADD COLUMN draft_updated_at TIMESTAMP;

-- Sortierung/Filterung "zuletzt bearbeitet" fuer Entwurfe.
CREATE INDEX idx_documentation_draft_updated ON documentation (organisation_id, draft_updated_at);
