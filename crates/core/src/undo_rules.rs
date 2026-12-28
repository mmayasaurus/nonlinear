//! What can be taken back, and what can't and why. The history goes by it when it shows
//! which lines can be, and so does whoever takes one back.
//!
//! It is a list of what can be. Whatever isn't in it can't, also what comes later and
//! nobody thought of.

use std::collections::HashSet;

use rusqlite::{Connection, OptionalExtension};

use crate::CoreError;
use crate::edit_rules::{Kind, changed_by};
use crate::issues::{find_issue, is_there, issue_name};
use crate::label_join::{is_of_a_join, wears};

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
    /// Something comes out of the trash.
    PutBack,
    /// Or goes there again.
    Trash,
    /// A verdict still waiting for the owner goes into the trash with its mark.
    Verdict,
    /// The owner is called again what they were called before.
    Called,
    /// The labels of something that had them changed when two labels were joined, or when
    /// that was taken back. As an edit, unless it is in the trash by now.
    Worn(Kind),
    /// Two labels that were joined are two again, or the other way round. All that changed
    /// goes back by its own events, and this only says so.
    Joined,
    /// Nothing has to be done: it only came with what is taken back.
    None,
    /// There is none.
    Never,
}

impl Way {
    fn is_of_the_trash(self) -> bool {
        matches!(self, Way::PutBack | Way::Trash)
    }
}

/// The calls whose changes can be taken back, and for all others why they can't.
const CALLS: &[(&str, Result<(), &str>)] = &[
    ("add_label", Ok(())),
    ("check", Ok(())),
    ("call_owner", Ok(())),
    ("join_labels", Ok(())),
    // Only by the owner who has just filed it, see `Verdict::filed`.
    ("create_issue", Ok(())),
    ("edit", Ok(())),
    ("move_to_team", Ok(())),
    ("place", Ok(())),
    ("put_back", Ok(())),
    ("relate", Ok(())),
    ("rename_crew", Ok(())),
    ("set_status", Ok(())),
    ("stuck", Ok(())),
    ("trash", Ok(())),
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
    (
        "saw_pulls",
        Err(
            "This can't be taken back, because it came from GitHub. Give the issue another status \
             instead.",
        ),
    ),
    // ---- What is new ----
    (
        "add_crew",
        Err("Somebody new can't be taken back. Retire them instead."),
    ),
    ("add_label_to_team", Err(NEW)),
    ("add_account", Err(ACCOUNT)),
    ("add_project", Err(NEW)),
    (
        "add_status",
        Err("A new status can't be taken back. Hide it instead."),
    ),
    ("add_team", Err(NEW)),
    ("attach", Err(NEW)),
    ("comment", Err(NEW)),
    ("learn", Err(NEW)),
    ("resolve", Err(NEW)),
    // ---- Chats with AI models ----
    ("chat_new", Err(NEW)),
    (
        "chat_say",
        Err(
            "What was said in a chat can't be taken back, because a model may have read it. \
             Put the chat in the trash if it should go.",
        ),
    ),
    (
        "chat_again",
        Err(
            "Asking again can't be taken back, because a model may have begun to answer. Stop \
             the answer if it shouldn't come.",
        ),
    ),
    ("chat_rename", Err(OF_A_CHAT)),
    ("chat_set_model", Err(OF_A_CHAT)),
    ("chat_tune", Err(OF_A_CHAT)),
    ("set_tuning_usual", Err(SETTING)),
    ("chat_said", Err(OWN)),
    ("chats_were_cut_off", Err(OWN)),
    // ---- What is gone ----
    (
        "empty_trash",
        Err("What was removed for good can't be taken back."),
    ),
    // ---- Settings ----
    ("count_tokens", Err(SETTING)),
    ("set_pref", Err(SETTING)),
    ("set_second_backup_folder", Err(SETTING)),
    // ---- What agents and Nonlinear do for themselves ----
    ("ask_for_handoffs", Err(OWN)),
    ("asked_from", Err(OWN)),
    ("backup.failed", Err(OWN)),
    ("backup.made", Err(OWN)),
    ("backup.told", Err(OWN)),
    ("cut_off", Err(OWN)),
    ("finish_emptying", Err(OWN)),
    ("forget_old_replies", Err(OWN)),
    ("note_hooks", Err(HOOKS)),
    ("note_watched", Err(OWN)),
    ("replace_keys", Err(OWN)),
    ("run_cleared", Err(OWN)),
    ("run_ended", Err(OWN)),
    ("run_heard", Err(OWN)),
    ("run_started", Err(OWN)),
    ("run_wrapped", Err(OWN)),
    ("session_run", Err(OWN)),
    ("sign_off", Err(OWN)),
    ("sign_on", Err(OWN)),
    ("system_notice", Err(OWN)),
    ("told", Err(OWN)),
    ("trouble", Err(OWN)),
];

