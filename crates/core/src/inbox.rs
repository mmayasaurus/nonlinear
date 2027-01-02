//! What the owner is told: what waits for them, and what happened while they were away.
//!
//! A line is written in the same change as what it is about, and it is about an event.
//! It keeps no words: who did it and what was said are read from that event and from the
//! comment that it names, each time. So a line never says more than they do. What is in
//! the trash has no line that anybody is given, and what is removed from there takes its
//! lines along.
//!
//! What the owner does themselves makes no line. They know.
//!
//! Each line says whose it is. Today all are the owner's. Whatever gives, counts or marks
//! lines goes by that.
//!
//! How many things wait is worked out here and nowhere else, from what waits and not
//! from the lines: a question that is open, a notice of Nonlinear itself, and an issue
//! that only the owner can accept. Those never stand in the Inbox too.

use std::collections::BTreeSet;

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde_json::{Value, json};

use crate::asks::for_the_owner;
use crate::claims::{NEEDS_CHECK, quiet_before};
use crate::issues::{WAITING_PASS, level_of};
use crate::sizes::{at_once, changed_at_once};
use crate::snooze::IN_SIGHT;
use crate::store::newest_event;
use crate::teams::open_condition;
use crate::undo_rules::{held_after, step_of};
use crate::views::{issue_view, owner_accepts, shown};
use crate::{
    Actor, CoreError, Ctx, InboxFilter, InboxKind, InboxLine, InboxPage, Ms, Numbers, ReadLines,
    Store, Tx, Waiting, WorthNotice,
};

/// The same thing about the same issue within this long is one line, with a count, as
/// long as the owner hasn't read that line and what it says still waits.
pub(crate) const ONE_LINE: Ms = 10 * 60_000;

/// How much of a text a line gives, in characters. The whole of it is on the issue.
const START: usize = 2000;

/// What a line is about, besides its event.
#[derive(Debug, Clone, Copy, Default)]
pub(crate) struct About {
    issue: Option<i64>,
    daily: bool,
    project: Option<i64>,
    view: Option<i64>,
    ask: Option<i64>,
    comment: Option<i64>,
}

impl About {
    pub(crate) fn daily(mut self, daily: bool) -> Self {
        self.daily = daily;
        self
    }

    pub(crate) fn project(mut self, id: i64) -> Self {
        self.project = Some(id);
        self
    }

    pub(crate) fn view(mut self, id: i64) -> Self {
        self.view = Some(id);
        self
    }

    pub(crate) fn issue(issue: i64) -> About {
        About {
            issue: Some(issue),
            ..About::default()
        }
    }

    /// One of Nonlinear's own notices, which is about no issue.
    pub(crate) fn notice(ask: i64) -> About {
        About {
            ask: Some(ask),
            ..About::default()
        }
    }

    pub(crate) fn ask(mut self, ask: i64) -> About {
        self.ask = Some(ask);
        self
    }

    /// The comment that says what was done or found.
    pub(crate) fn comment(mut self, comment: Option<i64>) -> About {
        self.comment = comment;
        self
    }
}

// ---- Writing ----

/// Writes a line about the newest event, which has to be one of this change. Nothing for
/// what the owner did themselves.
pub(crate) fn tell(tx: &Tx, kind: InboxKind, about: About) -> Result<(), CoreError> {
    if tx.ctx.actor == Actor::Owner {
        return Ok(());
    }
    tell_of(tx, kind, about, newest_event(tx.conn)?)
}

/// The same, whoever's request set it off: for what Nonlinear says itself.
pub(crate) fn tell_anyway(tx: &Tx, kind: InboxKind, about: About) -> Result<(), CoreError> {
    tell_of(tx, kind, about, newest_event(tx.conn)?)
}

/// The same about an event that isn't the newest any more.
pub(crate) fn tell_about(
    tx: &Tx,
    kind: InboxKind,
    about: About,
    event: i64,
) -> Result<(), CoreError> {
    if tx.ctx.actor == Actor::Owner {
        return Ok(());
    }
    tell_of(tx, kind, about, event)
}

fn tell_of(tx: &Tx, kind: InboxKind, about: About, event: i64) -> Result<(), CoreError> {
    let Some(reason) =
        crate::bells::delivery(tx.conn, kind, about.issue, about.project, about.view)?
    else {
        return Ok(());
    };
    record(tx, kind, about, event, reason)
}

// One notification for the pull itself, even if several bells asked for it.
// Keep no primary issue. The reader resolves all live links at read time.
pub(crate) fn tell_pull(
    tx: &Tx,
    kind: InboxKind,
    issues: &[i64],
    pull: i64,
    number: u32,
) -> Result<(), CoreError> {
    let mut deliver = false;
    let mut chosen = false;
    for &issue in issues {
        if let Some(reason) = crate::bells::delivery(tx.conn, kind, Some(issue), None, None)? {
            deliver = true;
            chosen |= reason.issue.is_some() || reason.project.is_some();
        }
    }
    if deliver {
        tx.event(
            "pull.alert",
            None,
            Value::Null,
            json!({"pull":pull,"number":number,"kind":kind,"chosen":chosen}),
        )?;
        record(
            tx,
            kind,
            About::default(),
            newest_event(tx.conn)?,
            crate::bells::Reason::default(),
        )?;
    }
    Ok(())
}

fn record(
    tx: &Tx,
    kind: InboxKind,
    about: About,
    event: i64,
    reason: crate::bells::Reason,
) -> Result<(), CoreError> {
    let About {
        issue,
        ask,
        comment,
        daily,
        ..
    } = about;
    // Check the issue's bell before grouping ordinary findings for the day.
    let issue = issue.filter(|_| !daily || reason.issue.is_some() || reason.project.is_some());
    if tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM inbox WHERE whose='owner' AND event_id=?1 AND issue_id IS ?2 AND kind=?3)",
        params![event, issue, kind.name()],
        |r| r.get::<_, bool>(0),
    )? {
        return Ok(());
    }
    // It happened again, and the line that says so is still young. One that the owner has
    // read, or whose wait is over, takes nothing new in: what happens after that is
    // something new, with a line and a notice of its own. Neither does one that begins
    // later than now, which there is after a clock was set back: its time would go backward.
    // A line has room for only one pull request number and one comment.
    let after = if kind == InboxKind::Triage && issue.is_none() {
        crate::days::last_days(1, tx.now, &jiff::tz::TimeZone::system())
            .unwrap_or(tx.now)
            .saturating_sub(1)
    } else {
        tx.now - ONE_LINE
    };
    let same = if kind == InboxKind::PageSuggested {
        suggestion_line(tx, event)?
    } else if matches!(kind, InboxKind::PullComments | InboxKind::PullFailed) {
        pull_line(tx, kind, event, after)?
    } else {
        tx.conn.query_row(
            "SELECT id FROM inbox
             WHERE whose = 'owner' AND kind NOT IN ('pull_comments','pull_failed','pull_merged','named_you','went_in_circles','automation','update_drafted','page_note','canvas_note','activity','in_view','opinions_ended') AND comment_id IS ?6
               AND bell_issue IS ?7 AND bell_project IS ?8 AND bell_view IS ?9
               AND issue_id IS ?1 AND ask_id IS ?2 AND kind = ?3 AND count > 0 AND first_at > ?4
               AND read_at IS NULL AND done_at IS NULL AND first_at <= ?5
             ORDER BY id DESC LIMIT 1",
            params![issue, ask, kind.name(), after, tx.now, comment, reason.issue, reason.project, reason.view],
            |r| r.get(0),
        )
        .optional()?
    };
    if let Some(line) = same {
        tx.conn.execute(
            "UPDATE inbox SET at = ?1, event_id = ?2, events = json_insert(events, '$[#]', ?2),
                 count = count + 1
             WHERE id = ?3",
            params![tx.now, event, line],
        )?;
        return Ok(());
    }
    tx.conn.execute(
        "INSERT INTO inbox(whose, at, first_at, kind, issue_id, ask_id, comment_id, event_id,
             events, bell_issue, bell_project, bell_view)
         VALUES('owner', ?1, ?1, ?2, ?3, ?4, ?5, ?6, json_array(?6), ?7, ?8, ?9)",
        params![
            tx.now,
            kind.name(),
            issue,
            ask,
            comment,
            event,
            reason.issue,
            reason.project,
            reason.view
        ],
    )?;
    Ok(())
}

