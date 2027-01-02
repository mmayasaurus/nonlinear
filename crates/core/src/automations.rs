//! A rule listens only after the caller has its answer. Its edits have the
//! owner's permissions, but the history identifies the automation.
use crate::Ms;
use crate::store::{Call, newest_event};
use crate::teams::team_id;
use crate::trash::Binned;
use crate::undo::Event;
use crate::undo_rules::{Way, held_after, way};
use crate::{
    Actor, Change, CoreError, Ctx, Edit, Field, InboxKind, IssueRow, Store, TrashKind, Tx, What,
};
use nonlinear_wire::{Automation, Effect, RuleBy, RuleCondition, SavedAutomation, When};
use nonlinear_wire::{AutomationRun, AutomationTrial};
use nonlinear_wire::{Frequency, Schedule};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet, VecDeque};

impl Store {
    /// An agent that is limited to some teams sees those of its own.
    pub fn automations(&self, actor: Actor, team: &str) -> Result<Vec<Automation>, CoreError> {
        self.read(|conn| {
            let allowed = crate::teams::limits_for(conn, actor)?;
            if !allowed.is_empty() && !allowed.iter().any(|(_, p)| p.eq_ignore_ascii_case(team)) {
                return Ok(vec![]);
            }
            list(conn, team_id(conn, team)?)
        })
    }

    pub fn save_automation(
        &self,
        ctx: &Ctx,
        from: Option<&Automation>,
        to: &Automation,
        before: Option<i64>,
    ) -> Result<SavedAutomation, CoreError> {
        owner(ctx)?;
        self.write(ctx, "save_automation", &(from, to, before), |tx| {
            let at = newest_event(tx.conn)?;
            let mut to = to.clone();
            // Reordering a stopped rule leaves its explanation in place.
            if from != Some(&to) {
                to.why = None;
                to.stopped_at = None;
            }
            let id = save(tx, from, to, before)?;
            Ok(SavedAutomation {
                id,
                events: crate::undo_rules::events_of_step(tx.conn, at)?,
            })
        })
    }
}

fn owner(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor != Actor::Owner {
        return Err(CoreError::Forbidden(
            "Only the owner can change automations.".into(),
        ));
    }
    Ok(())
}

// The window uses names. In the store, a number continues to mean the same
// person even if someone else later takes their old name.
fn people(
    rule: &mut Value,
    mut translate: impl FnMut(&mut Value, bool) -> Result<(), CoreError>,
) -> Result<(), CoreError> {
    if let Some(turns) = rule
        .pointer_mut("/when/clock/turns")
        .and_then(Value::as_array_mut)
    {
        for who in turns {
            translate(who, false)?;
        }
    }
    if let Some(conditions) = rule["only_if"].as_array_mut() {
        for condition in conditions {
            if condition["by"] == "filed_by"
                && let Some(any) = condition["any"].as_array_mut()
            {
                for who in any {
                    translate(who, true)?;
                }
            }
        }
    }
    if let Some(actions) = rule["then"].as_array_mut() {
        for action in actions {
            if action["set"]["field"] == "owners" {
                for key in ["add", "remove"] {
                    if let Some(names) = action["set"]["to"]
                        .get_mut(key)
                        .and_then(Value::as_array_mut)
                    {
                        for who in names {
                            translate(who, false)?;
                        }
                    }
                }
            }
        }
    }
    Ok(())
}

fn kept(conn: &Connection, rule: &Automation) -> Result<Value, CoreError> {
    let mut body = serde_json::to_value(rule)?;
    people(&mut body, |who, filer| {
        if filer {
            let Some(name) = who.as_str().and_then(|s| s.strip_prefix("crew ")) else {
                return Ok(());
            };
            *who = json!(name);
        }
        *who = crate::people::person(conn, who)?.kept();
        Ok(())
    })?;
    Ok(body)
}

fn shown(
    conn: &Connection,
    mut body: Value,
    id: i64,
    event: Option<i64>,
) -> Result<Automation, CoreError> {
    people(&mut body, |who, filer| {
        if let Some(name) = who.as_str() {
            let name = if filer {
                let Some(name) = name.strip_prefix("crew ") else {
                    return Ok(());
                };
                name
            } else if name == "owner" {
                return Ok(());
            } else {
                name
            };
            // Older saves used names. The first rename after that save still
            // names the original person, even after the old name was reused.
            let old = conn
                .prepare_cached(
                    "SELECT before ->> 'crew' FROM events WHERE kind='crew.rename'
                 AND id>coalesce(?1,(SELECT max(id) FROM events WHERE kind='automation.save'
                     AND after ->> 'automation'=?2),0)
                 AND before ->> '$.fields.name'=?3 ORDER BY id LIMIT 1",
                )?
                .query_row((event, id, name), |r| r.get::<_, i64>(0))
                .optional()?;
            let Some(old) = old else { return Ok(()) };
            *who = json!(old);
        }
        let name = crate::people::person(conn, who)?.name;
        *who = if filer {
            json!(format!("crew {name}"))
        } else {
            json!(name)
        };
        Ok(())
    })?;
    Ok(serde_json::from_value(body)?)
}

fn list(conn: &Connection, team: i64) -> Result<Vec<Automation>, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT a.id,t.prefix,a.body,a.next_at,a.next_day FROM automations a JOIN teams t ON t.id=a.team_id
        WHERE team_id=?1 AND a.trashed_at IS NULL AND t.trashed_at IS NULL ORDER BY a.position,a.id",
    )?;
    let mut rows = query.query([team])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        let mut rule = shown(
            conn,
            serde_json::from_str(&row.get::<_, String>(2)?)?,
            row.get(0)?,
            None,
        )?;
        rule.id = row.get(0)?;
        rule.team = row.get(1)?;
        rule.next_at = match (&rule.when, row.get::<_, Option<String>>(4)?) {
            (When::Clock(clock), Some(day)) => Some(local_time(clock, &day)?),
            _ => row.get(3)?,
        };
        all.push(rule);
    }
    Ok(all)
}

fn stale() -> CoreError {
    CoreError::Invalid("The automations changed. Review them and try again.".into())
}

