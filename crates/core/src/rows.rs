//! Small rows for lists, and what the rows go by. A row says the same as
//! `IssueView` does, only less of it.
//!
//! So five rules stand here a second time, for many issues at once: what blocks an
//! issue, who has it, who owns it, whether a question about it is open, and which of
//! its children are finished. For one issue they are in `views.rs` and `asks.rs`. To
//! ask those once for each row would be too slow. The test
//! `a_row_says_the_same_as_the_whole_issue` holds the two together.

use std::collections::{HashMap, HashSet};

use nonlinear_wire::name_key;
use rusqlite::types::FromSql;
use rusqlite::{Connection, Params, Row, named_params};

use crate::claims::{NEEDS_CHECK, ON_SHIFT, awake_until, quiet_before};
use crate::issues::{WAITING_PASS, find_issue, level_of};
use crate::next_for::KEPT_FOR;
use crate::overlaps::same_files_now;
use crate::owner_name::owner_name;
use crate::prefs::all_prefs;
use crate::proof::who_checks_each;
use crate::pulls::pulls_of;
use crate::sizes::at_once;
use crate::store::newest_event;
use crate::team_settings::who_checks_lines;
use crate::teams::{finishes, open_condition, team_id};
use crate::views::{needs_owner, owner_accepts};
use crate::{
    Basics, ClaimView, CopyKind, CoreError, CrewView, Flag, IssueRow, LabelView, Ms, ProjectView,
    RetiredView, Rows, RowsPage, StatusView, Store, TeamView, WhoChecks,
};

/// How long a finished issue stays among the current ones.
const LINGERS: Ms = 14 * 24 * 60 * 60_000;
/// As long as it is told what somebody who is retired finished.
const MONTH: Ms = 30 * 24 * 60 * 60_000;

/// Holds for the issues `i` whose numbers are in the list `:these`.
const LISTED: &str = "i.id IN (SELECT value FROM json_each(:these))";

impl Store {
    /// The rows of these issues, as they all were at one moment.
    pub fn rows(&self, which: Rows) -> Result<RowsPage, CoreError> {
        match &which {
            Rows::These(ids) => at_once(ids.len(), "issues")?,
            Rows::Finished { limit, .. } => at_once(*limit as usize, "issues")?,
            Rows::Current { .. } => {}
        }
        self.read(|conn| {
            let quiet_before = quiet_before(conn, self.now(), self.limits())?;
            let mut gone = Vec::new();
            let rows = match which {
                Rows::Current { team } => {
                    let team = team.map(|prefix| team_id(conn, &prefix)).transpose()?;
                    let open = open_condition("s.kind");
                    // The first half is for the index: an open issue has no such time.
                    let current = format!(
                        "(i.finished_at IS NULL OR i.finished_at >= :since)
                         AND ({open} OR i.finished_at >= :since)
                         AND (:team IS NULL OR i.team_id = :team)"
                    );
                    let since = self.now() - LINGERS;
                    let values = named_params! { ":since": since, ":team": team };
                    rows_where(self, conn, &current, values, quiet_before)?
                }
                Rows::These(ids) => {
                    let mut found = Vec::new();
                    for id in ids {
                        match find_issue(conn, &id) {
                            Ok(issue) => found.push(issue.id),
                            // In the trash, or nothing that an issue was ever called.
                            Err(CoreError::NotFound(_) | CoreError::Invalid(_)) => {
                                if !gone.contains(&id) {
                                    gone.push(id);
                                }
                            }
                            Err(error) => return Err(error),
                        }
                    }
                    let these = serde_json::to_string(&found)?;
                    let values = named_params! { ":these": these };
                    rows_where(self, conn, LISTED, values, quiet_before)?
                }
                Rows::Finished { before, limit } => {
                    let values = named_params! {
                        ":before": before.unwrap_or(Ms::MAX), ":limit": limit
                    };
                    // All that were finished in the same moment as the last one, too.
                    let last = "i.finished_at < :before AND i.finished_at >= (
                        SELECT min(finished_at) FROM (
                            SELECT f.finished_at FROM issues f JOIN teams ft ON ft.id = f.team_id
                            WHERE f.finished_at < :before
                              AND f.trashed_at IS NULL AND ft.trashed_at IS NULL
                            ORDER BY f.finished_at DESC LIMIT :limit))";
                    rows_where(self, conn, last, values, quiet_before)?
                }
            };
            let at = newest_event(conn)?;
            Ok(RowsPage { rows, gone, at })
        })
    }

    /// What the rows go by, and what the owner chose, as it all was at one moment.
    /// `copy` is what whoever opened the store knows of it.
    pub fn basics(&self, copy: CopyKind) -> Result<Basics, CoreError> {
        let now = self.now();
        self.read(|conn| {
            let (prefs, unread) = all_prefs(conn)?;
            Ok(Basics {
                teams: teams(conn, now)?,
                projects: projects(conn)?,
                labels: labels(conn)?,
                crew: crew(conn, awake_until(conn, now, self.limits())?)?,
                retired: retired(conn, now - MONTH)?,
                prefs,
                unread,
                owner_name: owner_name(conn)?,
                copy,
                at: newest_event(conn)?,
            })
        })
    }
}

