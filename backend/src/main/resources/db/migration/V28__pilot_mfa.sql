ALTER TABLE app_user ADD COLUMN mfa_last_step BIGINT;
ALTER TABLE user_session ADD COLUMN mfa_key_id VARCHAR(64);
ALTER TABLE app_user ADD COLUMN mfa_next_attempt_at TIMESTAMP;