fn save(
    tx: &Tx,
    from: Option<&Automation>,
    mut to: Automation,
    before: Option<i64>,
) -> Result<i64, CoreError> {
    let team = team_id(tx.conn, &to.team)?;
    let mut all = list(tx.conn, team)?;
    let old = all.iter().position(|one| one.id == to.id);
    // A tick or a time-zone change can move the next run while the form is open.
    let current = old.map(|i| all[i].clone());
    let mut shown = from.cloned();
    if let (Some(was), Some(now)) = (&mut shown, &current) {
        was.next_at = now.next_at;
    }
    if (to.id == 0) != from.is_none() || current != shown {
        return Err(stale());
    }
    let from = current.as_ref();
    to.name = crate::issues::clean_title(&to.name)?.to_owned();
    to.next_at = match &to.when {
        When::Clock(clock) => {
            let next = next_time(clock, tx.now)?;
            if !to.then.is_empty() || !to.only_if.is_empty() {
                return Err(stale());
            }
            if !to.on {
                None
            } else if let Some(was) = from.filter(|was| was.on && was.when == to.when) {
                was.next_at
            } else {
                Some(next)
            }
        }
        _ => None,
    };
    if to.minute == Some(0) || to.hour == Some(0) {
        return Err(CoreError::Invalid(
            "Enter a positive run limit or choose No limit.".into(),
        ));
    }
    if (!matches!(to.when, When::Clock(_)) && to.then.is_empty())
        || to.only_if.iter().any(|c| c.any.is_empty())
        || !has_fields(tx.conn, team, &to, from)?
    {
        return Err(CoreError::Invalid(
            "Choose an action and complete every condition.".into(),
        ));
    }
    for effect in &to.then {
        match effect {
            Effect::Comment(text) | Effect::Tell(text) | Effect::Accept(text)
                if text.trim().is_empty() =>
            {
                return Err(CoreError::Invalid("Enter a message.".into()));
            }
            Effect::Set {
                field: Field::Own,
                to,
            } if to.as_object().is_none_or(|map| map.len() != 1) => {
                return Err(CoreError::Invalid(
                    "Choose one custom field for each action.".into(),
                ));
            }
            Effect::Set { field, .. }
                if crate::edit_rules::rule_for(crate::edit_rules::Kind::Issue, *field)
                    .is_none() =>
            {
                return Err(CoreError::Invalid("Choose an issue field.".into()));
            }
            _ => {}
        }
    }
    let was = old.and_then(|i| all.get(i + 1)).map(|one| one.id);
    if from == Some(&to) && was == before {
        return Ok(to.id);
    }
    if let Some(i) = old {
        all.remove(i);
    }
    let pos = match before {
        Some(id) => all.iter().position(|one| one.id == id).ok_or_else(stale)?,
        None => all.len(),
    };
    let mut body = kept(tx.conn, &to)?;
    if to.id == 0 {
        tx.conn.execute(
            "INSERT INTO automations(team_id,name,body,position,switched_on) VALUES(?1,?2,?3,?4,?5)",
            params![team, to.name, body.to_string(), pos as i64, to.on],
        )?;
        to.id = tx.conn.last_insert_rowid();
        body["id"] = json!(to.id);
    } else {
        tx.conn.execute(
            "UPDATE automations SET name=?2,body=?3,switched_on=?4 WHERE id=?1",
            params![to.id, to.name, body.to_string(), to.on],
        )?;
    }
    set_next(tx.conn, to.id, to.next_at)?;
    all.insert(pos, to.clone());
    for (i, one) in all.iter().enumerate() {
        tx.conn.execute(
            "UPDATE automations SET position=?2 WHERE id=?1 AND position<>?2",
            (one.id, i as i64),
        )?;
    }
    let side = |one: &Automation, next: Option<i64>, value: Value| json!({"automation":one.id,"name":one.name,"value":value,"before":next});
    tx.event(
        "automation.save",
        None,
        match from {
            Some(one) => side(one, was, kept(tx.conn, one)?),
            None => Value::Null,
        },
        side(&to, before, body),
    )?;
    Ok(to.id)
}