// ---- Rows ----

/// The number of the crew member who filed the issue `i`. Nothing if the owner did. An author
/// is stored as a comment's is: `owner`, or `crew:` and the number.
const FILER: &str =
    "iif(i.created_by LIKE 'crew:%', CAST(substr(i.created_by, 6) AS INTEGER), NULL)";

/// A row on its way, with what only its flags need.
struct Made {
    /// The issue's number in the database.
    id: i64,
    row: IssueRow,
    stuck: bool,
    waiting: bool,
    flagged: bool,
    owner_accepts: bool,
}

/// The rows of the issues `i` that fit a condition, by team and then by number. The
/// trash is left out.
///
/// What hangs on them is looked up once for all of them, not once for each.
fn rows_where(
    store: &Store,
    conn: &Connection,
    condition: &str,
    values: impl Params,
    quiet_before: Ms,
) -> Result<Vec<IssueRow>, CoreError> {
    let found = numbered_where(Some(store), None, conn, condition, values, quiet_before)?;
    Ok(found.into_iter().map(|(_, row)| row).collect())
}

/// The rows of the issues with these numbers in the database, by that number.
pub(crate) fn rows_of(
    conn: &Connection,
    issues: &[i64],
    quiet_before: Ms,
) -> Result<HashMap<i64, IssueRow>, CoreError> {
    let these = serde_json::to_string(issues)?;
    let found = numbered_where(
        None,
        None,
        conn,
        LISTED,
        named_params! { ":these": these },
        quiet_before,
    )?;
    Ok(found.into_iter().collect())
}

