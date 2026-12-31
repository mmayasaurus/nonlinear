-- Issue rooms use comments, including comments written before this upgrade.
ALTER TABLE comments ADD COLUMN answers INTEGER REFERENCES comments;
CREATE TABLE rooms(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER REFERENCES projects,
  crew_a INTEGER REFERENCES crew, crew_b INTEGER REFERENCES crew,
  CHECK(project_id IS NULL OR crew_a IS NULL),
  CHECK(crew_b IS NULL OR (crew_a IS NOT NULL AND crew_a < crew_b))
) STRICT;
CREATE UNIQUE INDEX room_place ON rooms(ifnull(project_id,0),ifnull(crew_a,0),ifnull(crew_b,0));
INSERT INTO rooms DEFAULT VALUES;

CREATE TABLE messages(
  id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL REFERENCES rooms,
  author TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL, outside INTEGER NOT NULL DEFAULT 0,
  answers INTEGER REFERENCES messages, trashed_at INTEGER, emptied_at INTEGER
) STRICT;
CREATE INDEX messages_in_room ON messages(room_id,trashed_at,id,author);

-- A decision keeps its source even when the original is emptied.
ALTER TABLE brain ADD COLUMN outside INTEGER NOT NULL DEFAULT 0;
ALTER TABLE brain ADD COLUMN from_comment INTEGER REFERENCES comments;
ALTER TABLE brain ADD COLUMN from_message INTEGER REFERENCES messages;
CREATE INDEX decisions_from_comment ON brain(from_comment) WHERE from_comment IS NOT NULL;
CREATE INDEX decisions_from_message ON brain(from_message) WHERE from_message IS NOT NULL;

-- A read of an unaddressed message has no delivery notice to keep its time.
CREATE TABLE room_reads(
  comment_id INTEGER REFERENCES comments, message_id INTEGER REFERENCES messages,
  crew_id INTEGER NOT NULL REFERENCES crew, read_at INTEGER NOT NULL,
  CHECK((comment_id IS NULL) <> (message_id IS NULL)),
  UNIQUE(comment_id,crew_id), UNIQUE(message_id,crew_id)
) STRICT;

CREATE TABLE room_seen(
  who TEXT NOT NULL, room_id INTEGER REFERENCES rooms, issue_id INTEGER REFERENCES issues,
  upto INTEGER NOT NULL DEFAULT 0, listed INTEGER NOT NULL DEFAULT 0,
  CHECK((room_id IS NULL) <> (issue_id IS NULL)),
  UNIQUE(who,room_id), UNIQUE(who,issue_id)
) STRICT;

-- A holder has no fixed recipient until the notice arrives. A batch is one event,
-- even when several messages arrive together or the clock stands still.
CREATE TABLE room_names(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER REFERENCES comments, message_id INTEGER REFERENCES messages,
  who TEXT NOT NULL, crew_id INTEGER REFERENCES crew, by_crew INTEGER REFERENCES crew,
  issue_id INTEGER REFERENCES issues, room_id INTEGER REFERENCES rooms,
  event_id INTEGER NOT NULL, told_at INTEGER, batch INTEGER, again_at INTEGER, read_at INTEGER,
  no_more TEXT,
  CHECK((comment_id IS NULL) <> (message_id IS NULL)),
  CHECK((issue_id IS NULL) = (comment_id IS NULL)),
  CHECK((room_id IS NULL) = (message_id IS NULL))
) STRICT;
CREATE INDEX room_recipient ON room_names(crew_id,issue_id) WHERE read_at IS NULL;
CREATE INDEX room_recent ON room_names(crew_id,told_at) WHERE by_crew IS NOT NULL;
CREATE INDEX room_by_comment ON room_names(comment_id);
CREATE INDEX room_by_message ON room_names(message_id);
CREATE INDEX room_rounds ON room_names(room_id,issue_id,event_id);

DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash', 'chat.trash',
  'comment.trash', 'issue.trash', 'label.trash', 'link.trash', 'message.trash', 'note.trash', 'project.trash', 'team.trash');
