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
use rusqlite::{Connection, params};
use serde_json::{Value, json};
use std::collections::{HashSet, VecDeque};

impl Store {
    pub fn automations(&self, team: &str) -> Result<Vec<Automation>, CoreError> {
        self.read(|conn| list(conn, team_id(conn, team)?))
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

fn list(conn: &Connection, team: i64) -> Result<Vec<Automation>, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT a.id,t.prefix,a.body,a.next_at FROM automations a JOIN teams t ON t.id=a.team_id
        WHERE team_id=?1 AND a.trashed_at IS NULL AND t.trashed_at IS NULL ORDER BY a.position,a.id",
    )?;
    let mut rows = query.query([team])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        let mut rule: Automation = serde_json::from_str(&row.get::<_, String>(2)?)?;
        rule.id = row.get(0)?;
        rule.team = row.get(1)?;
        rule.next_at = row.get(3)?;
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
    if (to.id == 0) != from.is_none() || old.map(|i| &all[i]) != from {
        return Err(stale());
    }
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
    if (!matches!(to.when, When::Clock(_)) && to.then.is_empty())
        || to.only_if.iter().any(|c| c.any.is_empty())
    {
        return Err(CoreError::Invalid(
            "Choose an action and finish each condition.".into(),
        ));
    }
    for effect in &to.then {
        match effect {
            Effect::Comment(text) | Effect::Tell(text) | Effect::Accept(text)
                if text.trim().is_empty() =>
            {
                return Err(CoreError::Invalid("Enter a message.".into()));
            }
            Effect::Answer { question, text }
                if question.trim().is_empty() || text.trim().is_empty() =>
            {
                return Err(CoreError::Invalid(
                    "Enter the question and your answer.".into(),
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
    if to.id == 0 {
        tx.conn.execute(
            "INSERT INTO automations(team_id,name,body,position,switched_on) VALUES(?1,?2,?3,?4,?5)",
            params![team, to.name, serde_json::to_string(&to)?, pos as i64, to.on],
        )?;
        to.id = tx.conn.last_insert_rowid();
    } else {
        tx.conn.execute(
            "UPDATE automations SET name=?2,body=?3,switched_on=?4 WHERE id=?1",
            params![to.id, to.name, serde_json::to_string(&to)?, to.on],
        )?;
    }
    tx.conn.execute(
        "UPDATE automations SET next_at=?2 WHERE id=?1",
        (to.id, to.next_at),
    )?;
    all.insert(pos, to.clone());
    for (i, one) in all.iter().enumerate() {
        tx.conn.execute(
            "UPDATE automations SET position=?2 WHERE id=?1 AND position<>?2",
            (one.id, i as i64),
        )?;
    }
    let side = |one: &Automation, next: Option<i64>| json!({"automation":one.id,"name":one.name,"value":one,"before":next});
    tx.event(
        "automation.save",
        None,
        from.map_or(Value::Null, |one| side(one, was)),
        side(&to, before),
    )?;
    Ok(to.id)
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let from: Automation = serde_json::from_value(event.after["value"].clone())?;
    if event.before.is_null() {
        if !list(tx.conn, team_id(tx.conn, &from.team)?)?.contains(&from) {
            return Err(stale());
        }
        let item = Binned::numbered(tx.conn, TrashKind::Automation, from.id)?.outside(tx.conn)?;
        crate::trash::put_in(tx, &item, None)?;
        return Ok("Moved the automation to Trash.".into());
    }
    save(
        tx,
        Some(&from),
        serde_json::from_value(event.before["value"].clone())?,
        event.before["before"].as_i64(),
    )?;
    Ok("Restored the automation.".into())
}

fn fits(row: &IssueRow, conditions: &[RuleCondition]) -> bool {
    conditions.iter().all(|c| {
        c.is == c.any.iter().any(|v| match c.by {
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
    row: &IssueRow,
) -> Result<bool, CoreError> {
    let kind = event.kind.as_str();
    Ok(match when {
        When::Filed => kind == "issue.create",
        When::EntersTriage => {
            matches!(kind, "issue.create" | "issue.status" | "issue.team")
                && row.status_kind == "triage"
        }
        When::Becomes(id) => kind == "issue.status" && event.after["column"] == *id,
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
    let found = crate::issues::find_issue(tx.conn, &id)?;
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
        Effect::Answer { question, text } => {
            let found = crate::asks::views(
                tx.conn,
                "a.issue_id=?1 AND a.question=?2 AND a.closed_at IS NULL AND a.crew_id IS NOT NULL",
                (issue, question),
            )?;
            if let [(ask, true)] = found.as_slice() {
                let system = Ctx {
                    actor: Actor::System,
                    ..tx.ctx.clone()
                };
                let reply = format!("{text}\n\nAnswered by the automation “{}”.", rule.name);
                crate::asks::answer_in(
                    &Tx {
                        ctx: &system,
                        ..*tx
                    },
                    ask.id,
                    &reply,
                )?;
            }
        }
        Effect::Trash => {
            let item = Binned::numbered(tx.conn, TrashKind::Issue, issue)?.outside(tx.conn)?;
            crate::trash::put_in(tx, &item, None)?;
        }
    }
    Ok(())
}

fn stop(tx: &Tx, rule: &Automation, issue: Option<i64>, why: &str) -> Result<(), CoreError> {
    let mut off = rule.clone();
    off.on = false;
    off.why = Some(why.into());
    off.stopped_at = Some(tx.now);
    if tx.conn.execute(
        "UPDATE automations SET body=?2,switched_on=0 WHERE id=?1 AND switched_on=1",
        params![rule.id, serde_json::to_string(&off)?],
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
    }
    Ok(())
}

fn flooded(tx: &Tx, rule: &Automation, issue: i64) -> Result<bool, CoreError> {
    for (limit, span, one) in [(rule.minute, 60_000, false), (rule.hour, 3_600_000, true)] {
        if let Some(n) = limit
            && tx.conn.query_row(
                "SELECT count(*)>=?1 FROM automation_runs WHERE automation=?2 AND at>?3 AND (?4=0 OR issue=?5) AND failed=0",
                params![n, rule.id, tx.now - span, one, issue],
                |r| r.get::<_, bool>(0),
            )?
        {
            return Ok(true);
        }
    }
    Ok(false)
}

pub(crate) fn follow(tx: &Tx, since: i64) -> Result<(), CoreError> {
    let Some(call) = tx.call else { return Ok(()) };
    if matches!(call.op, "undo" | "undo_automation" | "import" | "keep_raw")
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
    let mut pending = VecDeque::new();
    let mut batches = VecDeque::from([(
        since,
        newest_event(tx.conn)?,
        Vec::<Automation>::new(),
        outside,
    )]);
    let mut won = HashSet::new();
    loop {
        while let Some((scan, end, path, external)) = batches.pop_front() {
            let mut stmt = tx
                .conn
                .prepare_cached("SELECT id,issue_id FROM events WHERE id>?1 AND id<=?2 AND issue_id IS NOT NULL AND (kind LIKE 'issue.%' OR kind='check.fail') ORDER BY id")?;
            let mut rows = stmt.query([scan, end])?;
            while let Some(r) = rows.next()? {
                let event = Event::read(tx.conn, r.get(0)?)?;
                let issue: i64 = r.get(1)?;
                if event.kind == "issue.status"
                    && !crate::teams::finishes(event.before["kind"].as_str().unwrap_or_default())
                    && crate::teams::finishes(event.after["kind"].as_str().unwrap_or_default())
                {
                    let parent: Option<i64> = tx.conn.query_row(
                        "SELECT parent_id FROM issues WHERE id=?1",
                        [issue],
                        |r| r.get(0),
                    )?;
                    if let Some(parent) = parent {
                        pending.push_back((event.id, parent, true, path.clone(), external));
                    }
                }
                pending.push_back((event.id, issue, false, path.clone(), external));
            }
        }
        let Some((id, issue, parent, chain, outside)) = pending.pop_front() else {
            break;
        };
        let event = Event::read(tx.conn, id)?;
        let Some(mut row) = crate::rows::rows_of(tx.conn, &[issue], tx.now)?.remove(&issue) else {
            continue;
        };
        let team = row.team.clone();
        let rules = list(tx.conn, team_id(tx.conn, &team)?)?;
        for rule in rules.iter().filter(|r| r.on) {
            if row.team != team {
                break;
            }
            let matches = if parent {
                rule.when == When::PartsEnded
                    && row.children.0 == row.children.1
                    && row.children.1 > 0
            } else {
                listens(tx.conn, &rule.when, &event, &row)?
            };
            if !matches || !fits(&row, &rule.only_if) {
                continue;
            }
            let external = outside
                || row.outside
                || event.issue != Some(issue)
                    && tx.conn.query_row(
                        "SELECT outside FROM issues WHERE id=?1",
                        [event.issue],
                        |r| r.get::<_, bool>(0),
                    )?
                || event.after.get("pull").is_some();
            let before = newest_event(tx.conn)?;
            let mut fields = Vec::new();
            let kept = tx.shifts.borrow().len();
            let circle = chain.iter().any(|one| one.id == rule.id);
            let result = tx.try_record(|| {
                for effect in &rule.then {
                    if !allowed(effect, external) {
                        continue;
                    }
                    if let Effect::Set { field, .. } = effect
                        && *field != Field::Labels
                    {
                        if !circle && won.contains(&(issue, *field)) {
                            continue;
                        }
                        fields.push((issue, *field));
                    }
                    if circle {
                        return Err(CoreError::Invalid("These automations kept triggering each other. Review their conditions.".into()));
                    }
                    if flooded(tx, rule, issue)? {
                        return Err(CoreError::Invalid("It reached its run limit. Review the limits in More options.".into()));
                    }
                    // A label can change who has to check the issue, even
                    // when the automation never mentions the proof level.
                    if external && matches!(effect, Effect::Set { field: Field::Labels, .. }) {
                        let before = crate::labels::own_level(tx.conn, issue)?;
                        apply(tx, rule, issue, effect)?;
                        if before != crate::labels::own_level(tx.conn, issue)? {
                            return Err(CoreError::Invalid("This label changes the proof level. Choose a different label for outside reports.".into()));
                        }
                    } else {
                        apply(tx, rule, issue, effect)?;
                    }
                }
                Ok(())
            });
            let failed = result.is_err();
            if let Err(error) = result {
                tx.shifts.borrow_mut().truncate(kept);
                if tx.conn.is_autocommit() {
                    return Err(error);
                }
                stop(tx, rule, Some(issue), &error.to_string())?;
                if circle {
                    for other in &chain {
                        stop(tx, other, Some(issue), &error.to_string())?;
                    }
                }
            } else {
                won.extend(fields);
                if newest_event(tx.conn)? == before {
                    continue;
                }
                tx.event(
                    "automation.run",
                    Some(issue),
                    Value::Null,
                    json!({"automation":rule.id,"name":rule.name}),
                )?;
            }
            let last = newest_event(tx.conn)?;
            if last == before {
                continue;
            }
            tx.conn.execute(
                "INSERT INTO automation_runs(event,automation,cause,issue,first_event,at,failed) VALUES(?1,?2,?3,?4,?5,?6,?7)",
                params![last, rule.id, id, issue, before + 1, tx.now, failed],
            )?;
            if !failed {
                let mut path = chain.clone();
                path.push(rule.clone());
                batches.push_back((before, last, path, external));
            }
            let Some(current) = crate::rows::rows_of(tx.conn, &[issue], tx.now)?.remove(&issue)
            else {
                break;
            };
            row = current;
        }
    }
    Ok(())
}

fn run_changes(
    conn: &Connection,
    first: i64,
    end: i64,
) -> Result<Vec<(i64, Way, String)>, CoreError> {
    let mut changes = Vec::new();
    let mut query = conn.prepare_cached("SELECT id,kind,after FROM events WHERE id>=?1 AND id<?2 AND op='automation_run' ORDER BY id")?;
    let mut rows = query.query((first, end))?;
    while let Some(row) = rows.next()? {
        let kind: String = row.get(1)?;
        let after: Value = serde_json::from_str(&row.get::<_, String>(2)?)?;
        let back = if kind == "comment.add" {
            Way::Reason
        } else {
            way(&kind)
        };
        let words = match kind.as_str() {
            "comment.add" => "Added a comment".into(),
            "ask.answer" => "Answered a question".into(),
            "issue.proof_level" => "Changed the proof level".into(),
            "automation.tell" => "Sent a notification".into(),
            "issue.team" => "Moved to another team".into(),
            "issue.trash" => "Moved to Trash".into(),
            "issue.create" => "Filed an issue".into(),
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
        changes.push((row.get(0)?, back, words));
    }
    Ok(changes)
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
                t.prefix||'-'||i.number,i.title,i.emptied_at IS NOT NULL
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
                let undone = r.get::<_, Option<i64>>(5)?.is_some() || !held_after(conn, r.get(6)?, i64::MAX)?;
                let changes = if gone || failed { vec![] } else { run_changes(conn, r.get(3)?, event)? };
                let can_undo = !undone && !changes.is_empty() && changes.iter().all(|(_, way, _)| *way != Way::Never);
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
                    changes: changes.into_iter().filter_map(|(_, _, text)| (!text.is_empty()).then_some(text)).collect(),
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
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        self.write(ctx, "undo_automation", &(rule, events), |tx| {
            let mut ways = Vec::new();
            let mut query = tx.conn.prepare(
                "SELECT r.first_event,r.event,e.step FROM automation_runs r
                JOIN events e ON e.id=r.event JOIN automations a ON a.id=r.automation JOIN issues i ON i.id=r.issue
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
                if changes.is_empty() || changes.iter().any(|(_, way, _)| *way == Way::Never) {
                    return Err(stale());
                }
                ways.extend(changes.into_iter().map(|(id, way, _)| (id, way)));
                count += 1;
            }
            if count != events.len() || ways.is_empty() {
                return Err(stale());
            }
            let undone = crate::undo::reverse(tx, &ways, None, false, None)?;
            tx.event("automation.undo", None, Value::Null, json!({"automation":rule,"runs":events}))?;
            tx.conn
                .execute("UPDATE automation_runs SET undone=?1 WHERE event IN (SELECT value FROM json_each(?2))", (newest_event(tx.conn)?, serde_json::to_string(events)?))?;
            crate::inbox::take_back_notifications(tx, &ways.iter().map(|(id, _)| *id).collect::<Vec<_>>())?;
            Ok(undone.events)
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
                "SELECT e.id,e.issue_id,e.op,i.parent_id FROM events e JOIN issues i ON i.id=e.issue_id
                WHERE e.at>=?1 AND (i.team_id=?2 OR EXISTS(SELECT 1 FROM events m WHERE m.issue_id=i.id AND m.kind='issue.team' AND m.at>=?1 AND m.before ->> 'team'=?2))
                AND (e.kind LIKE 'issue.%' OR e.kind='check.fail') ORDER BY e.id DESC",
            )?;
            let events = query
                .query_map((since, team), |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, Option<String>>(2)?, r.get::<_, Option<i64>>(3)?)))?
                .collect::<Result<Vec<_>, _>>()?;
            let mut ids: HashSet<_> = events.iter().map(|(_, i, _, _)| *i).collect();
            let parts = rule.when == When::PartsEnded;
            if parts {
                ids.extend(events.iter().filter_map(|e| e.3));
            }
            let mut uncertain = HashSet::new();
            let mut state = crate::rows::rows_of(conn, &ids.into_iter().collect::<Vec<_>>(), now)?;
            for (id, issue, op, parent) in events {
                let event = Event::read(conn, id)?;
                if event.after["removed"] == true || event.kind == "issue.team" {
                    state.remove(&issue);
                }
                let external = op.as_deref() == Some("saw_pulls") || event.after.get("pull").is_some();
                let listens_here = !matches!(op.as_deref(), Some("undo" | "undo_automation" | "import" | "keep_raw"));
                // Walk the parent's open count back along with its children.
                // A move or a missing relationship makes earlier counts uncertain.
                if parts && let Some(parent) = parent {
                    let outside = state.get(&issue).map(|child| child.outside);
                    if outside.is_none() || matches!(event.kind.as_str(), "issue.parent" | "issue.trash" | "issue.put_back" | "issue.team") {
                        uncertain.insert(parent);
                    }
                    let closed = |side: &Value| crate::teams::finishes(side["kind"].as_str().unwrap_or_default());
                    let ended = event.kind == "issue.status" && closed(&event.after) && !closed(&event.before);
                    if let Some(above) = state.get_mut(&parent)
                        && !uncertain.contains(&parent)
                    {
                        if ended {
                            if listens_here && above.team == rule.team && above.children.0 == above.children.1 && above.children.1 > 0 {
                                count_match(&mut trial, rule, above, external || outside.unwrap_or(true) || above.outside);
                            }
                            above.children.0 = above.children.0.saturating_sub(1);
                        } else if event.kind == "issue.status" && closed(&event.before) && !closed(&event.after) {
                            above.children.0 += 1;
                        } else if event.kind == "issue.create" {
                            above.children.1 = above.children.1.saturating_sub(1);
                        }
                    } else if ended {
                        trial.not_known += 1;
                    }
                }
                let Some(row) = state.get_mut(&issue) else {
                    if !parts {
                        trial.not_known += 1;
                    }
                    continue;
                };
                if listens_here && row.team == rule.team && listens(conn, &rule.when, &event, row)? {
                    count_match(&mut trial, rule, row, row.outside || external);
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
                if let Some(title) = fields["title"].as_str() {
                    row.title = title.into()
                }
                // Labels and owners are stored as the additions and removals
                // needed to get back to the previous state.
                for add in [false, true] {
                    let key = if add { "add" } else { "remove" };
                    if let Some(ids) = fields["labels"][key].as_array() {
                        for id in ids.iter().filter_map(Value::as_i64) {
                            if add { row.labels.push(id) } else { row.labels.retain(|v| *v != id) }
                        }
                    }
                    if let Some(ids) = fields["owners"][key].as_array() {
                        for id in ids {
                            let name = crate::people::person(conn, id)?.name;
                            if add { row.owners.push(name) } else { row.owners.retain(|v| *v != name) }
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

fn count_match(trial: &mut AutomationTrial, rule: &Automation, row: &IssueRow, outside: bool) {
    trial.looked_at += 1;

    if !outside
        && rule
            .then
            .iter()
            .any(|effect| matches!(effect, Effect::Answer { .. } | Effect::Accept(_)))
    {
        trial.not_known += 1;
    } else if fits(row, &rule.only_if)
        && rule.then.iter().any(|effect| {
            allowed(effect, outside)
                && match effect {
                    Effect::Set { field, to } => match field {
                        Field::Priority => *to != row.priority,
                        Field::Status => *to != row.status,
                        Field::Type => *to != json!(row.kind),
                        Field::Project => *to != json!(row.project),
                        Field::Labels => to["add"].as_array().is_none_or(|values| {
                            values
                                .iter()
                                .any(|v| v.as_i64().is_none_or(|id| !row.labels.contains(&id)))
                        }),
                        Field::Owners => to["add"].as_array().is_none_or(|values| {
                            values
                                .iter()
                                .any(|v| !row.owners.iter().any(|name| v == name))
                        }),
                        _ => true,
                    },
                    Effect::ToTeam(to) => *to != row.team,
                    _ => true,
                }
        })
    {
        trial.changed.push((row.id.clone(), row.title.clone()));
    }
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

fn due(conn: &Connection, now: Ms) -> Result<Vec<(i64, i64)>, CoreError> {
    let mut q = conn.prepare_cached(
        "SELECT a.team_id,a.id FROM automations a JOIN teams t ON a.team_id=t.id
        WHERE a.switched_on=1 AND a.trashed_at IS NULL AND t.trashed_at IS NULL AND a.next_at<=?1 ORDER BY a.next_at,a.position",
    )?;
    Ok(q.query_map([now], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?)
}

impl Store {
    pub fn skip_automation(&self, ctx: &Ctx, rule: i64, at: Ms) -> Result<(), CoreError> {
        owner(ctx)?;
        self.write(ctx, "skip_automation", &(rule, at), |tx| {
            let team =
                tx.conn
                    .query_row("SELECT team_id FROM automations WHERE id=?1", [rule], |r| {
                        r.get(0)
                    })?;
            let old = list(tx.conn, team)?
                .into_iter()
                .find(|a| a.id == rule && a.on && a.next_at == Some(at))
                .ok_or_else(stale)?;
            let When::Clock(clock) = old.when else {
                return Err(stale());
            };
            let next = next_time(&clock, at.max(tx.now))?;
            tx.conn.execute(
                "UPDATE automations SET next_at=?2 WHERE id=?1",
                (rule, next),
            )?;
            tx.event(
                "automation.skip",
                None,
                json!({"automation":rule,"at":at}),
                json!({"automation":rule,"at":next}),
            )
        })
    }

    pub(crate) fn run_schedules(&self) -> Result<(), CoreError> {
        let scheduled = self.read(|conn| due(conn, self.now()))?;
        let ctx = Ctx {
            actor: Actor::Owner,
            ..crate::store::SYSTEM
        };
        for (team, id) in scheduled {
            self.write(&ctx, "automation_run", &(), |tx| {
                // A second tick or Skip may have got here first.
                let Some(rule) = list(tx.conn, team)?.into_iter().find(|one| one.id == id && one.on && one.next_at.is_some_and(|at| at <= tx.now)) else {
                    return Ok(());
                };
                let When::Clock(ref clock) = rule.when else { return Ok(()) };
                let first = newest_event(tx.conn)? + 1;
                let kept = tx.shifts.borrow().len();
                let result = tx.try_record(|| {
                    let next = next_time(clock, tx.now)?;
                    let issue = crate::issues::scheduled(tx, &rule.team, clock.template)?;
                    tx.conn.execute("UPDATE automations SET next_at=?2 WHERE id=?1", (id, next))?;
                    tx.event("automation.run", Some(issue), Value::Null, json!({"automation":id,"name":rule.name,"next":next}))?;
                    Ok(issue)
                });
                let issue = match result {
                    Ok(issue) => Some(issue),
                    Err(error) => {
                        tx.shifts.borrow_mut().truncate(kept);
                        if tx.conn.is_autocommit() {
                            return Err(error);
                        }
                        stop(tx, &rule, None, &error.to_string())?;
                        None
                    }
                };
                tx.conn.execute(
                    "INSERT INTO automation_runs(event,automation,issue,first_event,at,failed) VALUES(?1,?2,?3,?4,?5,?6)",
                    params![newest_event(tx.conn)?, id, issue, first, tx.now, issue.is_none()],
                )?;
                Ok(())
            })?;
        }
        Ok(())
    }
}

// A run since the backup might already have filed the issue.
pub(crate) fn after_restore(tx: &Tx) -> Result<(), CoreError> {
    for (team, id) in due(tx.conn, tx.now)? {
        if let Some(Automation {
            when: When::Clock(clock),
            ..
        }) = list(tx.conn, team)?.into_iter().find(|a| a.id == id)
        {
            tx.conn.execute(
                "UPDATE automations SET next_at=?2 WHERE id=?1",
                (id, next_time(&clock, tx.now)?),
            )?;
        }
    }
    Ok(())
}