/// The same, each with its issue's number in the database.
pub(crate) fn numbered_where(
    store: Option<&Store>,
    crew: Option<i64>,
    conn: &Connection,
    condition: &str,
    values: impl Params,
    quiet_before: Ms,
) -> Result<Vec<(i64, IssueRow)>, CoreError> {
    let child = "FROM issues c JOIN statuses cs ON cs.id = c.status_id
                 JOIN teams ct ON ct.id = c.team_id
                 WHERE c.parent_id = i.id AND c.trashed_at IS NULL AND ct.trashed_at IS NULL";
    let open_child = open_condition("cs.kind");
    let who_checks = who_checks_each();
    let first_work = crate::views::FIRST_WORK;
    let milestone = crate::milestones::SHOWN;
    let mut statement = conn.prepare(&format!(
        "SELECT i.id, t.prefix, i.number, i.title, i.status_id, s.kind, i.priority, i.type, i.area,
             i.project_id, pt.prefix || '-' || p.number, i.due_on, i.board_order, i.outside,
             i.created_at, i.updated_at, i.finished_at, i.stuck_reason IS NOT NULL,
             i.flagged_at IS NOT NULL, i.proof_level, t.proof_rules, {who_checks},
             EXISTS(SELECT 1 FROM asks WHERE issue_id = i.id AND closed_at IS NULL),
             (SELECT count(met_at) FROM done_means WHERE issue_id = i.id),
             (SELECT count(*) FROM done_means WHERE issue_id = i.id),
             (SELECT count(*) {child} AND NOT ({open_child})),
             (SELECT count(*) {child}),
             (SELECT count(*) FROM attachments WHERE issue_id = i.id AND trashed_at IS NULL),
             (SELECT count(*) FROM comments WHERE issue_id = i.id AND trashed_at IS NULL),
             coalesce(filer.name, i.created_by), person.name,
             {WAITING_PASS} IS NOT NULL, i.status_since, i.starts_on, {first_work}, {milestone},
             i.cycle_id, iif(t.estimates ->> 'scale' = 'off', NULL, i.estimate),
             kept.name, i.next_since
         FROM issues i
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         LEFT JOIN issues p ON p.id = i.parent_id AND p.trashed_at IS NULL
         LEFT JOIN teams pt ON pt.id = p.team_id AND pt.trashed_at IS NULL
         LEFT JOIN people person ON substr(i.created_by,1,7)='person:' AND person.id=substr(i.created_by,8)
         LEFT JOIN crew filer ON filer.id = {FILER}
         LEFT JOIN crew kept ON kept.id = {KEPT_FOR}
         WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL AND {condition}
         ORDER BY t.prefix, i.number"
    ))?;
    let mut found = Vec::new();
    let mut rows = statement.query(values)?;
    while let Some(row) = rows.next()? {
        found.push(made(row)?);
    }
    let these: Vec<i64> = found.iter().map(|one| one.id).collect();
    let these = serde_json::to_string(&these)?;
    let mut fields = crate::own_fields::of_rows(conn, &these)?;
    let mut labels = labels_of(conn, &these)?;
    let mut owners = owners_of(conn, &these)?;
    let (mut blockers, mut open) = blockers_of(conn, &these)?;
    let mut pulls = pulls_of(store, conn, &these, crew)?;
    let mut claims = live_claims(conn, quiet_before)?;
    let mut same_files = same_files_now(conn, crew)?;
    let finished = found.into_iter().map(|mut one| {
        let id = one.id;
        one.row.fields = fields.remove(&id);
        one.row.labels = labels.remove(&id).unwrap_or_default();
        one.row.owners = owners.remove(&id).unwrap_or_default();
        (one.row.pulls, one.row.pulls_in_all) = pulls.remove(&id).unwrap_or_default();
        one.row.claim = claims.remove(&id);
        one.row.blocked_by = blockers.remove(&id).unwrap_or_default();
        let by = open.remove(&id).unwrap_or_default();
        let with = same_files.remove(&id).unwrap_or_default();
        one.row.flags = flags(&one, by, with);
        (id, one.row)
    });
    Ok(finished.collect())
}

/// The choice that `who_checks_each` gives for a row. The table takes no other word.
pub(crate) fn chosen(word: String) -> WhoChecks {
    WhoChecks::of(&word).unwrap_or(WhoChecks::OtherKind)
}

/// What stands in the columns that `rows_where` asks for.
fn made(r: &Row) -> Result<Made, CoreError> {
    let team: String = r.get(1)?;
    let status_kind: String = r.get(5)?;
    let kind: Option<String> = r.get(7)?;
    // It takes reading the team's rules, and only matters there.
    let owner_accepts = status_kind == NEEDS_CHECK && {
        let level = level_of(
            r.get(19)?,
            &r.get::<_, String>(20)?,
            kind.as_deref(),
            r.get(31)?,
        )?;
        owner_accepts(&level, chosen(r.get(21)?), &status_kind)
    };
    let row = IssueRow {
        fields: None,
        id: format!("{team}-{}", r.get::<_, i64>(2)?),
        team,
        title: r.get(3)?,
        status: r.get(4)?,
        status_kind,
        priority: r.get(6)?,
        kind,
        area: r.get(8)?,
        project: r.get(9)?,
        milestone: r.get(35)?,
        parent: r.get(10)?,
        labels: Vec::new(),
        owners: Vec::new(),
        claim: None,
        next_for: match r.get(38)? {
            Some(crew) => Some(nonlinear_wire::NextFor {
                crew,
                since: r.get(39)?,
            }),
            None => None,
        },
        flags: Vec::new(),
        done_means: (r.get(23)?, r.get(24)?),
        children: (r.get(25)?, r.get(26)?),
        files: r.get(27)?,
        comments: r.get(28)?,
        pulls: Vec::new(),
        pulls_in_all: 0,
        due_on: r.get(11)?,
        order: r.get(12)?,
        outside: r.get(13)?,
        created_by: match r.get::<_, Option<String>>(30)? {
            Some(name) => crate::views::outside_name(&name),
            None => r.get(29)?,
        },
        created_at: r.get(14)?,
        updated_at: r.get(15)?,
        finished_at: r.get(16)?,
        status_since: r.get(32)?,
        starts_on: r.get(33)?,
        began_at: r.get(34)?,
        cycle: r.get(36)?,
        estimate: r.get(37)?,
        blocked_by: Vec::new(),
    };
    Ok(Made {
        id: r.get(0)?,
        row,
        stuck: r.get(17)?,
        flagged: r.get(18)?,
        waiting: r.get(22)?,
        owner_accepts,
    })
}

