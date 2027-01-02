//! The settings of a team and of its statuses. Rules go by the kind of a status, so its
//! name, its place and whether it shows are the owner's to choose.

use std::collections::BTreeMap;

use nonlinear_wire::{WhoChecks, WhoChecksLine, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::crew::readable_name;
use crate::edit::nobody_knows;
use crate::edit_forms::{object, texts};
use crate::edit_rules::Rule;
use crate::issues::{clean_type, one_line, optional};
use crate::proof::{EVERY_TYPE, WHOLE_TEAM};
use crate::pulls::{forget_unlinked, is_repo_name};
use crate::sizes::{LINE, SHORTER, at_most};
use crate::teams::{known_kind, team_id};
use crate::things::{Thing, begin};
use crate::{Actor, Change, CoreError, Ctx, Field, Store, Tx, What};

/// The kinds that Nonlinear puts issues into by itself. One status of each has to show.
const NEEDED: [&str; 4] = ["todo", "progress", "needs_check", "done"];
/// The repositories that a team can have, and the types that its rules can name.
const REPOS: usize = 100;
const TYPES: usize = 100;

impl Store {
    /// Adds a status of a kind to a team, right after the last one of that kind, and
    /// gives back its number. Owner only.
    pub fn add_status(
        &self,
        ctx: &Ctx,
        team: &str,
        name: &str,
        kind: &str,
    ) -> Result<i64, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner adds a status to a team. Leave a comment on an issue if there \
                 should be one."
                    .into(),
            ));
        }
        known_kind(kind)?;
        let asked = (team, name, kind);
        let name = readable_name(name)?;
        self.write(ctx, "add_status", &asked, |tx| {
            let team = team_id(tx.conn, team)?;
            free_name(tx.conn, team, &name, None)?;
            let mut order = statuses(tx.conn, team)?;
            let after = order.iter().rposition(|status| status.kind == kind);
            tx.conn.execute(
                "INSERT INTO statuses(team_id, name, kind, position, can_trash) VALUES(?1, ?2, ?3, 0, 1)",
                params![team, name, kind],
            )?;
            let id = tx.conn.last_insert_rowid();
            let new = Status {
                id,
                name: name.clone(),
                kind: kind.into(),
                hidden: false,
            };
            order.insert(after.map_or(order.len(), |last| last + 1), new);
            save_order(tx.conn, &order)?;
            tx.event(
                "status.add",
                None,
                Value::Null,
                json!({ "status": id, "team": team, "name": name, "kind": kind }),
            )?;
            Ok(id)
        })
    }
}

// ---- Teams ----

fn team_column(field: Field) -> Option<&'static str> {
    Some(match field {
        Field::Name => "name",
        Field::ProofRules => "proof_rules",
        Field::Cycles => "cycles",
        Field::Estimates => "estimates",
        Field::Reviewers => "reviewers",
        Field::Repos => "repos",
        Field::RelatedByName => "related_by_name",
        _ => return None,
    })
}

/// Which settings on the team itself can be shared. Who checks the team's work is a
/// permission. What is set for a type of work goes along: see `copy_settings`.
pub(crate) fn goes_along(setting: Field) -> bool {
    use Field::*;
    match setting {
        ProofRules | RelatedByName | Estimates => true,
        Reviewers | Cycles | Cycle | Name | WhoChecks | Repos => false,
        // Fields of other things, not settings on the team.
        Title | Description | Type | Area | Status | Priority | Estimate | DueOn | Project
        | Parent | ProofLevel | Touches | Owners | Labels | DoneMeans | Order | Flagged
        | NotStuck | Goal | Color | Lead | StartsOn | Health | Agreement | Orchestrator
        | ShownName | OrchestratorFace | OrchestratorModel | OrchestratorTuning | State
        | Hidden | Position | Group | PickOne | Portrait | Family | Strengths | Account | Teams
        | Text | CheckedBy | CheckAgainOn | Own | Body | Picked | Links | Look | Milestone
        | WaitsFor => false,
    }
}

