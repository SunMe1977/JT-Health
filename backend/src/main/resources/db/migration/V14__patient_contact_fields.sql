-- Stammdaten-Erweiterung: Adresse, Kontakt, Geburtsdatum, Notfallkontakt.
-- Alle Spalten NULL-able (Bestandsdaten bleiben gueltig); keine PII in Defaults.
-- Ein Statement pro Spalte (H2-kompatibel).
ALTER TABLE patient ADD COLUMN street VARCHAR(200);
ALTER TABLE patient ADD COLUMN zip_code VARCHAR(20);
ALTER TABLE patient ADD COLUMN city VARCHAR(100);
ALTER TABLE patient ADD COLUMN country VARCHAR(100);
ALTER TABLE patient ADD COLUMN phone VARCHAR(50);
ALTER TABLE patient ADD COLUMN email VARCHAR(200);
ALTER TABLE patient ADD COLUMN birth_date DATE;
ALTER TABLE patient ADD COLUMN emergency_contact_name VARCHAR(200);
ALTER TABLE patient ADD COLUMN emergency_contact_phone VARCHAR(50);