/// Why an issue needs a look, in the order of the enum. `by` blocks it, and `with`
/// touches the same files. A finished one needs no look, and has only the owner's own flag:
/// "My issues" keeps it for two weeks because of that.
fn flags(one: &Made, by: Vec<String>, with: Vec<String>) -> Vec<Flag> {
    let IssueRow {
        status_kind, claim, ..
    } = &one.row;
    if finishes(status_kind) {
        return one.flagged.then_some(Flag::Flagged).into_iter().collect();
    }
    let quiet = claim.as_ref().is_some_and(|claim| claim.running_quiet);
    let flags = [
        (one.stuck, Flag::Stuck),
        (one.waiting, Flag::WaitingOnYou),
        // Set only for one that needs a check.
        (one.owner_accepts && claim.is_none(), Flag::NeedsYourCheck),
        (needs_owner(status_kind, claim.as_ref()), Flag::NeedsOwner),
        (quiet, Flag::RunningQuiet),
        (!by.is_empty(), Flag::Blocked { by }),
        (!with.is_empty(), Flag::SameFiles { with }),
        (one.flagged, Flag::Flagged),
    ];
    let there = flags.into_iter().filter(|(there, _)| *there);
    there.map(|(_, flag)| flag).collect()
}

// ---- What hangs on several issues, by the issue's number ----
//
// `these` is a list of such numbers as JSON. It always comes first, so that only
// what belongs to them is read.

pub(crate) type Hangs<T> = HashMap<i64, Vec<T>>;

/// Puts what a query gives, an issue's number and something of it, with each issue,
/// in the order it came.
fn gather<T: FromSql>(
    conn: &Connection,
    sql: &str,
    values: impl Params,
) -> Result<Hangs<T>, CoreError> {
    let mut statement = conn.prepare(sql)?;
    let mut rows = statement.query(values)?;
    let mut found = Hangs::new();
    while let Some(row) = rows.next()? {
        found.entry(row.get(0)?).or_default().push(row.get(1)?);
    }
    Ok(found)
}

fn labels_of(conn: &Connection, these: &str) -> Result<Hangs<i64>, CoreError> {
    let sql = "SELECT il.issue_id, il.label_id FROM json_each(?1) these
               CROSS JOIN issue_labels il ON il.issue_id = these.value
               JOIN issues i ON i.id = il.issue_id
               JOIN labels l ON l.id = il.label_id
               LEFT JOIN teams t ON t.id = l.team_id
               WHERE l.trashed_at IS NULL AND t.trashed_at IS NULL
                 AND (l.team_id IS NULL OR l.team_id = i.team_id)
               ORDER BY il.label_id";
    gather(conn, sql, [these])
}

/// The owner first, then crew by name.
fn owners_of(conn: &Connection, these: &str) -> Result<Hangs<String>, CoreError> {
    let sql = "SELECT o.issue_id, coalesce(c.name, 'owner') FROM json_each(?1) these
               CROSS JOIN issue_owners o ON o.issue_id = these.value
               LEFT JOIN crew c ON c.id = o.crew_id
               ORDER BY o.crew_id IS NOT NULL, c.name_key";
    gather(conn, sql, [these])
}

