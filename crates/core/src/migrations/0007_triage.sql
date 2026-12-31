-- A team takes new findings into Triage while it shows a status of that kind.
ALTER TABLE teams ADD COLUMN triage_needs TEXT NOT NULL DEFAULT '[]';
ALTER TABLE teams ADD COLUMN agents_wait INTEGER NOT NULL DEFAULT 1;
ALTER TABLE teams ADD COLUMN sorted_by INTEGER REFERENCES crew(id);
ALTER TABLE issues ADD COLUMN found_at INTEGER REFERENCES issues(id);

-- The reason or question stays on its comment until the filing agent hears it.
ALTER TABLE comments ADD COLUMN triage_for INTEGER REFERENCES crew(id);
CREATE INDEX triage_comments ON comments(triage_for, id) WHERE triage_for IS NOT NULL;

CREATE TABLE snoozed (
    whose TEXT NOT NULL,
    issue_id INTEGER NOT NULL REFERENCES issues(id),
    until TEXT,
    since_event INTEGER NOT NULL REFERENCES events(id),
    PRIMARY KEY (whose, issue_id)
);
