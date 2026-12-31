//! A field belongs to one team or to all of them. Values follow the issue, even
//! through a team where the field is hidden. Only emptying the trash clears them.
use crate::issues::Found;
use crate::sizes::{LINE, NAME, PREF, SHORTER, at_most};
use crate::store::newest_event;
use crate::trash::{Binned, put_in};
use crate::undo::Event;
use crate::{Actor, CoreError, Ctx, StandDownCode, Store, TrashKind, Tx};
use nonlinear_wire::{FieldKind as Kind, Filled, OwnField, is_readable_line, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};

impl Store {
    pub fn fields(&self, actor: Actor, team: Option<&str>) -> Result<Vec<OwnField>, CoreError> {
        self.read(|conn| {
            crate::teams::listed(
                conn,
                actor,
                team,
                |team| definitions(conn, team),
                |row| row.team.as_deref(),
            )
        })
    }

    pub fn save_field(&self, ctx: &Ctx, field: OwnField) -> Result<(i64, Vec<i64>), CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change fields.".into(),
            ));
        }
        self.write(ctx, "save_field", &field, |tx| {
            let mut events = Vec::new();
            let id = save(tx, field.clone(), Some(&mut events))?;
            Ok((id, events))
        })
    }

    pub fn set_field(
        &self,
        ctx: &Ctx,
        id: &str,
        field: &str,
        value: Option<&str>,
    ) -> Result<Vec<i64>, CoreError> {
        self.write(ctx, "set_field", &(id, field, value), |tx| {
            let issue = crate::access::find_to_change(tx, id)?;
            crate::access::may_change(tx, &issue)?;
            let fields = definitions(tx.conn, Some(issue.team))?;
            let field = named(&fields, field)?;
            let to = value
                .map(|v| typed(tx.conn, field, v))
                .transpose()?
                .unwrap_or_default();
            let before = newest_event(tx.conn)?;
            write(tx, &issue, field, to, None)?;
            let after = newest_event(tx.conn)?;
            Ok(if after > before { vec![after] } else { vec![] })
        })
    }
}

fn changed() -> CoreError {
    CoreError::Invalid("This field changed. Check the current value and try again.".into())
}

pub(crate) fn definitions(
    conn: &Connection,
    team: Option<i64>,
) -> Result<Vec<OwnField>, CoreError> {
    let mut q = conn.prepare_cached(
        "SELECT f.id,f.name,t.prefix,f.kind,f.choices,f.agents_may_set,f.position,f.revision
        FROM own_fields f LEFT JOIN teams t ON t.id=f.team_id
        WHERE f.trashed_at IS NULL AND t.trashed_at IS NULL AND (?1 IS NULL OR f.team_id IS NULL OR f.team_id=?1)
        ORDER BY f.position,f.id",
    )?;
    let mut rows = q.query([team])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        all.push(OwnField {
            id: row.get(0)?,
            name: row.get(1)?,
            team: row.get(2)?,
            kind: serde_json::from_str(&row.get::<_, String>(3)?)?,
            choices: serde_json::from_str(&row.get::<_, String>(4)?)?,
            agents_may_set: row.get(5)?,
            position: row.get(6)?,
            revision: row.get(7)?,
        });
    }
    Ok(all)
}

