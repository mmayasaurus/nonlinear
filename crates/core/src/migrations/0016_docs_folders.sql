-- Only the connection to the folder belongs to Nonlinear. Its files stay on the Mac.
CREATE TABLE docs_folders(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, path TEXT NOT NULL, device INTEGER NOT NULL, inode INTEGER NOT NULL,
  volume TEXT, revision INTEGER NOT NULL DEFAULT 0,
  project_id INTEGER REFERENCES projects, agents INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0, write_allowed INTEGER NOT NULL DEFAULT 0,
  trashed_at INTEGER, emptied_at INTEGER
) STRICT;

DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash',
  'chat.trash', 'comment.trash', 'font.trash', 'issue.trash', 'label.trash', 'link.trash', 'look.trash',
  'message.trash', 'note.trash', 'docs_folder.trash', 'page.trash', 'project.trash', 'team.trash', 'template.trash', 'view.trash', 'own_field.trash');