/// The young line about the same pull request, which its event names. Comments of one review
/// come in over several looks, and so do the failures of one push.
fn pull_line(tx: &Tx, kind: InboxKind, event: i64, after: Ms) -> Result<Option<i64>, CoreError> {
    Ok(tx
        .conn
        .query_row(
            "SELECT l.id FROM inbox l JOIN events had ON had.id = l.event_id
             JOIN events new ON new.id = ?1
             WHERE l.whose = 'owner' AND l.kind = ?2 AND l.count > 0
               AND l.first_at > ?3 AND l.first_at <= ?4
               AND l.read_at IS NULL AND l.done_at IS NULL
               AND had.after ->> 'pull' = new.after ->> 'pull'
             ORDER BY l.id DESC LIMIT 1",
            params![event, kind.name(), after, tx.now],
            |r| r.get(0),
        )
        .optional()?)
}

/// One line for each page and author, however long ago it began. Once read, it gives way
/// to a new line so the Mac hears of it even if it missed the read in between.
fn suggestion_line(tx: &Tx, event: i64) -> Result<Option<i64>, CoreError> {
    let line: Option<(i64, bool)> = tx
        .conn
        .query_row(
            "SELECT l.id, l.read_at IS NOT NULL FROM inbox l JOIN events had ON had.id = l.event_id
             JOIN events new ON new.id = ?1
             WHERE l.whose = 'owner' AND l.kind = 'page_suggested' AND l.count > 0
               AND had.actor = new.actor AND had.after ->> 'page' = new.after ->> 'page'",
            [event],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    match line {
        Some((id, true)) => {
            tx.conn
                .execute("UPDATE inbox SET count = 0 WHERE id = ?1", [id])?;
            Ok(None)
        }
        Some((id, false)) => Ok(Some(id)),
        None => Ok(None),
    }
}

/// A question doesn't wait any more: it was answered, or an answer was passed on, or
/// Nonlinear closed its own notice.
pub(crate) fn question_is_over(tx: &Tx, ask: i64) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE inbox SET done_at = ?1, done_step = ?3 WHERE ask_id = ?2 AND done_at IS NULL",
        params![tx.now, ask, this_step(tx)],
    )?;
    Ok(())
}

/// The step of this change, which a line keeps if the change ends its wait: if the owner
/// takes that step back, the wait is as it was before. Nothing for the housekeeping, which
/// nobody can take back.
fn this_step(tx: &Tx) -> Option<i64> {
    tx.call.as_ref().map(|call| call.step)
}

/// A question waits again, because the owner never said what an agent passed on.
pub(crate) fn question_waits_again(tx: &Tx, ask: i64) -> Result<(), CoreError> {
    question_is_over(tx, ask)?;
    tx.conn.execute(
        "UPDATE inbox SET done_at = NULL, done_step = NULL WHERE ask_id = ?1 AND kind = 'asked'",
        [ask],
    )?;
    Ok(())
}

/// An issue doesn't wait for a check any more.
pub(crate) fn check_is_over(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE inbox SET done_at = ?1, done_step = ?3
         WHERE issue_id = ?2 AND kind = 'needs_your_check' AND done_at IS NULL",
        params![tx.now, issue, this_step(tx)],
    )?;
    Ok(())
}

/// A rule can change who checks work that is already waiting.
pub(crate) fn rules_changed(
    tx: &Tx,
    team: Option<i64>,
    issue: Option<i64>,
) -> Result<(), CoreError> {
    let mut statement = tx.conn.prepare(
        "SELECT DISTINCT i.id FROM issues i JOIN inbox b ON b.issue_id = i.id
         WHERE (i.team_id = ?1 OR i.id = ?2) AND b.kind = 'needs_your_check' AND b.done_at IS NULL",
    )?;
    let open = statement
        .query_map(params![team, issue], |r| r.get(0))?
        .collect::<Result<Vec<_>, _>>()?;
    for id in open {
        let level = crate::issues::proof_level(tx.conn, id)?;
        if !crate::proof::only_the_owner_checks(tx, id, &level)? {
            check_is_over(tx, id)?;
        }
    }
    Ok(())
}