fn save(tx: &Tx, mut field: OwnField, mut events: Option<&mut Vec<i64>>) -> Result<i64, CoreError> {
    let conn = tx.conn;
    let team = field
        .team
        .as_deref()
        .map(|s| crate::teams::team_id(conn, s))
        .transpose()?;
    let all = definitions(conn, None)?;
    field.name = field.name.trim().to_owned();
    at_most(NAME, &field.name, "A field name", SHORTER)?;
    let overlaps = |f: &OwnField| f.team.is_none() || field.team.is_none() || f.team == field.team;
    if field.name.is_empty()
        || !is_readable_line(&field.name)
        || field.name.contains('=')
        || all
            .iter()
            .any(|f| f.id != field.id && name_key(&f.name) == name_key(&field.name) && overlaps(f))
    {
        return Err(CoreError::Invalid(
            "Choose a unique field name without an equals sign.".into(),
        ));
    }
    let mut names = HashSet::new();
    for (i, choice) in field.choices.iter_mut().enumerate() {
        choice.name = choice.name.trim().to_owned();
        at_most(NAME, &choice.name, "A choice", SHORTER)?;
        if field.kind == Kind::SomeOf && choice.name.contains(',') {
            return Err(CoreError::Invalid(
                "Remove commas from choice names. A comma separates the choices you select.".into(),
            ));
        }
        if choice.name.is_empty()
            || !is_readable_line(&choice.name)
            || !names.insert(name_key(&choice.name))
            || choice.color.as_deref().is_some_and(|v| {
                v.len() > 32 || !v.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
            })
        {
            return Err(CoreError::Invalid(
                "Give each choice a different name and a color from the list.".into(),
            ));
        }
        choice.id = i as i64 + 1;
        choice.position = choice.id;
    }
    if matches!(field.kind, Kind::OneOf | Kind::SomeOf) == field.choices.is_empty() {
        return Err(CoreError::Invalid(
            "Use choices only for choice fields. Add at least one choice.".into(),
        ));
    }
    let choices = serde_json::to_string(&field.choices)?;
    at_most(PREF, &choices, "The list of choices", SHORTER)?;
    if field.id == 0 {
        field.revision = 1;
        conn.execute(
            "INSERT INTO own_fields(team_id,name,kind,choices,agents_may_set,position,revision)
            VALUES(?1,?2,?3,?4,?5,?6,1)",
            params![
                team,
                field.name,
                serde_json::to_string(&field.kind)?,
                choices,
                field.agents_may_set,
                field.position
            ],
        )?;
        field.id = conn.last_insert_rowid();
        note(tx, None, &field)?;
    } else {
        let old = all.iter().find(|f| f.id == field.id).ok_or_else(changed)?;
        if old.revision != field.revision
            || old.team != field.team
            || old.kind != field.kind
            || old.choices != field.choices
        {
            return Err(changed());
        }
        // When the gap runs out, the window sends the next field's position.
        // Make room in the same call so undo restores every position together.
        if let Some(events) = &mut events
            && old.position != field.position
        {
            let mut position = field.position;
            for other in all
                .iter()
                .filter(|f| f.id != old.id && overlaps(f) && f.position >= field.position)
            {
                if other.position > position {
                    break;
                }
                position = position.checked_add(1).ok_or_else(changed)?;
                let mut next = other.clone();
                next.position = position;
                update(tx, other, &mut next)?;
                events.push(newest_event(conn)?);
            }
        }
        update(tx, old, &mut field)?;
    }
    if let Some(events) = events {
        events.push(newest_event(conn)?);
    }
    Ok(field.id)
}

fn update(tx: &Tx, old: &OwnField, field: &mut OwnField) -> Result<(), CoreError> {
    field.revision += 1;
    tx.conn.execute(
        "UPDATE own_fields SET name=?2,agents_may_set=?3,position=?4,revision=?5 WHERE id=?1",
        params![
            field.id,
            field.name,
            field.agents_may_set,
            field.position,
            field.revision
        ],
    )?;
    if old.name != field.name {
        refresh(tx.conn, field.id)?
    }
    note(tx, Some(old), field)
}

fn note(tx: &Tx, before: Option<&OwnField>, field: &OwnField) -> Result<(), CoreError> {
    tx.event(
        "own_field.save",
        None,
        json!({"own_field":field.id,"saved":before}),
        json!({"own_field":field.id,"saved":field}),
    )
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let mut after: OwnField = serde_json::from_value(event.after["saved"].clone())?;
    let current = definitions(tx.conn, None)?
        .into_iter()
        .find(|f| f.id == after.id)
        .ok_or_else(changed)?;
    after.revision = current.revision;
    if current != after {
        return Err(changed());
    }
    if event.before["saved"].is_null() {
        put_in(
            tx,
            &Binned::numbered(tx.conn, TrashKind::OwnField, current.id)?,
            None,
        )?;
        return Ok("Moved the field to Trash.".into());
    }
    let mut was: OwnField = serde_json::from_value(event.before["saved"].clone())?;
    was.revision = current.revision;
    save(tx, was, None)?;
    Ok("Restored the field.".into())
}

