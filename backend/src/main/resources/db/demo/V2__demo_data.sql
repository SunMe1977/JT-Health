-- Nur mit Spring-Profil "demo" aktiv (db/demo).

INSERT INTO organisation (name) VALUES ('Physio Praxis JT Demo');
INSERT INTO organisation (name) VALUES ('Therapiezentrum Alpenblick');

INSERT INTO patient (organisation_id, first_name, last_name) VALUES
    ((SELECT id FROM organisation WHERE name = 'Physio Praxis JT Demo'), 'Anna', 'Mayer'),
    ((SELECT id FROM organisation WHERE name = 'Physio Praxis JT Demo'), 'Lukas', 'Berger'),
    ((SELECT id FROM organisation WHERE name = 'Physio Praxis JT Demo'), 'Elena', 'Wagner');

INSERT INTO patient (organisation_id, first_name, last_name) VALUES
    ((SELECT id FROM organisation WHERE name = 'Therapiezentrum Alpenblick'), 'Markus', 'Hofer'),
    ((SELECT id FROM organisation WHERE name = 'Therapiezentrum Alpenblick'), 'Julia', 'Gruber'),
    ((SELECT id FROM organisation WHERE name = 'Therapiezentrum Alpenblick'), 'Stefan', 'Leitner');
