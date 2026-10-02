CREATE TABLE integration_client (
 id VARCHAR(36) PRIMARY KEY, organisation_id BIGINT NOT NULL REFERENCES organisation(id),
 name VARCHAR(100) NOT NULL, purpose VARCHAR(200) NOT NULL, scopes VARCHAR(500) NOT NULL,
 token_hash VARCHAR(64) NOT NULL UNIQUE, expires_at TIMESTAMP NOT NULL,
 revoked BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_integration_client_org ON integration_client(organisation_id);
CREATE TABLE integration_operation (
 id VARCHAR(36) PRIMARY KEY, organisation_id BIGINT NOT NULL REFERENCES organisation(id),
 kind VARCHAR(30) NOT NULL, state VARCHAR(30) NOT NULL, payload TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_integration_operation_org ON integration_operation(organisation_id,kind,created_at);
CREATE TABLE integration_request (
 organisation_id BIGINT NOT NULL REFERENCES organisation(id), request_key VARCHAR(100) NOT NULL,
 fingerprint VARCHAR(64) NOT NULL, result TEXT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(organisation_id,request_key)
);
CREATE TABLE integration_webhook (
 id VARCHAR(36) PRIMARY KEY, organisation_id BIGINT NOT NULL REFERENCES organisation(id),
 event_type VARCHAR(60) NOT NULL, entity_id BIGINT, state VARCHAR(30) NOT NULL DEFAULT 'PENDING',
 attempts INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_integration_webhook_org ON integration_webhook(organisation_id,created_at);
CREATE TABLE portal_access (
 id VARCHAR(36) PRIMARY KEY, organisation_id BIGINT NOT NULL REFERENCES organisation(id),
 patient_id BIGINT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
 token_hash VARCHAR(64) NOT NULL UNIQUE, access_type VARCHAR(20) NOT NULL,
 expires_at TIMESTAMP NOT NULL, revoked BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_portal_access_patient ON portal_access(patient_id);
CREATE TABLE portal_report (
 id VARCHAR(36) PRIMARY KEY, organisation_id BIGINT NOT NULL REFERENCES organisation(id),
 patient_id BIGINT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
 title VARCHAR(150) NOT NULL, content TEXT NOT NULL, source VARCHAR(50) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_portal_report_patient ON portal_report(patient_id);
CREATE TABLE portal_grant (
 patient_id BIGINT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
 expires_at TIMESTAMP NOT NULL, PRIMARY KEY(patient_id,user_id)
);