fn named<'a>(fields: &'a [OwnField], name: &str) -> Result<&'a OwnField, CoreError> {
    unique(fields.iter(), name)?
        .ok_or_else(|| CoreError::Invalid("Choose a field from non fields.".into()))
}

fn unique<'a>(
    fields: impl Iterator<Item = &'a OwnField>,
    name: &str,
) -> Result<Option<&'a OwnField>, CoreError> {
    let key = name_key(name);
    let mut found = fields.filter(|f| name_key(&f.name) == key);
    let first = found.next();
    if found.next().is_some() {
        return Err(CoreError::Invalid(
            "Two fields have this name. Rename one in team settings and try again.".into(),
        ));
    }
    Ok(first)
}

fn typed(conn: &Connection, f: &OwnField, text: &str) -> Result<Value, CoreError> {
    let bad = || {
        CoreError::Invalid(format!(
            "Check the value for {}. Use non fields to see its type and choices.",
            f.name
        ))
    };
    let choice = |s: &str| {
        f.choices
            .iter()
            .find(|c| name_key(&c.name) == name_key(s.trim()))
            .map(|c| c.id)
            .ok_or_else(bad)
    };
    Ok(match f.kind {
        Kind::YesNo => match name_key(text).as_str() {
            "TRUE" | "YES" => json!(true),
            "FALSE" | "NO" => json!(false),
            _ => return Err(bad()),
        },
        Kind::Number => serde_json::from_str::<Value>(text)
            .ok()
            .filter(Value::is_number)
            .ok_or_else(bad)?,
        Kind::OneOf => json!(choice(text)?),
        Kind::SomeOf => json!(text.split(',').map(choice).collect::<Result<Vec<_>, _>>()?),
        Kind::Person if text == "owner" => json!(0),
        Kind::Person => crate::people::person(conn, &json!(text))?
            .can_be_chosen()?
            .kept(),
        _ => json!(text),
    })
}

fn split(line: &str) -> Result<(&str, &str), CoreError> {
    line.split_once('=')
        .ok_or_else(|| CoreError::Invalid("Enter a field as Name=Value.".into()))
}

pub(crate) fn file(tx: &Tx, issue: &Found, lines: &[String]) -> Result<(), CoreError> {
    if lines.is_empty() {
        return Ok(());
    }
    let fields = definitions(tx.conn, Some(issue.team))?;
    let mut seen = HashSet::new();
    for line in lines {
        let (name, text) = split(line)?;
        let f = named(&fields, name)?;
        if !seen.insert(f.id) {
            return Err(CoreError::Invalid("Enter each field only once.".into()));
        }
        write(tx, issue, f, typed(tx.conn, f, text)?, None)?;
    }
    Ok(())
}

pub(crate) fn matching(
    conn: &Connection,
    candidates: &[(i64, String)],
    lines: &[String],
    limit: usize,
) -> Result<Vec<i64>, CoreError> {
    let fields = definitions(conn, None)?;
    let ids = candidates.iter().map(|(id, _)| *id).collect::<Vec<_>>();
    let values = of_rows(conn, &serde_json::to_string(&ids)?)?;
    // Teams can use the same name for different kinds of fields.
    let mut by_team = BTreeMap::new();
    let mut matches = Vec::new();
    for (id, team) in candidates {
        let tests = match by_team.entry(team) {
            std::collections::btree_map::Entry::Occupied(e) => e.into_mut(),
            std::collections::btree_map::Entry::Vacant(e) => {
                let mut tests = Vec::new();
                for line in lines {
                    let (name, text) = split(line)?;
                    let available = fields
                        .iter()
                        .filter(|f| f.team.as_ref().is_none_or(|t| t == team));
                    let Some(f) = unique(available, name)? else {
                        break;
                    };
                    tests.push((f.id.to_string(), typed(conn, f, text)?));
                }
                e.insert(tests)
            }
        };
        if tests.len() == lines.len()
            && tests.iter().all(|(key, value)| {
                let Some(have) = values.get(id).and_then(|v| v.get(key)) else {
                    return false;
                };
                same_value(value, have)
                    || value.as_array().is_some_and(|any| {
                        have.as_array()
                            .is_some_and(|got| any.iter().all(|v| got.contains(v)))
                    })
            })
        {
            matches.push(*id);
            if matches.len() == limit {
                break;
            }
        }
    }
    Ok(matches)
}