const NEW: &str = "Something new can't be taken back. Put it in the trash instead.";
const ACCOUNT: &str = "A new account can't be taken back. It stays in the list, and its folder with it. Choose \
     another one for each agent that is on it.";
const HOOKS: &str = "This can't be taken back here, because it is in the settings of another program. Add or take \
     away the hooks on the page about the crew instead.";
const SETTING: &str = "A setting can't be taken back. Set it to what it was instead.";
const OF_A_CHAT: &str = "This can't be taken back, because the history keeps no word of a chat, and so \
                         not how it was called or set before. Set it to what it was instead.";
const OWN: &str = "This can't be taken back, because it wasn't a change to anything of yours.";
const UNKNOWN: &str = "This can't be taken back.";
const REMOVED: &str = "This can't be taken back, because what it was about was removed for good.";
const CHECKED: &str = "A check can't be taken back, because an agent went on from there. Give the issue \
             another status instead.";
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
        "owner.name" => Way::Called,
        "label.join" | "label.unjoin" => Way::Joined,
        // Taking back that an issue was filed puts it into the trash, as long as nothing has
        // happened to it. Nothing else is new in a way that the trash can take.
        "issue.create" => Way::Trash,
        "attachment.trash" | "brain.trash" | "chat.trash" | "comment.trash" | "crew.retire"
        | "issue.trash" | "label.trash" | "project.trash" | "team.trash" => Way::PutBack,
        "attachment.put_back"
        | "brain.put_back"
        | "chat.put_back"
        | "comment.put_back"
        | "crew.bring_back"
        | "issue.put_back"
        | "label.put_back"
        | "project.put_back"
        | "team.put_back" => Way::Trash,
        // The claim that a drag ended, and what its session did then. A label that was made
        // on the way stays, and a column that was numbered anew has the same order. A file
        // that a new issue was filed with goes where the issue goes. What the owner began to
        // write for an issue went with it to another team, and goes back with it: the move
        // itself does that.
        "attachment.add" | "board.renumber" | "claim.end" | "draft.set" | "label.create"
        | "session.end" => Way::None,
        _ => Way::Never,
    }
}

fn is_of_the_trash(ways: &[(i64, Way)]) -> bool {
    ways.iter().any(|(_, way)| way.is_of_the_trash())
}

/// What can be done about the events of one call.
#[derive(Debug, Clone)]
pub(crate) struct Verdict {
    /// Each event and the way back from it, the first one first.
    pub ways: Vec<(i64, Way)>,
    /// All of it was taken back, and that still holds.
    pub undone: bool,
    /// Something about somebody of the crew is among them.
    pub of_the_crew: bool,
    /// An issue was filed by this. The history offers no way back from that: the trash is
    /// for it, and shows first what goes along. Whoever has just filed it can still take it
    /// back, by the event that the filing answered.
    filed: bool,
    check_in_trash: Option<i64>,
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

    /// Whether the history offers to take this event back.
    pub(crate) fn is_offered(&self, event: i64) -> bool {
        !self.filed && self.check_in_trash.is_none() && self.why_not(event).is_none()
    }

    /// Whether something went into the trash or came back.
    pub(crate) fn is_of_the_trash(&self) -> bool {
        is_of_the_trash(&self.ways)
    }

