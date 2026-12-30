-- This file was released. Never change it, not even a comment: add a new numbered file instead. A test holds that,
-- see `FROZEN` in crates/core/src/shape.rs.
--
-- AUTOINCREMENT is on the tables whose numbers stand in other places too, such as the history. Without it SQLite gives
-- the number of the newest row out again once that row is gone. It keeps the highest ones in sqlite_sequence.
-- When Nonlinear goes back to a backup, those go on too (put_back.rs): a number from after the backup means nothing else.
--
-- trashed_at: since when it is in the trash. emptied_at: when it was removed from there for good. Then only the row is
-- left, without a word in it, so that its number still means it and nothing else.
CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
-- A new database keeps its word for Keychain names from the first backup on.
INSERT INTO settings VALUES('safe.word', lower(hex(randomblob(16))));
CREATE TABLE prefs(key TEXT PRIMARY KEY, value TEXT NOT NULL,  -- what the owner chose in the window, as JSON
  updated_at INTEGER NOT NULL) STRICT;
CREATE TABLE teams(id INTEGER PRIMARY KEY AUTOINCREMENT, prefix TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
  next_number INTEGER NOT NULL DEFAULT 1, proof_rules TEXT NOT NULL,
  repos TEXT NOT NULL DEFAULT '[]', related_by_name INTEGER NOT NULL DEFAULT 0, trashed_at INTEGER, emptied_at INTEGER) STRICT;
CREATE TABLE statuses(id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL REFERENCES teams, name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('triage','backlog','todo','progress','review','needs_check','done','canceled','duplicate')),
  position INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, UNIQUE(team_id, name)) STRICT;
CREATE TABLE crew(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, family TEXT NOT NULL,
  portrait TEXT, strengths TEXT NOT NULL DEFAULT '', account_label TEXT, trashed_at INTEGER) STRICT;
CREATE TABLE crew_teams(crew_id INTEGER NOT NULL REFERENCES crew, team_id INTEGER NOT NULL REFERENCES teams,
  PRIMARY KEY(crew_id, team_id)) STRICT;                      -- no rows means every team
CREATE TABLE crew_keys(id INTEGER PRIMARY KEY, crew_id INTEGER NOT NULL REFERENCES crew, hash BLOB NOT NULL UNIQUE,
  created_at INTEGER NOT NULL, revoked_at INTEGER) STRICT;
CREATE TABLE projects(id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL REFERENCES teams, name TEXT NOT NULL,
  goal TEXT NOT NULL DEFAULT '', color TEXT, lead_crew_id INTEGER REFERENCES crew, starts_on TEXT, due_on TEXT,
  health TEXT, agreement TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'planned' CHECK(state IN ('planned','started','paused','completed','canceled')),
  priority INTEGER NOT NULL DEFAULT 0 CHECK(priority BETWEEN 0 AND 4), trashed_at INTEGER, emptied_at INTEGER) STRICT;
-- Who checks an agent's work: other_kind (an agent of another kind of model, and any other agent if none of those is on
-- shift), any_other, owner or nobody. project_id 0 is the whole team, and type '*' is every type. The nearest line counts:
-- the type in this project, the project, the type in the team, the team. A team without a line of its own has other_kind.
-- pulls is for pull requests, and none there means the same as issues. proof.rs is the one place that reads it.
CREATE TABLE who_checks(team_id INTEGER NOT NULL REFERENCES teams, project_id INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL DEFAULT '*', issues TEXT NOT NULL CHECK(issues IN ('other_kind','any_other','owner','nobody')),
  pulls TEXT CHECK(pulls IN ('other_kind','any_other','owner','nobody')),
  PRIMARY KEY(team_id, project_id, type)) STRICT;
CREATE TABLE project_roles(project_id INTEGER NOT NULL REFERENCES projects, role TEXT NOT NULL CHECK(role IN ('orchestrator')),
  crew_id INTEGER NOT NULL REFERENCES crew, shown_name TEXT, PRIMARY KEY(project_id, role)) STRICT;
CREATE TABLE issues(id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL REFERENCES teams, number INTEGER NOT NULL,
  title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', type TEXT, area TEXT, status_id INTEGER NOT NULL REFERENCES statuses,
  status_since INTEGER NOT NULL,                              -- when it came into this status
  board_order REAL NOT NULL,                                  -- its place in its status's column, the lowest at the top
  flagged_at INTEGER,                                         -- when the owner put a flag on it
  stuck_reason TEXT, stuck_at INTEGER, stuck_by TEXT, priority INTEGER NOT NULL DEFAULT 0 CHECK(priority BETWEEN 0 AND 4),
  estimate REAL, due_on TEXT, project_id INTEGER REFERENCES projects, parent_id INTEGER REFERENCES issues,
  proof_level TEXT CHECK(proof_level IN ('checks','agent','owner')), touches TEXT NOT NULL DEFAULT '[]',
  outside INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  finished_at INTEGER, trashed_at INTEGER, emptied_at INTEGER,
  trashed_with INTEGER REFERENCES projects,                   -- the project that it went into the trash with
  UNIQUE(team_id, number)) STRICT;
CREATE TABLE issue_aliases(old TEXT PRIMARY KEY,              -- an ID that an issue had in another team, such as ABC-12
  issue_id INTEGER NOT NULL REFERENCES issues) STRICT;