fn reverse_skip(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let rule = event.after["automation"].as_i64().ok_or_else(stale)?;
    let to = event.before["at"].as_i64().ok_or_else(stale)?;
    let from = event.after["at"].as_i64().ok_or_else(stale)?;
    if from.min(to) <= tx.now {
        return Err(CoreError::Invalid(
            "The scheduled time has passed. Check the next date in Automations.".into(),
        ));
    }
    let team = tx
        .conn
        .query_row(
            "SELECT team_id FROM automations WHERE id=?1 AND trashed_at IS NULL",
            [rule],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(stale)?;
    if !list(tx.conn, team)?
        .iter()
        .any(|a| a.id == rule && a.on && a.next_at == Some(from))
        || tx
            .conn
            .prepare_cached(
                "SELECT 1 FROM events WHERE id>?1 AND kind GLOB 'automation.*'
             AND (before ->> 'automation'=?2 OR after ->> 'automation'=?2)",
            )?
            .exists((crate::undo_rules::last_of(tx.conn, event.id)?, rule))?
    {
        return Err(CoreError::Invalid(
            "This schedule has since changed or run. Check the next date in Automations.".into(),
        ));
    }
    set_next(tx.conn, rule, Some(to))?;
    let (kind, message) = if to < from {
        ("automation.unskip", "Restored the skipped date.")
    } else {
        ("automation.skip", "Skipped the scheduled issue.")
    };
    tx.event(kind, None, event.after.clone(), event.before.clone())?;
    Ok(message.into())
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    if matches!(event.kind.as_str(), "automation.skip" | "automation.unskip") {
        return reverse_skip(tx, event);
    }
    let read = |side: &Value| {
        shown(
            tx.conn,
            side["value"].clone(),
            side["automation"].as_i64().ok_or_else(stale)?,
            Some(event.id),
        )
    };
    let from = read(&event.after)?;
    if event.before.is_null() {
        if !list(tx.conn, team_id(tx.conn, &from.team)?)?
            .into_iter()
            .any(|mut current| {
                current.next_at = from.next_at;
                current == from
            })
        {
            return Err(stale());
        }
        let item = Binned::numbered(tx.conn, TrashKind::Automation, from.id)?.outside(tx.conn)?;
        crate::trash::put_in(tx, &item, None)?;
        return Ok("Moved the automation to Trash.".into());
    }
    // The one that it stood before can be in the trash by now. Then it stands last.
    let there = list(tx.conn, team_id(tx.conn, &from.team)?)?;
    let before = event.before["before"].as_i64();
    let before = before.filter(|id| there.iter().any(|one| one.id == *id));
    save(tx, Some(&from), read(&event.before)?, before)?;
    Ok("Restored the automation.".into())
}

// A missing field must never satisfy a negative condition or a check for an empty value.
fn has_fields(
    conn: &Connection,
    team: i64,
    rule: &Automation,
    from: Option<&Automation>,
) -> Result<bool, CoreError> {
    let mut ids = rule
        .only_if
        .iter()
        // Saving can keep a filter until its field is restored. Running still needs the field.
        .filter(|c| !from.is_some_and(|old| old.only_if.contains(c)))
        .filter_map(|c| match c.by {
            RuleBy::Own(id) => Some(id),
            _ => None,
        })
        .peekable();
    if ids.peek().is_none() {
        return Ok(true);
    }
    let fields = crate::own_fields::definitions(conn, Some(team))?;
    Ok(ids.all(|id| fields.iter().any(|field| field.id == id)))
}

fn fits(row: &IssueRow, conditions: &[RuleCondition]) -> bool {
    conditions.iter().all(|c| {
        c.is == c.any.iter().any(|v| match c.by {
            RuleBy::Own(id) => {
                let have = row
                    .fields
                    .as_ref()
                    .and_then(|values| values.get(&id.to_string()))
                    .unwrap_or(&Value::Null);
                crate::own_fields::same_value(have, v)
                    || have.as_array().is_some_and(|values| values.contains(v))
            }
            RuleBy::Type => *v == json!(row.kind),
            RuleBy::Priority => *v == row.priority,
            RuleBy::Area => *v == json!(row.area),
            RuleBy::Project => *v == json!(row.project),
            RuleBy::Label => v
                .as_i64()
                .map_or(row.labels.is_empty(), |id| row.labels.contains(&id)),
            RuleBy::FiledBy => {
                if row.outside {
                    v == "outside"
                } else if row.created_by == "owner" {
                    v == "owner"
                } else {
                    v == "agents" || *v == format!("crew {}", row.created_by)
                }
            }
        })
    })
}

fn listens(
    conn: &Connection,
    when: &When,
    event: &Event,
    row: Option<&IssueRow>,
) -> Result<bool, CoreError> {
    let kind = event.kind.as_str();
    Ok(match when {
        When::Filed => kind == "issue.create",
        When::EntersTriage => {
            matches!(kind, "issue.create" | "issue.status" | "issue.team")
                && row.map_or_else(
                    || kind != "issue.status" || event.after["kind"] == "triage",
                    |r| r.status_kind == "triage",
                )
        }
        When::Becomes(id) => kind == "issue.status" && event.after["column"] == *id,
        When::Changed(Field::Own) => kind == "issue.own",
        When::Changed(field) => {
            kind.starts_with("issue.")
                && event.after["fields"]
                    .get(crate::edit_events::name_of(*field))
                    .is_some()
        }
        When::GotStuck => {
            kind == "issue.stuck"
                && event.before["reason"].is_null()
                && !event.after["reason"].is_null()
        }
        When::SentBack => kind == "check.fail"
            && conn.query_row(
                "SELECT count(*)=2 FROM events WHERE kind='check.fail' AND issue_id=?1 AND id<=?2",
                (event.issue, event.id),
                |r| r.get(0),
            )?,
        When::PartsEnded | When::Clock(_) => false,
    })
}

fn allowed(effect: &Effect, outside: bool) -> bool {
    !outside
        || matches!(
            effect,
            Effect::Tell(_)
                | Effect::Comment(_)
                | Effect::Set {
                    field: Field::Priority
                        | Field::Labels
                        | Field::Area
                        | Field::Estimate
                        | Field::DueOn
                        | Field::StartsOn,
                    ..
                }
        )
}

fn apply(tx: &Tx, rule: &Automation, issue: i64, effect: &Effect) -> Result<(), CoreError> {
    let id = crate::issues::issue_name(tx.conn, issue)?;
    match effect {
        Effect::Set { field, to } => {
            let what = What::Issue(id);
            let thing = crate::things::Thing::find(tx.conn, &what)?;
            let mut from = if matches!(field, Field::Owners | Field::Labels) {
                Value::Null
            } else {
                crate::edit::now(tx.conn, &thing, *field)?
            };
            if *field == Field::Status && from.is_object() {
                from = from["status"].clone()
            }
            if from != *to {
                let change = Change {
                    field: *field,
                    from,
                    to: to.clone(),
                };
                crate::edit::edit_in(
                    tx,
                    &[Edit {
                        what,
                        changes: vec![change],
                    }],
                    crate::edit::Purpose::Change,
                )?;
            }
        }
        Effect::ToTeam(prefix) => {
            let found = crate::issues::find_issue(tx.conn, &id)?;
            let team = team_id(tx.conn, prefix)?;
            if team != found.team {
                crate::moved_issues::move_one(tx, &found, team, None)?;
            }
        }
        Effect::Comment(body) => {
            let system = Ctx {
                actor: Actor::System,
                ..tx.ctx.clone()
            };
            crate::issues::add_comment(
                &Tx {
                    ctx: &system,
                    ..*tx
                },
                issue,
                "comment",
                body,
                None,
            )?;
        }
        Effect::Tell(body) => {
            tx.event(
                "automation.tell",
                Some(issue),
                Value::Null,
                json!({"automation":rule.id,"reason":body}),
            )?;
            crate::inbox::tell_anyway(
                tx,
                InboxKind::Automation,
                crate::inbox::About::issue(issue),
            )?;
        }
        Effect::Accept(text) => {
            let mut lines = crate::lines::lines_now(tx.conn, issue)?;
            let Some(line) = lines.as_array_mut().and_then(|lines| {
                lines
                    .iter_mut()
                    .find(|line| line["text"] == *text && line["met"].is_null())
            }) else {
                return Ok(());
            };
            line["met"] = json!({"at":tx.now,"by":"system"});
            apply(
                tx,
                rule,
                issue,
                &Effect::Set {
                    field: Field::DoneMeans,
                    to: lines,
                },
            )?;
        }
        Effect::Wake => {
            if let Some(away) = crate::snooze::snoozed(tx.conn, issue, tx.now)? {
                crate::snooze::put_away(tx, issue, Some(&away), None)?;
            }
        }
        Effect::Trash => {
            let item = Binned::numbered(tx.conn, TrashKind::Issue, issue)?.outside(tx.conn)?;
            crate::trash::nobody_works_there(tx.conn, std::slice::from_ref(&item), &[])?;
            crate::trash::put_in(tx, &item, None)?;
        }
    }
    Ok(())
}

fn stop(
    tx: &Tx,
    rule: &Automation,
    issue: Option<i64>,
    cause: Option<i64>,
    why: &str,
) -> Result<(), CoreError> {
    if tx.conn.execute(
        "UPDATE automations SET body=json_set(body,'$.on',json('false'),'$.why',?2,'$.stopped_at',?3),
            switched_on=0 WHERE id=?1 AND switched_on=1",
        params![rule.id, why, tx.now],
    )? > 0
    {
        tx.event(
            "automation.stop",
            issue,
            Value::Null,
            json!({"automation":rule.id,"reason":format!("“{}” was turned off. {why}",rule.name)}),
        )?;
        crate::inbox::tell_anyway(
            tx,
            InboxKind::Automation,
            issue.map(crate::inbox::About::issue).unwrap_or_default(),
        )?;
        tx.conn.execute(
            "INSERT INTO automation_runs(event,automation,cause,issue,first_event,at,failed)
             VALUES(?1,?2,?3,?4,?1,?5,1)",
            params![newest_event(tx.conn)?, rule.id, cause, issue, tx.now],
        )?;
    }
    Ok(())
}

fn flooded(tx: &Tx, rule: &Automation, issue: i64) -> Result<bool, CoreError> {
    for (limit, span, one) in [(rule.minute, 60_000, false), (rule.hour, 3_600_000, true)] {
        if let Some(n) = limit
            && tx.conn.query_row(
                "SELECT count(*)>=?1 FROM automation_runs WHERE automation=?2 AND at>?3 AND at<=?4 AND (?5=0 OR issue=?6) AND failed=0",
                params![n, rule.id, tx.now.saturating_sub(span), tx.now.saturating_add(crate::clock::SMALL_CORRECTION), one, issue],
                |r| r.get::<_, bool>(0),
            )?
        {
            return Ok(true);
        }
    }
    Ok(false)
}

// New calls don't trigger rules until we know they describe new work.
fn triggers(op: &str) -> bool {
    matches!(
        op,
        "create_issue"
            | "create_many"
            | "take_offer"
            | "edit"
            | "place"
            | "cycle_dates"
            | "move_to_team"
            | "add_label"
            | "join_labels"
            | "set_field"
            | "set_status"
            | "judge"
            | "claim"
            | "sign_on"
            | "sign_off"
            | "unclaim"
            | "end_claim"
            | "handoff"
            | "prove"
            | "done"
            | "check"
            | "resolve"
            | "stuck"
            | "snooze"
            | "saw_pulls"
            | "automation_run"
    )
}

pub(crate) fn follow(tx: &Tx, since: i64) -> Result<(), CoreError> {
    let Some(call) = tx.call else { return Ok(()) };
    if tx.work_stopped()
        || !triggers(call.op)
        || !tx.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM automations WHERE switched_on=1 AND trashed_at IS NULL)",
            [],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Ok(());
    }
    let outside = call.op == "saw_pulls";
    let ctx = Ctx {
        actor: Actor::Owner,
        session: None,
        request_id: tx.ctx.request_id,
    };
    let tx = &Tx {
        ctx: &ctx,
        call: Some(Call {
            op: "automation_run",
            ..call
        }),
        ..*tx
    };
    let mut batches = VecDeque::from([(
        since,
        newest_event(tx.conn)?,
        Vec::<(Automation, i64, Vec<usize>)>::new(),
        outside,
    )]);
    let mut won = HashSet::new();
    let mut by_team = HashMap::new();
    let mut stopped = HashSet::new();
    while !batches.is_empty() {
        // Each generation sees the preceding edits. Load the issues together, even
        // when one edit touched hundreds of them.
        let mut pending = Vec::new();
        // Several sub-issues that close with one edit close their parent once: with the last
        // of them, and from outside if any of them came from there.
        let mut parents: Vec<Option<(i64, bool)>> = Vec::new();
        let mut closing = HashMap::new();
        let mut arrived = HashSet::new();
        let mut ids = HashSet::new();
        let mut ranges = std::mem::take(&mut batches);
        let Some((first, _, _, _)) = ranges.front() else {
            break;
        };
        let Some((_, last, _, _)) = ranges.back() else {
            break;
        };
        let mut stmt = tx.conn.prepare_cached(
            "SELECT e.id,e.issue_id,e.kind,e.before,e.after,i.parent_id,i.outside FROM events e
             JOIN issues i ON i.id=e.issue_id WHERE e.id>?1 AND e.id<=?2
             AND (e.kind LIKE 'issue.%' OR e.kind='check.fail') ORDER BY e.id",
        )?;
        let mut rows = stmt.query([*first, *last])?;
        while let Some(r) = rows.next()? {
            let event = issue_event(r)?;
            while ranges.front().is_some_and(|(_, end, _, _)| event.id > *end) {
                ranges.pop_front();
            }
            let Some((scan, _, path, external)) = ranges.front() else {
                break;
            };
            if event.id <= *scan {
                continue;
            }
            let issue = r.get(1)?;
            let parent = if ends(&event) {
                r.get::<_, Option<i64>>(5)?
            } else {
                None
            };
            ids.insert(issue);
            ids.extend(parent);
            let mut part_outside: bool = r.get(6)?;
            if let Some(parent) = parent {
                let earlier = closing.insert(parent, (pending.len(), part_outside));
                if let Some((earlier, was)) = earlier {
                    parents[earlier] = None;
                    part_outside |= was;
                    closing.insert(parent, (pending.len(), part_outside));
                }
            }
            parents.push(parent.map(|parent| (parent, part_outside)));
            pending.push((event, issue, path.clone(), *external));
        }
        if pending.is_empty() {
            break;
        }
        let mut cards =
            crate::rows::rows_of(tx.conn, &ids.into_iter().collect::<Vec<_>>(), tx.now)?;
        for ((event, source, chain, outside), parent) in pending.into_iter().zip(parents) {
            let id = event.id;
            let part_outside = parent.is_some_and(|(_, outside)| outside);
            'issues: for issue in parent.map(|(id, _)| id).into_iter().chain([source]) {
                let Some(mut row) = cards.remove(&issue) else {
                    continue;
                };
                let team = row.team.clone();
                if !by_team.contains_key(&team) {
                    let number = team_id(tx.conn, &team)?;
                    let mut rules = Vec::new();
                    for rule in list(tx.conn, number)? {
                        if rule.on && has_fields(tx.conn, number, &rule, None)? {
                            rules.push(rule);
                        }
                    }
                    by_team.insert(team.clone(), rules);
                }
                let rules = &by_team[&team];
                let mut chain = chain.clone();
                for rule in rules {
                    if tx.work_stopped() {
                        return Ok(());
                    }
                    if stopped.contains(&rule.id) {
                        continue;
                    }
                    if row.team != team {
                        break;
                    }
                    let matches = if source != issue {
                        rule.when == When::PartsEnded
                            && row.children.0 == row.children.1
                            && row.children.1 > 0
                    } else {
                        listens(tx.conn, &rule.when, &event, Some(&row))?
                            // One that is filed right into Triage leaves two events, and arrives once.
                            && (rule.when != When::EntersTriage || arrived.insert((rule.id, issue)))
                    };
                    if !matches || !fits(&row, &rule.only_if) {
                        continue;
                    }
                    let external = outside
                        || row.outside
                        || source != issue && part_outside
                        || event.after.get("pull").is_some();
                    // Skip the savepoint when earlier rules have already set every field.
                    let mut fields = Vec::new();
                    let mut actions = Vec::new();
                    for (index, effect) in rule.then.iter().enumerate() {
                        if !allowed(effect, external) {
                            continue;
                        }
                        if let Effect::Set { field, to } = effect
                            && *field != Field::Labels
                        {
                            let own = if *field == Field::Own {
                                to.as_object()
                                    .and_then(|values| values.keys().next())
                                    .cloned()
                            } else {
                                None
                            };
                            let key = (issue, *field, own);
                            if won.contains(&key)
                                && !chain.iter().any(|(one, on, made)| {
                                    one.id == rule.id && *on == issue && made.contains(&index)
                                })
                            {
                                continue;
                            }
                            fields.push(key);
                        }
                        actions.push((index, effect));
                    }
                    if actions.is_empty() {
                        continue;
                    }
                    let before = newest_event(tx.conn)?;
                    let kept = tx.shifts.borrow().len();
                    let mut repeated = None;
                    let mut skipped = false;
                    let mut made = Vec::new();
                    let mut reason =
                        "Check the conditions and actions, then turn the automation back on.";
                    let result = tx.try_record(|| {
                        for (index, effect) in actions {
                            let at = newest_event(tx.conn)?;
                            reason = match effect {
                                Effect::Set {
                                    field: Field::Labels,
                                    ..
                                } => "Couldn’t change the labels. Check that the label is available to this team.",
                                Effect::Set {
                                    field: Field::Project,
                                    ..
                                } => "Couldn’t set the project. Choose a project on this team.",
                                Effect::ToTeam(_) => {
                                    "Couldn’t move the issue. Check the team and any work in progress."
                                }
                                Effect::Set {
                                    field: Field::Status,
                                    ..
                                } => "Couldn’t change the status. Check the status and any work in progress.",
                                _ => "Check the conditions and actions, then turn the automation back on.",
                            };
                            // A label can change who has to check the issue, even
                            // when the automation never mentions the proof level.
                            if external
                                && matches!(
                                    effect,
                                    Effect::Set {
                                        field: Field::Labels,
                                        ..
                                    }
                                )
                            {
                                let before = crate::labels::own_level(tx.conn, issue)?;
                                apply(tx, rule, issue, effect)?;
                                if before != crate::labels::own_level(tx.conn, issue)? {
                                    reason = "This label changes the proof level. Choose a different label for outside reports.";
                                    return Err(CoreError::Invalid(reason.into()));
                                }
                            } else {
                                match apply(tx, rule, issue, effect) {
                                    Err(CoreError::Held { .. }) if matches!(effect, Effect::Trash) => {
                                        skipped = true;
                                        continue;
                                    }
                                    result => result?,
                                }
                            }
                            if newest_event(tx.conn)? > at {
                                if let Some(start) = chain.iter().rposition(|(one, on, done)| {
                                    one.id == rule.id && *on == issue && done.contains(&index)
                                }) {
                                    repeated = Some(start);
                                    reason = "These automations kept triggering each other. Review their conditions.";
                                    return Err(CoreError::Invalid(reason.into()));
                                }
                                made.push(index);
                            }
                        }
                        if !made.is_empty() && flooded(tx, rule, issue)? {
                            reason = "This automation reached its run limit. Review the limits in More options.";
                            return Err(CoreError::Invalid(reason.into()));
                        }
                        Ok(())
                    });
                    if let Err(error) = result {
                        tx.shifts.borrow_mut().truncate(kept);
                        if tx.conn.is_autocommit() {
                            return Err(error);
                        }
                        // Keep words from other issues and removed fields out of the rule and its history.
                        stop(tx, rule, Some(issue), Some(id), reason)?;
                        stopped.insert(rule.id);
                        if let Some(start) = repeated {
                            for (other, _, _) in &chain[start..] {
                                if stopped.insert(other.id) {
                                    stop(tx, other, Some(issue), Some(id), reason)?;
                                }
                            }
                        }
                        continue;
                    }
                    won.extend(fields);
                    if made.is_empty() && !skipped {
                        continue;
                    }
                    tx.event(
                        "automation.run",
                        Some(issue),
                        Value::Null,
                        json!({"automation":rule.id,"name":rule.name,"held":skipped}),
                    )?;
                    let last = newest_event(tx.conn)?;
                    tx.conn.execute(
                        "INSERT INTO automation_runs(event,automation,cause,issue,first_event,at,failed)
                         VALUES(?1,?2,?3,?4,?5,?6,0)",
                        params![last, rule.id, id, issue, before + 1, tx.now],
                    )?;
                    if !made.is_empty() {
                        let mut refresh = false;
                        for &index in &made {
                            match &rule.then[index] {
                                Effect::Set {
                                    field: Field::Area,
                                    to,
                                } => row.area = to.as_str().map(String::from),
                                Effect::Set {
                                    field: Field::Type,
                                    to,
                                } => row.kind = to.as_str().map(String::from),
                                Effect::Set {
                                    field: Field::Priority,
                                    to,
                                } => row.priority = to.as_u64().unwrap_or_default() as u8,
                                Effect::Comment(_)
                                | Effect::Tell(_)
                                | Effect::Wake
                                | Effect::Accept(_) => (),
                                _ => refresh = true,
                            }
                        }
                        // Only events that can trigger another rule belong in its path.
                        if made.iter().any(|&index| {
                            !matches!(rule.then[index], Effect::Comment(_) | Effect::Tell(_))
                        }) {
                            chain.push((rule.clone(), issue, made));
                            batches.push_back((before, last, chain.clone(), external));
                        }
                        if refresh {
                            let Some(current) =
                                crate::rows::rows_of(tx.conn, &[issue], tx.now)?.remove(&issue)
                            else {
                                continue 'issues;
                            };
                            row = current;
                        }
                    }
                }
                cards.insert(issue, row);
            }
        }
    }
    Ok(())
}