type RowValues = BTreeMap<String, Value>;
pub(crate) fn of_rows(conn: &Connection, ids: &str) -> Result<BTreeMap<i64, RowValues>, CoreError> {
    let mut q = conn.prepare_cached(
        "SELECT v.issue_id,v.field_id,v.value FROM issue_fields v
        JOIN own_fields f ON f.id=v.field_id JOIN issues i ON i.id=v.issue_id
        WHERE v.issue_id IN (SELECT value FROM json_each(?1)) AND v.value IS NOT NULL
          AND f.trashed_at IS NULL AND (f.team_id IS NULL OR f.team_id=i.team_id)",
    )?;
    let mut rows = q.query([ids])?;
    let mut all = BTreeMap::<i64, RowValues>::new();
    while let Some(r) = rows.next()? {
        all.entry(r.get(0)?).or_default().insert(
            r.get::<_, i64>(1)?.to_string(),
            serde_json::from_str(&r.get::<_, String>(2)?)?,
        );
    }
    Ok(all)
}

pub(crate) fn filled(
    conn: &Connection,
    issue: i64,
) -> Result<Option<BTreeMap<String, Filled>>, CoreError> {
    let mut q = conn.prepare_cached(
        "SELECT v.field_id,v.value,v.author FROM issue_fields v
        JOIN own_fields f ON f.id=v.field_id JOIN issues i ON i.id=v.issue_id
        WHERE v.issue_id=?1 AND v.value IS NOT NULL AND f.trashed_at IS NULL
          AND NOT EXISTS(SELECT 1 FROM teams t WHERE t.id=f.team_id AND t.trashed_at IS NOT NULL)
          AND (f.team_id IS NULL OR f.team_id=i.team_id)",
    )?;
    let mut rows = q.query([issue])?;
    let mut all = BTreeMap::new();
    let mut fields = None;
    while let Some(row) = rows.next()? {
        let id: i64 = row.get(0)?;
        if fields.is_none() {
            fields = Some(definitions(conn, None)?);
        }
        let field = fields
            .as_ref()
            .and_then(|fields| fields.iter().find(|f| f.id == id))
            .ok_or_else(changed)?;
        let value = serde_json::from_str(&row.get::<_, String>(1)?)?;
        all.insert(
            id.to_string(),
            Filled {
                name: field.name.clone(),
                text: words(conn, field, &value)?,
                value,
                by: crate::views::shown(conn, row.get(2)?)?,
            },
        );
    }
    Ok((!all.is_empty()).then_some(all))
}

pub(crate) fn values(conn: &Connection, issue: i64) -> Result<Value, CoreError> {
    Ok(json!(
        of_rows(conn, &format!("[{issue}]"))?
            .remove(&issue)
            .unwrap_or_default()
    ))
}

// The window sends an integral number without a decimal point.
pub(crate) fn same_value(a: &Value, b: &Value) -> bool {
    if a == b {
        return true;
    }
    // Converting the integer to a float could round away a concurrent edit.
    let (decimal, integer) = if a.is_f64() { (a, b) } else { (b, a) };
    decimal.is_f64()
        && decimal.as_f64().is_some_and(|d| {
            d.fract() == 0.0
                && integer
                    .as_i64()
                    .map(i128::from)
                    .or_else(|| integer.as_u64().map(i128::from))
                    == Some(d as i128)
        })
}

pub(crate) fn as_seen(
    conn: &Connection,
    issue: i64,
    from: &Value,
    to: &Value,
) -> Result<bool, CoreError> {
    let now = values(conn, issue)?;
    Ok(to.as_object().is_some_and(|map| {
        map.iter().all(|(k, v)| {
            (v.get("add").is_some() && v.get("remove").is_some())
                || (from.is_object() && (same_value(&now[k], &from[k]) || same_value(&now[k], v)))
        })
    }))
}

