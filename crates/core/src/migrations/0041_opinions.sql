-- A private round can be about an estimate or about an approach. The two can run
-- together. Answers in either case live only in vote_said until the round ends.
ALTER TABLE votes ADD COLUMN opinions TEXT;
ALTER TABLE votes ADD COLUMN first_round INTEGER REFERENCES votes(id);
ALTER TABLE votes ADD COLUMN summary_by INTEGER REFERENCES crew(id);
ALTER TABLE votes ADD COLUMN summary_told INTEGER;
ALTER TABLE votes ADD COLUMN summary TEXT;
DROP INDEX votes_running;
CREATE UNIQUE INDEX votes_running ON votes(issue_id, opinions IS NULL) WHERE ended_at IS NULL;
CREATE INDEX opinions_writer ON votes(summary_by) WHERE summary_told IS NULL AND summary IS NULL;
CREATE UNIQUE INDEX opinions_second ON votes(first_round) WHERE first_round IS NOT NULL;
