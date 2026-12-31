CREATE TABLE templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id INTEGER REFERENCES teams(id),
    name TEXT NOT NULL,
    body TEXT NOT NULL,
    trashed_at INTEGER,
    emptied_at INTEGER
);
ALTER TABLE issues ADD COLUMN template_id INTEGER REFERENCES templates(id);

-- Keep the list in who_put_it_there in the same order.
DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash',
  'chat.trash', 'comment.trash', 'font.trash', 'issue.trash', 'label.trash', 'link.trash', 'look.trash',
  'message.trash', 'note.trash', 'project.trash', 'team.trash', 'template.trash');
