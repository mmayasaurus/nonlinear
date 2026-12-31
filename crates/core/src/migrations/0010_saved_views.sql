-- The window keeps its view and table choices together. A missing project must never widen a view.
CREATE TABLE saved_views(
  id INTEGER PRIMARY KEY AUTOINCREMENT, whose TEXT NOT NULL, name TEXT NOT NULL,
  icon TEXT NOT NULL, team_id INTEGER REFERENCES teams, project_id INTEGER REFERENCES projects,
  view TEXT NOT NULL, columns TEXT NOT NULL, revision INTEGER NOT NULL,
  trashed_at INTEGER, emptied_at INTEGER
) STRICT;
DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash',
  'chat.trash', 'comment.trash', 'font.trash', 'issue.trash', 'label.trash', 'link.trash', 'look.trash',
  'note.trash', 'project.trash', 'team.trash', 'template.trash', 'view.trash');
