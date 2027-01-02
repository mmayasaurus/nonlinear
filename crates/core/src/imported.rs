//! Records from elsewhere. Only the act of importing is a local event.
//! References in a batch are source IDs, except for crew chosen by the owner.
use std::collections::BTreeSet;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::edit_forms::{Side, fits};
use crate::issues::{self, one_line};
use crate::sizes::{self, SHORTER, at_most};
use crate::{Actor, CoreError, Ctx, Field, Ms, Store, Tx, What, projects, search, teams};
use ImportEffect::{KeptHere, Notice, Omitted};

pub const LINEAR: &str = "linear";
pub const IMPORT_LINE: usize = sizes::LINE;

/// A bad old number must not cost an issue its current one.
pub fn import_alias(id: &str) -> Option<String> {
    let alias = issues::shown_id(id)?;
    let (prefix, number) = alias.rsplit_once('-')?;
    teams::clean_prefix(prefix).ok()?;
    let number = number.parse().ok()?;
    if number < 1 {
        return None;
    }
    next(number).ok()?;
    Some(alias)
}

#[derive(Clone, Default, Serialize)]
pub struct Batch {
    pub source: String,
    pub teams: Vec<TeamIn>,
    pub statuses: Vec<StatusIn>,
    pub labels: Vec<LabelIn>,
    pub people: Vec<PersonIn>,
    pub projects: Vec<ProjectIn>,
    pub issues: Vec<IssueIn>,
    pub parents: Vec<ParentIn>,
    pub relations: Vec<RelationIn>,
    pub comments: Vec<CommentIn>,
    pub links: Vec<LinkIn>,
    pub history: Vec<PastIn>,
    pub files: Vec<FileIn>,
}

impl Batch {
    pub fn records(&self) -> usize {
        self.teams.len()
            + self.statuses.len()
            + self.labels.len()
            + self.people.len()
            + self.projects.len()
            + self.issues.len()
            + self.parents.len()
            + self.relations.len()
            + self.comments.len()
            + self.links.len()
            + self.history.len()
            + self.files.len()
    }
}

#[derive(Clone, Default, Serialize)]
pub enum By {
    Owner,
    Crew(i64),
    Person(String),
    #[default]
    System,
}

#[derive(Clone, Serialize)]
pub struct TeamIn {
    pub theirs: String,
    pub prefix: String,
    pub name: String,
    /// Includes numbers in the source's trash.
    pub highest: i64,
    /// How it estimates there, if the source says it.
    pub estimates: Option<nonlinear_wire::Estimates>,
}
#[derive(Clone, Serialize)]
pub struct StatusIn {
    pub theirs: String,
    pub team: String,
    pub kind: String,
    pub name: String,
    pub position: i64,
}
#[derive(Clone, Default, Serialize)]
pub struct LabelIn {
    pub theirs: String,
    pub team: Option<String>,
    pub group: Option<String>,
    pub name: String,
    pub color: Option<String>,
    pub pick_one: bool,
}
#[derive(Clone, Serialize)]
pub struct PersonIn {
    pub theirs: String,
    pub name: String,
}
#[derive(Clone, Default, Serialize)]
pub struct ProjectIn {
    pub theirs: String,
    pub teams: Vec<String>,
    pub name: String,
    pub goal: String,
    pub state: Option<String>,
    pub color: Option<String>,
    pub lead: Option<i64>,
    pub starts_on: Option<String>,
    pub due_on: Option<String>,
    pub priority: u8,
    pub labels: Vec<String>,
}
#[derive(Clone, Default, Serialize)]
pub struct IssueIn {
    pub theirs: String,
    pub team: String,
    pub number: i64,
    pub title: String,
    pub description: String,
    pub kind: Option<String>,
    pub area: Option<String>,
    pub status: String,
    pub priority: u8,
    pub estimate: Option<f64>,
    pub due_on: Option<String>,
    pub project: Option<String>,
    pub order: f64,
    pub labels: Vec<String>,
    pub aliases: Vec<String>,
    pub owners: Vec<By>,
    pub by: By,
    pub created_at: Ms,
    pub updated_at: Ms,
    pub finished_at: Option<Ms>,
    /// When the source last put it in this status, if known.
    pub status_since: Option<Ms>,
    pub outside: bool,
}
#[derive(Clone, Serialize)]
pub struct ParentIn {
    pub child: String,
    /// None clears a previous parent. Leaving the child out changes nothing.
    pub parent: Option<String>,
}
#[derive(Clone, Serialize)]
pub struct RelationIn {
    pub theirs: String,
    pub from: String,
    pub to: String,
    pub kind: String,
}
#[derive(Clone, Serialize)]
pub struct CommentIn {
    pub theirs: String,
    pub issue: String,
    pub by: By,
    pub body: String,
    pub at: Ms,
    pub outside: bool,
}
#[derive(Clone, Serialize)]
pub struct LinkIn {
    pub theirs: String,
    pub issue: String,
    pub by: By,
    pub url: String,
    pub title: String,
    pub subtitle: Option<String>,
    pub at: Ms,
    pub outside: bool,
}
#[derive(Clone, Serialize)]
pub struct PastIn {
    pub theirs: String,
    pub issue: String,
    pub by: By,
    pub what: String,
    pub before: Option<String>,
    pub after: Option<String>,
    pub at: Ms,
    pub outside: bool,
}
#[derive(Clone, Serialize)]
pub struct FileIn {
    pub theirs: String,
    pub issue: String,
    pub name: String,
    pub sha: String,
    pub by: By,
    pub at: Ms,
    pub outside: bool,
}

#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Imported {
    pub changed: usize,
    pub warnings: Vec<String>,
    /// A report needs the source IDs even when the warning is only shown once.
    #[serde(default)]
    pub notes: Vec<ImportNote>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ImportNote {
    pub kind: String,
    pub theirs: String,
    pub why: String,
    /// The record failed, as opposed to just a field being left out.
    pub left_out: bool,
    #[serde(default)]
    pub effect: ImportEffect,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum ImportEffect {
    #[default]
    Notice,
    Omitted,
    /// A local change or claim kept the incoming change from being applied.
    KeptHere,
}

#[derive(Serialize)]
pub struct RawPage {
    pub source: String,
    pub kind: String,
    pub of: Option<String>,
    pub records: Vec<(String, Value)>,
    pub cursor: Option<String>,
    pub done: bool,
}
pub struct RawMark {
    pub kind: String,
    pub of: String,
    pub cursor: Option<String>,
    pub done: bool,
}

fn owner(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor != Actor::Owner {
        return Err(CoreError::Forbidden(
            "Only the owner can import work.".into(),
        ));
    }
    Ok(())
}

pub(crate) fn from_outside(conn: &Connection, kind: &str, id: i64) -> Result<bool, CoreError> {
    Ok(conn
        .prepare_cached("SELECT count(*) > 0 FROM imported_ids WHERE kind=?1 AND ours=?2")?
        .query_row((kind, id), |r| r.get(0))?)
}

fn invalid(why: &str) -> CoreError {
    CoreError::Invalid(why.into())
}

fn hash(value: &impl Serialize) -> Result<Vec<u8>, CoreError> {
    Ok(Sha256::digest(serde_json::to_vec(value)?).to_vec())
}

fn check_source(source: &str) -> Result<(), CoreError> {
    one_line(source, "The source")?;
    if source.trim().is_empty() {
        return Err(invalid("Name the source of the import."));
    }
    Ok(())
}

impl Store {
    pub fn keep_raw(&self, ctx: &Ctx, page: &RawPage) -> Result<usize, CoreError> {
        owner(ctx)?;
        let source = &page.source;
        check_source(source)?;
        let kind = &page.kind;
        one_line(kind, "The kind of record")?;
        self.write(ctx, "keep_raw", &(kind, hash(page)?), |tx| {
            let mut gone = crate::emptying::removed_records(tx.conn, source)?;
            let mut skipped = 0;
            for (id, value) in &page.records {
                if id.is_empty()
                    || value["id"].as_str() != Some(id)
                    || !crate::emptying::keep_fetched(tx.conn, source, kind, id, value, &mut gone, tx.now)?
                {
                    skipped += 1;
                }
            }
            tx.conn.execute(
                "INSERT INTO import_marks(source,kind,of,cursor,done) VALUES(?1,?2,?3,?4,?5)
                ON CONFLICT(source,kind,of) DO UPDATE SET cursor=excluded.cursor,done=excluded.done",
                (
                    source,
                    kind,
                    page.of.as_deref().unwrap_or_default(),
                    &page.cursor,
                    page.done,
                ),
            )?;
            tx.event(
                "import.page",
                None,
                Value::Null,
                json!({"kind":kind,"count":page.records.len()-skipped,"skipped":skipped}),
            )?;
            Ok(skipped)
        })
    }

    pub fn raw(&self, source: &str, kind: &str) -> Result<Vec<(String, Value)>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT id,json FROM import_raw WHERE source=?1 AND kind=?2 ORDER BY json ->> 'number',id",
            )?;
            let mut rows = statement.query([source, kind])?;
            let mut records = Vec::new();
            while let Some(row) = rows.next()? {
                records.push((
                    row.get(0)?,
                    serde_json::from_str(&row.get::<_, String>(1)?)?,
                ));
            }
            Ok(records)
        })
    }

    /// Walk the source index without holding a read transaction across a write.
    pub fn raw_after(
        &self,
        source: &str,
        kind: &str,
        after: &str,
        limit: usize,
    ) -> Result<Vec<(String, Value)>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare_cached(
                "SELECT id,json FROM import_raw WHERE source=?1 AND kind=?2 AND id>?3 ORDER BY id LIMIT ?4"
            )?;
            let mut rows = statement.query((source, kind, after, i64::try_from(limit).unwrap_or(i64::MAX)))?;
            let mut records = Vec::new();
            while let Some(row) = rows.next()? {
                records.push((row.get(0)?, serde_json::from_str(&row.get::<_, String>(1)?)?));
            }
            Ok(records)
        })
    }

    /// Reread just one page in the order a caller needs, e.g. by comment time.
    pub fn raw_by_id(
        &self,
        source: &str,
        kind: &str,
        ids: &[&str],
    ) -> Result<Vec<(String, Value)>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare_cached(
                "SELECT json FROM import_raw WHERE source=?1 AND kind=?2 AND id=?3",
            )?;
            ids.iter()
                .map(|&id| {
                    let json: String = statement.query_row((source, kind, id), |row| row.get(0))?;
                    Ok((id.into(), serde_json::from_str(&json)?))
                })
                .collect()
        })
    }

    pub fn raw_record(
        &self,
        source: &str,
        kind: &str,
        id: &str,
    ) -> Result<Option<Value>, CoreError> {
        self.read(|conn| {
            let text: Option<String> = conn
                .query_row(
                    "SELECT json FROM import_raw WHERE source=?1 AND kind=?2 AND id=?3",
                    (source, kind, id),
                    |r| r.get(0),
                )
                .optional()?;
            Ok(text.map(|s| serde_json::from_str(&s)).transpose()?)
        })
    }

    pub fn raw_marks(&self, source: &str) -> Result<Vec<RawMark>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT kind,of,cursor,done FROM import_marks WHERE source=?1 ORDER BY kind,of",
            )?;
            Ok(statement
                .query_map([source], |r| {
                    Ok(RawMark {
                        kind: r.get(0)?,
                        of: r.get(1)?,
                        cursor: r.get(2)?,
                        done: r.get(3)?,
                    })
                })?
                .collect::<Result<_, _>>()?)
        })
    }

    /// Include files attached here as well as imports. All their names are taken.
    pub fn import_file_names(
        &self,
        source: &str,
        issue: &str,
    ) -> Result<Vec<(i64, String)>, CoreError> {
        self.read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT a.id,a.name FROM imported_ids m JOIN attachments a ON a.issue_id=m.ours
                 JOIN issues i ON i.id=a.issue_id JOIN teams t ON t.id=i.team_id
                 WHERE m.source=?1 AND m.kind='issue' AND m.theirs=?2 AND a.trashed_at IS NULL
                   AND i.trashed_at IS NULL AND t.trashed_at IS NULL AND a.emptied_at IS NULL",
            )?;
            Ok(stmt
                .query_map((source, issue), |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?)
        })
    }

    /// Only statuses and labels can have one source ID in several teams.
    pub fn ours(
        &self,
        source: &str,
        kind: &str,
        theirs: &str,
        team: i64,
    ) -> Result<Option<i64>, CoreError> {
        self.read(|conn| {
            Ok(conn
                .query_row(
                    "SELECT ours FROM imported_ids WHERE source=?1 AND kind=?2 AND theirs=?3
                    AND (kind NOT IN ('label','status') OR team_id=?4 OR team_id IS NULL)
                    ORDER BY ifnull(team_id, 0) DESC LIMIT 1",
                    (source, kind, theirs, team),
                    |r| r.get(0),
                )
                .optional()?)
        })
    }
}