fn issue_event(r: &rusqlite::Row<'_>) -> Result<Event, CoreError> {
    Ok(Event {
        id: r.get(0)?,
        issue: r.get(1)?,
        kind: r.get(2)?,
        before: serde_json::from_str(&r.get::<_, String>(3)?)?,
        after: serde_json::from_str(&r.get::<_, String>(4)?)?,
    })
}

fn ends(event: &Event) -> bool {
    event.kind == "issue.status"
        && !crate::teams::finishes(event.before["kind"].as_str().unwrap_or_default())
        && crate::teams::finishes(event.after["kind"].as_str().unwrap_or_default())
}

fn run_changes(
    conn: &Connection,
    first: i64,
    end: i64,
) -> Result<Vec<(i64, Way, String)>, CoreError> {
    let mut changes = Vec::new();
    // These reversals require the original move or comment to still be in place.
    // A later trip to Trash belongs to a different decision.
    let mut query = conn.prepare_cached(
        "SELECT e.id,e.kind,e.after,CASE e.kind
           WHEN 'comment.add' THEN EXISTS(SELECT 1 FROM comments
             WHERE id=e.after->>'comment' AND trashed_at IS NULL)
           WHEN 'issue.team' THEN EXISTS(SELECT 1 FROM issues
             WHERE id=e.issue_id AND team_id<>e.before->>'team')
           WHEN 'issue.trash' THEN NOT EXISTS(SELECT 1 FROM events later
             WHERE later.issue_id=e.issue_id AND later.id>e.id
               AND later.kind='issue.trash' AND later.undoes IS NULL)
           ELSE 1 END
         FROM events e WHERE e.id>=?1 AND e.id<?2 AND e.op='automation_run' ORDER BY e.id",
    )?;
    let mut rows = query.query((first, end))?;
    while let Some(row) = rows.next()? {
        let kind: String = row.get(1)?;
        let after: Value = serde_json::from_str(&row.get::<_, String>(2)?)?;
        let back = if !row.get::<_, bool>(3)? {
            Way::Never
        } else if kind == "comment.add" {
            Way::Reason
        } else {
            way(&kind)
        };
        let words = match kind.as_str() {
            "comment.add" => "Added a comment".into(),
            "issue.own" => after["words"]
                .as_str()
                .unwrap_or("Changed a custom field")
                .into(),
            "issue.proof_level" => "Changed the proof level".into(),
            "automation.tell" => "Sent a notification".into(),
            "issue.team" => "Moved to another team".into(),
            "issue.trash" => "Moved to Trash".into(),
            "issue.snooze" | "issue.snooze_time" => "Unsnoozed the issue".into(),
            "issue.create" => "Created an issue".into(),
            "issue.status" => format!("Moved to {}", after["status"].as_str().unwrap_or_default()),
            _ => {
                if let Some(field) = crate::edit_rules::field_of(&kind) {
                    let value = &after["fields"][crate::edit_events::name_of(field)];
                    match crate::history_fields::field_words(conn, field, value)? {
                        Some(text) => format!("Set {} to {text}", field.called()),
                        None => format!("Changed {}", field.called()),
                    }
                } else {
                    String::new()
                }
            }
        };
        // Putting a scheduled filing in Trash keeps its initial owners and labels with it.
        if kind == "issue.create" {
            changes.clear();
        }
        if changes.first().is_none_or(|(_, way, _)| *way != Way::Trash) {
            changes.push((row.get(0)?, back, words));
        }
    }
    Ok(changes)
}

