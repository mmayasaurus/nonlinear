CREATE TABLE reactions (
    issue_id INTEGER NOT NULL REFERENCES issues(id),
    comment_id INTEGER REFERENCES comments(id),
    author TEXT NOT NULL,
    emoji TEXT NOT NULL,
    at INTEGER NOT NULL,
    taken_back_at INTEGER
) STRICT;
CREATE UNIQUE INDEX reaction_once ON reactions(issue_id,coalesce(comment_id,0),author,emoji)
    WHERE taken_back_at IS NULL;
CREATE INDEX reactions_by_author ON reactions(author,issue_id) WHERE taken_back_at IS NULL;
