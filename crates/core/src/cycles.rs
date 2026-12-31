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

pub(crate) fn configure(
    tx: &Tx,
    team: i64,
    before: &Value,
    value: &Value,
) -> Result<(), CoreError> {
    let now = today(tx.now)?;
    let planned = open(tx.conn, team)?;
    if value.is_null() {
        if let Some((id, start, _)) = planned.first()
            && *start <= now.to_string()
        {
            end_cycle(tx, *id, None, &now.to_string())?;
        }
        return Ok(());
    }
    let settings: CycleSettings = serde_json::from_value(value.clone())?;
    let width = 7 * i64::from(settings.weeks);
    // A change to carryover or the planning horizon keeps dates set by hand.
    if before["weeks"] == settings.weeks && before["weekday"] == settings.weekday {
        return fill(tx, team, &settings);
    }
    let back =
        (i64::from(now.weekday().to_sunday_zero_offset()) + 7 - i64::from(settings.weekday)) % 7;
    let mut start = plus(now, -back)?;
    let previous: Option<String> = tx.conn.query_row(
        "SELECT max(ends_on) FROM cycles WHERE team_id=?1 AND end_event IS NOT NULL",
        [team],
        |r| r.get(0),
    )?;
    if let Some(last) = previous {
        start = start.max(plus(last.parse().map_err(|_| invalid())?, 1)?);
    }
    // Keep planned issues on their cycle even if the owner shortens the horizon.
    for (id, _, _) in &planned {
        let last = plus(start, width - 1)?;
        tx.conn.execute(
            "UPDATE cycles SET starts_on=?1,ends_on=?2 WHERE id=?3",
            params![start.to_string(), last.to_string(), id],
        )?;
        start = plus(last, 1)?;
    }
    if planned.is_empty() {
        add(tx, team, start, width)?;
    }
    fill(tx, team, &settings)
}

fn fill(tx: &Tx, team: i64, settings: &CycleSettings) -> Result<(), CoreError> {
    let planned = open(tx.conn, team)?;
    let final_day = &planned.last().ok_or_else(invalid)?.2;
    let mut start = plus(final_day.parse().map_err(|_| invalid())?, 1)?;
    let width = 7 * i64::from(settings.weeks);
    for _ in planned.len()..=usize::from(settings.ahead) {
        add(tx, team, start, width)?;
        start = plus(start, width)?;
    }
    Ok(())
}

fn add(tx: &Tx, team: i64, start: Date, width: i64) -> Result<(), CoreError> {
    tx.conn.execute(
        "INSERT INTO cycles(team_id,number,starts_on,ends_on)
        SELECT ?1,coalesce(max(number),0)+1,?2,?3 FROM cycles WHERE team_id=?1",
        params![team, start.to_string(), plus(start, width - 1)?.to_string()],
    )?;
    Ok(())
}

fn end_cycle(tx: &Tx, id: i64, next: Option<i64>, last: &str) -> Result<(), CoreError> {
    let (team, prefix, number): (i64, String, i64) = tx.conn.query_row(
        "SELECT t.id,t.prefix,c.number FROM cycles c JOIN teams t ON t.id=c.team_id WHERE c.id=?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let mut q = tx.conn.prepare(
        "SELECT i.id FROM issues i JOIN statuses s ON s.id=i.status_id
         WHERE i.cycle_id=?1 AND i.trashed_at IS NULL
           AND s.kind IN ('todo','progress','review','needs_check') ORDER BY i.id",
    )?;
    let issues = q
        .query_map([id], |r| r.get(0))?
        .collect::<Result<Vec<i64>, _>>()?;
    let count = issues.len();
    let what = if count == 1 { "issue" } else { "issues" };
    let reason = if next.is_some() {
        format!(
            "{prefix} cycle {number} ended. {count} open {what} moved to cycle {}.",
            number + 1
        )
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
    tx.conn.execute(
        "UPDATE cycles SET ends_on=?1,end_event=?2 WHERE id=?3",
        params![last, newest_event(tx.conn)?, id],
    )?;
    if count > 0 {
        crate::inbox::tell(
            tx,
            crate::InboxKind::Automation,
            crate::inbox::About::default(),
        )?;
    }
    if let Some(to) = next {
        for issue in issues {
            assign(tx, issue, Some(to), Some(last))?;
        }
    }
    Ok(())
}

pub(crate) fn advance(tx: &Tx) -> Result<(), CoreError> {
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
        loop {
            let planned = open(tx.conn, team)?;
            let Some((id, _, last)) = planned.first() else {
                break;
            };
            if *last >= day {
                break;
            }
            let next = planned.get(1).map(|c| c.0).filter(|_| settings.carry);
            end_cycle(tx, *id, next, last)?;
            fill(tx, team, &settings)?;
        }
    }
    Ok(())
}