/// A batch can move an issue or change the kind of a status. Only a wait
/// that an import ended can come back with a later batch.
pub(crate) fn checks_after_import(
    tx: &Tx,
    issues: &BTreeSet<i64>,
    teams: &BTreeSet<i64>,
) -> Result<(), CoreError> {
    let mut statement = tx.conn.prepare(
        "SELECT id, issue_id, done_at IS NULL FROM inbox b
         WHERE kind = 'needs_your_check' AND count > 0
           AND issue_id IN (SELECT value FROM json_each(?1) UNION ALL
               SELECT id FROM issues WHERE team_id IN (SELECT value FROM json_each(?2)))
           AND (done_at IS NULL OR EXISTS(
               SELECT 1 FROM events WHERE id = b.done_step AND op = 'import'))
           AND NOT EXISTS (SELECT 1 FROM inbox newer WHERE newer.issue_id = b.issue_id
               AND newer.whose = b.whose AND newer.kind = b.kind AND newer.id > b.id AND newer.count > 0)",
    )?;
    let changed = [
        serde_json::to_string(issues)?,
        serde_json::to_string(teams)?,
    ];
    let lines = statement
        .query_map(changed, |r| {
            Ok((r.get::<_, i64>(0)?, r.get(1)?, r.get::<_, bool>(2)?))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    if lines.is_empty() {
        return Ok(());
    }
    let checks = to_check(tx.conn, false)?;
    for (line, issue, open) in lines {
        let waits = checks.binary_search(&issue).is_ok();
        if open && !waits {
            check_is_over(tx, issue)?;
        } else if !open && waits {
            tx.conn.execute(
                "UPDATE inbox SET done_at = NULL, done_step = NULL WHERE id = ?1",
                [line],
            )?;
        }
    }
    Ok(())
}

/// The comment that this change has added to an issue last, if it has added one: what
/// an agent says that it did, or what a check found.
pub(crate) fn said_in_this_change(tx: &Tx, issue: i64) -> Result<Option<i64>, CoreError> {
    let Some(call) = tx.call else {
        return Ok(None);
    };
    let sql = "SELECT max(after ->> 'comment') FROM events
               WHERE id >= ?1 AND issue_id = ?2 AND kind = 'comment.add'";
    Ok(tx.conn.query_row(sql, [call.step, issue], |r| r.get(0))?)
}

// ---- Taking back ----

/// Whether what a step did isn't so any more. A step can be taken back by its own line and by
/// the line of any later one about the same decision, so this asks about the decision: does it
/// hold now as it did right after the step?
fn is_taken_back(conn: &Connection, step: i64) -> Result<bool, CoreError> {
    Ok(held_after(conn, step, step)? != held_after(conn, step, i64::MAX)?)
}

/// Counts the lines anew that are about something of this step, or of a step that it took
/// back, and so on down to what somebody did first. A line about what was taken back
/// isn't shown, and comes back when that is done again. A wait that one of these steps
/// ended is open again while that step is taken back.
pub(crate) fn count_anew(tx: &Tx, step: i64, checks_before: &[i64]) -> Result<(), CoreError> {
    let (mut events, mut issues) = (BTreeSet::new(), BTreeSet::new());
    let mut next = vec![step];
    let mut seen = BTreeSet::new();
    while let Some(step) = next.pop() {
        if !seen.insert(step) {
            continue;
        }
        // What one call did stands one after the other.
        let mut statement = tx.conn.prepare(
            "SELECT id, step IS ?1, issue_id, undoes FROM events WHERE id >= ?1 ORDER BY id",
        )?;
        let mut rows = statement.query([step])?;
        while let Some(row) = rows.next()? {
            if !row.get::<_, bool>(1)? {
                break;
            }
            events.insert(row.get::<_, i64>(0)?);
            issues.extend(row.get::<_, Option<i64>>(2)?);
            next.extend(row.get::<_, Option<i64>>(3)?);
        }
    }
    let mut statement = tx.conn.prepare(
        // Undo leaves a stopped automation off. Its alert still matters.
        "SELECT id, events, kind='automation' FROM inbox
         WHERE (issue_id IN (SELECT value FROM json_each(?1)) OR kind='in_view')
         AND NOT (kind='automation' AND (SELECT kind FROM events WHERE id=event_id)='automation.stop')",
    )?;
    let lines: Vec<(i64, String, bool)> = statement
        .query_map([serde_json::to_string(&issues)?], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })?
        .collect::<Result<_, _>>()?;
    for (line, about, automation) in lines {
        let about: Vec<i64> = serde_json::from_str(&about)?;
        if !about.iter().any(|event| events.contains(event)) {
            continue;
        }
        let mut holds = Vec::new();
        for event in about {
            let taken_back = match step_of(tx.conn, event)?.flatten() {
                Some(step) => is_taken_back(tx.conn, step)?,
                // Nobody asked for it, so nobody can take it back.
                None => false,
            };
            if taken_back || (automation && crate::undo_rules::run_taken_back(tx.conn, event)?) {
                continue;
            }
            holds.push(event);
        }
        let count = i64::try_from(holds.len()).unwrap_or(i64::MAX);
        match holds.last() {
            Some(newest) => tx.conn.execute(
                "UPDATE inbox SET count = ?1, event_id = iif(kind='in_view',event_id,?2),
                     at = iif(kind='in_view',at,(SELECT at FROM events WHERE id = ?2))
                 WHERE id = ?3",
                params![count, newest, line],
            )?,
            None => tx
                .conn
                .execute("UPDATE inbox SET count = 0 WHERE id = ?1", [line])?,
        };
    }
    // What is done again ends the wait by itself, like the first time.
    for step in seen {
        if !is_taken_back(tx.conn, step)? {
            continue;
        }
        // Not if the same thing waits in a newer line already: that one is the wait of
        // today, and the old one stays what it was.
        tx.conn.execute(
            "UPDATE inbox SET done_at = NULL, done_step = NULL
             WHERE done_step = ?1 AND kind <> 'needs_your_check'
               AND NOT EXISTS(
                 SELECT 1 FROM inbox newer
                 WHERE newer.whose = inbox.whose
                   AND newer.issue_id IS inbox.issue_id AND newer.ask_id IS inbox.ask_id
                   AND newer.kind = inbox.kind AND newer.id > inbox.id AND newer.count > 0
                   AND newer.done_at IS NULL)",
            [step],
        )?;
    }
    // A check can be hidden by the trash or a claim when its rule is taken back, and a wait
    // can be closed by a redo or by several overlapping changes undone in any order.
    let checks = to_check(tx.conn, false)?;
    if !checks.is_empty() {
        let mut statement = tx.conn.prepare(
            "SELECT b.id, b.issue_id, b.done_step
             FROM inbox b
             WHERE b.kind = 'needs_your_check' AND b.count > 0 AND b.done_at IS NOT NULL
               AND b.issue_id IN (SELECT value FROM json_each(?1))
               AND NOT EXISTS(
                 SELECT 1 FROM inbox newer
                 WHERE newer.whose = b.whose AND newer.issue_id = b.issue_id
                   AND newer.kind = 'needs_your_check' AND newer.id > b.id AND newer.count > 0)",
        )?;
        let closed: Vec<(i64, i64, Option<i64>)> = statement
            .query_map([serde_json::to_string(&checks)?], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })?
            .collect::<Result<_, _>>()?;
        for (line, issue, done_step) in closed {
            let Some(done_step) = done_step else {
                continue;
            };
            let came_back = checks_before.binary_search(&issue).is_err()
                && can_undo_ending(tx.conn, done_step, issue)?;
            if is_taken_back(tx.conn, done_step)? || came_back {
                tx.conn.execute(
                    "UPDATE inbox SET done_at = NULL, done_step = NULL WHERE id = ?1",
                    [line],
                )?;
            }
        }
    }
    // An issue waits for one check, however many of its lines are open again: the newest one
    // is the wait of today. If this step is taken back, the older one opens again.
    tx.conn.execute(
        "UPDATE inbox SET done_at = ?1, done_step = ?2
         WHERE kind = 'needs_your_check' AND done_at IS NULL AND count > 0
           AND EXISTS(
             SELECT 1 FROM inbox newer
             WHERE newer.whose = inbox.whose AND newer.issue_id = inbox.issue_id
               AND newer.kind = inbox.kind AND newer.id > inbox.id AND newer.count > 0
               AND newer.done_at IS NULL)",
        params![tx.now, this_step(tx)],
    )?;
    Ok(())
}

/// Whether the step that ended a check's wait was one the owner can take back (not a verdict,
/// an import, or a merged pull request).
fn can_undo_ending(conn: &Connection, step: i64, issue: i64) -> Result<bool, CoreError> {
    Ok(conn
        .query_row(
            "SELECT op IN ('edit', 'move_to_team', 'place', 'set_status', 'undo', 'undo_since')
                    OR (op='take_offer' AND kind='issue.status')
                    OR EXISTS (SELECT 1 FROM events WHERE issue_id=?2 AND step=?1
                               AND op='automation_run' AND kind IN ('issue.status','issue.team'))
             FROM events WHERE id = ?1",
            [step, issue],
            |r| r.get(0),
        )
        .optional()?
        .unwrap_or(false))
}

// Unlike a whole undo, taking back just one run doesn't undo the step
// that filed the issue. Each automation notification has its own line.
pub(crate) fn take_back_notifications(tx: &Tx, events: &[i64]) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE inbox SET count=0 WHERE whose='owner' AND kind='automation'
         AND event_id IN (SELECT value FROM json_each(?1))",
        [serde_json::to_string(events)?],
    )?;
    Ok(())
}

// ---- Reading ----

