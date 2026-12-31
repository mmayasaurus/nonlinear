-- Where the owner linked a canvas, or one screen on it, by the number of its thing (0 is all of it).
-- to_kind: issue or chat, and later others. The core's own types decide that.
-- sent: up to which change a chat was given the drawing.
-- Only numbers stand here, so a line may stay when what it names is emptied: nobody sees it then.
CREATE TABLE canvas_links(canvas_id INTEGER NOT NULL REFERENCES canvases, to_kind TEXT NOT NULL,
  to_ref INTEGER NOT NULL, thing INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(canvas_id,to_kind,to_ref,thing)) STRICT;
CREATE INDEX canvas_links_to ON canvas_links(to_kind,to_ref);