fn record_reason(error: CoreError) -> CoreError {
    match error {
        CoreError::NotFound(why) | CoreError::InvalidField { message: why, .. } => {
            CoreError::Invalid(why)
        }
        CoreError::Internal(why) if why == crate::error::AGAINST_A_RULE => {
            CoreError::Invalid("It conflicts with another record.".into())
        }
        other => other,
    }
}

fn left_behind(kind: &str, theirs: &str) -> String {
    let id = crate::given_back(&search::one_line(theirs));
    format!(
        "The {kind} {id:?} wasn't taken in. It or what it belongs to was removed here for good."
    )
}

fn in_trash(kind: &str, id: i64) -> String {
    format!("The {kind} number {id} is in Trash. Try again after it's restored.")
}

fn missing_area(id: &str) -> String {
    format!(
        "The area of issue {:?} was left out. Choose an area the team already uses.",
        crate::given_back(&search::one_line(id))
    )
}

fn at_record(kind: &str, id: &str, why: &str) -> String {
    let id = crate::given_back(&search::one_line(id));
    format!("Check the {kind} {id:?}. {why}")
}

#[derive(Default, Serialize, Deserialize, PartialEq)]
pub(crate) struct Missing {
    area: bool,
    pub project: Option<i64>,
    pub labels: Vec<i64>,
}

struct Copying<'a> {
    tx: &'a Tx<'a>,
    source: &'a str,
    /// The newest event before this batch.
    event: i64,
    remembered: std::cell::Cell<bool>,
    affected: std::cell::RefCell<BTreeSet<i64>>,
    /// What stays as it is here, in words.
    stays: std::cell::RefCell<Vec<(ImportEffect, String)>>,
    notes: std::cell::RefCell<Vec<ImportNote>>,
}