/// The kinds that this filter lets through, as what a query says after the name of the
/// column. It names those that stay out, so one that this version doesn't know is let
/// through, and is in every list, number and mark.
fn kinds_of(filter: InboxFilter) -> String {
    let suggested = InboxKind::PageSuggested;
    let out = InboxKind::ALL.into_iter().filter(|kind| match filter {
        InboxFilter::Happened => kind.waits() || *kind == suggested,
        InboxFilter::Everything | InboxFilter::Suggested => false,
    });
    if filter == InboxFilter::Suggested {
        return format!("= '{}'", suggested.name());
    }
    format!("NOT IN ({})", list_of(out))
}

/// What is counted as unread, and what "Mark all as read" is about: all lists of the Inbox.
fn not_waiting() -> String {
    let waits = list_of(InboxKind::ALL.into_iter().filter(|kind| kind.waits()));
    format!("NOT IN ({waits})")
}

/// Kinds as a list for a query.
fn list_of(kinds: impl Iterator<Item = InboxKind>) -> String {
    let names: Vec<String> = kinds.map(|kind| format!("'{}'", kind.name())).collect();
    names.join(", ")
}

// An unavailable room stays unread until it comes back. Each room notice
// has its own event, even when several arrive at the same time.
fn hidden_notices() -> String {
    format!(
        "SELECT n.event_id FROM rooms r
    LEFT JOIN projects p ON p.id=r.project_id LEFT JOIN teams t ON t.id=p.team_id
    LEFT JOIN crew a ON a.id=r.crew_a LEFT JOIN crew b ON b.id=r.crew_b
    CROSS JOIN room_names n ON n.room_id=r.id
    WHERE p.trashed_at IS NOT NULL OR t.trashed_at IS NOT NULL
       OR a.trashed_at IS NOT NULL OR b.trashed_at IS NOT NULL
    UNION SELECT n.event_id FROM room_names n JOIN messages m ON m.id=n.message_id
        WHERE m.trashed_at IS NOT NULL
    UNION SELECT n.event_id FROM room_names n JOIN comments c ON c.id=n.comment_id
        WHERE c.trashed_at IS NOT NULL
    UNION SELECT l.event_id FROM inbox l JOIN events e ON e.id=l.event_id
        WHERE l.kind IN ('pull_comments','pull_failed') AND NOT EXISTS (
            SELECT 1 FROM issue_pulls ip JOIN issues i ON i.id=ip.issue_id
            JOIN teams t ON t.id=i.team_id WHERE ip.pull_id=e.after ->> 'pull' AND ip.kind<>'not'
            AND i.trashed_at IS NULL AND t.trashed_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM snoozed z WHERE z.whose=l.whose AND z.issue_id=i.id AND z.woke_at IS NULL))
    UNION SELECT l.event_id FROM inbox l JOIN events e ON e.id=l.event_id
        JOIN automations a ON a.id=e.after ->> 'automation' JOIN teams t ON t.id=a.team_id
        WHERE l.kind='automation' AND (a.trashed_at IS NOT NULL OR t.trashed_at IS NOT NULL)
    UNION SELECT l.event_id FROM inbox l JOIN events e ON e.id=l.event_id
        JOIN teams t ON t.id=e.after ->> 'team'
        WHERE EXISTS(SELECT 1 FROM teams WHERE trashed_at IS NOT NULL)
          AND e.kind='cycle.end' AND t.trashed_at IS NOT NULL
    UNION SELECT l.event_id FROM inbox l JOIN events e ON e.id=l.event_id
        JOIN projects p ON p.id=e.after ->> 'project' JOIN teams t ON t.id=p.team_id
        WHERE (EXISTS(SELECT 1 FROM teams WHERE trashed_at IS NOT NULL)
               OR EXISTS(SELECT 1 FROM projects WHERE trashed_at IS NOT NULL))
          AND l.kind='update_drafted' AND (p.trashed_at IS NOT NULL OR t.trashed_at IS NOT NULL)
    UNION SELECT l.event_id FROM inbox l JOIN saved_views v ON v.id=l.bell_view
        LEFT JOIN projects p ON p.id=v.project_id LEFT JOIN teams t ON t.id=coalesce(p.team_id,v.team_id)
        WHERE l.kind='in_view' AND (v.trashed_at IS NOT NULL OR p.trashed_at IS NOT NULL OR t.trashed_at IS NOT NULL)
    UNION SELECT l.event_id FROM inbox l JOIN projects p ON p.id=l.bell_project JOIN teams t ON t.id=p.team_id
        WHERE l.issue_id IS NULL AND (p.trashed_at IS NOT NULL OR t.trashed_at IS NOT NULL)
    UNION SELECT l.event_id FROM inbox l JOIN events e ON e.id=l.event_id
        LEFT JOIN notes n ON n.id=e.after ->> 'note'
        WHERE l.kind='page_note' AND (n.id IS NULL OR n.trashed_at IS NOT NULL
            OR n.pin_ref NOT IN ({live} SELECT id FROM live_pages))
    UNION SELECT l.event_id FROM inbox l JOIN events e ON e.id=l.event_id
        LEFT JOIN notes n ON n.id=e.after ->> 'note'
        WHERE l.kind='canvas_note' AND (n.id IS NULL OR n.trashed_at IS NOT NULL
            OR n.pin_ref NOT IN (SELECT c.id {canvases}))
    UNION SELECT l.event_id FROM inbox l JOIN events e ON e.id=l.event_id
        WHERE l.kind='page_suggested' AND (e.after ->> 'page' NOT IN ({live} SELECT id FROM live_pages)
            OR NOT EXISTS(SELECT 1 FROM notes WHERE {suggestion} AND pin_ref=e.after ->> 'page'
                AND author=e.actor AND state='open' AND trashed_at IS NULL))",
        live = crate::pages::LIVE,
        canvases = crate::canvas::PARENT,
        suggestion = crate::pages::IS_SUGGESTION,
    )
}

