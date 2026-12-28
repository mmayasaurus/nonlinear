//! Who was at work when Nonlinear went back to a backup, and whom the backup doesn't have.
//!
//! A backup knows nothing of what came after it. But the agents are still there: one has a
//! claim that the backup doesn't have, another was added to the crew after it, or is retired
//! in it and was put back since. Each has to hear what happened. So the pause captures who has which issue and who is in the crew.
//! The last step before the change writes into the copy what the copy
//! can hold: an ended claim for an agent and an issue that it knows, and the names of the
//! crew that it lacks. The rest goes to the owner in the notice.

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::claims::{self, HeldThere, end_one_from_after_the_backup, held_there};
use crate::cut_off::from_when;
use crate::{CoreError, Ms, Store, Tx};
use nonlinear_wire::name_key;

/// Where the copy keeps the names of the crew that it lacks. It is a setting, because no
/// table has a place for somebody who isn't there.
const SETTING: &str = "left_out_by_going_back";
/// How long somebody who was left out is told so.
const KEPT: Ms = 30 * 24 * 60 * 60_000;
/// How many the owner's notice names.
pub(crate) const NAMED: usize = 5;

/// Somebody who was in the crew and isn't in the backup that Nonlinear went back to.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct LeftOut {
    name: String,
    /// The name as names are compared.
    key: String,
    /// When Nonlinear went back.
    at: Ms,
    /// When the backup was made.
    to: Ms,
}

/// Somebody who was at work and whom Nonlinear can't tell: the backup doesn't have the agent
/// or doesn't have the issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Untold {
    pub agent: String,
    pub issue: String,
    /// The backup's crew doesn't have the agent. If it has, it doesn't have the issue.
    pub no_agent: bool,
}

/// How it is in the data folder at the moment before Nonlinear goes back.
#[derive(Debug, Default)]
pub(crate) struct AsItIs {
    held: Vec<HeldThere>,
    /// The name of everybody in the crew, and how names are compared.
    crew: Vec<(String, String)>,
    missing: Vec<LeftOut>,
}

impl AsItIs {
    pub(crate) fn read(conn: &Connection, now: Ms) -> Result<AsItIs, CoreError> {
        let mut names =
            conn.prepare("SELECT name, name_key FROM crew WHERE trashed_at IS NULL ORDER BY id")?;
        let crew = names
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<Result<_, _>>()?;
        Ok(AsItIs {
            held: held_there(conn)?,
            missing: kept(conn, now)?,
            crew,
        })
    }
}

/// What came of it in the copy.
#[derive(Debug, Default)]
pub(crate) struct Carried {
    /// How many claims were ended for an agent that held them at the last moment.
    pub ended: usize,
    /// Whom the owner has to tell. All of them.
    pub untold: Vec<Untold>,
}

/// Writes into the copy of a backup, in the change that ends its claims, what it can hold of
/// how things were at the last moment. `to` is when the backup was made.
pub(crate) fn carry_over(tx: &Tx, now_there: &AsItIs, to: Ms) -> Result<Carried, CoreError> {
    let mut carried = Carried::default();
    for held in &now_there.held {
        let note = format!(
            "Nonlinear went back to a backup from {}. \"{}\" claimed this issue after that \
             backup was made, so the claim and what was done on the issue since aren't here any \
             more. Look at what is there before you go on.",
            from_when(to, tx.now),
            held.agent
        );
        let came = end_one_from_after_the_backup(tx, held, &note)?;
        match came {
            claims::Carried::HadIt => {}
            claims::Carried::Ended => carried.ended += 1,
            claims::Carried::NoAgent | claims::Carried::NoIssue => carried.untold.push(Untold {
                agent: held.agent.clone(),
                issue: held.issue.clone(),
                no_agent: came == claims::Carried::NoAgent,
            }),
        }
    }
    note_who_is_left_out(tx, now_there, to)?;
    Ok(carried)
}

