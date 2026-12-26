//! What can be taken back, and what can't and why. The history goes by it when it shows
//! which lines can be, and so does whoever takes one back.
//!
//! It is a list of what can be. Whatever isn't in it can't, also what comes later and
//! nobody thought of.

use rusqlite::{Connection, OptionalExtension};

use crate::CoreError;
use crate::edit_rules::{Kind, changed_by};

/// The way back from an event.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Way {
    /// An edit that goes from what is after to what is before.
    Edit(Kind),
    /// Two issues are no longer tied to each other.
    Untie,
    /// They are again.
    Tie,
    /// An issue goes back to its team.
    Team,
    /// Nothing has to be done: it only came with what is taken back.
    None,
    /// There is none.
    Never,
}

/// The calls whose changes can be taken back, and for all others why they can't.
const CALLS: &[(&str, Result<(), &str>)] = &[
    ("add_label", Ok(())),
    ("edit", Ok(())),
    ("move_to_team", Ok(())),
    ("place", Ok(())),
    ("relate", Ok(())),
    ("rename_crew", Ok(())),
    ("set_status", Ok(())),
    ("stuck", Ok(())),
    ("undo", Ok(())),
    ("unrelate", Ok(())),
    // ---- An agent went on from there ----
    (
        "answer",
        Err(
            "An answer can't be taken back, because an agent went on from there. Leave a comment \
             if something else is right.",
        ),
    ),
    (
        "ask",
        Err("A question can't be taken back, because an agent waits for its answer."),
    ),
    (
        "check",
        Err(
            "A check can't be taken back, because an agent went on from there. Give the issue \
             another status instead.",
        ),
    ),
    (
        "claim",
        Err(
            "A claim can't be taken back, because an agent went on from there. End the claim \
             instead.",
        ),
    ),
    (
        "done",
        Err(
            "That something is done can't be taken back, because an agent went on from there. \
             Give the issue another status instead.",
        ),
    ),
    (
        "end_claim",
        Err(
            "The end of a claim can't be taken back, because an agent went on from there. Give \
             the issue to somebody instead.",
        ),
    ),
    (
        "handoff",
        Err("A handoff can't be taken back, because an agent went on from there."),
    ),
    (
        "prove",
        Err(
            "What was shown to work can't be taken back, because an agent went on from there. \
             Change what \"done\" means instead.",
        ),
    ),
    (
        "reject_report",
        Err("This can't be taken back, because an agent went on from there. Answer its question."),
    ),
    (
        "report_answer",
        Err(
            "An answer can't be taken back, because an agent went on from there. If you never \
             said that, reject it.",
        ),
    ),
    (
        "unclaim",
        Err(
            "The end of a claim can't be taken back, because an agent went on from there. Give \
             the issue to somebody instead.",
        ),
    ),
    // ---- What is new ----
    (
        "add_crew",
        Err("Somebody new can't be taken back. Retire them instead."),
    ),
    ("add_label_to_team", Err(NEW)),
    ("add_project", Err(NEW)),
    (
        "add_status",
        Err("A new status can't be taken back. Hide it instead."),
    ),
    ("add_team", Err(NEW)),
    ("attach", Err(NEW)),
    ("comment", Err(NEW)),
    ("create_issue", Err(NEW)),
    ("learn", Err(NEW)),
    ("resolve", Err(NEW)),
    // ---- Settings ----
    ("set_pref", Err(SETTING)),
    ("set_second_backup_folder", Err(SETTING)),
    // ---- What agents and Nonlinear do for themselves ----
    ("backup.failed", Err(OWN)),
    ("backup.made", Err(OWN)),
    ("backup.told", Err(OWN)),
    ("forget_old_replies", Err(OWN)),
    ("note_watched", Err(OWN)),
    ("replace_keys", Err(OWN)),
    ("session_run", Err(OWN)),
    ("sign_off", Err(OWN)),
    ("sign_on", Err(OWN)),
    ("system_notice", Err(OWN)),
    ("told", Err(OWN)),
    ("trouble", Err(OWN)),
];

const NEW: &str = "Something new can't be taken back. Put it in the trash instead.";
const SETTING: &str = "A setting can't be taken back. Set it to what it was instead.";
const OWN: &str = "This can't be taken back, because it wasn't a change to anything of yours.";
const UNKNOWN: &str = "This can't be taken back.";
const REMOVED: &str = "This can't be taken back, because what it was about was removed for good.";
const UNDONE: &str = "This was taken back already, so nothing changed.";
const CAME_ALONG: &str =
    "This only came with another change. Take that one back, and this goes with it.";

