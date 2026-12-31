-- A file of a page is an attachment without an issue. A page keeps its row even when the text
-- no longer shows the file: an older version still does. A passage that moves to another page
-- takes its files along, so a file can be on several.
CREATE TABLE page_files(
  page_id INTEGER NOT NULL REFERENCES pages, attachment_id INTEGER NOT NULL REFERENCES attachments,
  PRIMARY KEY(page_id, attachment_id)
) STRICT;
CREATE INDEX pages_of_file ON page_files(attachment_id);
