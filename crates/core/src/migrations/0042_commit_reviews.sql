-- A team's choice includes its exceptions for projects. No choice means off.
ALTER TABLE teams ADD COLUMN reviewers TEXT;
-- A review belongs to its issue even before a pull request exists.
ALTER TABLE issues ADD COLUMN commit_reviews TEXT;
CREATE INDEX issues_with_reviews ON issues(id) WHERE commit_reviews IS NOT NULL;
-- Every agent reply looks for unread reviews, including when there are none.
CREATE INDEX review_notices ON issues(commit_reviews->>'$.recipient.crew', commit_reviews->>'$.recipient.session')
WHERE commit_reviews IS NOT NULL AND trashed_at IS NULL AND NOT (commit_reviews->>'told');
-- Check that a queued message still belongs to the same review before sending.
ALTER TABLE chat_said ADD COLUMN review_issue INTEGER;
