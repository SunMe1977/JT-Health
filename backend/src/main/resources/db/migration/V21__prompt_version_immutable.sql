-- Prompt-Versionen wirklich unveraenderbar machen: Sobald eine Version von einem
-- Dokument verwendet wird (documentation.prompt_version_id), darf ihr Inhalt nicht
-- mehr ueberschrieben werden - Inhaltsaenderungen legen eine neue Version an
-- (Copy-on-Write in PromptAdminService). Das Flag haelt den Zustand explizit fest,
-- damit "bereits verwendet" stabil bleibt, auch wenn Dokumente spaeter geloescht
-- werden (z. B. Patienten-Purge). Schonende Migration:
-- - Neue Spalte mit DEFAULT FALSE (alle bestehenden Zeilen bleiben gueltig).
-- - Backfill: alle Versionen, auf die Dokumente verweisen, werden unveraenderbar.
-- Hinweis: Laeuft nach allen Demo-Seeds (V21 > V19), erfasst also auch Demo-Daten.
-- Wer kuenftig Demo-Dokumente per SQL anlegt, setzt immutable fuer die
-- referenzierte Version bitte direkt mit (App-Code tut das automatisch).
ALTER TABLE prompt_version ADD COLUMN immutable BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE prompt_version
SET immutable = TRUE
WHERE id IN (SELECT DISTINCT prompt_version_id FROM documentation WHERE prompt_version_id IS NOT NULL);
