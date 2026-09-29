-- V22: Mandantentrennung fuer Prompt-Katalog, Evaluationen und Testfaelle.
-- Jede Organisation sieht und veraendert nur eigene Daten (fremde IDs -> 404).
--
-- Strategie (schonend, IDs der Originale bleiben stabil):
-- - prompt_version/test_case/evaluation erhalten organisation_id.
-- - Originale gehoeren der aeltesten nutzenden Organisation (danach: aelteste
--   Organisation). Mitnutzende Organisationen erhalten Klone (gleicher Name und
--   gleiche Version, inaktiv geerbt bzw. Fix-up unten); ihre Dokument- und
--   Evaluations-Verweise werden auf die eigenen Klone umgebogen.
-- - Evaluationen werden per Reviewer-Benutzer zugeordnet (Fallback: Org der
--   Prompt-Version, Notnagel: aelteste Org).
-- - Frische Installationen (noch keine Organisation) behalten NULL als
--   Uebergang: Die Provisionierung neuer Organisationen adoptiert verwaiste
--   Zeilen (siehe PromptCatalogProvisioningListener).
-- - Testfall-Kopien je Organisation folgen in V23 (Java-Migration), weil der
--   auto-generierte Unique-Name auf test_key nicht portabel per SQL droppbar
--   ist (H2: CONSTRAINT_<n>, Postgres: prompt_test_case_test_key_key).

-- 1) prompt_version: Org-Spalte (nullable fuer Backfill/Frischinstallation).
ALTER TABLE prompt_version ADD COLUMN organisation_id BIGINT REFERENCES organisation (id);

-- 2) Ownership: aelteste nutzende Org, sonst aelteste Org.
UPDATE prompt_version pv SET organisation_id = (
    SELECT MIN(d.organisation_id) FROM documentation d WHERE d.prompt_version_id = pv.id
) WHERE EXISTS (SELECT 1 FROM documentation d WHERE d.prompt_version_id = pv.id);
UPDATE prompt_version SET organisation_id = (SELECT MIN(id) FROM organisation)
WHERE organisation_id IS NULL AND EXISTS (SELECT 1 FROM organisation);

-- 3) Eindeutigkeit gilt je Organisation (Klone teilen Name + Version).
ALTER TABLE prompt_version DROP CONSTRAINT uq_prompt_name_version;
ALTER TABLE prompt_version ADD CONSTRAINT uq_prompt_org_name_version
    UNIQUE (organisation_id, name, version);
CREATE INDEX idx_prompt_version_org ON prompt_version (organisation_id);

-- 4) Klone fuer Organisationen, deren Dokumente auf fremde Versionen zeigen.
INSERT INTO prompt_version (name, version, content, active, immutable, organisation_id, created_at)
SELECT DISTINCT o.name, o.version, o.content, o.active, TRUE, d.organisation_id, o.created_at
FROM prompt_version o JOIN documentation d ON d.prompt_version_id = o.id
WHERE o.organisation_id <> d.organisation_id OR o.organisation_id IS NULL;

-- 5) prompt_evaluation: Org-Spalte (nullable fuer Backfill).
ALTER TABLE prompt_evaluation ADD COLUMN organisation_id BIGINT REFERENCES organisation (id);
CREATE INDEX idx_prompt_evaluation_org ON prompt_evaluation (organisation_id);

-- 6) Evaluations-Zuordnung: Reviewer-Benutzer, Fallback Prompt-Org, Notnagel aelteste Org.
UPDATE prompt_evaluation e SET organisation_id = (
    SELECT u.organisation_id FROM app_user u WHERE u.username = e.reviewer
) WHERE e.reviewer IS NOT NULL
AND EXISTS (SELECT 1 FROM app_user u WHERE u.username = e.reviewer);
UPDATE prompt_evaluation e SET organisation_id = (
    SELECT pv.organisation_id FROM prompt_version pv WHERE pv.id = e.prompt_version_id
) WHERE e.organisation_id IS NULL;
UPDATE prompt_evaluation SET organisation_id = (SELECT MIN(id) FROM organisation)
WHERE organisation_id IS NULL AND EXISTS (SELECT 1 FROM organisation);
ALTER TABLE prompt_evaluation ALTER COLUMN organisation_id SET NOT NULL;

-- 7) Klone fuer Organisationen, deren Evaluationen auf fremde Versionen zeigen
--    (nur wo noch kein eigener Klon aus Schritt 4 existiert).
INSERT INTO prompt_version (name, version, content, active, immutable, organisation_id, created_at)
SELECT DISTINCT o.name, o.version, o.content, FALSE, TRUE, e.organisation_id, o.created_at
FROM prompt_version o JOIN prompt_evaluation e ON e.prompt_version_id = o.id
WHERE (o.organisation_id <> e.organisation_id OR o.organisation_id IS NULL)
AND NOT EXISTS (SELECT 1 FROM prompt_version c
    WHERE c.organisation_id = e.organisation_id AND c.name = o.name AND c.version = o.version);

-- 8) Dokument-Verweise auf eigene Klone umbiegen (nur wo ein anderer Klon existiert).
UPDATE documentation d SET prompt_version_id = (
    SELECT c.id FROM prompt_version c, prompt_version o
    WHERE o.id = d.prompt_version_id
    AND c.organisation_id = d.organisation_id
    AND c.name = o.name AND c.version = o.version
) WHERE EXISTS (
    SELECT 1 FROM prompt_version c, prompt_version o
    WHERE o.id = d.prompt_version_id
    AND c.organisation_id = d.organisation_id
    AND c.name = o.name AND c.version = o.version
    AND c.id <> o.id
);

-- 9) Evaluations-Verweise auf eigene Version umbiegen (analog).
UPDATE prompt_evaluation e SET prompt_version_id = (
    SELECT c.id FROM prompt_version c, prompt_version o
    WHERE o.id = e.prompt_version_id
    AND c.organisation_id = e.organisation_id
    AND c.name = o.name AND c.version = o.version
) WHERE EXISTS (
    SELECT 1 FROM prompt_version c, prompt_version o
    WHERE o.id = e.prompt_version_id
    AND c.organisation_id = e.organisation_id
    AND c.name = o.name AND c.version = o.version
    AND c.id <> o.id
);

-- 10) Pro Organisation genau eine aktive Version (Generierungs-Default):
-- Wo keine aktive existiert, wird die neueste eigene aktiv.
UPDATE prompt_version pv SET active = TRUE
WHERE pv.organisation_id IS NOT NULL AND pv.active = FALSE
AND NOT EXISTS (SELECT 1 FROM prompt_version a
    WHERE a.organisation_id = pv.organisation_id AND a.active = TRUE)
AND pv.id = (SELECT MAX(m.id) FROM prompt_version m
    WHERE m.organisation_id = pv.organisation_id);

-- 11) prompt_test_case: Org-Spalte; Originale der aeltesten Org zuordnen.
-- Kopien je Organisation folgen in V23 (siehe Kopfkommentar).
ALTER TABLE prompt_test_case ADD COLUMN organisation_id BIGINT REFERENCES organisation (id);
CREATE INDEX idx_prompt_test_case_org ON prompt_test_case (organisation_id);
UPDATE prompt_test_case SET organisation_id = (SELECT MIN(id) FROM organisation)
WHERE organisation_id IS NULL AND EXISTS (SELECT 1 FROM organisation);