pub(crate) fn fill(tx: &Tx, issue: &Found, to: &Value) -> Result<(), CoreError> {
    let fields = definitions(tx.conn, Some(issue.team))?;
    for (key, v) in to.as_object().ok_or_else(changed)? {
        let f = fields
            .iter()
            .find(|f| f.id.to_string() == *key)
            .ok_or_else(changed)?;
        write(tx, issue, f, v.clone(), None)?;
    }
    Ok(())
}

fn words(conn: &Connection, f: &OwnField, v: &Value) -> Result<String, CoreError> {
    let choice = |n: &Value| {
        f.choices
            .iter()
            .find(|c| Some(c.id) == n.as_i64())
            .map(|c| c.name.clone())
            .ok_or_else(changed)
    };
    if v.is_null() {
        return Ok(String::new());
    }
    Ok(match f.kind {
        Kind::YesNo => if v == true { "Yes" } else { "No" }.into(),
        Kind::Person if v == 0 => "owner".into(),
        Kind::Person => crate::people::person(conn, v)?.name,
        Kind::OneOf => choice(v)?,
        Kind::SomeOf => v
            .as_array()
            .ok_or_else(changed)?
            .iter()
            .map(choice)
            .collect::<Result<Vec<_>, _>>()?
            .join(", "),
        _ => v
            .as_str()
            .map(str::to_owned)
            .unwrap_or_else(|| v.to_string()),
    })
}

fn write(
    tx: &Tx,
    issue: &Found,
    f: &OwnField,
    mut to: Value,
    restore: Option<&str>,
) -> Result<(), CoreError> {
    let conn = tx.conn;
    let old: Option<(String, String)> = conn.query_row(
        "SELECT value,author FROM issue_fields WHERE issue_id=?1 AND field_id=?2 AND value IS NOT NULL",
        params![issue.id, f.id], |r| Ok((r.get(0)?, r.get(1)?))
    ).optional()?;
    let (from, by) = match old {
        Some((s, by)) => (serde_json::from_str::<Value>(&s)?, by),
        None => (Value::Null, String::new()),
    };
    if matches!(tx.ctx.actor, Actor::Crew(_)) && (!f.agents_may_set || by == "owner") {
        return Err(CoreError::StandDown {
            code: StandDownCode::Blocked,
            message: format!("Ask the owner to change {}.", f.name),
            detail: json!({"field":f.id}),
        });
    }
    let bad = || CoreError::Invalid(format!("Choose a valid value for {}.", f.name));
    if !to.is_null() {
        match f.kind {
            Kind::Text if to.as_str().is_some_and(is_readable_line) => at_most(
                LINE,
                to.as_str().unwrap_or_default(),
                "The field value",
                SHORTER,
            )?,
            Kind::Link if to.is_string() => {
                crate::links::check(to.as_str().unwrap_or_default(), &f.name)?
            }
            Kind::Number if to.is_number() => {}
            Kind::Date if crate::edit_forms::is_day(&to) => {}
            Kind::YesNo if to.is_boolean() => {}
            Kind::Person if to == 0 || to == "owner" => to = json!(0),
            Kind::Person => {
                let person = crate::people::person(conn, &to)?;
                to = if restore.is_some() {
                    person
                } else {
                    person.can_be_chosen()?
                }
                .kept();
            }
            Kind::OneOf if f.choices.iter().any(|c| to.as_i64() == Some(c.id)) => {}
            Kind::SomeOf => {
                let mut chosen = from.as_array().cloned().unwrap_or_default();
                if let Some(all) = to.as_array() {
                    chosen = all.clone()
                } else {
                    let add = to["add"].as_array().ok_or_else(bad)?;
                    let remove = to["remove"].as_array().ok_or_else(bad)?;
                    chosen.retain(|n| !remove.contains(n));
                    chosen.extend(add.iter().cloned());
                }
                if !chosen
                    .iter()
                    .all(|v| f.choices.iter().any(|c| Some(c.id) == v.as_i64()))
                {
                    return Err(bad());
                }
                chosen.sort_by_key(|v| v.as_i64());
                chosen.dedup();
                to = if chosen.is_empty() {
                    Value::Null
                } else {
                    json!(chosen)
                };
            }
            _ => return Err(bad()),
        }
    }
    if same_value(&from, &to) {
        return Ok(());
    }
    let author = restore.map(str::to_owned).unwrap_or(tx.ctx.actor.author()?);
    conn.execute(
        "INSERT INTO issue_fields(issue_id,field_id,value,author) VALUES(?1,?2,?3,?4)
        ON CONFLICT(issue_id,field_id) DO UPDATE SET value=excluded.value,author=excluded.author",
        params![
            issue.id,
            f.id,
            (!to.is_null()).then(|| to.to_string()),
            author
        ],
    )?;
    let side = |value: &Value, by: &str| -> Result<Value, CoreError> {
        Ok(
            json!({"own_field":f.id,"value":value,"by":by,"words":format!("{}: {}",f.name,words(conn,f,value)?)}),
        )
    };
    tx.event(
        "issue.own",
        Some(issue.id),
        side(&from, &by)?,
        side(&to, &author)?,
    )?;
    crate::issues::touch(tx, issue.id)?;
    crate::search::refresh_issue(conn, issue.id)
}

