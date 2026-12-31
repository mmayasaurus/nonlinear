//! A cycle ends before the first change of the following local day. A Mac
//! that slept through several ends visits each one in order, in the same
//! transaction as its moves. The event number fixes the end of the history.
use crate::{
    Actor, CoreError, Ctx, Field, Ms, Store, Tx, days, edit_events::Said, store::newest_event,
};
use jiff::{ToSpan, civil::Date, tz::TimeZone};
use nonlinear_wire::{Cycle, CycleDay, CycleProgress, CycleSettings, CycleState};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

fn invalid() -> CoreError {
    CoreError::Invalid("Choose dates that fit between the other cycles.".into())
}

pub(crate) fn today(now: Ms) -> Result<Date, CoreError> {
    days::day_of(now, &TimeZone::system()).ok_or_else(invalid)
}

fn plus(day: Date, n: i64) -> Result<Date, CoreError> {
    day.checked_add(n.days()).map_err(|_| invalid())
}

// Shortening the horizon hides unused dates. Keep the way to any issue
// already planned farther ahead, including one restored from the Trash.
pub(crate) fn last_planned(conn: &Connection, team: i64) -> Result<i64, CoreError> {
    Ok(conn
        .prepare_cached(
            "SELECT coalesce(max(min(c.number) + json_extract(t.cycles, '$.ahead'),
             coalesce(max(c.number) FILTER (WHERE EXISTS
                 (SELECT 1 FROM issues WHERE cycle_id=c.id)), 0)), 0)
         FROM cycles c JOIN teams t ON t.id=c.team_id
         WHERE c.team_id=?1 AND c.end_event IS NULL",
        )?
        .query_row([team], |r| r.get(0))?)
}

pub(crate) fn check(
    conn: &Connection,
    team: Option<i64>,
    id: i64,
    undo: bool,
) -> Result<(), CoreError> {
    let last = team.map(|id| last_planned(conn, id)).transpose()?;
    if !conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM cycles WHERE id=?1 AND team_id=?2
         AND (?3 OR (end_event IS NULL AND number<=?4)))",
        params![id, team, undo, last],
        |r| r.get::<_, bool>(0),
    )? {
        return Err(CoreError::Invalid(
            "Choose a current or upcoming cycle for this team.".into(),
        ));
    }
    Ok(())
}

pub(crate) fn assign(
    tx: &Tx,
    issue: i64,
    to: Option<i64>,
    carried: Option<&str>,
) -> Result<(), CoreError> {
    let from: Option<i64> =
        tx.conn
            .query_row("SELECT cycle_id FROM issues WHERE id=?1", [issue], |r| {
                r.get(0)
            })?;
    if from == to {
        return Ok(());
    }
    let kind = crate::claims::status_kind(tx.conn, issue)?;
    tx.conn.execute(
        "UPDATE issues SET cycle_id=?1 WHERE id=?2",
        params![to, issue],
    )?;
    crate::issues::touch(tx, issue)?;
    Said::of_issue(issue)
        .field(Field::Cycle, json!(from), json!(to))
        .note("kind", json!(kind), json!(kind))
        .note("carried", Value::Null, json!(carried))
        .save(tx, "issue.cycle")
}

