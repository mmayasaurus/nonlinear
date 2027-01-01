-- Keep a choice on the thing itself. An issue keeps its number here when it moves.
ALTER TABLE issues ADD COLUMN bell TEXT;
ALTER TABLE projects ADD COLUMN bell TEXT;
ALTER TABLE saved_views ADD COLUMN bell TEXT;
ALTER TABLE saved_views ADD COLUMN bell_day TEXT;
ALTER TABLE saved_views ADD COLUMN bell_matches TEXT;
ALTER TABLE saved_views ADD COLUMN bell_due INTEGER;
CREATE INDEX listening_views ON saved_views(bell_due) WHERE bell IS NOT NULL;

-- Keep the reason, never a copy of the name or the issue's public ID.
ALTER TABLE inbox ADD COLUMN bell_issue INTEGER REFERENCES issues;
ALTER TABLE inbox ADD COLUMN bell_project INTEGER REFERENCES projects;
ALTER TABLE inbox ADD COLUMN bell_view INTEGER REFERENCES saved_views;
CREATE INDEX inbox_view ON inbox(bell_view) WHERE bell_view IS NOT NULL;
CREATE INDEX inbox_event ON inbox(whose, event_id);