/// Gives a new team what another one has. Says whether who checks was set for a type of
/// work there: those lines come along, and the ones for a project don't, because a project is
/// one team's. The new team's own line stays the first choice.
pub(crate) fn copy_settings(tx: &Tx, source: i64, team: i64) -> Result<bool, CoreError> {
    for &field in Field::ALL {
        if let Some(column) = team_column(field)
            && goes_along(field)
        {
            let sql = format!(
                "UPDATE teams SET {column} = (SELECT {column} FROM teams WHERE id = ?1)
                 WHERE id = ?2"
            );
            tx.conn.execute(&sql, params![source, team])?;
        }
    }
    tx.conn.execute(
        "INSERT INTO statuses(team_id, name, kind, position, hidden)
         SELECT ?2, name, kind, position, hidden FROM statuses WHERE team_id = ?1 AND trashed_at IS NULL
         ORDER BY position, id",
        params![source, team],
    )?;
    let lines = tx.conn.execute(
        "INSERT INTO who_checks(team_id, project_id, type, issues, pulls)
         SELECT ?2, project_id, type, issues, pulls FROM who_checks
         WHERE team_id = ?1 AND project_id = ?3 AND type <> ?4",
        params![source, team, WHOLE_TEAM, EVERY_TYPE],
    )?;
    Ok(lines > 0)
}

/// What is there, written as an edit takes it.
pub(crate) fn team_now(conn: &Connection, team: &Thing, field: Field) -> Result<Value, CoreError> {
    let stored = |column| -> Result<Value, CoreError> {
        let text = team.column(conn, column)?;
        Ok(serde_json::from_str(text.as_str().unwrap_or("null"))?)
    };
    match field {
        Field::Name => team.column(conn, "name"),
        Field::ProofRules => stored("proof_rules"),
        Field::Cycles => stored("cycles"),
        Field::Reviewers => stored("reviewers"),
        Field::Estimates => stored("estimates"),
        Field::Repos => stored("repos"),
        Field::RelatedByName => Ok(json!(team.column(conn, "related_by_name")? == json!(1))),
        // Whoever asks for no line gets the team's own.
        Field::WhoChecks => who_checks_line(conn, team, &json!({})),
        _ => Err(nobody_knows(team, field)),
    }
}

/// A value of a team or a status as it will be kept. See `edit::tidied`.
pub(crate) fn tidied(field: Field, to: &Value) -> Result<Option<Value>, CoreError> {
    Ok(Some(match field {
        Field::Name => json!(readable_name(to.as_str().unwrap_or_default())?),
        Field::ProofRules => clean_rules(to)?,
        Field::Repos => clean_repos(to)?,
        Field::RelatedByName => to.clone(),
        Field::WhoChecks => clean_line(to)?,
        // A type is kept as it is on an issue, or no issue would ever have it. What was left out
        // stays out, as the page reads it back.
        Field::Reviewers => match object::<nonlinear_wire::Reviewers>(to) {
            Some(mut list) => {
                for one in &mut list.numbers {
                    one.kind = clean_type(one.kind.as_deref())?;
                }
                json!(list)
            }
            None => return Ok(None),
        },
        // What was left out is written out, so that two that mean the same are the same.
        Field::Estimates => match object::<nonlinear_wire::Estimates>(to) {
            Some(estimates) => json!(estimates),
            None => return Ok(None),
        },
        _ => return Ok(None),
    }))
}

