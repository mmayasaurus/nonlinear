//! A cycle ends before the first change of the following local day. A Mac
//! that slept through several ends visits each one in order, in the same
//! transaction as its moves. The event number fixes the end of the history.
use crate::{
    Actor, CoreError, Ctx, Field, Ms, Store, Tx, days, edit_events::Said, store::newest_event,
};
use jiff::{Span, civil::Date, tz::TimeZone};
use nonlinear_wire::{Cycle, CycleDay, CycleProgress, CycleSettings, CycleState, CyclesPage};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

fn invalid() -> CoreError {
    CoreError::Invalid("Choose dates that fit between the other cycles.".into())
}

/// So many upcoming cycles are listed at first. Those with issues always are.
const LISTED: u32 = 100;
/// So many that are over stand before the current one in a list that nobody continued.
const BEFORE: usize = 10;

pub(crate) fn today(now: Ms) -> Result<Date, CoreError> {
    days::day_of(now, &TimeZone::system()).ok_or_else(invalid)
}

fn plus(day: Date, n: i64) -> Result<Date, CoreError> {
    let outside = || {
        CoreError::Invalid(
            "Those dates are beyond the supported range. Choose fewer weeks or cycles.".into(),
        )
    };
    day.checked_add(Span::new().try_days(n).map_err(|_| outside())?)
        .map_err(|_| outside())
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
    tx: &Tx,
    team: Option<i64>,
    id: i64,
    undo_issue: Option<i64>,
) -> Result<(), CoreError> {
    let conn = tx.conn;
    // A finished cycle can only show issues it kept at the close.
    let last = team.map(|id| last_planned(conn, id)).transpose()?;
    if !conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM cycles WHERE id=?1 AND team_id=?2
         AND ((end_event IS NULL AND ends_on>=?3 AND (number<=?4 OR ?5 IS NOT NULL))
              OR (?5 IS NOT NULL AND CAST(?5 AS TEXT) IN (
                  SELECT value FROM json_each(result,'$.left')
                  UNION ALL SELECT value FROM json_each(result,'$.done')
                  UNION ALL SELECT value FROM json_each(result,'$.canceled')))))",
        params![id, team, today(tx.now)?.to_string(), last, undo_issue],
        |r| r.get::<_, bool>(0),
    )? {
        if undo_issue.is_some() {
            return Err(CoreError::Invalid(
                "This issue wasn’t in that cycle when it ended. Choose a current or upcoming cycle."
                    .into(),
            ));
        }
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

fn open(conn: &Connection, team: i64, limit: i64) -> Result<Vec<(i64, String, String)>, CoreError> {
    let mut q = conn.prepare(
        "SELECT id,starts_on,ends_on FROM cycles
         WHERE team_id=?1 AND end_event IS NULL ORDER BY number LIMIT ?2",
    )?;
    Ok(
        q.query_map([team, limit], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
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
    let planned = open(tx.conn, team, 1)?;
    if value.is_null() {
        // Keep today's work together if the owner switches back on. Undoing
        // the initial setup leaves no finished cycle behind.
        if let Some((id, start, _)) = planned.first()
            && *start <= now.to_string()
            && match tx.call.and_then(|call| call.undoes) {
                None => true,
                Some(step) => tx.conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM events WHERE kind='team.cycles'
                     AND after->>'team'=?1 AND id<?2)",
                    [
                        team,
                        crate::undo_rules::original_step(tx.conn, step)?.unwrap_or(step),
                    ],
                    |r| r.get::<_, bool>(0),
                )?,
            }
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
        "UPDATE cycles SET paused_on=NULL WHERE team_id=?1 AND paused_on IS NOT NULL",
        [team],
    )? > 0;
    // Switched off and on again on one day: the plan goes on, by what was set before.
    let mut before = before.clone();
    if resumed {
        let old: Option<String> = tx
            .conn
            .query_row(
                "SELECT before -> 'fields' -> 'cycles' FROM events
                 WHERE kind='team.cycles' AND after->>'team'=?1
                   AND after -> 'fields' ->> 'cycles' IS NULL ORDER BY id DESC LIMIT 1",
                [team],
                |r| r.get(0),
            )
            .optional()?;
        before = old.map_or_else(|| Ok(value.clone()), |old| serde_json::from_str(&old))?;
    }
    // A change to carryover or the planning horizon keeps dates set by hand.
    if before["weeks"] == settings.weeks && before["weekday"] == settings.weekday {
        return fill(tx, team, &settings);
    }
    let mut start = plus(now, -offset(now, &settings))?;
    let mut keep = None;
    if let Some((id, begins, ends)) = planned.first()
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
            tx.conn.execute(
                "UPDATE cycles SET ends_on=?1 WHERE id=?2",
                params![plus(start, -1)?.to_string(), id],
            )?;
        }
        keep = Some(*id);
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
    let mut read = tx.conn.prepare(
        "SELECT id,number FROM cycles WHERE team_id=?1 AND end_event IS NULL
         AND number>?2 AND id IS NOT ?3 ORDER BY number LIMIT 128",
    )?;
    let mut write = tx
        .conn
        .prepare("UPDATE cycles SET starts_on=?1,ends_on=?2 WHERE id=?3")?;
    let mut after = 0_i64;
    loop {
        let portion = read
            .query_map(params![team, after, keep], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        if portion.is_empty() {
            break;
        }
        for (id, number) in portion {
            let last = plus(start, width - offset(start, &settings) - 1)?;
            write.execute(params![start.to_string(), last.to_string(), id])?;
            start = plus(last, 1)?;
            after = number;
        }
    }
    if planned.is_empty() {
        add(tx, team, start, &settings)?;
    }
    fill(tx, team, &settings)
}

fn fill(tx: &Tx, team: i64, settings: &CycleSettings) -> Result<(), CoreError> {
    let (count, last_number, last_day): (i64, i64, String) = tx.conn.query_row(
        "SELECT count(*),max(number),ends_on FROM cycles WHERE team_id=?1 AND end_event IS NULL",
        [team],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    let missing = i64::from(settings.ahead) + 1 - count;
    if missing > 0 {
        let start = plus(last_day.parse().map_err(|_| invalid())?, 1)?;
        append(tx, team, last_number, start, settings, missing)?;
    }
    Ok(())
}

fn add(tx: &Tx, team: i64, start: Date, settings: &CycleSettings) -> Result<(), CoreError> {
    let last = tx.conn.query_row(
        "SELECT coalesce(max(number),0) FROM cycles WHERE team_id=?1",
        [team],
        |r| r.get(0),
    )?;
    append(tx, team, last, start, settings, 1)
}

// Check the far end before doing any work. Keep only one portion in memory,
// and save the whole plan in the same change as its settings.
fn append(
    tx: &Tx,
    team: i64,
    mut number: i64,
    mut start: Date,
    settings: &CycleSettings,
    mut count: i64,
) -> Result<(), CoreError> {
    let width = 7 * i64::from(settings.weeks);
    plus(start, width.saturating_mul(count) - offset(start, settings))?;
    let mut insert = tx.conn.prepare_cached(
        "INSERT INTO cycles(team_id,number,starts_on,ends_on)
         SELECT ?1,?2+key+1,value->>0,value->>1 FROM json_each(?3)",
    )?;
    let mut portion = Vec::new();
    while count > 0 {
        let n = count.min(128);
        portion.clear();
        for _ in 0..n {
            let next = plus(start, width - offset(start, settings))?;
            portion.push([start.to_string(), plus(next, -1)?.to_string()]);
            start = next;
        }
        insert.execute(params![team, number, serde_json::to_string(&portion)?])?;
        number += n;
        count -= n;
    }
    Ok(())
}

// On restore, one event covers every planned cycle through this one.
// Each keeps its own result, even if the only open work was in an earlier cycle.
fn end_cycles_through(
    tx: &Tx,
    id: i64,
    next: Option<i64>,
    last: &str,
    restored: Option<Ms>,
    notify: bool,
) -> Result<bool, CoreError> {
    let (team, prefix, number, start): (i64, String, i64, String) = tx.conn.query_row(
        "SELECT t.id,t.prefix,c.number,c.starts_on FROM cycles c JOIN teams t ON t.id=c.team_id WHERE c.id=?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?,r.get(3)?)),
    )?;
    let mut ending = vec![(id, number, start, last.to_owned())];
    if restored.is_some() {
        let mut earlier = tx.conn.prepare(
            "SELECT id,number,starts_on,ends_on FROM cycles
             WHERE team_id=?1 AND end_event IS NULL AND number<?2 ORDER BY number",
        )?;
        for row in earlier.query_map([team, number], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })? {
            ending.push(row?);
        }
    }
    let mut q = tx.conn.prepare(
        "SELECT i.id FROM issues i JOIN statuses s ON s.id=i.status_id
         WHERE i.cycle_id=?1 AND i.team_id=?2 AND i.trashed_at IS NULL
           AND s.kind IN ('todo','progress','review','needs_check') ORDER BY i.id",
    )?;
    let mut count = 0;
    let mut work = Vec::new();
    for (id, number, start, last) in ending {
        let issues = q
            .query_map([id, team], |r| r.get(0))?
            .collect::<Result<Vec<i64>, _>>()?;
        count += issues.len();
        work.push((empty(id, number, start, last, CycleState::Over), issues));
    }
    let what = if count == 1 { "issue" } else { "issues" };
    let reason = if count == 0 {
        format!("{prefix} cycle {number} ended. No issues to carry over.")
    } else if let Some(to) = next {
        let target: i64 =
            tx.conn
                .query_row("SELECT number FROM cycles WHERE id=?1", [to], |r| r.get(0))?;
        if restored.is_some() {
            format!("{prefix} resumed. {count} open {what} moved to cycle {target}.")
        } else {
            format!("{prefix} cycle {number} ended. {count} open {what} moved to cycle {target}.")
        }
    } else if restored.is_some() {
        format!(
            "{prefix} has {count} open {what} from past cycles. Open Cycles to choose what to carry over."
        )
    } else {
        format!(
            "{prefix} cycle {number} ended. You can carry over {count} open {what}. Open Cycles to choose."
        )
    };
    tx.event(
        "cycle.end",
        None,
        Value::Null,
        json!({"team":team,"cycle":id,"ends_on":last,"next":next,"reason":reason}),
    )?;
    let event = newest_event(tx.conn)?;
    if notify && count > 0 {
        if restored.is_some() {
            crate::inbox::tell_anyway(
                tx,
                crate::InboxKind::Automation,
                crate::inbox::About::default(),
            )?;
        } else {
            crate::inbox::tell(
                tx,
                crate::InboxKind::Automation,
                crate::inbox::About::default(),
            )?;
        }
    }
    for (mut result, issues) in work {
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
            "UPDATE cycles SET ends_on=?1,end_event=?2,result=?3,total=?4,completed=?5,
             paused_on=NULL WHERE id=?6",
            params![
                result.ends_on,
                event,
                serde_json::to_string(&result)?,
                result.total,
                result.completed,
                result.id
            ],
        )?;
        if let Some(to) = next {
            for issue in issues {
                assign(tx, issue, Some(to), Some(&result.ends_on))?;
            }
        }
    }
    Ok(count > 0)
}

