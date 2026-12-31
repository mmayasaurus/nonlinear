//! Projects: adding one, and changing its fields.

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::crew::readable_name;
use crate::edit::{Purpose, nobody_knows};
use crate::edit_forms::{Diff, Side, fits, object};
use crate::edit_rules::{Kind, Rule};
use crate::issues::{fits_priority, optional};
use crate::labels::{Labels, On, note_swap, shown_now};
use crate::people::{Person, crew_or_nobody, person};
use crate::sizes::{LONG, NAME, SHORTER, at_most, at_most_if_any};
use crate::teams::{of_another_team, team_id};
use crate::things::Thing;
use crate::{Actor, Change, CoreError, Ctx, Field, NewProject, Store, Tx, What};

impl Store {
    /// Adds a project to a team and gives back its number. Owner only.
    pub fn add_project(&self, ctx: &Ctx, new: NewProject) -> Result<i64, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner adds a project. Leave a comment on an issue if there should be \
                 one."
                    .into(),
            ));
        }
        fits_priority(new.priority)?;
        let mut columns = Vec::new();
        for (field, value) in [
            (Field::Name, json!(new.name)),
            (Field::Goal, json!(new.goal)),
            (Field::Color, json!(new.color)),
            (
                Field::State,
                json!(new.state.as_deref().unwrap_or("planned")),
            ),
            (Field::Priority, json!(new.priority)),
            (Field::StartsOn, json!(new.starts_on)),
            (Field::DueOn, json!(new.due_on)),
        ] {
            fits(field, &value, Side::To)?;
            columns.extend(column_of(field, &value)?);
        }
        crate::edit::dates_in_order(&new.name, new.starts_on.as_deref(), new.due_on.as_deref())?;
        self.write(ctx, "add_project", &new, |tx| {
            let team = team_id(tx.conn, &new.team)?;
            let lead = crew_or_nobody(tx.conn, &json!(new.lead))?;
            let lead = lead.map(Person::can_be_chosen).transpose()?;
            tx.conn.execute(
                "INSERT INTO projects(team_id, name, lead_crew_id) VALUES(?1, '', ?2)",
                params![team, lead.and_then(|lead| lead.crew)],
            )?;
            let project = Thing {
                kind: Kind::Project,
                id: tx.conn.last_insert_rowid(),
                team: Some(team),
                name: String::new(),
                issue: None,
            };
            for (column, value) in &columns {
                project.store(tx, column, value)?;
            }
            tx.event(
                "project.add",
                None,
                Value::Null,
                json!({ "project": project.id, "team": team, "name": project.column(tx.conn, "name")? }),
            )?;
            Ok(project.id)
        })
    }
}

/// The column that a field has of its own, and its value as it is stored there. Nothing
/// for the others.
fn column_of(field: Field, value: &Value) -> Result<Option<(&'static str, Value)>, CoreError> {
    let text = value.as_str();
    Ok(Some(match field {
        Field::Name => ("name", json!(readable_name(text.unwrap_or_default())?)),
        Field::Goal => {
            at_most(LONG, text.unwrap_or_default(), "A goal", SHORTER)?;
            ("goal", value.clone())
        }
        Field::Agreement => {
            let what = "A working agreement";
            at_most(LONG, text.unwrap_or_default(), what, SHORTER)?;
            ("agreement", value.clone())
        }
        Field::Color => ("color", json!(clean_color(text)?)),
        Field::Health => {
            at_most_if_any(NAME, text, "A project's health", SHORTER)?;
            ("health", json!(optional(text)))
        }
        Field::StartsOn => ("starts_on", value.clone()),
        Field::DueOn => ("due_on", value.clone()),
        Field::Look => {
            let look = object::<nonlinear_wire::ProjectLook>(value);
            if let Some(look) = &look {
                crate::canvas::look::check(look)?;
            }
            ("look", json!(look))
        }
        Field::State => ("state", value.clone()),
        Field::Priority => ("priority", value.clone()),
        _ => return Ok(None),
    }))
}