CREATE TABLE done_means(id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL REFERENCES issues, position INTEGER NOT NULL,
  text TEXT NOT NULL, met_at INTEGER, proof TEXT, attachment_id INTEGER REFERENCES attachments,
  attachment_version INTEGER,                                 -- the one that was looked at
  author TEXT,                                                -- who proved it
  CHECK((attachment_id IS NULL) = (attachment_version IS NULL)),
  FOREIGN KEY(attachment_id, attachment_version) REFERENCES attachment_versions(attachment_id, version)) STRICT;
-- The oldest spelling comes first. SQLite already breaks ties by the row ID.
CREATE INDEX inside_areas ON issues(team_id, created_at) WHERE area IS NOT NULL AND NOT outside AND trashed_at IS NULL;
-- An issue's children, looked up for every issue that is read.
CREATE INDEX issues_by_parent ON issues(parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX issues_by_column ON issues(status_id, board_order);  -- where the top of a column is
CREATE INDEX issues_by_finish ON issues(finished_at);         -- the open ones, and those finished last
CREATE INDEX issues_by_filer ON issues(created_by);            -- whose rows say another name after a rename
CREATE TABLE issue_owners(issue_id INTEGER NOT NULL REFERENCES issues, crew_id INTEGER REFERENCES crew,
  UNIQUE(issue_id, crew_id)) STRICT;                          -- crew_id NULL means the owner
CREATE UNIQUE INDEX one_owner_row ON issue_owners(issue_id) WHERE crew_id IS NULL;  -- UNIQUE lets NULLs repeat
CREATE TABLE labels(id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER REFERENCES teams, grp TEXT, pick_one INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL, color TEXT, trashed_at INTEGER, emptied_at INTEGER) STRICT;
CREATE TABLE issue_labels(id INTEGER PRIMARY KEY,              -- the order they were put on in
  issue_id INTEGER NOT NULL REFERENCES issues, label_id INTEGER NOT NULL REFERENCES labels,
  UNIQUE(issue_id, label_id)) STRICT;
CREATE TABLE project_labels(id INTEGER PRIMARY KEY,            -- as in issue_labels
  project_id INTEGER NOT NULL REFERENCES projects, label_id INTEGER NOT NULL REFERENCES labels,
  UNIQUE(project_id, label_id)) STRICT;
CREATE TABLE relations(id INTEGER PRIMARY KEY AUTOINCREMENT, from_id INTEGER NOT NULL REFERENCES issues, to_id INTEGER NOT NULL REFERENCES issues,
  kind TEXT NOT NULL CHECK(kind IN ('blocks','related','duplicate')), UNIQUE(from_id, to_id, kind)) STRICT;
CREATE TABLE sessions(id TEXT PRIMARY KEY, crew_id INTEGER NOT NULL REFERENCES crew, program TEXT NOT NULL,
  folder TEXT NOT NULL, worktree TEXT, external_id TEXT, hooked INTEGER NOT NULL DEFAULT 0, wrapped INTEGER NOT NULL DEFAULT 0,
  watched INTEGER NOT NULL DEFAULT 0, started_at INTEGER NOT NULL, last_heard INTEGER NOT NULL, last_moved INTEGER NOT NULL,
  expires_at INTEGER NOT NULL, ended_at INTEGER,
  by_itself INTEGER NOT NULL DEFAULT 0, program_run TEXT, program_heard INTEGER, cleared_at INTEGER, cleared_in TEXT,
  run_by_hook INTEGER,
  run_ended_at INTEGER, run_before TEXT, took_over INTEGER NOT NULL DEFAULT 0,
  account TEXT, companion_heard INTEGER, companion_key INTEGER REFERENCES crew_keys) STRICT;
-- by_itself: nobody signed on, so it ends with its last claim.
-- program_run: in a wrapper, whose name for the run is external_id, the program's own.
-- program_heard: when a command or hook last named the program. Empty once the program has ended.
-- cleared_at: its conversation was cleared then, and goes on under another name.
-- cleared_in: the worktree or folder that this was said from. The agent may have gone there since the session began.
-- run_by_hook: empty unless only a hook has said that this run is this agent's, and no command of its own has come
-- since. Then: when it was last heard from before that, or 0 if that hook began it. A sign-on by hand of somebody
-- else from the same run takes the run away from it.
-- run_ended_at: nobody works in it since then. It is open for its claims, until the next run.
-- run_before: the run that was at work here until the start of another one took its place, by the name that its own
-- hooks give. It gets the place back once nobody else is at work here any more.
-- took_over: it began when a command that named no run took over, and no run has taken it on since. Whoever typed
-- that may have hooks, and the first one that comes from there counts.
-- account: the AI account that its agent had when the run began, such as claude or claude/7. The agent can have been
-- given another one since, and its program is still on this one.
-- companion_key: the number of the key in use when non run signed on. Only its companion can still report after retirement.
-- companion_heard: when non run last said that the program which it started runs. Empty once that has ended, and for
-- what it didn't start. It goes on after the session has ended: whoever signs off can leave the program open.
CREATE TABLE claims(id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL REFERENCES issues,
  kind TEXT NOT NULL CHECK(kind IN ('work','check')), crew_id INTEGER NOT NULL REFERENCES crew,
  session_id TEXT NOT NULL REFERENCES sessions, started_at INTEGER NOT NULL, last_heard INTEGER NOT NULL,
  last_moved INTEGER NOT NULL, expires_at INTEGER NOT NULL, handoff_asked_at INTEGER, ended_at INTEGER, end_reason TEXT,
  ended_by TEXT,                                              -- who ended it, written as the actor of an event is
  -- Where the history and the comments stood when it started and ended, for what goes by order and not by the clock.
  after_event INTEGER NOT NULL DEFAULT 0, after_comment INTEGER NOT NULL DEFAULT 0, ended_event INTEGER,
  told_event INTEGER,                                         -- the last move to another team that its agent has heard of
  told_comment INTEGER,                                       -- and the last comment of the owner's
  given INTEGER,                                              -- nothing if its agent took the issue itself. If the owner
                                                              -- gave it: 0 at first, 2 once an answer said so to the
                                                              -- agent, and 1 once the agent has said that it heard it
  -- At expiry or restore: the run and its program, or just the place if it had no name.
  -- The same session can later belong to another run or move elsewhere.
  quiet_run TEXT, quiet_program TEXT, quiet_folder TEXT, quiet_worktree TEXT,
  end_untold INTEGER) STRICT;                                 -- 1 for a loss the agent hasn't heard of. A live claim
                                                              -- can carry it when the owner gives the issue back.
CREATE UNIQUE INDEX one_live_claim ON claims(issue_id) WHERE ended_at IS NULL;
-- Whose an answer was is asked for each one, also long after the claim has ended. Usage looks back to when it was sent.
-- It stands before the live ones: of two that seem equally good, SQLite takes the one that was made last.
CREATE INDEX claims_by_session ON claims(session_id, started_at);
-- What every write, tick and sign looks up. Without what has ended, it stays quick as that piles up.
CREATE INDEX live_claims_by_session ON claims(session_id) WHERE ended_at IS NULL;
CREATE INDEX live_claims_by_expiry ON claims(expires_at) WHERE ended_at IS NULL;
CREATE INDEX sessions_by_run ON sessions(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX live_sessions_by_crew ON sessions(crew_id) WHERE ended_at IS NULL;
CREATE INDEX open_companions ON sessions(companion_heard) WHERE companion_heard IS NOT NULL;
CREATE INDEX claims_by_issue ON claims(issue_id);             -- how an agent's last claim on an issue ended
CREATE INDEX claims_end_untold ON claims(crew_id) WHERE end_untold = 1;  -- what every reply looks up

-- A claim can span several runs. A resolution or handoff may have no claim at all.
-- A hook can bring back a run that a command already named. Only a new guess can be lost.
CREATE TABLE work_places(id INTEGER PRIMARY KEY, issue_id INTEGER NOT NULL REFERENCES issues,
  session_id TEXT NOT NULL REFERENCES sessions, claim_id INTEGER REFERENCES claims, run TEXT, folder TEXT,
  wrapper TEXT, by_hook INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE INDEX places_by_issue ON work_places(issue_id);
CREATE INDEX places_by_claim ON work_places(claim_id);
CREATE TABLE comments(id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL REFERENCES issues, author TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'comment' CHECK(kind IN ('comment','resolution','proof')), body TEXT NOT NULL,
  outside INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, trashed_at INTEGER, emptied_at INTEGER,
  check_mark TEXT,
  attachment_id INTEGER REFERENCES attachments, attachment_version INTEGER,
  CHECK((attachment_id IS NULL) = (attachment_version IS NULL)),
  FOREIGN KEY(attachment_id, attachment_version) REFERENCES attachment_versions(attachment_id, version)) STRICT;
-- What is looked up once for every issue in a list.
CREATE INDEX comments_by_issue ON comments(issue_id, trashed_at);  -- both, so that they are counted without being read
CREATE INDEX done_means_by_issue ON done_means(issue_id);
CREATE INDEX relations_by_to ON relations(to_id);
-- A null comment stands for the issue's own words, including Done means and answers.
CREATE TABLE named(from_issue INTEGER NOT NULL REFERENCES issues, comment_id INTEGER REFERENCES comments,
  to_issue INTEGER NOT NULL REFERENCES issues, times INTEGER NOT NULL, named_at INTEGER NOT NULL) STRICT;
CREATE INDEX named_by_to ON named(to_issue, from_issue, comment_id, times, named_at);
CREATE INDEX named_by_from ON named(from_issue, comment_id);
CREATE INDEX named_by_comment ON named(comment_id) WHERE comment_id IS NOT NULL;
CREATE TABLE not_related(from_issue INTEGER NOT NULL REFERENCES issues, to_issue INTEGER NOT NULL REFERENCES issues,
  PRIMARY KEY(from_issue, to_issue)) STRICT;
CREATE TABLE handoffs(id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL REFERENCES issues, claim_id INTEGER REFERENCES claims,
  tried TEXT NOT NULL DEFAULT '', works TEXT NOT NULL DEFAULT '', next TEXT NOT NULL DEFAULT '', branch TEXT,
  reason TEXT,                                                -- why the agent let go, if it said so
  automatic INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL,
  -- The comments that an automatic one quotes in "tried", one below the other: the number of each, and how many bytes
  -- its quote has there. So whoever removes a comment for good knows which words are its.
  quotes TEXT NOT NULL DEFAULT '[]',
  author TEXT NOT NULL) STRICT;                               -- written as a comment's author is
CREATE INDEX handoffs_by_issue ON handoffs(issue_id);         -- also looked up for every issue in a list
CREATE TABLE asks(id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER REFERENCES issues, crew_id INTEGER REFERENCES crew,
  session_id TEXT REFERENCES sessions,                         -- the shift that asked and will hear the answer
  question TEXT NOT NULL, choices TEXT NOT NULL DEFAULT '[]', pick TEXT, reason TEXT, meanwhile TEXT, asked_at INTEGER NOT NULL,
  answer TEXT, answered_at INTEGER, reported_by INTEGER REFERENCES crew, told_at INTEGER, closed_at INTEGER,
  decision_id INTEGER REFERENCES brain, reopened_at INTEGER,
  closed_itself INTEGER NOT NULL DEFAULT 0) STRICT;           -- Nonlinear closed its own notice. The owner said nothing.
CREATE INDEX asks_by_issue ON asks(issue_id);                 -- also looked up for every issue in a list
CREATE INDEX asks_open ON asks(closed_at) WHERE closed_at IS NULL;  -- what lists the open ones
CREATE INDEX asks_untold ON asks(crew_id) WHERE told_at IS NULL;  -- what every reply looks up
CREATE INDEX asks_closed ON asks(closed_at) WHERE closed_at IS NOT NULL;  -- what was answered lately
CREATE INDEX asks_by_decision ON asks(decision_id) WHERE decision_id IS NOT NULL;  -- the question behind a decision
-- Later shifts of the same agent that asked an already-open question, so each hears its answer.
CREATE TABLE ask_shifts(ask_id INTEGER NOT NULL REFERENCES asks,
  session_id TEXT NOT NULL REFERENCES sessions, told_at INTEGER,
  PRIMARY KEY(ask_id, session_id)) STRICT, WITHOUT ROWID;
CREATE INDEX ask_shifts_untold ON ask_shifts(ask_id) WHERE told_at IS NULL;
-- Whether the name in the file ".fleet-agent" of a folder counts there. Each has its question.
CREATE TABLE name_folders(id INTEGER PRIMARY KEY AUTOINCREMENT, folder TEXT NOT NULL,
  repo TEXT,                                                  -- what git keeps for all worktrees of its repository
  name TEXT NOT NULL, name_key TEXT NOT NULL,                 -- as the crew has it, and in the form names are compared in
  ask_id INTEGER NOT NULL UNIQUE REFERENCES asks, counts INTEGER,  -- counts: nothing until the owner has answered
  UNIQUE(folder, name_key)) STRICT;
CREATE TABLE brain(id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER REFERENCES teams, project_id INTEGER REFERENCES projects,
  kind TEXT NOT NULL CHECK(kind IN ('decision','learned','rule')), text TEXT NOT NULL, source TEXT, author TEXT NOT NULL,
  at INTEGER NOT NULL, checked_by TEXT, check_again_on TEXT,
  last_used_at INTEGER, last_used_by TEXT,                    -- when a brief last held it, and whose brief that was
  trashed_at INTEGER, emptied_at INTEGER,
  checked_at INTEGER) STRICT;                                 -- when checked_by said that it still holds
CREATE TABLE attachments(id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER REFERENCES issues, name TEXT NOT NULL,
  outside INTEGER NOT NULL DEFAULT 0, trashed_at INTEGER, emptied_at INTEGER) STRICT;  -- outside: somebody outside added it
CREATE TABLE attachment_versions(id INTEGER PRIMARY KEY,      -- the order they were saved in, whatever the clock said
  attachment_id INTEGER NOT NULL REFERENCES attachments, version INTEGER NOT NULL,
  sha TEXT NOT NULL, size INTEGER NOT NULL, author TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(attachment_id, version)) STRICT;
CREATE INDEX attachments_by_issue ON attachments(issue_id);   -- also looked up for every issue in a list
CREATE INDEX versions_by_sha ON attachment_versions(sha);      -- every attach asks what size a hash has
-- A backup keeps the list even when it doesn't have the files. A later chat
-- or message may be absent when these rows come along with a restore.
CREATE TABLE file_states(id INTEGER PRIMARY KEY AUTOINCREMENT, folder TEXT NOT NULL, number INTEGER NOT NULL,
  at INTEGER NOT NULL, why TEXT NOT NULL CHECK(why IN ('first','before','after','now')), chat INTEGER, said INTEGER,
  list_sha TEXT NOT NULL, list BLOB NOT NULL, whole INTEGER NOT NULL CHECK(whole IN (0,1)), gone_at INTEGER,
  UNIQUE(folder, number)) STRICT;
CREATE TABLE sent_files(sha TEXT PRIMARY KEY,                  -- sent, and not attached yet
  at INTEGER NOT NULL, written INTEGER NOT NULL) STRICT;       -- written: when the file was, in nanoseconds
-- No number is above 2 to the power of 53, because the page can't tell two such numbers apart. SQLite would give the one
-- after the highest number that there is to nobody.
CREATE TABLE events(id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 9007199254740991), at INTEGER NOT NULL, actor TEXT NOT NULL, session_id TEXT, request_id TEXT,
  op TEXT,                                                    -- the call that it belongs to, or nothing for the housekeeping
  step INTEGER,                                               -- the first event of the same call: they are taken back together
  undoes INTEGER,                                             -- the step that this one takes back
  kind TEXT NOT NULL, issue_id INTEGER, before TEXT NOT NULL, after TEXT NOT NULL) STRICT;
-- One change to the history is allowed: what is emptied from the trash loses its words. Who did what and when stays.
-- A line about proofs can lose the words of one proof and nothing else, because the rest of it is about other work.
CREATE TRIGGER events_no_update BEFORE UPDATE ON events
  WHEN NOT (NEW.id IS OLD.id AND NEW.at IS OLD.at AND NEW.actor IS OLD.actor AND NEW.session_id IS OLD.session_id
    AND NEW.request_id IS OLD.request_id AND NEW.op IS OLD.op AND NEW.step IS OLD.step AND NEW.undoes IS OLD.undoes
    AND NEW.kind IS OLD.kind AND NEW.issue_id IS OLD.issue_id
    AND (NEW.before IS '{"removed":true}' AND NEW.after IS '{"removed":true}'
      OR NEW.kind IN ('issue.done_means', 'proof.add') AND NOT EXISTS(
        SELECT 1 FROM json_tree(json_array(json(OLD.before), json(OLD.after))) was
        FULL JOIN json_tree(json_array(json(NEW.before), json(NEW.after))) now ON now.fullkey = was.fullkey
        WHERE (was.type IS NOT now.type OR was.atom IS NOT now.atom) AND NOT (was.key IS 'proof' AND now.type IS 'null'))))
  BEGIN SELECT RAISE(ABORT, 'history can not be changed'); END;
CREATE TRIGGER events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'history can not be changed'); END;
-- INSERT OR REPLACE only fires the delete guard when recursive_triggers is on; this one needs no setting.
-- With no id given, NEW.id is undefined here (-1 in practice), which the CHECK keeps out of the table.
CREATE TRIGGER events_no_replace BEFORE INSERT ON events WHEN EXISTS(SELECT 1 FROM events WHERE id = NEW.id)
  BEGIN SELECT RAISE(ABORT, 'history can not be changed'); END;
-- Look up the newest local edit without reading unrelated events on every import.
CREATE INDEX edits_of_team ON events(after ->> 'team') WHERE kind='team.name';
CREATE INDEX edits_of_status ON events(after ->> 'status') WHERE kind GLOB 'status.*';
CREATE INDEX label_choices ON events(id) WHERE kind='label.pick_one';
CREATE INDEX edits_of_label ON events(after ->> 'label') WHERE kind GLOB 'label.*';
CREATE INDEX edits_of_project ON events(after ->> 'project') WHERE kind GLOB 'project.*';
CREATE INDEX events_by_time ON events(at DESC,id DESC);
CREATE INDEX issue_time ON events(issue_id,at DESC,id DESC);
CREATE INDEX events_by_request ON events(request_id) WHERE request_id IS NOT NULL;  -- after a reply was forgotten
CREATE INDEX events_by_issue ON events(issue_id) WHERE issue_id IS NOT NULL;  -- the history of one issue
-- Each group, owner or crew, is already in event order by rowid.
CREATE INDEX history_by ON events(actor = 'owner') WHERE actor <> 'system' AND kind <> 'draft.set';
-- History checks the warning on the same step, even after an undo has cleared it.
CREATE INDEX outside_by_issue ON events(issue_id, step) WHERE kind = 'issue.outside';
-- When a question on an issue was last answered, which `next` looks up.
CREATE INDEX answers_by_issue ON events(issue_id) WHERE kind IN ('ask.answer', 'ask.report');
CREATE INDEX moves_by_issue ON events(issue_id) WHERE kind = 'issue.team';  -- what every reply looks up for an agent's issues
CREATE INDEX passes_by_issue ON events(issue_id, step) WHERE kind = 'check.pass';
CREATE INDEX taken_back ON events(undoes) WHERE undoes IS NOT NULL;  -- whether a step was taken back
CREATE INDEX clock_gaps ON events(kind) WHERE kind = 'clock.gap';  -- what time spent leaves out
CREATE INDEX second_folder_events ON events(kind) WHERE kind = 'backup.second_folder';
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'comment.trash', 'issue.trash',
  'label.trash', 'link.trash', 'project.trash', 'team.trash');              -- who put each thing in the trash