/// Keeps the names of those who are in the crew now and not in this copy, and says so in
/// the history.
fn note_who_is_left_out(tx: &Tx, current: &AsItIs, to: Ms) -> Result<(), CoreError> {
    let mut left_out = kept(tx.conn, tx.now)?;
    let is_here = |key: &str| {
        tx.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM crew WHERE name_key = ?1 AND trashed_at IS NULL)",
            [key],
            |row| row.get::<_, bool>(0),
        )
    };
    // Keep the date of the restore that left them out. Another restore
    // neither forgets them nor starts another thirty days.
    let mut carried = false;
    for missing in &current.missing {
        if is_here(&missing.key)? || tx.now.saturating_sub(missing.at) >= KEPT {
            continue;
        }
        left_out.retain(|one| one.key != missing.key);
        left_out.push(missing.clone());
        carried = true;
    }
    let mut new = Vec::new();
    for (name, key) in &current.crew {
        if is_here(key)? {
            continue;
        }
        left_out.retain(|one| one.key != *key);
        left_out.push(LeftOut {
            name: name.clone(),
            key: key.clone(),
            at: tx.now,
            to,
        });
        new.push(name.as_str());
    }
    if !carried && new.is_empty() {
        return Ok(());
    }
    keep(tx, &left_out)?;
    let words = if new.is_empty() {
        "Nonlinear kept the names of crew members left out by an earlier restore.".to_owned()
    } else {
        format!(
            "Nonlinear went back to this backup. Its crew doesn't have these, who were in the crew \
         until then: {}.",
            new.join(", ")
        )
    };
    tx.event("note", None, Value::Null, Value::String(words))?;
    Ok(())
}

/// Somebody of this name is in the crew now, so nobody of that name is left out any more.
/// For the change that adds them, puts them back, or gives somebody the name.
pub(crate) fn is_in_the_crew_again(tx: &Tx, key: &str) -> Result<(), CoreError> {
    let all = kept(tx.conn, tx.now)?;
    let left: Vec<LeftOut> = all.iter().filter(|one| one.key != key).cloned().collect();
    if left.len() == all.len() {
        return Ok(());
    }
    keep(tx, &left)
}

/// Those who are still told. What is older is left out here, and goes with the next save.
fn kept(conn: &Connection, now: Ms) -> Result<Vec<LeftOut>, CoreError> {
    let text: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [SETTING],
            |row| row.get(0),
        )
        .optional()?;
    // What can't be read is nobody: this never stands in the way of anything.
    let all: Vec<LeftOut> = text
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    let still = |one: &LeftOut| now.saturating_sub(one.at) < KEPT;
    Ok(all.into_iter().filter(still).collect())
}

fn keep(tx: &Tx, left_out: &[LeftOut]) -> Result<(), CoreError> {
    if left_out.is_empty() {
        tx.conn
            .execute("DELETE FROM settings WHERE key = ?1", [SETTING])?;
        return Ok(());
    }
    tx.conn.execute(
        "INSERT INTO settings(key, value) VALUES(?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![SETTING, serde_json::to_string(left_out)?],
    )?;
    Ok(())
}

impl Store {
    /// What somebody has to hear whose name the crew doesn't have, if that is because
    /// Nonlinear went back to a backup whose crew doesn't have them: it is from before they
    /// were added, or they are retired in it. Nothing for everybody else. "Nobody has this
    /// name, check how it is spelled" is wrong for them.
    ///
    /// Until somebody of that name is in the crew again, and for 30 days at most.
    pub fn left_out_by_going_back(&self, name: &str) -> Result<Option<String>, CoreError> {
        let (key, now) = (name_key(name), self.now());
        self.read(|conn| {
            let all = kept(conn, now)?;
            Ok(all.iter().find(|one| one.key == key).map(|one| {
                format!(
                    "Nonlinear went back to a backup from {}. That backup's crew doesn't have \
                     you, so you aren't in the crew now. Ask the owner to add you again.",
                    from_when(one.to, now)
                )
            }))
        })
    }
}

/// What the owner's notice says about those whom Nonlinear can't tell. Nothing if there is
/// nobody. `more` is how many there are besides those that are named.
pub(crate) fn words_for_the_owner(untold: &[Untold], more: u32) -> String {
    if untold.is_empty() {
        return String::new();
    }
    let each: Vec<String> = untold
        .iter()
        .map(|one| match one.no_agent {
            true => format!(
                "\"{}\", who isn't in the backup's crew, on {}.",
                one.agent, one.issue
            ),
            false => format!(
                "\"{}\" on {}, which isn't in the backup.",
                one.agent, one.issue
            ),
        })
        .collect();
    let more = match more {
        0 => String::new(),
        more => format!(" And {more} more."),
    };
    format!(
        " These were at work on what the backup doesn't have, so Nonlinear can't tell them: \
         {}{more} Tell them yourself that their work since the backup is only in that folder, \
         and add again who should be in the crew.",
        each.join(" ")
    )
}
