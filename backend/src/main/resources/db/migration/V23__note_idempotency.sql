ALTER TABLE patient_note ADD COLUMN request_key VARCHAR(36);
CREATE UNIQUE INDEX uq_note_request ON patient_note (organisation_id, patient_id, author, request_key);
