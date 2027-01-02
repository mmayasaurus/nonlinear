//! Filling the shapes that are read back.

use std::collections::BTreeMap;

use nonlinear_wire::{ChecksIt, SetFor, WhoChecks, is_invisible, name_key};
use rusqlite::{Connection, OptionalExtension, Row, params};
use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

use crate::asks::of_issue;
use crate::claims::NEEDS_CHECK;
use crate::claims::quiet_before;
use crate::issues::{area_key, find_issue, level_and_checker};
use crate::proof::{HAD_THE_WORK, checks_issue};
use crate::pulls::pulls_on;
use crate::teams::{finishes, open_condition, team_id};
use crate::{
    Actor, AttachmentView, ClaimView, CommentView, CoreError, Ctx, DoneMeans, FileView, GoneFile,
    Handoff, IssueView, Link, ListFilter, Ms, Store, VersionView,
};

/// As in may_work_in, for the issues that name another one. Real ties are shown to everybody:
/// an agent that isn't told what blocks its issue would begin too early.
pub(crate) const VISIBLE_TEAMS: &str = "(NOT EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?2)
    OR EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?2 AND team_id = i.team_id))";

const BRANCH_LIMIT: usize = 60;
/// The latest handoff, and up to four before it that say something.
const HANDOFFS_SHOWN: usize = 5;
/// How open issues are ordered, in a query that calls them `i`: urgent first,
/// then by priority, then oldest.
pub(crate) const BY_URGENCY: &str =
    "CASE i.priority WHEN 0 THEN 5 ELSE i.priority END, i.created_at, i.id";

pub(crate) const FIRST_WORK: &str =
    "(SELECT started_at FROM claims WHERE issue_id = i.id AND kind = 'work' ORDER BY id LIMIT 1)";

impl Store {
    pub fn view_issue(&self, id: &str) -> Result<IssueView, CoreError> {
        self.read(|conn| self.view_in(conn, id, None))
    }

    /// Looking up words for a briefing does not show the issue to the reader.
    pub fn issue_title(&self, id: &str) -> Result<String, CoreError> {
        self.read(|conn| {
            let issue = find_issue(conn, id)?;
            Ok(
                conn.query_row("SELECT title FROM issues WHERE id=?1", [issue.id], |r| {
                    r.get(0)
                })?,
            )
        })
    }

    /// The agent's view shows both the issue and every line of Done means.
    pub fn view_issue_for(&self, ctx: &Ctx, id: &str) -> Result<IssueView, CoreError> {
        self.read(|conn| self.view_in(conn, id, Some(ctx)))
    }

    fn view_in(
        &self,
        conn: &Connection,
        id: &str,
        ctx: Option<&Ctx>,
    ) -> Result<IssueView, CoreError> {
        let read = ctx
            .map(|ctx| self.read.begin(conn, ctx))
            .transpose()?
            .flatten();
        let quiet_before = quiet_before(conn, self.now(), self.limits())?;
        let issue = find_issue(conn, id)?.id;
        let view = issue_view(
            self,
            conn,
            issue,
            quiet_before,
            ctx.map_or(Actor::Owner, |ctx| ctx.actor),
        )?;
        crate::brief::Read::note(conn, read, issue, None)?;
        Ok(view)
    }

    /// The window puts a name from the history beside this answer only at the same event.
    pub fn view_issue_at(&self, id: &str) -> Result<(IssueView, Option<crate::Newest>), CoreError> {
        self.read(|conn| {
            let view = self.view_in(conn, id, None).map_err(|error| {
                // An old link can name an issue that changed teams before it went to Trash.
                if let CoreError::NotFound(message) = error {
                    if let Ok((found, false)) = crate::issues::known_issue(conn, id) {
                        return CoreError::HiddenIssue {
                            id: found.name,
                            message,
                        };
                    }
                    return CoreError::NotFound(message);
                }
                error
            })?;
            // A damaged history must leave the issue readable.
            Ok((view, crate::changes::newest(conn).ok()))
        })
    }