fn open(conn: &Connection, team: i64) -> Result<Vec<(i64, String, String)>, CoreError> {
    let mut q = conn.prepare(
        "SELECT id,starts_on,ends_on FROM cycles
         WHERE team_id=?1 AND end_event IS NULL ORDER BY number",
    )?;
    Ok(
        q.query_map([team], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<Result<_, _>>()?,
    )
}

// A custom end can leave one short cycle before the usual weekday returns.
fn offset(day: Date, settings: &CycleSettings) -> i64 {
    (i64::from(day.weekday().to_sunday_zero_offset()) + 7 - i64::from(settings.weekday)) % 7
}

pub(crate) fn configure(
    tx: &Tx,
    team: i64,
    before: &Value,
    value: &Value,
) -> Result<(), CoreError> {
    let now = today(tx.now)?;
    let planned = open(tx.conn, team)?;
    if value.is_null() {
        // Keep today's work together if the owner switches back on. Undoing
        // the initial setup leaves no finished cycle behind.
        if let Some((id, start, _)) = planned.first()
            && *start <= now.to_string()
            && !tx.call.is_some_and(|call| call.undoes.is_some())
        {
            tx.conn.execute(
                "UPDATE cycles SET paused_on=?1 WHERE id=?2",
                params![now.to_string(), id],
            )?;
        }
        return Ok(());
    }
    let settings: CycleSettings = serde_json::from_value(value.clone())?;
    let width = 7 * i64::from(settings.weeks);
    let resumed = tx.conn.execute(
        "UPDATE cycles SET paused_on=NULL WHERE team_id=?1 AND paused_on=?2",
        params![team, now.to_string()],
    )? > 0;
    // A change to carryover or the planning horizon keeps dates set by hand.
    if resumed || before["weeks"] == settings.weeks && before["weekday"] == settings.weekday {
        return fill(tx, team, &settings);
    }
    let mut start = plus(now, -offset(now, &settings))?;
    let mut future = planned.as_slice();
    if let Some(((id, begins, ends), rest)) = planned.split_first()
        && !before.is_null()
        && *begins <= now.to_string()
    {
        // Keep the start and all days already worked. New lengths apply
        // from the next cycle. A new weekday moves only the boundary.
        start = plus(ends.parse().map_err(|_| invalid())?, 1)?;
        if before["weekday"] != settings.weekday {
            start = plus(start, -offset(start, &settings))?;
            if start <= now {
                start = plus(start, 7)?;
            }
            if start > plus(begins.parse().map_err(|_| invalid())?, 56)? {
                return Err(invalid());
            }
            tx.conn.execute(
                "UPDATE cycles SET ends_on=?1 WHERE id=?2",
                params![plus(start, -1)?.to_string(), id],
            )?;
        }
        future = rest;
    } else {
        let previous: Option<String> = tx.conn.query_row(
            "SELECT max(ends_on) FROM cycles WHERE team_id=?1 AND end_event IS NOT NULL",
            [team],
            |r| r.get(0),
        )?;
        if let Some(last) = previous
            && start.to_string() <= last
        {
            // Leave a short first cycle, then start on the chosen weekday.
            start = plus(last.parse().map_err(|_| invalid())?, 1)?;
        }
    }
    for (id, _, _) in future {
        let last = plus(start, width - offset(start, &settings) - 1)?;
        tx.conn.execute(
            "UPDATE cycles SET starts_on=?1,ends_on=?2 WHERE id=?3",
            params![start.to_string(), last.to_string(), id],
        )?;
        start = plus(last, 1)?;
    }
    if planned.is_empty() {
        add(tx, team, start, &settings)?;
    }
    fill(tx, team, &settings)
}

fn fill(tx: &Tx, team: i64, settings: &CycleSettings) -> Result<(), CoreError> {
    let planned = open(tx.conn, team)?;
    let final_day = &planned.last().ok_or_else(invalid)?.2;
    let mut start = plus(final_day.parse().map_err(|_| invalid())?, 1)?;
    for _ in planned.len()..=usize::from(settings.ahead) {
        start = add(tx, team, start, settings)?;
    }
    Ok(())
}

fn add(tx: &Tx, team: i64, start: Date, settings: &CycleSettings) -> Result<Date, CoreError> {
    let next = plus(
        start,
        7 * i64::from(settings.weeks) - offset(start, settings),
    )?;
    tx.conn.execute(
        "INSERT INTO cycles(team_id,number,starts_on,ends_on)
        SELECT ?1,coalesce(max(number),0)+1,?2,?3 FROM cycles WHERE team_id=?1",
        params![team, start.to_string(), plus(next, -1)?.to_string()],
    )?;
    Ok(next)
}

fn end_cycle(
    tx: &Tx,
    id: i64,
    next: Option<i64>,
    last: &str,
    restored: Option<Ms>,
    notify: bool,
) -> Result<(), CoreError> {
    let (team, prefix, number, start): (i64, String, i64, String) = tx.conn.query_row(
        "SELECT t.id,t.prefix,c.number,c.starts_on FROM cycles c JOIN teams t ON t.id=c.team_id WHERE c.id=?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?,r.get(3)?)),
    )?;
    let mut q = tx.conn.prepare(
        "SELECT i.id FROM issues i JOIN statuses s ON s.id=i.status_id
         WHERE i.cycle_id=?1 AND i.team_id=?2 AND i.trashed_at IS NULL
           AND s.kind IN ('todo','progress','review','needs_check') ORDER BY i.id",
    )?;
    let issues = q
        .query_map([id, team], |r| r.get(0))?
        .collect::<Result<Vec<i64>, _>>()?;
    let count = issues.len();
    let what = if count == 1 { "issue" } else { "issues" };
    let reason = if let Some(to) = next {
        let target: i64 =
            tx.conn
                .query_row("SELECT number FROM cycles WHERE id=?1", [to], |r| r.get(0))?;
        if restored.is_some() {
            format!(
                "{prefix} resumed after the backup was restored. Unfinished work moved directly to cycle {target}."
            )
        } else {
            format!("{prefix} cycle {number} ended. {count} open {what} moved to cycle {target}.")
        }
    } else {
        format!(
            "{prefix} cycle {number} ended with {count} open {what}. Open Cycles to decide what to move."
        )
    };
    tx.event(
        "cycle.end",
        None,
        Value::Null,
        json!({"team":team,"cycle":id,"ends_on":last,"next":next,"reason":reason}),
    )?;
    let mut result = empty(id, number, start, last.to_owned(), CycleState::Over);
    history(tx.conn, &mut result, today(tx.now)?, restored)?;
    if next.is_some() {
        let moved = issues
            .iter()
            .map(ToString::to_string)
            .collect::<std::collections::HashSet<_>>();
        result.left.retain(|name| !moved.contains(name));
        result.moved = issues.iter().map(ToString::to_string).collect();
        result.carried = result.moved.len() as u32;
        result.moved_to = next;
    }
    tx.conn.execute(
        "UPDATE cycles SET ends_on=?1,end_event=?2,result=?3,total=?4,completed=?5,paused_on=NULL WHERE id=?6",
        params![last, newest_event(tx.conn)?, serde_json::to_string(&result)?,result.total,result.completed,id],
    )?;
    if notify {
        if restored.is_some() {
            crate::inbox::tell_anyway(
                tx,
                crate::InboxKind::Automation,
                crate::inbox::About::default(),
            )?;
        } else if count > 0 {
            crate::inbox::tell(
                tx,
                crate::InboxKind::Automation,
                crate::inbox::About::default(),
            )?;
        }
    }
    if let Some(to) = next {
        for issue in issues {
            assign(tx, issue, Some(to), Some(last))?;
        }
    }
    Ok(())
}

pub(crate) fn advance(tx: &Tx, restored: Option<Ms>) -> Result<(), CoreError> {
    // Upgrade tests write to databases made before cycles existed.
    #[cfg(test)]
    if !tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name='cycles')",
        [],
        |r| r.get::<_, bool>(0),
    )? {
        return Ok(());
    }
    if !tx
        .conn
        .prepare_cached("SELECT EXISTS(SELECT 1 FROM cycles WHERE end_event IS NULL)")?
        .query_row([], |r| r.get::<_, bool>(0))?
    {
        return Ok(());
    }
    let day = today(tx.now)?.to_string();
    let mut paused = tx.conn.prepare_cached(
        "SELECT id,paused_on FROM cycles WHERE end_event IS NULL AND paused_on<?1",
    )?;
    let stopped = paused
        .query_map([&day], |r| Ok((r.get(0)?, r.get::<_, String>(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    for (id, last) in stopped {
        end_cycle(tx, id, None, &last, None, false)?;
    }
    let mut q = tx.conn.prepare_cached(
        "SELECT DISTINCT t.id,t.cycles FROM cycles c JOIN teams t ON t.id=c.team_id
         WHERE c.end_event IS NULL AND c.ends_on<?1 AND t.cycles IS NOT NULL AND t.trashed_at IS NULL",
    )?;
    let teams = q
        .query_map([&day], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    for (team, value) in teams {
        let settings: CycleSettings = serde_json::from_str(&value)?;
        if restored.is_some() {
            // Make the destination first. One move per issue, no work or
            // notifications invented for the intervening cycles.
            let planned = open(tx.conn, team)?;
            let last: Date = planned
                .last()
                .ok_or_else(invalid)?
                .2
                .parse()
                .map_err(|_| invalid())?;
            let mut start = plus(last, 1)?;
            while start.to_string() <= day {
                start = add(tx, team, start, &settings)?;
            }
            let planned = open(tx.conn, team)?;
            let current = planned.iter().find(|c| c.2 >= day).ok_or_else(invalid)?.0;
            for (i, (id, _, last)) in planned.iter().take_while(|c| c.2 < day).enumerate() {
                end_cycle(tx, *id, Some(current), last, restored, i == 0)?;
            }
            fill(tx, team, &settings)?;
            continue;
        }
        loop {
            let planned = open(tx.conn, team)?;
            let Some((id, _, last)) = planned.first() else {
                break;
            };
            if *last >= day {
                break;
            }
            let next = planned.get(1).map(|c| c.0).filter(|_| settings.carry);
            end_cycle(tx, *id, next, last, None, true)?;
            fill(tx, team, &settings)?;
        }
    }
    Ok(())
}

fn empty(id: i64, number: i64, starts_on: String, ends_on: String, state: CycleState) -> Cycle {
    Cycle {
        id,
        number,
        starts_on,
        ends_on,
        state,
        team: String::new(),
        total: 0,
        completed: 0,
        emptied: 0,
        carried: 0,
        canceled_count: 0,
        moved_to: None,
        moves: vec![],
        days: vec![],
        at_start: vec![],
        later: vec![],
        done: vec![],
        canceled: vec![],
        moved: vec![],
        left: vec![],
    }
}

impl Store {
    pub fn cycles(&self, actor: Actor, prefix: &str) -> Result<Vec<Cycle>, CoreError> {
        self.cycles_showing(actor, prefix, None)
    }

    // The window asks for one graph. Zero follows the running cycle.
    // The command line can ask for the entire record.
    pub fn cycles_showing(
        &self,
        actor: Actor,
        prefix: &str,
        show: Option<i64>,
    ) -> Result<Vec<Cycle>, CoreError> {
        self.read(|conn| {
            let allowed = crate::teams::limits_for(conn, actor)?;
            if !allowed.is_empty() && !allowed.iter().any(|(_, p)| p.eq_ignore_ascii_case(prefix)) {
                return Ok(vec![]);
            }
            let team = crate::teams::team_id(conn, prefix)?;
            let day = today(self.now())?;
            let mut query = conn.prepare(
                "SELECT c.id,c.number,c.starts_on,c.ends_on,c.end_event,t.prefix,c.total,c.completed
                 FROM cycles c JOIN teams t ON c.team_id=t.id WHERE c.team_id=?1
                   AND (c.number<=?2 OR end_event IS NOT NULL) ORDER BY number",
            )?;
            let mut rows = query.query([team, last_planned(conn, team)?])?;
            let mut all = Vec::new();
            let mut selected = show;
            while let Some(row) = rows.next()? {
                let start: String = row.get(2)?;
                let last: String = row.get(3)?;
                let end: Option<i64> = row.get(4)?;
                let state = if end.is_some() || last < day.to_string() {
                    CycleState::Over
                } else if start > day.to_string() {
                    CycleState::Next
                } else {
                    CycleState::Running
                };
                let mut cycle = empty(row.get(0)?, row.get(1)?, start, last, state);
                cycle.total = row.get(6)?;
                cycle.completed = row.get(7)?;
                cycle.team = row.get(5)?;
                all.push(cycle);
            }
            if selected.is_some() && !all.iter().any(|c| Some(c.id) == show) {
                selected = all
                    .iter()
                    .find(|c| c.state != CycleState::Over)
                    .or_else(|| all.last())
                    .map(|c| c.id);
            }
            let upcoming = all
                .iter()
                .find(|c| c.state == CycleState::Next)
                .map(|c| c.id);
            for cycle in &mut all {
                let detail = selected.is_none() || selected == Some(cycle.id);
                if !detail {
                    // The two tabs link to each other's issues, without asking
                    // for the history behind those links.
                    if cycle.state == CycleState::Running || upcoming == Some(cycle.id) {
                        members(conn, cycle)?;
                    }
                    continue;
                }
                let saved: Option<String> = conn
                    .prepare_cached("SELECT result FROM cycles WHERE id=?1")?
                    .query_row([cycle.id], |r| r.get(0))?;
                if let Some(saved) = saved {
                    let team = std::mem::take(&mut cycle.team);
                    *cycle = serde_json::from_str(&saved)?;
                    cycle.team = team;
                } else {
                    history(conn, cycle, day, None)?;
                }
                names(conn, cycle, &allowed)?;
            }
            Ok(all)
        })
    }

    pub fn cycle_dates(
        &self,
        ctx: &Ctx,
        cycle: i64,
        start: &str,
        end: &str,
        from: &(String, String),
    ) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can move cycle dates.".into(),
            ));
        }
        self.write(ctx, "cycle_dates", &(cycle, start, end, from), |tx| {
            let at = newest_event(tx.conn)?;
            dates(tx, cycle, start, end, from)?;
            crate::undo_rules::events_of_step(tx.conn, at)
        })
    }
}

