-- How a team estimates its issues. Off hides estimates and keeps them, so a team that
-- has some already begins with any number. The keys stand in the order in which the core writes them.
ALTER TABLE teams ADD COLUMN estimates TEXT NOT NULL
    DEFAULT '{"longer":false,"scale":"off","split_above":null,"zero":false}';
UPDATE teams SET estimates = '{"longer":false,"scale":"any","split_above":null,"zero":false}'
    WHERE emptied_at IS NULL
      AND EXISTS(SELECT 1 FROM issues WHERE team_id = teams.id AND estimate IS NOT NULL);

-- One round of voting on one issue. An issue has one at a time, and keeps those before.
CREATE TABLE votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    issue_id INTEGER NOT NULL REFERENCES issues(id),
    asked_at INTEGER NOT NULL,
    -- Without one it ends when the owner says so.
    until INTEGER,
    ended_at INTEGER,
    -- The change that made something of the result: an estimate, or that it stays open.
    settled_by INTEGER REFERENCES events(id)
) STRICT;
CREATE UNIQUE INDEX votes_running ON votes(issue_id) WHERE ended_at IS NULL;
CREATE INDEX votes_of_issue ON votes(issue_id, id);

CREATE TABLE vote_asked (
    vote_id INTEGER NOT NULL REFERENCES votes(id),
    crew_id INTEGER NOT NULL REFERENCES crew(id),
    told_at INTEGER,
    PRIMARY KEY(vote_id, crew_id)
) STRICT;
CREATE INDEX vote_untold ON vote_asked(crew_id) WHERE told_at IS NULL;

-- What each has said. The numbers stand nowhere else, above all not in the history:
-- nobody sees one before the vote is over. `who` is written as an author is.
CREATE TABLE vote_said (
    vote_id INTEGER NOT NULL REFERENCES votes(id),
    who TEXT NOT NULL,
    session_id TEXT REFERENCES sessions(id),
    -- The session can forget or change its run before this round ends.
    run TEXT,
    wrapper TEXT,
    -- None for somebody who can't say.
    size REAL,
    why TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY(vote_id, who)
) STRICT;