    /// The open issues: urgent first, then by priority, then oldest.
    pub fn list_issues(&self, ctx: &Ctx, f: ListFilter) -> Result<Vec<IssueView>, CoreError> {
        let crew = match ctx.actor {
            Actor::Crew(id) => Some(id),
            _ => None,
        };
        let is_owner = ctx.actor == Actor::Owner;
        // As when an issue is made, an area that shows as nothing is none.
        let area = area_key(f.area.as_deref())?;
        self.read(|conn| {
            let team = f.team.as_deref().map(|p| team_id(conn, p)).transpose()?;
            let view = f
                .view
                .as_deref()
                .map(|name| crate::views_saved::named(conn, ctx.actor, name))
                .transpose()?;
            let open = open_condition("s.kind");
            let mut statement = conn.prepare(&format!(
                "SELECT i.id, i.area, t.prefix FROM issues i
                 JOIN teams t ON t.id = i.team_id
                 JOIN statuses s ON s.id = i.status_id
                 WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL
                   AND {open}
                   AND (NOT ?6 OR {VISIBLE_TEAMS})
                   AND (?1 IS NULL OR i.team_id = ?1)
                   AND (NOT ?4 OR NOT EXISTS(SELECT 1 FROM claims c
                        WHERE c.issue_id = i.id AND c.ended_at IS NULL))
                   AND (NOT ?3
                        OR EXISTS(SELECT 1 FROM claims c WHERE c.issue_id = i.id
                                  AND c.ended_at IS NULL AND c.crew_id = ?2)
                        OR EXISTS(SELECT 1 FROM issue_owners o WHERE o.issue_id = i.id
                                  AND (o.crew_id = ?2 OR (?5 AND o.crew_id IS NULL))))
                 ORDER BY {BY_URGENCY}"
            ))?;
            let limit = if f.limit == 0 { usize::MAX } else { f.limit };
            let quiet_before = quiet_before(conn, self.now(), self.limits())?;
            let rows = statement.query_map(
                params![
                    team,
                    crew,
                    f.mine,
                    f.unclaimed,
                    is_owner,
                    view.is_some() || !f.fields.is_empty()
                ],
                |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, Option<String>>(1)?,
                        r.get::<_, String>(2)?,
                    ))
                },
            )?;
            let found = if let Some(view) = view {
                Some(crate::views_saved::matching(
                    conn,
                    &view,
                    self.now(),
                    quiet_before,
                    |_, _| {},
                )?)
            } else {
                None
            };
            let mut issues = Vec::new();
            let mut candidates = Vec::new();
            for row in rows {
                let (issue, at, team) = row?;
                if found.as_ref().is_some_and(|ids| !ids.contains(&issue)) {
                    continue;
                }
                if area.is_some() && at.as_deref().map(name_key) != area {
                    continue;
                }
                if !f.fields.is_empty() {
                    candidates.push((issue, team));
                    continue;
                }
                issues.push(issue_view(self, conn, issue, quiet_before, ctx.actor)?);
                if issues.len() == limit {
                    break;
                }
            }
            if !candidates.is_empty() {
                for issue in crate::own_fields::matching(conn, &candidates, &f.fields, limit)? {
                    issues.push(issue_view(self, conn, issue, quiet_before, ctx.actor)?);
                }
            }
            Ok(issues)
        })
    }

    /// How many open issues each area has, by name.
    pub fn areas(&self, team: Option<&str>) -> Result<Vec<(String, u32)>, CoreError> {
        self.read(|conn| {
            let team = team.map(|p| team_id(conn, p)).transpose()?;
            let open = open_condition("s.kind");
            let mut statement = conn.prepare(&format!(
                "SELECT i.area FROM issues i
                 JOIN teams t ON t.id = i.team_id
                 JOIN statuses s ON s.id = i.status_id
                 WHERE i.area IS NOT NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL
                   AND {open}
                   AND (?1 IS NULL OR i.team_id = ?1)
                 ORDER BY i.created_at, i.id"
            ))?;
            // Names that differ only in capitals are one area, written the way
            // it was first.
            let mut areas = BTreeMap::new();
            for area in statement.query_map([team], |r| r.get::<_, String>(0))? {
                let area = area?;
                let key = name_key(&area);
                areas.entry(key).or_insert((area, 0)).1 += 1;
            }
            Ok(areas.into_values().collect())
        })
    }
}

/// What `quiet_before` gives decides whether a claim is running but quiet.
pub(crate) fn issue_view(
    store: &Store,
    conn: &Connection,
    issue: i64,
    quiet_before: Ms,
    actor: Actor,
) -> Result<IssueView, CoreError> {
    issue_view_for(
        store,
        conn,
        issue,
        quiet_before,
        actor,
        crate::named_in::For::Page,
    )
}

