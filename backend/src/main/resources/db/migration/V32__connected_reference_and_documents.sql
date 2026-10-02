CREATE TABLE portal_extraction (
 id VARCHAR(36) PRIMARY KEY, organisation_id BIGINT NOT NULL REFERENCES organisation(id),
 patient_id BIGINT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
 original_pdf BYTEA NOT NULL, sha256 VARCHAR(64) NOT NULL, extracted_text TEXT NOT NULL,
 page_metadata TEXT NOT NULL, expires_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_portal_extraction_patient ON portal_extraction(patient_id);
CREATE TABLE portal_attachment (
 report_id VARCHAR(36) PRIMARY KEY REFERENCES portal_report(id) ON DELETE CASCADE,
 original_pdf BYTEA NOT NULL, sha256 VARCHAR(64) NOT NULL, page_metadata TEXT NOT NULL
);
CREATE TABLE portal_ai_consent (
 patient_id BIGINT PRIMARY KEY REFERENCES patient(id) ON DELETE CASCADE,
 allowed BOOLEAN NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE portal_clinical_summary (
 id VARCHAR(36) PRIMARY KEY, organisation_id BIGINT NOT NULL REFERENCES organisation(id),
 report_id VARCHAR(36) NOT NULL REFERENCES portal_report(id) ON DELETE CASCADE,
 request_key VARCHAR(100) NOT NULL, source_hash VARCHAR(64) NOT NULL,
 status VARCHAR(30) NOT NULL, content TEXT NOT NULL DEFAULT '', provider VARCHAR(60) NOT NULL,
 model VARCHAR(150) NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 0,
 reviewed_by BIGINT REFERENCES app_user(id) ON DELETE SET NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, reviewed_at TIMESTAMP,
 UNIQUE(organisation_id,request_key)
);
CREATE TABLE reference_connection (
 organisation_id BIGINT PRIMARY KEY REFERENCES organisation(id),
 token_cipher TEXT NOT NULL, expires_at TIMESTAMP NOT NULL,
 webhook_cipher TEXT, subscribed_at TIMESTAMP
);
CREATE TABLE reference_oauth_state (
 state_hash VARCHAR(64) PRIMARY KEY, organisation_id BIGINT NOT NULL REFERENCES organisation(id),
 user_id BIGINT NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
 verifier_cipher TEXT NOT NULL, expires_at TIMESTAMP NOT NULL
);
CREATE TABLE reference_delivery (
 id VARCHAR(36) PRIMARY KEY, event_id VARCHAR(36) NOT NULL REFERENCES integration_webhook(id) ON DELETE CASCADE,
 organisation_id BIGINT NOT NULL REFERENCES organisation(id), state VARCHAR(30) NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0, next_attempt TIMESTAMP NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(event_id)
);
CREATE INDEX idx_reference_delivery_due ON reference_delivery(state,next_attempt);
CREATE TABLE reference_inbound (
 id VARCHAR(80) PRIMARY KEY, organisation_id BIGINT NOT NULL REFERENCES organisation(id),
 event_type VARCHAR(60) NOT NULL, reference_id VARCHAR(80) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
