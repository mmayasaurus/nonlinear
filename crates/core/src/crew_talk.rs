//! The same settings drive room delivery and the owner's page.
use crate::{Actor, CoreError, Ctx, Store, Tx, days::last_days, store::newest_event, undo::Event};
use jiff::tz::TimeZone;
use nonlinear_wire::{CrewTalk, CrewTalkView, TalkHeard};
use rusqlite::{Connection, OptionalExtension};
use serde_json::json;

pub(crate) fn settings(conn: &Connection) -> Result<CrewTalk, CoreError> {
    let saved: Option<String> = conn
        .prepare_cached("SELECT value FROM settings WHERE key='crew.talk'")?
        .query_row([], |r| r.get(0))
        .optional()?;
    Ok(saved
        .map(|s| serde_json::from_str(&s))
        .transpose()?
        .unwrap_or_default())
}

impl Store {
    pub fn crew_talk(&self) -> Result<CrewTalkView, CoreError> {
        self.read(|conn| {
            let now = self.now();
            let start = last_days(1, now, &TimeZone::system()).unwrap_or(now);
            let mut q = conn.prepare(
                "SELECT crew_id,count(*),count(read_at) FROM room_names
                WHERE by_crew IS NOT NULL AND crew_id IS NOT NULL AND told_at BETWEEN ?1 AND ?2
                GROUP BY crew_id ORDER BY crew_id",
            )?;
            let heard = q
                .query_map([start, now], |r| {
                    Ok(TalkHeard {
                        crew: r.get(0)?,
                        told: r.get(1)?,
                        read: r.get(2)?,
                    })
                })?
                .collect::<Result<_, _>>()?;
            Ok(CrewTalkView {
                settings: settings(conn)?,
                heard,
            })
        })
    }

    pub fn set_crew_talk(
        &self,
        ctx: &Ctx,
        from: CrewTalk,
        to: CrewTalk,
    ) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change how agents talk.".into(),
            ));
        }
        self.write(ctx, "set_crew_talk", &(from, to), |tx| set(tx, from, to))
    }
}

fn set(tx: &Tx, from: CrewTalk, to: CrewTalk) -> Result<Vec<i64>, CoreError> {
    let n = to.numbers;
    if matches!(n.nearly, Some(0 | 101..))
        || [
            n.an_hour,
            n.rounds,
            n.names,
            n.letters,
            n.remind_after,
            n.out_after,
        ]
        .contains(&Some(0))
    {
        return Err(CoreError::Invalid(
            "Choose a positive number and a percentage from 1 to 100.".into(),
        ));
    }
    let current = settings(tx.conn)?;
    if current == to {
        return Ok(vec![]);
    }
    if current != from {
        return Err(CoreError::Invalid(
            "Talk settings changed. Check the latest numbers and try again.".into(),
        ));
    }
    tx.conn.execute(
        "INSERT INTO settings(key,value) VALUES('crew.talk',?1)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [serde_json::to_string(&to)?],
    )?;
    tx.event("crew.talk", None, json!(from), json!(to))?;
    let event = newest_event(tx.conn)?;
    if from.numbers.out_after != to.numbers.out_after {
        crate::resting::clock(tx)?;
    }
    Ok(vec![event])
}

pub(crate) fn words(side: &serde_json::Value) -> Option<String> {
    use nonlinear_wire::Talk;
    let settings: CrewTalk = serde_json::from_value(side.clone()).ok()?;
    let step = match settings.talk {
        Talk::Off => "Off",
        Talk::Little => "A little",
        Talk::More => "More",
        Talk::Free => "As much as they like",
    };
    let n = settings.numbers;
    let count = |n: Option<u32>| n.map_or_else(|| "no limit".into(), |n| n.to_string());
    let after = |n: Option<u32>, unit: &str| {
        n.map_or_else(
            || "never".into(),
            |n| format!("after {n} {unit}{}", if n == 1 { "" } else { "s" }),
        )
    };
    let nearly = n
        .nearly
        .map_or_else(|| "never".into(), |n| format!("at {n}%"));
    let all = if settings.everybody { "yes" } else { "no" };
    Some(format!(
        "{step}. Per hour: {}. Rounds: {}. Names: {}. Letters: {}. To everyone: {all}. Only the owner: {nearly}. Reminder: {}. Out of plan: {}.",
        count(n.an_hour),
        count(n.rounds),
        count(n.names),
        count(n.letters),
        after(n.remind_after, "minute"),
        after(n.out_after, "hour")
    ))
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    set(
        tx,
        serde_json::from_value(event.after.clone())?,
        serde_json::from_value(event.before.clone())?,
    )?;
    Ok("Undid the change to talk between agents.".into())
}