/// Makes one change to a team.
pub(crate) fn set_team(
    tx: &Tx,
    team: &Thing,
    rule: &Rule,
    change: &Change,
) -> Result<(), CoreError> {
    let Change { field, to, .. } = change;
    if *field == Field::WhoChecks {
        return set_who_checks(tx, team, rule, change);
    }
    let column = team_column(*field).ok_or_else(|| nobody_knows(team, *field))?;
    let (before, after) = (team_now(tx.conn, team, *field)?, to.clone());
    if before == after {
        return Ok(());
    }
    if *field == Field::Reviewers && !after.is_null() {
        let list: nonlinear_wire::Reviewers = serde_json::from_value(after.clone())?;
        let old: Option<nonlinear_wire::Reviewers> = serde_json::from_value(before.clone())?;
        let rules = list
            .rules
            .iter()
            .filter(|one| !old.as_ref().is_some_and(|was| was.rules.contains(one)))
            .filter_map(|one| one.project);
        let numbers = list
            .numbers
            .iter()
            .filter(|one| !old.as_ref().is_some_and(|was| was.numbers.contains(one)))
            .filter_map(|one| one.project);
        for id in rules.chain(numbers) {
            if !crate::projects::belongs_to(
                tx.conn,
                &Thing::find(tx.conn, &What::Project(id))?,
                Some(team.id),
            )? {
                return Err(CoreError::Invalid(
                    "That project isn’t on this team. Choose another project.".into(),
                ));
            }
        }
    }
    team.store(tx, column, &after)?;
    if *field == Field::Cycles {
        crate::cycles::configure(tx, team.id, &before, &after)?;
    }
    if *field == Field::ProofRules {
        crate::inbox::rules_changed(tx, Some(team.id), None)?;
    }
    if *field == Field::Repos {
        forget_unlinked(tx, team.id, Some(&after))?;
    }
    let said = team.said().field(*field, before, after);
    said.save(tx, rule.event)
}

// ---- Who checks an agent's work ----

/// One line of "Who checks an agent's work" as an edit writes it. Without `issues` there is
/// no such line.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct WhoLine {
    #[serde(default)]
    project: Option<i64>,
    #[serde(default, rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    issues: Option<WhoChecks>,
    #[serde(default)]
    pulls: Option<WhoChecks>,
}

impl WhoLine {
    fn read(written: &Value) -> Result<WhoLine, CoreError> {
        object(written).ok_or_else(|| {
            CoreError::Invalid(
                "A line of who checks an agent's work is written as {\"project\": null, \
                 \"type\": null, \"issues\": \"owner\", \"pulls\": null}."
                    .into(),
            )
        })
    }

    /// The project and the type as the table names them.
    fn place(&self) -> (i64, &str) {
        (
            self.project.unwrap_or(WHOLE_TEAM),
            self.kind.as_deref().unwrap_or(EVERY_TYPE),
        )
    }

    fn is_the_teams_own(&self) -> bool {
        self.place() == (WHOLE_TEAM, EVERY_TYPE)
    }

    fn written(&self) -> Value {
        json!({
            "project": self.project,
            "type": self.kind,
            "issues": self.issues,
            "pulls": self.pulls,
        })
    }
}

/// A line as it will be kept: its type as a type is on an issue, and `*` as no type.
fn clean_line(written: &Value) -> Result<Value, CoreError> {
    let mut line = WhoLine::read(written)?;
    line.kind = clean_type(line.kind.as_deref())?.filter(|kind| kind != EVERY_TYPE);
    // It stands in a sentence that an agent reads: "set for the type docs".
    if let Some(kind) = &line.kind {
        one_line(kind, "A type of work")?;
    }
    line.project = line.project.filter(|project| *project != WHOLE_TEAM);
    if line.issues.is_none() && line.pulls.is_some() {
        return Err(CoreError::Invalid(
            "A line of who checks can't be for pull requests alone. Say who checks finished \
             issues there too."
                .into(),
        ));
    }
    Ok(line.written())
}

/// Refuses a change whose two sides name different lines.
pub(crate) fn names_one_line(change: &Change) -> Result<(), CoreError> {
    let (from, to) = (WhoLine::read(&change.from)?, WhoLine::read(&change.to)?);
    if from.place() == to.place() {
        return Ok(());
    }
    Err(CoreError::Invalid(
        "A change to who checks is about one line. Name the same project and the same type in \
         what was there and in what should be there."
            .into(),
    ))
}

