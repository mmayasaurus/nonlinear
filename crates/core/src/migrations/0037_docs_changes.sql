-- The event number also identifies its copy. No file in the blob store is named here.
-- Only the owner can see the words, and only an explicit edit keeps a copy.
CREATE TABLE docs_changes(
    id INTEGER PRIMARY KEY REFERENCES events(id),
    folder_id INTEGER NOT NULL REFERENCES docs_folders(id),
    device INTEGER NOT NULL, inode INTEGER NOT NULL,
    path TEXT NOT NULL, original TEXT NOT NULL, replacement TEXT NOT NULL,
    restored INTEGER NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX changes_of_folder ON docs_changes(folder_id, id);
