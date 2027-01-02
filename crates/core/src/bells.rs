//! A bell belongs to the owner. The public ID of an issue may change between a
//! choice and its undo, so the history and the choice both use the database row.
use std::collections::{BTreeMap, BTreeSet};

use nonlinear_wire::{Bell, BellTarget, SavedView};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::inbox::{self, About};
use crate::issues::{find_issue, issue_name};
use crate::store::newest_event;
use crate::undo::Event;
use crate::{Actor, CoreError, Ctx, InboxKind, Ms, Store, Tx, What};

impl Store {
    pub fn bell(&self, what: &BellTarget) -> Result<Bell, CoreError> {
        self.read(|conn| choice(conn, what).map(|(_, _, bell)| bell))
    }

    pub fn set_bell(
        &self,
        ctx: &Ctx,
        what: &BellTarget,
        bell: Bell,
    ) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change notifications.".into(),
            ));
        }
        let op = if matches!(what, BellTarget::View(_)) {
            "view_bell"
        } else {
            "follow"
        };
        self.write(ctx, op, &(what, bell), |tx| {
            save(tx, choice(tx.conn, what)?, bell, None)
        })
    }

    pub fn set_view_bell(
        &self,
        ctx: &Ctx,
        view: i64,
        begins: Option<bool>,
        finished: Option<bool>,
    ) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change notifications.".into(),
            ));
        }
        // Another window can change the other switch right up to this write.
        self.write(ctx, "view_bell", &(view, begins, finished), |tx| {
            let current = choice(tx.conn, &BellTarget::View(view))?;
            let bell = Bell::View {
                begins: begins.unwrap_or(matches!(current.2, Bell::View { begins: true, .. })),
                finished: finished
                    .unwrap_or(matches!(current.2, Bell::View { finished: true, .. })),
            };
            save(tx, current, bell, None)
        })
    }
}

fn choice(conn: &Connection, what: &BellTarget) -> Result<(&'static str, i64, Bell), CoreError> {
    let (table, id) = match what {
        BellTarget::Issue(name) => ("issues", find_issue(conn, name)?.id),
        BellTarget::Project(id) => {
            crate::things::Thing::find(conn, &What::Project(*id))?;
            ("projects", *id)
        }
        BellTarget::View(id) => {
            if !crate::views_saved::saved(conn)?.iter().any(|v| v.id == *id) {
                return Err(CoreError::NotFound(
                    "This saved view is unavailable. If it’s in Trash, restore it and try again."
                        .into(),
                ));
            }
            ("saved_views", *id)
        }
    };
    let sql = format!("SELECT bell FROM {table} WHERE id=?1");
    let value: Option<String> = conn.query_row(&sql, [id], |r| r.get(0))?;
    Ok((table, id, read(value)?))
}

fn read(value: Option<String>) -> Result<Bell, CoreError> {
    Ok(value
        .map(|s| serde_json::from_str(&s))
        .transpose()?
        .unwrap_or(Bell::Default))
}

fn save(
    tx: &Tx,
    (table, id, old): (&str, i64, Bell),
    bell: Bell,
    expected: Option<(Bell, i64)>,
) -> Result<Vec<i64>, CoreError> {
    if let Some((was, event)) = expected
        && (was != old || chosen_since(tx.conn, table, id, event)?)
    {
        return Err(CoreError::Invalid(
            "The notification setting has changed since then. Check the current setting before trying again.".into(),
        ));
    }
    let view = table == "saved_views";
    if bell != Bell::Default && view != matches!(bell, Bell::View { .. }) {
        return Err(CoreError::Invalid(
            "This notification option isn’t available here. Choose another option.".into(),
        ));
    }
    let bell = match bell {
        Bell::View {
            begins: false,
            finished: false,
        } => Bell::Default,
        other => other,
    };
    if old == bell {
        return Ok(vec![]);
    }
    let value = (bell != Bell::Default).then(|| json!(bell).to_string());
    let sql = format!("UPDATE {table} SET bell=?1 WHERE id=?2");
    tx.conn.execute(&sql, params![value, id])?;
    if view
        && !matches!(
            (old, bell),
            (
                Bell::View { begins: true, .. },
                Bell::View { begins: true, .. }
            )
        )
    {
        tx.conn.execute(
            "UPDATE saved_views SET bell_day=NULL, bell_matches=NULL, bell_due=NULL WHERE id=?1",
            [id],
        )?;
    }
    let issue = (table == "issues").then_some(id);
    let side = |setting| json!({"target": table, "id": id, "bell":setting});
    tx.event("bell.set", issue, side(old), side(bell))?;
    Ok(vec![newest_event(tx.conn)?])
}

