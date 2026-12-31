-- Days are local calendar dates, including the last day. The event number
-- separates work done before the end from changes made after the Mac woke.
-- Earlier team moves didn't record a cycle.
INSERT INTO settings(key,value) SELECT 'cycles.before',coalesce(max(id),0) FROM events;
ALTER TABLE teams ADD COLUMN cycles TEXT;
CREATE TABLE cycles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id INTEGER NOT NULL REFERENCES teams(id),
    number INTEGER NOT NULL,
    starts_on TEXT NOT NULL,
    ends_on TEXT NOT NULL CHECK (starts_on <= ends_on),
    end_event INTEGER REFERENCES events(id),
    paused_on TEXT,
    -- The graph uses issue numbers from the database, never titles or team prefixes.
    result TEXT,
    total INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    UNIQUE(team_id, number)
) STRICT;
CREATE INDEX cycles_open ON cycles(ends_on, team_id) WHERE end_event IS NULL;
ALTER TABLE issues ADD COLUMN cycle_id INTEGER REFERENCES cycles(id);
CREATE INDEX cycle_issues ON issues(cycle_id) WHERE cycle_id IS NOT NULL;
CREATE INDEX cycle_changes ON events(json_extract(after, '$.fields.cycle'), issue_id)
    WHERE kind = 'issue.cycle';

CREATE TABLE initiatives (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    goal TEXT NOT NULL,
    parent INTEGER REFERENCES initiatives(id),
    trashed_at INTEGER,
    emptied_at INTEGER
) STRICT;
CREATE TABLE initiative_projects (
    initiative INTEGER NOT NULL REFERENCES initiatives(id),
    project INTEGER NOT NULL REFERENCES projects(id),
    PRIMARY KEY(initiative, project)
) STRICT;

DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash',
  'chat.trash', 'comment.trash', 'font.trash', 'issue.trash', 'label.trash', 'link.trash', 'look.trash',
  'message.trash', 'note.trash', 'docs_folder.trash', 'page.trash', 'project.trash', 'team.trash', 'template.trash',
  'automation.trash', 'initiative.trash', 'view.trash', 'own_field.trash');