impl Copying<'_> {
    fn warn(&self, effect: ImportEffect, why: String) {
        self.stays.borrow_mut().push((effect, why));
    }

    // Some checks need the new row in place. Roll back just this record on
    // bad input, including its search entries, old ties and source mapping.
    fn record<T: Default>(
        &self,
        kind: &str,
        id: &str,
        save: impl FnOnce() -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        let warnings = self.stays.borrow().len();
        let notes = self.notes.borrow().len();
        let result = self.tx.try_record(save);
        // After a full rollback even a constraint failure ends the batch.
        if self.tx.conn.is_autocommit() {
            return result;
        }
        // Keep the reason separate from the ID so reports can group equal refusals.
        let (value, refusal) = match result.map_err(record_reason) {
            Ok(value) => (value, None),
            Err(CoreError::Invalid(why)) => {
                let mut lines = self.stays.borrow_mut();
                lines.truncate(warnings);
                self.notes.borrow_mut().truncate(notes);
                lines.push((
                    Omitted,
                    format!("The {kind} was left out. {}", at_record(kind, id, &why)),
                ));
                (T::default(), Some(why))
            }
            Err(e) => return Err(e),
        };
        for (effect, why) in &self.stays.borrow()[warnings..] {
            self.notes.borrow_mut().push(ImportNote {
                kind: kind.into(),
                theirs: id.into(),
                why: refusal.as_ref().unwrap_or(why).clone(),
                left_out: refusal.is_some(),
                effect: *effect,
            });
        }
        Ok(value)
    }

    fn known(&self, kind: &str, theirs: &str) -> Result<(i64, i64), CoreError> {
        self.tx
            .conn
            .prepare_cached(
                "SELECT ours,team_id FROM imported_ids WHERE source=?1 AND kind=?2 AND theirs=?3",
            )?
            .query_row((self.source, kind, theirs), |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?
            .ok_or_else(|| CoreError::Invalid(format!("Import the missing {kind} first.")))
    }

    fn author(&self, by: &By) -> Result<String, CoreError> {
        match by {
            By::Owner => Actor::Owner.author(),
            By::System => Actor::System.author(),
            By::Crew(id) => {
                crate::people::person(self.tx.conn, &json!(id))?.can_be_chosen()?;
                Actor::Crew(*id).author()
            }
            By::Person(theirs) => {
                let id: i64 = self
                    .tx
                    .conn
                    .prepare_cached("SELECT id FROM people WHERE source=?1 AND theirs=?2")?
                    .query_row((self.source, theirs), |r| r.get(0))
                    .optional()?
                    .ok_or_else(|| invalid("Import the missing person first."))?;
                Ok(format!("person:{id}"))
            }
        }
    }

    // Compare only what the source sent. Local spelling and the trash can change.
    fn unchanged(
        &self,
        kind: &str,
        theirs: &str,
        item: &impl Serialize,
    ) -> Result<bool, CoreError> {
        let previous: Option<Vec<u8>> = self
            .tx
            .conn
            .prepare_cached(
                "SELECT hash FROM imported_ids WHERE source=?1 AND kind=?2 AND theirs=?3",
            )?
            .query_row((self.source, kind, theirs), |r| r.get(0))
            .optional()?;
        Ok(match previous {
            Some(previous) => previous == hash(item)?,
            None => false,
        })
    }

    // Only labels and statuses can have the same source ID in more than one team.
    fn save(
        &self,
        kind: &str,
        theirs: &str,
        team: Option<i64>,
        item: &impl Serialize,
        save: impl FnOnce(Option<i64>) -> Result<i64, CoreError>,
    ) -> Result<Option<i64>, CoreError> {
        let digest = hash(item)?;
        let scoped = matches!(kind, "label" | "status");
        let found: Option<(i64, i64, Vec<u8>, i64)> = self.tx.conn
            .prepare_cached("SELECT rowid,ours,hash,event FROM imported_ids WHERE source=?1 AND kind=?2 AND theirs=?3 AND (NOT ?4 OR team_id IS ?5)")?
            .query_row((self.source, kind, theirs, scoped, team), |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })
            .optional()?;
        if found
            .as_ref()
            .is_some_and(|(_, _, known, _)| *known == digest)
        {
            return Ok(None);
        }
        if matches!(kind, "status" | "label")
            && let Some(team) = team
            && self.removed("team", team)?
        {
            self.stays_away(kind, theirs);
            return Ok(None);
        }
        if let Some((_, id, _, since)) = &found {
            // What was removed for good doesn't come back.
            if self.removed(kind, *id)? {
                self.stays_away(kind, theirs);
                return Ok(None);
            }
            if kind == "issue" && self.claimed(*id)? {
                return Ok(None);
            }
            // Its kind decides whether the work in it is finished, so it waits for that work too.
            if kind == "status" {
                let held = self.tx.conn.query_row(
                    "SELECT i.id FROM issues i JOIN claims c ON c.issue_id=i.id AND c.ended_at IS NULL
                     WHERE i.status_id=?1 LIMIT 1",
                    [id], |r| r.get(0)).optional()?;
                if let Some(issue) = held
                    && self.claimed(issue)?
                {
                    return Ok(None);
                }
            }
            if self.changed_here(kind, *id, *since)? {
                let what = match kind {
                    "issue" => issues::issue_name(self.tx.conn, *id)?,
                    _ => format!("The {kind} number {id}"),
                };
                self.warn(KeptHere, format!(
                    "{what} was changed here since it was copied, and there too. It stays as it is here."
                ));
                return Ok(None);
            }
        }
        let id = save(found.as_ref().map(|(_, id, _, _)| *id))?;
        let team = if kind == "team" { Some(id) } else { team };
        if let Some((row, _, _, _)) = found {
            self.tx
                .conn
                .prepare_cached(
                    "UPDATE imported_ids SET ours=?1,team_id=?2,hash=?3,event=?5 WHERE rowid=?4",
                )?
                .execute((id, team, digest, row, self.event))?;
        } else {
            self.tx.conn.prepare_cached("INSERT INTO imported_ids(source,kind,theirs,team_id,ours,hash,event) VALUES(?1,?2,?3,?4,?5,?6,?7)")?.execute((
                self.source,
                kind,
                theirs,
                team,
                id,
                digest,
                self.event,
            ))?;
        }
        Ok(Some(id))
    }

    // Several records in a batch can change the same issue.
    fn on_issues(&self, saved: Option<i64>, issues: &[i64]) -> bool {
        if saved.is_some() {
            self.affected.borrow_mut().extend(issues);
        }
        saved.is_some()
    }

    fn claim_warning(&self, id: i64) -> Result<Option<String>, CoreError> {
        if crate::claims::holder(self.tx.conn, id)?.is_none() {
            return Ok(None);
        }
        Ok(Some(format!(
            "{} has a claim. Try again when the work is done.",
            issues::issue_name(self.tx.conn, id)?
        )))
    }

    fn claimed(&self, id: i64) -> Result<bool, CoreError> {
        let Some(why) = self.claim_warning(id)? else {
            return Ok(false);
        };
        self.warn(KeptHere, why);
        Ok(true)
    }

    /// Nothing is left out without a line. The ID is quoted, as in a refusal.
    fn stays_away(&self, kind: &str, theirs: &str) {
        self.warn(KeptHere, left_behind(kind, theirs));
    }

    // A temporary absence must not be recorded as a permanent removal.
    fn removed(&self, kind: &str, id: i64) -> Result<bool, CoreError> {
        let table = match kind {
            "issue" => "issues",
            "comment" => "comments",
            "link" => "links",
            "file" => "attachments",
            "project" => "projects",
            "label" => "labels",
            "team" => "teams",
            _ => return Ok(false),
        };
        let sql = format!(
            "SELECT emptied_at IS NOT NULL, trashed_at IS NOT NULL FROM {table} WHERE id=?1"
        );
        let (gone, trashed): (bool, bool) = self
            .tx
            .conn
            .prepare_cached(&sql)?
            .query_row([id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        if !gone && trashed {
            return Err(invalid(&in_trash(kind, id)));
        }
        Ok(gone)
    }

    /// The same as `changed_here`, for what waited for the trash. Work on an issue doesn't
    /// decide what it is missing: that changes its status, and an agent can edit it meanwhile.
    /// Only an edit of the very thing counts then, and a move to another team.
    fn decided_here(&self, kind: &str, id: i64, since: i64, this: &str) -> Result<bool, CoreError> {
        if kind != "issue" {
            return self.changed_here(kind, id, since);
        }
        let sql = "SELECT EXISTS(SELECT 1 FROM events WHERE issue_id=?1 AND id>?2
            AND (kind IN (?3,'issue.team')
                OR actor NOT GLOB 'crew:*'
                    AND kind IN ('issue.title','issue.description','issue.type','issue.area',
                        'issue.priority','issue.estimate','issue.starts_on','issue.due_on','issue.project','issue.owners',
                        'issue.label','issue.outside')))";
        Ok(self
            .tx
            .conn
            .prepare_cached(sql)?
            .query_row((id, since, this), |r| r.get(0))?)
    }

    /// Whether somebody changed it here after it was copied. The history knows.
    fn changed_here(&self, kind: &str, id: i64, since: i64) -> Result<bool, CoreError> {
        // The change of lead belongs to the team's trash event. Giving it
        // back now would empty the shared project along with the old team.
        if kind == "project"
            && self.tx.conn.query_row(
                "SELECT count(*) > 0 FROM project_teams WHERE project_id=?1 AND was_lead",
                [id],
                |r| r.get::<_, bool>(0),
            )?
        {
            return Ok(true);
        }
        // Taking a relation away deletes its row. Its number is never used again.
        if kind == "relation" {
            return Ok(self.tx.conn.query_row(
                "SELECT NOT EXISTS(SELECT 1 FROM relations WHERE id=?1)",
                [id],
                |r| r.get(0),
            )?);
        }
        if since >= self.event {
            return Ok(false);
        }
        // The parent has a separate source record. Folders, proof rules,
        // flags and other local settings are never written by the copy.
        // What an issue or a project lost because something else was removed for good
        // has a line too. Nobody changed them, so it doesn't keep the source away.
        let sql = match kind {
            "issue" => "SELECT EXISTS(SELECT 1 FROM events WHERE issue_id=?1 AND id>?2
                AND kind IN ('issue.title','issue.description','issue.type','issue.area','issue.status',
                    'issue.priority','issue.estimate','issue.starts_on','issue.due_on','issue.project','issue.owners',
                    'issue.label','issue.order','issue.team','issue.stuck','issue.outside')
                AND op IS NOT 'empty_trash')",
            "parent" => "SELECT EXISTS(SELECT 1 FROM events WHERE issue_id=?1 AND id>?2 AND kind='issue.parent'
                AND op IS NOT 'empty_trash')",
            "comment" => "SELECT EXISTS(SELECT 1 FROM events WHERE issue_id=(SELECT issue_id FROM comments WHERE id=?1)
                AND id>?2 AND kind='comment.body' AND ?1 IN (before ->> 'comment', after ->> 'comment'))",
            "file" => "SELECT EXISTS(SELECT 1 FROM events WHERE issue_id=(SELECT issue_id FROM attachments WHERE id=?1)
                AND id>?2 AND kind='attachment.add' AND after ->> 'attachment'=?1)",
            // The partial indexes end with the event number. The last
            // entry for this record answers even a long-standing conflict.
            "team" => "SELECT coalesce(max(id),0)>?2 FROM events WHERE after ->> 'team'=?1 AND kind='team.name'",
            "project" => "SELECT coalesce(max(id),0)>?2 FROM events WHERE after ->> 'project'=?1
                AND kind GLOB 'project.*' AND kind IN ('project.name','project.goal','project.color','project.lead',
                    'project.starts_on','project.due_on','project.state','project.priority','project.labels')
                AND op IS NOT 'empty_trash'",
            "status" => "SELECT coalesce(max(id),0)>?2 FROM events WHERE after ->> 'status'=?1 AND kind GLOB 'status.*'",
            // A group change names just one label, but lists the ones
            // that had the setting before and after it.
            "label" => "SELECT coalesce(max(id),0)>?2 OR EXISTS(
                SELECT 1 FROM events WHERE kind='label.pick_one' AND id>?2
                AND (?1 IN (SELECT value FROM json_each(before,'$.itself')))
                 <> (?1 IN (SELECT value FROM json_each(after,'$.itself'))))
                FROM events WHERE after ->> 'label'=?1 AND kind GLOB 'label.*'
                AND kind IN ('label.name','label.color','label.group','label.pick_one')",
            _ => return Ok(false),
        };
        Ok(self
            .tx
            .conn
            .prepare_cached(sql)?
            .query_row((id, since), |r| r.get(0))?)
    }
}

impl By {
    pub(crate) fn outside(&self, marked: bool) -> bool {
        marked || !matches!(self, Self::Owner)
    }
}

impl Store {
    pub fn import(&self, ctx: &Ctx, batch: Batch) -> Result<Imported, CoreError> {
        owner(ctx)?;
        check_source(&batch.source)?;
        if batch.issues.len() > 50 || batch.records() > 500 {
            return Err(invalid("Send at most 50 issues and 500 records at a time."));
        }
        // File reads and the request hash can take longer than the database change.
        let checked = batch
            .files
            .iter()
            .map(|file| {
                self.checked(&file.sha).map_err(|e| match record_reason(e) {
                    CoreError::Invalid(why) => {
                        CoreError::Invalid(at_record("file", &file.theirs, &why))
                    }
                    other => other,
                })
            })
            .collect::<Result<Vec<_>, _>>()?;
        // A file gets a new time when something begins to name it: see `sent.rs`.
        let hashes: Vec<String> = batch.files.iter().map(|file| file.sha.clone()).collect();
        let hashes: Vec<&str> = hashes.iter().map(String::as_str).collect();
        self.write_naming(
            ctx,
            "import",
            &(&batch.source, "batch", hash(&batch)?),
            &hashes,
            |tx| {
                let copy = Copying {
                    tx,
                    source: &batch.source,
                    event: crate::store::newest_event(tx.conn)?,
                    remembered: std::cell::Cell::new(false),
                    affected: std::cell::RefCell::default(),
                    stays: std::cell::RefCell::default(),
                    notes: std::cell::RefCell::default(),
                };
                let mut result = Imported::default();
                let mut touched = BTreeSet::new();
                for team in &batch.teams {
                    if let Some(id) = copy.record("team", &team.theirs, || copy.team(team))? {
                        touched.insert(id);
                        result.changed += 1;
                    }
                }
                for status in &batch.statuses {
                    if let Some(team) =
                        copy.record("status", &status.theirs, || copy.status(status))?
                    {
                        touched.insert(team);
                        result.changed += 1;
                    }
                }
                for &team in &touched {
                    copy.fill_statuses(team)?;
                }
                for label in &batch.labels {
                    result.changed +=
                        usize::from(copy.record("label", &label.theirs, || copy.label(label))?);
                }
                for person in &batch.people {
                    result.changed +=
                        copy.record("person", &person.theirs, || copy.person(person))?;
                }
                for project in batch.projects {
                    result.changed +=
                        usize::from(copy.record("project", &project.theirs.clone(), || {
                            copy.project(project)
                        })?);
                }
                let mut written = BTreeSet::new();
                let mut names = Vec::new();
                for issue in batch.issues {
                    let aliases = issue.aliases.clone();
                    if let Some(id) = copy.record("issue", &issue.theirs.clone(), || copy.issue(issue))? {
                        written.insert(id);
                        names.push(issues::issue_name(tx.conn, id)?);
                        names.extend(aliases);
                        copy.affected.borrow_mut().insert(id);
                        result.changed += 1;
                    }
                }
                crate::named_in::imported(tx.conn, written, &names)?;
                for pair in &batch.parents {
                    result.changed +=
                        usize::from(copy.record("parent", &pair.child, || copy.parent(pair))?);
                }
                for tie in &batch.relations {
                    result.changed += usize::from(copy.relation(tie)?);
                }
                for comment in &batch.comments {
                    result.changed +=
                        usize::from(
                            copy.record("comment", &comment.theirs, || copy.comment(comment))?,
                        );
                }
                for link in &batch.links {
                    result.changed +=
                        usize::from(copy.record("link", &link.theirs, || copy.link(link))?);
                }
                for line in &batch.history {
                    result.changed += copy.record("history", &line.theirs, || copy.past(line))?;
                }
                for (file, checked) in batch.files.iter().zip(checked) {
                    result.changed += usize::from(copy.record("file", &file.theirs, || {
                        copy.file(self.dir(), file, checked)
                    })?);
                }
                result.warnings = copy.stays.into_inner().into_iter().map(|(_, why)| why).collect();
                result.notes = copy.notes.into_inner();
                if result.changed > 0 || copy.remembered.get() {
                    let issues = copy.affected.into_inner();
                    crate::inbox::checks_after_import(tx, &issues, &touched)?;
                    tx.event(
                        "import.batch",
                        None,
                        Value::Null,
                        json!({"count":result.changed, "issues":issues.len()}),
                    )?;
                    tx.conn.execute(
                        "INSERT INTO import_issues(issue_id,event,at) SELECT value,?2,?3 FROM json_each(?1)",
                        (serde_json::to_string(&issues)?, tx.conn.last_insert_rowid(), tx.now),
                    )?;
                }
                Ok(result)
            },
        )
    }
}