pub(crate) fn issue_view_for(
    store: &Store,
    conn: &Connection,
    issue: i64,
    quiet_before: Ms,
    actor: Actor,
    names: crate::named_in::For,
) -> Result<IssueView, CoreError> {
    let crew = match actor {
        Actor::Crew(id) => Some(id),
        _ => None,
    };
    let milestone = crate::milestones::SHOWN;
    let (mut view, touches, created_by) = conn.query_row(
        &format!(
            "SELECT t.prefix, i.number, i.title, i.description, i.type, i.area, s.name, s.kind,
             i.stuck_reason, i.stuck_at, i.priority, i.estimate, i.due_on, i.project_id,
             pt.prefix || '-' || p.number, i.touches, i.outside, i.created_by, i.created_at,
             i.updated_at, i.finished_at, i.stuck_by, i.proof_level,
             EXISTS(SELECT 1 FROM imported_ids WHERE kind='status' AND ours=i.status_id),
             EXISTS(SELECT 1 FROM imported_ids WHERE kind='project' AND ours=i.project_id),
             i.status_since, i.starts_on, {FIRST_WORK},
             {milestone}, (SELECT name FROM milestones WHERE id = {milestone}),
             i.cycle_id, (SELECT number FROM cycles WHERE id = i.cycle_id), t.estimates
         FROM issues i
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         LEFT JOIN issues p ON p.id = i.parent_id AND p.trashed_at IS NULL
         LEFT JOIN teams pt ON pt.id = p.team_id AND pt.trashed_at IS NULL
         WHERE i.id = ?1"
        ),
        [issue],
        |r| {
            let team: String = r.get(0)?;
            let number: i64 = r.get(1)?;
            let estimate = r.get(11)?;
            let view = IssueView {
                id: format!("{team}-{number}"),
                team,
                title: r.get(2)?,
                description: r.get(3)?,
                kind: r.get(4)?,
                area: r.get(5)?,
                status_outside: r.get(23)?,
                project_outside: r.get(24)?,
                creator_is_person: r.get::<_, String>(17)?.starts_with("person:"),
                labels_outside: Vec::new(),
                status: r.get(6)?,
                status_kind: r.get(7)?,
                stuck: r.get(8)?,
                stuck_at: r.get(9)?,
                stuck_by: r.get(21)?,
                priority: r.get(10)?,
                estimate,
                voted: None,
                size: crate::estimates::shown(&r.get::<_, String>(32)?, estimate),
                due_on: r.get(12)?,
                project: r.get(13)?,
                milestone: match r.get(28)? {
                    Some(id) => Some(nonlinear_wire::MilestoneName {
                        id,
                        name: r.get(29)?,
                    }),
                    None => None,
                },
                parent: r.get(14)?,
                outside: r.get(16)?,
                created_at: r.get(18)?,
                updated_at: r.get(19)?,
                finished_at: r.get(20)?,
                status_since: r.get(25)?,
                starts_on: r.get(26)?,
                began_at: r.get(27)?,
                cycle: r.get(30)?,
                cycle_number: r.get(31)?,
                labels: Vec::new(),
                claim: None,
                next_for: None,
                needs_owner: false,
                owners: Vec::new(),
                blocked_by: Vec::new(),
                done_means: Vec::new(),
                attachments: Vec::new(),
                touches: Vec::new(),
                proof_level: String::new(),
                own_proof_level: r.get(22)?,
                owner_accepts: false,
                who_checks: ChecksIt {
                    who: WhoChecks::OtherKind,
                    from: SetFor::Team,
                    set_for: String::new(),
                },
                waiting_check_by: None,
                fields: None,
                reactions: None,
                comments: Vec::new(),
                handoffs: Vec::new(),
                asks: Vec::new(),
                waiting: false,
                branch_name: String::new(),
                links: Vec::new(),
                named_in: Vec::new(),
                named_in_total: 0,
                related_by_name: 0,
                pulls: Vec::new(),
                created_by: String::new(),
                described_by: None,
            };
            let (touches, created_by): (String, String) = (r.get(15)?, r.get(17)?);
            Ok((view, touches, created_by))
        },
    )?;
    view.touches = serde_json::from_str(&touches)?;
    view.voted = crate::votes::voted(conn, issue)?;
    let another = |by: Option<String>| {
        let another = by.filter(|by| *by != created_by);
        another.map(|by| shown(conn, by)).transpose()
    };
    view.described_by = another(who_described(conn, issue)?)?;
    view.done_means = done_means(conn, issue)?;
    for line in &mut view.done_means {
        line.written_by = another(line.written_by.take())?;
    }
    view.created_by = shown(conn, created_by)?;
    view.stuck_by = view.stuck_by.take().map(|by| shown(conn, by)).transpose()?;
    let (level, checker) = level_and_checker(conn, issue)?;
    view.proof_level = level;
    view.waiting_check_by = checker.map(|by| shown(conn, by)).transpose()?;
    view.who_checks = checks_issue(conn, issue)?;
    view.owner_accepts = owner_accepts(&view.proof_level, view.who_checks.who, &view.status_kind);
    view.branch_name = branch_name(&view.id, &view.title);
    (view.labels, view.labels_outside) = labels(conn, issue)?;
    view.claim = live_claim(conn, issue, quiet_before)?;
    view.needs_owner = needs_owner(&view.status_kind, view.claim.as_ref());
    view.handoffs = handoffs(conn, issue)?;
    view.owners = owners(conn, issue)?;
    view.blocked_by = blockers(conn, issue)?;
    view.links = links(conn, issue)?;
    (view.named_in, view.named_in_total, view.related_by_name) =
        crate::named_in::read(conn, issue, crew, names)?;
    view.pulls = pulls_on(store, conn, issue, crew)?;
    view.fields = crate::own_fields::filled(conn, issue)?;
    view.reactions = crate::reactions::on(conn, issue)?;
    view.comments = comments(conn, issue)?;
    view.attachments = attachments(conn, issue)?;
    (view.asks, view.waiting) = of_issue(conn, issue)?;
    view.next_for = crate::next_for::of(conn, issue)?.map(|(_, kept)| kept);
    Ok(view)
}