/// The map needs every link. Only open blockers give the issue a flag.
fn blockers_of(
    conn: &Connection,
    these: &str,
) -> Result<(Hangs<String>, Hangs<String>), CoreError> {
    let open = open_condition("s.kind");
    let sql = format!(
        "SELECT r.to_id, t.prefix || '-' || i.number, ({open} OR r.until_pull IS NOT NULL) FROM json_each(?1) these
         CROSS JOIN relations r ON r.to_id = these.value AND r.kind = 'blocks'
         JOIN issues i ON i.id = r.from_id
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL
         ORDER BY t.prefix, i.number"
    );
    let mut statement = conn.prepare(&sql)?;
    let mut rows = statement.query([these])?;
    let (mut all, mut active) = (Hangs::new(), Hangs::new());
    while let Some(row) = rows.next()? {
        let id = row.get(0)?;
        let name: String = row.get(1)?;
        if row.get(2)? {
            active.entry(id).or_default().push(name.clone());
        }
        all.entry(id).or_default().push(name);
    }
    Ok((all, active))
}

/// Every claim that hasn't ended. There are never many: an agent holds each.
fn live_claims(conn: &Connection, quiet_before: Ms) -> Result<HashMap<i64, ClaimView>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT claims.issue_id, crew.name, claims.kind, claims.started_at, claims.last_heard,
             claims.last_moved < ?1, claims.expires_at
         FROM claims JOIN crew ON crew.id = claims.crew_id
         WHERE claims.ended_at IS NULL",
    )?;
    let claims = statement
        .query_map([quiet_before], |r| {
            let claim = ClaimView {
                crew: r.get(1)?,
                kind: r.get(2)?,
                since: r.get(3)?,
                last_heard: r.get(4)?,
                running_quiet: r.get(5)?,
                ends_at: r.get(6)?,
            };
            Ok((r.get(0)?, claim))
        })?
        .collect::<Result<_, _>>()?;
    Ok(claims)
}

// ---- Basics ----

fn teams(conn: &Connection, now: Ms) -> Result<Vec<TeamView>, CoreError> {
    let mut statement =
        conn.prepare("SELECT team_id, id, name, kind, hidden FROM statuses WHERE trashed_at IS NULL ORDER BY position, id")?;
    let mut rows = statement.query([])?;
    let mut statuses: Hangs<StatusView> = Hangs::new();
    while let Some(r) = rows.next()? {
        statuses.entry(r.get(0)?).or_default().push(StatusView {
            id: r.get(1)?,
            name: r.get(2)?,
            kind: r.get(3)?,
            hidden: r.get(4)?,
        });
    }
    let mut statement = conn.prepare(
        "SELECT id, prefix, name, proof_rules, repos, related_by_name, cycles, estimates, reviewers FROM teams
         WHERE trashed_at IS NULL ORDER BY prefix",
    )?;
    let mut who_checks = who_checks_lines(conn)?;
    let mut rows = statement.query([])?;
    let mut teams = Vec::new();
    while let Some(r) = rows.next()? {
        let id = r.get(0)?;
        teams.push(TeamView {
            id,
            prefix: r.get(1)?,
            name: r.get(2)?,
            statuses: statuses.remove(&id).unwrap_or_default(),
            proof_rules: serde_json::from_str(&r.get::<_, String>(3)?)?,
            who_checks: who_checks.remove(&id).unwrap_or_default(),
            repos: serde_json::from_str(&r.get::<_, String>(4)?)?,
            related_by_name: r.get(5)?,
            estimates: Some(serde_json::from_str(&r.get::<_, String>(7)?)?),
            reviewers: r
                .get::<_, Option<String>>(8)?
                .as_deref()
                .map(serde_json::from_str)
                .transpose()?,
            cycle_choices: if r.get::<_, Option<String>>(6)?.is_some() {
                let last = crate::cycles::last_planned(conn, id)?;
                Some(
                    conn.prepare_cached(
                        "SELECT c.id,c.number,c.end_event IS NOT NULL OR c.ends_on<?3 FROM cycles c
                     WHERE c.team_id=?1 AND (c.number<=?2 OR c.end_event IS NOT NULL)
                       AND (c.end_event IS NOT NULL
                         OR c.number<=?4+(SELECT min(number) FROM cycles WHERE team_id=?1 AND end_event IS NULL)
                         OR EXISTS(SELECT 1 FROM issues WHERE cycle_id=c.id))
                     ORDER BY c.number",
                    )?
                    .query_map(
                        (
                            id,
                            last,
                            crate::cycles::today(now)?.to_string(),
                            crate::cycles::LISTED,
                        ),
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                    )?
                    .collect::<Result<_, _>>()?,
                )
            } else {
                None
            },
            cycles: r
                .get::<_, Option<String>>(6)?
                .map(|s| serde_json::from_str(&s))
                .transpose()?,
        });
    }
    Ok(teams)
}

