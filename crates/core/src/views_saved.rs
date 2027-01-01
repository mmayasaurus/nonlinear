//! A saved view is a named snapshot of the two choices the window already keeps.
use nonlinear_wire::{SavedView, is_readable_line, name_key};
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::sizes::{NAME, PREF, SHORTER, at_most};
use crate::store::newest_event;
use crate::trash::{Binned, put_in};
use crate::undo::Event;
use crate::{Actor, CoreError, Ctx, Store, TrashKind, Tx};

impl Store {
    pub fn saved_views(&self) -> Result<Vec<SavedView>, CoreError> {
        self.read(saved)
    }

    pub fn save_view(&self, ctx: &Ctx, view: SavedView) -> Result<(i64, Vec<i64>), CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can save a view.".into(),
            ));
        }
        self.write(ctx, "save_view", &view, |tx| {
            let mut kept = view.clone();
            people(&mut kept.view, |name| crate::people::author(tx.conn, name))?;
            let id = save(tx, kept)?;
            Ok((id, vec![newest_event(tx.conn)?]))
        })
    }
}

fn people(
    view: &mut Value,
    mut translate: impl FnMut(&str) -> Result<String, CoreError>,
) -> Result<(), CoreError> {
    if let Some(filters) = view.get_mut("filter").and_then(Value::as_array_mut) {
        for filter in filters {
            if matches!(filter["by"].as_str(), Some("who" | "owner"))
                && let Some(any) = filter.get_mut("any").and_then(Value::as_array_mut)
            {
                for value in any {
                    if let Value::String(name) = value {
                        *name = translate(name)?;
                    }
                }
            }
        }
    }
    Ok(())
}

pub(crate) fn saved(conn: &Connection) -> Result<Vec<SavedView>, CoreError> {
    let mut views = stored(conn)?;
    for view in &mut views {
        people(&mut view.view, |name| {
            crate::views::shown(conn, name.into())
        })?;
    }
    Ok(views)
}

fn stored(conn: &Connection) -> Result<Vec<SavedView>, CoreError> {
    let mut query = conn.prepare(
        "SELECT v.id, v.revision, v.name, v.icon, coalesce(p.team_id,v.team_id),
            v.project_id, v.view, v.columns
        FROM saved_views v LEFT JOIN projects p ON p.id=v.project_id
        LEFT JOIN teams t ON t.id=coalesce(p.team_id,v.team_id)
        WHERE v.whose='owner' AND v.trashed_at IS NULL AND p.trashed_at IS NULL
            AND t.trashed_at IS NULL ORDER BY v.id",
    )?;
    let mut rows = query.query([])?;
    let mut views = Vec::new();
    while let Some(row) = rows.next()? {
        views.push(SavedView {
            id: row.get(0)?,
            revision: row.get(1)?,
            name: row.get(2)?,
            icon: row.get(3)?,
            team: row.get(4)?,
            project: row.get(5)?,
            view: serde_json::from_str(&row.get::<_, String>(6)?)?,
            table: serde_json::from_str(&row.get::<_, String>(7)?)?,
        });
    }
    Ok(views)
}

// A parent can bring back several views whose names were free while it was in Trash.
pub(crate) fn check_names(conn: &Connection) -> Result<(), CoreError> {
    let mut names = std::collections::HashSet::new();
    for view in stored(conn)? {
        if !names.insert(name_key(&view.name)) {
            return Err(CoreError::Invalid(format!(
                "Another view now uses the name “{}”. Rename it or move it to Trash before restoring this item.",
                view.name
            )));
        }
    }
    Ok(())
}

fn changed() -> CoreError {
    CoreError::Invalid("This view has changed. Reopen it or save a new view.".into())
}