/// Whether nobody but the owner can accept the work, by the level that applies and
/// by who checks an agent's work there. Where only the owner does, work that
/// checks alone can pass is only the owner's once it waits for someone to look.
pub(crate) fn owner_accepts(level: &str, who: WhoChecks, status_kind: &str) -> bool {
    let owner = who == WhoChecks::Owner;
    level == "owner" || (owner && (level != "checks" || status_kind == NEEDS_CHECK))
}

/// Whether an issue is in review and nobody has it.
pub(crate) fn needs_owner(status_kind: &str, claim: Option<&ClaimView>) -> bool {
    status_kind == "review" && claim.is_none()
}

/// Even a name like "owner" is a quote from outside, everywhere it is read.
pub(crate) fn outside_name(name: &str) -> String {
    let line = crate::search::one_line(&crate::brief::shown_safely(name));
    format!("{line:?} (from outside)")
}

/// An author as a person reads it: the crew member's name of today.
pub(crate) fn shown(conn: &Connection, author: String) -> Result<String, CoreError> {
    if let Some(id) = author.strip_prefix("person:") {
        let name: String = conn
            .prepare_cached("SELECT name FROM people WHERE id=?1")?
            .query_row([id], |r| r.get(0))?;
        return Ok(outside_name(&name));
    }
    let Some(id) = author.strip_prefix("crew:") else {
        return Ok(author);
    };
    let name = conn
        .query_row("SELECT name FROM crew WHERE id = ?1", [id], |r| r.get(0))
        .optional()?;
    Ok(name.unwrap_or(author))
}

