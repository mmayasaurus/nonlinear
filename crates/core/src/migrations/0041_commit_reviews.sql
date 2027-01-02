-- A team's choice includes its exceptions for projects. No choice means off.
ALTER TABLE teams ADD COLUMN reviewers TEXT;
-- A review belongs to its issue even before a pull request exists.
ALTER TABLE issues ADD COLUMN commit_reviews TEXT;
CREATE INDEX issues_with_reviews ON issues(id) WHERE commit_reviews IS NOT NULL;
-- Check that a queued message still belongs to the same review before sending.
ALTER TABLE chat_said ADD COLUMN review_issue INTEGER;