fn save(tx: &Tx, mut next: SavedView) -> Result<i64, CoreError> {
    next.name = next.name.trim().to_owned();
    at_most(NAME, &next.name, "A view name", SHORTER)?;
    if next.name.is_empty()
        || !is_readable_line(&next.name)
        || !is_readable_line(&next.icon)
        || next.icon.len() > NAME
    {
        return Err(CoreError::Invalid(
            "Choose a name and icon for this view.".into(),
        ));
    }
    if next.view["v"] != 2
        || !next.view["filter"].is_array()
        || !next.table.is_object()
        || next.view.to_string().len() + next.table.to_string().len() > PREF
    {
        return Err(CoreError::Invalid(
            "This view can’t be saved. Check its filters and columns.".into(),
        ));
    }
    if let Some(id) = next.project {
        next.team = crate::things::Thing::find(tx.conn, &crate::What::Project(id))?.team;
    } else if let Some(id) = next.team {
        Binned::numbered(tx.conn, TrashKind::Team, id)?.outside(tx.conn)?;
    }
    let all = stored(tx.conn)?;
    if all
        .iter()
        .any(|v| v.id != next.id && name_key(&v.name) == name_key(&next.name))
    {
        return Err(CoreError::Invalid(
            "A view already has that name. Choose another.".into(),
        ));
    }
    let before = if next.id == 0 {
        tx.conn.execute("INSERT INTO saved_views(whose,name,icon,view,columns,revision) VALUES('owner','','','{}','{}',0)", [])?;
        next.id = tx.conn.last_insert_rowid();
        next.revision = 0;
        Value::Null
    } else {
        let old = all.iter().find(|v| v.id == next.id).ok_or_else(changed)?;
        if old.revision != next.revision || old.view["v"].as_i64().unwrap_or(1) > 2 {
            return Err(changed());
        }
        json!(old)
    };
    next.revision += 1;
    tx.conn.execute(
        "UPDATE saved_views SET name=?1, icon=?2, team_id=?3, project_id=?4,
        bell_matches=CASE WHEN view=?5 AND team_id IS ?3 AND project_id IS ?4 THEN bell_matches END,
        view=?5, columns=?6, revision=?7 WHERE id=?8",
        params![
            next.name,
            next.icon,
            next.team,
            next.project,
            next.view.to_string(),
            next.table.to_string(),
            next.revision,
            next.id
        ],
    )?;
    tx.event(
        "view.save",
        None,
        json!({"view":next.id,"saved":before}),
        json!({"view":next.id,"saved":next}),
    )?;
    Ok(next.id)
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let after: SavedView = serde_json::from_value(event.after["saved"].clone())?;
    let current = stored(tx.conn)?
        .into_iter()
        .find(|v| v.id == after.id)
        .ok_or_else(changed)?;
    let mut expected = after;
    expected.revision = current.revision;
    if expected.project.is_some() {
        expected.team = current.team;
    }
    if json!(expected) != json!(current) {
        return Err(changed());
    }
    if event.before["saved"].is_null() {
        put_in(
            tx,
            &Binned::numbered(tx.conn, TrashKind::View, current.id)?.outside(tx.conn)?,
            None,
        )?;
        return Ok("Moved the view to Trash.".into());
    }
    let mut was: SavedView = serde_json::from_value(event.before["saved"].clone())?;
    was.revision = current.revision;
    save(tx, was)?;
    Ok("Restored the previous view.".into())
}

pub(crate) fn named(conn: &Connection, actor: Actor, name: &str) -> Result<SavedView, CoreError> {
    let mut views = saved(conn)?;
    let teams = crate::teams::limits_for(conn, actor)?;
    if !teams.is_empty() {
        views.retain(|v| v.team.is_none_or(|id| teams.iter().any(|t| t.0 == id)));
    }
    let mut found = views.iter().filter(|v| name_key(&v.name) == name_key(name));
    match (found.next(), found.next()) {
        (Some(view), None) if view.view["v"] == 2 => Ok(view.clone()),
        (None, _) if views.is_empty() => {
            Err(CoreError::Invalid("There are no saved views yet.".into()))
        }
        (None, _) => Err(CoreError::Invalid(format!(
            "Choose a saved view by name. Available views: {}.",
            views
                .iter()
                .map(|v| v.name.as_str())
                .collect::<Vec<_>>()
                .join(", ")
        ))),
        _ => Err(CoreError::Invalid(
            "Open this view in the window and save it with a unique name.".into(),
        )),
    }
}

// The same open-issue filters as holds and valuesOf in the window. Layout never changes non list's order.
pub(crate) fn matching(
    conn: &Connection,
    view: &SavedView,
    now: i64,
    quiet_before: i64,
    on_match: impl FnMut(i64, &nonlinear_wire::IssueRow),
) -> Result<std::collections::HashSet<i64>, CoreError> {
    matching_in(conn, view, now, quiet_before, None, on_match)
}

