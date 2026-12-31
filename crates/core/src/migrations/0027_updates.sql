-- What somebody said about how a project is going. An agent's words wait as a draft until the owner publishes
-- them. facts is what Nonlinear counted at that moment, with the numbers of the issues and no words, so that a
-- reader finds what was read then. facts_form says how it is written. upto is the last event that is in the
-- count: the next one begins right after it.
CREATE TABLE updates(id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL REFERENCES projects,
  state TEXT NOT NULL CHECK(state IN ('draft','out')),
  health TEXT NOT NULL CHECK(health IN ('on_track','at_risk','off_track')), text TEXT NOT NULL,
  facts TEXT, facts_form INTEGER, upto INTEGER, drafted_by TEXT NOT NULL, published_by TEXT, at INTEGER NOT NULL) STRICT;
CREATE UNIQUE INDEX one_draft ON updates(project_id) WHERE state = 'draft';
CREATE INDEX project_updates ON updates(project_id, id);