/// A value as it will be kept. See `edit::tidied`.
pub(crate) fn tidied(field: Field, to: &Value) -> Result<Option<Value>, CoreError> {
    if field == Field::ShownName {
        let name = optional(to.as_str()).map(readable_name).transpose()?;
        return Ok(Some(json!(name)));
    }
    Ok(column_of(field, to)?.map(|(_, value)| value))
}

/// The name of a color as it is stored.
pub(crate) fn clean_color(color: Option<&str>) -> Result<Option<&str>, CoreError> {
    at_most_if_any(NAME, color, "The name of a color", SHORTER)?;
    Ok(optional(color))
}

/// What is there, written as an edit takes it.
pub(crate) fn now(conn: &Connection, project: &Thing, field: Field) -> Result<Value, CoreError> {
    let role = orchestrator(conn, project)?;
    let named = |crew: Option<i64>| -> Result<Value, CoreError> {
        let person = crew.map(|id| person(conn, &json!(id))).transpose()?;
        Ok(json!(person.map(|person| person.name)))
    };
    Ok(match field {
        Field::Lead => named(project.column(conn, LEAD)?.as_i64())?,
        Field::Orchestrator => named(role.map(|(crew, _)| crew))?,
        Field::ShownName => json!(role.and_then(|(_, shown)| shown)),
        Field::Labels => shown_now(conn, On::Project(project.id))?,
        Field::WaitsFor => json!(crate::milestones::waits_for(conn, project.id)?),
        Field::Name => project.column(conn, "name")?,
        Field::Goal => project.column(conn, "goal")?,
        Field::Agreement => project.column(conn, "agreement")?,
        Field::Color => project.column(conn, "color")?,
        Field::Health => project.column(conn, "health")?,
        Field::StartsOn => project.column(conn, "starts_on")?,
        Field::DueOn => project.column(conn, "due_on")?,
        Field::State => project.column(conn, "state")?,
        Field::Look => match project.column(conn, "look")?.as_str() {
            Some(look) => serde_json::from_str(look)?,
            None => Value::Null,
        },
        Field::Priority => project.column(conn, "priority")?,
        _ => return Err(nobody_knows(project, field)),
    })
}

const LEAD: &str = "lead_crew_id";

/// The issue's team must lead the project or be one of its other teams.
pub(crate) fn in_this_team(
    conn: &Connection,
    project: i64,
    team: Option<i64>,
    issue: &str,
) -> Result<(), CoreError> {
    let project = Thing::find(conn, &What::Project(project))?;
    if belongs_to(conn, &project, team)? {
        return Ok(());
    }
    Err(of_another_team(&project, issue))
}

/// A project brought in from outside can belong to several teams.
pub(crate) fn belongs_to(
    conn: &Connection,
    project: &Thing,
    team: Option<i64>,
) -> Result<bool, CoreError> {
    Ok(project.team == team
        || conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM project_teams WHERE project_id=?1 AND team_id=?2)",
            (project.id, team),
            |r| r.get::<_, bool>(0),
        )?)
}

/// Makes one change to a project.
pub(crate) fn set(
    tx: &Tx,
    project: &Thing,
    rule: &Rule,
    change: &Change,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let Change { field, to, .. } = change;
    if let Some((column, value)) = column_of(*field, to)? {
        // This one is kept as a text, and the history has it as an edit takes it.
        if *field == Field::Look {
            let before = now(tx.conn, project, *field)?;
            if before == value {
                return Ok(());
            }
            project.store(tx, column, &value)?;
            return project
                .said()
                .field(*field, before, value)
                .save(tx, rule.event);
        }
        project.set_column(tx, rule.event, *field, column, value)?;
        return Ok(());
    }
    match field {
        Field::Lead => {
            let there = project.column(tx.conn, LEAD)?;
            let lead = crew_or_nobody(tx.conn, to)?;
            let lead = match lead {
                Some(lead) if json!(lead.crew) != there => Some(lead.chosen_for(purpose)?),
                lead => lead,
            };
            let lead = json!(lead.and_then(|lead| lead.crew));
            project.set_column(tx, rule.event, *field, LEAD, lead)?;
            Ok(())
        }
        Field::Orchestrator => set_orchestrator(tx, project, rule, to, purpose),
        Field::ShownName => set_shown_name(tx, project, rule, to.as_str()),
        Field::Labels => set_labels(tx, project, rule, to),
        Field::WaitsFor => crate::milestones::set_waits_for(tx, project, rule, to, purpose),
        _ => Err(nobody_knows(project, *field)),
    }
}

