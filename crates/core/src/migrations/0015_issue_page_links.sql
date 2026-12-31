-- A title can be reused. Each text keeps its own target until the link is removed.
CREATE TABLE text_page_links(
  issue_id INTEGER REFERENCES issues, comment_id INTEGER REFERENCES comments,
  message_id INTEGER REFERENCES messages, note_id INTEGER REFERENCES notes,
  reply_id INTEGER REFERENCES note_replies, name TEXT NOT NULL, to_page INTEGER REFERENCES pages,
  CHECK ((issue_id IS NOT NULL) + (comment_id IS NOT NULL) + (message_id IS NOT NULL)
       + (note_id IS NOT NULL) + (reply_id IS NOT NULL) = 1)
) STRICT;
CREATE UNIQUE INDEX page_from_issue ON text_page_links(issue_id, name) WHERE issue_id IS NOT NULL;
CREATE UNIQUE INDEX page_from_comment ON text_page_links(comment_id, name) WHERE comment_id IS NOT NULL;
CREATE UNIQUE INDEX page_from_message ON text_page_links(message_id, name) WHERE message_id IS NOT NULL;
CREATE UNIQUE INDEX page_from_note ON text_page_links(note_id, name) WHERE note_id IS NOT NULL;
CREATE UNIQUE INDEX page_from_reply ON text_page_links(reply_id, name) WHERE reply_id IS NOT NULL;
CREATE INDEX text_page_target ON text_page_links(to_page);