/// What one of the owner's lines needs of what it is about. Nothing of an issue or a team in
/// the trash. Read in line order so the event index doesn't make SQLite sort the whole
/// Inbox for the first page.
const LINES: &str = "
    SELECT l.id, l.at, l.kind, t.prefix || '-' || i.number, l.ask_id, l.count, l.read_at,
        l.done_at, e.actor,
        iif(l.kind = 'needs_somebody' AND json_valid(e.before), e.before ->> 'crew', NULL),
        CASE WHEN json_valid(e.after) THEN CASE
           WHEN l.kind IN ('stuck', 'needs_somebody', 'woke', 'reaction', 'automation') THEN e.after ->> 'reason'
           WHEN l.kind='pull_merged' THEN e.after ->> 'what' END END,
        iif(l.kind = 'needs_somebody' AND json_valid(e.after), e.after ->> 'words', NULL),
        substr(c.body, 1, ?1), coalesce(c.outside, 0),
        substr(a.question, 1, ?1),
        iif(l.kind = 'reported' AND e.kind = 'ask.report' AND json_valid(e.after),
            substr(e.after ->> 'answer', 1, ?1), NULL),
        i.title, coalesce(i.outside, 0),
        iif(l.kind IN ('pull_merged','pull_comments','pull_failed') AND json_valid(e.after), e.after ->> 'number', NULL),
        l.kind = 'finished' AND e.op IS 'check',
        room.id, room.project_id, room.crew_a, room.crew_b,
        iif(l.kind = 'update_drafted' AND json_valid(e.after), e.after ->> 'project', NULL),
        iif(l.kind = 'update_drafted' AND json_valid(e.after), substr(e.after ->> 'text', 1, ?1), NULL),
        CASE WHEN l.bell_issue IS NOT NULL THEN 'On ' || t.prefix || '-' || i.number
             WHEN l.bell_project IS NOT NULL THEN 'In ' || (SELECT p.name FROM projects p JOIN teams t ON t.id=p.team_id
                 WHERE p.id=l.bell_project AND p.trashed_at IS NULL AND t.trashed_at IS NULL)
             WHEN l.bell_view IS NOT NULL THEN
                 iif(l.kind='in_view','Added to “','Completed in “') || (SELECT v.name FROM saved_views v
                     LEFT JOIN projects p ON p.id=v.project_id LEFT JOIN teams t ON t.id=coalesce(p.team_id,v.team_id)
                     WHERE v.id=l.bell_view AND v.trashed_at IS NULL AND p.trashed_at IS NULL AND t.trashed_at IS NULL) || '”'
        END, e.kind, iif(l.kind='in_view', l.bell_view, NULL),
        l.bell_issue IS NOT NULL OR l.bell_project IS NOT NULL OR l.bell_view IS NOT NULL
            OR iif(e.kind='pull.alert', e.after ->> 'chosen', 0) AS chosen,
        p.id,p.project_id,p.name,n.id,substr(coalesce(reply.body,n.body),1,?1),
        n.pin ->> '$.suggestion' IS NOT NULL,
        iif(l.kind IN ('pull_comments','pull_failed') AND json_valid(e.after), e.after ->> 'pull', NULL),
        iif(l.kind = 'update_drafted' AND e.kind = 'update.edit' AND json_valid(e.after), e.after ->> 'update', NULL)
    FROM inbox l NOT INDEXED
    LEFT JOIN issues i ON i.id = l.issue_id
    LEFT JOIN teams t ON t.id = i.team_id
    LEFT JOIN events e ON e.id = l.event_id
    LEFT JOIN notes n ON n.id=iif(l.kind='page_note',e.after ->> 'note',NULL)
    LEFT JOIN pages p ON p.id=n.pin_ref
    LEFT JOIN note_replies reply ON reply.id=iif(l.kind='page_note',e.after ->> 'reply',NULL)
    LEFT JOIN rooms room ON room.id = iif(e.kind = 'room.say' AND json_valid(e.after), e.after ->> 'room', NULL)
    LEFT JOIN comments c ON c.id = l.comment_id AND c.trashed_at IS NULL
    LEFT JOIN asks a ON a.id = l.ask_id
    WHERE l.whose = 'owner' AND NOT EXISTS(SELECT 1 FROM snoozed z WHERE z.whose='owner' AND z.issue_id=i.id AND z.woke_at IS NULL) AND l.count > 0 AND i.trashed_at IS NULL AND t.trashed_at IS NULL";

/// A line, and the title of its issue with whether somebody outside wrote that.
fn line(conn: &Connection, r: &Row) -> Result<(InboxLine, Option<String>, bool), CoreError> {
    let name: String = r.get(2)?;
    let kind = InboxKind::named(&name);
    let actor: Option<String> = r.get(8)?;
    let by = match kind {
        // Nonlinear asks about a folder, and the name in there is what it asks about.
        InboxKind::FromNonlinear | InboxKind::NewFolder | InboxKind::Triage => None,
        // Whoever ended the claim, it was theirs.
        InboxKind::NeedsSomebody => match r.get::<_, Option<i64>>(9)? {
            Some(crew) => Some(shown(conn, format!("crew:{crew}"))?),
            None => None,
        },
        _ => match actor {
            Some(actor) if actor != "system" => Some(shown(conn, actor)?),
            _ => None,
        },
    };
    let (text, outside): (Option<String>, bool) = match kind {
        InboxKind::Stuck | InboxKind::Automation => (r.get(10)?, false),
        InboxKind::NeedsSomebody => {
            let reason: Option<String> = r.get(10)?;
            let words: Option<String> = r.get(11)?;
            (words.or_else(|| reason.map(|why| let_go(&why))), false)
        }
        InboxKind::Asked | InboxKind::FromNonlinear | InboxKind::NewFolder => (r.get(14)?, false),
        InboxKind::Reported => (r.get(15)?, false),
        // Of one that isn't known only the comment, which says itself whether somebody
        // outside wrote it.
        InboxKind::NeedsYourCheck
        | InboxKind::SentBack
        | InboxKind::Finished
        | InboxKind::Other => (r.get(12)?, r.get(13)?),
        InboxKind::UpdateDrafted => (r.get(25)?, false),
        InboxKind::PageNote => (r.get(34)?, true),
        InboxKind::InView => (None, false),
        InboxKind::Activity => match r.get::<_, String>(27)?.as_str() {
            "comment.add" => (r.get(12)?, r.get(13)?),
            "opinion.end" => (Some("The opinion round ended.".into()), false),
            "opinion.summary" => (Some("The summary of opinions is in.".into()), false),
            "handoff.add" => (Some("Added a handoff.".into()), false),
            "issue.create" => (Some("Created an issue.".into()), false),
            "claim.start" => (Some("Claimed the issue.".into()), false),
            _ => (None, false),
        },
        InboxKind::PageSuggested => (None, false),
        InboxKind::CanvasNote => {
            let most = i64::try_from(START).unwrap_or(i64::MAX);
            crate::notes::said_on_canvas(conn, r.get(0)?, most)?
        }
        InboxKind::Reaction => (r.get(10)?, false),
        InboxKind::Woke => (r.get(10)?, false),
        InboxKind::PullComments
        | InboxKind::PullFailed
        | InboxKind::NamedYou
        | InboxKind::WentInCircles
        | InboxKind::VoteEnded
        | InboxKind::OpinionsEnded
        | InboxKind::Triage => (None, false),
        InboxKind::PullMerged => (
            r.get::<_, Option<String>>(10)?
                .as_deref()
                .and_then(crate::merged::warning)
                .map(str::to_owned),
            false,
        ),
    };
    let room = if matches!(kind, InboxKind::NamedYou | InboxKind::WentInCircles) {
        if let Some(issue) = r.get(3)? {
            Some(crate::RoomId::Issue(issue))
        } else if r.get::<_, Option<i64>>(20)?.is_some() {
            Some(crate::rooms::room_id(r.get(21)?, r.get(22)?, r.get(23)?))
        } else {
            None
        }
    } else {
        None
    };
    let line = InboxLine {
        review: match r.get::<_, Option<i64>>(36)? {
            Some(id) => Some((id, crate::pulls::linked_issues(conn, id)?)),
            None => None,
        },
        reason: r.get(26)?,
        view: r.get(28)?,
        room,
        project: r.get(24)?,
        update: r.get(37)?,
        page_note: if kind == InboxKind::PageNote {
            Some(nonlinear_wire::PageNoteLink {
                id: r.get(30)?,
                project: r.get(31)?,
                name: r.get(32)?,
                note: r.get(33)?,
                suggestion: r.get(35)?,
            })
        } else {
            None
        },
        canvas_note: if kind == InboxKind::CanvasNote {
            crate::notes::canvas_of_line(conn, r.get(0)?)?
        } else {
            None
        },
        page_suggested: if kind == InboxKind::PageSuggested {
            suggested_on(conn, r.get(0)?)?
        } else {
            None
        },
        id: r.get(0)?,
        at: r.get(1)?,
        kind,
        issue: r.get(3)?,
        ask: r.get(4)?,
        by,
        outside: outside && text.is_some(),
        text: text.filter(|text| !text.is_empty()).map(beginning),
        pull: r.get(18)?,
        checked: r.get(19)?,
        count: r.get(5)?,
        read_at: r.get(6)?,
        done_at: r.get(7)?,
    };
    Ok((line, r.get(16)?, r.get(17)?))
}

