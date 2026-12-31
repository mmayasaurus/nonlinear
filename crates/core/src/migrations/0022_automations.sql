-- The body keeps choices, never a copy of an issue or a template.
CREATE TABLE automations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL REFERENCES teams,
  name TEXT NOT NULL, body TEXT NOT NULL, position INTEGER NOT NULL,
  switched_on INTEGER NOT NULL, next_at INTEGER, trashed_at INTEGER, emptied_at INTEGER
) STRICT;
CREATE INDEX team_automations ON automations(team_id, position) WHERE trashed_at IS NULL;

CREATE INDEX scheduled ON automations(next_at) WHERE switched_on=1 AND trashed_at IS NULL;

-- A run is named by its last event. Its changes stand together just before it.
CREATE TABLE automation_runs (
  event INTEGER PRIMARY KEY REFERENCES events,
  automation INTEGER NOT NULL REFERENCES automations,
  cause INTEGER REFERENCES events, issue INTEGER REFERENCES issues,
  first_event INTEGER NOT NULL REFERENCES events, at INTEGER NOT NULL,
  failed INTEGER NOT NULL, undone INTEGER REFERENCES events
) STRICT;
CREATE INDEX recent_runs ON automation_runs(automation, at);
CREATE INDEX runs_by_issue ON automation_runs(automation, issue, at);