fn can_reverse(changes: &[(i64, Way, String)], trashed: bool) -> bool {
    !changes.is_empty()
        && changes.iter().all(|(_, way, _)| *way != Way::Never)
        && trashed == changes.iter().any(|(_, way, _)| *way == Way::PutBack)
}

impl Store {
    pub fn automation_runs(&self, team: &str) -> Result<Vec<AutomationRun>, CoreError> {
        let now = self.now();
        self.read(|conn| {
            let zone = jiff::tz::TimeZone::system();
            let today = crate::days::last_days(1, now, &zone).unwrap_or(now);
            let since = crate::days::last_days(30, now, &zone).unwrap_or(now);
            let mut query = conn.prepare(
                "SELECT r.event,r.automation,r.at,r.first_event,r.failed,r.undone,e.step,
                t.prefix||'-'||i.number,i.title,i.emptied_at IS NOT NULL,e.after ->> 'held',e.after ->> 'reason',i.id,i.trashed_at IS NOT NULL,t.trashed_at IS NOT NULL
                FROM automation_runs r JOIN automations a ON a.id=r.automation JOIN events e ON e.id=r.event
                LEFT JOIN issues i ON i.id=r.issue LEFT JOIN teams t ON t.id=i.team_id
                WHERE a.team_id=?1 AND a.trashed_at IS NULL AND r.at>=?2 ORDER BY r.event DESC",
            )?;
            let mut rows = query.query((team_id(conn, team)?, since))?;
            let mut all = Vec::new();
            while let Some(r) = rows.next()? {
                let event = r.get(0)?;
                let at = r.get(2)?;
                let failed = r.get(4)?;
                let gone: bool = r.get(9)?;
                let undone = !failed
                    && (r.get::<_, Option<i64>>(5)?.is_some() || !held_after(conn, r.get(6)?, i64::MAX)?);
                let changes = if gone || failed {
                    vec![]
                } else {
                    run_changes(conn, r.get(3)?, event)?
                };
                let mut can_undo = !undone && !r.get::<_, bool>(14)? && can_reverse(&changes, r.get(13)?);
                let mut words: Vec<_> = changes
                    .iter()
                    .filter_map(|(_, _, text)| (!text.is_empty()).then_some(text.clone()))
                    .collect();
                if failed {
                    words.extend(r.get::<_, Option<String>>(11)?);
                } else if r.get::<_, Option<bool>>(10)?.unwrap_or(false) {
                    words.push("An agent was working on the issue, so it wasn’t moved to Trash.".into());
                }
                if can_undo
                    && changes
                        .first()
                        .is_some_and(|(_, way, _)| *way == Way::Trash)
                    && crate::trash::changed_since_filing(conn, &[r.get::<_, i64>(12)?], Some(r.get(6)?))?
                {
                    can_undo = false;
                    words.push(
                        "Work has started on this issue. Review it before moving it to Trash.".into(),
                    );
                }
                all.push(AutomationRun {
                    event,
                    automation: r.get(1)?,
                    at,
                    today: at >= today,
                    failed,
                    undone,
                    can_undo,
                    issue: r.get(7)?,
                    title: if gone { None } else { r.get(8)? },
                    changes: words,
                });
            }
            Ok(all)
        })
    }

