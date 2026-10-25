CREATE TABLE provider_event_connection (
 id VARCHAR(36) PRIMARY KEY,
 organisation_id BIGINT NOT NULL REFERENCES organisation(id),
 provider VARCHAR(30) NOT NULL,
 name VARCHAR(100) NOT NULL,
 mode VARCHAR(10) NOT NULL,
 disabled BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_provider_connection_org ON provider_event_connection(organisation_id);
CREATE TABLE provider_event_receipt (
 id VARCHAR(36) PRIMARY KEY,
 connection_id VARCHAR(36) NOT NULL REFERENCES provider_event_connection(id),
 event_key VARCHAR(64) NOT NULL,
 event_type VARCHAR(120) NOT NULL,
 received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(connection_id,event_key)
);
CREATE INDEX idx_provider_receipt_connection ON provider_event_receipt(connection_id,received_at);