CREATE INDEX trashed_issues ON issues(trashed_at) WHERE trashed_at IS NOT NULL;            -- these three: what is in it,
CREATE INDEX trashed_comments ON comments(trashed_at) WHERE trashed_at IS NOT NULL;        -- without reading every text
CREATE INDEX trashed_attachments ON attachments(trashed_at) WHERE trashed_at IS NOT NULL;
CREATE INDEX issues_by_project ON issues(project_id) WHERE project_id IS NOT NULL;  -- what goes into the trash with one
CREATE INDEX rewordings ON events(kind, coalesce(before ->> 'brain', before ->> 'comment'), id)
  WHERE kind IN ('brain.text', 'comment.body');  -- what a comment or a fact said before
CREATE INDEX renumberings ON events(kind) WHERE kind = 'board.renumber';  -- from when on a place in the history is only a number
-- What the owner is told: one line for each thing that happened. A line has no words of its own. Who did it and what
-- was said are read from the event and the comment that it names, each time. So a line never says more than they do,
-- and what goes into the trash or is removed from there leaves nothing behind in here.
CREATE TABLE inbox(id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,                                        -- when it happened, or happened last
  first_at INTEGER NOT NULL,                                  -- and first: the same again within ten minutes is one line
  whose TEXT NOT NULL DEFAULT 'owner',                        -- who is told, written as an author is
  kind TEXT NOT NULL,                                         -- no list here, because later stages add to it. The core's
                                                              -- own type decides, and shows plainly what it doesn't know.
  issue_id INTEGER REFERENCES issues, ask_id INTEGER REFERENCES asks, comment_id INTEGER REFERENCES comments,
  event_id INTEGER NOT NULL,                                  -- the newest event that it is about and wasn't taken back
  events TEXT NOT NULL,                                       -- all the events that it is about, as a list of numbers
  count INTEGER NOT NULL DEFAULT 1,                           -- how many of them weren't taken back. None: not shown.
  read_at INTEGER,
  done_at INTEGER,                                            -- since when it doesn't wait for the owner any more
  done_step INTEGER) STRICT;                                  -- the step that ended the wait: taken back, it waits again