pub(crate) fn matching_in(
    conn: &Connection,
    view: &SavedView,
    now: i64,
    quiet_before: i64,
    changed_issues: Option<&str>,
    mut on_match: impl FnMut(i64, &nonlinear_wire::IssueRow),
) -> Result<std::collections::HashSet<i64>, CoreError> {
    let zone = jiff::tz::TimeZone::system();
    let today = crate::days::day_of(now, &zone).ok_or_else(changed)?;
    let all = crate::rows::numbered_where(
        None,
        None,
        conn,
        &format!(
            "{} AND (?1 IS NULL OR i.team_id=?1) AND (?2 IS NULL OR i.project_id=?2) AND (NOT ?3 OR NOT s.hidden)
             AND (?4 OR ?5 = EXISTS(SELECT 1 FROM snoozed z
                WHERE z.whose='owner' AND z.issue_id=i.id AND z.woke_at IS NULL)) AND {}",
            crate::teams::open_condition("s.kind"),
            if changed_issues.is_some() { "i.id IN (SELECT value FROM json_each(?6))" } else { "?6 IS NULL" }
        ),
        params![view.team, view.project, view.view["layout"] == "board",
            view.view["snoozed"] == "show", view.view["snoozed"] == "only", changed_issues],
        quiet_before,
    )?;
    let filter = view.view["filter"].as_array().ok_or_else(changed)?;
    let mut found = std::collections::HashSet::new();
    'rows: for (id, row) in all {
        let due = row
            .due_on
            .as_deref()
            .and_then(|s| s.parse::<jiff::civil::Date>().ok())
            .map(|d| match today.duration_until(d).as_secs() / 86400 {
                ..0 => "overdue",
                0 => "today",
                1..=7 => "week",
                _ => "later",
            });
        for condition in filter {
            let any = condition["any"].as_array().ok_or_else(changed)?;
            if any.is_empty() {
                continue;
            }
            let values = match condition["by"].as_str() {
                Some(by) if by.starts_with("own ") => {
                    match row.fields.as_ref().and_then(|fields| fields.get(&by[4..])) {
                        Some(Value::Bool(b)) => json!(b.to_string()),
                        value => json!(value),
                    }
                }
                Some("status") => json!(row.status),
                Some("in_status") => {
                    // The window only keeps "more than" for days in a status.
                    if condition["is"] != true {
                        continue;
                    }
                    let day = crate::days::day_of(row.status_since, &zone).ok_or_else(changed)?;
                    if day.duration_until(today).as_secs() / 86400
                        <= any[0].as_i64().ok_or_else(changed)?
                    {
                        continue 'rows;
                    }
                    continue;
                }
                Some("flag") => {
                    let mut flags: Vec<_> = row
                        .flags
                        .iter()
                        .map(|f| match f {
                            crate::Flag::Blocked { .. } => json!("blocked"),
                            crate::Flag::SameFiles { .. } => json!("same_files"),
                            _ => json!(f),
                        })
                        .collect();
                    if due == Some("overdue") {
                        flags.push(json!("overdue"));
                    }
                    json!(flags)
                }
                Some("label") => json!(row.labels),
                Some("priority") => json!(row.priority),
                Some("area") => json!(row.area),
                Some("type") => json!(row.kind),
                Some("owner") => json!(row.owners),
                Some("cycle") => json!(row.cycle),
                // JSON tells 5 from 5.0, and a view has whichever the window wrote.
                Some("estimate") => {
                    if any.iter().any(|one| one.as_f64() == row.estimate) != condition["is"] {
                        continue 'rows;
                    }
                    continue;
                }
                Some("project") => json!(row.project),
                Some("milestone") => json!(row.milestone),
                Some("who") => json!(row.claim.as_ref().map(|c| &c.crew)),
                Some("due") => json!(due),
                _ => return Err(changed()),
            };
            let holds = any.iter().any(|value| match &values {
                Value::Array(items) => {
                    items.contains(value) || (items.is_empty() && value.is_null())
                }
                _ => value == &values,
            });
            if condition["is"] != holds {
                continue 'rows;
            }
        }
        on_match(id, &row);
        found.insert(id);
    }
    Ok(found)
}