    // The run log takes back only the selected actions. It must never undo
    // the filing, check or edit that caused them.
    pub fn undo_automation(
        &self,
        ctx: &Ctx,
        rule: i64,
        events: &[i64],
        anyway: Option<&str>,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        self.write(ctx, "undo_automation", &(rule, events, anyway), |tx| {
            let mut ways = Vec::new();
            let mut filings = Vec::new();
            let mut query = tx.conn.prepare(
                "SELECT r.first_event,r.event,e.step,i.trashed_at IS NOT NULL FROM automation_runs r
                JOIN events e ON e.id=r.event JOIN automations a ON a.id=r.automation JOIN issues i ON i.id=r.issue
                JOIN teams t ON t.id=i.team_id AND t.trashed_at IS NULL
                WHERE r.automation=?1 AND r.event IN (SELECT value FROM json_each(?2)) AND NOT r.failed
                AND r.undone IS NULL AND a.trashed_at IS NULL AND i.emptied_at IS NULL ORDER BY r.event",
            )?;
            let mut rows = query.query((rule, serde_json::to_string(events)?))?;
            let mut count = 0;
            while let Some(row) = rows.next()? {
                if !held_after(tx.conn, row.get(2)?, i64::MAX)? {
                    return Err(stale());
                }
                let changes = run_changes(tx.conn, row.get(0)?, row.get(1)?)?;
                if !can_reverse(&changes, row.get(3)?) {
                    return Err(stale());
                }
                if let [(id, Way::Trash, _)] = changes.as_slice() {
                    filings.push(*id);
                } else {
                    ways.extend(changes.into_iter().map(|(id, way, _)| (id, way)));
                }
                count += 1;
            }
            if count != events.len() || (ways.is_empty() && filings.is_empty()) {
                return Err(stale());
            }
            let mut undone = Vec::new();
            // Each filing has its own first event for the changed-since-filing check.
            for id in filings {
                undone.extend(crate::undo::reverse(tx, &[(id, Way::Trash)], None, false, None)?.events);
            }
            if !ways.is_empty() {
                undone.extend(crate::undo::reverse(tx, &ways, None, false, anyway)?.events);
            }
            tx.event(
                "automation.undo",
                None,
                Value::Null,
                json!({"automation":rule,"runs":events}),
            )?;
            tx.conn.execute(
                "UPDATE automation_runs SET undone=?1 WHERE event IN (SELECT value FROM json_each(?2))",
                (newest_event(tx.conn)?, serde_json::to_string(events)?),
            )?;
            crate::inbox::take_back_notifications(tx, &ways.iter().map(|(id, _)| *id).collect::<Vec<_>>())?;
            Ok(undone)
        })
    }
}

