//! Templates fill in a new issue once. Later edits never reach back into an issue.
use crate::issues::{Found, clean_title, clean_type, fits_description, fits_priority};
use crate::label_names::parse_labels;
use crate::teams::team_id;
use crate::trash::Binned;
use crate::{Actor, CoreError, Ctx, NewIssue, Store, TrashKind, Tx};
use nonlinear_wire::{DefaultFor, IssueTemplate, SavedTemplate, name_key};
use rusqlite::{Connection, params};
use serde_json::{Value, json};

impl Store {
    pub fn templates(
        &self,
        actor: Actor,
        team: Option<&str>,
    ) -> Result<Vec<IssueTemplate>, CoreError> {
        self.read(|conn| {
            let mut all = crate::teams::listed(
                conn,
                actor,
                team,
                |team| list(conn, team, None),
                |row| row.team.as_deref(),
            )?;
            for form in &mut all {
                show_owner(conn, form)?;
            }
            Ok(all)
        })
    }

    pub fn save_template(
        &self,
        ctx: &Ctx,
        from: Option<&IssueTemplate>,
        to: &IssueTemplate,
    ) -> Result<SavedTemplate, CoreError> {
        self.save_template_replacing(ctx, from, to, &[])
    }

    pub fn save_template_replacing(
        &self,
        ctx: &Ctx,
        from: Option<&IssueTemplate>,
        to: &IssueTemplate,
        replace: &[(i64, String, DefaultFor)],
    ) -> Result<SavedTemplate, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can edit templates.".into(),
            ));
        }
        let request = if replace.is_empty() {
            json!([from, to])
        } else {
            json!([from, to, replace])
        };
        self.write(ctx, "save_template", &request, |tx| {
            let before = crate::store::newest_event(tx.conn)?;
            let keep = |form: &IssueTemplate| -> Result<_, CoreError> {
                let mut form = form.clone();
                if let Some(owner) = &mut form.shape.owner {
                    *owner = crate::people::author(tx.conn, owner)?;
                }
                Ok(form)
            };
            if !replace.is_empty() {
                let all = list(tx.conn, None, None)?;
                let displaced: Vec<_> = all
                    .iter()
                    .filter(|other| other.id != to.id && other.team == to.team)
                    .filter_map(|other| {
                        remaining(other.shape.default_for, to.shape.default_for)
                            .map(|left| (other, left))
                    })
                    .collect();
                if displaced.len() != replace.len()
                    || displaced.iter().any(|(other, _)| {
                        !replace.contains(&(other.id, other.name.clone(), other.shape.default_for))
                    })
                {
                    return Err(stale());
                }
                for (other, left) in displaced {
                    let mut changed = other.clone();
                    changed.shape.default_for = left;
                    save(tx, Some(other), &changed)?;
                }
            }
            let id = save(tx, from.map(keep).transpose()?.as_ref(), &keep(to)?)?;
            Ok(SavedTemplate {
                id,
                events: crate::undo_rules::events_of_step(tx.conn, before)?,
            })
        })
    }
}

fn show_owner(conn: &Connection, form: &mut IssueTemplate) -> Result<(), CoreError> {
    if let Some(owner) = &mut form.shape.owner {
        *owner = crate::views::shown(conn, std::mem::take(owner))?;
    }
    Ok(())
}

fn list(
    conn: &Connection,
    team: Option<i64>,
    restore: Option<i64>,
) -> Result<Vec<IssueTemplate>, CoreError> {
    let mut query = conn.prepare(
        "SELECT f.id,t.prefix,f.name,f.body FROM templates f LEFT JOIN teams t ON t.id=f.team_id
        WHERE (f.trashed_at IS NULL OR f.id=?2) AND f.emptied_at IS NULL AND t.trashed_at IS NULL
        AND (?1 IS NULL OR f.team_id IS NULL OR f.team_id=?1) ORDER BY f.team_id IS NULL, f.id",
    )?;
    let mut rows = query.query(params![team, restore])?;
    let mut all = Vec::new();
    while let Some(r) = rows.next()? {
        all.push(IssueTemplate {
            id: r.get(0)?,
            team: r.get(1)?,
            name: r.get(2)?,
            shape: serde_json::from_str(&r.get::<_, String>(3)?)?,
        });
    }
    Ok(all)
}

fn stale() -> CoreError {
    CoreError::Invalid("The template changed. Review it and try again.".into())
}