/// By team, then by name.
pub(crate) fn projects(conn: &Connection) -> Result<Vec<ProjectView>, CoreError> {
    let sql = "SELECT project_id, label_id FROM project_labels
               JOIN projects ON projects.id = project_id
               JOIN labels ON labels.id = label_id
               LEFT JOIN teams ON teams.id = labels.team_id
               WHERE labels.trashed_at IS NULL AND teams.trashed_at IS NULL
                 AND (labels.team_id IS NULL OR labels.team_id = projects.team_id)
               ORDER BY label_id";
    let mut labels: Hangs<i64> = gather(conn, sql, [])?;
    let mut partners: Hangs<String> = gather(
        conn,
        "SELECT m.project_id, teams.prefix FROM projects
         CROSS JOIN project_teams m ON m.project_id=projects.id
         JOIN teams ON teams.id=m.team_id
         WHERE projects.trashed_at IS NULL AND teams.trashed_at IS NULL ORDER BY teams.prefix",
        [],
    )?;
    let mut milestones: Hangs<nonlinear_wire::MilestoneName> = HashMap::new();
    let mut query = conn.prepare(
        "SELECT project_id, id, name FROM milestones WHERE trashed_at IS NULL ORDER BY project_id, position, id",
    )?;
    let mut rows = query.query([])?;
    while let Some(r) = rows.next()? {
        milestones
            .entry(r.get(0)?)
            .or_default()
            .push(nonlinear_wire::MilestoneName {
                id: r.get(1)?,
                name: r.get(2)?,
            });
    }
    let mut statement = conn.prepare(
        "SELECT projects.id, teams.prefix, projects.name, goal, color, iif(owner_leads, 'owner', lead.name), starts_on, due_on,
             health, agreement, boss.name, shown_name, state, priority, look,
             project_roles.face, project_roles.model, project_roles.tuning
         FROM projects
         JOIN teams ON teams.id = projects.team_id
         LEFT JOIN crew lead ON lead.id = lead_crew_id
         LEFT JOIN project_roles ON project_id = projects.id AND role = 'orchestrator'
         LEFT JOIN crew boss ON boss.id = project_roles.crew_id
         WHERE projects.trashed_at IS NULL AND teams.trashed_at IS NULL",
    )?;
    let mut projects: Vec<ProjectView> = statement
        .query_map([], |r| {
            let id = r.get(0)?;
            Ok(ProjectView {
                id,
                partner_teams: partners.remove(&id),
                milestones: milestones.remove(&id),
                team: r.get(1)?,
                name: r.get(2)?,
                goal: r.get(3)?,
                color: r.get(4)?,
                lead: r.get(5)?,
                starts_on: r.get(6)?,
                due_on: r.get(7)?,
                health: r.get(8)?,
                agreement: r.get(9)?,
                orchestrator: r.get(10)?,
                shown_name: r.get(11)?,
                orchestrator_face: r.get(15)?,
                orchestrator_model: r.get(16)?,
                orchestrator_tuning: r
                    .get::<_, Option<String>>(17)?
                    .as_deref()
                    .map(crate::chat_tuning::from_text)
                    .filter(|tuning| !tuning.0.is_empty()),
                state: r.get(12)?,
                priority: r.get(13)?,
                labels: labels.remove(&id).unwrap_or_default(),
                // One that this version can't read is as good as none, and nothing is lost by it.
                look: r
                    .get::<_, Option<String>>(14)?
                    .and_then(|look| serde_json::from_str(&look).ok()),
            })
        })?
        .collect::<Result<_, _>>()?;
    projects.sort_by_cached_key(|one| (one.team.clone(), name_key(&one.name), one.id));
    Ok(projects)
}

