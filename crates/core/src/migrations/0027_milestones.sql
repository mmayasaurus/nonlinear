-- A milestone is a part of a project with an end of its own. due_on is always the last day of the time that
-- is meant, and due_by says which: with 'month', 2027-02-28 reads "in February".
CREATE TABLE milestones(id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL REFERENCES projects,
  name TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', due_on TEXT,
  due_by TEXT NOT NULL DEFAULT 'day' CHECK(due_by IN ('day','month','quarter','half','year')),
  position INTEGER NOT NULL, trashed_at INTEGER, emptied_at INTEGER) STRICT;
CREATE INDEX project_milestones ON milestones(project_id, position);

-- It counts only while the issue is in the milestone's own project. The number stays when the issue goes to
-- another project, so that taking that back brings it back too. SHOWN in milestones.rs says it once.
ALTER TABLE issues ADD COLUMN milestone_id INTEGER REFERENCES milestones;
CREATE INDEX issues_by_milestone ON issues(milestone_id) WHERE milestone_id IS NOT NULL;

-- then_id waits for first_id.
CREATE TABLE project_links(first_id INTEGER NOT NULL REFERENCES projects, then_id INTEGER NOT NULL REFERENCES projects,
  PRIMARY KEY(then_id, first_id), CHECK(first_id <> then_id)) STRICT;
CREATE INDEX project_links_first ON project_links(first_id);

-- Beside the index trashings, for the same question. See who_put_it_there.
CREATE INDEX milestone_trashings ON events(kind) WHERE kind = 'milestone.trash';

-- Which issues were once in a project: how it stood on an earlier day counts them too.
CREATE INDEX project_moves ON events(kind) WHERE kind IN ('issue.project','issue.team');