CREATE INDEX inbox_by_issue ON inbox(issue_id);               -- what an undo, an emptying and a new line look up
CREATE INDEX inbox_by_ask ON inbox(ask_id) WHERE ask_id IS NOT NULL;  -- the line of a question that was answered
-- The number beside "Inbox", without reading a line that was read.
CREATE INDEX inbox_unread ON inbox(whose, kind, issue_id) WHERE read_at IS NULL AND count > 0;
CREATE TABLE requests(id TEXT PRIMARY KEY, op TEXT, actor TEXT NOT NULL, input_hash BLOB,
  reply TEXT, at INTEGER NOT NULL) STRICT;
CREATE INDEX replies_by_age ON requests(at) WHERE reply IS NOT NULL;
-- lines: what "done" means for an issue, apart from its description, so that a hit can say in which of them it is.
CREATE VIRTUAL TABLE search USING fts5(kind UNINDEXED, ref UNINDEXED, title, body, lines, tokenize = 'porter unicode61');

-- A page and the place to go on from are saved together, before translation.
CREATE TABLE import_raw(source TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, fetched_at INTEGER NOT NULL,
  PRIMARY KEY(source, kind, id)) STRICT;
-- A record can also hold the first page of another list.
CREATE TABLE import_refs(source TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, parent TEXT NOT NULL,
  PRIMARY KEY(source, kind, id, parent), FOREIGN KEY(source, kind, id) REFERENCES import_raw ON DELETE CASCADE) STRICT;
