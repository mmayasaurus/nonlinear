-- The HTML of each version of a screen, already cleaned, and the parts that can be pointed at.
-- The thing on the canvas names its line here, so undo only changes which line that is.
CREATE TABLE canvas_screens(id INTEGER PRIMARY KEY AUTOINCREMENT, canvas_id INTEGER NOT NULL REFERENCES canvases,
  n INTEGER NOT NULL, version INTEGER NOT NULL, change_no INTEGER NOT NULL, author TEXT NOT NULL, at INTEGER NOT NULL,
  html TEXT NOT NULL, parts TEXT NOT NULL, UNIQUE(canvas_id,n,version)) STRICT;
-- The spot of a note without what was drawn over it.
ALTER TABLE notes ADD COLUMN plain TEXT;
-- How the screens of a project look: its colors, fonts, sizes and corners.
ALTER TABLE projects ADD COLUMN look TEXT;
