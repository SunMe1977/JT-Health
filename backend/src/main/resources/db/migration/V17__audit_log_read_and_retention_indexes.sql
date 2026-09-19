-- V17: Audit-Log Lese- und Retention-Indizes.
--
-- Begründung (siehe AuditLogRepository):
--  - searchPage filtert je Mandant + Aktion und sortiert (created_at, id) DESC
--  - findOwnActivity filtert je Mandant + Actor (+ Aktion) und sortiert gleich
--  - AuditRetentionService löscht mandantenübergreifend per created_at
-- Bestehende Indizes (V3/V6) decken nur (organisation_id) bzw.
-- (organisation_id, created_at) ab; die Aktions-/Actor-Filter liefen Seq-Scan.
-- Bewusst ohne CONCURRENTLY (läuft in Flyway-Transaktion); audit_log ist
-- schreiblastig-klein, der Lock ist unkritisch.
CREATE INDEX IF NOT EXISTS idx_audit_log_org_action_time
    ON audit_log (organisation_id, action, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_org_actor_time
    ON audit_log (organisation_id, actor, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_at
    ON audit_log (created_at);