// A later choice can have the same value. Undo and redo belong to the
// original choice, so only compare independent choices that still hold.
fn chosen_since(conn: &Connection, table: &str, id: i64, event: i64) -> Result<bool, CoreError> {
    let first = crate::undo_rules::original_step(conn, event)?.unwrap_or(event);
    let mut query = conn.prepare(
        "SELECT step FROM events WHERE id>?1 AND kind='bell.set' AND undoes IS NULL
         AND after->>'target'=?2 AND after->>'id'=?3 ORDER BY id DESC",
    )?;
    let mut rows = query.query(params![first, table, id])?;
    while let Some(row) = rows.next()? {
        if crate::undo_rules::held_after(conn, row.get(0)?, i64::MAX)? {
            return Ok(true);
        }
    }
    Ok(false)
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let id = serde_json::from_value(event.after["id"].clone())?;
    let what = match event.after["target"].as_str() {
        Some("issues") => BellTarget::Issue(issue_name(tx.conn, id)?),
        Some("projects") => BellTarget::Project(id),
        Some("saved_views") => BellTarget::View(id),
        _ => {
            return Err(CoreError::Invalid(
                "Nonlinear can’t restore this notification setting. Use the bell to change it manually.".into(),
            ));
        }
    };
    let before = serde_json::from_value(event.before["bell"].clone())?;
    let after = serde_json::from_value(event.after["bell"].clone())?;
    save(tx, choice(tx.conn, &what)?, before, Some((after, event.id)))?;
    Ok("Restored the previous notification setting.".into())
}

/// The decision is made once, at the event. All readers see the same line.
/// With no override the Inbox keeps its usual kinds and the Mac uses Settings.
#[derive(Default, Copy, Clone)]
pub(crate) struct Reason {
    pub issue: Option<i64>,
    pub project: Option<i64>,
    pub view: Option<i64>,
}

