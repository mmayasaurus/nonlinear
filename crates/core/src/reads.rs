//! What the screens of the window read beside the rows.

use crate::claims::quiet_before;
use crate::duplicates;
use crate::issues::find_issue;
use crate::rows::rows_in_order;
use crate::search::one_line;
use crate::sizes::{LINE, SHORTER, at_most};
use crate::teams::team_id;
use nonlinear_wire::Show;

use crate::{CoreError, IssueRow, Spent, Store};

impl Store {
    /// The issues of a team that a new one with this title would likely be a copy of, the
    /// closest first: those that `create_issue` names when it refuses. Nothing is refused
    /// here, and a title with nothing to go by has none. `parent` is the issue that the new
    /// one would be a part of, which never counts.
    pub fn alike(
        &self,
        team: &str,
        title: &str,
        parent: Option<&str>,
    ) -> Result<Vec<IssueRow>, CoreError> {
        // No title is longer, and each of its words is looked for.
        at_most(LINE, title, "A title", SHORTER)?;
        let now = self.now();
        self.read(|conn| {
            let team = team_id(conn, team)?;
            let parent = parent.map(|id| find_issue(conn, id)).transpose()?;
            let parent = parent.map(|parent| parent.id);
            let issues = duplicates::alike(conn, now, team, &one_line(title), parent)?;
            rows_in_order(conn, &issues, quiet_before(conn, now, self.limits())?)
        })
    }

    /// An issue as Markdown: the text that `non view` prints for the owner, with the times
    /// in this Mac's time zone. Both are written by the same function.
    pub fn as_text(&self, id: &str) -> Result<String, CoreError> {
        let issue = self.view_issue(id)?;
        Ok(Show::for_the_owner_at(self.now()).view(&issue))
    }

    /// How long agents have worked on an issue, and whether somebody does now.
    pub fn spent(&self, id: &str) -> Result<Spent, CoreError> {
        let ms = self.time_spent(id)?;
        let counting = self.read(|conn| {
            let issue = find_issue(conn, id)?;
            let live = "SELECT EXISTS(SELECT 1 FROM claims
                            WHERE issue_id = ?1 AND kind = 'work' AND ended_at IS NULL)";
            Ok(conn.query_row(live, [issue.id], |r| r.get(0))?)
        })?;
        Ok(Spent { ms, counting })
    }
}
