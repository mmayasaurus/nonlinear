-- Only an added status that no issue has ever used can go. Remember first use
-- even when the owner later empties the issue and its history loses its words.
ALTER TABLE statuses ADD COLUMN trashed_at INTEGER;
ALTER TABLE statuses ADD COLUMN emptied_at INTEGER;
ALTER TABLE statuses ADD COLUMN can_trash INTEGER NOT NULL DEFAULT 0;
CREATE INDEX status_trashings ON events(kind) WHERE kind = 'status.trash';

-- Read the old moves once. Where emptying Trash has removed both sides
-- of a move, only a status added later is certainly unused.
WITH moves AS (
    SELECT id, kind, before, after FROM events WHERE kind IN ('issue.status', 'issue.team')
), used(status) AS (
    SELECT status_id FROM issues
    UNION SELECT before ->> 'column' FROM moves WHERE kind='issue.status'
    UNION SELECT after ->> 'column' FROM moves WHERE kind='issue.status'
    UNION SELECT before ->> 'status' FROM moves WHERE kind='issue.team'
    UNION SELECT after ->> 'status' FROM moves WHERE kind='issue.team'
)
UPDATE statuses SET can_trash=1 WHERE id IN (
    SELECT after ->> 'status' FROM events WHERE kind='status.add'
    AND id > coalesce((SELECT max(id) FROM moves WHERE after ->> 'removed'), 0)
    EXCEPT SELECT status FROM used
);

CREATE TRIGGER first_status_use AFTER INSERT ON issues BEGIN
    UPDATE statuses SET can_trash=0 WHERE id=NEW.status_id AND can_trash;
END;
CREATE TRIGGER first_move_to_status AFTER UPDATE OF status_id ON issues BEGIN
    UPDATE statuses SET can_trash=0 WHERE id=NEW.status_id AND can_trash;
END;
