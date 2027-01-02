-- The first 300 files travel with the reply. Read the rest a page or a path at a time.
CREATE TABLE chat_turn_files (
    said_id INTEGER NOT NULL REFERENCES chat_said ON DELETE CASCADE,
    position INTEGER NOT NULL,
    file TEXT NOT NULL,
    PRIMARY KEY(said_id, position)
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX chat_turn_file_path ON chat_turn_files(said_id, json_extract(file, '$.path'));
