-- The drafts of different windows must never overwrite one another.
CREATE TABLE code_drafts (
    key TEXT PRIMARY KEY,
    issue_id INTEGER NOT NULL REFERENCES issues(id),
    revision TEXT NOT NULL,
    draft TEXT NOT NULL,
    -- Only a server preparing an exchange records the original inode here.
    kept TEXT,
    at INTEGER NOT NULL
) STRICT;
CREATE INDEX code_drafts_of ON code_drafts(issue_id, at);

-- The event gives the number, time and author. The path is relative to the
-- work folder. No path from this table is ever opened outside the fence.
CREATE TABLE code_saves (
    event INTEGER PRIMARY KEY REFERENCES events(id),
    issue_id INTEGER NOT NULL REFERENCES issues(id),
    folder TEXT NOT NULL,
    path TEXT NOT NULL,
    stamp TEXT NOT NULL,
    kept TEXT NOT NULL,
    claim INTEGER REFERENCES claims(id),
    heard INTEGER NOT NULL DEFAULT 0,
    lines TEXT NOT NULL
) STRICT;
CREATE INDEX code_saved_in ON code_saves(issue_id, folder, path, stamp, event);
CREATE INDEX code_unheard ON code_saves(claim) WHERE heard = 0;
CREATE TABLE code_versions (
    event INTEGER NOT NULL REFERENCES code_saves(event) ON DELETE CASCADE,
    after_save INTEGER NOT NULL CHECK (after_save IN (0,1)),
    sha TEXT NOT NULL,
    size INTEGER NOT NULL,
    PRIMARY KEY(event, after_save)
) STRICT;
CREATE INDEX code_versions_by_sha ON code_versions(sha);
