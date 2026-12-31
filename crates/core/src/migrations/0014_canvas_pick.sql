-- The design that the owner picked on a canvas, with its name then and the reason.
ALTER TABLE canvases ADD COLUMN picked TEXT;
-- The issue that was made of a note. A note is made into one issue at a time.
ALTER TABLE notes ADD COLUMN made_issue INTEGER REFERENCES issues;
-- The same for a design that was picked. It stays with the design when another one is picked meanwhile.
ALTER TABLE canvas_things ADD COLUMN made_issue INTEGER REFERENCES issues;