/// The page of a line about suggestions, and how many of that author wait there now.
fn suggested_on(
    conn: &Connection,
    line: i64,
) -> Result<Option<nonlinear_wire::PageSuggestedLink>, CoreError> {
    let sql = format!(
        "SELECT p.id,p.project_id,p.name,(SELECT count(*) FROM notes WHERE {} AND pin_ref=p.id
             AND author=e.actor AND state='open' AND trashed_at IS NULL)
         FROM inbox l JOIN events e ON e.id=l.event_id JOIN pages p ON p.id=e.after ->> 'page'
         WHERE l.id=?1",
        crate::pages::IS_SUGGESTION
    );
    Ok(conn
        .prepare_cached(&sql)?
        .query_row([line], |r| {
            Ok(nonlinear_wire::PageSuggestedLink {
                id: r.get(0)?,
                project: r.get(1)?,
                name: r.get(2)?,
                waiting: r.get(3)?,
            })
        })
        .optional()?)
}

/// Why nobody has an issue any more, from how its claim ended, if the agent gave no words.
fn let_go(reason: &str) -> String {
    match reason {
        "quiet" => "The claim expired after a period of inactivity.",
        "unclaimed" => "The agent released the claim.",
        "signed off" => "Its agent signed off.",
        "taken over" | "lapsed" => "Its agent started a new session.",
        _ => "The claim ended.",
    }
    .into()
}

/// The beginning of a text that was read one character too long, if it is longer.
fn beginning(text: String) -> String {
    if text.chars().count() <= START {
        return text;
    }
    let mut start: String = text.chars().take(START - 1).collect();
    start.push('…');
    start
}

/// Finished work that only the owner can accept, oldest first. For the owner, leave
/// out what's in the trash and what somebody is already checking.
pub(crate) fn to_check(conn: &Connection, waiting_only: bool) -> Result<Vec<i64>, CoreError> {
    checks_for(conn, waiting_only, waiting_only)
}

fn checks_for(conn: &Connection, waiting_only: bool, owner: bool) -> Result<Vec<i64>, CoreError> {
    // From the few statuses of that kind, so that only what waits there is read.
    let mut statement = conn.prepare(&format!(
        "SELECT i.id, i.proof_level, t.proof_rules, i.type, {who_checks}, {WAITING_PASS} IS NOT NULL
         FROM statuses s
         CROSS JOIN issues i ON i.status_id = s.id
         JOIN teams t ON t.id = i.team_id
         WHERE s.kind = ?1 AND (NOT ?3 OR {IN_SIGHT}) AND (NOT ?2 OR (
             i.trashed_at IS NULL AND t.trashed_at IS NULL AND NOT EXISTS(
                 SELECT 1 FROM claims WHERE claims.issue_id = i.id AND claims.ended_at IS NULL)))
         ORDER BY i.id",
        who_checks = crate::proof::who_checks_each(),
    ))?;
    let mut rows = statement.query(params![NEEDS_CHECK, waiting_only, owner])?;
    let mut waiting = Vec::new();
    while let Some(row) = rows.next()? {
        let kind: Option<String> = row.get(3)?;
        let level = level_of(
            row.get(1)?,
            &row.get::<_, String>(2)?,
            kind.as_deref(),
            row.get(5)?,
        )?;
        if owner_accepts(&level, crate::rows::chosen(row.get(4)?), NEEDS_CHECK) {
            waiting.push(row.get(0)?);
        }
    }
    Ok(waiting)
}

/// The one place that says how many things need the owner. Questions count, not issues: two
/// questions on one issue need two answers. A notice needs one too.
pub(crate) fn waiting(conn: &Connection) -> Result<u32, CoreError> {
    count_waiting(conn, true)
}

// A snooze must not change which agents can take work.
pub(crate) fn count_waiting(conn: &Connection, owner: bool) -> Result<u32, CoreError> {
    let sql = format!(
        "SELECT count(*) FROM asks a
         LEFT JOIN issues i ON i.id = a.issue_id
         LEFT JOIN teams t ON t.id = i.team_id WHERE {} AND (NOT ?1 OR {IN_SIGHT})",
        crate::asks::OPEN
    );
    let questions: u32 = conn.query_row(&sql, [owner], |r| r.get(0))?;
    let checks = u32::try_from(checks_for(conn, true, owner)?.len()).unwrap_or(u32::MAX);
    Ok(questions.saturating_add(checks))
}

/// The same number for each team in which something waits. A notice and a question about a folder
/// belong to no team, so these can add up to less.
pub(crate) fn waiting_by_team(conn: &Connection) -> Result<Vec<(String, u32)>, CoreError> {
    let checks = json!(to_check(conn, true)?).to_string();
    let mut statement = conn.prepare(&format!(
        "SELECT t.prefix, count(*) FROM (
             SELECT i.team_id AS team FROM asks a JOIN issues i ON i.id = a.issue_id
             JOIN teams t ON t.id = i.team_id WHERE {} AND {IN_SIGHT}
             UNION ALL SELECT team_id FROM issues WHERE id IN (SELECT value FROM json_each(?1)))
         JOIN teams t ON t.id = team GROUP BY t.id ORDER BY t.prefix",
        crate::asks::OPEN
    ))?;
    let teams = statement.query_map([checks], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(teams.collect::<Result<_, _>>()?)
}

// Count the lines first, then subtract those in the trash or snoozed.
fn count_lines(
    conn: &Connection,
    filter: InboxFilter,
    only_unread: bool,
) -> Result<u32, CoreError> {
    let hidden = hidden_notices();
    // Unread are the lines of every list, the suggested ones too.
    let kinds = if only_unread {
        not_waiting()
    } else {
        kinds_of(filter)
    };
    // Without a hint SQLite goes by `inbox_event` and reads every line that was ever written.
    let (from, unread) = if only_unread {
        ("INDEXED BY inbox_unread", "AND read_at IS NULL")
    } else {
        ("NOT INDEXED", "")
    };
    Ok(conn.query_row(
        &format!(
            "WITH hidden(id) AS MATERIALIZED ({hidden})
             SELECT
                 (SELECT count(*) FROM inbox {from}
                  WHERE whose = 'owner' {unread} AND count > 0 AND kind {kinds}
                    AND event_id NOT IN (SELECT id FROM hidden))
               - (SELECT count(*) FROM (
                      SELECT i.id FROM issues i WHERE i.trashed_at IS NOT NULL
                      UNION
                      SELECT i.id FROM teams t CROSS JOIN issues i ON i.team_id = t.id
                      WHERE t.trashed_at IS NOT NULL
                      UNION SELECT issue_id FROM snoozed WHERE whose='owner' AND woke_at IS NULL) gone
                  CROSS JOIN inbox l ON l.issue_id = gone.id
                  WHERE l.whose = 'owner' {unread} AND l.count > 0
                    AND l.kind {kinds} AND l.event_id NOT IN (SELECT id FROM hidden))"
        ),
        [],
        |r| r.get(0),
    )?)
}

fn numbers(conn: &Connection, now: Ms) -> Result<Numbers, CoreError> {
    let unread = count_lines(conn, InboxFilter::Happened, true)?;
    Ok(Numbers {
        triage: crate::triage::count(conn, now)?,
        waiting: waiting(conn)?,
        unread,
    })
}

