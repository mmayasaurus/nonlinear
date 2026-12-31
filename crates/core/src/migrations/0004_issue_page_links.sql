-- Descriptions and comments keep their own targets when a title is used again.
CREATE TABLE issue_page_links(
  issue_id INTEGER NOT NULL REFERENCES issues, comment_id INTEGER REFERENCES comments,
  name TEXT NOT NULL, to_page INTEGER REFERENCES pages
) STRICT;
CREATE UNIQUE INDEX issue_page_source ON issue_page_links(issue_id, coalesce(comment_id, 0), name);
CREATE INDEX issue_page_target ON issue_page_links(to_page);
