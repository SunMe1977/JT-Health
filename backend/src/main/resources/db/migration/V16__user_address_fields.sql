-- Benutzer-Adressdaten: Strasse, PLZ, Ort, Land.
-- Alle Spalten NULL-able (Bestandsdaten bleiben gueltig).
-- Ein Statement pro Spalte (H2-kompatibel).
ALTER TABLE app_user ADD COLUMN street VARCHAR(200);
ALTER TABLE app_user ADD COLUMN zip_code VARCHAR(20);
ALTER TABLE app_user ADD COLUMN city VARCHAR(100);
ALTER TABLE app_user ADD COLUMN country VARCHAR(100);