fn labels(conn: &Connection, issue: i64) -> Result<(Vec<String>, Vec<bool>), CoreError> {
    let mut statement = conn.prepare(
        "SELECT CASE WHEN l.grp IS NULL THEN l.name ELSE l.grp || ' › ' || l.name END,
          EXISTS(SELECT 1 FROM imported_ids WHERE kind='label' AND ours=l.id)
         FROM issue_labels il
         JOIN issues i ON i.id = il.issue_id
         JOIN labels l ON l.id = il.label_id
         LEFT JOIN teams t ON t.id = l.team_id
         WHERE il.issue_id = ?1 AND l.trashed_at IS NULL AND t.trashed_at IS NULL
           AND (l.team_id IS NULL OR l.team_id = i.team_id)",
    )?;
    let mut labels: Vec<(String, bool)> = statement
        .query_map([issue], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    labels.sort_by_cached_key(|label| name_key(&label.0));
    Ok(labels.into_iter().unzip())
}

fn live_claim(
    conn: &Connection,
    issue: i64,
    quiet_before: Ms,
) -> Result<Option<ClaimView>, CoreError> {
    Ok(conn
        .query_row(
            "SELECT crew.name, claims.kind, claims.started_at, claims.last_heard,
                 claims.last_moved < ?2, claims.expires_at
             FROM claims JOIN crew ON crew.id = claims.crew_id
             WHERE claims.issue_id = ?1 AND claims.ended_at IS NULL",
            [issue, quiet_before],
            |r| {
                Ok(ClaimView {
                    crew: r.get(0)?,
                    kind: r.get(1)?,
                    since: r.get(2)?,
                    last_heard: r.get(3)?,
                    running_quiet: r.get(4)?,
                    ends_at: r.get(5)?,
                })
            },
        )
        .optional()?)
}

pub(crate) fn handoffs(conn: &Connection, issue: i64) -> Result<Vec<Handoff>, CoreError> {
    // By the order they were saved in, whatever the clock said.
    let mut statement = conn.prepare(
        "SELECT handoffs.tried, handoffs.works, handoffs.next, handoffs.branch,
             handoffs.automatic, handoffs.at, handoffs.author, claims.last_heard, handoffs.id,
             handoffs.reason
         FROM handoffs LEFT JOIN claims ON claims.id = handoffs.claim_id
         WHERE handoffs.issue_id = ?1
         ORDER BY handoffs.id DESC",
    )?;
    // The latest, then more that say something. Read one at a time, so that no
    // more are read than are wanted.
    let mut found: Vec<(i64, Handoff)> = Vec::new();
    for row in statement.query_map([issue], handoff_row)? {
        let (id, handoff) = row?;
        if found.is_empty() || handoff.says_something() {
            found.push((id, handoff));
        }
        if found.len() == HANDOFFS_SHOWN {
            break;
        }
    }
    // The last place is kept for the latest the worker wrote by hand.
    if found.len() == HANDOFFS_SHOWN {
        let workers = conn
            .query_row(
                &format!(
                    "SELECT handoffs.tried, handoffs.works, handoffs.next, handoffs.branch,
                         handoffs.automatic, handoffs.at, handoffs.author, claims.last_heard,
                         handoffs.id, handoffs.reason
                     FROM handoffs LEFT JOIN claims ON claims.id = handoffs.claim_id
                     JOIN crew ON handoffs.author = 'crew:' || crew.id
                     WHERE handoffs.issue_id = ?1 AND NOT handoffs.automatic
                         AND claims.kind IS NOT 'check' AND {HAD_THE_WORK}
                     ORDER BY handoffs.id DESC LIMIT 1"
                ),
                [issue],
                handoff_row,
            )
            .optional()?;
        if let Some(workers) = workers
            && found.iter().all(|(id, _)| *id != workers.0)
        {
            found[HANDOFFS_SHOWN - 1] = workers;
        }
    }
    let mut found: Vec<Handoff> = found.into_iter().map(|(_, handoff)| handoff).collect();
    for handoff in &mut found {
        handoff.by = shown(conn, std::mem::take(&mut handoff.by))?;
    }
    Ok(found)
}

/// A handoff and its number, its author still as it is stored.
fn handoff_row(r: &Row) -> rusqlite::Result<(i64, Handoff)> {
    let handoff = Handoff {
        tried: r.get(0)?,
        works: r.get(1)?,
        next: r.get(2)?,
        branch: r.get(3)?,
        automatic: r.get(4)?,
        at: r.get(5)?,
        by: r.get(6)?,
        last_heard: r.get(7)?,
        reason: r.get(9)?,
    };
    Ok((r.get(8)?, handoff))
}

/// A text that stands on an issue, by where it comes from. Not a comment: each of those
/// says for itself whether somebody outside wrote it.
#[derive(Clone, Copy)]
pub(crate) enum Text {
    /// What the issue itself says, from its title to its lines.
    Own,
    /// The name of a branch, which is made from the title.
    Branch,
    /// What was written about the work on the issue.
    Note,
}

impl Text {
    /// Whether it counts as written by somebody outside, on an issue that was or
    /// wasn't. Whoever shows any of these goes by this.
    pub(crate) fn is_outside(self, issue_is_outside: bool) -> bool {
        match self {
            Text::Own | Text::Branch => issue_is_outside,
            Text::Note => false,
        }
    }
}

/// SQL that holds if the name of a file counts as written by somebody outside: they added
/// it, or it is on an issue of theirs, where it may have come along. `table` is what
/// `attachments` is called there.
pub(crate) fn file_is_outside(table: &str) -> String {
    format!(
        "({table}.outside OR EXISTS(
             SELECT 1 FROM issues theirs WHERE theirs.id = {table}.issue_id AND theirs.outside))"
    )
}

/// The owner first, then crew by name.
fn owners(conn: &Connection, issue: i64) -> Result<Vec<String>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT COALESCE(c.name, 'owner') FROM issue_owners o
         LEFT JOIN crew c ON c.id = o.crew_id
         WHERE o.issue_id = ?1
         ORDER BY o.crew_id IS NOT NULL, c.name_key",
    )?;
    let owners = statement
        .query_map([issue], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(owners)
}