CREATE INDEX raw_by_parent ON import_refs(source, parent, kind, id);
-- Keep only source IDs, including history lines that have no local row left.
CREATE TABLE import_removed(source TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY(source, kind, id)) STRICT;
CREATE TABLE import_marks(source TEXT NOT NULL, kind TEXT NOT NULL, of TEXT NOT NULL DEFAULT '', cursor TEXT, done INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(source, kind, of)) STRICT;
CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, theirs TEXT NOT NULL, name TEXT NOT NULL,
  UNIQUE(source, theirs)) STRICT;
-- The hash is of the translated record. Replaying a page must not overwrite later local edits.
-- A label shared by the whole workspace has no team.
CREATE TABLE imported_ids(source TEXT NOT NULL, kind TEXT NOT NULL, theirs TEXT NOT NULL,
  team_id INTEGER REFERENCES teams, ours INTEGER NOT NULL, hash BLOB NOT NULL,
  event INTEGER NOT NULL) STRICT;  -- the newest event when it was copied: what is newer was done here
CREATE UNIQUE INDEX imported_once ON imported_ids(source, kind, theirs, ifnull(team_id, 0));
CREATE INDEX imported_from ON imported_ids(kind, ours);
-- Only local numbers and an area flag, never the words of the record.
-- A relation with an unavailable end has no row of its own to hold its hash yet.
CREATE TABLE import_waiting(source TEXT NOT NULL, kind TEXT NOT NULL, theirs TEXT NOT NULL,
  parts TEXT, relation_hash BLOB, PRIMARY KEY(source, kind, theirs)) STRICT;
