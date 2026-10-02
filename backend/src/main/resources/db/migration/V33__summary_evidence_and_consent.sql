ALTER TABLE portal_clinical_summary ADD COLUMN original_draft TEXT NOT NULL DEFAULT '';
UPDATE portal_clinical_summary SET original_draft=content;
ALTER TABLE portal_ai_consent ADD COLUMN provider VARCHAR(60) NOT NULL DEFAULT '';
