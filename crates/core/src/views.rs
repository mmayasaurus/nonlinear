//! The shapes that are read back, and the code that fills them.

use std::collections::BTreeMap;

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

use crate::asks::of_issue;
use crate::claims::quiet_before;
use crate::crew::{is_invisible, name_key};
use crate::issues::{find_issue, proof_level};
use crate::proof::HAD_THE_WORK;
use crate::teams::{finishes, open_condition, team_id};
use crate::{Actor, AskView, CoreError, Ctx, Ms, Store};

const BRANCH_LIMIT: usize = 60;
/// The latest handoff, and up to four before it that say something.
const HANDOFFS_SHOWN: usize = 5;
/// How open issues are ordered, in a query that calls them `i`: urgent first,
/// then by priority, then oldest.
pub(crate) const BY_URGENCY: &str =
    "CASE i.priority WHEN 0 THEN 5 ELSE i.priority END, i.created_at, i.id";

/// Everything about one issue.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IssueView {
    /// Such as `ABC-12`.
    pub id: String,
    /// The team's prefix.
    pub team: String,
    pub title: String,
    pub description: String,
    #[serde(rename = "type")]
    pub kind: Option<String>,
    pub area: Option<String>,
    pub status: String,
    pub status_kind: String,
    /// Why it is stuck.
    pub stuck: Option<String>,
    pub stuck_at: Option<Ms>,
    /// Who said why.
    pub stuck_by: Option<String>,
    pub priority: u8,
    pub estimate: Option<f64>,
    pub due_on: Option<String>,
    pub project: Option<i64>,
    /// The parent issue's ID.
    pub parent: Option<String>,
    pub labels: Vec<String>,
    pub claim: Option<ClaimView>,
    /// It is in review and nobody has it.
    pub needs_owner: bool,
    pub owners: Vec<String>,
    /// The open issues that block this one.
    pub blocked_by: Vec<String>,
    pub done_means: Vec<DoneMeans>,
    /// Oldest first, leaving out the trash.
    pub attachments: Vec<FileView>,
    pub touches: Vec<String>,
    /// The level that applies: `checks`, `agent` or `owner`.
    pub proof_level: String,
    pub outside: bool,
    pub comments: Vec<CommentView>,
    /// The one saved last, then up to four before it that say something, the
    /// newest first.
    pub handoffs: Vec<Handoff>,
    /// Every question asked about it, answered or not, oldest first.
    pub asks: Vec<AskView>,
    /// One of them is open.
    pub waiting: bool,
    pub branch_name: String,
    /// Every other issue this one is tied to, finished ones too.
    pub links: Vec<Link>,
    pub created_by: String,
    pub created_at: Ms,
    pub updated_at: Ms,
    pub finished_at: Option<Ms>,
}

/// Another issue that this one is tied to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Link {
    /// `parent`, `child`, `blocked_by`, `blocks`, `related`, `duplicate_of` or
    /// `duplicated_by`.
    pub kind: String,
    /// The other issue's ID.
    pub issue: String,
    pub title: String,
    pub status: String,
    pub open: bool,
    pub outside: bool,
}

/// Who has an issue at the moment.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ClaimView {
    pub crew: String,
    pub kind: String,
    pub since: Ms,
    pub last_heard: Ms,
    /// Its program may be running, but nothing else has moved for a long time.
    pub running_quiet: bool,
}

/// Another issue that touches some of the same files.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Overlap {
    pub issue: String,
    pub files: Vec<String>,
}

/// What the last one on an issue left for the next.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Handoff {
    pub tried: String,
    pub works: String,
    pub next: String,
    pub branch: Option<String>,
    pub automatic: bool,
    pub at: Ms,
    /// Who left it. An automatic one is the agent's whose claim ended.
    pub by: String,
    /// When whoever had the claim was last heard from, if it came with one.
    pub last_heard: Option<Ms>,
}

/// One line of what "done" means for an issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DoneMeans {
    pub text: String,
    pub met_at: Option<Ms>,
    pub proof: Option<String>,
    /// Who proved it.
    pub by: Option<String>,
    /// The file that proves it, unless that is in the trash.
    pub attachment: Option<AttachmentView>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CommentView {
    pub author: String,
    pub kind: String,
    pub body: String,
    /// Written by someone other than the owner or the crew.
    pub outside: bool,
    pub at: Ms,
    /// The file that came with it, unless that is in the trash.
    pub attachment: Option<AttachmentView>,
}