/// What a team has in the line that this one names, written as an edit takes it. The team's
/// own line is always there: without a row it is the first choice.
pub(crate) fn who_checks_line(
    conn: &Connection,
    team: &Thing,
    named: &Value,
) -> Result<Value, CoreError> {
    let mut line = WhoLine::read(named)?;
    let (project, kind) = line.place();
    let found: Option<(String, Option<String>)> = conn
        .query_row(
            "SELECT issues, pulls FROM who_checks
             WHERE team_id = ?1 AND project_id = ?2 AND type = ?3",
            params![team.id, project, kind],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let first = line.is_the_teams_own().then_some(WhoChecks::OtherKind);
    (line.issues, line.pulls) = match found {
        Some((issues, pulls)) => (
            WhoChecks::of(&issues),
            pulls.as_deref().and_then(WhoChecks::of),
        ),
        None => (first, None),
    };
    Ok(line.written())
}

/// Sets one line, or takes it away.
fn set_who_checks(tx: &Tx, team: &Thing, rule: &Rule, change: &Change) -> Result<(), CoreError> {
    let line = WhoLine::read(&change.to)?;
    let before = who_checks_line(tx.conn, team, &change.to)?;
    if before == change.to {
        return Ok(());
    }
    let (project, kind) = line.place();
    if let Some(project) = line.project {
        // One in the trash is refused here, in the words of every other change to it.
        let project = Thing::find(tx.conn, &What::Project(project))?;
        // After an import takes a team off a shared project, its old lines can still go.
        if line.issues.is_some() && !crate::projects::belongs_to(tx.conn, &project, Some(team.id))?
        {
            return Err(CoreError::Invalid(format!(
                "{} isn't a project of {}, so {} can't say who checks its work.",
                begin(&project.name),
                team.name,
                team.name
            )));
        }
    }
    // The first choice is what a team has without a row. So the way back from another choice
    // leaves everything as it was before.
    let first = line.is_the_teams_own()
        && line.issues == Some(WhoChecks::OtherKind)
        && line.pulls.is_none();
    match line.issues {
        Some(_) if first => {
            tx.conn.execute(
                "DELETE FROM who_checks WHERE team_id = ?1 AND project_id = ?2 AND type = ?3",
                params![team.id, project, kind],
            )?;
        }
        Some(issues) => {
            tx.conn.execute(
                "INSERT INTO who_checks(team_id, project_id, type, issues, pulls)
                 VALUES(?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(team_id, project_id, type)
                 DO UPDATE SET issues = excluded.issues, pulls = excluded.pulls",
                params![
                    team.id,
                    project,
                    kind,
                    issues.word(),
                    line.pulls.map(WhoChecks::word)
                ],
            )?;
            let lines: i64 = tx.conn.query_row(
                "SELECT count(*) FROM who_checks
                 WHERE team_id = ?1 AND project_id = ?2 AND type <> ?3",
                params![team.id, project, EVERY_TYPE],
                |r| r.get(0),
            )?;
            // The line for every type can always be set.
            if kind != EVERY_TYPE && lines > TYPES as i64 {
                return Err(CoreError::Invalid(format!(
                    "Who checks can be set for {TYPES} types at most, in a team and in each of \
                     its projects. Take one away first."
                )));
            }
        }
        None if line.is_the_teams_own() => {
            return Err(CoreError::Invalid(format!(
                "The line of {} itself is always there. Say who checks: other_kind, any_other, \
                 owner or nobody.",
                team.name
            )));
        }
        None => {
            tx.conn.execute(
                "DELETE FROM who_checks WHERE team_id = ?1 AND project_id = ?2 AND type = ?3",
                params![team.id, project, kind],
            )?;
        }
    }
    crate::inbox::rules_changed(tx, Some(team.id), None)?;
    let said = team
        .said()
        .field(Field::WhoChecks, before, change.to.clone());
    said.save(tx, rule.event)
}

/// The lines of every team that isn't in the trash, by the team's number: its own line
/// first, then those for a type, then those for a project and for a type in it. A project in
/// the trash keeps its lines, and they aren't among these until it comes back.
pub(crate) fn who_checks_lines(
    conn: &Connection,
) -> Result<BTreeMap<i64, Vec<WhoChecksLine>>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT teams.id, w.project_id, w.type, w.issues, w.pulls
         FROM teams
         LEFT JOIN who_checks w ON w.team_id = teams.id AND (w.project_id = 0 OR EXISTS(
             SELECT 1 FROM projects p WHERE p.id = w.project_id AND p.trashed_at IS NULL))
         LEFT JOIN projects p ON p.id = w.project_id
         WHERE teams.trashed_at IS NULL
         ORDER BY teams.id, w.project_id <> 0, p.name COLLATE NOCASE, w.project_id,
             w.type <> '*', w.type",
    )?;
    let mut rows = statement.query([])?;
    let mut teams: BTreeMap<i64, Vec<WhoChecksLine>> = BTreeMap::new();
    while let Some(r) = rows.next()? {
        let lines = teams.entry(r.get(0)?).or_default();
        let (project, kind): (Option<i64>, Option<String>) = (r.get(1)?, r.get(2)?);
        let words: (Option<String>, Option<String>) = (r.get(3)?, r.get(4)?);
        let line = WhoChecksLine {
            project: project.filter(|project| *project != WHOLE_TEAM),
            kind: kind.filter(|kind| kind != EVERY_TYPE),
            issues: words
                .0
                .as_deref()
                .and_then(WhoChecks::of)
                .unwrap_or(WhoChecks::OtherKind),
            pulls: words.1.as_deref().and_then(WhoChecks::of),
        };
        let is_own = line.project.is_none() && line.kind.is_none();
        // A team without a line of its own has the first choice, and that comes first.
        if lines.is_empty() && !is_own {
            lines.push(WhoChecksLine {
                project: None,
                kind: None,
                issues: WhoChecks::OtherKind,
                pulls: None,
            });
        }
        // A team without any line has one row here, with nothing in it.
        if words.0.is_some() || is_own {
            lines.push(line);
        }
    }
    Ok(teams)
}

