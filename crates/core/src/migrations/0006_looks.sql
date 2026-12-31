-- How the window looks: the looks that were saved under a name, and the owner's own fonts. As in
-- the files before: numbers that stand in other places too are never given out again, trashed_at
-- hides something, and emptied_at says that only its row is left.
--
-- look: all of it as JSON, in the form of `Look`. The look that is on is no row here. It is the
-- preference `look`, so every window hears of it as of any other.
CREATE TABLE looks(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, look TEXT NOT NULL,
  saved_at INTEGER NOT NULL, trashed_at INTEGER, emptied_at INTEGER) STRICT;
-- family: what its files call themselves. Another file of the same family belongs to the same
-- font, whatever the owner calls it by then.
CREATE TABLE fonts(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, family TEXT NOT NULL,
  added_at INTEGER NOT NULL, trashed_at INTEGER, emptied_at INTEGER) STRICT;
-- weight_from and weight_to: the same for a file with one weight.
CREATE TABLE font_files(id INTEGER PRIMARY KEY AUTOINCREMENT, font_id INTEGER NOT NULL REFERENCES fonts,
  sha TEXT NOT NULL, size INTEGER NOT NULL, weight_from INTEGER NOT NULL, weight_to INTEGER NOT NULL,
  italic INTEGER NOT NULL) STRICT;
CREATE INDEX font_files_by_font ON font_files(font_id);
CREATE INDEX fonts_by_sha ON font_files(sha);                 -- whether a file is still needed
-- Keep the list in the same order as the query in trash_list.rs so SQLite uses the index.
DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash',
  'chat.trash', 'comment.trash', 'font.trash', 'issue.trash', 'label.trash', 'link.trash', 'look.trash',
  'message.trash', 'note.trash', 'project.trash', 'team.trash');
-- Until now each part of the look was a preference of its own. They become one, and stay as they
-- were beside it. What isn't readable there, or no name that a look may have, was shown as the usual
-- one, so that is what it becomes.
INSERT INTO prefs(key, value, updated_at)
  SELECT 'look', json_object(
      'v', 1,
      'theme', coalesce(theme, 'fleece'),
      'mode', iif(mode IN ('light', 'dark', 'mac'), mode, 'mac'),
      'rows', iif(rows IN ('roomy', 'compact'), rows, 'roomy'),
      'icons', 'pencil',
      'fonts', iif(font IS NULL OR font = 'atkinson', json('{}'),
          json_object('app', json_object('built', font))),
      'own', json('{}')), at
  FROM (SELECT max(updated_at) AS at,
          max(iif(key = 'look.theme', name, NULL)) AS theme, max(iif(key = 'look.mode', said, NULL)) AS mode,
          max(iif(key = 'look.font', name, NULL)) AS font, max(iif(key = 'look.rows', said, NULL)) AS rows
        FROM (SELECT *, iif(length(said) BETWEEN 1 AND 64 AND said NOT GLOB '*[^a-z0-9-]*', said, NULL) AS name
              FROM (SELECT key, updated_at,
                CASE WHEN json_valid(value) THEN iif(json_type(value) = 'text', value ->> '$', NULL) END AS said
              FROM prefs WHERE key IN ('look.theme', 'look.mode', 'look.font', 'look.rows'))))
  WHERE at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM prefs WHERE key = 'look');