-- One event per batch, also found from the history of each issue it changed.
CREATE TABLE import_issues(issue_id INTEGER NOT NULL REFERENCES issues, event INTEGER NOT NULL REFERENCES events,
  at INTEGER NOT NULL, PRIMARY KEY(issue_id, event)) STRICT;
CREATE INDEX batches_by_time ON import_issues(issue_id, at, event);
CREATE TABLE imported_history(id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL REFERENCES issues,
  at INTEGER NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL, before TEXT, after TEXT,
  outside INTEGER NOT NULL DEFAULT 1, source TEXT NOT NULL, theirs TEXT NOT NULL, emptied_at INTEGER) STRICT;
CREATE UNIQUE INDEX imported_history_once ON imported_history(source, issue_id, theirs, what) WHERE emptied_at IS NULL;
CREATE INDEX imported_history_by_issue ON imported_history(issue_id, at DESC, id) WHERE emptied_at IS NULL;
CREATE INDEX imported_history_by_time ON imported_history(at DESC, id) WHERE emptied_at IS NULL;
CREATE TABLE links(id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL REFERENCES issues,
  url TEXT NOT NULL, title TEXT NOT NULL, subtitle TEXT, author TEXT NOT NULL,
  outside INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, trashed_at INTEGER, emptied_at INTEGER) STRICT;
CREATE UNIQUE INDEX one_link ON links(issue_id, url) WHERE emptied_at IS NULL;
CREATE INDEX links_by_issue ON links(issue_id);
CREATE INDEX trashed_links ON links(trashed_at) WHERE trashed_at IS NOT NULL;
-- The first team is on the project itself.
CREATE TABLE project_teams(project_id INTEGER NOT NULL REFERENCES projects, team_id INTEGER NOT NULL REFERENCES teams,
  was_lead INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(project_id, team_id)) STRICT;