/// The level for each type, written as a type is on an issue.
fn clean_rules(rules: &Value) -> Result<Value, CoreError> {
    let mut clean = BTreeMap::new();
    for (kind, level) in rules.as_object().into_iter().flatten() {
        let kind = clean_type(Some(kind))?.ok_or_else(|| {
            CoreError::Invalid(
                "A type in the rules for proof can't be empty. Every other type is \"*\".".into(),
            )
        })?;
        if clean.insert(kind.clone(), level.clone()).is_some() {
            return Err(CoreError::Invalid(format!(
                "The rules for proof name the type \"{kind}\" twice."
            )));
        }
    }
    if clean.len() > TYPES {
        return Err(CoreError::Invalid(format!(
            "The rules for proof can name {TYPES} types at most. Every other type is \"*\"."
        )));
    }
    Ok(json!(clean))
}

fn clean_repos(repos: &Value) -> Result<Value, CoreError> {
    let mut clean: Vec<String> = Vec::new();
    for repo in texts(repos).unwrap_or_default() {
        at_most(LINE, &repo, "The name of a repository", SHORTER)?;
        let repo = optional(Some(&repo))
            .ok_or_else(|| CoreError::Invalid("The name of a repository can't be empty.".into()))?;
        one_line(repo, "The name of a repository")?;
        if !is_repo_name(repo) {
            return Err(CoreError::Invalid(format!(
                "\"{repo}\" isn't the name of a repository. It is the name of its owner, a slash \
                 and its own name, as in the address of its page on GitHub, such as \
                 somebody/something."
            )));
        }
        // GitHub makes no difference between capitals and small letters.
        if !clean.iter().any(|there| there.eq_ignore_ascii_case(repo)) {
            clean.push(repo.into());
        }
    }
    if clean.len() > REPOS {
        return Err(CoreError::Invalid(format!(
            "A team can have {REPOS} repositories at most."
        )));
    }
    Ok(json!(clean))
}

