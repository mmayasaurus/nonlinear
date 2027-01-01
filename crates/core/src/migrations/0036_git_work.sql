-- The marker never grants rights. It only distinguishes boards that share an account.
INSERT INTO settings VALUES('board.word', lower(hex(randomblob(16))));
ALTER TABLE teams ADD COLUMN merge_rules TEXT NOT NULL DEFAULT '{"who":"agent","how":"merge","no_checks":false,"on_pull":{"draft":"leave","open":"review","merged":"done"},"wait_hours":24}';
ALTER TABLE repos ADD COLUMN remove_branch INTEGER NOT NULL DEFAULT 0;
ALTER TABLE repos ADD COLUMN public_title INTEGER NOT NULL DEFAULT 0;
ALTER TABLE repos ADD COLUMN trust_push INTEGER NOT NULL DEFAULT 0;
ALTER TABLE repos ADD COLUMN quiet_hours INTEGER DEFAULT 24;
ALTER TABLE repos ADD COLUMN disposable TEXT NOT NULL DEFAULT '[]';
ALTER TABLE repos ADD COLUMN lock_files TEXT NOT NULL DEFAULT '[]';
CREATE TABLE trusted(repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
  github_id TEXT NOT NULL, login TEXT NOT NULL, PRIMARY KEY(repo_id, github_id)) STRICT, WITHOUT ROWID;
CREATE TABLE clones(folder TEXT PRIMARY KEY, repo_id INTEGER NOT NULL REFERENCES repos ON DELETE CASCADE,
  trashed_at INTEGER) STRICT, WITHOUT ROWID;
ALTER TABLE claims ADD COLUMN branch TEXT;
ALTER TABLE claims ADD COLUMN folder TEXT;
ALTER TABLE claims ADD COLUMN made_branch INTEGER NOT NULL DEFAULT 0;
ALTER TABLE claims ADD COLUMN begun_on TEXT;
ALTER TABLE claims ADD COLUMN overlap_pending INTEGER;
ALTER TABLE claims ADD COLUMN work_repo INTEGER REFERENCES repos ON DELETE SET NULL;

-- Approval is scoped to the observed head. A push or a restore clears it.
ALTER TABLE pull_requests ADD COLUMN approved TEXT;
ALTER TABLE pull_requests ADD COLUMN author_id TEXT;
ALTER TABLE pull_requests ADD COLUMN author_login TEXT;
ALTER TABLE pull_requests ADD COLUMN viewer INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pull_requests ADD COLUMN other_board INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pull_requests ADD COLUMN counts_here INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pull_requests ADD COLUMN checks TEXT;
ALTER TABLE pull_requests ADD COLUMN changed_files TEXT;
CREATE INDEX pull_files_now ON pull_requests(state, repo_id) WHERE state IN ('open','draft') AND counts_here;

-- Removing a block also forgets who went first. A later block on the same
-- issues belongs to its author and can never be removed by the old merge.
ALTER TABLE relations ADD COLUMN until_pull INTEGER REFERENCES pull_requests ON DELETE SET NULL;
CREATE INDEX waiting_for_pull ON relations(until_pull) WHERE until_pull IS NOT NULL;
