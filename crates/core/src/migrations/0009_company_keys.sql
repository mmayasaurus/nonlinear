-- A row and its random item name outlive access. Only the last four characters identify a saved key.
CREATE TABLE company_keys(
  id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL UNIQUE,
  settings TEXT NOT NULL, state TEXT NOT NULL, changed_at INTEGER NOT NULL,
  models TEXT, as_of INTEGER, balance INTEGER, checked_at INTEGER,
  ends_in TEXT CHECK (ends_in IS NULL OR length(ends_in) = 4)
) STRICT;
CREATE TABLE key_picks(
  key_id INTEGER NOT NULL REFERENCES company_keys, model TEXT NOT NULL,
  PRIMARY KEY(key_id, model)
) STRICT;
CREATE TABLE all_keys(
  id INTEGER PRIMARY KEY CHECK(id=1), month_cents INTEGER, changed_at INTEGER NOT NULL
) STRICT;
INSERT INTO all_keys VALUES(1, NULL, 0);

-- Keep the cost after the owner empties the trash. A message number is never reused.
-- Until settlement the likely cost counts, even if the app stops hard.
CREATE TABLE key_holds(
  id INTEGER PRIMARY KEY AUTOINCREMENT, key_id INTEGER NOT NULL REFERENCES company_keys,
  model TEXT NOT NULL, said INTEGER UNIQUE, at INTEGER NOT NULL, held INTEGER,
  settled INTEGER NOT NULL DEFAULT 0, cost INTEGER, reported INTEGER NOT NULL DEFAULT 0,
  input INTEGER, output INTEGER
) STRICT;
CREATE INDEX key_month ON key_holds(at);
CREATE INDEX key_recent ON key_holds(key_id, model, id);