    /// About all events that have this step.
    pub(crate) fn of(conn: &Connection, step: i64) -> Result<Verdict, CoreError> {
        // They were all made in one change, so they stand one after the other.
        let mut statement = conn.prepare(
            "SELECT id, kind, op, step IS ?1, before = ?2,
                 iif(json_valid(before), before -> 'with' IS NOT NULL, 0), issue_id,
                 actor = 'owner',
                 iif(kind = 'check.pass' AND json_valid(after), after ->> 'waits' IS 1, 0)
             FROM events WHERE id >= ?1 ORDER BY id",
        )?;
        let mut rows = statement.query((step, GONE))?;
        let mut ways = Vec::new();
        let mut check_in_trash = None;
        // Where the status of an issue changed, and which issues went into the trash or came
        // back by themselves.
        let (mut moved, mut binned) = (Vec::new(), HashSet::new());
        let (mut refused, mut of_the_crew, mut filed) = (None, false, false);
        // Of each event, whether it changed the labels of something.
        let (mut worn, mut joined) = (Vec::new(), false);
        while let Some(row) = rows.next()? {
            if !row.get::<_, bool>(3)? {
                break;
            }
            let (kind, op): (String, Option<String>) = (row.get(1)?, row.get(2)?);
            worn.push(wears(&kind));
            joined |= is_of_a_join(&kind);
            let call = CALLS.iter().find(|(name, _)| op.as_deref() == Some(*name));
            of_the_crew |= kind.starts_with("crew.");
            let along = row.get::<_, bool>(5)?;
            // A deciding verdict moved the issue on and still stands.
            let way = match (op.as_deref(), kind.as_str()) {
                (Some("undo"), "check.wait") => Way::Verdict,
                (Some("check"), "comment.add") => Way::None,
                (Some("check"), "check.pass") if row.get(8)? => Way::Verdict,
                _ if along => Way::None,
                _ => way(&kind),
            };
            refused = refused.or(if row.get(4)? {
                Some(REMOVED)
            } else {
                match call {
                    None => Some(UNKNOWN),
                    Some((_, Err(why))) => Some(*why),
                    Some(("check", _)) if way == Way::Never => Some(CHECKED),
                    Some(_) if way == Way::Never => Some(UNKNOWN),
                    Some(_) => None,
                }
            });
            let (id, issue): (i64, Option<i64>) = (row.get(0)?, row.get(6)?);
            // Undoing a check can leave only a change to its comment.
            let comment = op.as_deref() == Some("undo")
                && matches!(kind.as_str(), "comment.trash" | "comment.put_back");
            if (way == Way::Verdict || comment)
                && let Some(issue) = issue
                && !is_there(conn, issue)?
                && conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM events WHERE id = ?1 AND op = 'check')",
                    [original_step(conn, step)?],
                    |r| r.get::<_, bool>(0),
                )?
            {
                check_in_trash = Some(issue);
            }
            if kind == "issue.create" {
                filed = true;
                // What somebody else filed isn't the owner's to take back like this.
                if !row.get::<_, bool>(7)? {
                    refused = refused.or(Some(NEW));
                }
            }
            match kind.as_str() {
                "issue.status" => moved.push((id, issue)),
                "issue.trash" | "issue.put_back" if !along => {
                    binned.insert(issue);
                }
                _ => {}
            }
            ways.push((id, way));
        }
        // An issue that lost its claim to the trash gets its status back.
        if is_of_the_trash(&ways) {
            moved.retain(|(_, issue)| binned.contains(issue));
            for ((id, way), worn) in ways.iter_mut().zip(worn) {
                // Where two labels were joined, the one that went into the trash had nothing
                // on it any more. What had it goes back by itself.
                if let (true, Some(kind)) = (joined, worn) {
                    *way = Way::Worn(kind);
                } else if *way != Way::Joined
                    && !way.is_of_the_trash()
                    && !moved.iter().any(|(moved, _)| moved == id)
                {
                    *way = Way::None;
                }
            }
        }
        let undone = refused.is_none() && is_undone(conn, step)?;
        Ok(Verdict {
            ways,
            undone,
            of_the_crew,
            filed,
            check_in_trash,
            refused: refused.or(undone.then_some(UNDONE)),
        })
    }
}