impl Copying<'_> {
    fn team(&self, t: &TeamIn) -> Result<Option<i64>, CoreError> {
        self.save("team", &t.theirs, None, t, |old| {
            let prefix = teams::clean_prefix(&t.prefix)?;
            let name = crate::crew::readable_name(&t.name)?;
            let renamed = if let Some(id) = old {
                let (old_prefix, next_number): (String, i64) = self.tx.conn.query_row(
                    "SELECT prefix, next_number FROM teams WHERE id=?1",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )?;
                if old_prefix != prefix {
                    let mut statement = self.tx.conn.prepare(
                        "SELECT id, number FROM issues WHERE team_id=?1 AND emptied_at IS NULL ORDER BY id",
                    )?;
                    let issues: Vec<(i64, i64)> = statement
                        .query_map([id], |r| Ok((r.get(0)?, r.get(1)?)))?
                        .collect::<Result<_, _>>()?;
                    for &(issue_id, number) in &issues {
                        let new_name = format!("{prefix}-{number}");
                        if crate::moved_issues::once_called(self.tx.conn, &new_name)?
                            .is_some_and(|other| other != issue_id)
                        {
                            return Err(invalid(
                                "That prefix would reuse another issue's old ID. Check the old issue IDs.",
                            ));
                        }
                    }
                    crate::put_back::keep_number(self.tx, &old_prefix, next_number)?;
                    Some((old_prefix, issues))
                } else {
                    None
                }
            } else {
                None
            };
            let mut first = next(t.highest)?;
            if old.is_none() || renamed.is_some() {
                first = first.max(crate::put_back::first_number(self.tx, &prefix)?);
            }
            let id: i64 = self.tx.conn.query_row(
                "INSERT INTO teams(id,prefix,name,next_number,proof_rules,estimates) VALUES(?1,?2,?3,?4,?5,coalesce(?6,?7))
                ON CONFLICT(id) DO UPDATE SET name=excluded.name,prefix=excluded.prefix,
                -- The scale is the source's only until somebody chooses one here.
                estimates=iif(EXISTS(SELECT 1 FROM events WHERE kind='team.estimates' AND after ->> 'team'=teams.id),
                    teams.estimates, coalesce(?6,teams.estimates)),
                next_number=max(teams.next_number,excluded.next_number) WHERE emptied_at IS NULL RETURNING id",
                params![
                    old,
                    prefix,
                    name,
                    first,
                    teams::PROOF_RULES,
                    t.estimates.as_ref().map(|one| json!(one).to_string()),
                    json!(nonlinear_wire::Estimates::default()).to_string()
                ],
                |r| r.get(0),
            )?;
            if let Some((old_prefix, issues)) = renamed {
                for (issue_id, number) in issues {
                    let old_name = format!("{old_prefix}-{number}");
                    let new_name = format!("{prefix}-{number}");
                    self.tx
                        .conn
                        .execute("DELETE FROM issue_aliases WHERE old=?1", [&new_name])?;
                    self.tx.conn.execute(
                        "INSERT INTO issue_aliases(old,issue_id) VALUES(?1,?2)",
                        (&old_name, issue_id),
                    )?;
                    crate::prefs::take_drafts_along(self.tx, &old_name, &new_name)?;
                }
            }
            Ok(id)
        })
    }

    fn status(&self, s: &StatusIn) -> Result<Option<i64>, CoreError> {
        let team = self.known("team", &s.team)?.0;
        let id = self.save("status", &s.theirs, Some(team), s, |old| {
            let name = crate::crew::readable_name(&s.name)?;
            // A generated status has no status.add event. Only an untouched
            // one can stand for the real status when its page arrives.
            let mut protected = false;
            let mut old = old;
            if old.is_none() {
                let mut candidates = self.tx.conn.prepare_cached(
                    "SELECT id FROM statuses WHERE trashed_at IS NULL AND team_id=?1 AND kind=?2
                     AND NOT EXISTS(SELECT 1 FROM imported_ids WHERE kind='status' AND ours=statuses.id)
                     ORDER BY id")?;
                for id in candidates.query_map((team, &s.kind), |r| r.get::<_,i64>(0))? {
                    let id = id?;
                    if !self.changed_here("status",id,0)? {
                        old = Some(id);
                        break;
                    }
                    protected = true;
                }
            }
            let chosen = self.free_name(team, &name, old)?;
            if protected || chosen != name {
                let id = crate::given_back(&search::one_line(&s.theirs));
                self.warn(Notice, format!(
                    "The local status stays as it is. The imported status {id:?} has its own place. Check the team's statuses."
                ));
            }
            let id = self.tx.conn
                .query_row("INSERT INTO statuses(id,team_id,name,kind,position) VALUES(?1,?2,?3,?4,?5)
                ON CONFLICT(id) DO UPDATE SET name=excluded.name,kind=excluded.kind,position=excluded.position,hidden=0 RETURNING id", params![old, team, chosen, s.kind, s.position], |r| {
                    r.get(0)
                })?;
            // The lists go by when an issue was finished. The issues themselves needn't come again.
            self.tx.conn.execute(
                "UPDATE issues SET finished_at=iif(?2,updated_at,NULL)
                 WHERE status_id=?1 AND (finished_at IS NULL)=?2",
                (id, teams::finishes(&s.kind)),
            )?;
            Ok(id)
        })?;
        Ok(id.map(|_| team))
    }

    fn free_name(&self, team: i64, base: &str, own: Option<i64>) -> Result<String, CoreError> {
        let mut names = self
            .tx
            .conn
            .prepare_cached("SELECT name FROM statuses WHERE team_id=?1 AND id IS NOT ?2")?;
        let taken = names
            .query_map((team, own), |r| {
                Ok(nonlinear_wire::name_key(&r.get::<_, String>(0)?))
            })?
            .collect::<Result<BTreeSet<_>, _>>()?;
        let mut name = base.to_owned();
        let mut n = 1;
        while taken.contains(&nonlinear_wire::name_key(&name)) {
            n += 1;
            let suffix = format!(" {n}");
            name = base.chars().take(sizes::NAME - suffix.len()).collect();
            name.push_str(&suffix);
        }
        Ok(name)
    }

    fn fill_statuses(&self, team: i64) -> Result<(), CoreError> {
        for (base, kind, hidden) in teams::STATUSES {
            let name = self.free_name(team, base, None)?;
            self.tx.conn.execute(
                "INSERT INTO statuses(team_id,name,kind,position,hidden)
                SELECT ?1,?2,?3,coalesce(max(position),-1)+1,?4 FROM statuses WHERE team_id=?1
                HAVING count(*) FILTER(WHERE kind=?3)=0",
                (team, name, kind, hidden),
            )?;
        }
        Ok(())
    }

    fn person(&self, p: &PersonIn) -> Result<usize, CoreError> {
        at_most(sizes::LINE, &p.name, "A name", SHORTER)?;
        if self.tx.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM people WHERE source=?1 AND theirs=?2 AND name=?3)",
            (self.source, &p.theirs, &p.name),
            |r| r.get::<_, bool>(0),
        )? {
            return Ok(0);
        }
        Ok(self.tx.conn.execute(
            "INSERT INTO people(source,theirs,name) VALUES(?1,?2,?3)
            ON CONFLICT(source,theirs) DO UPDATE SET name=excluded.name",
            (self.source, &p.theirs, &p.name),
        )?)
    }

    fn label(&self, l: &LabelIn) -> Result<bool, CoreError> {
        let team = l
            .team
            .as_ref()
            .map(|t| self.known("team", t).map(|v| v.0))
            .transpose()?;
        let warnings = self.stays.borrow().len();
        let group_note = || {
            let id = crate::given_back(&search::one_line(&l.theirs));
            format!(
                "Label {id:?} has a different group or limit here. Check which labels can go together."
            )
        };
        let saved = self
            .save("label", &l.theirs, team, l, |old| {
                let (group, name) = crate::label_names::clean_label(l.group.as_deref(), &l.name)?;
                let color = imported_color(l.color.as_deref())?;
                let mut final_group = group.map(str::to_owned);
                let mut pick_one = l.pick_one;
                if let Some(grp) = group {
                    let existing_pick_one = self.group_already_pick_one(team, grp, old)?;
                    if (pick_one || (old.is_some() && existing_pick_one))
                        && self.group_has_two(team, grp, old)?
                    {
                        if old.is_some() && existing_pick_one {
                            let (old_grp, old_pick): (Option<String>, bool) = self
                                .tx
                                .conn
                                .query_row(
                                    "SELECT grp, pick_one FROM labels WHERE id=?1",
                                    [old],
                                    |r| Ok((r.get(0)?, r.get(1)?)),
                                )?;
                            final_group = old_grp;
                            pick_one = old_pick;
                        } else {
                            pick_one = false;
                        }
                        self.warn(Omitted, group_note());
                    }
                }
                let chosen = self.free_label_name(team, final_group.as_deref(), name, old)?;
                if chosen != name {
                    let id = crate::given_back(&search::one_line(&l.theirs));
                    self.warn(Notice, format!(
                        "Another label already has that name. The imported label {id:?} got its own name. Check the team's labels."
                    ));
                }
                Ok(self.tx.conn.query_row(
                    "INSERT INTO labels(id,team_id,grp,pick_one,name,color) VALUES(?1,?2,?3,?4,?5,?6)
                ON CONFLICT(id) DO UPDATE SET grp=excluded.grp,pick_one=excluded.pick_one,name=excluded.name,color=excluded.color
                WHERE emptied_at IS NULL RETURNING id",
                    params![old, team, final_group, pick_one, chosen, color],
                    |r| r.get(0),
                )?)
            })?.is_some();
        // The hash describes the request, even when the group had to stay as it was.
        if !saved
            && self.stays.borrow().len() == warnings
            && let Some(group) = &l.group
            && self
                .tx
                .conn
                .prepare_cached(
                    "SELECT EXISTS(SELECT 1 FROM imported_ids m JOIN labels l ON l.id=m.ours
                 WHERE m.source=?1 AND m.kind='label' AND m.theirs=?2 AND m.team_id IS ?3
                   AND l.emptied_at IS NULL AND (l.grp IS NOT ?4 OR l.pick_one != ?5))",
                )?
                .query_row(
                    (self.source, &l.theirs, team, group.trim(), l.pick_one),
                    |r| r.get::<_, bool>(0),
                )?
        {
            self.notes.borrow_mut().push(ImportNote {
                kind: "label".into(),
                theirs: l.theirs.clone(),
                why: group_note(),
                left_out: false,
                effect: Omitted,
            });
        }
        Ok(saved)
    }

    fn free_label_name(
        &self,
        team: Option<i64>,
        group: Option<&str>,
        base: &str,
        own: Option<i64>,
    ) -> Result<String, CoreError> {
        let mut names = self.tx.conn.prepare_cached(
            "SELECT grp, name FROM labels
             WHERE id IS NOT ?1 AND emptied_at IS NULL
               AND (team_id IS ?2 OR (?2 IS NOT NULL AND team_id IS NULL))",
        )?;
        let taken = names
            .query_map(params![own, team], |r| {
                let grp: Option<String> = r.get(0)?;
                let name: String = r.get(1)?;
                Ok(crate::label_names::label_key(grp.as_deref(), &name))
            })?
            .collect::<Result<BTreeSet<_>, _>>()?;
        let max_name = match group {
            Some(g) => sizes::LABEL.saturating_sub(g.chars().count() + 3),
            None => sizes::LABEL,
        };
        let mut name = base.to_owned();
        let mut n = 1;
        while taken.contains(&crate::label_names::label_key(group, &name)) {
            n += 1;
            let suffix = format!(" {n}");
            let trimmed: String = base
                .chars()
                .take(max_name.saturating_sub(suffix.len()))
                .collect();
            let trimmed = trimmed.trim_end();
            name = if trimmed.is_empty() {
                n.to_string()
            } else {
                format!("{trimmed}{suffix}")
            };
        }
        Ok(name)
    }

    fn group_already_pick_one(
        &self,
        team: Option<i64>,
        group: &str,
        own: Option<i64>,
    ) -> Result<bool, CoreError> {
        let key = nonlinear_wire::name_key(group);
        let mut statement = self.tx.conn.prepare_cached(
            "SELECT l.grp FROM labels l LEFT JOIN teams t ON t.id = l.team_id
             WHERE l.pick_one = 1 AND l.grp IS NOT NULL AND l.id IS NOT ?1
               AND l.trashed_at IS NULL AND t.trashed_at IS NULL
               AND (?2 IS NULL OR l.team_id IS NULL OR l.team_id = ?2)",
        )?;
        let mut rows = statement.query(params![own, team])?;
        while let Some(row) = rows.next()? {
            let grp: String = row.get(0)?;
            if nonlinear_wire::name_key(&grp) == key {
                return Ok(true);
            }
        }
        Ok(false)
    }

    fn group_has_two(
        &self,
        team: Option<i64>,
        group: &str,
        own: Option<i64>,
    ) -> Result<bool, CoreError> {
        let key = nonlinear_wire::name_key(group);
        let mut statement = self.tx.conn.prepare_cached(
            "SELECT l.id, l.grp FROM labels l LEFT JOIN teams t ON t.id = l.team_id
             WHERE l.grp IS NOT NULL AND l.trashed_at IS NULL AND t.trashed_at IS NULL
               AND (?1 IS NULL OR l.team_id IS NULL OR l.team_id = ?1)",
        )?;
        let mut ids = Vec::new();
        let mut rows = statement.query([team])?;
        while let Some(row) = rows.next()? {
            let id: i64 = row.get(0)?;
            let grp: String = row.get(1)?;
            if Some(id) != own && nonlinear_wire::name_key(&grp) == key {
                ids.push(id);
            }
        }
        if let Some(id) = own {
            ids.push(id);
        }
        if ids.len() < 2 {
            return Ok(false);
        }
        let ids = serde_json::to_string(&ids)?;
        Ok(self
            .tx
            .conn
            .prepare_cached(
                "SELECT EXISTS(
                 SELECT 1 FROM issue_labels worn
                 JOIN issues it ON it.id = worn.issue_id
                 JOIN teams t ON t.id = it.team_id
                 JOIN labels l ON l.id = worn.label_id
                 WHERE worn.label_id IN (SELECT value FROM json_each(?1))
                   AND (?2 IS NULL OR it.team_id = ?2)
                   AND (l.team_id IS NULL OR l.team_id = it.team_id)
                   AND it.trashed_at IS NULL AND t.trashed_at IS NULL
                 GROUP BY worn.issue_id HAVING count(*) > 1
             ) OR EXISTS(
                 SELECT 1 FROM project_labels worn
                 JOIN projects it ON it.id = worn.project_id
                 JOIN teams t ON t.id = it.team_id
                 JOIN labels l ON l.id = worn.label_id
                 WHERE worn.label_id IN (SELECT value FROM json_each(?1))
                   AND (?2 IS NULL OR it.team_id = ?2)
                   AND (l.team_id IS NULL OR l.team_id = it.team_id)
                   AND it.trashed_at IS NULL AND t.trashed_at IS NULL
                 GROUP BY worn.project_id HAVING count(*) > 1
             )",
            )?
            .query_row(params![ids, team], |r| r.get(0))?)
    }

    fn remember_missing(
        &self,
        kind: &str,
        theirs: &str,
        missing: &Missing,
    ) -> Result<(), CoreError> {
        if *missing == Missing::default() {
            self.tx
                .conn
                .prepare_cached(
                    "DELETE FROM import_waiting WHERE source=?1 AND kind=?2 AND theirs=?3",
                )?
                .execute((self.source, kind, theirs))?;
        } else {
            self.tx
                .conn
                .prepare_cached(
                    "INSERT INTO import_waiting(source,kind,theirs,parts) VALUES(?1,?2,?3,?4)
                 ON CONFLICT(source,kind,theirs) DO UPDATE SET parts=excluded.parts",
                )?
                .execute((self.source, kind, theirs, serde_json::to_string(missing)?))?;
        }
        Ok(())
    }

    // Replaying the whole issue here would replace even its assignment history.
    fn fill_missing(
        &self,
        kind: &str,
        theirs: &str,
        area: Option<&str>,
        project: Option<&str>,
        labels: &[String],
    ) -> Result<Option<i64>, CoreError> {
        use crate::labels::{Labels, On, put_on, those_that_show};
        // An unchanged record still needs its report, without another warning or write.
        let note = |effect, why| {
            self.notes.borrow_mut().push(ImportNote {
                kind: kind.into(),
                theirs: theirs.into(),
                why,
                left_out: false,
                effect,
            })
        };
        // Permanent removals never wait for a restore.
        for (what, id) in project
            .into_iter()
            .map(|p| ("project", p))
            .chain(labels.iter().map(|l| ("label", l.as_str())))
        {
            if self.was_removed(what, id)? {
                note(KeptHere, left_behind(what, id));
            }
        }
        let conn = self.tx.conn;
        let waiting = conn
            .prepare_cached(
                "SELECT m.ours,m.team_id,m.event,w.parts FROM import_waiting w
             JOIN imported_ids m USING(source,kind,theirs)
             WHERE w.source=?1 AND w.kind=?2 AND w.theirs=?3",
            )?
            .query_row((self.source, kind, theirs), |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get::<_, String>(3)?))
            })
            .optional()?;
        let Some((id, team, event, parts)) = waiting else {
            return Ok(None);
        };
        for (what, number) in [(kind, id), ("team", team)] {
            match self.removed(what, number) {
                Ok(false) => {}
                Ok(true) | Err(CoreError::Invalid(_)) => return Ok(None),
                Err(e) => return Err(e),
            }
        }
        // An agent has it. Everything goes on waiting until the issue is free.
        if kind == "issue"
            && let Some(why) = self.claim_warning(id)?
        {
            note(KeptHere, why);
            return Ok(None);
        }
        // An issue that somebody edited here is left as it is. An area then waits on, at the
        // price of a few reads on each repeat.
        const CHANGED: &str = "that was changed here since it was copied";
        let is_decided = |this: &str| self.decided_here(kind, id, event, this);
        let left_out = |effect, what: String, why: &str| -> Result<(), CoreError> {
            let there = match kind {
                "issue" => issues::issue_name(conn, id)?,
                _ => format!("{kind} number {id}"),
            };
            self.warn(effect, format!(
                "{what} was restored from Trash but wasn't added to {there} because {why}. Add it \
                 manually if it belongs there."
            ));
            Ok(())
        };
        let mut missing: Missing = serde_json::from_str(&parts)?;
        let mut changed = false;
        if missing.area
            && let Some(area) = area
            && let Some(spelling) = issues::inside_spelling(conn, team, area)?
        {
            if is_decided("issue.area")? {
                note(
                    KeptHere,
                    format!(
                        "{} was changed here. Its area stays as it is.",
                        issues::issue_name(conn, id)?
                    ),
                );
            } else {
                conn.execute("UPDATE issues SET area=?1 WHERE id=?2", (&spelling, id))?;
                missing.area = false;
                changed = true;
            }
        } else if missing.area {
            note(Omitted, missing_area(theirs));
        }
        // Only the trash gives a missing link another try. A project may
        // have left the team, or the owner may have filled the group.
        let mut settled = false;
        if let Some(project) = missing.project
            && conn.query_row(
                "SELECT p.trashed_at IS NULL AND t.trashed_at IS NULL FROM projects p
                 JOIN teams t ON t.id=p.team_id WHERE p.id=?1",
                [project],
                |r| r.get::<_, bool>(0),
            )?
        {
            missing.project = None;
            settled = true;
            let what = format!("Project number {project}");
            let is_in_it = conn.query_row(
                "SELECT project_id IS ?2 FROM issues WHERE id=?1",
                [id, project],
                |r| r.get::<_, bool>(0),
            )?;
            if is_in_it {
                // The owner has put it there meanwhile.
            } else if is_decided("issue.project")? {
                left_out(KeptHere, what, CHANGED)?;
            } else {
                match projects::in_this_team(conn, project, Some(team), "this issue") {
                    Ok(()) => {
                        conn.execute("UPDATE issues SET project_id=?1 WHERE id=?2", (project, id))?;
                        changed = true;
                    }
                    Err(CoreError::NotFound(_)) => {
                        left_out(Omitted, what, "it isn't a project of that team any more")?;
                    }
                    Err(e) => return Err(e),
                }
            }
        }
        let back = those_that_show(conn, &missing.labels)?;
        if !back.is_empty() {
            missing.labels.retain(|id| !back.contains(id));
            settled = true;
        }
        if !back.is_empty() {
            let on = if kind == "issue" {
                On::Issue(id)
            } else {
                On::Project(id)
            };
            let labels = Labels::on(conn, on, team)?;
            let (fits, _) = labels.with_room_for(&back);
            let is_decided = is_decided("issue.label")?;
            for label in back {
                // The owner has put it there meanwhile.
                if labels.worn.iter().any(|l| l.id == label) {
                    continue;
                }
                if is_decided {
                    left_out(KeptHere, format!("Label number {label}"), CHANGED)?;
                    continue;
                }
                let group = labels.group_of(label).map(nonlinear_wire::name_key);
                // A hidden label still needs its place when the owner puts it back.
                let is_taken = labels
                    .worn
                    .iter()
                    .any(|l| l.key.0 == group && labels.one_at_most(&l.key));
                if is_taken || !fits.contains(&label) {
                    left_out(
                        Omitted,
                        format!("Label number {label}"),
                        "another label of its group has the place",
                    )?;
                    continue;
                }
                put_on(conn, on, label)?;
                changed = true;
            }
        }
        if let Some(id) = missing.project {
            note(Omitted, in_trash("project", id));
        }
        for &id in &missing.labels {
            note(Omitted, in_trash("label", id));
        }
        if changed || settled {
            self.remembered.set(true);
            self.remember_missing(kind, theirs, &missing)?;
        }
        Ok(changed.then_some(id))
    }

    fn labels(
        &self,
        team: i64,
        kind: &str,
        theirs: &str,
        labels: &[String],
        missing: &mut Missing,
    ) -> Result<Vec<i64>, CoreError> {
        let mut ids = vec![];
        if labels.is_empty() {
            return Ok(ids);
        }
        let rules = crate::labels::Labels::of_team(self.tx.conn, team)?;
        let mut resolved = Vec::with_capacity(labels.len());
        for label in labels {
            let found: (i64, Option<String>, String, bool, bool) = self.tx.conn
                .query_row("SELECT l.id,l.grp,l.name,l.emptied_at IS NOT NULL,l.trashed_at IS NOT NULL
                 FROM imported_ids m JOIN labels l ON l.id=m.ours
                 WHERE m.kind='label' AND m.source=?1 AND m.theirs=?2 AND (m.team_id=?3 OR m.team_id IS NULL)
                 ORDER BY m.team_id DESC LIMIT 1", (self.source, label, team), |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
                })
                .optional()?
                .ok_or_else(|| invalid("Import the team's label first."))?;
            resolved.push((label.as_str(), found));
        }
        // Keep the last occurrence so a repeated label counts once.
        let mut seen = BTreeSet::new();
        let mut unique = Vec::with_capacity(resolved.len());
        for item in resolved.into_iter().rev() {
            if seen.insert(item.1.0) {
                unique.push(item);
            }
        }
        unique.reverse();
        let mut reserved = BTreeSet::new();
        for (label, (id, group, name, removed, trashed)) in unique {
            if removed {
                self.stays_away("label", label);
                continue;
            }
            if trashed {
                // Putting the label back must reveal the same memberships.
                let sql = format!(
                    "SELECT EXISTS(SELECT 1 FROM imported_ids m
                    JOIN {kind}_labels worn ON worn.{kind}_id=m.ours
                    WHERE m.source=?1 AND m.kind=?2 AND m.theirs=?3 AND worn.label_id=?4)"
                );
                if !self
                    .tx
                    .conn
                    .prepare_cached(&sql)?
                    .query_row((self.source, kind, theirs, id), |r| r.get::<_, bool>(0))?
                {
                    missing.labels.push(id);
                    self.warn(Omitted, in_trash("label", id));
                    continue;
                }
                let key = crate::label_names::label_key(group.as_deref(), &name);
                if rules.one_at_most(&key)
                    && let Some(group) = key.0
                {
                    reserved.insert(group);
                }
            }
            ids.push(id);
        }
        // The source can name the hidden label last. Keep its place either way.
        if !reserved.is_empty() {
            ids.retain(|&id| {
                let group = rules.group_of(id).map(nonlinear_wire::name_key);
                if group.is_some_and(|key| reserved.contains(&key)) {
                    self.warn(Omitted, format!(
                        "Label number {id} was left out. Another label in this group is in Trash \
                         and still holds that spot."
                    ));
                    return false;
                }
                true
            });
        }
        let (fits, no_room) = rules.with_room_for(&ids);
        if !no_room.is_empty() {
            return Err(invalid("Choose only one label in this group."));
        }
        Ok(fits)
    }

    // Even a record without a local row can be named by later pages.
    fn remember_removal(&self, kind: &str, theirs: &str) -> Result<(), CoreError> {
        if crate::emptying::has_copy(self.tx.conn, self.source, kind, theirs)? {
            let id = crate::given_back(&search::one_line(theirs));
            self.warn(
                KeptHere,
                format!("The {kind} {id:?} stays here. Its new team was permanently removed."),
            );
            return Ok(());
        }
        crate::emptying::forget_raw(
            self.tx.conn,
            self.source,
            &mut crate::emptying::Removed::new(),
            vec![(kind.into(), theirs.into())],
        )?;
        self.remembered.set(true);
        self.stays_away(kind, theirs);
        Ok(())
    }

    fn project(&self, mut p: ProjectIn) -> Result<bool, CoreError> {
        // The first occurrence decides the order of succession.
        let mut seen = BTreeSet::new();
        p.teams.retain(|team| seen.insert(team.clone()));
        if self.unchanged("project", &p.theirs, &p)? {
            return Ok(self
                .fill_missing("project", &p.theirs, None, None, &p.labels)?
                .is_some());
        }
        if self.was_removed("project", &p.theirs)? {
            self.stays_away("project", &p.theirs);
            return Ok(false);
        }
        let mut teams = vec![];
        for t in &p.teams {
            let team = self.known("team", t)?.0;
            if !self.removed("team", team)? {
                teams.push(team);
            }
        }
        if teams.is_empty() && !p.teams.is_empty() {
            self.remember_removal("project", &p.theirs)?;
            return Ok(false);
        }
        let (&lead, others) = teams
            .split_first()
            .ok_or_else(|| invalid("Choose a team for the project."))?;
        let saved = self.save("project", &p.theirs, Some(lead), &p, |old| {
            let mut missing = Missing::default();
            let labels = self.labels(lead, "project", &p.theirs, &p.labels, &mut missing)?;
            self.remember_missing("project", &p.theirs, &missing)?;
            let state = p.state.as_deref().unwrap_or("planned");
            fits(Field::State, &json!(state), Side::To)?;
            fits(Field::StartsOn, &json!(p.starts_on), Side::To)?;
            fits(Field::DueOn, &json!(p.due_on), Side::To)?;
            let mut starts_on = p.starts_on.as_deref();
            if crate::edit::dates_in_order(&p.name, starts_on, p.due_on.as_deref()).is_err() {
                self.warn(Notice, format!(
                    "The start date for “{}” was after its target date. We kept the target date. Choose an earlier start date.",
                    p.name
                ));
                starts_on = None;
            }
            issues::fits_priority(p.priority)?;
            if let Some(id) = p.lead {
                self.author(&By::Crew(id))?;
            }
            let name = crate::crew::readable_name(&p.name)?;
            let color = imported_color(p.color.as_deref())?;
            at_most(sizes::WHOLE, &p.goal, "A project goal", SHORTER)?;
            if let Some(project) = old
                && self.tx.conn.query_row(
                    "SELECT EXISTS(SELECT value FROM json_each(?2) EXCEPT
                     SELECT team_id FROM projects WHERE id=?1 EXCEPT
                     SELECT team_id FROM project_teams WHERE project_id=?1)",
                    (project, serde_json::to_string(&teams)?), |r| r.get::<_, bool>(0),
                )?
            {
                crate::docs_folders::new_team(self.tx, Some(project), None)?;
            }
            let id = self.tx.conn.query_row(
                "INSERT INTO projects(id,team_id,name,goal,state,priority,lead_crew_id,color,starts_on,due_on)
                VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) ON CONFLICT(id) DO UPDATE SET team_id=excluded.team_id,
                name=excluded.name,goal=excluded.goal,state=excluded.state,priority=excluded.priority,lead_crew_id=excluded.lead_crew_id,
                color=excluded.color,starts_on=excluded.starts_on,due_on=excluded.due_on,
                owner_leads=owner_leads AND excluded.lead_crew_id IS NULL WHERE emptied_at IS NULL RETURNING id",
                params![old, lead, name, p.goal, state, p.priority, p.lead, color, starts_on, p.due_on],
                |r| r.get(0),
            )?;
            if old.is_some() {
                self.tx.conn
                    .execute("DELETE FROM project_teams WHERE project_id=?1", [id])?;
                self.tx.conn
                    .execute("DELETE FROM project_labels WHERE project_id=?1", [id])?;
            }
            for other in others {
                self.tx.conn.execute(
                    "INSERT INTO project_teams(project_id,team_id) VALUES(?1,?2)",
                    [id, *other],
                )?;
            }
            for label in labels { crate::labels::put_on(self.tx.conn, crate::labels::On::Project(id), label)?; }
            let left: i64 = self.tx.conn.query_row(
                "SELECT count(*) FROM issues WHERE project_id=?1 AND team_id<>?2
                AND team_id NOT IN (SELECT team_id FROM project_teams WHERE project_id=?1)",
                [id, lead],
                |r| r.get(0),
            )?;
            if left > 0 {
                self.warn(Notice, format!(
                    "Project {id} still has {left} issues from teams that left. Check their projects."
                ));
            }
            Ok(id)
        })?;
        Ok(saved.is_some())
    }

    fn issue(&self, i: IssueIn) -> Result<Option<i64>, CoreError> {
        if self.unchanged("issue", &i.theirs, &i)? {
            return self.fill_missing(
                "issue",
                &i.theirs,
                i.area.as_deref(),
                i.project.as_deref(),
                &i.labels,
            );
        }
        if self.was_removed("issue", &i.theirs)? {
            self.stays_away("issue", &i.theirs);
            return Ok(None);
        }
        let team = self.known("team", &i.team)?.0;
        if self.removed("team", team)? {
            self.remember_removal("issue", &i.theirs)?;
            return Ok(None);
        }
        self.save("issue", &i.theirs, Some(team), &i, |old| {
            if i.number < 1
                || !i.order.is_finite()
                || i.estimate.is_some_and(|e| !e.is_finite() || e < 0.0)
            {
                return Err(invalid("Check the issue number, order and estimate."));
            }
            one_line(&i.title, "A title")?;
            let title = issues::clean_title(&i.title)?;
            issues::fits_description(&i.description)?;
            issues::fits_priority(i.priority)?;
            let kind = issues::clean_type(i.kind.as_deref())?;
            let mut missing = Missing::default();
            let area = issues::clean_area(i.area.as_deref())?;
            let spelling;
            let area = if let Some(area) = area.filter(|_| i.by.outside(i.outside)) {
                spelling = issues::inside_spelling(self.tx.conn, team, area)?;
                if spelling.is_none() {
                    missing.area = true;
                    self.warn(Omitted, missing_area(&i.theirs));
                }
                spelling.as_deref()
            } else {
                area
            };
            let labels = self.labels(team, "issue", &i.theirs, &i.labels, &mut missing)?;
            let mut project = None;
            if let Some(theirs) = &i.project {
                if self.was_removed("project", theirs)? {
                    self.stays_away("project", theirs);
                } else {
                    let id = self.known("project", theirs)?.0;
                    match self.removed("project", id) {
                        Ok(false) => {
                            projects::in_this_team(self.tx.conn, id, Some(team), "this issue")?;
                            project = Some(id);
                        }
                        Ok(true) => self.stays_away("project", theirs),
                        Err(CoreError::Invalid(why)) => {
                            if self.tx.conn.query_row(
                                "SELECT EXISTS(SELECT 1 FROM issues WHERE id=?1 AND project_id=?2 AND team_id=?3)",
                                params![old, id, team], |r| r.get::<_, bool>(0),
                            )? {
                                project = Some(id);
                            } else {
                                missing.project = Some(id);
                                self.warn(Omitted, why);
                            }
                        }
                        Err(e) => return Err(e),
                    }
                }
            }
            self.remember_missing("issue", &i.theirs, &missing)?;
            fits(Field::DueOn, &json!(i.due_on), Side::To)?;
            let (status, status_kind): (i64, String) = self.tx.conn
                .prepare_cached("SELECT s.id,s.kind FROM imported_ids m JOIN statuses s ON s.id=m.ours
                 WHERE m.source=?1 AND m.kind='status' AND m.theirs=?2 AND m.team_id=?3")?
                .query_row((self.source, &i.status, team), |r| {
                    Ok((r.get(0)?, r.get(1)?))
                })
                .optional()?
                .ok_or_else(|| invalid("Import the team's status first."))?;
            let finished =
                teams::finishes(&status_kind).then_some(i.finished_at.unwrap_or(i.updated_at));
            let author = self.author(&i.by)?;
            let was_named = old
                .map(|id| issues::issue_name(self.tx.conn, id))
                .transpose()?;
            let id = self.tx.conn.prepare_cached("INSERT INTO issues(id,team_id,number,title,description,type,area,status_id,priority,estimate,due_on,project_id,
                    board_order,outside,created_by,created_at,updated_at,finished_at,status_since)
                 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,coalesce(?19,?18,?16))
                 ON CONFLICT(id) DO UPDATE SET team_id=excluded.team_id,number=excluded.number,title=excluded.title,
                    description=excluded.description,type=excluded.type,area=excluded.area,status_id=excluded.status_id,
                    priority=excluded.priority,estimate=excluded.estimate,due_on=excluded.due_on,project_id=excluded.project_id,
                    board_order=excluded.board_order,outside=excluded.outside,created_by=excluded.created_by,
                    created_at=excluded.created_at,updated_at=excluded.updated_at,finished_at=excluded.finished_at,
                    status_since=coalesce(?19, CASE
                        WHEN issues.status_id=excluded.status_id OR
                            (issues.team_id<>excluded.team_id AND
                             (SELECT kind FROM statuses WHERE id=issues.status_id)=?20)
                        THEN issues.status_since ELSE coalesce(?18,?17) END)
                 WHERE emptied_at IS NULL RETURNING id")?.query_row(
                params![
                    old,
                    team,
                    i.number,
                    title,
                    i.description,
                    kind,
                    area,
                    status,
                    i.priority,
                    i.estimate,
                    i.due_on,
                    project,
                    i.order,
                    i.by.outside(i.outside),
                    author,
                    i.created_at,
                    i.updated_at,
                    finished,
                    i.status_since,
                    status_kind
                ],
                |r| r.get(0),
            )?;
            let now_named = issues::issue_name(self.tx.conn, id)?;
            if old.is_some() && i.due_on.is_some() {
                let starts: Option<String> = self.tx.conn.query_row("SELECT starts_on FROM issues WHERE id=?1", [id], |r| r.get(0))?;
                crate::edit::dates_in_order(&now_named, starts.as_deref(), i.due_on.as_deref())?;
            }
            if crate::moved_issues::once_called(self.tx.conn, &now_named)?
                .is_some_and(|other| other != id)
            {
                return Err(invalid("That number was already used. Check the old issue IDs."));
            }
            self.tx
                .conn
                .execute("DELETE FROM issue_aliases WHERE old=?1", [&now_named])?;
            self.tx.conn
                .prepare_cached("UPDATE teams SET next_number=max(next_number,?1) WHERE id=?2")?
                .execute([next(i.number)?, team])?;
            if old.is_some() {
                search::refresh_issue(self.tx.conn, id)?;
                self.tx.conn
                    .execute("DELETE FROM issue_labels WHERE issue_id=?1", [id])?;
                self.tx.conn
                    .execute("DELETE FROM issue_owners WHERE issue_id=?1", [id])?;
            } else {
                search::add_row(self.tx.conn, "issue", id, title, &i.description)?;
            }
            for alias in &i.aliases {
                let alias =
                    issues::shown_id(alias).ok_or_else(|| invalid("Check the old issue ID."))?;
                match issues::known_issue(self.tx.conn, &alias) {
                    Ok((found, _)) if found.id == id => continue,
                    Ok(_) => return Err(invalid("That old ID belongs to another issue.")),
                    Err(CoreError::NotFound(_)) => {}
                    Err(e) => return Err(e),
                }
                self.tx.conn.execute("INSERT INTO issue_aliases(old,issue_id) VALUES(?1,?2)", (&alias, id))?;
                // Looking up a current number takes precedence over an old one.
                if let Some((prefix, number)) = alias.rsplit_once('-')
                    && let Ok(number) = number.parse::<i64>()
                {
                    self.tx.conn.execute(
                        "UPDATE teams SET next_number=max(next_number,?1) WHERE prefix=?2",
                        (next(number)?, prefix),
                    )?;
                }
            }
            for label in labels { crate::labels::put_on(self.tx.conn, crate::labels::On::Issue(id), label)?; }
            #[derive(Clone, PartialEq, Eq, PartialOrd, Ord)]
            enum Holder {
                Owner,
                Crew(i64),
                Person(String),
            }
            let mut resolved_owners = Vec::with_capacity(i.owners.len());
            for by in &i.owners {
                resolved_owners.push(match by {
                    By::Owner => Holder::Owner,
                    By::Crew(crew) => {
                        self.author(by)?;
                        Holder::Crew(*crew)
                    }
                    By::System => return Err(invalid("Choose a person to own the issue.")),
                    By::Person(_) => Holder::Person(self.author(by)?),
                });
            }
            // Keep the last occurrence so a repeated owner counts once.
            let mut seen_owners = BTreeSet::new();
            let mut unique_owners = Vec::with_capacity(resolved_owners.len());
            for owner in resolved_owners.into_iter().rev() {
                if seen_owners.insert(owner.clone()) {
                    unique_owners.push(owner);
                }
            }
            unique_owners.reverse();
            let mut kept_assignments = Vec::new();
            for owner in unique_owners {
                let crew = match owner {
                    Holder::Owner => None,
                    Holder::Crew(crew) => Some(crew),
                    Holder::Person(who) => {
                        let name = crate::views::shown(self.tx.conn, who.clone())?;
                        let theirs = format!("assignment:{who}");
                        // The same assignment keeps its time. With another one its line would
                        // move, and a page of the history could show lines twice.
                        self.tx.conn.execute(
                            "INSERT INTO imported_history(source,issue_id,at,who,what,after,theirs)
                            VALUES(?1,?2,?3,'system','assigned',?4,?5)
                            ON CONFLICT(source,issue_id,theirs,what) WHERE emptied_at IS NULL
                            DO UPDATE SET after=excluded.after",
                            (self.source, id, i.updated_at, name, &theirs),
                        )?;
                        kept_assignments.push(theirs);
                        continue;
                    }
                };
                self.tx.conn.execute("INSERT INTO issue_owners(issue_id,crew_id) VALUES(?1,?2)", (id, crew))?;
            }
            if old.is_some() {
                self.tx.conn.execute(
                    "UPDATE imported_history SET who='',what='',before=NULL,after=NULL,theirs='',emptied_at=?2
                     WHERE source=?4 AND issue_id=?1 AND what='assigned' AND theirs LIKE 'assignment:%'
                       AND emptied_at IS NULL
                       AND theirs NOT IN (SELECT value FROM json_each(?3))",
                    (id, self.tx.now, serde_json::to_string(&kept_assignments)?, self.source),
                )?;
            }
            if let Some(was) = &was_named
                && was != &now_named
            {
                crate::prefs::take_drafts_along(self.tx, was, &now_named)?;
            }
            Ok(id)
        })
    }

    fn was_removed(&self, kind: &str, theirs: &str) -> Result<bool, CoreError> {
        Ok(self
            .tx
            .conn
            .prepare_cached(
                "SELECT EXISTS(SELECT 1 FROM import_removed WHERE source=?1 AND kind=?2 AND id=?3)",
            )?
            .query_row((self.source, kind, theirs), |r| r.get(0))?)
    }

    fn issue_ref(&self, theirs: &str) -> Result<Option<(i64, i64)>, CoreError> {
        if self.was_removed("issue", theirs)? {
            return Ok(None);
        }
        let found = self.known("issue", theirs)?;
        if self.removed("issue", found.0)? {
            return Ok(None);
        }
        if !issues::is_there(self.tx.conn, found.0)? {
            return Err(invalid(
                "The issue's team is in Trash. Try again after it's restored.",
            ));
        }
        Ok(Some(found))
    }

    fn parent(&self, pair: &ParentIn) -> Result<bool, CoreError> {
        if self.unchanged("parent", &pair.child, pair)? {
            return Ok(false);
        }
        let Some((id, team)) = self.issue_ref(&pair.child)? else {
            self.stays_away("parent", &pair.child);
            return Ok(false);
        };
        if self.claimed(id)? {
            return Ok(false);
        }
        let parent = if let Some(theirs) = &pair.parent {
            let Some((parent, _)) = self.issue_ref(theirs)? else {
                self.stays_away("parent", &pair.child);
                return Ok(false);
            };
            Some(parent)
        } else {
            None
        };
        // The first parent pass can come after somebody set a parent here.
        if self.changed_here("parent", id, 0)? {
            self.warn(
                KeptHere,
                format!(
                    "{} was changed here. Its parent stays as it is.",
                    issues::issue_name(self.tx.conn, id)?
                ),
            );
            return Ok(false);
        }
        let saved = self.save("parent", &pair.child, Some(team), pair, |_| {
            if let Some(parent) = parent {
                let issue = crate::things::Thing::find(
                    self.tx.conn,
                    &What::Issue(issues::issue_name(self.tx.conn, id)?),
                )?;
                crate::edit_issue::not_below(self.tx, &issue, parent)?;
            }
            self.tx.conn.execute(
                "UPDATE issues SET parent_id=?1 WHERE id=?2",
                params![parent, id],
            )?;
            Ok(id)
        })?;
        Ok(self.on_issues(saved, &[id]))
    }

    fn relation(&self, t: &RelationIn) -> Result<bool, CoreError> {
        if self.unchanged("relation", &t.theirs, t)? {
            return Ok(false);
        }
        // A missing end or a circle can go away. Try again, but only warn once.
        let before = self.stays.borrow().len();
        let saved = self.record("relation", &t.theirs, || self.save_relation(t))?;
        if saved {
            self.remember_missing("relation", &t.theirs, &Missing::default())?;
        } else if self.stays.borrow().len() > before {
            let first = self.tx.conn.execute(
                "INSERT INTO import_waiting(source,kind,theirs,relation_hash) VALUES(?1,'relation',?2,?3)
                 ON CONFLICT(source,kind,theirs) DO UPDATE SET relation_hash=excluded.relation_hash
                 WHERE relation_hash<>excluded.relation_hash",
                (self.source, &t.theirs, hash(t)?),
            )?;
            if first == 0 {
                self.stays.borrow_mut().truncate(before);
            } else {
                self.remembered.set(true);
            }
        }
        Ok(saved)
    }

    fn save_relation(&self, t: &RelationIn) -> Result<bool, CoreError> {
        let (Some((from, team)), Some((to, _))) =
            (self.issue_ref(&t.from)?, self.issue_ref(&t.to)?)
        else {
            self.stays_away("relation", &t.theirs);
            return Ok(false);
        };
        let saved = self.save("relation", &t.theirs, Some(team), t, |old| {
            if from == to {
                return Err(invalid("Choose two different issues."));
            }
            if let Some(id) = old {
                self.tx
                    .conn
                    .execute("DELETE FROM relations WHERE id=?1", [id])?;
            }
            crate::relations::check_circle(self.tx.conn, &t.kind, from, to)?;
            Ok(self.tx.conn.query_row(
                "INSERT INTO relations(id,from_id,to_id,kind) VALUES(?1,?2,?3,?4) RETURNING id",
                (old, from, to, &t.kind),
                |r| r.get(0),
            )?)
        })?;
        Ok(self.on_issues(saved, &[from, to]))
    }

    fn comment(&self, c: &CommentIn) -> Result<bool, CoreError> {
        if self.unchanged("comment", &c.theirs, c)? {
            return Ok(false);
        }
        let Some((issue, team)) = self.issue_ref(&c.issue)? else {
            self.stays_away("comment", &c.theirs);
            return Ok(false);
        };
        let saved = self.save("comment", &c.theirs, Some(team), c, |old| {
            at_most(sizes::WHOLE, &c.body, "A comment", sizes::ATTACH)?;
            let author = self.author(&c.by)?;
            let id = self.tx.conn.prepare_cached("INSERT INTO comments(id,issue_id,author,body,outside,at) VALUES(?1,?2,?3,?4,?5,?6)
            ON CONFLICT(id) DO UPDATE SET issue_id=excluded.issue_id,author=excluded.author,body=excluded.body,
            outside=excluded.outside,at=excluded.at WHERE emptied_at IS NULL RETURNING id")?.query_row(
                params![old, issue, author, c.body, c.by.outside(c.outside), c.at],
                |r| r.get(0),
            )?;
            crate::named_in::comment(self.tx.conn, issue, id, &c.body, c.at)?;
            if old.is_some() {
                search::refresh_comment(self.tx.conn, id, &c.body)?;
            } else {
                search::add_row(self.tx.conn, "comment", id, "", &c.body)?;
            }
            Ok(id)
        })?;
        Ok(self.on_issues(saved, &[issue]))
    }

    fn link(&self, l: &LinkIn) -> Result<bool, CoreError> {
        if self.unchanged("link", &l.theirs, l)? {
            return Ok(false);
        }
        let Some((issue, team)) = self.issue_ref(&l.issue)? else {
            self.stays_away("link", &l.theirs);
            return Ok(false);
        };
        let saved = self.save("link", &l.theirs, Some(team), l, |old| {
            crate::links::check(&l.url, &l.title)?;
            if let Some(text) = &l.subtitle {
                one_line(text, "A link's subtitle")?;
                at_most(sizes::LINE,text,"A link's subtitle",SHORTER)?;
            }
            Ok(self.tx.conn.query_row(
                "INSERT INTO links(id,issue_id,url,title,subtitle,author,outside,at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)
            ON CONFLICT(id) DO UPDATE SET issue_id=excluded.issue_id,url=excluded.url,title=excluded.title,subtitle=excluded.subtitle,
            author=excluded.author,outside=excluded.outside,at=excluded.at WHERE emptied_at IS NULL RETURNING id",
                params![
                    old,
                    issue,
                    l.url,
                    l.title,
                    l.subtitle,
                    self.author(&l.by)?,
                    l.by.outside(l.outside),
                    l.at
                ],
                |r| r.get(0),
            )?)
        })?;
        Ok(self.on_issues(saved, &[issue]))
    }

    fn past(&self, h: &PastIn) -> Result<usize, CoreError> {
        one_line(&h.what, "A history entry")?;
        let mut shortened = false;
        let mut cut = |text: &str| {
            if text.len() > sizes::WHOLE
                && let Some((at, _)) = text.char_indices().nth(sizes::WHOLE)
            {
                shortened = true;
                return text[..at].to_owned();
            }
            text.to_owned()
        };
        let what = cut(&h.what);
        // One source event can supply several lines. Keep no words from
        // the heading in the key that survives emptying.
        let key = nonlinear_wire::hex(&hash(&(&h.issue, &h.theirs, &what))?);
        if self.unchanged("history", &key, h)? {
            return Ok(0);
        }
        let Some((issue, team)) = self.issue_ref(&h.issue)? else {
            self.stays_away("history", &h.theirs);
            return Ok(0);
        };
        let before = h.before.as_deref().map(&mut cut);
        let after = h.after.as_deref().map(&mut cut);
        if shortened {
            let id = crate::given_back(&search::one_line(&h.theirs));
            self.warn(
                Notice,
                format!("History entry {id:?} was shortened. See the original for the rest."),
            );
        }
        let saved = self.save("history", &key, Some(team), h, |_| {
            Ok(self.tx.conn.prepare_cached(
                "INSERT INTO imported_history(source,issue_id,at,who,what,before,after,outside,theirs)
                 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)
                 ON CONFLICT(source,issue_id,theirs,what) WHERE emptied_at IS NULL
                 DO UPDATE SET at=excluded.at,who=excluded.who,
                    before=excluded.before,after=excluded.after,outside=excluded.outside RETURNING id"
            )?.query_row(params![self.source, issue, h.at, self.author(&h.by)?, what, before, after,
                h.by.outside(h.outside), h.theirs], |r|r.get(0))?)
        })?;
        Ok(usize::from(self.on_issues(saved, &[issue])))
    }

    fn file(
        &self,
        dir: &std::path::Path,
        f: &FileIn,
        checked: Option<u64>,
    ) -> Result<bool, CoreError> {
        if self.unchanged("file", &f.theirs, f)? {
            return Ok(false);
        }
        let Some((issue, team)) = self.issue_ref(&f.issue)? else {
            self.stays_away("file", &f.theirs);
            return Ok(false);
        };
        let saved = self.save("file", &f.theirs, Some(team), f, |old| {
            let author = self.author(&f.by)?;
            crate::files::import_file(self.tx, dir, issue, old, f, &author, checked)
        })?;
        Ok(self.on_issues(saved, &[issue]))
    }
}

fn imported_color(color: Option<&str>) -> Result<Option<&str>, CoreError> {
    let color = projects::clean_color(color)?;
    if color.is_some_and(|s| {
        !s.strip_prefix('#').is_some_and(|hex| {
            matches!(hex.len(), 3 | 4 | 6 | 8) && hex.bytes().all(|b| b.is_ascii_hexdigit())
        })
    }) {
        return Err(invalid("Use a hex color such as #336699."));
    }
    Ok(color)
}

fn next(number: i64) -> Result<i64, CoreError> {
    number
        .checked_add(1)
        .filter(|n| *n > 0)
        .ok_or_else(|| invalid("Check the highest issue number."))
}