// Keep the dates and results of cycles that were already planned. Skip
// unplanned weeks and carry each open issue directly to today's cycle.
fn resume(tx: &Tx, team: i64, settings: &CycleSettings, saved: Ms) -> Result<(), CoreError> {
    let day = today(tx.now)?;
    let last: Option<String> = tx
        .conn
        .query_row(
            "SELECT ends_on FROM cycles WHERE team_id=?1 AND end_event IS NULL
             ORDER BY number DESC LIMIT 1",
            [team],
            |r| r.get(0),
        )
        .optional()?;
    let Some(last) = last else {
        return Ok(());
    };
    let mut start = plus(last.parse().map_err(|_| invalid())?, 1)?;
    if start <= day {
        let width = 7 * i64::from(settings.weeks);
        let aligned = plus(start, -offset(start, settings))?;
        let days = i64::from(aligned.until(day).map_err(|_| invalid())?.get_days());
        start = start.max(plus(aligned, days / width * width)?);
        add(tx, team, start, settings)?;
    }
    let day = day.to_string();
    let past: Option<(i64, String)> = tx
        .conn
        .query_row(
            "SELECT id,ends_on FROM cycles WHERE team_id=?1 AND end_event IS NULL AND ends_on<?2
             ORDER BY number DESC LIMIT 1",
            params![team, day],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    if let Some((id, last)) = past {
        let current: i64 = tx
            .conn
            .query_row(
                "SELECT id FROM cycles WHERE team_id=?1 AND end_event IS NULL AND ends_on>=?2
                 ORDER BY number LIMIT 1",
                params![team, day],
                |r| r.get(0),
            )
            .optional()?
            .ok_or_else(invalid)?;
        end_cycles_through(
            tx,
            id,
            settings.carry.then_some(current),
            &last,
            Some(saved),
            true,
        )?;
    }
    fill(tx, team, settings)
}

pub(crate) fn restore_team(tx: &Tx, team: i64) -> Result<(), CoreError> {
    let (settings, saved): (Option<String>, Ms) = tx.conn.query_row(
        "SELECT cycles,trashed_at FROM teams WHERE id=?1",
        [team],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if let Some(value) = settings {
        resume(tx, team, &serde_json::from_str(&value)?, saved)?;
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
        "SELECT c.id,c.paused_on FROM cycles c JOIN teams t ON t.id=c.team_id
         WHERE c.end_event IS NULL AND c.paused_on<?1 AND t.trashed_at IS NULL AND t.cycles IS NULL",
    )?;
    let stopped = paused
        .query_map([&day], |r| Ok((r.get(0)?, r.get::<_, String>(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    for (id, last) in stopped {
        end_cycles_through(tx, id, None, &last, restored, false)?;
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
        if let Some(saved) = restored {
            resume(tx, team, &settings, saved)?;
            continue;
        }
        loop {
            let planned = open(tx.conn, team, 2)?;
            let Some((id, _, last)) = planned.first() else {
                break;
            };
            if *last >= day {
                break;
            }
            let next = planned.get(1).map(|c| c.0).filter(|_| settings.carry);
            let since = newest_event(tx.conn)?;
            let had_work = end_cycles_through(tx, *id, next, last, None, true)?;
            fill(tx, team, &settings)?;
            if had_work && next.is_some() {
                // Clock changes precede the caller's step. Let each carryover
                // run its rules before the next missed boundary.
                let run = Tx {
                    call: Some(crate::store::Call {
                        op: "automation_run",
                        step: newest_event(tx.conn)? + 1,
                        undoes: None,
                        without_event: &std::cell::Cell::new(0),
                    }),
                    ..*tx
                };
                crate::store::follow(&run, since)?;
            }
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
        reopened: vec![],
    }
}

fn may_read(allowed: &[(i64, String)], prefix: &str) -> bool {
    allowed.is_empty() || allowed.iter().any(|(_, p)| p.eq_ignore_ascii_case(prefix))
}

/// The cycles of a team by their dates and counts: `planned` of the upcoming ones, with those that have
/// issues and those beside `show`.
fn plan(
    conn: &Connection,
    team: i64,
    day: Date,
    show: Option<i64>,
    planned: u32,
) -> Result<Vec<Cycle>, CoreError> {
    let mut query = conn.prepare(
        "SELECT c.id,c.number,c.starts_on,c.ends_on,c.end_event,t.prefix,c.total,c.completed
         FROM cycles c JOIN teams t ON c.team_id=t.id WHERE c.team_id=?1
           AND (c.number<=?2 OR c.end_event IS NOT NULL)
           AND (c.end_event IS NOT NULL
             OR c.number<=?3+(SELECT min(number) FROM cycles WHERE team_id=?1 AND end_event IS NULL)
             OR abs(c.number-(SELECT number FROM cycles WHERE id=?4 AND team_id=?1))<=1
             OR EXISTS(SELECT 1 FROM issues WHERE cycle_id=c.id))
         ORDER BY c.number",
    )?;
    let mut rows = query.query(params![team, last_planned(conn, team)?, planned, show])?;
    let mut all = Vec::new();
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
    Ok(all)
}

/// What happened in the one that is shown, or in all of them if none is.
fn add_details(
    conn: &Connection,
    all: &mut [Cycle],
    show: Option<i64>,
    day: Date,
    allowed: &[(i64, String)],
) -> Result<(), CoreError> {
    let mut selected = show;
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
    for cycle in all {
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
        if cycle.state == CycleState::Over {
            cycle.reopened = reopened(conn, &cycle.done)?;
        }
        names(conn, cycle, allowed)?;
    }
    Ok(())
}

impl Store {
    pub fn cycles(&self, actor: Actor, prefix: &str) -> Result<Vec<Cycle>, CoreError> {
        self.cycles_showing(actor, prefix, None)
    }

    /// The entire plan.
    pub fn cycles_showing(
        &self,
        actor: Actor,
        prefix: &str,
        show: Option<i64>,
    ) -> Result<Vec<Cycle>, CoreError> {
        self.cycles_planned(actor, prefix, show, Some(u32::MAX))
    }

    // The window asks for one graph. Zero follows the running cycle.
    // A plan can have thousands of cycles. So only the next ones come, with
    // those that have issues and those beside the one that is shown.
    pub fn cycles_planned(
        &self,
        actor: Actor,
        prefix: &str,
        show: Option<i64>,
        planned: Option<u32>,
    ) -> Result<Vec<Cycle>, CoreError> {
        self.read(|conn| {
            let allowed = crate::teams::limits_for(conn, actor)?;
            if !may_read(&allowed, prefix) {
                return Ok(vec![]);
            }
            let team = crate::teams::team_id(conn, prefix)?;
            let day = today(self.now())?;
            let mut all = plan(conn, team, day, show, planned.unwrap_or(LISTED))?;
            add_details(conn, &mut all, show, day, &allowed)?;
            Ok(all)
        })
    }

    /// The plan for whoever reads it as a list, in the order of the numbers: those after the number
    /// `after`, or else the last ones that are over and what runs and comes.
    pub fn cycles_page(
        &self,
        actor: Actor,
        prefix: &str,
        after: Option<i64>,
    ) -> Result<CyclesPage, CoreError> {
        self.read(|conn| {
            let allowed = crate::teams::limits_for(conn, actor)?;
            if !may_read(&allowed, prefix) {
                return Ok(CyclesPage::default());
            }
            let team = crate::teams::team_id(conn, prefix)?;
            let day = today(self.now())?;
            let all = plan(conn, team, day, None, u32::MAX)?;
            let total = u32::try_from(all.len()).unwrap_or(u32::MAX);
            let start = match after {
                Some(after) => all.partition_point(|one| one.number <= after),
                None => all
                    .iter()
                    .take_while(|one| one.state == CycleState::Over)
                    .count()
                    .saturating_sub(BEFORE),
            };
            let end = all.len().min(start + LISTED as usize);
            let is_last = end == all.len();
            let mut cycles: Vec<_> = all.into_iter().take(end).skip(start).collect();
            let next = cycles.last().filter(|_| !is_last).map(|one| one.number);
            add_details(conn, &mut cycles, None, day, &allowed)?;
            Ok(CyclesPage {
                cycles,
                total,
                before: u32::try_from(start).unwrap_or(u32::MAX),
                next,
            })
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
        self.cycle_dates_beside(ctx, cycle, start, end, from, &[])
    }

    /// `beside`: the adjacent cycles with the dates that the owner saw, because these move too.
    pub fn cycle_dates_beside(
        &self,
        ctx: &Ctx,
        cycle: i64,
        start: &str,
        end: &str,
        from: &(String, String),
        beside: &[(i64, String, String)],
    ) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change cycle dates.".into(),
            ));
        }
        let request = if beside.is_empty() {
            json!([cycle, start, end, from])
        } else {
            json!([cycle, start, end, from, beside])
        };
        self.write(ctx, "cycle_dates", &request, |tx| {
            for (id, starts, ends) in beside {
                let same: bool = tx.conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM cycles
                     WHERE id=?1 AND starts_on=?2 AND ends_on=?3 AND end_event IS NULL)",
                    params![id, starts, ends],
                    |r| r.get(0),
                )?;
                if !same {
                    return Err(CoreError::Invalid(
                        "The previous or next cycle changed. Review the dates and try again."
                            .into(),
                    ));
                }
            }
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
    if last < now || last < first || first.to_string() != start || last.to_string() != end {
        return Err(invalid());
    }
    let (team, number): (i64, i64) = tx
        .conn
        .prepare_cached(
            "SELECT c.team_id,c.number FROM cycles c JOIN teams t ON t.id=c.team_id
         WHERE c.id=?1 AND c.starts_on=?2 AND c.ends_on=?3 AND c.end_event IS NULL
           AND t.cycles IS NOT NULL AND t.trashed_at IS NULL",
        )?
        .query_row(params![id, from.0, from.1], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?
        .ok_or_else(|| {
            CoreError::Invalid("The cycle changed. Review its dates and try again.".into())
        })?;
    let neighbor = |n: i64| -> Result<Option<(i64, String, String)>, CoreError> {
        Ok(tx.conn.prepare_cached(
            "SELECT id,starts_on,ends_on FROM cycles WHERE team_id=?1 AND number=?2 AND end_event IS NULL",
        )?.query_row([team,n], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional()?)
    };
    let running = from.0 <= now.to_string();
    if running && start != from.0 || !running && first < now {
        return Err(invalid());
    }
    if let Some((previous, begins, old_end)) = neighbor(number - 1)? {
        if first == now {
            if begins.as_str() >= start {
                return Err(invalid());
            }
            let settings: String =
                tx.conn
                    .query_row("SELECT cycles FROM teams WHERE id=?1", [team], |r| r.get(0))?;
            let settings: CycleSettings = serde_json::from_str(&settings)?;
            end_cycles_through(
                tx,
                previous,
                settings.carry.then_some(id),
                &plus(first, -1)?.to_string(),
                None,
                true,
            )?;
        } else if old_end != plus(first, -1)?.to_string() {
            let begins: Date = begins.parse().map_err(|_| invalid())?;
            if first <= begins {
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
    if let Some((next, old_start, next_end)) = neighbor(number + 1)? {
        let new_start = plus(last, 1)?;
        if new_start.to_string() > next_end {
            // The next cycle would disappear. Move all later ones by the
            // same amount, last boundary first. Undo visits them in reverse.
            if tx.call.is_some_and(|call| call.undoes.is_some()) {
                return Err(invalid());
            }
            let old: Date = old_start.parse().map_err(|_| invalid())?;
            let shift = i64::from(old.until(new_start).map_err(|_| invalid())?.get_days());
            shift_later(tx, team, number, shift)?;
        } else if new_start.to_string() != old_start {
            tx.conn.execute(
                "UPDATE cycles SET starts_on=?1 WHERE id=?2",
                params![new_start.to_string(), next],
            )?;
        }
    }
    tx.conn.execute(
        "UPDATE cycles SET starts_on=?1,ends_on=?2 WHERE id=?3",
        params![start, end, id],
    )?;
    if !running && first == now {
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

fn shift_later(tx: &Tx, team: i64, number: i64, shift: i64) -> Result<(), CoreError> {
    let mut read = tx.conn.prepare(
        "SELECT id,number,starts_on,ends_on FROM cycles
         WHERE team_id=?1 AND number>?2 AND number<?3 AND end_event IS NULL ORDER BY number DESC LIMIT 128",
    )?;
    let mut write = tx
        .conn
        .prepare_cached("UPDATE cycles SET starts_on=?1,ends_on=?2 WHERE id=?3")?;
    let mut until = i64::MAX;
    loop {
        let portion = read
            .query_map([team, number, until], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        if portion.is_empty() {
            break;
        }
        for (id, n, start, end) in portion {
            until = n;
            let moved =
                |day: &str| plus(day.parse().map_err(|_| invalid())?, shift).map(|d| d.to_string());
            let last = moved(&end)?;
            write.execute(params![moved(&start)?, last, id])?;
            // A cycle.dates event moves its neighbors' shared boundaries too.
            // Its start is moved by the event for the preceding cycle.
            tx.event(
                "cycle.dates",
                None,
                json!({"cycle":id,"dates":[start,end]}),
                json!({"cycle":id,"dates":[start,last]}),
            )?;
        }
    }
    Ok(())
}

pub(crate) fn take_back(tx: &Tx, event: &crate::undo::Event) -> Result<String, CoreError> {
    let (start, end): (String, String) = serde_json::from_value(event.before["dates"].clone())?;
    // Changing an end can be undone while the cycle runs. Undo must never
    // move a start into the past or trigger an early close.
    let passed = || {
        CoreError::Invalid(
            "You can’t restore the earlier dates. Some have passed, or the adjacent cycles have changed. \
             Choose new dates in Cycles."
                .into(),
        )
    };
    if start <= today(tx.now)?.to_string() && event.after["dates"][0] != start {
        return Err(passed());
    }
    dates(
        tx,
        event.after["cycle"].as_i64().ok_or_else(invalid)?,
        &start,
        &end,
        &serde_json::from_value(event.after["dates"].clone())?,
    )
    .map_err(|why| match why {
        CoreError::Invalid(_) => passed(),
        other => other,
    })?;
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
    // Use the end event then. A restore must exclude later claim resets.
    if c.state == CycleState::Over
        && restored.is_none()
        && let Some(last) = cutoffs.last_mut()
    {
        *last = Ms::MAX;
    }
    let beginning = days::beginning_of(first, &zone).ok_or_else(invalid)?;
    // Each member's changes in event order, including a move between teams
    // and its Undo. The index on issue.cycle finds the members in one pass.
    let mut changes = conn.prepare_cached(&format!(
        "SELECT e.issue_id,e.at,e.kind,
            CASE WHEN e.kind='issue.team' THEN {at_move}
                 ELSE e.after->>'kind' END,
            CASE WHEN e.kind='issue.team' THEN e.after->>'cycle' ELSE e.after->>'$.fields.cycle' END,
            e.after->>'carried', coalesce(e.op IN ('go_back','after_going_back','put_back','undo','undo_since'),0)
         FROM (SELECT DISTINCT issue_id FROM events
               WHERE kind='issue.cycle' AND json_extract(after,'$.fields.cycle')=?1) m
         JOIN events e ON e.issue_id=m.issue_id
         WHERE e.kind IN ('issue.cycle','issue.team','issue.status','issue.trash','issue.put_back')
         ORDER BY e.issue_id,e.id", at_move=crate::teams::kind_at("e","after")))?;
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
        // Keep work already finished, but don't extend a claim into the gap.
        if let Some(saved) = &saved {
            for (d, point) in c.days.iter().zip(&mut points) {
                if d.day > *saved
                    && let Some((begun, _)) = point
                {
                    *begun = false;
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

// The frozen result doesn't know what came after it. The time of the present status isn't
// it either: an issue can go on to another one after it was opened again.
fn reopened(conn: &Connection, done: &[String]) -> Result<Vec<(String, Ms)>, CoreError> {
    let mut changes = conn.prepare_cached(&format!(
        "SELECT e.issue_id,e.at,
            CASE WHEN e.kind='issue.team' THEN {was}
                 ELSE e.before->>'kind' END,
            CASE WHEN e.kind='issue.team' THEN {became}
                 ELSE e.after->>'kind' END
         FROM issues i JOIN statuses s ON s.id=i.status_id JOIN events e ON e.issue_id=i.id
         WHERE i.id IN (SELECT value FROM json_each(?1)) AND i.emptied_at IS NULL
           AND s.kind NOT IN ('done','canceled','duplicate')
           AND e.kind IN ('issue.status','issue.team')
         ORDER BY e.issue_id,e.id",
        was = crate::teams::kind_at("e", "before"),
        became = crate::teams::kind_at("e", "after"),
    ))?;
    let mut rows = changes.query([serde_json::to_string(done)?])?;
    let mut all: Vec<(String, Ms)> = Vec::new();
    let finished = |kind: Option<String>| {
        kind.map(|kind| matches!(kind.as_str(), "done" | "canceled" | "duplicate"))
    };
    while let Some(row) = rows.next()? {
        let (issue, at): (i64, Ms) = (row.get(0)?, row.get(1)?);
        let name = issue.to_string();
        // A status of another team can be gone. Then nobody knows, and the day is left out.
        match (finished(row.get(2)?), finished(row.get(3)?)) {
            (Some(true), Some(false)) => all.push((name, at)),
            (Some(false), Some(false)) => {}
            _ => {
                // The changes come issue by issue, so only the last one can be this one's.
                all.pop_if(|(id, _)| *id == name);
            }
        }
    }
    Ok(all)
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
    c.reopened.retain_mut(|(id, _)| resolve(id));
    Ok(())
}
