-- Nur mit Spring-Profil "demo" aktiv (db/demo).

-- Demo-Termine relativ zu heute, damit Dashboard ("Heute") und Termine-Seite
-- unabhaengig vom Ausfuehrungsdatum befuellt sind. Nur Berger/Wagner, damit
-- bestehende Test-Assertions zu Patient 1 (Mayer) stabil bleiben.
INSERT INTO appointment (organisation_id, patient_id, occurs_at, reason, created_by)
SELECT o.id, p.id, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '9' HOUR, 'Physiotherapie', 'therapeut'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Berger' AND p.first_name = 'Lukas';

INSERT INTO appointment (organisation_id, patient_id, occurs_at, reason, created_by)
SELECT o.id, p.id, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '11' HOUR + INTERVAL '30' MINUTE, 'Erstbehandlung', 'mitarbeiter'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Wagner' AND p.first_name = 'Elena';

INSERT INTO appointment (organisation_id, patient_id, occurs_at, reason, created_by)
SELECT o.id, p.id, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '1' DAY + INTERVAL '10' HOUR, 'Nachbehandlung', 'therapeut'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Berger' AND p.first_name = 'Lukas';

INSERT INTO appointment (organisation_id, patient_id, occurs_at, reason, created_by)
SELECT o.id, p.id, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '2' DAY + INTERVAL '14' HOUR, 'Kontrolle', 'therapeut'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Wagner' AND p.first_name = 'Elena';