impl Store {
    /// Lines of the Inbox, the newest first. `before` is the number of a line: only what
    /// is older than that one is given. Nothing about an issue that is in the trash.
    pub fn inbox(
        &self,
        filter: InboxFilter,
        before: Option<i64>,
        limit: u32,
    ) -> Result<InboxPage, CoreError> {
        at_once(limit as usize, "lines of the inbox")?;
        self.read(|conn| {
            let hidden = hidden_notices();
            let kinds = kinds_of(filter);
            // An unread line about suggestions moves up with each one, and keeps its number.
            let order = if filter == InboxFilter::Suggested {
                "(?4 OR (l.at, l.id) < (SELECT at, id FROM inbox WHERE id = ?2)) ORDER BY l.at DESC, l.id DESC"
            } else {
                "(?4 OR l.id < ?2) ORDER BY l.id DESC"
            };
            let sql = format!(
                "{LINES} AND l.event_id NOT IN ({hidden}) AND l.kind {kinds} AND {order} LIMIT ?3"
            );
            let mut statement = conn.prepare(&sql)?;
            // One more character than is given, so that a longer text is known as one.
            let start = i64::try_from(START).unwrap_or(i64::MAX) + 1;
            let mut rows = statement.query(params![start, before, limit, before.is_none()])?;
            let mut lines = Vec::new();
            while let Some(row) = rows.next()? {
                lines.push(line(conn, row)?.0);
            }
            Ok(InboxPage {
                total: if before.is_some() {
                    None
                } else if lines.len() < limit as usize {
                    Some(lines.len() as u32)
                } else {
                    Some(count_lines(conn, filter, false)?)
                },
                lines,
                numbers: numbers(conn, self.now())?,
                at: newest_event(conn)?,
            })
        })
    }

    /// How many things wait for the owner, and how many lines of the Inbox weren't read.
    /// Whoever shows such a number takes it from here.
    pub fn numbers(&self) -> Result<Numbers, CoreError> {
        self.read(|conn| numbers(conn, self.now()))
    }

    /// All that stands under "Waiting on you", as it was at one moment.
    pub fn waiting(&self) -> Result<Waiting, CoreError> {
        let now = self.now();
        self.read(|conn| {
            let quiet_before = quiet_before(conn, now, self.limits())?;
            let mut checks = Vec::new();
            for issue in to_check(conn, true)? {
                checks.push(issue_view(
                    self,
                    conn,
                    issue,
                    quiet_before,
                    crate::Actor::Owner,
                )?);
            }
            Ok(Waiting {
                asks: for_the_owner(conn, now)?,
                checks,
                numbers: numbers(conn, self.now())?,
                at: newest_event(conn)?,
            })
        })
    }