/// A file as what mentions it shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AttachmentView {
    pub id: i64,
    pub name: String,
    /// The version that was meant.
    pub version: u32,
    /// The attachment's newest version by now.
    pub newest: u32,
}

/// An attachment of an issue, with everything it has held.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FileView {
    pub id: i64,
    pub name: String,
    /// Newest first.
    pub versions: Vec<VersionView>,
}

/// One version of an attachment.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VersionView {
    pub version: u32,
    /// What `blob_path` takes.
    pub sha: String,
    pub size: u64,
    pub author: String,
    pub at: Ms,
}

/// Which open issues to list.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ListFilter {
    /// A team's prefix.
    pub team: Option<String>,
    pub area: Option<String>,
    /// Only those the caller has claimed or owns.
    pub mine: bool,
    pub unclaimed: bool,
    /// 0 means no limit.
    pub limit: usize,
}

impl Store {
    pub fn view_issue(&self, id: &str) -> Result<IssueView, CoreError> {
        self.read(|conn| {
            let quiet_before = quiet_before(conn, self.now(), self.limits())?;
            issue_view(conn, find_issue(conn, id)?.id, quiet_before)
        })
    }

    /// The open issues: urgent first, then by priority, then oldest.
    pub fn list_issues(&self, ctx: &Ctx, f: ListFilter) -> Result<Vec<IssueView>, CoreError> {
        let crew = match ctx.actor {
            Actor::Crew(id) => Some(id),
            _ => None,
        };
        let is_owner = ctx.actor == Actor::Owner;
        self.read(|conn| {
            let team = f.team.as_deref().map(|p| team_id(conn, p)).transpose()?;
            let open = open_condition("s.kind");
            let mut statement = conn.prepare(&format!(
                "SELECT i.id, i.area FROM issues i
                 JOIN teams t ON t.id = i.team_id
                 JOIN statuses s ON s.id = i.status_id
                 WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL
                   AND {open}
                   AND (?1 IS NULL OR i.team_id = ?1)
                   AND (NOT ?2 OR NOT EXISTS(SELECT 1 FROM claims c
                        WHERE c.issue_id = i.id AND c.ended_at IS NULL))
                   AND (NOT ?3
                        OR EXISTS(SELECT 1 FROM claims c WHERE c.issue_id = i.id
                                  AND c.ended_at IS NULL AND c.crew_id = ?4)
                        OR EXISTS(SELECT 1 FROM issue_owners o WHERE o.issue_id = i.id
                                  AND (o.crew_id = ?4 OR (?5 AND o.crew_id IS NULL))))
                 ORDER BY {BY_URGENCY}"
            ))?;
            // As when an issue is made, an area that shows as nothing is none.
            let area = f.area.as_deref().map(name_key).filter(|a| !a.is_empty());
            let limit = if f.limit == 0 { usize::MAX } else { f.limit };
            let quiet_before = quiet_before(conn, self.now(), self.limits())?;
            let rows = statement
                .query_map(params![team, f.unclaimed, f.mine, crew, is_owner], |r| {
                    Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?))
                })?;
            // Read one at a time, so that no more are read than are wanted.
            let mut issues = Vec::new();
            for row in rows {
                let (issue, at) = row?;
                if area.is_some() && at.as_deref().map(name_key) != area {
                    continue;
                }
                issues.push(issue_view(conn, issue, quiet_before)?);
                if issues.len() == limit {
                    break;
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
    conn: &Connection,
    issue: i64,
    quiet_before: Ms,
) -> Result<IssueView, CoreError> {
    let (mut view, touches, created_by) = conn.query_row(
        "SELECT t.prefix, i.number, i.title, i.description, i.type, i.area, s.name, s.kind,
             i.stuck_reason, i.stuck_at, i.priority, i.estimate, i.due_on, i.project_id,
             pt.prefix || '-' || p.number, i.touches, i.outside, i.created_by, i.created_at,
             i.updated_at, i.finished_at, i.stuck_by
         FROM issues i
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         LEFT JOIN issues p ON p.id = i.parent_id
         LEFT JOIN teams pt ON pt.id = p.team_id
         WHERE i.id = ?1",
        [issue],
        |r| {
            let team: String = r.get(0)?;
            let number: i64 = r.get(1)?;
            let view = IssueView {
                id: format!("{team}-{number}"),
                team,
                title: r.get(2)?,
                description: r.get(3)?,
                kind: r.get(4)?,
                area: r.get(5)?,
                status: r.get(6)?,
                status_kind: r.get(7)?,
                stuck: r.get(8)?,
                stuck_at: r.get(9)?,
                stuck_by: r.get(21)?,
                priority: r.get(10)?,
                estimate: r.get(11)?,
                due_on: r.get(12)?,
                project: r.get(13)?,
                parent: r.get(14)?,
                outside: r.get(16)?,
                created_at: r.get(18)?,
                updated_at: r.get(19)?,
                finished_at: r.get(20)?,
                labels: Vec::new(),
                claim: None,
                needs_owner: false,
                owners: Vec::new(),
                blocked_by: Vec::new(),
                done_means: Vec::new(),
                attachments: Vec::new(),
                touches: Vec::new(),
                proof_level: String::new(),
                comments: Vec::new(),
                handoffs: Vec::new(),
                asks: Vec::new(),
                waiting: false,
                branch_name: String::new(),
                links: Vec::new(),
                created_by: String::new(),
            };
            Ok((view, r.get::<_, String>(15)?, r.get::<_, String>(17)?))
        },
    )?;
    view.touches = serde_json::from_str(&touches)?;
    view.created_by = shown(conn, created_by)?;
    view.stuck_by = view.stuck_by.take().map(|by| shown(conn, by)).transpose()?;
    view.proof_level = proof_level(conn, issue)?;
    view.branch_name = branch_name(&view.id, &view.title);
    view.labels = labels(conn, issue)?;
    view.claim = live_claim(conn, issue, quiet_before)?;
    view.needs_owner = view.status_kind == "review" && view.claim.is_none();
    view.handoffs = handoffs(conn, issue)?;
    view.owners = owners(conn, issue)?;
    view.blocked_by = blockers(conn, issue)?;
    view.links = links(conn, issue)?;
    view.done_means = done_means(conn, issue)?;
    view.comments = comments(conn, issue)?;
    view.attachments = attachments(conn, issue)?;
    (view.asks, view.waiting) = of_issue(conn, issue)?;
    Ok(view)
}

/// An author as a person reads it: the crew member's name of today.
pub(crate) fn shown(conn: &Connection, author: String) -> Result<String, CoreError> {
    let Some(id) = author.strip_prefix("crew:") else {
        return Ok(author);
    };
    let name = conn
        .query_row("SELECT name FROM crew WHERE id = ?1", [id], |r| r.get(0))
        .optional()?;
    Ok(name.unwrap_or(author))
}

fn labels(conn: &Connection, issue: i64) -> Result<Vec<String>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT CASE WHEN l.grp IS NULL THEN l.name ELSE l.grp || ' › ' || l.name END
         FROM issue_labels il JOIN labels l ON l.id = il.label_id
         WHERE il.issue_id = ?1 AND l.trashed_at IS NULL",
    )?;
    let mut labels: Vec<String> = statement
        .query_map([issue], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    labels.sort_by_cached_key(|label| name_key(label));
    Ok(labels)
}

fn live_claim(
    conn: &Connection,
    issue: i64,
    quiet_before: Ms,
) -> Result<Option<ClaimView>, CoreError> {
    Ok(conn
        .query_row(
            "SELECT crew.name, claims.kind, claims.started_at, claims.last_heard,
                 claims.last_moved < ?2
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
                })
            },
        )
        .optional()?)
}

