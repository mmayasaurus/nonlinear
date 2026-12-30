//! The settings of a team and of its statuses. Rules go by the kind of a status, so its
//! name, its place and whether it shows are the owner's to choose.

use std::collections::BTreeMap;

use nonlinear_wire::name_key;
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::crew::readable_name;
use crate::edit::nobody_knows;
use crate::edit_forms::texts;
use crate::edit_rules::Rule;
use crate::issues::{clean_type, one_line, optional};
use crate::pulls::{forget_unlinked, is_repo_name};
use crate::sizes::{LINE, SHORTER, at_most};
use crate::teams::{known_kind, team_id};
use crate::things::Thing;
use crate::{Actor, Change, CoreError, Ctx, Field, Store, Tx};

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
                "INSERT INTO statuses(team_id, name, kind, position) VALUES(?1, ?2, ?3, 0)",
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
        Field::Repos => "repos",
        Field::AgentsCheck => "agents_check",
        Field::OwnChecks => "own_checks",
        _ => return None,
    })
}

/// Which settings on the team itself can be shared. Who may check work is a permission.
pub(crate) fn goes_along(setting: Field) -> bool {
    use Field::*;
    match setting {
        ProofRules => true,
        Name | AgentsCheck | OwnChecks | Repos => false,
        // Fields of other things, not settings on the team.
        Title | Description | Type | Area | Status | Priority | Estimate | DueOn | Project
        | Parent | ProofLevel | Touches | Owners | Labels | DoneMeans | Order | Flagged
        | NotStuck | Goal | Color | Lead | StartsOn | Health | Agreement | Orchestrator
        | ShownName | State | Hidden | Position | Group | PickOne | Portrait | Family
        | Strengths | Account | Teams | Text | CheckedBy | CheckAgainOn | Body => false,
    }
}

pub(crate) fn copy_settings(tx: &Tx, source: i64, team: i64) -> Result<(), CoreError> {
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
         SELECT ?2, name, kind, position, hidden FROM statuses WHERE team_id = ?1
         ORDER BY position, id",
        params![source, team],
    )?;
    Ok(())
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
        Field::Repos => stored("repos"),
        Field::AgentsCheck => Ok(json!(team.column(conn, "agents_check")? == json!(1))),
        Field::OwnChecks => Ok(json!(team.column(conn, "own_checks")? == json!(1))),
        _ => Err(nobody_knows(team, field)),
    }
}

/// A value of a team or a status as it will be kept. See `edit::tidied`.
pub(crate) fn tidied(field: Field, to: &Value) -> Result<Option<Value>, CoreError> {
    Ok(Some(match field {
        Field::Name => json!(readable_name(to.as_str().unwrap_or_default())?),
        Field::ProofRules => clean_rules(to)?,
        Field::Repos => clean_repos(to)?,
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
    let column = team_column(*field).ok_or_else(|| nobody_knows(team, *field))?;
    let (before, after) = (team_now(tx.conn, team, *field)?, to.clone());
    if before == after {
        return Ok(());
    }
    team.store(tx, column, &after)?;
    if matches!(field, Field::AgentsCheck | Field::ProofRules) {
        crate::inbox::rules_changed(tx, Some(team.id), None)?;
    }
    if *field == Field::Repos {
        forget_unlinked(tx.conn, team.id, &after)?;
    }
    let said = team.said().field(*field, before, after);
    said.save(tx, rule.event)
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
        "SELECT id, name, kind, hidden FROM statuses WHERE team_id = ?1 ORDER BY position, id",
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