/// What `events` have for a row that was emptied from the trash.
pub(crate) const GONE: &str = r#"{"removed":true}"#;

/// The way back from an event of this kind, if the call that made it can be taken back.
fn way(kind: &str) -> Way {
    if let Some((of, _)) = changed_by(kind) {
        return Way::Edit(of);
    }
    match kind {
        "issue.relate" => Way::Untie,
        "issue.unrelate" => Way::Tie,
        "issue.team" => Way::Team,
        // The claim that a drag ended, and what its session did then. A label that was made
        // on the way stays, and a column that was numbered anew has the same order.
        "board.renumber" | "claim.end" | "label.create" | "session.end" => Way::None,
        _ => Way::Never,
    }
}

/// What can be done about the events of one call.
#[derive(Debug, Clone)]
pub(crate) struct Verdict {
    /// Each event and the way back from it, the first one first.
    pub ways: Vec<(i64, Way)>,
    /// All of it was taken back, and that still holds.
    pub undone: bool,
    refused: Option<&'static str>,
}

impl Verdict {
    /// Why this event can't be taken back. Nothing if it can.
    pub(crate) fn why_not(&self, event: i64) -> Option<&'static str> {
        let came_along = || {
            let its = |(id, way): &&(i64, Way)| *id == event && *way != Way::None;
            self.ways.iter().find(its).is_none().then_some(CAME_ALONG)
        };
        self.refused.or_else(came_along)
    }

    /// About all events that have this step.
    pub(crate) fn of(conn: &Connection, step: i64) -> Result<Verdict, CoreError> {
        // They were all made in one change, so they stand one after the other.
        let mut statement = conn.prepare(
            "SELECT id, kind, op, step IS ?1, before = ?2 FROM events WHERE id >= ?1 ORDER BY id",
        )?;
        let mut rows = statement.query((step, GONE))?;
        let mut ways = Vec::new();
        let mut refused = None;
        while let Some(row) = rows.next()? {
            if !row.get::<_, bool>(3)? {
                break;
            }
            let (kind, op): (String, Option<String>) = (row.get(1)?, row.get(2)?);
            let call = CALLS.iter().find(|(name, _)| op.as_deref() == Some(*name));
            let way = way(&kind);
            refused = refused.or(if row.get(4)? {
                Some(REMOVED)
            } else {
                match call {
                    None => Some(UNKNOWN),
                    Some((_, Err(why))) => Some(*why),
                    Some(_) if way == Way::Never => Some(UNKNOWN),
                    Some(_) => None,
                }
            });
            ways.push((row.get(0)?, way));
        }
        let undone = refused.is_none() && is_undone(conn, step)?;
        Ok(Verdict {
            ways,
            undone,
            refused: refused.or(undone.then_some(UNDONE)),
        })
    }
}

/// The step of an event. Nothing if there is no such event, and nothing in that if nobody
/// asked for it.
pub(crate) fn step_of(conn: &Connection, event: i64) -> Result<Option<Option<i64>>, CoreError> {
    let sql = "SELECT step FROM events WHERE id = ?1";
    Ok(conn.query_row(sql, [event], |r| r.get(0)).optional()?)
}

/// What can be done about an event, or why nothing can.
pub(crate) fn verdict_on(
    conn: &Connection,
    event: i64,
) -> Result<Result<Verdict, &'static str>, CoreError> {
    let step = step_of(conn, event)?.ok_or_else(|| {
        CoreError::NotFound(format!("There is no line number {event} in the history."))
    })?;
    let Some(step) = step else {
        return Ok(Err(OWN));
    };
    let verdict = Verdict::of(conn, step)?;
    Ok(match verdict.why_not(event) {
        Some(why) => Err(why),
        None => Ok(verdict),
    })
}

/// Whether a step was taken back, and nobody took that back since. The last one who did
/// either decides.
fn is_undone(conn: &Connection, step: i64) -> Result<bool, CoreError> {
    let mut statement = conn.prepare("SELECT max(step) FROM events WHERE undoes = ?1")?;
    let (mut at, mut undone) = (step, false);
    while let Some(by) = statement.query_row([at], |r| r.get::<_, Option<i64>>(0))? {
        at = by;
        undone = !undone;
    }
    Ok(undone)
}

#[cfg(test)]
#[path = "undo_rules_tests.rs"]
mod tests;