/// Those for every team first, then by team, group and name. The ones without a
/// group come before the groups.
fn labels(conn: &Connection) -> Result<Vec<LabelView>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT labels.id, teams.prefix, grp, pick_one, labels.name, color
         FROM labels LEFT JOIN teams ON teams.id = labels.team_id
         WHERE labels.trashed_at IS NULL AND teams.trashed_at IS NULL",
    )?;
    let mut labels: Vec<LabelView> = statement
        .query_map([], |r| {
            Ok(LabelView {
                id: r.get(0)?,
                team: r.get(1)?,
                group: r.get(2)?,
                pick_one: r.get(3)?,
                name: r.get(4)?,
                color: r.get(5)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    // One for every team decides for the group of that name in each team, too.
    let group = |label: &LabelView| label.group.as_deref().map(name_key);
    let for_all = labels
        .iter()
        .filter(|label| label.team.is_none() && label.pick_one);
    let one_at_most: HashSet<String> = for_all.filter_map(group).collect();
    for label in &mut labels {
        label.pick_one |= group(label).is_some_and(|group| one_at_most.contains(&group));
    }
    labels.sort_by_cached_key(|one| {
        let group = one.group.as_deref().map(name_key);
        (one.team.clone(), group, name_key(&one.name), one.id)
    });
    Ok(labels)
}

/// `now` is the time as far as it counts, see `awake_until`. Who is on shift goes by it.
pub(crate) fn crew(conn: &Connection, now: Ms) -> Result<Vec<CrewView>, CoreError> {
    let teams = |in_the_trash: &str| -> Result<Hangs<String>, CoreError> {
        let sql = format!(
            "SELECT crew_id, prefix FROM crew_teams JOIN teams ON teams.id = team_id
             WHERE trashed_at IS {in_the_trash} ORDER BY prefix"
        );
        gather(conn, &sql, [])
    };
    let (mut shown, mut in_trash) = (teams("NULL")?, teams("NOT NULL")?);
    let mut statement = conn.prepare(&format!(
        "SELECT id, name, family, portrait, strengths, account_label,
             EXISTS(SELECT 1 FROM sessions WHERE sessions.crew_id = crew.id AND {ON_SHIFT})
         FROM crew
         WHERE trashed_at IS NULL ORDER BY name_key"
    ))?;
    let crew = statement
        .query_map(named_params! { ":now": now }, |r| {
            let id = r.get(0)?;
            Ok(CrewView {
                id,
                name: r.get(1)?,
                family: r.get(2)?,
                portrait: r.get(3)?,
                strengths: r.get(4)?,
                account: r.get(5)?,
                teams: shown.remove(&id).unwrap_or_default(),
                teams_in_trash: in_trash.remove(&id).unwrap_or_default(),
                on_shift: r.get(6)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(crew)
}

/// Those who are retired, and how much each of them finished since then.
fn retired(conn: &Connection, since: Ms) -> Result<Vec<RetiredView>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, name, family, portrait, trashed_at,
             (SELECT count(DISTINCT issue_id)
                 FROM issues CROSS JOIN claims ON claims.issue_id = issues.id
                 WHERE finished_at >= ?1 AND issues.trashed_at IS NULL AND crew_id = crew.id
                     AND claims.kind = 'work' AND end_reason IN ('finished', 'merged'))
         FROM crew WHERE trashed_at IS NOT NULL ORDER BY trashed_at DESC, name_key",
    )?;
    let retired = statement
        .query_map([since], |r| {
            Ok(RetiredView {
                id: r.get(0)?,
                name: r.get(1)?,
                family: r.get(2)?,
                portrait: r.get(3)?,
                since: r.get(4)?,
                finished: r.get(5)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(retired)
}

/// The rows of the issues with these numbers in the database, in this order. One that is in
/// the trash by now is left out.
pub(crate) fn rows_in_order(
    conn: &Connection,
    issues: &[i64],
    quiet_before: Ms,
) -> Result<Vec<IssueRow>, CoreError> {
    let mut rows = rows_of(conn, issues, quiet_before)?;
    Ok(issues.iter().filter_map(|id| rows.remove(id)).collect())
}