/// Who gives out the work of a project, and what they are called there.
fn orchestrator(
    conn: &Connection,
    project: &Thing,
) -> Result<Option<(i64, Option<String>)>, CoreError> {
    let sql = "SELECT crew_id, shown_name FROM project_roles
               WHERE project_id = ?1 AND role = 'orchestrator'";
    let role = conn.query_row(sql, [project.id], |r| Ok((r.get(0)?, r.get(1)?)));
    Ok(role.optional()?)
}

/// Somebody else isn't called by the name that the one before had here.
fn set_orchestrator(
    tx: &Tx,
    project: &Thing,
    rule: &Rule,
    to: &Value,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let before = orchestrator(tx.conn, project)?;
    let was = before.as_ref().map(|(crew, _)| *crew);
    let after = crew_or_nobody(tx.conn, to)?;
    if after.as_ref().and_then(|person| person.crew) == was {
        return Ok(());
    }
    let after = after.map(|person| person.chosen_for(purpose)).transpose()?;
    let after = after.and_then(|person| person.crew);
    tx.conn.execute(
        "DELETE FROM project_roles WHERE project_id = ?1 AND role = 'orchestrator'",
        [project.id],
    )?;
    if let Some(crew) = after {
        tx.conn.execute(
            "INSERT INTO project_roles(project_id, role, crew_id) VALUES(?1, 'orchestrator', ?2)",
            [project.id, crew],
        )?;
    }
    let mut said = project
        .said()
        .field(Field::Orchestrator, json!(was), json!(after));
    if let Some((_, Some(shown))) = before {
        said = said.field(Field::ShownName, json!(shown), Value::Null);
    }
    said.save(tx, rule.event)
}

fn set_shown_name(
    tx: &Tx,
    project: &Thing,
    rule: &Rule,
    to: Option<&str>,
) -> Result<(), CoreError> {
    let role = orchestrator(tx.conn, project)?;
    let after = to.map(str::to_owned);
    let before = role.as_ref().and_then(|(_, shown)| shown.clone());
    if before == after {
        return Ok(());
    }
    if role.is_none() {
        return Err(CoreError::Invalid(format!(
            "Nobody gives out the work of {} yet. Choose who does first.",
            project.name
        )));
    }
    tx.conn.execute(
        "UPDATE project_roles SET shown_name = ?1 WHERE project_id = ?2 AND role = 'orchestrator'",
        params![after, project.id],
    )?;
    project
        .said()
        .field(Field::ShownName, json!(before), json!(after))
        .save(tx, rule.event)
}

pub(crate) fn labels(conn: &Connection, project: &Thing) -> Result<Labels, CoreError> {
    let on = On::Project(project.id);
    Labels::on(conn, on, project.team.unwrap_or_default())
}

fn set_labels(tx: &Tx, project: &Thing, rule: &Rule, to: &Value) -> Result<(), CoreError> {
    let diff: Diff = object(to).unwrap_or_default();
    let mut labels = labels(tx.conn, project)?;
    let swap = labels.asked(&diff)?;
    if swap.is_nothing() {
        return Ok(());
    }
    let team = project.team.unwrap_or_default();
    let added = labels.do_swap(tx, On::Project(project.id), team, &swap)?;
    note_swap(project.said(), &added, &swap.off).save(tx, rule.event)
}
