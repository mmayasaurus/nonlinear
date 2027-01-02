-- The agent that the owner keeps an issue for until it signs on, and since when.
ALTER TABLE issues ADD COLUMN next_for INTEGER REFERENCES crew;
ALTER TABLE issues ADD COLUMN next_since INTEGER;
CREATE INDEX issues_next_for ON issues(next_for) WHERE next_for IS NOT NULL;
-- Who said that a question isn't needed any more, written as the actor of an event is. It has no
-- answer of the owner's then.
ALTER TABLE asks ADD COLUMN withdrawn_by TEXT;
-- The owner leads the project. Then lead_crew_id is empty.
ALTER TABLE projects ADD COLUMN owner_leads INTEGER NOT NULL DEFAULT 0;
-- The other agents that sort Triage beside sorted_by, as a list of crew numbers.
ALTER TABLE teams ADD COLUMN also_sort TEXT NOT NULL DEFAULT '[]';
-- When the words of a comment were changed last. The history keeps those from before.
ALTER TABLE comments ADD COLUMN edited_at INTEGER;
UPDATE comments SET edited_at = (SELECT max(e.at) FROM events e WHERE e.issue_id = comments.issue_id
  AND e.kind = 'comment.body' AND e.after ->> 'comment' = comments.id)
  WHERE id IN (SELECT after ->> 'comment' FROM events WHERE kind = 'comment.body');