fn called(name: &str) -> String {
    format!("“{name}” field")
}

// A step can change several custom fields. Use today's name even after a rename.
pub(crate) fn is_about(conn: &Connection, event: i64, field: &str) -> Result<bool, CoreError> {
    Ok(crate::history::one(
        conn,
        "SELECT f.name FROM events e JOIN own_fields f ON f.id=e.after->>'own_field' WHERE e.id=?1",
        event,
    )?
    .is_some_and(|name| called(&name) == field))
}

pub(crate) fn unfill(
    tx: &Tx,
    event: &Event,
    over: &mut Vec<crate::ChangedSince>,
) -> Result<String, CoreError> {
    let id = event.issue.ok_or_else(changed)?;
    let issue = crate::issues::find_issue(tx.conn, &crate::issues::issue_name(tx.conn, id)?)?;
    let field = definitions(tx.conn, Some(issue.team))?
        .into_iter()
        .find(|f| Some(f.id) == event.after["own_field"].as_i64())
        .ok_or_else(changed)?;
    let now = &values(tx.conn, id)?[field.id.to_string()];
    if same_value(now, &event.before["value"]) {
        return Ok(String::new());
    }
    let different = !same_value(now, &event.after["value"]);
    let later = crate::edit::later_choice(tx, event.id, different)?;
    if different || later.is_some() {
        let text = |value: &Value| {
            (!value.is_null())
                .then(|| words(tx.conn, &field, value))
                .transpose()
        };
        over.push(crate::ChangedSince {
            what: issue.name.clone(),
            field: Some(crate::Field::Own),
            called: called(&field.name),
            now: text(now)?,
            back: text(&event.before["value"])?,
            at: later.as_ref().map(|(_, at)| *at),
            by: later
                .map(|(by, _)| crate::views::shown(tx.conn, by))
                .transpose()?,
            also: None,
        });
    }
    write(
        tx,
        &issue,
        &field,
        event.before["value"].clone(),
        event.before["by"].as_str(),
    )?;
    Ok(format!("Restored {}.", field.name))
}

pub(crate) fn search_words(
    conn: &Connection,
    issue: i64,
) -> Result<Vec<(String, String)>, CoreError> {
    let Some(values) = filled(conn, issue)? else {
        return Ok(Vec::new());
    };
    Ok(values
        .into_values()
        .map(|v| (format!("{} {}", v.name, v.text), v.by))
        .collect())
}

pub(crate) fn refresh(conn: &Connection, field: i64) -> Result<(), CoreError> {
    let mut q =
        conn.prepare("SELECT issue_id FROM issue_fields WHERE field_id=?1 AND value IS NOT NULL")?;
    for id in q.query_map([field], |r| r.get(0))? {
        crate::search::refresh_issue(conn, id?)?
    }
    Ok(())
}
