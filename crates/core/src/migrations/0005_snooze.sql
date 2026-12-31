-- The event number distinguishes new activity even when two changes share a millisecond.
CREATE TABLE snoozed (
    whose TEXT NOT NULL,
    issue_id INTEGER NOT NULL REFERENCES issues(id),
    until INTEGER,
    since INTEGER NOT NULL REFERENCES events(id),
    woke_at INTEGER,
    PRIMARY KEY(whose, issue_id)
) STRICT;
CREATE INDEX still_snoozed ON snoozed(whose, issue_id) WHERE woke_at IS NULL;