// ---- Statuses ----

struct Status {
    id: i64,
    name: String,
    kind: String,
    hidden: bool,
}

/// A team's statuses in their order.
fn statuses(conn: &Connection, team: i64) -> Result<Vec<Status>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, name, kind, hidden FROM statuses WHERE team_id = ?1 AND trashed_at IS NULL ORDER BY position, id",
    )?;
    let statuses = statement
        .query_map([team], |r| {
            Ok(Status {
                id: r.get(0)?,
                name: r.get(1)?,
                kind: r.get(2)?,
                hidden: r.get(3)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(statuses)
}

fn save_order(conn: &Connection, order: &[Status]) -> Result<(), CoreError> {
    for (place, status) in (0_i64..).zip(order) {
        conn.execute(
            "UPDATE statuses SET position = ?1 WHERE id = ?2",
            [place, status.id],
        )?;
    }
    Ok(())
}

/// Refuses a name that another status of the team has. Capitals make no difference.
fn free_name(conn: &Connection, team: i64, name: &str, own: Option<i64>) -> Result<(), CoreError> {
    let key = name_key(name);
    let mut hidden = conn.prepare_cached("SELECT name FROM statuses WHERE team_id=?1 AND trashed_at IS NOT NULL AND emptied_at IS NULL")?;
    for old in hidden.query_map([team], |r| r.get::<_, String>(0))? {
        if name_key(&old?) == key {
            return Err(CoreError::Invalid(
                "A status with this name is in Trash. Restore it or choose another name.".into(),
            ));
        }
    }
    for status in statuses(conn, team)? {
        if Some(status.id) != own && name_key(&status.name) == key {
            if crate::imported::from_outside(conn, "status", status.id)? {
                return Err(CoreError::Invalid(format!(
                    "Status number {} already has that name. Choose another.",
                    status.id
                )));
            }
            return Err(CoreError::Invalid(format!(
                "This team has a status called \"{}\" already.",
                status.name
            )));
        }
    }
    Ok(())
}

/// What is there, written as an edit takes it.
pub(crate) fn status_now(
    conn: &Connection,
    status: &Thing,
    field: Field,
) -> Result<Value, CoreError> {
    match field {
        Field::Type => status.column(conn, "kind"),
        Field::Name => status.column(conn, "name"),
        Field::Hidden => Ok(json!(status.column(conn, "hidden")? == json!(1))),
        Field::Position => {
            let all = statuses(conn, status.team.unwrap_or_default())?;
            Ok(json!(all.iter().position(|one| one.id == status.id)))
        }
        _ => Err(nobody_knows(status, field)),
    }
}

/// Makes one change to a status.
pub(crate) fn set_status(
    tx: &Tx,
    status: &Thing,
    rule: &Rule,
    change: &Change,
) -> Result<(), CoreError> {
    let Change { field, to, .. } = change;
    let team = status.team.unwrap_or_default();
    let before = status_now(tx.conn, status, *field)?;
    let after = to.clone();
    if before == after {
        return Ok(());
    }
    match field {
        Field::Name => {
            free_name(
                tx.conn,
                team,
                after.as_str().unwrap_or_default(),
                Some(status.id),
            )?;
            status.store(tx, "name", &after)?;
        }
        Field::Type => {
            known_kind(after.as_str().unwrap_or_default())?;
            let occupied: bool = tx.conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM issues WHERE status_id=?1 AND emptied_at IS NULL)",
                [status.id],
                |r| r.get(0),
            )?;
            if occupied {
                return Err(CoreError::Invalid("At least one issue still has this status. Change the status of each one first, including any in Trash.".into()));
            }
            can_leave_kind(tx.conn, team, status)?;
            status.store(tx, "kind", &after)?;
        }
        Field::Hidden => {
            if after == json!(true) {
                can_be_hidden(tx.conn, team, status)?;
            }
            status.store(tx, "hidden", &after)?;
        }
        Field::Position => {
            let mut order = statuses(tx.conn, team)?;
            let place = |value: &Value| value.as_u64().and_then(|at| usize::try_from(at).ok());
            let (from, to) = match (place(&before), place(&after)) {
                (Some(from), Some(to)) if to < order.len() => (from, to),
                _ => {
                    return Err(CoreError::Invalid(format!(
                        "The place among the statuses has to be a number from 0 to {}, because \
                         this team has {}.",
                        order.len() - 1,
                        order.len()
                    )));
                }
            };
            let moved = order.remove(from);
            order.insert(to, moved);
            save_order(tx.conn, &order)?;
        }
        _ => return Err(nobody_knows(status, *field)),
    }
    let said = status.said().field(*field, before, after);
    said.save(tx, rule.event)
}

pub(crate) fn can_trash_status(conn: &Connection, id: i64) -> Result<(), CoreError> {
    let status = Thing::find(conn, &What::Status(id))?;
    if status.column(conn, "can_trash")? != json!(1) {
        return Err(CoreError::Invalid("You can move a status to Trash only if you added it and no issue has ever used it. You can hide this one instead.".into()));
    }
    // Without its status an automation would turn itself off.
    let automation: Option<String> = conn
        .query_row(
            "SELECT name FROM automations WHERE trashed_at IS NULL
             AND (body ->> '$.when.becomes'=?1 OR EXISTS(SELECT 1 FROM json_each(body,'$.then') t
                 WHERE t.value ->> '$.set.field'='status' AND t.value ->> '$.set.to'=?1))
             ORDER BY id LIMIT 1",
            [id],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(name) = automation {
        return Err(CoreError::Invalid(format!(
            "The automation \"{name}\" uses this status. Choose another status there first."
        )));
    }
    can_leave_kind(conn, status.team.unwrap_or_default(), &status)
}

// Moving an issue between teams needs a destination of the same kind, even
// for kinds that are allowed to be hidden.
fn can_leave_kind(conn: &Connection, team: i64, status: &Thing) -> Result<(), CoreError> {
    let another: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM statuses WHERE team_id=?1 AND id<>?2 AND trashed_at IS NULL
         AND kind=(SELECT kind FROM statuses WHERE id=?2))",
        [team, status.id],
        |r| r.get(0),
    )?;
    if !another {
        return Err(CoreError::Invalid(
            "This team needs a status of this type for incoming issues. Add another one first."
                .into(),
        ));
    }
    can_be_hidden(conn, team, status)
}

/// Refuses to hide the last status of a kind that Nonlinear needs.
fn can_be_hidden(conn: &Connection, team: i64, status: &Thing) -> Result<(), CoreError> {
    let all = statuses(conn, team)?;
    let Some(own) = all.iter().find(|one| one.id == status.id) else {
        return Ok(());
    };
    let another = |one: &Status| one.id != own.id && one.kind == own.kind && !one.hidden;
    if !NEEDED.contains(&own.kind.as_str()) || all.iter().any(another) {
        return Ok(());
    }
    if crate::imported::from_outside(conn, "status", own.id)? {
        return Err(CoreError::Invalid(format!(
            "Status number {} has to show, because no other one of its kind does. Without it an \
             issue would have nowhere to go.",
            own.id
        )));
    }
    Err(CoreError::Invalid(format!(
        "The status \"{}\" has to show, because no other one of its kind does. Without it an \
         issue would have nowhere to go.",
        own.name
    )))
}