fn dates(
    tx: &Tx,
    id: i64,
    start: &str,
    end: &str,
    from: &(String, String),
) -> Result<(), CoreError> {
    let now = today(tx.now)?;
    let first: Date = start.parse().map_err(|_| invalid())?;
    let last: Date = end.parse().map_err(|_| invalid())?;
    if first < now
        || last < first
        || last > plus(first, 55)?
        || first.to_string() != start
        || last.to_string() != end
    {
        return Err(invalid());
    }
    let team: i64 = tx
        .conn
        .query_row(
            "SELECT c.team_id FROM cycles c JOIN teams t ON t.id=c.team_id
         WHERE c.id=?1 AND c.starts_on=?2 AND c.ends_on=?3 AND c.end_event IS NULL
           AND t.cycles IS NOT NULL AND t.trashed_at IS NULL",
            params![id, from.0, from.1],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(invalid)?;
    let planned = open(tx.conn, team)?;
    let i = planned.iter().position(|c| c.0 == id).ok_or_else(invalid)?;
    if from.0 <= now.to_string() || i > 1 {
        return Err(invalid());
    }
    if i == 1 {
        let (previous, begins, old_end) = &planned[0];
        if first == now {
            if begins.as_str() >= start {
                return Err(invalid());
            }
            let settings: String =
                tx.conn
                    .query_row("SELECT cycles FROM teams WHERE id=?1", [team], |r| r.get(0))?;
            let settings: CycleSettings = serde_json::from_str(&settings)?;
            end_cycle(
                tx,
                *previous,
                settings.carry.then_some(id),
                &plus(first, -1)?.to_string(),
                None,
                true,
            )?;
        } else if *old_end != plus(first, -1)?.to_string() {
            let begins: Date = begins.parse().map_err(|_| invalid())?;
            if first <= begins || first > plus(begins, 56)? {
                return Err(invalid());
            }
            tx.conn.execute(
                "UPDATE cycles SET ends_on=?1 WHERE id=?2",
                params![plus(first, -1)?.to_string(), previous],
            )?;
        }
    } else if start != from.0 {
        // There is no running cycle whose end we can move to make room.
        return Err(invalid());
    }
    if let Some((next, old_start, next_end)) = planned.get(i + 1) {
        let new_start = plus(last, 1)?.to_string();
        if new_start > *next_end || plus(last, 56)?.to_string() < *next_end {
            return Err(invalid());
        }
        if new_start != *old_start {
            tx.conn.execute(
                "UPDATE cycles SET starts_on=?1 WHERE id=?2",
                params![new_start, next],
            )?;
        }
    }
    tx.conn.execute(
        "UPDATE cycles SET starts_on=?1,ends_on=?2 WHERE id=?3",
        params![start, end, id],
    )?;
    if first == now {
        let settings: String =
            tx.conn
                .query_row("SELECT cycles FROM teams WHERE id=?1", [team], |r| r.get(0))?;
        fill(tx, team, &serde_json::from_str(&settings)?)?;
    }
    tx.event(
        "cycle.dates",
        None,
        json!({"cycle":id,"dates":from}),
        json!({"cycle":id,"dates":[start,end]}),
    )
}

pub(crate) fn take_back(tx: &Tx, event: &crate::undo::Event) -> Result<String, CoreError> {
    let (start, end): (String, String) = serde_json::from_value(event.before["dates"].clone())?;
    if start <= today(tx.now)?.to_string() {
        return Err(CoreError::Invalid(
            "Those dates have passed. Choose new dates for the next cycle.".into(),
        ));
    }
    dates(
        tx,
        event.after["cycle"].as_i64().ok_or_else(invalid)?,
        &start,
        &end,
        &serde_json::from_value(event.after["dates"].clone())?,
    )?;
    Ok("Changed the cycle dates.".into())
}

// Joining records the status then, so even the first day can be counted
// from history alone. An issue may leave the cycle and come back.
fn history(
    conn: &Connection,
    c: &mut Cycle,
    now: Date,
    restored: Option<Ms>,
) -> Result<(), CoreError> {
    let first: Date = c.starts_on.parse().map_err(|_| invalid())?;
    let last: Date = c.ends_on.parse().map_err(|_| invalid())?;
    let zone = TimeZone::system();
    let mut cutoffs = Vec::new();
    for day in days::each_day(
        first,
        if c.state == CycleState::Over {
            last
        } else {
            last.min(now)
        },
    ) {
        cutoffs.push(days::beginning_of(plus(day, 1)?, &zone).ok_or_else(invalid)?);
        c.days.push(CycleDay {
            day: day.to_string(),
            changes: vec![],
            all: 0,
            begun: 0,
            done: 0,
        });
    }
    // Starting the next cycle early can close this one partway through a day.
    // Its end event, not midnight, decides which changes belong to its last point.
    if c.state == CycleState::Over
        && let Some(last) = cutoffs.last_mut()
    {
        *last = Ms::MAX;
    }
    let beginning = days::beginning_of(first, &zone).ok_or_else(invalid)?;
    // Each member's changes in event order, including a move between teams
    // and its Undo. The index on issue.cycle finds the members in one pass.
    let mut changes = conn.prepare_cached(
        "SELECT e.issue_id,e.at,e.kind,
            CASE WHEN e.kind='issue.team' THEN (SELECT kind FROM statuses WHERE id=e.after->>'status')
                 ELSE e.after->>'kind' END,
            CASE WHEN e.kind='issue.team' THEN e.after->>'cycle' ELSE e.after->>'$.fields.cycle' END,
            e.after->>'carried', coalesce(e.op IN ('go_back','after_going_back'),0)
         FROM (SELECT DISTINCT issue_id FROM events
               WHERE kind='issue.cycle' AND json_extract(after,'$.fields.cycle')=?1) m
         JOIN events e ON e.issue_id=m.issue_id
         WHERE e.kind IN ('issue.cycle','issue.team','issue.status','issue.trash','issue.put_back')
         ORDER BY e.issue_id,e.id")?;
    let mut members = std::collections::BTreeMap::new();
    let mut rows = changes.query([c.id])?;
    while let Some(r) = rows.next()? {
        members
            .entry(r.get::<_, i64>(0)?)
            .or_insert_with(Vec::new)
            .push((
                r.get::<_, Ms>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, Option<i64>>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, bool>(6)?,
            ));
    }
    let saved = restored.map(today).transpose()?.map(|day| day.to_string());
    for (issue, events) in members {
        let name = issue.to_string();
        let mut current = None;
        let mut status = String::new();
        let mut hidden = false;
        let mut joined = None;
        let mut moves = 0;
        let mut points = vec![None; c.days.len()];
        for (at, kind, what, to, carried, after_restore) in events {
            // A sleeping Mac catches up at each boundary. A restored copy
            // brings work straight to the day it was put back.
            let at_boundary = carried.is_some() && !after_restore;
            match kind.as_str() {
                "issue.trash" => hidden = true,
                "issue.put_back" => hidden = false,
                _ => {
                    status = what.unwrap_or_default();
                    if kind == "issue.cycle" || kind == "issue.team" {
                        current = to;
                        moves += u32::from(carried.is_some());
                        if current == Some(c.id) {
                            joined = Some(at_boundary || at < beginning);
                        }
                    }
                }
            }
            let counts = if current != Some(c.id)
                || hidden
                || matches!(status.as_str(), "duplicate" | "canceled")
            {
                None
            } else {
                Some((
                    matches!(status.as_str(), "progress" | "review" | "needs_check"),
                    status == "done",
                ))
            };
            let from = if at_boundary && current == Some(c.id) {
                0
            } else {
                cutoffs.partition_point(|&t| t <= at)
            };
            points[from..].fill(counts);
        }
        // Work finished before the backup stays finished. Don't extend
        // a claim into the gap or count progress in a missed cycle.
        if let Some(saved) = &saved {
            for (d, point) in c.days.iter().zip(&mut points) {
                if d.day > *saved
                    && let Some((begun, done)) = point
                {
                    *begun = false;
                    *done &= c.starts_on <= *saved;
                }
            }
        }
        let mut previous = None;
        for (day, count) in c.days.iter_mut().zip(points) {
            if count != previous {
                let progress = match count {
                    Some((_, true)) => Some(CycleProgress::Done),
                    Some((true, false)) => Some(CycleProgress::Begun),
                    Some((false, false)) => Some(CycleProgress::NotBegun),
                    None => None,
                };
                day.changes.push((name.clone(), progress));
                previous = count;
            }
            if let Some((begun, done)) = count {
                day.all += 1;
                day.begun += u32::from(begun);
                day.done += u32::from(done);
            }
        }
        if current != Some(c.id) || hidden {
            continue;
        }
        if moves > 0 {
            c.moves.push((name.clone(), moves));
        }
        if joined == Some(true) {
            c.at_start.push(name.clone());
        } else {
            c.later.push(name.clone());
        }
        match status.as_str() {
            "canceled" | "duplicate" => c.canceled.push(name),
            "done" => c.done.push(name),
            _ => c.left.push(name),
        }
    }
    c.canceled_count = c.canceled.len() as u32;
    c.total = (c.done.len() + c.left.len()) as u32;
    c.completed = c.done.len() as u32;
    if let Some(last) = c.days.last() {
        c.total = last.all;
        c.completed = last.done;
    }
    Ok(())
}

// Only the issue numbers and their status are needed for a neighboring tab.
fn members(conn: &Connection, c: &mut Cycle) -> Result<(), CoreError> {
    let mut q = conn.prepare_cached(
        "SELECT t.prefix||'-'||i.number,s.kind FROM issues i
        JOIN teams t ON t.id=i.team_id JOIN statuses s ON s.id=i.status_id
        WHERE i.cycle_id=?1 AND t.prefix=?2 AND i.trashed_at IS NULL ORDER BY i.id",
    )?;
    let mut rows = q.query(params![c.id, c.team])?;
    while let Some(r) = rows.next()? {
        match r.get::<_, String>(1)?.as_str() {
            "duplicate" | "canceled" => c.canceled.push(r.get(0)?),
            "done" => c.done.push(r.get(0)?),
            _ => c.left.push(r.get(0)?),
        }
    }
    c.completed = c.done.len() as u32;
    c.total = c.completed + c.left.len() as u32;
    Ok(())
}

// The stored graph keeps numbers, not names. A move can change the ID that
// opens an issue, and emptying Trash removes the link but keeps the counts.
fn names(conn: &Connection, c: &mut Cycle, allowed: &[(i64, String)]) -> Result<(), CoreError> {
    let ids = c
        .at_start
        .iter()
        .chain(&c.later)
        .chain(
            c.days
                .iter()
                .flat_map(|d| d.changes.iter().map(|(id, _)| id)),
        )
        .collect::<std::collections::HashSet<_>>();
    let mut q = conn.prepare_cached("SELECT i.id,t.prefix||'-'||i.number,i.team_id,i.emptied_at IS NOT NULL
        FROM issues i JOIN teams t ON t.id=i.team_id WHERE i.id IN (SELECT value FROM json_each(?1))")?;
    let mut rows = q.query([serde_json::to_string(&ids)?])?;
    let mut visible = std::collections::HashMap::new();
    while let Some(r) = rows.next()? {
        let team: i64 = r.get(2)?;
        if r.get::<_, bool>(3)? {
            c.emptied += 1;
        } else if allowed.is_empty() || allowed.iter().any(|(id, _)| *id == team) {
            visible.insert(r.get::<_, i64>(0)?.to_string(), r.get::<_, String>(1)?);
        }
    }
    let resolve = |id: &mut String| {
        if let Some(name) = visible.get(id) {
            id.clone_from(name);
            true
        } else {
            false
        }
    };
    for list in [
        &mut c.at_start,
        &mut c.later,
        &mut c.left,
        &mut c.done,
        &mut c.moved,
        &mut c.canceled,
    ] {
        list.retain_mut(resolve);
    }
    for d in &mut c.days {
        d.changes.retain_mut(|(id, _)| resolve(id));
    }
    c.moves.retain_mut(|(id, _)| resolve(id));
    Ok(())
}
