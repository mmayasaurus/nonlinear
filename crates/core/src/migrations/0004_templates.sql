CREATE TABLE templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id INTEGER REFERENCES teams(id),
    name TEXT NOT NULL,
    body TEXT NOT NULL,
    trashed_at INTEGER,
    emptied_at INTEGER
);
ALTER TABLE issues ADD COLUMN template_id INTEGER REFERENCES templates(id);