-- ---- GitHub: pull requests, and the issues that they are about ----
CREATE TABLE repos(id INTEGER PRIMARY KEY AUTOINCREMENT,
  github_id INTEGER UNIQUE,                                   -- GitHub's own number: it stays when the name changes. Empty until
                                                              -- the repository has a pull request that says it.
  name TEXT NOT NULL COLLATE NOCASE,                          -- of today. Somebody else can take an old one, so only the number counts.
  private INTEGER NOT NULL DEFAULT 1, default_branch TEXT) STRICT;
CREATE TABLE repo_teams(team_id INTEGER NOT NULL REFERENCES teams, repo_id INTEGER NOT NULL REFERENCES repos,
  linked_at INTEGER,                                          -- by GitHub's clock. What was closed by then doesn't count. Empty
                                                              -- if the team took it off its list since.
  PRIMARY KEY(team_id, repo_id)) STRICT;                      -- teams.repos is what the owner chose, and this what came of it
CREATE TABLE pull_requests(id INTEGER PRIMARY KEY AUTOINCREMENT, repo_id INTEGER NOT NULL REFERENCES repos, number INTEGER NOT NULL,
  title TEXT NOT NULL, branch TEXT NOT NULL,                  -- from outside. Both are empty while it belongs to no issue.
  state TEXT NOT NULL CHECK(state IN ('draft','open','merged','closed')),
  into_default INTEGER NOT NULL,                              -- it goes into the main branch, or went there
  stacked INTEGER NOT NULL DEFAULT 0,                         -- GitHub named the base of the stack
  from_outside INTEGER NOT NULL DEFAULT 0,                    -- from a copy of the repository, so anybody can have opened it
  by_a_person INTEGER NOT NULL DEFAULT 1,                     -- and not by a program, which takes its titles from others
  commit_id TEXT NOT NULL, updated_at INTEGER NOT NULL,       -- by GitHub's clock
  -- Both by the Mac's clock, for what came first. It wasn't ready before the first of them. Empty if nobody can tell.
  ready_at INTEGER, merged_at INTEGER,
  github_ready INTEGER, github_merged INTEGER,                -- by GitHub's clock, for moves after going back to a backup
  UNIQUE(repo_id, number)) STRICT;
CREATE TABLE issue_pulls(issue_id INTEGER NOT NULL REFERENCES issues, pull_id INTEGER NOT NULL REFERENCES pull_requests,
  -- Only one that finishes the issue moves it. With 'not' somebody has said that it isn't about the issue at all.
  kind TEXT NOT NULL DEFAULT 'finishes' CHECK(kind IN ('finishes','part','related','not')),
  by TEXT,                                                    -- who said so, as an author is written. Empty if Nonlinear found
                                                              -- it in the pull request.
  PRIMARY KEY(issue_id, pull_id)) STRICT;
CREATE INDEX issues_of_pull ON issue_pulls(pull_id);
-- When a pull request got new commits, by the Mac's clock: after the one and before the other. Whose they are stands
-- nowhere, so whoever had the issue then may have pushed them.
CREATE TABLE pull_commits(pull_id INTEGER NOT NULL REFERENCES pull_requests, after INTEGER NOT NULL, seen_at INTEGER NOT NULL) STRICT;
CREATE INDEX commits_of_pull ON pull_commits(pull_id);
-- ---- Usage and stats ----
--
-- Readings: nobody decides them, so none of these has an event. No word of a conversation, no path and no account's
-- name is ever in here.
CREATE TABLE limit_readings(account TEXT NOT NULL,             -- the program, and the number here if not the usual sign-in
  name TEXT NOT NULL, models TEXT NOT NULL, left_kind TEXT NOT NULL,
  left_value ANY, left_of INTEGER, left_note TEXT,           -- a percentage or credits, whole requests or millionths of a dollar
  window_minutes INTEGER, starts_anew INTEGER, holds TEXT NOT NULL, costs_money INTEGER NOT NULL,
  at INTEGER NOT NULL, PRIMARY KEY(account, name, at)) STRICT, WITHOUT ROWID;
CREATE INDEX latest_limits ON limit_readings(account, at);
CREATE INDEX unanswered_limits ON limit_readings(left_note, account) WHERE left_note IS NOT NULL;
-- Who checked something, and which issues were stuck. Whoever asks for it has to name the same three kinds.
CREATE INDEX work_events ON events(kind) WHERE kind IN ('check.fail', 'check.pass', 'issue.stuck');
-- Which runs a session ever was. It forgets the name of a run once that has ended, and only then is it counted.
-- pid, began: the process of what non run started, until its end is known. began: when that process began, as the
-- system says it. They stand here and not in the session, which can be in a newer run by now.
CREATE TABLE session_runs(run TEXT NOT NULL, session_id TEXT NOT NULL REFERENCES sessions,
  pid INTEGER, began TEXT, PRIMARY KEY(run, session_id), CHECK((pid IS NULL) = (began IS NULL))) STRICT, WITHOUT ROWID;
