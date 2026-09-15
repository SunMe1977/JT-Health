-- Demo-Mandant B ("Therapiezentrum Alpenblick"): Benutzer, Dokument, Audit.
-- Nur mit Spring-Profil "demo" aktiv. Setzt Core-Migration V6 (Audit-Spalten) voraus.

INSERT INTO app_user (organisation_id, username, password_hash, display_name, role, enabled)
SELECT o.id, 'therapeutB', '$2a$10$J1uUuc2R/3Wa8EO0ELTeQePYYgDA8fyffqOLnYQW6.1cZ5UE1zCOG',
       'Dr. B (Alpenblick)', 'THERAPIST', TRUE
FROM organisation o WHERE o.name = 'Therapiezentrum Alpenblick';

INSERT INTO documentation (organisation_id, patient_id, source_notes, ai_draft, content, status,
                           ai_provider, ai_model, prompt_version_id, created_by, approved_by)
SELECT o.id, p.id,
    'Behandlungsnotizen Demo-Mandant B (synthetisch).',
    '1. Befund / Anamnese
Ersteinschaetzung Demo-Mandant B.

2. Behandlung / Massnahmen
Keine Massnahmen dokumentiert.

3. Verlauf und Reaktion des Patienten
Noch zu erfassen.

4. Empfehlung / naechste Schritte
Fachliche Pruefung und Freigabe erforderlich.',
    NULL, 'DRAFT', 'mock', 'mock-doc', 1, 'therapeutB', NULL
FROM organisation o
JOIN patient p ON p.organisation_id = o.id
WHERE o.name = 'Therapiezentrum Alpenblick' AND p.last_name = 'Hofer' AND p.first_name = 'Markus';

INSERT INTO audit_log (organisation_id, actor, action, model, prompt_version, patient_id,
                       documentation_id, detail, actor_user_id, entity_type, entity_id)
SELECT o.id, 'therapeutB', 'AI_DOCUMENT_GENERATED', 'mock-doc', 'Dokumentation Physiotherapie v1',
       p.id, d.id, 'KI-Dokumentation als Entwurf erstellt (documentId=' || d.id || ', patientId=' || p.id || ')', u.id, 'DOCUMENTATION', d.id
FROM organisation o
JOIN patient p ON p.organisation_id = o.id
JOIN documentation d ON d.patient_id = p.id AND d.organisation_id = o.id
JOIN app_user u ON u.username = 'therapeutB' AND u.organisation_id = o.id
WHERE o.name = 'Therapiezentrum Alpenblick' AND p.last_name = 'Hofer' AND p.first_name = 'Markus';