pub(crate) fn delivery(
    conn: &Connection,
    kind: InboxKind,
    issue: Option<i64>,
    project: Option<i64>,
    view: Option<i64>,
) -> Result<Option<Reason>, CoreError> {
    if kind.waits() {
        return Ok(Some(Reason::default()));
    }
    let (own, parent, project): (Option<String>, Option<String>, Option<i64>) = conn.query_row(
        "SELECT i.bell,p.bell,p.id FROM (SELECT 1)
         LEFT JOIN issues i ON i.id=?1 LEFT JOIN projects p ON p.id=coalesce(i.project_id,?2)
         AND p.trashed_at IS NULL",
        params![issue, project],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let reason = if own.is_some() {
        Reason {
            issue,
            ..Reason::default()
        }
    } else {
        Reason {
            project,
            ..Reason::default()
        }
    };
    Ok(match read(own.or(parent))? {
        Bell::Nothing => None,
        Bell::NeedsMe => {
            matches!(kind, InboxKind::Stuck | InboxKind::NeedsSomebody).then_some(reason)
        }
        Bell::Everything if kind != InboxKind::InView => Some(reason),
        _ if matches!(
            kind,
            InboxKind::Activity | InboxKind::PullComments | InboxKind::PullFailed
        ) && !crate::inbox::chosen(conn, kind)? =>
        {
            None
        }
        _ => Some(Reason {
            view,
            ..Reason::default()
        }),
    })
}

// Keep each match’s cause so Undo can take just its part out of a batch.
#[derive(Serialize, Deserialize)]
struct Pending {
    due: Ms,
    event: i64,
}

type Matches = BTreeMap<i64, Option<Pending>>;

// Keep the settings. Rebuild membership only after the old claims have ended.
pub(crate) fn after_restore(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute("UPDATE saved_views SET bell_matches=NULL, bell_due=NULL, bell_day=NULL WHERE bell IS NOT NULL", [])?;
    Ok(())
}

struct Changed {
    event: i64,
    owner: bool,
    team: i64,
    project: Option<i64>,
}

pub(crate) fn after_change(tx: &Tx, since: i64) -> Result<(), CoreError> {
    if tx.call.is_some_and(|call| call.op == "after_going_back") {
        return Ok(());
    }
    // A submission, question or mention can include a comment. Give its own
    // line priority over the ordinary activity of the issue.
    if tx.ctx.actor != Actor::Owner {
        let mut query = tx.conn.prepare(
            "SELECT e.id,e.issue_id,e.after ->> 'comment' FROM events e
             JOIN issues i ON i.id=e.issue_id
             WHERE e.id>?1 AND e.actor!='owner' AND i.trashed_at IS NULL
               AND (e.kind IN ('issue.create','handoff.add','claim.start')
                 OR (e.kind='comment.add' AND e.op IN ('comment','say','automation_run')))
             ORDER BY e.id",
        )?;
        let mut rows = query.query([since])?;
        while let Some(row) = rows.next()? {
            let issue = row.get(1)?;
            if !already_told(tx.conn, issue, since)? {
                inbox::tell_about(
                    tx,
                    InboxKind::Activity,
                    About::issue(issue).comment(row.get(2)?),
                    row.get(0)?,
                )?;
            }
        }
    }
    if !listening(tx.conn)? || crate::put_back::skip_claims_through(tx.conn)?.is_some() {
        return Ok(());
    }
    let mut changes = BTreeMap::new();
    let mut reset = false;
    let mut query = tx.conn.prepare(
        "SELECT e.issue_id,e.id,e.kind,e.actor='owner',i.team_id,i.project_id
            FROM events e LEFT JOIN issues i ON i.id=e.issue_id WHERE e.id>?1 ORDER BY e.id",
    )?;
    let mut rows = query.query([since])?;
    while let Some(row) = rows.next()? {
        let kind: String = row.get(2)?;
        if matches!(
            kind.as_str(),
            "view.save"
                | "view.put_back"
                | "status.hidden"
                | "team.who_checks"
                | "team.proof_rules"
                | "label.trash"
                | "label.put_back"
                | "milestone.trash"
                | "milestone.put_back"
                | "own_field.trash"
                | "own_field.put_back"
                | "project.put_back"
                | "project.trash"
                | "team.put_back"
                | "team.trash"
                | "issue.team"
                | "issue.project"
                | "bell.set"
        ) {
            reset = true;
        }
        if let Some(issue) = row.get::<_, Option<i64>>(0)? {
            changes.insert(
                issue,
                Changed {
                    event: row.get(1)?,
                    owner: row.get(3)?,
                    team: row.get(4)?,
                    project: row.get(5)?,
                },
            );
        }
    }
    if reset || !changes.is_empty() {
        refresh(tx, Some((since, &changes)), reset)?;
    }
    Ok(())
}

fn listening(conn: &Connection) -> Result<bool, CoreError> {
    // Upgrade tests write to databases from before saved views had notifications.
    #[cfg(test)]
    if !conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('saved_views') WHERE name='bell')",
        [],
        |row| row.get::<_, bool>(0),
    )? {
        return Ok(false);
    }
    Ok(conn.query_row("SELECT EXISTS(SELECT 1 FROM saved_views WHERE bell IS NOT NULL AND whose='owner' AND trashed_at IS NULL)", [], |r| r.get(0))?)
}

fn already_told(conn: &Connection, issue: i64, since: i64) -> Result<bool, CoreError> {
    Ok(conn.query_row("SELECT EXISTS(SELECT 1 FROM inbox WHERE whose='owner' AND event_id>?2 AND count>0
        AND (issue_id=?1 OR (kind='triage' AND issue_id IS NULL AND EXISTS(
            SELECT 1 FROM events e WHERE e.id>?2 AND e.issue_id=?1 AND e.id IN (SELECT value FROM json_each(inbox.events))))))",
        params![issue,since], |r| r.get(0))?)
}

// A sign of activity ends a quiet spell without an event. Ask the clock to
// check again while we can still tell which claims were quiet.
pub(crate) fn before_activity(tx: &Tx, session: &str) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE saved_views SET bell_due=?1 WHERE bell IS NOT NULL AND whose='owner'
         AND trashed_at IS NULL AND EXISTS(
             SELECT 1 FROM claims c JOIN issues i ON i.id=c.issue_id
             LEFT JOIN projects p ON p.id=saved_views.project_id
             WHERE c.session_id=?2 AND c.ended_at IS NULL AND c.last_moved<?3
               AND coalesce(p.team_id,saved_views.team_id,i.team_id)=i.team_id
               AND (saved_views.project_id IS NULL OR saved_views.project_id=i.project_id))
         AND EXISTS(SELECT 1 FROM json_each(view,'$.filter') f, json_each(f.value,'$.any') a
             WHERE f.type='object' AND f.value->>'by'='flag' AND (a.value='running_quiet' OR a.value IS NULL))",
        params![tx.now, session, tx.now - tx.limits.unseen],
    )?;
    Ok(())
}

