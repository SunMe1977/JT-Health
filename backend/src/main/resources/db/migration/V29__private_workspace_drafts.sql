CREATE TABLE workspace_draft (
    user_id BIGINT NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    patient_id BIGINT NOT NULL REFERENCES patient(id) ON DELETE CASCADE,
    draft_key VARCHAR(800) NOT NULL,
    content TEXT,
    revision VARCHAR(36) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    PRIMARY KEY (user_id, draft_key)
);
CREATE INDEX idx_workspace_draft_expiry ON workspace_draft(expires_at);