impl Store {
    /// Walk backward. A later edit's "before" is the value the earlier
    /// rule would have seen. Never substitute today's value for a lost one.
    pub fn try_automation(&self, rule: &Automation) -> Result<AutomationTrial, CoreError> {
        let now = self.now();
        let since = crate::days::last_days(30, now, &jiff::tz::TimeZone::system()).unwrap_or(now);
        self.read(|conn| {
            let team = team_id(conn, &rule.team)?;
            if !has_fields(conn, team, rule, None)? {
                return Err(CoreError::Invalid(
                    "A custom field is unavailable. Review the conditions.".into(),
                ));
            }
            if let When::Clock(clock) = &rule.when {
                let mut at = match rule.next_at {
                    Some(at) => at,
                    None => next_time(clock, now)?,
                };
                let mut next = vec![at];
                let zone = jiff::tz::TimeZone::system();
                for _ in 0..2 {
                    let day = crate::days::day_of(at.max(now), &zone).ok_or_else(stale)?;
                    at = after_filing(clock, day, &zone)?;
                    next.push(at);
                }
                return Ok(AutomationTrial {
                    next,
                    next_owner: next_owner(conn, rule.id, clock)?.cloned(),
                    ..Default::default()
                });
            }
            let mut trial = AutomationTrial {
                not_known: conn.query_row(
                    "SELECT count(*) FROM imported_history h JOIN issues i ON i.id=h.issue_id
                             WHERE h.at>=?1 AND i.team_id=?2",
                    (since, team),
                    |r| r.get(0),
                )?,
                ..Default::default()
            };
            let mut query = conn.prepare(
                "SELECT e.id,e.issue_id,e.kind,e.before,e.after,e.op,i.parent_id,coalesce(e.step,e.id),
                CASE WHEN e.op='automation_run' THEN
                  (SELECT event FROM automation_runs WHERE event>=e.id ORDER BY event LIMIT 1)
                END
                FROM events e JOIN issues i ON i.id=e.issue_id
                WHERE e.at>=?1 AND (i.team_id=?2 OR EXISTS(SELECT 1 FROM events m WHERE m.issue_id=i.id AND m.kind='issue.team' AND m.at>=?1 AND m.before ->> 'team'=?2))
                AND (e.kind LIKE 'issue.%' OR e.kind='check.fail') ORDER BY e.id DESC",
            )?;
            let mut rows = query.query((since, team))?;
            let mut events = Vec::new();
            let mut ids = HashSet::new();
            let parts = rule.when == When::PartsEnded;
            while let Some(r) = rows.next()? {
                let issue: i64 = r.get(1)?;
                let parent: Option<i64> = r.get(6)?;
                ids.insert(issue);
                if parts {
                    ids.extend(parent);
                }
                events.push((
                    issue_event(r)?,
                    issue,
                    r.get::<_, Option<String>>(5)?,
                    parent,
                    r.get::<_, i64>(7)?,
                    r.get::<_, Option<i64>>(8)?,
                ));
            }
            let mut protected = HashSet::new();
            for effect in &rule.then {
                if let Effect::Set {
                    field: Field::Labels,
                    to,
                } = effect
                {
                    for id in ["add", "remove"]
                        .iter()
                        .flat_map(|key| to[*key].as_array().into_iter().flatten())
                        .filter_map(Value::as_i64)
                    {
                        if conn
                            .query_row("SELECT grp,name FROM labels WHERE id=?1", [id], |r| {
                                Ok(crate::label_names::own_look(
                                    r.get::<_, Option<String>>(0)?.as_deref(),
                                    &r.get::<_, String>(1)?,
                                ))
                            })
                            .optional()?
                            .unwrap_or(false)
                        {
                            protected.insert(id);
                        }
                    }
                }
            }
            let mut uncertain = HashSet::new();
            let mut state = crate::rows::rows_of(conn, &ids.into_iter().collect::<Vec<_>>(), now)?;
            // Filing writes the issue before its status, labels and owners. Live rules see
            // all those choices together, before the follow-up actions of the same step.
            let mut phase = None;
            let mut post = HashMap::new();
            let mut arrived = HashSet::new();
            for (event, issue, op, parent, step, run) in events {
                let group = Some((step, run));
                if phase != group {
                    post.clear();
                    arrived.clear();
                    phase = group;
                }
                if event.after["removed"] == true {
                    state.remove(&issue);
                    post.remove(&issue);
                }
                let external = op.as_deref() == Some("saw_pulls") || event.after.get("pull").is_some();
                let listens_here = op.as_deref().is_some_and(triggers);
                // Walk the parent's open count back along with its children.
                // A move or a missing relationship makes earlier counts uncertain.
                if parts && let Some(parent) = parent {
                    let outside = state.get(&issue).map(|child| child.outside);
                    if outside.is_none()
                        || matches!(
                            event.kind.as_str(),
                            "issue.parent" | "issue.trash" | "issue.put_back" | "issue.team"
                        )
                    {
                        uncertain.insert(parent);
                    }
                    let closed =
                        |side: &Value| crate::teams::finishes(side["kind"].as_str().unwrap_or_default());
                    let ended = ends(&event);
                    if let Some(above) = state.get_mut(&parent)
                        && !uncertain.contains(&parent)
                    {
                        if ended {
                            if listens_here
                                && above.team == rule.team
                                && above.children.0 == above.children.1
                                && above.children.1 > 0
                            {
                                count_match(
                                    &mut trial,
                                    rule,
                                    above,
                                    external || outside.unwrap_or(true) || above.outside,
                                    &protected,
                                );
                            }
                            above.children.0 = above.children.0.saturating_sub(1);
                        } else if event.kind == "issue.status"
                            && closed(&event.before)
                            && !closed(&event.after)
                        {
                            above.children.0 += 1;
                        } else if event.kind == "issue.create" {
                            above.children.1 = above.children.1.saturating_sub(1);
                        }
                    } else if ended && listens_here {
                        trial.not_known += 1;
                    }
                }
                let Some(row) = state.get_mut(&issue) else {
                    if listens_here && listens(conn, &rule.when, &event, None)? {
                        trial.not_known += 1;
                    }
                    continue;
                };
                let seen = post.entry(issue).or_insert_with(|| row.clone());
                if listens_here
                    && seen.team == rule.team
                    && listens(conn, &rule.when, &event, Some(seen))?
                    && (rule.when != When::EntersTriage || arrived.insert(issue))
                {
                    count_match(&mut trial, rule, seen, seen.outside || external, &protected);
                }
                if event.kind == "issue.team" {
                    let (Some(team), Some(status)) = (
                        event.before["team"].as_i64(),
                        event.before["status"].as_i64(),
                    ) else {
                        state.remove(&issue);
                        continue;
                    };
                    row.team = crate::claims::team_prefix(conn, team)?;
                    row.status = status;
                    row.status_kind = crate::teams::kind_before_move(conn, event.id)?;
                    row.project = event.before["project"].as_i64();
                    row.labels = event.before["labels"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(Value::as_i64)
                        .collect();
                }
                if event.kind == "issue.own"
                    && let Some(id) = event.before["own_field"].as_i64()
                {
                    let values = row.fields.get_or_insert_default();
                    let old = &event.before["value"];
                    if old.is_null() {
                        values.remove(&id.to_string());
                    } else {
                        values.insert(id.to_string(), old.clone());
                    }
                }
                let fields = &event.before["fields"];
                if let Some(priority) = fields["priority"].as_u64() {
                    row.priority = priority as u8
                }
                if let Some(kind) = fields.get("type") {
                    row.kind = kind.as_str().map(String::from)
                }
                if let Some(area) = fields.get("area") {
                    row.area = area.as_str().map(String::from)
                }
                if let Some(project) = fields.get("project") {
                    row.project = project.as_i64()
                }
                if let Some(day) = fields.get("due_on") {
                    row.due_on = day.as_str().map(String::from);
                }
                if let Some(day) = fields.get("starts_on") {
                    row.starts_on = day.as_str().map(String::from);
                }
                if let Some(title) = fields["title"].as_str() {
                    row.title = title.into()
                }
                // Labels and owners are stored as the additions and removals
                // needed to get back to the previous state.
                for add in [false, true] {
                    let key = if add { "add" } else { "remove" };
                    if let Some(ids) = fields["labels"][key].as_array() {
                        for id in ids.iter().filter_map(Value::as_i64) {
                            if add {
                                row.labels.push(id)
                            } else {
                                row.labels.retain(|v| *v != id)
                            }
                        }
                    }
                    if let Some(ids) = fields["owners"][key].as_array() {
                        for id in ids {
                            let name = crate::people::person(conn, id)?.name;
                            if add {
                                row.owners.push(name)
                            } else {
                                row.owners.retain(|v| *v != name)
                            }
                        }
                    }
                }
                if let Some(outside) = event.before["outside"].as_bool() {
                    row.outside = outside
                }
                if let Some(column) = event.before["column"].as_i64() {
                    row.status = column;
                    row.status_kind = event.before["kind"].as_str().unwrap_or_default().into();
                }
            }
            Ok(trial)
        })
    }
}

fn count_match(
    trial: &mut AutomationTrial,
    rule: &Automation,
    row: &IssueRow,
    outside: bool,
    protected: &HashSet<i64>,
) {
    trial.looked_at += 1;
    if !fits(row, &rule.only_if) {
        return;
    }
    if outside
        && protected.iter().any(|id| {
            rule.then.iter().any(|effect| {
                let Effect::Set {
                    field: Field::Labels,
                    to,
                } = effect
                else {
                    return false;
                };
                let operation = if row.labels.contains(id) {
                    "remove"
                } else {
                    "add"
                };
                to[operation]
                    .as_array()
                    .is_some_and(|ids| ids.contains(&json!(id)))
            })
        })
    {
        return;
    }
    let mut changed = false;
    for effect in &rule.then {
        if !allowed(effect, outside) {
            continue;
        }
        changed |= match effect {
            Effect::Set { field, to } => match field {
                Field::Own => to.as_object().is_some_and(|changes| {
                    changes.iter().any(|(key, value)| {
                        let have = row
                            .fields
                            .as_ref()
                            .and_then(|values| values.get(key))
                            .unwrap_or(&Value::Null);
                        !crate::own_fields::same_value(have, value)
                    })
                }),
                Field::Title => *to != row.title,
                Field::Area => *to != json!(row.area),
                Field::DueOn => *to != json!(row.due_on),
                Field::StartsOn => *to != json!(row.starts_on),
                Field::Priority => *to != row.priority,
                Field::Status => *to != row.status,
                Field::Type => *to != json!(row.kind),
                Field::Project => *to != json!(row.project),
                Field::Labels | Field::Owners => ["add", "remove"].into_iter().any(|key| {
                    to[key].as_array().is_some_and(|values| {
                        values.iter().any(|v| {
                            let has = if *field == Field::Labels {
                                v.as_i64().is_some_and(|id| row.labels.contains(&id))
                            } else {
                                row.owners.iter().any(|name| v == name)
                            };
                            has == (key == "remove")
                        })
                    })
                }),
                _ => {
                    trial.not_known += 1;
                    return;
                }
            },
            Effect::ToTeam(to) => *to != row.team,
            Effect::Comment(_) | Effect::Tell(_) => true,
            Effect::Accept(_) | Effect::Wake | Effect::Trash => {
                trial.not_known += 1;
                return;
            }
        };
    }
    if changed {
        trial.changed.push((row.id.clone(), row.title.clone()));
    }
}

// A catch-up this morning also counts as today's run, in the preview as well as when filing.
fn after_filing(
    clock: &Schedule,
    day: jiff::civil::Date,
    zone: &jiff::tz::TimeZone,
) -> Result<Ms, CoreError> {
    let tomorrow = day.tomorrow().map_err(|_| stale())?;
    next_time(
        clock,
        crate::days::beginning_of(tomorrow, zone).ok_or_else(stale)? - 1,
    )
}

fn next_time(clock: &Schedule, after: Ms) -> Result<Ms, CoreError> {
    let invalid = || CoreError::Invalid("Choose a day and a time for this schedule.".into());
    let (h, m) = clock.at.split_once(':').ok_or_else(invalid)?;
    let h = h
        .parse::<i8>()
        .ok()
        .filter(|v| (0..24).contains(v))
        .ok_or_else(invalid)?;
    let m = m
        .parse::<i8>()
        .ok()
        .filter(|v| (0..60).contains(v))
        .ok_or_else(invalid)?;
    let zone = jiff::tz::TimeZone::system();
    let mut day = crate::days::day_of(after, &zone).ok_or_else(invalid)?;
    if let Some(first) = &clock.first_on {
        day = day.max(first.parse().map_err(|_| invalid())?);
    }
    // Even the 31st comes once a month, on the last day of shorter months.
    for _ in 0..=31 {
        let fits = match &clock.every {
            Frequency::Day => true,
            Frequency::Week(days) => days.contains(&day.weekday().to_sunday_zero_offset()),
            Frequency::MonthDay(n) => {
                (1..=31).contains(n) && day.day() == (*n).min(day.last_of_month().day())
            }
        };
        if fits {
            let at = day
                .at(h, m, 0, 0)
                .to_zoned_datetime(zone.clone())
                .map_err(|_| invalid())?
                .timestamp()
                .as_millisecond();
            if at > after {
                return Ok(at);
            }
        }
        day = day.tomorrow().map_err(|_| invalid())?;
    }
    Err(invalid())
}

fn set_next(conn: &Connection, id: i64, next: Option<Ms>) -> Result<(), CoreError> {
    let day = next
        .and_then(|at| crate::days::day_of(at, &jiff::tz::TimeZone::system()))
        .map(|d| d.to_string());
    conn.execute(
        "UPDATE automations SET next_at=?2,next_day=?3 WHERE id=?1",
        (id, next, day),
    )?;
    Ok(())
}

fn local_time(clock: &Schedule, day: &str) -> Result<Ms, CoreError> {
    let midnight = crate::days::beginning_of(
        day.parse().map_err(|_| stale())?,
        &jiff::tz::TimeZone::system(),
    )
    .ok_or_else(stale)?;
    next_time(clock, midnight - 1)
}

fn next_owner<'a>(
    conn: &Connection,
    id: i64,
    clock: &'a Schedule,
) -> Result<Option<&'a String>, CoreError> {
    if clock.turns.is_empty() {
        return Ok(None);
    }
    let filed: i64 = conn.query_row(
        "SELECT count(*) FROM automation_runs WHERE automation=?1 AND cause IS NULL AND failed=0 AND undone IS NULL",
        [id],
        |row| row.get(0),
    )?;
    Ok(clock.turns.get(filed as usize % clock.turns.len()))
}

