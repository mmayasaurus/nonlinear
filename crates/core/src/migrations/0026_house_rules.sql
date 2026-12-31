-- What agents have to follow, in the owner's words. body: a HouseRule. version: the newest of its versions.
CREATE TABLE house_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  body TEXT NOT NULL, version INTEGER NOT NULL, trashed_at INTEGER, emptied_at INTEGER
) STRICT;
CREATE TABLE house_rule_versions (
  version INTEGER PRIMARY KEY AUTOINCREMENT,
  rule_id INTEGER NOT NULL REFERENCES house_rules, body TEXT NOT NULL, at INTEGER NOT NULL
) STRICT;
CREATE INDEX versions_of_rule ON house_rule_versions(rule_id, version);

-- Which version of each rule a shift has heard. 0: none that still counts for it.
CREATE TABLE house_rules_heard (
  session_id TEXT NOT NULL REFERENCES sessions, rule_id INTEGER NOT NULL REFERENCES house_rules,
  version INTEGER NOT NULL, PRIMARY KEY (session_id, rule_id)
) STRICT, WITHOUT ROWID;
-- Another run is another conversation, and hasn't heard any of it.
CREATE TRIGGER rules_for_another_run AFTER UPDATE OF external_id, program_run ON sessions
  WHEN NEW.external_id IS NOT OLD.external_id OR NEW.program_run IS NOT OLD.program_run BEGIN
  UPDATE house_rules_heard SET version = 0 WHERE session_id = NEW.id;
END;

-- Beside the index trashings, which has the other kinds.
CREATE INDEX rule_trashings ON events(kind) WHERE kind = 'house_rule.trash';
