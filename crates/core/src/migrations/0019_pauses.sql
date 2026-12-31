-- Only the owner's pauses. A move to another service can have its own holds.
-- The event gives this version its number. A null start means work resumed.
CREATE TABLE pauses(scope TEXT PRIMARY KEY, at INTEGER, until_ms INTEGER,
  event INTEGER NOT NULL REFERENCES events) STRICT;