impl Store {
    pub fn cycles(&self, actor: Actor, prefix: &str) -> Result<Vec<Cycle>, CoreError> {
        self.read(|conn| {
            let allowed = crate::teams::limits_for(conn, actor)?;
            if !allowed.is_empty() && !allowed.iter().any(|(_, p)| p.eq_ignore_ascii_case(prefix)) {
                return Ok(vec![]);
            }
            let team = crate::teams::team_id(conn, prefix)?;
            let day = today(self.now())?;
            let mut query = conn.prepare(
                "SELECT c.id,c.number,c.starts_on,c.ends_on,c.end_event,t.prefix FROM cycles c
                 JOIN teams t ON c.team_id=t.id WHERE c.team_id=?1
                   AND (c.number<=?2 OR end_event IS NOT NULL) ORDER BY number",
            )?;
            let mut rows = query.query([team, last_planned(conn, team)?])?;
            let mut all = Vec::new();
            while let Some(row) = rows.next()? {
                let start: String = row.get(2)?;
                let end: Option<i64> = row.get(4)?;
                let state = if end.is_some() {
                    CycleState::Over
                } else if start > day.to_string() {
                    CycleState::Next
                } else {
                    CycleState::Running
                };
                let mut cycle = Cycle {
                    id: row.get(0)?,
                    number: row.get(1)?,
                    team: row.get(5)?,
                    starts_on: start,
                    ends_on: row.get(3)?,
                    state,
                    days: vec![],
                    at_start: vec![],
                    later: vec![],
                    done: vec![],
                    canceled: vec![],
                    moved: vec![],
                    left: vec![],
                };
                history(conn, &mut cycle, day, end, &allowed)?;
                all.push(cycle);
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
            )?;
        } else if *old_end != plus(first, -1)?.to_string() {
            let begins: Date = begins.parse().map_err(|_| invalid())?;
            if first > plus(begins, 56)? {
                return Err(invalid());
            }
            tx.conn.execute(
                "UPDATE cycles SET ends_on=?1 WHERE id=?2",
                params![plus(first, -1)?.to_string(), previous],
            )?;
        }
    } else if start != from.0 {
        // Turning cycles off and on can leave today in the finished cycle.
        // There is no running cycle whose end we can move to make room.
        return Err(invalid());
    }
    if let Some((next, old_start, next_end)) = planned.get(i + 1) {
        let new_start = plus(last, 1)?.to_string();
        if new_start > *next_end {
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
    end: Option<i64>,
    allowed: &[(i64, String)],
) -> Result<(), CoreError> {
    let first: Date = c.starts_on.parse().map_err(|_| invalid())?;
    let last: Date = c.ends_on.parse().map_err(|_| invalid())?;
    let zone = TimeZone::system();
    let mut cutoffs = Vec::new();
    for day in days::each_day(first, last.min(now)) {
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
    if end.is_some()
        && let Some(last) = cutoffs.last_mut()
    {
        *last = Ms::MAX;
    }
    let mut members = conn.prepare_cached(
        "SELECT DISTINCT i.id,t.prefix||'-'||i.number, i.team_id FROM events e
        JOIN issues i ON i.id=e.issue_id JOIN teams t ON t.id=i.team_id
        WHERE e.kind='issue.cycle' AND json_extract(e.after,'$.fields.cycle')=?1
        AND i.emptied_at IS NULL ORDER BY i.id",
    )?;
    let mut changes = conn.prepare_cached(
        "SELECT id,at,kind,after->>'kind',after->>'$.fields.cycle',after->>'carried'
         FROM events WHERE issue_id=?1 AND kind IN
         ('issue.cycle','issue.status','issue.trash','issue.put_back') ORDER BY id",
    )?;
    for row in members.query_map([c.id], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, i64>(2)?,
        ))
    })? {
        let (issue, name, team) = row?;
        if !allowed.is_empty() && !allowed.iter().any(|(id, _)| *id == team) {
            continue;
        }
        let mut rows = changes.query([issue])?;
        let mut current = None;
        let mut status = String::new();
        let mut hidden = false;
        let mut moved = false;
        let mut joined = None;
        let mut points = vec![None; c.days.len()];
        while let Some(r) = rows.next()? {
            let event: i64 = r.get(0)?;
            let at: Ms = r.get(1)?;
            let kind: String = r.get(2)?;
            let carried: Option<String> = r.get(5)?;
            if end.is_some_and(|e| event > e) {
                if kind == "issue.cycle" {
                    moved = carried.as_deref() == Some(c.ends_on.as_str());
                    break;
                }
                continue;
            }
            match kind.as_str() {
                "issue.trash" => hidden = true,
                "issue.put_back" => hidden = false,
                _ => {
                    status = r.get::<_, Option<String>>(3)?.unwrap_or_default();
                    if kind == "issue.cycle" {
                        current = r.get(4)?;
                        if current == Some(c.id) {
                            joined = Some(
                                carried.is_some()
                                    || at < days::beginning_of(first, &zone).ok_or_else(invalid)?,
                            );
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
            let from = if carried.is_some() && current == Some(c.id) {
                0
            } else {
                cutoffs.partition_point(|&t| t <= at)
            };
            points[from..].fill(counts);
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
        if joined == Some(true) {
            c.at_start.push(name.clone());
        } else {
            c.later.push(name.clone());
        }
        match status.as_str() {
            "canceled" | "duplicate" => c.canceled.push(name),
            "done" => c.done.push(name),
            _ if moved => c.moved.push(name),
            _ => c.left.push(name),
        }
    }
    Ok(())
}
