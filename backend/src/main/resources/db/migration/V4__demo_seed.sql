INSERT INTO prompt_version (name, version, content, active) VALUES (
    'Dokumentation Physiotherapie',
    1,
    'Du bist eine unterstuetzende KI fuer eine Physiotherapie-Praxis. Erstelle aus den Behandlungseingaben des Therapeuten eine strukturierte, fachliche Dokumentation in deutscher Sprache.

    Struktur der Ausgabe:
    1. Befund / Anamnese
    2. Behandlung / Massnahmen
    3. Verlauf und Reaktion des Patienten
    4. Empfehlung / naechste Schritte

    Hinweise:
    - Formuliere sachlich, praezise und ohne medizinische Diagnosen zu stellen.
    - Uebernimm nur Informationen, die tatsaechlich in der Eingabe stehen.
    - Kennzeichne unklar formuliertes, statt es zu erfinden.
    - Uebliche Begriffe koennen auch mit geschriebenen Umlauten erscheinen.',
    TRUE
);

INSERT INTO ai_provider (name, model, base_url, active) VALUES
    ('deepseek', 'deepseek-chat', 'https://api.deepseek.com', TRUE),
    ('mock', 'mock-doc', 'local', TRUE);

INSERT INTO app_user (organisation_id, username, password_hash, display_name, role, enabled)
SELECT o.id, 'admin', '$2a$10$BxNfz5sKIO4FPIz0C9PpjORDJ.mj9q3LpcV9.JfNnDsqcQvyXYg0.', 'Admin (Praxis)', 'ADMIN', TRUE
FROM organisation o WHERE o.name = 'Physio Praxis JT Demo';

INSERT INTO app_user (organisation_id, username, password_hash, display_name, role, enabled)
SELECT o.id, 'therapeut', '$2a$10$h7fg1yY5opDYf5m/HyL/wunHt8hBHjm3wNT94plT8/Oq7PdwNN6k.', 'Hannah Therapeut', 'THERAPIST', TRUE
FROM organisation o WHERE o.name = 'Physio Praxis JT Demo';

INSERT INTO app_user (organisation_id, username, password_hash, display_name, role, enabled)
SELECT o.id, 'mitarbeiter', '$2a$10$H6Uj6Iy8mCjs8W3zfgqIdegA0pZRrVANU9x90F8RmJgny2b5a9KU6', 'Peter Mitarbeiter', 'MITARBEITER', TRUE
FROM organisation o WHERE o.name = 'Physio Praxis JT Demo';

INSERT INTO appointment (organisation_id, patient_id, occurs_at, reason, created_by)
SELECT o.id, p.id, TIMESTAMP '2026-09-10 09:00:00', 'Erstgespraech / Aufnahme', 'admin'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Mayer' AND p.first_name = 'Anna';

INSERT INTO appointment (organisation_id, patient_id, occurs_at, reason, created_by)
SELECT o.id, p.id, TIMESTAMP '2026-09-11 10:30:00', 'Behandlung Ruecken', 'therapeut'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Berger' AND p.first_name = 'Lukas';

INSERT INTO appointment (organisation_id, patient_id, occurs_at, reason, created_by)
SELECT o.id, p.id, TIMESTAMP '2026-09-12 14:00:00', 'Folgetermin Schulter', 'mitarbeiter'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Wagner' AND p.first_name = 'Elena';

INSERT INTO patient_note (organisation_id, patient_id, body, author)
SELECT o.id, p.id, 'Patientin berichtet ueber anhaltende Kniebeschwerden seit dem Laufurlaub im August.', 'therapeut'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Mayer' AND p.first_name = 'Anna';

INSERT INTO patient_note (organisation_id, patient_id, body, author)
SELECT o.id, p.id, 'Kommende Woche laengere Autofahrt geplant - ggf. Sitzplatzuebung empfehlen.', 'mitarbeiter'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Berger' AND p.first_name = 'Lukas';

INSERT INTO patient_note (organisation_id, patient_id, body, author)
SELECT o.id, p.id, 'Moechte kuenftig Termine am Vormittag.', 'mitarbeiter'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Wagner' AND p.first_name = 'Elena';

