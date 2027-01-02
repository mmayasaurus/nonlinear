//! What the screens of the window read beside the rows.

use nonlinear_wire::{Show, text_shown};
use rusqlite::{Connection, OptionalExtension, named_params};

use crate::claims::quiet_before;
use crate::duplicates;
use crate::issues::find_issue;
use crate::label_names::own_look;
use crate::proof::spent_on;
use crate::rows::rows_in_order;
use crate::search::one_line;
use crate::sizes::{LINE, SHORTER, at_most, at_once};
use crate::teams::team_id;
use crate::{BrainPage, CoreError, FactAsk, FactView, HowMany, InSettings, IssueRow, Spent, Store};

/// About how many bytes a page of the shared brain has at most, as it is sent. One line that
/// is longer than that is a page by itself.
const PAGE: usize = 400_000;

/// The number of the crew member that a column of the brain `b` names, in which somebody
/// stands as a comment's author does: `owner`, or `crew:` and the number. Nothing if it is
/// the owner or nobody.
fn crew_in(column: &str) -> String {
    format!("iif(b.{column} LIKE 'crew:%', CAST(substr(b.{column}, 6) AS INTEGER), NULL)")
}

impl Store {
    /// The shared brain as it counts in a project, the newest lines first: the lines of the
    /// project itself, those of its team that are for no project, and those for everywhere.
    /// That is what a brief of an issue there goes by. Without a project it is all of the
    /// shared brain. The trash is left out. `before` is the number of a line: only what is
    /// older than that one is given. A page has `limit` lines at most, and fewer if they are
    /// long. It says whether there are older ones.
    pub fn brain(
        &self,
        project: Option<i64>,
        before: Option<i64>,
        limit: u32,
    ) -> Result<BrainPage, CoreError> {
        at_once(limit as usize, "lines of the shared brain")?;
        self.read(|conn| {
            let team = project.map(|project| team_of(conn, project)).transpose()?;
            let (writer, checker) = (crew_in("author"), crew_in("checked_by"));
            let user = crew_in("last_used_by");
            // An answer makes a decision of its own, so a decision has one question.
            let mut statement = conn.prepare(&format!(
                "SELECT b.id, b.kind, b.text, coalesce(writer.name, b.author), b.at, b.source,
                     b.project_id, t.prefix, a.id,
                     iif(i.trashed_at IS NULL AND i.emptied_at IS NULL AND it.trashed_at IS NULL,
                         it.prefix || '-' || i.number, NULL),
                     asker.name, b.kind = 'decision' AND b.author <> 'owner',
                     b.checked_at, coalesce(checker.name, b.checked_by), b.check_again_on,
                     b.last_used_at, coalesce(user.name, b.last_used_by), b.outside
                 FROM brain b
                 LEFT JOIN teams t ON t.id = b.team_id
                 LEFT JOIN projects p ON p.id = b.project_id
                 LEFT JOIN crew writer ON writer.id = {writer}
                 LEFT JOIN crew checker ON checker.id = {checker}
                 LEFT JOIN crew user ON user.id = {user}
                 LEFT JOIN asks a ON a.id = (SELECT max(id) FROM asks WHERE decision_id = b.id)
                 LEFT JOIN issues i ON i.id = a.issue_id
                 LEFT JOIN teams it ON it.id = i.team_id
                 LEFT JOIN crew asker ON asker.id = a.crew_id
                 WHERE b.id < :before AND b.trashed_at IS NULL AND b.emptied_at IS NULL
                   AND t.trashed_at IS NULL AND p.trashed_at IS NULL
                   AND (:project IS NULL OR b.project_id = :project
                        OR b.project_id IS NULL AND (b.team_id = :team OR b.team_id IS NULL))
                 ORDER BY b.id DESC LIMIT :limit"
            ))?;
            // One more than was asked for, to know whether there is more.
            let values = named_params! {
                ":before": before.unwrap_or(i64::MAX), ":project": project, ":team": team,
                ":limit": i64::from(limit) + 1,
            };
            let lines = statement.query_map(values, |r| {
                let ask: Option<i64> = r.get(8)?;
                let asked = match ask {
                    Some(ask) => Some(FactAsk {
                        ask,
                        issue: r.get(9)?,
                        by: r.get(10)?,
                    }),
                    None => None,
                };
                Ok(FactView {
                    id: r.get(0)?,
                    kind: r.get(1)?,
                    text: r.get(2)?,
                    author: r.get(3)?,
                    at: r.get(4)?,
                    source: r.get(5)?,
                    project: r.get(6)?,
                    team: r.get(7)?,
                    asked,
                    reported: r.get(11)?,
                    checked_at: r.get(12)?,
                    checked_by: r.get(13)?,
                    check_again_on: r.get(14)?,
                    last_used_at: r.get(15)?,
                    last_used_by: r.get(16)?,
                    outside: r.get(17)?,
                })
            })?;
            // A line can be very long. What doesn't fit the page any more isn't read.
            let mut page = BrainPage {
                lines: Vec::new(),
                more: false,
            };
            // The two brackets of the list, less the comma that the first line has none of.
            let mut size = 1;
            for line in lines {
                let line = line?;
                size += serde_json::to_string(&line).map_or(0, |sent| sent.len() + 1);
                // However long a line is, a page that may have one has one.
                let too_much = size > PAGE && !page.lines.is_empty();
                if page.lines.len() == limit as usize || too_much {
                    page.more = true;
                    break;
                }
                page.lines.push(line);
            }
            Ok(page)
        })
    }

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
        // No title is longer, and each of its words is looked for. The spaces around it
        // don't count, as for a title that is filed.
        let title = title.trim();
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

