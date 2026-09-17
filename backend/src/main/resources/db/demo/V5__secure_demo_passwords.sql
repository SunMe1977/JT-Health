-- Nur mit Spring-Profil "demo" aktiv (db/demo).

UPDATE app_user
SET password_hash = '$2a$10$w935DkKStvI.Nakbvg.PxuDSFphYzpOshVYiGg803yJ/uaDisw2OK'
WHERE username = 'admin';

UPDATE app_user
SET password_hash = '$2a$10$AnLCU29KrV/pQMVV80/NeO4XqrfUOIFlXDkoI.DjZ5b8VWhVZ4ofu'
WHERE username = 'therapeut';

UPDATE app_user
SET password_hash = '$2a$10$Cnq8cPa4IwSi1QhrhfV7puKOIBeU1NMlxUlkd371PigSNyyj3OLHK'
WHERE username = 'mitarbeiter';