/// The events after this one that can be taken back, for whoever has just made them in one
/// call. Whoever takes back one of them takes back all of them.
pub(crate) fn events_of_step(conn: &Connection, after: i64) -> Result<Vec<i64>, CoreError> {
    let sql = "SELECT min(id) FROM events WHERE id > ?1";
    let first: Option<i64> = conn.query_row(sql, [after], |r| r.get(0))?;
    let Some(first) = first else {
        return Ok(Vec::new());
    };
    let made = Verdict::of(conn, first)?.ways;
    let made = made.into_iter().filter(|(_, way)| *way != Way::None);
    Ok(made.map(|(id, _)| id).collect())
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
    if verdict.refused.is_none()
        && let Some(issue) = verdict.check_in_trash
    {
        find_issue(conn, &issue_name(conn, issue)?)?;
    }
    Ok(match verdict.why_not(event) {
        Some(why) => Err(why),
        None => Ok(verdict),
    })
}

/// Whether a step was taken back, and nobody took that back since. The last one who did
/// either decides. A step is only ever taken back by a later one, so this comes to an end
/// whatever a damaged database says.
fn is_undone(conn: &Connection, step: i64) -> Result<bool, CoreError> {
    let mut statement =
        conn.prepare("SELECT max(step) FROM events WHERE undoes = ?1 AND step > ?1")?;
    let (mut at, mut undone) = (step, false);
    while let Some(by) = statement.query_row([at], |r| r.get::<_, Option<i64>>(0))? {
        at = by;
        undone = !undone;
    }
    Ok(undone)
}

/// Follow an undo back to the decision it belongs to. UNION stops even on a loop.
pub(crate) fn original_step(conn: &Connection, event: i64) -> Result<Option<i64>, CoreError> {
    let sql = "WITH RECURSIVE up(step, undoes) AS (
                   SELECT step, undoes FROM events WHERE id = ?1
                   UNION SELECT it.step, it.undoes FROM up
                   JOIN events it ON it.id = up.undoes)
               SELECT min(step) FROM up";
    Ok(conn.prepare_cached(sql)?.query_row([event], |r| r.get(0))?)
}

/// Whether the decision that a step is about held right after the step `at`. The step can have
/// made it, taken it back or done it again: all of those are about the same decision, and the
/// last one of them says whether it holds. One that was made later didn't hold then.
///
/// `is_undone` can't say that. It only knows what came of one step, and somebody can take back
/// a decision by its own line although another step has done it again.
pub(crate) fn held_after(conn: &Connection, step: i64, at: i64) -> Result<bool, CoreError> {
    let Some(first) = original_step(conn, step)? else {
        return Ok(false);
    };
    Ok(last_about(conn, first, at)?.is_some_and(|(_, holds)| holds))
}

// The list and a single undo follow the same chain, starting at different steps.
macro_rules! about_it {
    ($first:literal) => {
        concat!(
            "WITH RECURSIVE about_it(step, holds) AS (
                   SELECT ",
            $first,
            ", 1
                   UNION SELECT it.step, NOT holds FROM about_it
                   JOIN events it ON it.undoes = about_it.step) "
        )
    };
}
pub(crate) use about_it;

/// The last step about a decision and whether it left that decision in force.
pub(crate) fn last_about(
    conn: &Connection,
    first: i64,
    at: i64,
) -> Result<Option<(i64, bool)>, CoreError> {
    let sql = concat!(
        about_it!("?1"),
        "SELECT step, holds FROM about_it WHERE step <= ?2 ORDER BY step DESC LIMIT 1"
    );
    let mut statement = conn.prepare_cached(sql)?;
    Ok(statement
        .query_row([first, at], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?)
}

#[cfg(test)]
#[path = "undo_rules_tests.rs"]
mod tests;
