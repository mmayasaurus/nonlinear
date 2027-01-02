-- A discarded draft still belongs to its author if the owner undoes the discard.
DROP INDEX one_draft;
CREATE UNIQUE INDEX one_draft ON updates(project_id, drafted_by)
    WHERE state = 'draft' AND trashed_at IS NULL;
-- A draft begun first can be published last. upto orders publications, even on the same day.
CREATE INDEX updates_out ON updates(project_id, upto) WHERE state = 'out';
CREATE INDEX update_versions ON events(json_extract(after, '$.update'), id)
    WHERE kind IN ('update.publish', 'update.edit');
