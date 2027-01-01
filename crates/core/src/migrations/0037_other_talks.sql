-- A conversation brought in deliberately survives every retention period.
-- Keep only a fingerprint of the outside identifier. No original path, sign-in
-- or command is needed to open the owner's copy.
CREATE TABLE other_talks(
  chat_id INTEGER PRIMARY KEY REFERENCES chats,
  source TEXT NOT NULL,
  their_id TEXT NOT NULL,
  brought_at INTEGER,
  kept_at INTEGER,
  begun_at INTEGER,
  CHECK(brought_at IS NOT NULL OR kept_at IS NOT NULL),
  UNIQUE(source, their_id)
) STRICT;

-- A time is set only by the owner, after seeing how many chats would move.
-- The revision also changes when a backup pauses an earlier choice.
CREATE TABLE chat_retention(
  id INTEGER PRIMARY KEY CHECK(id = 1),
  days INTEGER CHECK(days IS NULL OR days > 0),
  also_here INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  paused INTEGER NOT NULL DEFAULT 0
) STRICT;

-- Restoring an expired chat gives it a full period before it can move again.
ALTER TABLE chats ADD COLUMN restored_at INTEGER;

-- Do not duplicate a conversation that began here when reading session files.
CREATE INDEX chats_by_program_session ON chats(program, their_id) WHERE their_id IS NOT NULL;

-- Like helper, a file the owner picked on this Mac. It stays in its own folder.
ALTER TABLE mac_models ADD COLUMN projector TEXT;