pub(crate) fn clock(tx: &Tx) -> Result<(), CoreError> {
    if listening(tx.conn)? {
        refresh(tx, None, false)?;
    }
    Ok(())
}

// A blocker or a claim on the same files can change a flag on another
// issue. Keep the event that caused it, including when the owner did it.
fn flag_cause<'a>(
    conn: &Connection,
    issue: i64,
    changes: &'a BTreeMap<i64, Changed>,
    blocked: bool,
    same_files: bool,
) -> Result<Option<&'a Changed>, CoreError> {
    let mut newest = changes.get(&issue);
    for (&other, change) in changes {
        if newest.is_some_and(|later: &Changed| later.event > change.event) {
            continue;
        }
        if (blocked && conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM relations WHERE from_id=?1 AND to_id=?2 AND kind='blocks')",
            [other,issue], |r| r.get::<_,bool>(0))?)
            || (same_files && crate::overlaps::with_the_same_files(conn, &[other])?.contains(&issue)) {
            newest = Some(change);
        }
    }
    Ok(newest)
}

/// Reuse the saved filter, including the local calendar and snoozed issues.
/// Turning a bell on or saving another filter takes a fresh starting point.
fn refresh(
    tx: &Tx,
    change: Option<(i64, &BTreeMap<i64, Changed>)>,
    reset: bool,
) -> Result<(), CoreError> {
    let day = crate::snooze::today(tx.now)?;
    let mut query = tx.conn.prepare(
        "SELECT id,bell,bell_matches,bell_day IS NOT ?2,bell_due FROM saved_views WHERE bell IS NOT NULL AND whose='owner'
         AND trashed_at IS NULL AND (?1 OR bell_day IS NOT ?2 OR bell_due<=?3) ORDER BY id",
    )?;
    let rows = query
        .query_map(params![change.is_some(), day, tx.now], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, bool>(3)?,
                row.get::<_, Option<Ms>>(4)?,
            ))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    if rows.is_empty() {
        return Ok(());
    }
    let changed = change
        .map(|(_, ids)| serde_json::to_string(&ids.keys().collect::<Vec<_>>()))
        .transpose()?;
    let views = crate::views_saved::saved(tx.conn)?;
    let mut told = BTreeSet::new();
    let quiet = crate::claims::quiet_before(tx.conn, tx.now, tx.limits)?;
    let mut quiet_times = None;
    for (id, bell, prior, new_day, old_due) in rows {
        let Bell::View { begins, finished } = read(bell)? else {
            continue;
        };
        let Some(view) = views.iter().find(|v| v.id == id) else {
            // A team or project can hide the view without trashing it directly.
            if prior.is_some() {
                tx.conn.execute("UPDATE saved_views SET bell_matches=NULL, bell_day=?1, bell_due=NULL WHERE id=?2", params![day,id])?;
            }
            continue;
        };
        let baseline = prior.is_none();
        let filters = view.view["filter"]
            .as_array()
            .map_or(&[][..], Vec::as_slice);
        // “No flags” also depends on both kinds of flag.
        let watches = |name: &str| {
            filters.iter().any(|f| {
                f["by"] == "flag"
                    && f["any"]
                        .as_array()
                        .is_some_and(|choices| choices.iter().any(|v| v.is_null() || v == name))
            })
        };
        let blocked = watches("blocked");
        let same_files = watches("same_files");
        let flags = blocked || same_files;
        // Check both the old and the new scope on moves. Flags can depend
        // on blockers in another project or team.
        if !reset
            && !baseline
            && !flags
            && let Some((_, issues)) = change
            && !issues.values().any(|c| {
                view.team.is_none_or(|team| team == c.team)
                    && view
                        .project
                        .is_none_or(|project| Some(project) == c.project)
            })
        {
            continue;
        }
        let mut matches: Matches = serde_json::from_str(prior.as_deref().unwrap_or("{}"))?;
        let only = changed.as_deref().filter(|_| !baseline && !flags && !reset);
        let mut dirty = baseline;
        let fits = match crate::views_saved::matching_in(
            tx.conn,
            view,
            tx.now,
            quiet,
            only,
            |_, _| {},
        ) {
            // A filter that this version cannot read must not stop somebody
            // else's work, even on the first look after a restore.
            Err(error @ CoreError::Invalid(_)) => {
                // Still explain the problem to someone saving this very filter or choice.
                if baseline && let Some((since, _)) = change && tx.conn.query_row(
                        "SELECT EXISTS(SELECT 1 FROM events WHERE id>?1 AND
                         ((kind='view.save' AND after->>'view'=?2) OR
                          (kind='bell.set' AND after->>'target'='saved_views' AND after->>'id'=?2)))",
                        params![since, id], |r| r.get::<_, bool>(0))? {
                        return Err(error);
                    }
                continue;
            }
            other => other?,
        };
        let mut now = Matches::new();
        if only.is_some()
            && let Some((_, ids)) = change
        {
            now = std::mem::take(&mut matches);
            for issue in ids.keys() {
                if let Some(old) = now.remove(issue) {
                    matches.insert(*issue, old);
                }
            }
        }
        // A running claim goes quiet just after its limit, without an event.
        // Read the live claims once, and only for views that need them.
        let timed = watches("running_quiet");
        if timed && quiet_times.is_none() {
            let mut q = tx.conn.prepare(
                "SELECT c.issue_id, c.last_moved, i.team_id, i.project_id
                 FROM claims c JOIN issues i ON i.id=c.issue_id
                 WHERE c.ended_at IS NULL AND i.trashed_at IS NULL",
            )?;
            let live = q.query_map([], |r| {
                let moved: Ms = r.get(1)?;
                let at = moved.saturating_add(tx.limits.unseen).saturating_add(1);
                Ok((
                    r.get::<_, i64>(0)?,
                    (at, r.get::<_, i64>(2)?, r.get::<_, Option<i64>>(3)?),
                ))
            })?;
            quiet_times = Some(live.collect::<Result<BTreeMap<_, _>, _>>()?);
        }
        let times = quiet_times.as_ref().filter(|_| timed);
        // The first tick can come partway through the minute.
        let midnight = if new_day
            && change.is_none()
            && (watches("overdue")
                || filters
                    .iter()
                    .any(|f| f["by"] == "due" || f["by"] == "in_status"))
        {
            crate::days::last_days(1, tx.now, &jiff::tz::TimeZone::system())
        } else {
            None
        };
        let fallback = change
            .filter(|_| flags)
            .and_then(|(_, changes)| changes.values().max_by_key(|c| c.event));
        let mut batch = Vec::new();
        for issue in fits {
            let old = matches.remove(&issue);
            dirty |= old.is_none();
            let pending = if let Some(old) = old {
                old
            } else if !baseline && begins {
                let quiet_at = times
                    .and_then(|all| all.get(&issue))
                    .map(|t| t.0)
                    .filter(|&at| at <= tx.now);
                let cause = match change {
                    Some((since, changed)) => {
                        let event = if flags {
                            flag_cause(tx.conn, issue, changed, blocked, same_files)?
                        } else {
                            changed.get(&issue)
                        };
                        // An unrelated claim can expire on the tick that first sees
                        // this claim go quiet. Its event didn't start the minute.
                        if tx.call.is_none()
                            && event.is_none()
                            && quiet_at.zip(old_due).is_some_and(|(at, due)| at >= due)
                        {
                            Some((0, 0))
                        } else {
                            event
                                .or(fallback)
                                .filter(|e| !e.owner)
                                .map(|e| (since, e.event))
                        }
                    }
                    None => Some((0, 0)),
                };
                match cause {
                    Some((since, event)) if event == 0 || !already_told(tx.conn, issue, since)? => {
                        let began = if event == 0 {
                            quiet_at.max(midnight).unwrap_or(tx.now)
                        } else {
                            tx.now
                        };
                        Some(Pending {
                            due: began.saturating_add(60_000),
                            event,
                        })
                    }
                    _ => None,
                }
            } else {
                None
            };
            // Only the clock delivers, after all the changes in this round.
            if change.is_none()
                && let Some(ref pending) = pending
                && pending.due <= tx.now
            {
                dirty = true;
                if told.insert(issue)
                    && delivery(tx.conn, InboxKind::InView, Some(issue), None, Some(id))?.is_some()
                {
                    batch.push((issue, pending.event));
                }
                now.insert(issue, None);
            } else {
                now.insert(issue, pending);
            }
        }
        if finished
            && let Some((since, changed)) = change
            && tx.ctx.actor != Actor::Owner
        {
            for issue in matches.keys().filter(|id| changed.contains_key(id)) {
                // A merge can leave work in review. Only a move to Done counts.
                let done: Option<(i64, Option<u32>)> = tx.conn.query_row(
                    "SELECT id, after->>'pull' FROM events WHERE issue_id=?1 AND id>?2 AND kind='issue.status'
                     AND after->>'kind'='done' AND before->>'kind'!='done' ORDER BY id DESC LIMIT 1",
                    params![issue, since], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
                let Some((event, pull)) = done else { continue };
                let line: Option<i64> = tx
                    .conn
                    .query_row(
                        "SELECT l.id FROM inbox l JOIN events e ON e.id=l.event_id
                     WHERE l.whose='owner' AND l.issue_id=?1 AND l.event_id>?2 AND l.event_id<=?3
                     AND ((l.kind='finished' AND l.event_id=?3) OR
                          (l.kind='pull_merged' AND e.after->>'number'=?4))
                     ORDER BY l.event_id DESC LIMIT 1",
                        params![issue, since, event, pull],
                        |r| r.get(0),
                    )
                    .optional()?;
                if let Some(line) = line {
                    tx.conn.execute(
                        "UPDATE inbox SET bell_view=?1 WHERE id=?2 AND bell_issue IS NULL
                         AND bell_project IS NULL AND bell_view IS NULL",
                        params![id, line],
                    )?;
                } else {
                    // The last open pull can close after the merge was already reported.
                    inbox::tell_about(
                        tx,
                        InboxKind::Finished,
                        About::issue(*issue).view(id),
                        event,
                    )?;
                }
            }
        }
        if !batch.is_empty() {
            arrived(tx, view, &batch)?;
        }
        let next_quiet =
            times
                .into_iter()
                .flat_map(|all| all.values())
                .filter_map(|&(at, team, project)| {
                    (at > tx.now
                        && view.team.is_none_or(|t| t == team)
                        && view.project.is_none_or(|p| Some(p) == project))
                    .then_some(at)
                });
        let due = now
            .values()
            .flatten()
            .map(|p| p.due)
            .chain(next_quiet)
            // An expired claim can refresh just its own issue before the clock
            // gets to check the rest of the view in this same round.
            .chain(old_due.filter(|&at| timed && only.is_some() && at <= tx.now))
            .min();
        if !dirty && matches.is_empty() {
            if due != old_due || (new_day && change.is_none()) {
                tx.conn.execute(
                    "UPDATE saved_views SET bell_due=?1,bell_day=iif(?2,?3,bell_day) WHERE id=?4",
                    params![due, change.is_none(), day, id],
                )?;
            }
            continue;
        }
        let kept = serde_json::to_string(&now)?;
        tx.conn.execute(
            "UPDATE saved_views SET bell_matches=?1,bell_day=iif(?5,?2,bell_day),bell_due=?3 WHERE id=?4",
            params![kept, day, due, id, baseline || change.is_none()],
        )?;
    }
    Ok(())
}

fn arrived(tx: &Tx, view: &SavedView, batch: &[(i64, i64)]) -> Result<(), CoreError> {
    let issue = (batch.len() == 1).then_some(batch[0].0);
    tx.event(
        "bell.arrived",
        issue,
        Value::Null,
        json!({"view":view.id,"count":batch.len()}),
    )?;
    let event = newest_event(tx.conn)?;
    let about = issue.map(About::issue).unwrap_or_default().view(view.id);
    inbox::tell_anyway(tx, InboxKind::InView, about)?;
    let causes: Vec<_> = batch
        .iter()
        .map(|&(_, cause)| if cause == 0 { event } else { cause })
        .collect();
    tx.conn.execute(
        "UPDATE inbox SET count=?1,events=?2 WHERE whose='owner' AND event_id=?3",
        params![
            i64::try_from(batch.len()).unwrap_or(i64::MAX),
            serde_json::to_string(&causes)?,
            event
        ],
    )?;
    Ok(())
}