INSERT INTO documentation (organisation_id, patient_id, source_notes, ai_draft, content, status, ai_provider, ai_model, prompt_version_id, created_by, approved_by)
SELECT o.id, p.id,
    'Patient klagt ueber Schmerzen im linken Knie beim Treppensteigen. Behandlung: Mobilisation und Krafstraining. Vertraegt Uebungen gut.',
    '1. Befund / Anamnese\nSchmerzen im linken Knie, insbesondere beim Treppensteigen.\n\n2. Behandlung / Massnahmen\nMobilisation des Kniegelenks, Krafstraining der Beinmuskulatur.\n\n3. Verlauf und Reaktion des Patienten\nPatient vertraegt die Uebungen gut, keine unerwuenschten Reaktionen.\n\n4. Empfehlung / naechste Schritte\nUebungsprogramm fortsetzen, Belastung schrittweise steigern.',
    '1. Befund / Anamnese\nSchmerzen im linken Knie, insbesondere beim Treppensteigen.\n\n2. Behandlung / Massnahmen\nMobilisation des Kniegelenks, Krafstraining der Beinmuskulatur.\n\n3. Verlauf und Reaktion des Patienten\nPatient vertraegt die Uebungen gut, keine unerwuenschten Reaktionen.\n\n4. Empfehlung / naechste Schritte\nUebungsprogramm fortsetzen, Belastung schrittweise steigern.',
    'APPROVED', 'mock', 'mock-doc', 1, 'therapeut', 'therapeut'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Mayer' AND p.first_name = 'Anna';

INSERT INTO documentation (organisation_id, patient_id, source_notes, ai_draft, content, status, ai_provider, ai_model, prompt_version_id, created_by)
SELECT o.id, p.id,
    'Neue Beschwerden im unteren Ruecken nach dem Gartenumbau. Bisher keine Behandlung.',
    '1. Befund / Anamnese\nNeue Beschwerden im unteren Ruecken nach dem Gartenumbau. Bisher keine Behandlung.\n\n2. Behandlung / Massnahmen\nNoch keine Behandlung dokumentiert.\n\n3. Verlauf und Reaktion des Patienten\n-\n\n4. Empfehlung / naechste Schritte\nErstgespraech vertiefen und Behandlungsplan abstimmen.',
    NULL, 'DRAFT', 'mock', 'mock-doc', 1, 'therapeut'
FROM organisation o JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Berger' AND p.first_name = 'Lukas';

INSERT INTO audit_log (organisation_id, actor, action, model, prompt_version, patient_id, documentation_id, detail)
SELECT o.id, 'therapeut', 'GENERATE', 'mock-doc', 'Dokumentation Physiotherapie v1', p.id, d.id, 'Entwurf generiert fuer Anna Mayer'
FROM organisation o
JOIN patient p ON p.organisation_id = o.id
JOIN documentation d ON d.patient_id = p.id AND d.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Mayer' AND p.first_name = 'Anna';

INSERT INTO audit_log (organisation_id, actor, action, model, prompt_version, patient_id, documentation_id, detail)
SELECT o.id, 'therapeut', 'APPROVE', 'mock-doc', 'Dokumentation Physiotherapie v1', p.id, d.id, 'Dokumentation freigegeben fuer Anna Mayer'
FROM organisation o
JOIN patient p ON p.organisation_id = o.id
JOIN documentation d ON d.patient_id = p.id AND d.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Mayer' AND p.first_name = 'Anna';

INSERT INTO audit_log (organisation_id, actor, action, model, prompt_version, patient_id, documentation_id, detail)
SELECT o.id, 'therapeut', 'GENERATE', 'mock-doc', 'Dokumentation Physiotherapie v1', p.id, d.id, 'Entwurf generiert fuer Lukas Berger'
FROM organisation o
JOIN patient p ON p.organisation_id = o.id
JOIN documentation d ON d.patient_id = p.id AND d.organisation_id = o.id
WHERE o.name = 'Physio Praxis JT Demo' AND p.last_name = 'Berger' AND p.first_name = 'Lukas';
