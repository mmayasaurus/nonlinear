-- A version points at immutable Markdown. The current version never points at a refused edit.
CREATE TABLE pages(
  id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER REFERENCES projects,
  parent_id INTEGER REFERENCES pages, name TEXT NOT NULL, position INTEGER NOT NULL,
  owner TEXT, access TEXT NOT NULL CHECK(access IN ('none','read','write')),
  checked_by TEXT, checked_until TEXT, checked_how TEXT, checked_version INTEGER, checked_at INTEGER,
  changed_by TEXT, wrong_words TEXT, wrong_by TEXT, wrong_at INTEGER,
  created_by TEXT NOT NULL, created_at INTEGER NOT NULL, current_version INTEGER NOT NULL DEFAULT 0,
  trashed_at INTEGER, emptied_at INTEGER
) STRICT;
CREATE INDEX pages_inside ON pages(parent_id, position);
CREATE INDEX pages_in_project ON pages(project_id);
CREATE TABLE page_texts(sha TEXT PRIMARY KEY, text TEXT NOT NULL) STRICT;
CREATE TABLE page_versions(
  page_id INTEGER NOT NULL REFERENCES pages, version INTEGER NOT NULL,
  sha TEXT NOT NULL REFERENCES page_texts, writers TEXT NOT NULL, author TEXT NOT NULL,
  at INTEGER NOT NULL, session_id TEXT, how TEXT NOT NULL, previous INTEGER NOT NULL,
  places INTEGER NOT NULL, left_out INTEGER NOT NULL, PRIMARY KEY(page_id, version)
) STRICT;
CREATE TABLE page_reads(
  session_id TEXT NOT NULL, page_id INTEGER NOT NULL REFERENCES pages,
  version INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(session_id, page_id)
) STRICT;
CREATE TABLE page_beside(
  id INTEGER PRIMARY KEY AUTOINCREMENT, page_id INTEGER NOT NULL REFERENCES pages,
  version INTEGER NOT NULL, place TEXT NOT NULL, author TEXT NOT NULL, at INTEGER NOT NULL, settled INTEGER
) STRICT;
CREATE INDEX beside_page ON page_beside(page_id, settled);
CREATE TABLE page_links(
  page_id INTEGER NOT NULL REFERENCES pages, name TEXT NOT NULL, to_page INTEGER REFERENCES pages,
  PRIMARY KEY(page_id, name)
) STRICT;
CREATE INDEX links_to_page ON page_links(to_page);
DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash',
  'chat.trash', 'comment.trash', 'font.trash', 'issue.trash', 'label.trash', 'link.trash', 'look.trash',
  'message.trash', 'note.trash', 'page.trash', 'project.trash', 'team.trash', 'template.trash', 'view.trash', 'own_field.trash');