pub(crate) fn handoffs(conn: &Connection, issue: i64) -> Result<Vec<Handoff>, CoreError> {
    // By the order they were saved in, whatever the clock said.
    let mut statement = conn.prepare(
        "SELECT handoffs.tried, handoffs.works, handoffs.next, handoffs.branch,
             handoffs.automatic, handoffs.at, handoffs.author, claims.last_heard, handoffs.id
         FROM handoffs LEFT JOIN claims ON claims.id = handoffs.claim_id
         WHERE handoffs.issue_id = ?1
         ORDER BY handoffs.id DESC",
    )?;
    // The latest, then more that say something. Read one at a time, so that no
    // more are read than are wanted.
    let mut found: Vec<(i64, Handoff)> = Vec::new();
    for row in statement.query_map([issue], handoff_row)? {
        let (id, handoff) = row?;
        // An automatic one's branch is only the default name.
        let branch = handoff.branch.as_deref().filter(|_| !handoff.automatic);
        let says = [
            &handoff.tried,
            &handoff.works,
            &handoff.next,
            branch.unwrap_or_default(),
        ]
        .iter()
        .any(|text| !text.trim().is_empty());
        if found.is_empty() || says {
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
                         handoffs.id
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
    };
    Ok((r.get(8)?, handoff))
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
           AND {open}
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
         SELECT ties.kind, t.prefix || '-' || i.number, i.title, s.name, s.kind, i.outside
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
                open: !finishes(&r.get::<_, String>(4)?),
                outside: r.get(5)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(links)
}

fn attachments(conn: &Connection, issue: i64) -> Result<Vec<FileView>, CoreError> {
    // The authors' names come along, matched as `shown` does it, so that a
    // long history isn't a query for each version.
    let mut statement = conn.prepare(
        "SELECT a.id, a.name, v.version, v.sha, v.size, coalesce(c.name, v.author), v.at
         FROM attachments a
         JOIN attachment_versions v ON v.attachment_id = a.id
         LEFT JOIN crew c ON substr(v.author, 1, 5) = 'crew:' AND c.id = substr(v.author, 6)
         WHERE a.issue_id = ?1 AND a.trashed_at IS NULL
         ORDER BY a.id, v.version DESC",
    )?;
    let mut rows = statement.query([issue])?;
    let mut files: Vec<FileView> = Vec::new();
    while let Some(row) = rows.next()? {
        let id = row.get(0)?;
        let version = VersionView {
            version: row.get(2)?,
            sha: row.get(3)?,
            size: row.get::<_, i64>(4)?.unsigned_abs(),
            author: row.get(5)?,
            at: row.get(6)?,
        };
        match files.last_mut().filter(|file| file.id == id) {
            Some(file) => file.versions.push(version),
            None => files.push(FileView {
                id,
                name: row.get(1)?,
                versions: vec![version],
            }),
        }
    }
    Ok(files)
}

fn done_means(conn: &Connection, issue: i64) -> Result<Vec<DoneMeans>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT done_means.text, done_means.met_at, done_means.proof, done_means.author,
             attachments.id, attachments.name, done_means.attachment_version,
             (SELECT max(version) FROM attachment_versions
                 WHERE attachment_id = attachments.id)
         FROM done_means
         LEFT JOIN attachments
           ON attachments.id = done_means.attachment_id AND attachments.trashed_at IS NULL
         WHERE done_means.issue_id = ?1
         ORDER BY done_means.position, done_means.id",
    )?;
    let mut lines: Vec<DoneMeans> = statement
        .query_map([issue], |r| {
            Ok(DoneMeans {
                text: r.get(0)?,
                met_at: r.get(1)?,
                proof: r.get(2)?,
                by: r.get(3)?,
                attachment: attached(r, 4)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    for line in &mut lines {
        line.by = line.by.take().map(|by| shown(conn, by)).transpose()?;
    }
    Ok(lines)
}

/// The file in the four columns from `at`, its id, name, the version meant and
/// its newest, if there is one.
fn attached(row: &Row, at: usize) -> rusqlite::Result<Option<AttachmentView>> {
    row.get::<_, Option<i64>>(at)?
        .map(|id| {
            Ok(AttachmentView {
                id,
                name: row.get(at + 1)?,
                version: row.get(at + 2)?,
                newest: row.get(at + 3)?,
            })
        })
        .transpose()
}

fn comments(conn: &Connection, issue: i64) -> Result<Vec<CommentView>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT comments.author, comments.kind, comments.body, comments.outside, comments.at,
             attachments.id, attachments.name, comments.attachment_version,
             (SELECT max(version) FROM attachment_versions
                 WHERE attachment_id = attachments.id)
         FROM comments
         LEFT JOIN attachments
           ON attachments.id = comments.attachment_id AND attachments.trashed_at IS NULL
         WHERE comments.issue_id = ?1 AND comments.trashed_at IS NULL
         ORDER BY comments.at, comments.id",
    )?;
    let mut comments: Vec<CommentView> = statement
        .query_map([issue], |r| {
            Ok(CommentView {
                author: r.get(0)?,
                kind: r.get(1)?,
                body: r.get(2)?,
                outside: r.get(3)?,
                at: r.get(4)?,
                attachment: attached(r, 5)?,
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
