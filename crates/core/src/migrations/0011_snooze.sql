ALTER TABLE snoozed ADD COLUMN until_ms INTEGER CHECK (until_ms IS NULL OR until IS NULL);
ALTER TABLE snoozed ADD COLUMN woke_at INTEGER;
CREATE INDEX still_snoozed ON snoozed(whose, issue_id) WHERE woke_at IS NULL;
