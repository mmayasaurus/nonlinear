CREATE TABLE own_fields(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id INTEGER REFERENCES teams(id),
    name TEXT NOT NULL, kind TEXT NOT NULL, choices TEXT NOT NULL,
    agents_may_set INTEGER NOT NULL, position INTEGER NOT NULL, revision INTEGER NOT NULL,
    trashed_at INTEGER, emptied_at INTEGER
) STRICT;
-- A value stays with the issue if it moves. Only a matching team can show it.
CREATE TABLE issue_fields(
    issue_id INTEGER NOT NULL REFERENCES issues(id),
    field_id INTEGER NOT NULL REFERENCES own_fields(id),
    value TEXT, author TEXT NOT NULL,
    PRIMARY KEY(issue_id,field_id)
) STRICT;
CREATE INDEX uses_of_field ON issue_fields(field_id,issue_id);
CREATE INDEX fields_by_author ON issue_fields(author,issue_id) WHERE value IS NOT NULL;
-- A person is saved by number. Keep long text and links out of this index.
CREATE INDEX fields_by_number ON issue_fields(value,field_id,issue_id) WHERE json_type(value)='integer';
DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash',
  'chat.trash', 'comment.trash', 'font.trash', 'issue.trash', 'label.trash', 'link.trash', 'look.trash',
  'message.trash', 'note.trash', 'project.trash', 'team.trash', 'template.trash', 'view.trash', 'own_field.trash');
