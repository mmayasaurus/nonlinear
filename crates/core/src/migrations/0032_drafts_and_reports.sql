-- The agent who passed on a disputed answer may not be the one who asked.
ALTER TABLE asks ADD COLUMN tell_reporter INTEGER REFERENCES crew;
CREATE INDEX asks_tell_reporter ON asks(tell_reporter) WHERE tell_reporter IS NOT NULL;

-- Keep the discarded draft for Undo. Only the current draft takes the project's slot.
ALTER TABLE updates ADD COLUMN trashed_at INTEGER;
DROP INDEX one_draft;
CREATE UNIQUE INDEX one_draft ON updates(project_id) WHERE state = 'draft' AND trashed_at IS NULL;