/// The open issues that block this one.
pub(crate) fn blockers(conn: &Connection, issue: i64) -> Result<Vec<String>, CoreError> {
    let open = open_condition("s.kind");
    let mut statement = conn.prepare(&format!(
        "SELECT t.prefix || '-' || i.number FROM relations r
         JOIN issues i ON i.id = r.from_id
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         WHERE r.to_id = ?1 AND r.kind = 'blocks'
           AND i.trashed_at IS NULL AND t.trashed_at IS NULL
           AND ({open} OR r.until_pull IS NOT NULL)
         ORDER BY t.prefix, i.number"
    ))?;
    let blockers = statement
        .query_map([issue], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(blockers)
}

/// Every issue tied to this one that isn't in the trash: its parent and
/// children, what blocks it and what it blocks, the related ones and the
/// duplicates.
fn links(conn: &Connection, issue: i64) -> Result<Vec<Link>, CoreError> {
    let mut statement = conn.prepare(
        "WITH ties(place, kind, other) AS (
             SELECT 0, 'parent', parent_id FROM issues WHERE id = ?1
             UNION ALL SELECT 1, 'child', id FROM issues WHERE parent_id = ?1
             UNION ALL SELECT 2, 'blocked_by', from_id FROM relations
                 WHERE to_id = ?1 AND kind = 'blocks'
             UNION ALL SELECT 3, 'blocks', to_id FROM relations
                 WHERE from_id = ?1 AND kind = 'blocks'
             UNION ALL SELECT 4, 'related', to_id FROM relations
                 WHERE from_id = ?1 AND kind = 'related'
             UNION ALL SELECT 4, 'related', from_id FROM relations
                 WHERE to_id = ?1 AND kind = 'related'
             UNION ALL SELECT 5, 'duplicate_of', to_id FROM relations
                 WHERE from_id = ?1 AND kind = 'duplicate'
             UNION ALL SELECT 6, 'duplicated_by', from_id FROM relations
                 WHERE to_id = ?1 AND kind = 'duplicate')
         SELECT ties.kind, t.prefix || '-' || i.number, i.title, s.name, s.kind, i.outside,
         EXISTS(SELECT 1 FROM imported_ids WHERE kind='status' AND ours=s.id)
         FROM ties
         JOIN issues i ON i.id = ties.other
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL
         ORDER BY ties.place, t.prefix, i.number",
    )?;
    let links = statement
        .query_map([issue], |r| {
            Ok(Link {
                kind: r.get(0)?,
                issue: r.get(1)?,
                title: r.get(2)?,
                status: r.get(3)?,
                status_kind: r.get(4)?,
                status_outside: r.get(6)?,
                open: !finishes(&r.get::<_, String>(4)?),
                outside: r.get(5)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(links)
}

fn attachments(conn: &Connection, issue: i64) -> Result<Vec<FileView>, CoreError> {
    files_where(conn, "a.issue_id = ?1", issue)
}

/// The attached files that fit a condition with one number, apart from those in the trash.
pub(crate) fn files_where(
    conn: &Connection,
    condition: &str,
    number: i64,
) -> Result<Vec<FileView>, CoreError> {
    // The authors' names come along, matched as `shown` does it, so that a
    // long history isn't a query for each version.
    let mut statement = conn.prepare(&format!(
        "SELECT a.id, a.name, v.version, v.sha, v.size, coalesce(c.name, v.author), v.at, {}, p.name
         FROM attachments a
         JOIN attachment_versions v ON v.attachment_id = a.id
         LEFT JOIN people p ON substr(v.author,1,7)='person:' AND p.id=substr(v.author,8)
         LEFT JOIN crew c ON substr(v.author, 1, 5) = 'crew:' AND c.id = substr(v.author, 6)
         WHERE {condition} AND a.trashed_at IS NULL
         ORDER BY a.id, v.version DESC",
        file_is_outside("a")
    ))?;
    let mut rows = statement.query([number])?;
    let mut files: Vec<FileView> = Vec::new();
    while let Some(row) = rows.next()? {
        let id = row.get(0)?;
        let person: Option<String> = row.get(8)?;
        let version = VersionView {
            author_is_person: person.is_some(),
            version: row.get(2)?,
            sha: row.get(3)?,
            size: row.get::<_, i64>(4)?.unsigned_abs(),
            author: match person {
                Some(name) => outside_name(&name),
                None => row.get(5)?,
            },
            at: row.get(6)?,
        };
        match files.last_mut().filter(|file| file.id == id) {
            Some(file) => file.versions.push(version),
            None => files.push(FileView {
                id,
                name: row.get(1)?,
                outside: row.get(7)?,
                versions: vec![version],
            }),
        }
    }
    Ok(files)
}

/// Who changed the description to what it is now, if anybody has. Whoever takes a change back
/// only brings an older text back, so then it is whoever had written that.
pub(crate) fn who_described(conn: &Connection, issue: i64) -> Result<Option<String>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT actor, undoes FROM events
         WHERE issue_id = ?1 AND kind = 'issue.description' AND id < ?2
         ORDER BY id DESC LIMIT 1",
    )?;
    let mut before = i64::MAX;
    loop {
        let last = statement
            .query_row([issue, before], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        match last {
            // A step has the number of its first event.
            Some((_, Some(taken_back))) => before = taken_back,
            Some((actor, None)) => return Ok(Some(actor)),
            None => return Ok(None),
        }
    }
}

/// Whoever first gave a line the words that it has, or nothing if it had them when the issue
/// was filed. Ticking it, moving it or bringing those words back makes nobody their author.
const WHO_WROTE_A_LINE: &str = "
    coalesce((SELECT CASE WHEN EXISTS(SELECT 1 FROM json_each(events.before, '$.fields.done_means') was
                 WHERE was.value ->> 'id' = done_means.id
                   AND was.value ->> 'text' = done_means.text)
             THEN NULL ELSE events.actor END
     FROM events WHERE events.issue_id = done_means.issue_id AND events.kind = 'issue.done_means'
       AND EXISTS(SELECT 1 FROM (SELECT value FROM json_each(events.before, '$.fields.done_means')
                     UNION ALL SELECT value FROM json_each(events.after, '$.fields.done_means'))
                 WHERE value ->> 'id' = done_means.id AND value ->> 'text' = done_means.text)
     ORDER BY events.id LIMIT 1),
    -- The owner ticked an agent’s note. That makes it a requirement, and the words stay the agent’s.
    (SELECT events.after ->> 'by' FROM events WHERE events.issue_id = done_means.issue_id
         AND events.kind = 'note.line' AND events.after ->> 'line' = done_means.id))";

/// What an issue is found by apart from its title, one text after the other as search has
/// them, each with whoever wrote it as it is now.
pub(crate) struct Writings {
    pub parts: Vec<(String, String)>,
    pub lines: Vec<i64>,
}

pub(crate) fn writings(conn: &Connection, issue: i64) -> Result<Writings, CoreError> {
    let (description, filed_by): (String, String) = conn.query_row(
        "SELECT description, created_by FROM issues WHERE id = ?1",
        [issue],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let described_by = who_described(conn, issue)?.unwrap_or_else(|| filed_by.clone());
    let mut writings = vec![(description, described_by)];
    let mut lines = Vec::new();
    let mut statement = conn.prepare(&format!(
        "SELECT text, ifnull({WHO_WROTE_A_LINE}, ?2), id
         FROM done_means WHERE issue_id = ?1 ORDER BY position, id"
    ))?;
    let mut rows = statement.query(params![issue, filed_by])?;
    while let Some(row) = rows.next()? {
        writings.push((row.get(0)?, row.get(1)?));
        lines.push(row.get(2)?);
    }
    writings.extend(crate::own_fields::search_words(conn, issue)?);
    Ok(Writings {
        parts: writings,
        lines,
    })
}

fn done_means(conn: &Connection, issue: i64) -> Result<Vec<DoneMeans>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT done_means.text, done_means.met_at, done_means.proof, done_means.author,
             attachments.id, attachments.name, done_means.attachment_version,
             (SELECT max(version) FROM attachment_versions
                 WHERE attachment_id = attachments.id),
             {}, done_means.id, gone.id, gone.emptied_at IS NOT NULL, {WHO_WROTE_A_LINE}
         FROM done_means
         LEFT JOIN attachments
           ON attachments.id = done_means.attachment_id AND attachments.trashed_at IS NULL
         LEFT JOIN attachments gone
           ON gone.id = done_means.attachment_id AND gone.trashed_at IS NOT NULL
         WHERE done_means.issue_id = ?1
         ORDER BY done_means.position, done_means.id",
        file_is_outside("attachments")
    ))?;
    let mut lines: Vec<DoneMeans> = statement
        .query_map([issue], |r| {
            Ok(DoneMeans {
                id: r.get(9)?,
                text: r.get(0)?,
                met_at: r.get(1)?,
                proof: r.get(2)?,
                by: r.get(3)?,
                attachment: attached(r, 4)?,
                gone_file: gone_file(r, 10)?,
                written_by: r.get(12)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    for line in &mut lines {
        line.by = line.by.take().map(|by| shown(conn, by)).transpose()?;
    }
    Ok(lines)
}

/// The file in the five columns from `at`, its id, name, the version meant, its newest
/// and whether its name is from outside, if there is one.
pub(crate) fn attached(row: &Row, at: usize) -> rusqlite::Result<Option<AttachmentView>> {
    row.get::<_, Option<i64>>(at)?
        .map(|id| {
            Ok(AttachmentView {
                id,
                name: row.get(at + 1)?,
                version: row.get(at + 2)?,
                newest: row.get(at + 3)?,
                outside: row.get(at + 4)?,
            })
        })
        .transpose()
}

/// The file in the two columns from `at`, its number and whether it was removed for good, if
/// there is one that can't be looked at any more.
fn gone_file(row: &Row, at: usize) -> rusqlite::Result<Option<GoneFile>> {
    let id: Option<i64> = row.get(at)?;
    id.map(|id| {
        Ok(GoneFile {
            id,
            removed: row.get(at + 1)?,
        })
    })
    .transpose()
}

fn comments(conn: &Connection, issue: i64) -> Result<Vec<CommentView>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT comments.author, comments.kind, comments.body, comments.outside, comments.at,
             attachments.id, attachments.name, comments.attachment_version,
             (SELECT max(version) FROM attachment_versions
                 WHERE attachment_id = attachments.id),
             {}, comments.id, gone.id, gone.emptied_at IS NOT NULL, comments.check_mark,
             comments.edited_at
         FROM comments
         LEFT JOIN attachments
           ON attachments.id = comments.attachment_id AND attachments.trashed_at IS NULL
         LEFT JOIN attachments gone
           ON gone.id = comments.attachment_id AND gone.trashed_at IS NOT NULL
         WHERE comments.issue_id = ?1 AND comments.trashed_at IS NULL
         ORDER BY comments.at, comments.id",
        file_is_outside("attachments")
    ))?;
    let mut comments: Vec<CommentView> = statement
        .query_map([issue], |r| {
            let author: String = r.get(0)?;
            Ok(CommentView {
                author_is_person: author.starts_with("person:"),
                id: r.get(10)?,
                check_mark: r.get(13)?,
                author,
                kind: r.get(1)?,
                body: r.get(2)?,
                outside: r.get(3)?,
                at: r.get(4)?,
                edited_at: r.get(14)?,
                attachment: attached(r, 5)?,
                gone_file: gone_file(r, 11)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    for comment in &mut comments {
        comment.author = shown(conn, std::mem::take(&mut comment.author))?;
    }
    Ok(comments)
}

/// The ID and title as a branch name: lowercase words without accents, joined
/// by `-`, cut between words to 60 characters.
pub(crate) fn branch_name(id: &str, title: &str) -> String {
    let words = |text: &str| -> Vec<String> {
        let mut letter = ' ';
        let plain: String = text
            .to_lowercase()
            .chars()
            // Left out before anything else, so that they never split a word.
            .filter(|c| !is_invisible(*c))
            .nfd()
            .filter(|&c| {
                if !is_combining_mark(c) {
                    letter = c;
                }
                // An accent comes off a plain Latin letter. In other scripts it
                // is part of the letter.
                let accent = matches!(c, '\u{300}'..='\u{36f}') && letter.is_ascii_alphabetic();
                let enclosing = matches!(c, '\u{20d0}'..='\u{20ff}');
                !accent && !enclosing && !matches!(c, '\'' | '’' | '‘')
            })
            // Puts back together what was taken apart and kept.
            .nfc()
            .collect();
        plain
            .split(|c: char| !c.is_alphanumeric() && !is_combining_mark(c))
            // A mark with no letter under it, as after an emoji, is no word.
            .map(|word| word.trim_start_matches(is_combining_mark))
            .filter(|word| !word.is_empty())
            .map(Into::into)
            .collect()
    };
    let mut name = words(id).join("-");
    for (position, word) in words(title).iter().enumerate() {
        let room = BRANCH_LIMIT.saturating_sub(name.chars().count() + 1);
        if word.chars().count() <= room {
            name.push('-');
            name.push_str(word);
            continue;
        }
        // A first word too long to fit is cut, or the title would be lost.
        if position == 0 && room > 0 {
            name.push('-');
            name.extend(word.chars().take(room));
        }
        break;
    }
    name
}
