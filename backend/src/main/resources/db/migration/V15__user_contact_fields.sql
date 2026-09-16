-- Benutzer-Stammdaten: Vor-/Nachname, E-Mail, Telefon.
-- Alle Spalten NULL-able (Bestandsdaten bleiben gueltig).
-- Ein Statement pro Spalte (H2-kompatibel).
ALTER TABLE app_user ADD COLUMN first_name VARCHAR(100);
ALTER TABLE app_user ADD COLUMN last_name VARCHAR(100);
ALTER TABLE app_user ADD COLUMN email VARCHAR(200);
ALTER TABLE app_user ADD COLUMN phone VARCHAR(50);