// None means the two audiences don't overlap.
fn remaining(was: DefaultFor, takes: DefaultFor) -> Option<DefaultFor> {
    use DefaultFor::*;
    match (was, takes) {
        (Nobody, _) | (_, Nobody) | (Agents, Owner) | (Owner, Agents) => None,
        (Both, Owner) => Some(Agents),
        (Both, Agents) => Some(Owner),
        _ => Some(Nobody),
    }
}

fn available(all: &[IssueTemplate], to: &IssueTemplate) -> Result<(), CoreError> {
    for other in all
        .iter()
        .filter(|one| one.id != to.id && one.team == to.team)
    {
        if name_key(&other.name) == name_key(&to.name) {
            return Err(CoreError::Invalid(
                "A template already has that name. Choose a different name.".into(),
            ));
        }
        if remaining(other.shape.default_for, to.shape.default_for).is_some() {
            return Err(CoreError::Invalid(format!(
                "“{}” is already a default. Review the defaults in Templates and try again.",
                other.name
            )));
        }
    }
    Ok(())
}

pub(crate) fn can_restore(conn: &Connection, id: i64) -> Result<(), CoreError> {
    let all = list(conn, None, Some(id))?;
    available(&all, all.iter().find(|one| one.id == id).ok_or_else(stale)?)
}

fn save(tx: &Tx, from: Option<&IssueTemplate>, to: &IssueTemplate) -> Result<i64, CoreError> {
    let team = to
        .team
        .as_deref()
        .map(|s| team_id(tx.conn, s))
        .transpose()?;
    let all = list(tx.conn, team, None)?;
    if (to.id == 0) != from.is_none()
        || all.iter().find(|one| one.id == to.id) != from
        || from.is_some_and(|old| old.team != to.team)
    {
        return Err(stale());
    }
    let mut to = to.clone();
    to.name = clean_title(&to.name)?.into();
    if from == Some(&to) {
        return Ok(to.id);
    }
    available(&all, &to)?;
    let shape = &to.shape;
    if !shape.title.is_empty() {
        clean_title(&shape.title)?;
    }
    fits_description(&shape.description)?;
    fits_priority(shape.priority)?;
    clean_type(shape.kind.as_deref())?;
    parse_labels(&shape.labels)?;
    crate::sizes::DONE_MEANS.read(&shape.done_means, |line| line)?;
    if let Some(project) = shape.project
        && from.is_none_or(|old| old.shape.project != shape.project)
    {
        crate::projects::in_this_team(tx.conn, project, team, "the template")?;
    }
    if let Some(owner) = &shape.owner
        && from.is_none_or(|old| old.shape.owner != shape.owner)
    {
        let name = crate::views::shown(tx.conn, owner.clone())?;
        crate::people::person(tx.conn, &json!(name))?.can_be_chosen()?;
    }
    let body = serde_json::to_string(shape)?;
    if to.id == 0 {
        tx.conn.execute(
            "INSERT INTO templates(team_id,name,body) VALUES(?1,?2,?3)",
            params![team, to.name, body],
        )?;
        to.id = tx.conn.last_insert_rowid();
    } else {
        tx.conn.execute(
            "UPDATE templates SET name=?2,body=?3 WHERE id=?1",
            params![to.id, to.name, body],
        )?;
    }
    let side = |one: &IssueTemplate| json!({"template":one.id,"name":one.name,"value":one});
    tx.event(
        "template.save",
        None,
        from.map_or(Value::Null, side),
        side(&to),
    )?;
    Ok(to.id)
}

pub(crate) fn take_back(tx: &Tx, event: &crate::undo::Event) -> Result<String, CoreError> {
    let from: IssueTemplate = serde_json::from_value(event.after["value"].clone())?;
    if event.before.is_null() {
        if !list(tx.conn, None, None)?.contains(&from) {
            return Err(stale());
        }
        let item = Binned::numbered(tx.conn, TrashKind::Template, from.id)?.outside(tx.conn)?;
        crate::trash::put_in(tx, &item, None)?;
        return Ok("Moved the template to Trash.".into());
    }
    save(
        tx,
        Some(&from),
        &serde_json::from_value(event.before["value"].clone())?,
    )?;
    Ok("Restored the template.".into())
}

/// The template of that name, or the one that the owner chose for what agents file.
pub(crate) fn choose(
    conn: &Connection,
    team: i64,
    name: Option<&str>,
) -> Result<Option<IssueTemplate>, CoreError> {
    Ok(list(conn, Some(team), None)?
        .into_iter()
        .find(|one| match name {
            Some(name) => name_key(name) == name_key(&one.name),
            None => matches!(one.shape.default_for, DefaultFor::Agents | DefaultFor::Both),
        }))
}

