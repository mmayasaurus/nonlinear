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

#[derive(Clone, Default, Serialize)]
pub struct Batch {
    pub source: String,
    pub teams: Vec<TeamIn>,
    pub statuses: Vec<StatusIn>,
    pub labels: Vec<LabelIn>,
    pub people: Vec<PersonIn>,
    pub projects: Vec<ProjectIn>,
    pub issues: Vec<IssueIn>,
    pub relations: Vec<RelationIn>,
    pub comments: Vec<CommentIn>,
    pub links: Vec<LinkIn>,
    pub history: Vec<PastIn>,
    pub files: Vec<FileIn>,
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
    pub parent: Option<String>,
    pub order: f64,
    pub labels: Vec<String>,
    pub aliases: Vec<String>,
    pub owners: Vec<By>,
    pub by: By,
    pub created_at: Ms,
    pub updated_at: Ms,
    pub finished_at: Option<Ms>,
    pub outside: bool,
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
}

#[derive(Serialize)]
pub struct RawPage {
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

fn invalid(why: &str) -> CoreError {
    CoreError::Invalid(why.into())
}

fn hash(value: &impl Serialize) -> Result<Vec<u8>, CoreError> {
    Ok(Sha256::digest(serde_json::to_vec(value)?).to_vec())
}

impl Store {
    pub fn keep_raw(&self, ctx: &Ctx, page: &RawPage) -> Result<(), CoreError> {
        owner(ctx)?;
        let kind = &page.kind;
        one_line(kind, "The kind of record")?;
        let records = page
            .records
            .iter()
            .map(|(id, v)| {
                if v["id"].as_str() != Some(id) || id.is_empty() {
                    return Err(invalid("A record has the wrong ID. Fetch the page again."));
                }
                Ok((id, serde_json::to_string(v)?))
            })
            .collect::<Result<Vec<_>, CoreError>>()?;
        self.write(ctx, "keep_raw", &(kind, hash(page)?), |tx| {
            let mut insert = tx.conn.prepare("INSERT INTO linear_raw(kind,id,json,fetched_at) VALUES(?1,?2,?3,?4)
                ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,fetched_at=excluded.fetched_at")?;
            for (id, text) in &records {
                insert.execute((kind, id, text, tx.now))?;
            }
            tx.conn.execute(
                "INSERT INTO linear_marks(kind,of,cursor,done) VALUES(?1,?2,?3,?4)
                ON CONFLICT(kind,of) DO UPDATE SET cursor=excluded.cursor,done=excluded.done",
                (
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
                json!({"kind":kind,"count":records.len()}),
            )
        })
    }

    pub fn raw(&self, kind: &str) -> Result<Vec<(String, Value)>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT id,json FROM linear_raw WHERE kind=?1 ORDER BY json ->> 'number',id",
            )?;
            let mut rows = statement.query([kind])?;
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

    pub fn raw_record(&self, kind: &str, id: &str) -> Result<Option<Value>, CoreError> {
        self.read(|conn| {
            let text: Option<String> = conn
                .query_row(
                    "SELECT json FROM linear_raw WHERE kind=?1 AND id=?2",
                    (kind, id),
                    |r| r.get(0),
                )
                .optional()?;
            Ok(text.map(|s| serde_json::from_str(&s)).transpose()?)
        })
    }

    pub fn raw_marks(&self) -> Result<Vec<RawMark>, CoreError> {
        self.read(|conn| {
            let mut statement =
                conn.prepare("SELECT kind,of,cursor,done FROM linear_marks ORDER BY kind,of")?;
            Ok(statement
                .query_map([], |r| {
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

    pub fn ours(&self, kind: &str, theirs: &str, team: i64) -> Result<Option<i64>, CoreError> {
        self.read(|conn| {
            Ok(conn
                .query_row("SELECT ours FROM imported_ids WHERE kind=?1 AND theirs=?2 AND (team_id=?3 OR team_id IS NULL)
            ORDER BY team_id DESC LIMIT 1", (kind, theirs, team), |r| r.get(0))
                .optional()?)
        })
    }
}

fn record_error(kind: &str, id: &str, error: CoreError) -> CoreError {
    let id = crate::given_back(&search::one_line(id));
    match error {
        CoreError::Invalid(why) | CoreError::NotFound(why) => {
            CoreError::Invalid(format!("Check the {kind} {id:?}. {why}"))
        }
        CoreError::Internal(why) if why == crate::error::AGAINST_A_RULE => CoreError::Invalid(
            format!("Check the {kind} {id:?}. It conflicts with another record."),
        ),
        other => other,
    }
}

struct Copying<'a> {
    conn: &'a Connection,
    source: &'a str,
}

impl Copying<'_> {
    fn known(&self, kind: &str, theirs: &str) -> Result<(i64, i64), CoreError> {
        self.conn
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
                crate::people::person(self.conn, &json!(id))?.can_be_chosen()?;
                Actor::Crew(*id).author()
            }
            By::Person(theirs) => {
                let id: i64 = self
                    .conn
                    .prepare_cached("SELECT id FROM people WHERE source=?1 AND theirs=?2")?
                    .query_row((self.source, theirs), |r| r.get(0))
                    .optional()?
                    .ok_or_else(|| invalid("Import the missing person first."))?;
                Ok(format!("person:{id}"))
            }
        }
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
        let old: Option<(i64, i64, Vec<u8>)> = self
            .conn
            .prepare_cached("SELECT rowid,ours,hash FROM imported_ids WHERE source=?1 AND kind=?2 AND theirs=?3 AND (NOT ?4 OR team_id IS ?5)")?
            .query_row((self.source, kind, theirs, scoped, team), |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .optional()?;
        if old.as_ref().is_some_and(|(_, _, d)| *d == digest) {
            return Ok(None);
        }
        let id = save(old.as_ref().map(|(_, id, _)| *id))?;
        let team = if kind == "team" { Some(id) } else { team };
        if let Some((row, _, _)) = old {
            self.conn
                .prepare_cached(
                    "UPDATE imported_ids SET ours=?1,team_id=?2,hash=?3 WHERE rowid=?4",
                )?
                .execute((id, team, digest, row))?;
        } else {
            self.conn.prepare_cached("INSERT INTO imported_ids(source,kind,theirs,team_id,ours,hash) VALUES(?1,?2,?3,?4,?5,?6)")?.execute((
                self.source,
                kind,
                theirs,
                team,
                id,
                digest,
            ))?;
        }
        Ok(Some(id))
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
        one_line(&batch.source, "The source")?;
        if batch.source.trim().is_empty() {
            return Err(invalid("Name the source of the import."));
        }
        // File reads and the request hash can take longer than the database change.
        let checked = batch
            .files
            .iter()
            .map(|file| {
                self.checked(&file.sha)
                    .map_err(|e| record_error("file", &file.theirs, e))
            })
            .collect::<Result<Vec<_>, _>>()?;
        self.write(
            ctx,
            "import",
            &(&batch.source, "batch", hash(&batch)?),
            |tx| {
                let copy = Copying {
                    conn: tx.conn,
                    source: &batch.source,
                };
                let mut result = Imported::default();
                let mut touched = BTreeSet::new();
                for team in &batch.teams {
                    let id = copy
                        .team(team)
                        .map_err(|e| record_error("team", &team.theirs, e))?;
                    if let Some(id) = id {
                        touched.insert(id);
                        result.changed += 1;
                    }
                }
                for status in &batch.statuses {
                    if let Some(team) = copy
                        .status(status)
                        .map_err(|e| record_error("status", &status.theirs, e))?
                    {
                        touched.insert(team);
                        result.changed += 1;
                    }
                }
                for team in touched {
                    copy.fill_statuses(team)?;
                }
                for label in &batch.labels {
                    if copy
                        .label(label)
                        .map_err(|e| record_error("label", &label.theirs, e))?
                    {
                        result.changed += 1;
                    }
                }
                for person in &batch.people {
                    result.changed += copy
                        .person(person)
                        .map_err(|e| record_error("person", &person.theirs, e))?;
                }
                for project in &batch.projects {
                    if copy
                        .project(project, &mut result.warnings)
                        .map_err(|e| record_error("project", &project.theirs, e))?
                    {
                        result.changed += 1;
                    }
                }
                // A parent may stand later on the same page.
                let mut parents = Vec::new();
                for issue in &batch.issues {
                    if let Some(id) = copy
                        .issue(issue)
                        .map_err(|e| record_error("issue", &issue.theirs, e))?
                    {
                        if let Some(parent) = &issue.parent {
                            parents.push((issue, id, parent));
                        }
                        result.changed += 1;
                    }
                }
                for (issue, id, parent) in parents {
                    copy.parent(tx, id, parent)
                        .map_err(|e| record_error("issue", &issue.theirs, e))?;
                }
                for tie in &batch.relations {
                    if copy
                        .relation(tie)
                        .map_err(|e| record_error("relation", &tie.theirs, e))?
                    {
                        result.changed += 1;
                    }
                }
                for comment in &batch.comments {
                    if copy
                        .comment(comment)
                        .map_err(|e| record_error("comment", &comment.theirs, e))?
                    {
                        result.changed += 1;
                    }
                }
                for link in &batch.links {
                    if copy
                        .link(link)
                        .map_err(|e| record_error("link", &link.theirs, e))?
                    {
                        result.changed += 1;
                    }
                }
                for line in &batch.history {
                    result.changed += copy
                        .past(line)
                        .map_err(|e| record_error("history", &line.theirs, e))?;
                }
                for (file, checked) in batch.files.iter().zip(checked) {
                    if copy
                        .file(tx, self.dir(), file, checked)
                        .map_err(|e| record_error("file", &file.theirs, e))?
                    {
                        result.changed += 1;
                    }
                }
                if result.changed > 0 {
                    tx.event(
                        "import.batch",
                        None,
                        Value::Null,
                        json!({"count":result.changed}),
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
            self.conn
                .query_row(
                    "INSERT INTO teams(id,prefix,name,next_number,proof_rules) VALUES(?1,?2,?3,?4,?5)
                ON CONFLICT(id) DO UPDATE SET name=excluded.name,prefix=excluded.prefix,
                next_number=max(teams.next_number,excluded.next_number) WHERE emptied_at IS NULL RETURNING id",
                    params![old, prefix, name, next(t.highest)?, teams::PROOF_RULES],
                    |r| r.get(0),
                )
                .map_err(Into::into)
        })
    }

    fn status(&self, s: &StatusIn) -> Result<Option<i64>, CoreError> {
        let team = self.known("team", &s.team)?.0;
        let id = self.save("status", &s.theirs, Some(team), s, |old| {
            let name = crate::crew::readable_name(&s.name)?;
            // Keep issues on the same status when its real name arrives on a later page.
            let old = match old {
                Some(id) => Some(id),
                None => self
                    .conn
                    .query_row("SELECT id FROM statuses WHERE team_id=?1 AND kind=?2
                     AND NOT EXISTS(SELECT 1 FROM imported_ids WHERE kind='status' AND ours=statuses.id)", (team, &s.kind), |r| r.get(0))
                    .optional()?,
            };
            // A generated name must give way when a later page brings the real one.
            let fallback: Option<i64> = self
                .conn
                .query_row("SELECT id FROM statuses WHERE team_id=?1 AND name=?2
                AND NOT EXISTS(SELECT 1 FROM imported_ids WHERE kind='status' AND ours=statuses.id)", (team, &name), |r| r.get(0))
                .optional()?;
            if let Some(id) = fallback.filter(|id| Some(*id) != old) {
                self.conn.execute(
                    "UPDATE statuses SET name=?1 WHERE id=?2",
                    (self.free_name(team, &name)?, id),
                )?;
            }
            Ok(self
                .conn
                .query_row("INSERT INTO statuses(id,team_id,name,kind,position) VALUES(?1,?2,?3,?4,?5)
                ON CONFLICT(id) DO UPDATE SET name=excluded.name,kind=excluded.kind,position=excluded.position,hidden=0 RETURNING id", params![old, team, name, s.kind, s.position], |r| {
                    r.get(0)
                })?)
        })?;
        Ok(id.map(|_| team))
    }

    fn free_name(&self, team: i64, base: &str) -> Result<String, CoreError> {
        let mut name = base.to_owned();
        let mut n = 1;
        while self.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM statuses WHERE team_id=?1 AND name=?2)",
            (team, &name),
            |r| r.get::<_, bool>(0),
        )? {
            n += 1;
            name = format!("{base} {n}");
        }
        Ok(name)
    }

    fn fill_statuses(&self, team: i64) -> Result<(), CoreError> {
        for (base, kind, hidden) in teams::STATUSES {
            let name = self.free_name(team, base)?;
            self.conn.execute(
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
        if self.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM people WHERE source=?1 AND theirs=?2 AND name=?3)",
            (self.source, &p.theirs, &p.name),
            |r| r.get::<_, bool>(0),
        )? {
            return Ok(0);
        }
        Ok(self.conn.execute(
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
        Ok(self
            .save("label", &l.theirs, team, l, |old| {
                let (group, name) = crate::label_names::clean_label(l.group.as_deref(), &l.name)?;
                let color = projects::clean_color(l.color.as_deref())?;
                Ok(self.conn.query_row(
                    "INSERT INTO labels(id,team_id,grp,pick_one,name,color) VALUES(?1,?2,?3,?4,?5,?6)
                ON CONFLICT(id) DO UPDATE SET grp=excluded.grp,pick_one=excluded.pick_one,name=excluded.name,color=excluded.color
                WHERE emptied_at IS NULL RETURNING id",
                    params![old, team, group, l.pick_one, name, color],
                    |r| r.get(0),
                )?)
            })?
            .is_some())
    }

    fn labels(&self, on: crate::labels::On, team: i64, labels: &[String]) -> Result<(), CoreError> {
        let mut groups = BTreeSet::new();
        for label in labels {
            let (id, group): (i64, Option<String>) = self
                .conn
                .query_row("SELECT l.id,iif(l.pick_one,l.grp,NULL) FROM imported_ids m JOIN labels l ON l.id=m.ours
                 WHERE m.kind='label' AND m.source=?1 AND m.theirs=?2 AND (m.team_id=?3 OR m.team_id IS NULL)
                 AND l.trashed_at IS NULL ORDER BY m.team_id DESC LIMIT 1", (self.source, label, team), |r| {
                    Ok((r.get(0)?, r.get(1)?))
                })
                .optional()?
                .ok_or_else(|| invalid("Import the team's label first."))?;
            if group.is_some_and(|name| !groups.insert(nonlinear_wire::name_key(&name))) {
                return Err(invalid("Choose only one label in this group."));
            }
            crate::labels::put_on(self.conn, on, id)?;
        }
        Ok(())
    }

    fn project(&self, p: &ProjectIn, warnings: &mut Vec<String>) -> Result<bool, CoreError> {
        let teams = p
            .teams
            .iter()
            .map(|t| self.known("team", t).map(|v| v.0))
            .collect::<Result<Vec<_>, _>>()?;
        let (&lead, others) = teams
            .split_first()
            .ok_or_else(|| invalid("Choose a team for the project."))?;
        let saved = self.save("project", &p.theirs, Some(lead), p, |old| {
            let state = p.state.as_deref().unwrap_or("planned");
            fits(Field::State, &json!(state), Side::To)?;
            fits(Field::StartsOn, &json!(p.starts_on), Side::To)?;
            fits(Field::DueOn, &json!(p.due_on), Side::To)?;
            issues::fits_priority(p.priority)?;
            if let Some(id) = p.lead {
                self.author(&By::Crew(id))?;
            }
            let name = crate::crew::readable_name(&p.name)?;
            let color = projects::clean_color(p.color.as_deref())?;
            at_most(sizes::WHOLE, &p.goal, "A project goal", SHORTER)?;
            let id = self.conn.query_row(
                "INSERT INTO projects(id,team_id,name,goal,state,priority,lead_crew_id,color,starts_on,due_on)
                VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) ON CONFLICT(id) DO UPDATE SET team_id=excluded.team_id,
                name=excluded.name,goal=excluded.goal,state=excluded.state,priority=excluded.priority,lead_crew_id=excluded.lead_crew_id,
                color=excluded.color,starts_on=excluded.starts_on,due_on=excluded.due_on WHERE emptied_at IS NULL RETURNING id",
                params![old, lead, name, p.goal, state, p.priority, p.lead, color, p.starts_on, p.due_on],
                |r| r.get(0),
            )?;
            if old.is_some() {
                self.conn
                    .execute("DELETE FROM project_teams WHERE project_id=?1", [id])?;
                self.conn
                    .execute("DELETE FROM project_labels WHERE project_id=?1", [id])?;
            }
            for other in others {
                self.conn.execute(
                    "INSERT INTO project_teams(project_id,team_id) VALUES(?1,?2)",
                    [id, *other],
                )?;
            }
            self.labels(crate::labels::On::Project(id), lead, &p.labels)?;
            let left: i64 = self.conn.query_row(
                "SELECT count(*) FROM issues WHERE project_id=?1 AND team_id<>?2
                AND team_id NOT IN (SELECT team_id FROM project_teams WHERE project_id=?1)",
                [id, lead],
                |r| r.get(0),
            )?;
            if left > 0 {
                warnings.push(format!(
                    "Project {id} still has {left} issues from teams that left. Check their projects."
                ));
            }
            Ok(id)
        })?;
        Ok(saved.is_some())
    }

    fn issue(&self, i: &IssueIn) -> Result<Option<i64>, CoreError> {
        let team = self.known("team", &i.team)?.0;
        self.save("issue", &i.theirs, Some(team), i, |old| {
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
            let area = issues::clean_area(i.area.as_deref())?;
            fits(Field::DueOn, &json!(i.due_on), Side::To)?;
            let project = i
                .project
                .as_ref()
                .map(|p| self.known("project", p).map(|v| v.0))
                .transpose()?;
            if let Some(p) = project {
                projects::in_this_team(self.conn, p, Some(team), "this issue")?;
            }
            let (status, status_kind): (i64, String) = self
                .conn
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
            let id = self.conn.prepare_cached("INSERT INTO issues(id,team_id,number,title,description,type,area,status_id,priority,estimate,due_on,project_id,
                    board_order,outside,created_by,created_at,updated_at,finished_at)
                 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)
                 ON CONFLICT(id) DO UPDATE SET team_id=excluded.team_id,number=excluded.number,title=excluded.title,
                    description=excluded.description,type=excluded.type,area=excluded.area,status_id=excluded.status_id,
                    priority=excluded.priority,estimate=excluded.estimate,due_on=excluded.due_on,project_id=excluded.project_id,
                    parent_id=NULL,board_order=excluded.board_order,outside=excluded.outside,created_by=excluded.created_by,
                    created_at=excluded.created_at,updated_at=excluded.updated_at,finished_at=excluded.finished_at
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
                    finished
                ],
                |r| r.get(0),
            )?;
            if crate::moved_issues::once_called(self.conn, &issues::issue_name(self.conn, id)?)?
                .is_some_and(|other| other != id)
            {
                return Err(invalid("That number was already used. Check the old issue IDs."));
            }
            self.conn
                .prepare_cached("UPDATE teams SET next_number=max(next_number,?1) WHERE id=?2")?
                .execute([next(i.number)?, team])?;
            if old.is_some() {
                search::refresh_issue(self.conn, id)?;
                self.conn
                    .execute("DELETE FROM issue_labels WHERE issue_id=?1", [id])?;
                self.conn
                    .execute("DELETE FROM issue_owners WHERE issue_id=?1", [id])?;
                self.conn.execute("DELETE FROM imported_history WHERE issue_id=?1 AND what='assigned' AND theirs LIKE 'assignment:%'", [id])?;
            } else {
                search::add_row(self.conn, "issue", id, title, &i.description)?;
            }
            for alias in &i.aliases {
                let alias =
                    issues::shown_id(alias).ok_or_else(|| invalid("Check the old issue ID."))?;
                match issues::known_issue(self.conn, &alias) {
                    Ok((found, _)) if found.id == id => continue,
                    Ok(_) => return Err(invalid("That old ID belongs to another issue.")),
                    Err(CoreError::NotFound(_)) => {}
                    Err(e) => return Err(e),
                }
                self.conn.execute("INSERT INTO issue_aliases(old,issue_id) VALUES(?1,?2)", (&alias, id))?;
                // Looking up a current number takes precedence over an old one.
                if let Some((prefix, number)) = alias.rsplit_once('-')
                    && let Ok(number) = number.parse::<i64>()
                {
                    self.conn.execute(
                        "UPDATE teams SET next_number=max(next_number,?1) WHERE prefix=?2",
                        (next(number)?, prefix),
                    )?;
                }
            }
            self.labels(crate::labels::On::Issue(id), team, &i.labels)?;
            for by in &i.owners {
                let crew = match by {
                    By::Owner => None,
                    By::Crew(crew) => {
                        self.author(by)?;
                        Some(*crew)
                    }
                    By::System => return Err(invalid("Choose a person to own the issue.")),
                    By::Person(_) => {
                        let who = self.author(by)?;
                        let name = crate::views::shown(self.conn, who.clone())?;
                        self.conn.execute(
                            "INSERT INTO imported_history(issue_id,at,who,what,after,theirs)
                            VALUES(?1,?2,'system','assigned',?3,?4)",
                            (id, i.updated_at, name, format!("assignment:{who}")),
                        )?;
                        continue;
                    }
                };
                self.conn.execute("INSERT INTO issue_owners(issue_id,crew_id) VALUES(?1,?2)", (id, crew))?;
            }
            Ok(id)
        })
    }

    fn parent(&self, tx: &Tx, id: i64, parent: &str) -> Result<(), CoreError> {
        let parent = self.known("issue", parent)?.0;
        let issue = crate::things::Thing::find(
            self.conn,
            &What::Issue(issues::issue_name(self.conn, id)?),
        )?;
        crate::edit_issue::not_below(tx, &issue, parent)?;
        self.conn
            .execute("UPDATE issues SET parent_id=?1 WHERE id=?2", [parent, id])?;
        Ok(())
    }

    fn relation(&self, t: &RelationIn) -> Result<bool, CoreError> {
        let (from, team) = self.known("issue", &t.from)?;
        let to = self.known("issue", &t.to)?.0;
        Ok(self
            .save("relation", &t.theirs, Some(team), t, |old| {
                if from == to {
                    return Err(invalid("Choose two different issues."));
                }
                if let Some(id) = old {
                    self.conn
                        .execute("DELETE FROM relations WHERE id=?1", [id])?;
                }
                if t.kind == "blocks"
                    && crate::relations::blocking_chain(self.conn, to, from)?.is_some()
                {
                    return Err(invalid(
                        "These issues would block each other. Check the relation.",
                    ));
                }
                Ok(self.conn.query_row(
                    "INSERT INTO relations(id,from_id,to_id,kind) VALUES(?1,?2,?3,?4) RETURNING id",
                    (old, from, to, &t.kind),
                    |r| r.get(0),
                )?)
            })?
            .is_some())
    }

    fn comment(&self, c: &CommentIn) -> Result<bool, CoreError> {
        let (issue, team) = self.known("issue", &c.issue)?;
        Ok(self
            .save("comment", &c.theirs, Some(team), c, |old| {
                at_most(sizes::WHOLE, &c.body, "A comment", sizes::ATTACH)?;
                let author = self.author(&c.by)?;
                let id = self.conn.prepare_cached("INSERT INTO comments(id,issue_id,author,body,outside,at) VALUES(?1,?2,?3,?4,?5,?6)
                ON CONFLICT(id) DO UPDATE SET issue_id=excluded.issue_id,author=excluded.author,body=excluded.body,
                outside=excluded.outside,at=excluded.at WHERE emptied_at IS NULL RETURNING id")?.query_row(
                    params![old, issue, author, c.body, c.by.outside(c.outside), c.at],
                    |r| r.get(0),
                )?;
                if old.is_some() {
                    search::refresh_comment(self.conn, id, &c.body)?;
                } else {
                    search::add_row(self.conn, "comment", id, "", &c.body)?;
                }
                Ok(id)
            })?
            .is_some())
    }

    fn link(&self, l: &LinkIn) -> Result<bool, CoreError> {
        let (issue, team) = self.known("issue", &l.issue)?;
        Ok(self
            .save("link", &l.theirs, Some(team), l, |old| {
                crate::links::check(&l.url, &l.title)?;
                if let Some(text) = &l.subtitle {
                    one_line(text, "A link's subtitle")?;
                }
                Ok(self.conn.query_row(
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
            })?
            .is_some())
    }

    fn past(&self, h: &PastIn) -> Result<usize, CoreError> {
        let issue = self.known("issue", &h.issue)?.0;
        one_line(&h.what, "A history entry")?;
        Ok(self.conn.prepare_cached("INSERT INTO imported_history(issue_id,at,who,what,before,after,outside,theirs)
            SELECT ?1,?2,?3,?4,?5,?6,?7,?8 WHERE NOT EXISTS (
                SELECT 1 FROM imported_history WHERE issue_id=?1 AND theirs=?8 AND what=?4
                AND (at,who,before,after,outside) IS (?2,?3,?5,?6,?7))
            ON CONFLICT(issue_id,theirs,what) DO UPDATE SET at=excluded.at,who=excluded.who,before=excluded.before,
                after=excluded.after,outside=excluded.outside")?.execute(params![
            issue,
            h.at,
            self.author(&h.by)?,
            h.what,
            h.before,
            h.after,
            h.by.outside(h.outside),
            h.theirs
        ])?)
    }

    fn file(
        &self,
        tx: &Tx,
        dir: &std::path::Path,
        f: &FileIn,
        checked: Option<u64>,
    ) -> Result<bool, CoreError> {
        let (issue, team) = self.known("issue", &f.issue)?;
        Ok(self
            .save("file", &f.theirs, Some(team), f, |old| {
                let author = self.author(&f.by)?;
                crate::files::import_file(tx, dir, issue, old, f, &author, checked)
            })?
            .is_some())
    }
}

fn next(number: i64) -> Result<i64, CoreError> {
    number
        .checked_add(1)
        .filter(|n| *n > 0)
        .ok_or_else(|| invalid("Check the highest issue number."))
}