CREATE INDEX open_programs ON session_runs(run) WHERE pid IS NOT NULL;
CREATE TRIGGER runs_of_new AFTER INSERT ON sessions BEGIN
  INSERT OR IGNORE INTO session_runs(run, session_id) SELECT NEW.external_id, NEW.id WHERE NEW.external_id IS NOT NULL;
  INSERT OR IGNORE INTO session_runs(run, session_id) SELECT NEW.program_run, NEW.id WHERE NEW.program_run IS NOT NULL;
END;
CREATE TRIGGER runs_of_known AFTER UPDATE OF external_id, program_run ON sessions
  WHEN NEW.external_id IS NOT OLD.external_id OR NEW.program_run IS NOT OLD.program_run BEGIN
  INSERT OR IGNORE INTO session_runs(run, session_id) SELECT NEW.external_id, NEW.id WHERE NEW.external_id IS NOT NULL;
  INSERT OR IGNORE INTO session_runs(run, session_id) SELECT NEW.program_run, NEW.id WHERE NEW.program_run IS NOT NULL;
END;
-- With which model a run worked and how hard it thought, for whoever counts later which did what. A row only when one of
-- them has changed. run: the program's own name for it, or the one that non run gave it. said_by: hook, if the program
-- said it while it ran, start, if somebody asked for it in the command that non run started (that can be a short name such
-- as opus), or file, if it was read in the program's own session file afterwards. What wasn't said is empty.
CREATE TABLE run_models(id INTEGER PRIMARY KEY, run TEXT NOT NULL, at INTEGER NOT NULL, model TEXT, effort TEXT,
  said_by TEXT NOT NULL, CHECK(model IS NOT NULL OR effort IS NOT NULL)) STRICT;
CREATE INDEX models_of_run ON run_models(run, id);
-- The folders in which an AI program keeps its session files. account: as in limit_readings. key: a hash of the path.
CREATE TABLE token_folders(id INTEGER PRIMARY KEY, program TEXT NOT NULL, account TEXT NOT NULL, key TEXT NOT NULL UNIQUE,
  read_at INTEGER,                                            -- when all of it was read the last time. None: not once yet
  sure_from TEXT,                                             -- from this day on a day without a number had nothing
  settled INTEGER,                                            -- every answer from before then is counted already
  is_away INTEGER NOT NULL DEFAULT 0,                         -- it wasn't there the last time, or a part of it, and may come back
  left_at INTEGER) STRICT;                                    -- since when no account has it any more, so nobody looks into it
-- How far each file was read, and what the lines after that go by. file: which of the program's folders it is in, and a hash
-- of its place in there.
CREATE TABLE token_files(folder_id INTEGER NOT NULL REFERENCES token_folders, file TEXT NOT NULL,
  read_to INTEGER NOT NULL, tail INTEGER NOT NULL,            -- tail: a hash of the last bytes before that
  changed_at INTEGER NOT NULL, state TEXT NOT NULL,           -- changed_at: in nanoseconds
  unread_to INTEGER,                                          -- it couldn't be read, and can have something in it up to then
  skipped TEXT,                                               -- why it is never read. No day waits for it
  PRIMARY KEY(folder_id, file)) STRICT, WITHOUT ROWID;
-- Lines that nobody understood. id: a hash of the line. So one counts once, whatever file it is found in.
CREATE TABLE token_odd(id INTEGER PRIMARY KEY, folder_id INTEGER NOT NULL REFERENCES token_folders) STRICT;
-- What a run read and wrote on a day, by the owner's calendar. account: as in limit_readings, also once it was removed.
-- folder_id: where it was read. model: empty if it isn't known. crew_id and issue_id: who it was and what they had claimed
-- then, or 0. cache_write_long: how much of cache_write is kept for an hour and not for five minutes. rate: what else the
-- price goes by, as far as the file says it, such as "fast". prices.rs has the words and reads them. Whatever has another
-- price has a row of its own, because a sum can't be taken apart again, and the program removes its files after a month.
CREATE TABLE token_days(id INTEGER PRIMARY KEY, program TEXT NOT NULL, run TEXT NOT NULL, day TEXT NOT NULL,
  account TEXT NOT NULL, folder_id INTEGER NOT NULL REFERENCES token_folders, model TEXT NOT NULL,
  crew_id INTEGER NOT NULL, issue_id INTEGER NOT NULL, rate TEXT NOT NULL,
  input INTEGER NOT NULL, output INTEGER NOT NULL, cache_read INTEGER NOT NULL, cache_write INTEGER NOT NULL,
  cache_write_long INTEGER NOT NULL,
  UNIQUE(program, run, day, account, folder_id, model, crew_id, issue_id, rate)) STRICT;
CREATE INDEX token_days_by_day ON token_days(day);
-- Days with an answer that came so late that nobody can tell whether it was counted before. So their sums aren't known.
CREATE TABLE token_gaps(day TEXT PRIMARY KEY) STRICT, WITHOUT ROWID;
-- The newest answers one by one, because the files hold many of them several times. id: a hash of the name that the program
-- gave the answer.
CREATE TABLE token_answers(id INTEGER PRIMARY KEY, folder_id INTEGER NOT NULL REFERENCES token_folders, at INTEGER NOT NULL,
  counted_in INTEGER NOT NULL REFERENCES token_days, input INTEGER NOT NULL, output INTEGER NOT NULL,
  cache_read INTEGER NOT NULL, cache_write INTEGER NOT NULL, cache_write_long INTEGER NOT NULL) STRICT;
CREATE INDEX answers_by_folder_and_time ON token_answers(folder_id, at);  -- old names go one folder at a time
