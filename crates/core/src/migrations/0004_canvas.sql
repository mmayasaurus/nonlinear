-- A canvas follows its issue or project, even when that moves to another team.
CREATE TABLE canvases(id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER REFERENCES projects,
  issue_id INTEGER REFERENCES issues, title TEXT NOT NULL, change_no INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL, created_at INTEGER NOT NULL, trashed_at INTEGER, emptied_at INTEGER,
  CHECK((project_id IS NULL) <> (issue_id IS NULL))) STRICT;
CREATE TABLE canvas_things(canvas_id INTEGER NOT NULL REFERENCES canvases, id TEXT NOT NULL,
  n INTEGER NOT NULL, name_key TEXT, change_no INTEGER NOT NULL, gone INTEGER NOT NULL,
  thing TEXT NOT NULL, finished TEXT, PRIMARY KEY(canvas_id,id), UNIQUE(canvas_id,n),
  UNIQUE(canvas_id,name_key)) STRICT;
CREATE INDEX canvas_since ON canvas_things(canvas_id,change_no);
-- Keep the old values of changed fields, including fields that disappeared.
CREATE TABLE canvas_changes(canvas_id INTEGER NOT NULL REFERENCES canvases, n INTEGER NOT NULL,
  event INTEGER NOT NULL REFERENCES events, say TEXT NOT NULL, note_id INTEGER, undoes INTEGER,
  things TEXT NOT NULL, touched TEXT NOT NULL, PRIMARY KEY(canvas_id,n)) STRICT;
CREATE TRIGGER canvas_changes_no_update BEFORE UPDATE ON canvas_changes
  BEGIN SELECT RAISE(ABORT, 'Canvas history cannot change'); END;
CREATE TRIGGER canvas_changes_no_replace BEFORE INSERT ON canvas_changes
  WHEN EXISTS(SELECT 1 FROM canvas_changes WHERE canvas_id=NEW.canvas_id AND n=NEW.n)
  BEGIN SELECT RAISE(ABORT, 'Canvas history cannot change'); END;
CREATE TRIGGER canvas_changes_no_delete BEFORE DELETE ON canvas_changes
  WHEN (SELECT emptied_at FROM canvases WHERE id=OLD.canvas_id) IS NULL
  BEGIN SELECT RAISE(ABORT, 'Canvas history cannot change'); END;
-- A removed drawing can still be brought back from any point in its history.
-- A zero note_id means the drawing itself needs the file.
CREATE TABLE canvas_files(canvas_id INTEGER NOT NULL REFERENCES canvases, note_id INTEGER NOT NULL,
  sha TEXT NOT NULL, size INTEGER NOT NULL, PRIMARY KEY(canvas_id,note_id,sha)) STRICT;
CREATE INDEX canvas_files_by_sha ON canvas_files(sha);

CREATE TABLE notes(id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER REFERENCES teams,
  project_id INTEGER REFERENCES projects, issue_id INTEGER REFERENCES issues,
  pin_kind TEXT NOT NULL, pin_ref INTEGER NOT NULL, pin TEXT NOT NULL, picture TEXT,
  body TEXT NOT NULL, author TEXT NOT NULL, for_who TEXT, state TEXT NOT NULL, at INTEGER NOT NULL,
  settled_at INTEGER, trashed_at INTEGER, emptied_at INTEGER) STRICT;
CREATE INDEX notes_by_place ON notes(pin_kind,pin_ref);
CREATE INDEX notes_for ON notes(for_who) WHERE trashed_at IS NULL;
CREATE TABLE note_replies(id INTEGER PRIMARY KEY AUTOINCREMENT, note_id INTEGER NOT NULL REFERENCES notes,
  author TEXT NOT NULL, body TEXT NOT NULL, change_ref TEXT, at INTEGER NOT NULL, trashed_at INTEGER) STRICT;
CREATE INDEX replies_of_note ON note_replies(note_id,id);
-- Zero means the note itself, before the first reply.
CREATE TABLE note_seen(note_id INTEGER NOT NULL REFERENCES notes, reply_id INTEGER NOT NULL,
  who TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(note_id,who)) STRICT;

DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash', 'chat.trash',
  'comment.trash', 'issue.trash', 'label.trash', 'link.trash', 'note.trash', 'project.trash', 'team.trash');