    /// The owner has read these lines, as the page with this `at` showed them. A line that
    /// something happened to after that stays unread. Gives back how many were marked.
    /// Owner only.
    pub fn mark_read(&self, ctx: &Ctx, which: &ReadLines) -> Result<u32, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can say what they have read.".into(),
            ));
        }
        if let ReadLines::These { lines, .. } = which {
            changed_at_once(lines.len())?;
        }
        self.write(ctx, "mark_read", which, |tx| {
            // By the newest event that a line is about, and not by its number: a line that
            // took something new in has its old number and says something else.
            // A line can show older words again after an undo. And a move can hide
            // which team was in the trash when the page was read. If in doubt, leave it.
            let selected = match which {
                ReadLines::These { .. } => "id IN (SELECT value FROM json_each(?3))".into(),
                ReadLines::All { .. } => format!("kind {}", not_waiting()),
            };
            let hidden = hidden_notices();
            let mut mark = tx.conn.prepare(&format!(
                "UPDATE inbox SET read_at = ?1
                 WHERE whose = 'owner' AND read_at IS NULL AND count > 0
                   AND event_id <= ?2 AND {selected} AND event_id NOT IN ({hidden})
                   -- A view keeps its arrival event even when Undo changes its count.
                   AND (kind!='in_view' OR NOT EXISTS(
                       SELECT 1 FROM json_each(inbox.events) cause JOIN events e ON e.id=cause.value
                       WHERE e.step IN (
                           WITH RECURSIVE changed(step) AS (
                               SELECT undoes FROM events WHERE id>?2 AND undoes IS NOT NULL
                               UNION SELECT it.undoes FROM changed JOIN events it ON it.id=changed.step
                                   WHERE it.undoes IS NOT NULL)
                           SELECT step FROM changed)))
                   AND NOT EXISTS(
                       SELECT 1 FROM saved_views v LEFT JOIN projects p ON p.id=v.project_id
                       WHERE inbox.kind='in_view' AND v.id=inbox.bell_view AND (
                           v.id IN (SELECT after ->> 'view' FROM events WHERE id>?2 AND kind='view.put_back')
                           OR v.project_id IN (SELECT after ->> 'project' FROM events WHERE id>?2 AND kind='project.put_back')
                           OR coalesce(p.team_id,v.team_id) IN (SELECT after ->> 'team' FROM events WHERE id>?2 AND kind='team.put_back')))
                   AND NOT EXISTS(
                       SELECT 1 FROM projects p WHERE inbox.issue_id IS NULL AND p.id=inbox.bell_project AND (
                           p.id IN (SELECT after ->> 'project' FROM events WHERE id>?2 AND kind='project.put_back')
                           OR p.team_id IN (SELECT after ->> 'team' FROM events WHERE id>?2 AND kind='team.put_back')))
                   AND event_id NOT IN (
                       SELECT n.event_id FROM room_names n JOIN rooms r ON r.id=n.room_id
                       LEFT JOIN projects p ON p.id=r.project_id
                       WHERE n.message_id IN (SELECT after ->> 'message' FROM events WHERE id>?2 AND kind='message.put_back')
                          OR r.project_id IN (SELECT after ->> 'project' FROM events WHERE id>?2 AND kind='project.put_back')
                          OR p.team_id IN (SELECT after ->> 'team' FROM events WHERE id>?2 AND kind='team.put_back')
                          OR r.crew_a IN (SELECT after ->> 'crew' FROM events WHERE id>?2 AND kind='crew.bring_back')
                          OR r.crew_b IN (SELECT after ->> 'crew' FROM events WHERE id>?2 AND kind='crew.bring_back'))
                   -- A restored parent can make a whole branch of notes visible again.
                   AND (kind NOT IN ('page_note','page_suggested') OR NOT EXISTS(
                       SELECT 1 FROM events WHERE id>?2
                       AND kind IN ('note.put_back','page.put_back','project.put_back','team.put_back')))
                   AND (kind<>'canvas_note' OR NOT EXISTS(
                       SELECT 1 FROM events WHERE id>?2
                       AND kind IN ('note.put_back','canvas.put_back','issue.put_back','project.put_back','team.put_back')))
                   -- These have no issue, and weren't on the page while what they are about lay in the trash.
                   AND event_id NOT IN (
                       SELECT l.event_id FROM inbox l JOIN events e ON e.id=l.event_id
                       LEFT JOIN automations a ON l.kind='automation' AND a.id=e.after ->> 'automation'
                       LEFT JOIN projects p ON l.kind='update_drafted' AND p.id=e.after ->> 'project'
                       WHERE l.read_at IS NULL AND (a.id IS NOT NULL OR p.id IS NOT NULL OR e.kind='cycle.end')
                         AND (a.id IN (SELECT after ->> 'automation' FROM events WHERE id>?2 AND kind='automation.put_back')
                           OR p.id IN (SELECT after ->> 'project' FROM events WHERE id>?2 AND kind='project.put_back')
                           OR coalesce(a.team_id, p.team_id, e.after ->> 'team') IN
                               (SELECT after ->> 'team' FROM events WHERE id>?2 AND kind='team.put_back')))
                   AND NOT EXISTS(
                       SELECT 1 FROM issues i JOIN teams t ON t.id = i.team_id
                       WHERE i.id = inbox.issue_id
                         AND (EXISTS(SELECT 1 FROM snoozed z WHERE z.whose='owner' AND z.issue_id=i.id AND z.woke_at IS NULL) OR i.trashed_at IS NOT NULL OR t.trashed_at IS NOT NULL
                           OR i.team_id IN (
                               SELECT after ->> 'team' FROM events
                               WHERE id > ?2 AND kind = 'team.put_back')
                           OR EXISTS(
                               SELECT 1 FROM events e
                               WHERE e.issue_id = i.id AND e.id > ?2
                                 AND (e.kind IN ('issue.put_back', 'issue.team', 'issue.snooze', 'issue.snooze_time', 'issue.woke')
                                   OR (e.kind = 'comment.put_back'
                                       AND e.after ->> 'comment' = inbox.comment_id)
                                   OR e.undoes IS NOT NULL))))"
            ))?;
            let read = match which {
                ReadLines::These { lines, page_at } => {
                    mark.execute(params![tx.now, page_at, serde_json::to_string(lines)?])?
                }
                ReadLines::All { page_at } => mark.execute(params![tx.now, page_at])?,
            };
            if read > 0 {
                tx.event("inbox.read", None, Value::Null, json!({ "lines": read }))?;
            }
            Ok(u32::try_from(read).unwrap_or(u32::MAX))
        })
    }

    /// Which kinds make a notice on the Mac: what the owner chose, and for the others what
    /// was so at first.
    pub fn mac_notice_kinds(&self) -> Result<Vec<InboxKind>, CoreError> {
        self.read(mac_notice_kinds)
    }

    /// How far the Mac got, and which lines still wait for a notice.
    pub fn told_on_the_mac(&self) -> Result<(i64, BTreeSet<i64>), CoreError> {
        self.read(|conn| {
            let sql = "SELECT value FROM settings WHERE key = ?1";
            let told = conn.query_row(sql, [TOLD_ON_THE_MAC], |r| r.get::<_, String>(0));
            let Some(kept) = told.optional()? else {
                return Ok(Default::default());
            };
            // Earlier copies kept just the last number.
            if let Ok(last) = kept.parse() {
                return Ok((last, BTreeSet::new()));
            }
            Ok(serde_json::from_str(&kept)?)
        })
    }

    /// Notes that. Nobody decides it, so the history has no line about it.
    pub fn note_told_on_the_mac(
        &self,
        last: i64,
        pending: &BTreeSet<i64>,
    ) -> Result<(), CoreError> {
        self.without_history(|tx| {
            tx.conn.execute(
                "INSERT INTO settings(key, value) VALUES(?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [TOLD_ON_THE_MAC, &serde_json::to_string(&(last, pending))?],
            )?;
            Ok(())
        })
    }

    /// Whether the owner is still at the first questions of Nonlinear. The page keeps under this key
    /// how far they have come, and `web/src/screens/welcome/how-far.ts` reads it in the same way:
    /// who has a team and never began the questions is from before there were any.
    pub fn is_being_set_up(&self) -> Result<bool, CoreError> {
        self.read(|conn| {
            let step = crate::prefs::pref(conn, "welcome.step")?;
            match step.as_ref().and_then(|step| step.as_str()) {
                Some("you" | "team" | "backup" | "accounts" | "agent") => Ok(true),
                Some("over") => Ok(false),
                // Not begun, or a step of another version, which the page takes for not begun.
                _ => {
                    let sql = "SELECT NOT EXISTS(SELECT 1 FROM teams WHERE trashed_at IS NULL)";
                    Ok(conn.query_row(sql, [], |r| r.get(0))?)
                }
            }
        })
    }

    /// What is worth a notice on the Mac and came after the line with this number, the
    /// oldest first: of the kinds that the owner wants one for, unread, and still so.
    pub fn worth_a_notice(&self, after: i64, limit: u32) -> Result<Vec<WorthNotice>, CoreError> {
        at_once(limit as usize, "notices")?;
        if self.is_going_back() {
            return Ok(Vec::new());
        }
        let notices = self.read(|conn| {
            let hidden = hidden_notices();
            let kinds = mac_notice_kinds(conn)?;
            // Check before the limit, or an old check can crowd out a later notice.
            let checks = if kinds.contains(&InboxKind::NeedsYourCheck) {
                to_check(conn, true)?
            } else {
                Vec::new()
            };
            let open = open_condition("s.kind");
            let sql = format!(
                "{LINES} AND l.event_id NOT IN ({hidden}) AND (l.kind IN ({}) OR chosen) AND l.id > ?2 AND l.read_at IS NULL
                     AND l.done_at IS NULL
                     AND (l.kind <> 'needs_your_check'
                          OR l.issue_id IN (SELECT value FROM json_each(?4)))
                     AND (l.kind <> 'stuck' OR i.stuck_reason IS NOT NULL)
                     AND (l.kind <> 'needs_somebody' OR (
                         EXISTS(SELECT 1 FROM statuses s WHERE s.id = i.status_id AND {open})
                         AND NOT EXISTS(SELECT 1 FROM claims
                             WHERE claims.issue_id = i.id AND claims.ended_at IS NULL)))
                 ORDER BY l.id LIMIT ?3",
                list_of(kinds.into_iter())
            );
            let mut statement = conn.prepare(&sql)?;
            let mut rows =
                statement.query(params![1, after, limit, serde_json::to_string(&checks)?])?;
            let mut notices = Vec::new();
            while let Some(row) = rows.next()? {
                let (line, mut title, mut outside) = line(conn, row)?;
                // An update is of a project and of no issue, so the project says what it is about.
                if let (InboxKind::UpdateDrafted, Some(project)) = (line.kind, line.project) {
                    let sql = "SELECT name FROM projects WHERE id = ?1";
                    title = Some(conn.query_row(sql, [project], |r| r.get(0))?);
                    outside |= crate::imported::from_outside(conn, "project", project)?;
                }
                notices.push(WorthNotice {
                    chosen: row.get(29)?,
                    ask: line.ask,
                    line: line.id,
                    at: line.at,
                    kind: line.kind,
                    by: line.by,
                    issue: line.issue,
                    outside: outside && title.is_some(),
                    corrected: line.update.is_some(),
                    title,
                });
            }
            Ok(notices)
        })?;
        Ok(if self.is_going_back() {
            Vec::new()
        } else {
            notices
        })
    }
}

/// The setting with how far the Mac got and what it still owes.
const TOLD_ON_THE_MAC: &str = "told_on_the_mac";

pub(crate) fn mac_notice_kinds(conn: &Connection) -> Result<Vec<InboxKind>, CoreError> {
    let mut kinds = Vec::new();
    for kind in InboxKind::ALL {
        if chosen(conn, kind)? {
            kinds.push(kind);
        }
    }
    Ok(kinds)
}

pub(crate) fn chosen(conn: &Connection, kind: InboxKind) -> Result<bool, CoreError> {
    let key = format!("mac_notices.{}", kind.name());
    let chosen = crate::prefs::pref(conn, &key)?.and_then(|value| value.as_bool());
    Ok(chosen.unwrap_or(kind.notifies_at_first()))
}