fn waiting(conn: &Connection, id: i64, clock: &Schedule) -> Result<bool, CoreError> {
    if !clock.wait {
        return Ok(false);
    }
    let kind: Option<String> = conn
        .query_row(
            "SELECT s.kind FROM issues i JOIN statuses s ON s.id=i.status_id
         WHERE i.id=(SELECT issue FROM automation_runs WHERE automation=?1 AND cause IS NULL
             AND failed=0 AND undone IS NULL ORDER BY event DESC LIMIT 1) AND i.trashed_at IS NULL",
            [id],
            |r| r.get(0),
        )
        .optional()?;
    Ok(kind.is_some_and(|kind| !crate::teams::finishes(&kind)))
}

fn due(
    conn: &Connection,
    now: Ms,
    restoring: bool,
) -> Result<Vec<(i64, i64, Schedule)>, CoreError> {
    let today = crate::days::day_of(now, &jiff::tz::TimeZone::system())
        .ok_or_else(stale)?
        .to_string();
    let mut q = conn.prepare_cached(
        "SELECT DISTINCT a.team_id FROM automations a JOIN teams t ON a.team_id=t.id
        WHERE a.switched_on=1 AND a.trashed_at IS NULL AND t.trashed_at IS NULL
        AND a.next_at IS NOT NULL AND (a.next_day<=?1 OR a.next_day IS NULL)",
    )?;
    let mut due = Vec::new();
    for team in q.query_map([today], |r| r.get(0))? {
        let team = team?;
        for rule in list(conn, team)? {
            if rule.on
                && rule.next_at.is_some_and(|at| at <= now)
                && let When::Clock(clock) = rule.when
                && (restoring || !waiting(conn, rule.id, &clock)?)
            {
                due.push((team, rule.id, clock));
            }
        }
    }
    Ok(due)
}

impl Store {
    pub fn skip_automation(&self, ctx: &Ctx, rule: i64, at: Ms) -> Result<(), CoreError> {
        owner(ctx)?;
        self.write(ctx, "skip_automation", &(rule, at), |tx| {
            let team = tx
                .conn
                .query_row("SELECT team_id FROM automations WHERE id=?1", [rule], |r| {
                    r.get(0)
                })
                .optional()?
                .ok_or_else(stale)?;
            let old = list(tx.conn, team)?
                .into_iter()
                .find(|a| a.id == rule && a.on && a.next_at == Some(at))
                .ok_or_else(stale)?;
            let When::Clock(clock) = old.when else {
                return Err(stale());
            };
            let next = next_time(&clock, at.max(tx.now))?;
            set_next(tx.conn, rule, Some(next))?;
            tx.event(
                "automation.skip",
                None,
                json!({"automation":rule,"at":at}),
                json!({"automation":rule,"at":next}),
            )
        })
    }

    /// No worker or local calendar lookup is needed without an active schedule.
    pub fn has_schedules(&self) -> Result<bool, CoreError> {
        self.read(|conn| {
            Ok(conn
                .prepare_cached(
                    "SELECT EXISTS(SELECT 1 FROM automations a JOIN teams t ON t.id=a.team_id
                 WHERE a.switched_on=1 AND a.trashed_at IS NULL AND a.next_at IS NOT NULL
                 AND t.trashed_at IS NULL)",
                )?
                .query_row([], |r| r.get(0))?)
        })
    }

    pub fn run_schedules(&self) -> Result<(), CoreError> {
        match self.file_what_is_due() {
            // What is due is filed once Nonlinear has gone back, or hasn't.
            Err(CoreError::GoingBack) => Ok(()),
            done => done,
        }
    }

    fn file_what_is_due(&self) -> Result<(), CoreError> {
        if self.work_stopped() {
            return Ok(());
        }
        let check = self.before_pause();
        check()?;
        let scheduled = self.read(|conn| due(conn, self.now(), false))?;
        let ctx = Ctx {
            actor: Actor::Owner,
            ..crate::store::SYSTEM
        };
        for (team, id, _) in scheduled {
            check()?;
            self.write(&ctx, "automation_run", &(), |tx| {
                check()?;
                if tx.work_stopped() { return Ok(()); }
                // A second tick or Skip may have got here first.
                let Some(rule) = list(tx.conn, team)?
                    .into_iter()
                    .find(|one| one.id == id && one.on && one.next_at.is_some_and(|at| at <= tx.now))
                else {
                    return Ok(());
                };
                let When::Clock(ref clock) = rule.when else {
                    return Ok(());
                };
                if waiting(tx.conn, id, clock)? {
                    return Ok(());
                }
                let first = newest_event(tx.conn)? + 1;
                let kept = tx.shifts.borrow().len();
                let result = tx.try_record(|| {
                    let zone = jiff::tz::TimeZone::system();
                    let today = crate::days::day_of(tx.now, &zone).ok_or_else(stale)?;
                    let next = after_filing(clock, today, &zone)?;
                    let due = clock
                        .due_after_days
                        .map(|days| {
                            let span = jiff::Span::new()
                                .try_days(i64::from(days))
                                .map_err(|_| stale())?;
                            today
                                .checked_add(span)
                                .map(|day| day.to_string())
                                .map_err(|_| stale())
                        })
                        .transpose()?;
                    let owner = next_owner(tx.conn, id, clock)?;
                    let issue = crate::issues::scheduled(tx, &rule.team, clock.template, owner, due)?;
                    set_next(tx.conn, id, Some(next))?;
                    tx.event(
                        "automation.run",
                        Some(issue),
                        Value::Null,
                        json!({"automation":id,"name":rule.name,"next":next}),
                    )?;
                    Ok(issue)
                });
                let issue = match result {
                    Ok(issue) => issue,
                    Err(error) => {
                        tx.shifts.borrow_mut().truncate(kept);
                        if tx.conn.is_autocommit() {
                            return Err(error);
                        }
                        stop(
                            tx,
                            &rule,
                            None,
                            None,
                            "Check the template and schedule, then turn the automation back on.",
                        )?;
                        return Ok(());
                    }
                };
                tx.conn.execute(
                    "INSERT INTO automation_runs(event,automation,issue,first_event,at,failed) VALUES(?1,?2,?3,?4,?5,0)",
                    params![newest_event(tx.conn)?, id, issue, first, tx.now],
                )?;
                Ok(())
            })?;
        }
        Ok(())
    }
}

// Don't make up runs from before a restore, even when a previous issue is still open.
pub(crate) fn after_restore(tx: &Tx, restored: Option<&Binned>) -> Result<(), CoreError> {
    for (team, id, clock) in due(tx.conn, tx.now, true)? {
        if let Some(one) = restored {
            let target = if one.kind == TrashKind::Team {
                team
            } else {
                id
            };
            if one.id != target {
                continue;
            }
        }
        set_next(tx.conn, id, Some(next_time(&clock, tx.now)?))?;
    }
    Ok(())
}