    /// An issue as Markdown, for somebody who pastes it somewhere: the text that `non view`
    /// prints for the owner, with the times in this Mac's time zone. Both are written by the
    /// same functions. A copy has every comment and names no command of `non`, because
    /// nobody can ask for the rest where it is pasted. The number that `non edit` asks for
    /// isn't in it either.
    pub fn as_text(&self, id: &str) -> Result<String, CoreError> {
        let issue = self.view_issue(id)?;
        let text = Show::to_paste_at(self.now()).view(&issue);
        // As `non` prints it: nothing that could hide something gets through.
        Ok(text_shown(&text))
    }

    /// How many issues each status and each label of a team has, and which of the labels mean
    /// that the owner accepts the work in person. The trash is left out.
    pub fn in_settings(&self, team: &str) -> Result<InSettings, CoreError> {
        self.read(|conn| {
            let team = team_id(conn, team)?;
            let count = |sql| -> Result<Vec<HowMany>, CoreError> {
                let mut statement = conn.prepare(sql)?;
                let found = statement.query_map([team], |r| {
                    Ok(HowMany {
                        id: r.get(0)?,
                        issues: r.get(1)?,
                    })
                })?;
                Ok(found.collect::<Result<_, _>>()?)
            };
            let statuses = count(
                "SELECT status_id, count(*) FROM issues
                 WHERE team_id = ?1 AND trashed_at IS NULL GROUP BY status_id ORDER BY status_id",
            )?;
            let labels = count(
                "SELECT worn.label_id, count(*) FROM labels
                 JOIN issue_labels worn ON worn.label_id = labels.id
                 JOIN issues ON issues.id = worn.issue_id JOIN teams ON teams.id = issues.team_id
                 WHERE (labels.team_id = ?1 OR labels.team_id IS NULL)
                     AND labels.trashed_at IS NULL AND issues.trashed_at IS NULL
                     AND teams.trashed_at IS NULL
                 GROUP BY worn.label_id ORDER BY worn.label_id",
            )?;
            let mut statement = conn.prepare(
                "SELECT id, grp, name FROM labels
                 WHERE (team_id = ?1 OR team_id IS NULL) AND trashed_at IS NULL ORDER BY id",
            )?;
            let mut rows = statement.query([team])?;
            let mut owner_checks = Vec::new();
            while let Some(row) = rows.next()? {
                let (group, name): (Option<String>, String) = (row.get(1)?, row.get(2)?);
                if own_look(group.as_deref(), &name) {
                    owner_checks.push(row.get(0)?);
                }
            }
            let templates = count(
                "SELECT f.id, count(*) FROM templates f JOIN issues i ON i.template_id=f.id
                 JOIN teams t ON t.id=i.team_id WHERE (f.team_id=?1 OR f.team_id IS NULL)
                 AND f.trashed_at IS NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL
                 GROUP BY f.id ORDER BY f.id",
            )?;
            let unused_statuses = conn.prepare_cached(
                "SELECT id FROM statuses WHERE team_id=?1 AND trashed_at IS NULL AND can_trash ORDER BY id"
            )?.query_map([team], |r| r.get(0))?.collect::<Result<_,_>>()?;
            Ok(InSettings {
                unused_statuses,
                templates,
                triage: crate::triage::rule(conn, team)?,
                statuses,
                labels,
                owner_checks,
            })
        })
    }

    /// How long agents have worked on an issue, and whether somebody does now. Both are
    /// from one look, so a claim that ends meanwhile is in both or in neither.
    pub fn spent(&self, id: &str) -> Result<Spent, CoreError> {
        self.read(|conn| spent_on(conn, id, self.now(), self.limits()))
    }
}

/// The team of a project that isn't in the trash.
fn team_of(conn: &Connection, project: i64) -> Result<i64, CoreError> {
    let sql = "SELECT projects.team_id FROM projects JOIN teams ON teams.id = projects.team_id
               WHERE projects.id = ?1 AND projects.trashed_at IS NULL
                 AND teams.trashed_at IS NULL";
    let team = conn.query_row(sql, [project], |r| r.get(0)).optional()?;
    team.ok_or_else(|| CoreError::NotFound(format!("There is no project {project}.")))
}
