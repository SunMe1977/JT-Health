-- One-time, verified bridge for the deployed legacy V22/V23 lineage.
-- Run after a verified backup, with backend writers stopped, then migrate with
-- SPRING_FLYWAY_OUT_OF_ORDER=true once. No checksum repair and no patient writes.
\set ON_ERROR_STOP on
BEGIN;
LOCK TABLE flyway_schema_history IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM flyway_schema_history WHERE version='27' AND script='V27__document_draft_workstate.sql' AND checksum=-1993163099 AND success)
     AND EXISTS (SELECT 1 FROM flyway_schema_history WHERE version='26' AND script='V26__note_idempotency.sql' AND checksum=165100236 AND success) THEN
    RAISE NOTICE 'Legacy migration numbering already reconciled';
    RETURN;
  END IF;
  IF (SELECT count(*) FROM flyway_schema_history WHERE
        (version='22' AND description='document draft workstate' AND script='V22__document_draft_workstate.sql' AND checksum=-1993163099 AND type='SQL' AND success)
     OR (version='23' AND description='note idempotency' AND script='V23__note_idempotency.sql' AND checksum=165100236 AND type='SQL' AND success)) <> 2
     OR EXISTS (SELECT 1 FROM flyway_schema_history WHERE version IN ('26','27')) THEN
    RAISE EXCEPTION 'Unexpected migration lineage; no history changes performed';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='documentation'
      AND column_name IN ('draft_content','draft_version','draft_updated_by','draft_updated_at')) <> 4
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='patient_note' AND column_name='request_key') THEN
    RAISE EXCEPTION 'Expected legacy schema missing; no history changes performed';
  END IF;
  CREATE TABLE IF NOT EXISTS migration_lineage_audit (
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reason TEXT NOT NULL,
    original_row JSONB NOT NULL
  );
  INSERT INTO migration_lineage_audit(reason, original_row)
    SELECT 'legacy V22/V23 -> canonical V27/V26; SQL/checksums unchanged', to_jsonb(h)
    FROM flyway_schema_history h WHERE version IN ('22','23');
  UPDATE flyway_schema_history SET version='27', script='V27__document_draft_workstate.sql' WHERE version='22';
  UPDATE flyway_schema_history SET version='26', script='V26__note_idempotency.sql' WHERE version='23';
END $$;
COMMIT;