/// The window already has the owner's choices in its draft. Only an agent needs
/// the default filled here. A team's own template comes before one for all teams.
pub(crate) fn fill(
    tx: &Tx,
    new: &mut NewIssue,
    name: Option<&str>,
) -> Result<(Option<IssueTemplate>, bool), CoreError> {
    if new.outside {
        if name.is_some() {
            return Err(CoreError::Invalid(
                "File outside reports without a template.".into(),
            ));
        }
        return Ok((None, false));
    }
    if name.is_none() && !matches!(tx.ctx.actor, Actor::Crew(_)) {
        return Ok((None, false));
    }
    let team = crate::issues::team_for(tx.conn, tx.ctx.actor, new)?;
    let Some(one) = choose(tx.conn, team, name)? else {
        if name.is_some() {
            return Err(CoreError::NotFound(
                "Run non templates to find a template for this team.".into(),
            ));
        }
        return Ok((None, false));
    };
    apply(tx.conn, team, new, one)
}

pub(crate) fn scheduled(
    tx: &Tx,
    team: i64,
    new: &mut NewIssue,
    id: i64,
) -> Result<IssueTemplate, CoreError> {
    let missing = || {
        CoreError::Invalid(
            "Check the template and its fields, then turn the schedule back on.".into(),
        )
    };
    let one = list(tx.conn, Some(team), None)?
        .into_iter()
        .find(|one| one.id == id)
        .ok_or_else(missing)?;
    let (chosen, incomplete) = apply(tx.conn, team, new, one)?;
    chosen.filter(|_| !incomplete).ok_or_else(missing)
}

pub(crate) fn apply(
    conn: &Connection,
    team: i64,
    new: &mut NewIssue,
    mut one: IssueTemplate,
) -> Result<(Option<IssueTemplate>, bool), CoreError> {
    show_owner(conn, &mut one)?;
    let shape = &mut one.shape;
    let mut missing = false;
    if new.title.trim().is_empty() {
        new.title.clone_from(&shape.title);
    }
    if new.description.is_empty() {
        new.description.clone_from(&shape.description);
    }
    if new.kind.is_none() {
        new.kind.clone_from(&shape.kind);
    }
    if new.priority == 0 {
        new.priority = shape.priority;
    }
    if new.project.is_none()
        && let Some(project) = shape.project
    {
        match crate::projects::in_this_team(conn, project, Some(team), "this issue") {
            Ok(()) => new.project = Some(project),
            Err(CoreError::Invalid(_) | CoreError::NotFound(_)) => missing = true,
            Err(why) => return Err(why),
        }
    }
    // Filing an unknown label normally creates it. A template must never
    // bring back a label that the owner took away.
    if new.labels.is_empty() && !shape.labels.is_empty() {
        let labels = crate::labels::Labels::of_team(conn, team)?;
        for label in parse_labels(&shape.labels)? {
            if labels.known.contains_key(&label.key) {
                new.labels.push(label.written.into());
            } else {
                missing = true;
            }
        }
    }
    if new.owners.is_empty()
        && let Some(owner) = &shape.owner
    {
        let available = match crate::people::person(conn, &json!(owner)) {
            Ok(person) if !person.retired => match person.crew {
                Some(id) => crate::claims::may_work_in(conn, id, team)?,
                None => true,
            },
            Ok(_) | Err(CoreError::Invalid(_)) => false,
            Err(why) => return Err(why),
        };
        if !available {
            shape.owner = None;
            missing = true;
        }
    }
    let mut lines = shape.done_means.clone();
    for line in &new.done_means {
        if !lines.contains(line) {
            lines.push(line.clone());
        }
    }
    new.done_means = lines;
    Ok((Some(one), missing))
}

pub(crate) fn set_owner(
    tx: &Tx,
    issue: &Found,
    one: &IssueTemplate,
    new: &NewIssue,
) -> Result<(), CoreError> {
    // Only the saved choice can give work to someone. An agent's own list
    // still goes through edit_new and is refused.
    if let Some(owner) = &one.shape.owner
        && new.owners.is_empty()
    {
        let what = crate::What::Issue(issue.name.clone());
        let thing = crate::things::Thing::find(tx.conn, &what)?;
        let rule =
            crate::edit_rules::rule_for(crate::edit_rules::Kind::Issue, crate::Field::Owners)
                .ok_or_else(stale)?;
        crate::edit_issue::set_owners(
            tx,
            &thing,
            rule,
            &json!({"add":[owner],"remove":[]}),
            crate::edit::Purpose::Change,
        )?;
    }
    Ok(())
}
