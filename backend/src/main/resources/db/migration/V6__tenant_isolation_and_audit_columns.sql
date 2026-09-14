ALTER TABLE audit_log ADD COLUMN actor_user_id BIGINT;
ALTER TABLE audit_log ADD COLUMN entity_type   VARCHAR(50);
ALTER TABLE audit_log ADD COLUMN entity_id     BIGINT;

UPDATE audit_log
SET actor_user_id = (SELECT u.id FROM app_user u
                     WHERE u.username = audit_log.actor
                       AND u.organisation_id = audit_log.organisation_id);

UPDATE audit_log
SET entity_type = 'DOCUMENTATION',
    entity_id   = documentation_id
WHERE documentation_id IS NOT NULL;

UPDATE audit_log
SET action = CASE action
    WHEN 'GENERATE' THEN 'AI_DOCUMENT_GENERATED'
    WHEN 'APPROVE'  THEN 'DOCUMENT_APPROVED'
    WHEN 'REJECT'   THEN 'DOCUMENT_REJECTED'
    ELSE action
END;


CREATE INDEX idx_audit_log_tenant_time   ON audit_log (organisation_id, created_at);
CREATE INDEX idx_audit_log_tenant_entity ON audit_log (organisation_id, entity_type, entity_id);
