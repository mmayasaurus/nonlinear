//! Taking back what was changed: a whole call at once, whichever line of it somebody
//! points at.
//!
//! Each event goes back by itself, the last one first, because what one of them found is
//! what the one before it left. What was changed again since then is only written over if
//! whoever asks has seen that.

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::slice;

use jiff::Timestamp;
use jiff::tz::TimeZone;
use nonlinear_wire::hex;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};

use crate::accounts::{name_back, todays_names, without_account};
use crate::board::place_in_words;
use crate::claims::{NEEDS_CHECK, holder, status_kind};
use crate::crew_settings::teams_in_words;
use crate::edit::{Purpose, Since, edit_in, now};
use crate::edit_events::name_of;
use crate::edit_issue::{set_proof_level, stays_for_the_owner};
use crate::edit_rules::{Kind, changed_by};
use crate::error::{given_back, losing_words, nobody_changed};
use crate::history::{label_names, one, relation};
use crate::history_fields::{field_words, people};
use crate::inbox;
use crate::issues::{is_there, issue_name};
use crate::label_join::{current_join, held_up_by, lies_in_the_trash, turned_around, worn_again};
use crate::label_names::OWNER_CHECKS;
use crate::labels::{level_since, one_shows, own_level, own_looks};
use crate::moved_issues::{Moving, move_back};
use crate::owner_name::called_again;
use crate::relations::tie_again;
use crate::retired::is_about_an_owner;
use crate::store::{Call, newest_event};
use crate::things::{Thing, begin};
use crate::trash::{Binned, let_go_first, put_in, take_out, turn_around};
use crate::undo_ends::{CLAIM, Marks, claims_over, is_a_claim, proofs_that_go};
use crate::undo_rules::{Way, events_of_step, held_after, verdict_on};
use crate::views::shown;
use crate::{
    Actor, Change, ChangedSince, CoreError, Ctx, Edit, Field, HadIt, MovedIssue, Ms, Store, Tx,
    Undone, What,
};

impl Store {
    /// Takes back what a call did, by the number of any of its events. If something of it was
    /// changed again since then, nothing happens and the refusal says what is there now, what
    /// would be there again and who changed it. Whoever has seen that says yes to it with
    /// `anyway`, which is the mark that came with it, and then it is written over. If it is
    /// something else by then, the answer is the new question. Owner only.
    ///
    /// What an agent went on from can't be taken back, and the refusal says why.
    pub fn undo(&self, ctx: &Ctx, event: i64, anyway: Option<&str>) -> Result<Undone, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can undo changes. Leave a comment if a change should be undone."
                    .into(),
            ));
        }
        self.write(ctx, "undo", &(event, anyway), |tx| undo(tx, event, anyway))
    }

    /// Whether taking back what a call did would change somebody of the crew. Then whoever
    /// keeps the file with the keys has to write it again.
    pub fn undo_changes_the_crew(&self, event: i64) -> Result<bool, CoreError> {
        self.read(|conn| Ok(verdict_on(conn, event)?.is_ok_and(|verdict| verdict.of_the_crew)))
    }
}

/// An event as it is stored.
pub(crate) struct Event {
    pub id: i64,
    pub kind: String,
    pub issue: Option<i64>,
    pub before: Value,
    pub after: Value,
}

impl Event {
    pub(crate) fn read(conn: &Connection, id: i64) -> Result<Event, CoreError> {
        let sql = "SELECT kind, issue_id, before, after FROM events WHERE id = ?1";
        let (kind, issue, before, after): (String, Option<i64>, String, String) =
            conn.query_row(sql, [id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })?;
        Ok(Event {
            id,
            kind,
            issue,
            before: serde_json::from_str(&before)?,
            after: serde_json::from_str(&after)?,
        })
    }
}

const AS_BEFORE: &str = "The previous value is already in place. Nothing changed.";

pub(crate) fn undo(tx: &Tx, event: i64, anyway: Option<&str>) -> Result<Undone, CoreError> {
    let at = newest_event(tx.conn)?;
    let for_event = |id| verdict_on(tx.conn, id)?.map_err(|why| CoreError::Invalid(why.into()));
    let mut verdict = for_event(event)?;
    // The server asks about crew keys before a repeat can get its saved answer.
    if let Some(why) = verdict.check_in_trash {
        return Err(CoreError::NotFound(why));
    }
    let mut joining_again = false;
    if let Some(&(id, _)) = verdict.ways.iter().find(|(_, way)| *way == Way::Joined) {
        let (latest, again) = current_join(tx.conn, &Event::read(tx.conn, id)?, at)?;
        joining_again = again;
        if verdict.ways[0].0 != latest {
            verdict = for_event(latest)?;
        }
    }
    let taking_back = verdict.ways.first().map(|(first, _)| *first);
    // The check can have been taken back or put back by another line already.
    if let Some(first) = taking_back
        && verdict.ways.iter().any(|(_, way)| *way == Way::Verdict)
        && verdict
            .ways
            .iter()
            .all(|(_, way)| matches!(way, Way::Verdict | Way::None))
        && held_after(tx.conn, first, first - 1)? == held_after(tx.conn, first, at)?
    {
        return Ok(Undone {
            events: Vec::new(),
            message: AS_BEFORE.into(),
            over: Vec::new(),
            had: Vec::new(),
            needs_account: Vec::new(),
            moved: Vec::new(),
        });
    }
    reverse(tx, &verdict.ways, taking_back, joining_again, anyway)
}

pub(crate) fn reverse(
    tx: &Tx,
    ways: &[(i64, Way)],
    taking_back: Option<i64>,
    joining_again: bool,
    anyway: Option<&str>,
) -> Result<Undone, CoreError> {
    let at = newest_event(tx.conn)?;
    let call = tx.call.map(|call| Call {
        undoes: taking_back,
        ..call
    });
    let tx = &Tx { call, ..*tx };
    let step: Vec<i64> = ways.iter().map(|(id, _)| *id).collect();
    // The batch counts the inbox and finds its events once, after the whole step.
    let batch = tx.call.is_some_and(|call| call.op == "undo_since");
    let checks_before = if batch {
        Vec::new()
    } else {
        inbox::to_check(tx.conn, false)?
    };
    if ways.iter().any(|(_, way)| *way == Way::Trash) {
        crate::trash::check_restored(tx.conn, &step)?;
    }
    let marks = Marks::of(tx.conn, &step)?;
    // All of what would go, where only a part of it can be shown.
    let mut exact = Vec::new();
    let since = RefCell::default();
    let mut said = Told::default();
    let mut away: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let (mut went_too, mut came_back) = (Vec::new(), Vec::new());
    let mut warnings = BTreeMap::new();
    let mut dates = Vec::new();
    for (id, way) in ways {
        if *way == Way::Trash {
            let_go_first(tx, &Event::read(tx.conn, *id)?)?;
        }
    }
    for (id, way) in ways.iter().rev() {
        let event = Event::read(tx.conn, *id)?;
        if matches!(event.kind.as_str(), "issue.title" | "issue.description")
            && let Some(issue) = event.issue
        {
            warnings.entry(issue).or_insert(None);
        }
        let purpose = Purpose::TakeBack {
            event: *id,
            since: Some(&since),
        };
        match way {
            Way::Canvas => {
                crate::canvas::undo_event(tx, *id, anyway)?;
                said.also.push((None, "Undid the drawing change.".into()));
            }
            Way::Edit(kind) => {
                let mut back = way_back(tx.conn, *kind, &event)?;
                crate::canvas::filed::keep_needed(tx.conn, &mut back, &step)?;
                let level = back
                    .changes
                    .iter_mut()
                    .find(|one| one.field == Field::ProofLevel);
                if let (Some(level), Some(issue)) = (level, event.issue)
                    && level.to != "owner"
                    && stays_for_the_owner(tx.conn, issue, &event)?
                {
                    // Compare and ask about the level the issue will actually get.
                    level.to = json!("owner");
                    if !said.level_stays.contains(&issue)
                        && own_level(tx.conn, issue)?.as_deref() == Some("owner")
                    {
                        said.level_stays.push(issue);
                    }
                }
                let before = newest_event(tx.conn)?;
                edit_in(tx, slice::from_ref(&back), purpose)?;
                if back
                    .changes
                    .iter()
                    .any(|one| matches!(one.field, Field::StartsOn | Field::DueOn))
                {
                    dates.push(back.what.clone());
                }
                // One that was as wanted already isn't spoken of.
                let after = newest_event(tx.conn)?;
                if after > before {
                    said.edited(&back, &event);
                    if event.kind == "issue.owners"
                        && let What::Issue(id) = &back.what
                        && let Some(who) =
                            people(tx.conn, &Event::read(tx.conn, after)?.after["away"])?
                    {
                        let what = if step.len() == 1 { "It" } else { id };
                        away.entry(who).or_default().push(what.to_owned());
                    }
                }
            }
            Way::NoteState => said.also.push((None, crate::notes::take_back(tx, &event)?)),
            Way::Automation => said
                .also
                .push((None, crate::automations::take_back(tx, &event)?)),
            Way::Initiative => said
                .also
                .push((None, crate::initiatives::take_back(tx, &event)?)),
            Way::CycleDates => said
                .also
                .push((None, crate::cycles::take_back(tx, &event)?)),
            Way::HouseRule => said
                .also
                .push((None, crate::house_rules::take_back(tx, &event)?)),
            Way::Template => said
                .also
                .push((None, crate::templates::take_back(tx, &event)?)),
            Way::Update => said
                .also
                .push((None, crate::updates::take_back(tx, &event)?)),
            Way::Milestone => said
                .also
                .push((None, crate::milestones::take_back(tx, &event)?)),
            Way::Triage => said
                .also
                .push((None, crate::triage::take_back(tx, &event)?)),
            Way::Filed => said
                .also
                .push((None, crate::canvas::filed::take_back(tx, &event, &step)?)),
            Way::Review => said
                .also
                .push((None, crate::reviews::take_back(tx, &event)?)),
            Way::Settled => said.also.push((None, crate::votes::take_back(tx, &event)?)),
            Way::Verdict => {
                let put_back = event.kind == "comment.trash";
                let comment = event.after["comment"]
                    .as_i64()
                    .or_else(|| event.before["comment"].as_i64());
                let one = comment
                    .map(|id| Binned::numbered(tx.conn, crate::TrashKind::Comment, id))
                    .transpose()?;
                match (put_back, one) {
                    (true, Some(one)) if one.is_inside() => {
                        take_out(tx, &one.inside()?, &mut went_too)?;
                    }
                    (false, Some(one)) if one.is_outside() => {
                        put_in(tx, &one.outside(tx.conn)?, None)?;
                    }
                    _ => {
                        // The comment was already where undo would put it. Only the verdict changes.
                        let waits = match event.kind.as_str() {
                            "comment.trash" => false,
                            "comment.put_back" => true,
                            _ => event.after["waits"] == true,
                        };
                        tx.event(
                            "check.wait",
                            event.issue,
                            json!({"waits": waits}),
                            json!({"waits": !waits}),
                        )?;
                    }
                }
            }
            Way::Outside => {
                warnings.insert(
                    event.issue.unwrap_or_default(),
                    Some(event.before["outside"] == true),
                );
            }
            // A confirmation has no line of its own. The edit it confirmed
            // may already have been taken back.
            Way::None if event.kind == "issue.outside" => {
                warnings.insert(event.issue.unwrap_or_default(), Some(false));
            }
            // A repeat join works out all the changes together, just like a new join.
            Way::Worn(_) if joining_again => {}
            Way::Worn(kind) => {
                let done = if lies_in_the_trash(tx.conn, &event)? {
                    worn_again(tx, &event).map(|more| went_too.extend(more))
                } else {
                    // The line about the two labels says what this is a part of.
                    let back = way_back(tx.conn, *kind, &event)?;
                    edit_in(tx, &[back], purpose)
                };
                // One of many can hold up all of it, so the refusal says which.
                done.map_err(|why| held_up_by(tx.conn, &event, why))?;
            }
            Way::Joined => {
                let (so, mark) = turned_around(tx, &event, &step, &mut went_too)?;
                said.also.push((None, so));
                exact.extend(mark);
            }
            Way::GitWork => said
                .also
                .push((None, crate::git_work::take_back(tx, &event)?)),
            Way::OfferChoice => said
                .also
                .push((None, crate::offers::take_back(tx, &event)?)),
            Way::CrewTalk => said
                .also
                .push((None, crate::crew_talk::take_back(tx, &event)?)),
            Way::KeepConversations => said
                .also
                .push((None, crate::other_talks::take_back(tx, &event)?)),
            Way::Pause => said.also.push((None, crate::pause::take_back(tx, &event)?)),
            Way::Called | Way::WaitsForMe => {
                let (so, more) = if *way == Way::Called {
                    called_again(tx, &event, at)?
                } else {
                    crate::waits_for_me::take_back(tx, &event, at)?
                };
                said.also.push((None, so));
                went_too.extend(more);
            }
            Way::Wear | Way::Renamed => {
                let (so, more) = if *way == Way::Wear {
                    crate::looks::worn_again(tx, &event, at)?
                } else {
                    crate::looks::named_again(tx, &event, at)?
                };
                said.also.push((None, so));
                went_too.extend(more);
            }
            Way::MovedPage => {
                let (so, more) = crate::pages::moved_back(tx, &event.before, &event.after)?;
                said.also.push((None, so));
                went_too.extend(more);
            }
            Way::NotRelated => {
                let to = event.issue.unwrap_or_default();
                let side = if event.before.is_null() {
                    &event.after
                } else {
                    &event.before
                };
                let from = side["from"].as_i64().unwrap_or_default();
                let target = issue_name(tx.conn, to)?;
                crate::issues::find_issue(tx.conn, &target)?;
                let source = issue_name(tx.conn, from)?;
                // A hidden source can come back. An emptied one must never acquire a tie again.
                if tx.conn.query_row(
                    "SELECT emptied_at IS NOT NULL FROM issues WHERE id = ?1",
                    [from],
                    |row| row.get::<_, bool>(0),
                )? {
                    return Err(CoreError::NotFound(crate::issues::why_hidden(
                        tx.conn, from, &source,
                    )?));
                }
                crate::named_in::except(tx, from, to, !event.before.is_null())?;
                said.also.push((
                    Some(target),
                    format!("Undid the choice about mentions in {source}."),
                ));
            }
            Way::Untie | Way::Tie => {
                let again = *way == Way::Tie;
                let side = if again { &event.before } else { &event.after };
                let hidden = tie_again(tx, side, again)?;
                said.tied(side, again, hidden);
            }
            Way::Account => {
                let (so, more) = name_back(tx, &event, at)?;
                said.also.push((None, so));
                went_too.extend(more);
            }
            Way::Bell => said.also.push((None, crate::bells::take_back(tx, &event)?)),
            Way::View => said
                .also
                .push((None, crate::views_saved::take_back(tx, &event)?)),
            Way::Favorites => said
                .also
                .push((None, crate::favorites::take_back(tx, &event)?)),
            Way::ChatContext => said
                .also
                .push((None, crate::chat_context::take_back(tx, &event)?)),
            Way::SameTool => said
                .also
                .push((None, crate::tools_same::take_back(tx, &event)?)),
            Way::NextFor => said
                .also
                .push((None, crate::next_for::take_back(tx, &event)?)),
            Way::Snooze => said
                .also
                .push((None, crate::snooze::take_back(tx, &event)?)),
            Way::SaveField => said
                .also
                .push((None, crate::own_fields::take_back(tx, &event)?)),
            Way::Fill => said
                .also
                .push((None, crate::own_fields::unfill(tx, &event, &mut went_too)?)),
            Way::Team => said.moving(move_back(tx, &event)?),
            Way::PutBack | Way::Trash | Way::Reason => {
                let back =
                    *way == Way::PutBack || (*way == Way::Reason && event.kind == "comment.trash");
                if back && event.kind == "crew.retire" {
                    came_back.extend(event.before["crew"].as_i64());
                }
                let (so, more) = turn_around(tx, &event, &step, back)?;
                let issue = event.issue.filter(|_| event.kind.starts_with("issue."));
                let issue = issue.map(|issue| issue_name(tx.conn, issue)).transpose()?;
                said.also.push((issue, so));
                went_too.extend(more);
            }
            // Only a return that set the level can take it away again.
            // Someone may since have chosen that same level by hand.
            Way::None if event.kind == "issue.proof_level" => {
                let field = name_of(Field::ProofLevel);
                if event.after["fields"][&field] == "owner"
                    && let Some(issue) = event.issue
                    && own_level(tx.conn, issue)?.as_deref() == Some("owner")
                    && !one_shows(&own_looks(tx.conn, issue)?)
                {
                    let back = &event.before["fields"][&field];
                    if let Some(change) = level_since(tx.conn, issue, event.id, at + 1)? {
                        went_too.push(change.question(
                            tx.conn,
                            issue,
                            Some("owner".into()),
                            value_words(tx.conn, Field::ProofLevel, back)?,
                        )?);
                    }
                    set_proof_level(tx, issue, back)?;
                }
            }
            // Whoever had it doesn't have it again. For who was retired that is said already.
            Way::None => {
                let issue = event.issue.map(|issue| issue_name(tx.conn, issue));
                if !crate::undo_rules::is_of_the_trash(ways)
                    || said.turned(issue.transpose()?.as_deref())
                {
                    said.ended(&event);
                }
            }
            Way::Never => {}
        }
    }
    // Each end has its own event. Only the final pair has to be in order.
    for what in dates {
        crate::edit::check_dates(tx.conn, &crate::things::Thing::find(tx.conn, &what)?)?;
    }
    if !away.is_empty() {
        let mut gifts = Vec::new();
        for (who, mut issues) in away {
            // The undo visited the issues last one first.
            issues.reverse();
            gifts.push(format!("{} won't go back to {who}", issues.join(", ")));
        }
        let words = format!("{} when they return.", gifts.join(" and "));
        said.also.push((None, words));
    }
    // Wait for both fields. An undo can bring outside words back even when
    // the step being undone was an edit by hand.
    for (issue, change) in warnings {
        let mark = match change {
            _ if standing_warning(tx.conn, issue, taking_back)? => true,
            _ if holds_outside_words(tx.conn, issue, taking_back)? => true,
            Some(before) => before,
            None => continue,
        };
        if crate::edit_one::set_outside(tx, issue, mark, &[])? {
            let name = issue_name(tx.conn, issue)?;
            let what = if mark { "Restored" } else { "Removed" };
            said.also.push((
                None,
                format!("{what} the warning about outside text on {name}."),
            ));
        } else if change.is_some() && newest_event(tx.conn)? > at {
            // Redo must check the warning even if it was already on or off.
            crate::edit_one::confirm_outside(tx, issue, mark, &[])?;
        }
    }
    said.ended.reverse();
    let mut over = said.moving_over(tx.conn, at)?;
    over.extend(went_too);
    for one in since.into_inner() {
        // An earlier undo in this batch isn't the person who changed the field.
        let last = tx.call.filter(|_| batch).map_or(at, |call| call.step - 1);
        over.push(changed_since(tx.conn, one, last, &mut exact)?);
    }
    without_places(&mut over);
    let called = |issue| said.called(tx.conn, issue);
    let ended = claims_over(tx.conn, at, called)?;
    for (one, all) in marks.gone(tx.conn, called)? {
        exact.push(all.to_string());
        over.push(one);
    }
    for one in ended {
        exact.push(json!([CLAIM, one.claim]).to_string());
        over.push(one.said);
        said.ended.push((one.issue, one.crew));
    }
    let shown = mark_of(&over, step.first().copied(), exact);
    if !over.is_empty() && anyway != Some(shown.as_str()) {
        return Err(CoreError::ChangedSince {
            changed: over,
            shown,
        });
    }
    let had = said.had_it(tx.conn)?;
    let events = if batch {
        (at + 1..=newest_event(tx.conn)?).collect()
    } else {
        events_of_step(tx.conn, at)?
    };
    // What the owner was told about it isn't so any more, or is so again.
    if !batch && let Some(call) = tx.call {
        inbox::count_anew(tx, call.step, &checks_before)?;
    }
    let message = match events.as_slice() {
        [] if said.level_stays.is_empty() => AS_BEFORE.into(),
        _ => said.message(tx.conn, &had, &over, step.first().copied())?,
    };
    Ok(Undone {
        events,
        needs_account: without_account(tx.conn, &came_back)?,
        message,
        over,
        had,
        moved: said
            .moved
            .iter()
            .map(|moving| moving.moved.clone())
            .collect(),
    })
}

// A redo can put an earlier edit back without changing the warning.
fn standing_warning(
    conn: &Connection,
    issue: i64,
    taking_back: Option<i64>,
) -> Result<bool, CoreError> {
    let mut edits = conn.prepare(
        "SELECT step FROM events WHERE issue_id=?1
         AND kind='issue.outside' AND op='edit'",
    )?;
    for step in edits.query_map([issue], |row| row.get(0))? {
        if crate::undo_rules::last_about(conn, step?, i64::MAX, taking_back)?
            .is_some_and(|(_, holds)| holds)
        {
            return Ok(true);
        }
    }
    Ok(false)
}

fn holds_outside_words(
    conn: &Connection,
    issue: i64,
    taking_back: Option<i64>,
) -> Result<bool, CoreError> {
    if conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM events e JOIN issues i ON i.id = e.issue_id
           WHERE e.issue_id = ?1 AND e.op = 'edit'
             AND ((e.kind = 'issue.title' AND e.after -> 'fields' ->> 'title' = i.title)
               OR (e.kind = 'issue.description'
                   AND e.after -> 'fields' ->> 'description' = i.description))
             AND EXISTS(SELECT 1 FROM events m WHERE m.step = e.step AND m.issue_id = e.issue_id
                   AND m.kind = 'issue.outside' AND m.after ->> 'outside' = 1))",
        [issue],
        |row| row.get(0),
    )? {
        return Ok(true);
    }
    // The first replacement says which words were marked in place. A mark
    // taken back while those words were still there doesn't travel with them.
    let mut marks = conn.prepare(
        "SELECT m.step, r.id FROM events m JOIN issues i ON i.id = m.issue_id
         JOIN events r ON r.id IN (
             (SELECT min(id) FROM events WHERE issue_id = ?1 AND id > m.id
              AND kind = 'issue.title' AND m.after ->> 'title' = 1),
             (SELECT min(id) FROM events WHERE issue_id = ?1 AND id > m.id
              AND kind = 'issue.description' AND m.after ->> 'description' = 1))
         WHERE m.issue_id = ?1 AND m.kind = 'issue.outside' AND m.op = 'edit'
           AND ((r.kind = 'issue.title' AND r.before -> 'fields' ->> 'title' = i.title)
             OR (r.kind = 'issue.description'
                 AND r.before -> 'fields' ->> 'description' = i.description))",
    )?;
    let mut rows = marks.query([issue])?;
    while let Some(row) = rows.next()? {
        let Some((last, holds)) =
            crate::undo_rules::last_about(conn, row.get(0)?, i64::MAX, taking_back)?
        else {
            continue;
        };
        // The next change shows which words were there at the last undo.
        // With no later change, or for this undo, they are the words here now.
        let there = Some(last) == taking_back
            || conn.query_row(
                "SELECT coalesce((SELECT e.before -> 'fields' = r.before -> 'fields'
                     FROM events r JOIN events e ON e.issue_id = r.issue_id AND e.kind = r.kind
                     WHERE r.id = ?1 AND e.id > ?2 ORDER BY e.id LIMIT 1), 1)",
                [row.get::<_, i64>(1)?, last],
                |row| row.get::<_, bool>(0),
            )?;
        if holds || !there {
            return Ok(true);
        }
    }
    Ok(false)
}

// ---- The way back ----

/// The edit that takes an event back: from what is after to what is before.
fn way_back(conn: &Connection, kind: Kind, event: &Event) -> Result<Edit, CoreError> {
    let number = |name: &str| event.after[name].as_i64().unwrap_or_default();
    let what = match kind {
        Kind::Issue => What::Issue(issue_name(conn, event.issue.unwrap_or_default())?),
        Kind::Project => What::Project(number("project")),
        Kind::Team => {
            let sql = "SELECT prefix FROM teams WHERE id = ?1";
            What::Team(one(conn, sql, number("team"))?.unwrap_or_default())
        }
        Kind::Status => What::Status(number("status")),
        Kind::Label => What::Label(number("label")),
        Kind::Crew => What::Crew(number("crew")),
        Kind::Fact => What::Fact(number("brain")),
        Kind::Comment => What::Comment(number("comment")),
        Kind::Canvas => What::Canvas(number("canvas")),
    };
    let none = Map::new();
    let fields = event.after["fields"].as_object().unwrap_or(&none);
    let mut changes = Vec::new();
    for (name, from) in fields {
        let field: Field = serde_json::from_value(json!(name))?;
        let (mut from, mut to) = (from.clone(), event.before["fields"][name].clone());
        if field == Field::Status
            && let (Some(column), Some(expected)) = (
                event.before["column"].as_i64(),
                event.before["kind"].as_str(),
            )
        {
            crate::teams::same_type(conn, column, expected)?;
        }
        if field == Field::DoneMeans {
            with_their_words(conn, event.issue.unwrap_or_default(), &mut to)?;
        }
        if field == Field::Account {
            todays_names(conn, event, &mut from, &mut to)?;
        }
        changes.push(Change { field, from, to });
    }
    Ok(Edit { what, changes })
}

/// A line that an event left as it was has only its number there. If somebody has taken it
/// away since, all that was known of it is where that is told.
fn with_their_words(conn: &Connection, issue: i64, lines: &mut Value) -> Result<(), CoreError> {
    let sql = "SELECT line.value FROM events, json_each(events.before, '$.fields.done_means') line
               WHERE events.issue_id = ?1 AND events.kind = 'issue.done_means'
                 AND line.value ->> 'id' = ?2 AND line.value ->> 'text' IS NOT NULL
                 AND NOT EXISTS(SELECT 1 FROM done_means WHERE id = ?2)
               ORDER BY events.id DESC LIMIT 1";
    for line in lines.as_array_mut().into_iter().flatten() {
        if line.get("text").is_some() {
            continue;
        }
        let gone: Option<String> = conn
            .query_row(sql, params![issue, line["id"].as_i64()], |r| r.get(0))
            .optional()?;
        if let Some(gone) = gone {
            *line = serde_json::from_str(&gone)?;
        }
    }
    Ok(())
}

// ---- What changed since ----

const ONLY_THE_LAST: &str = "By now some of these labels are in a group that allows only one, so \
                             only the last of those";

/// What was there and what is there again, once all has gone back. `newest` is the newest
/// event from before that.
fn changed_since(
    conn: &Connection,
    since: Since,
    newest: i64,
    exact: &mut Vec<String>,
) -> Result<ChangedSince, CoreError> {
    let Since {
        event,
        thing,
        field,
        now: mut was,
    } = since;
    let mut back = match field {
        Field::Order => json!(place_in_words(conn, thing.id)?),
        Field::Teams => json!(teams_in_words(conn, &thing)?),
        // The line that it was about.
        Field::WhoChecks => crate::team_settings::who_checks_line(conn, &thing, &was)?,
        _ => now(conn, &thing, field)?,
    };
    let (by, at) = who_changed(conn, [event, newest], &thing, field)?;
    let words = |value| value_words(conn, field, value);
    let also = match field {
        // Nobody has put another one on or taken one off, so it is about their groups.
        Field::Labels if by.is_none() => Some(format!("{ONLY_THE_LAST} would be on.")),
        Field::DoneMeans => {
            // Giving the same proof again at another time changes nothing that would go.
            for side in [&mut was, &mut back] {
                for line in side.as_array_mut().into_iter().flatten() {
                    if let Some(met) = line["met"].as_object_mut() {
                        met.remove("at");
                    }
                }
            }
            // The words shown can be cut short. Only what actually changes needs
            // a yes, even if another agent proves an untouched line meanwhile.
            let different = |a: &Value, b: &Value| {
                let others = b.as_array().map_or(&[][..], Vec::as_slice);
                a.as_array()
                    .into_iter()
                    .flatten()
                    .enumerate()
                    .filter(|(i, line)| b.get(*i) != Some(*line))
                    // As in set_lines, a line that only moves keeps its proof.
                    .map(|(i, line)| {
                        if others.contains(line) {
                            json!([i, line["id"]])
                        } else {
                            json!([i, line])
                        }
                    })
                    .collect::<Vec<_>>()
            };
            let also = proofs_that_go(conn, &was, &back)?;
            // A proof file can have gone to the trash since the question was shown.
            exact.push(
                json!([
                    thing.id,
                    thing.name,
                    different(&was, &back),
                    different(&back, &was),
                    also
                ])
                .to_string(),
            );
            also
        }
        // The same name on both sides: only when each check was tells them apart.
        Field::CheckedBy if was == back && !was.is_null() => {
            let times = checks_around(conn, &thing, newest)?;
            Some(both_checks(times, &TimeZone::system()))
        }
        _ => losing_words(&was),
    };
    let now = words(&was)?;
    let back = words(&back)?;
    // A neighbour can move without anybody touching this issue. The lines above
    // have their own mark, since the last proof may be on a line that stays.
    if !matches!(field, Field::Order | Field::DoneMeans) {
        if let Some(value) = was.as_object_mut() {
            value.remove("at");
            value.remove("finished_at");
            value.remove("flagged_at");
        }
        exact.push(json!([thing.name, field, was]).to_string());
    }
    if field == Field::CheckedBy {
        // The same person can have checked it again since, which moves only its day.
        let sql = "SELECT max(id) FROM events
                   WHERE id <= ?1 AND kind = 'brain.checked_by' AND after ->> 'brain' = ?2";
        let last: Option<i64> = conn.query_row(sql, [newest, thing.id], |r| r.get(0))?;
        exact.push(json!([thing.id, field, last]).to_string());
    }
    Ok(ChangedSince {
        field: Some(field),
        called: field.called().into(),
        now,
        back,
        by,
        at,
        also,
        what: thing.name,
    })
}

/// When a fact was checked: as it was before this step, and as it is again now. `newest` is the
/// newest event from before the step. An older check can have no time, and then there is none here.
fn checks_around(
    conn: &Connection,
    fact: &Thing,
    newest: i64,
) -> Result<[Option<Ms>; 2], CoreError> {
    let sql = "SELECT before ->> 'checked_at' FROM events
               WHERE id > ?1 AND kind = 'brain.checked_by' AND after ->> 'brain' = ?2
               ORDER BY id LIMIT 1";
    let was: Option<Option<Ms>> = conn
        .query_row(sql, [newest, fact.id], |r| r.get(0))
        .optional()?;
    Ok([was.flatten(), fact.column(conn, "checked_at")?.as_i64()])
}

/// Says when both checks were, for whoever has to pick one of two with the same name. By the
/// calendar and never "today", because the mark of the question has these words in it.
fn both_checks([now, back]: [Option<Ms>; 2], zone: &TimeZone) -> String {
    let zoned = |at: Ms| {
        let at = Timestamp::from_millisecond(at).ok()?;
        Some(at.to_zoned_datetime(zone.clone()))
    };
    let at = [now, back].map(|at| at.and_then(zoned));
    // The day is enough, unless both were on the same one.
    let forms = ["%-d %B %Y", "%-d %B %Y at %H:%M", "%-d %B %Y at %H:%M:%S"];
    let said = |form| {
        at.each_ref()
            .map(|at| at.as_ref().map(|at| at.strftime(form).to_string()))
    };
    let differ = forms.into_iter().map(said).find(|[now, back]| now != back);
    let [now, back] = differ.unwrap_or_else(|| said(forms[2]));
    let was =
        |at: Option<String>| at.map_or("has no known date".into(), |at| format!("is from {at}"));
    format!(
        "The current check {}. The check you’d restore {}.",
        was(now),
        was(back)
    )
}

/// A short mark of what somebody is asked about, so that a yes says what it is a yes to: this
/// list, before this step is taken back. `step` is the first event of that step, because two
/// steps can lead to the same list.
///
/// The order of the list says nothing, and neither does the time of a change, because the same
/// question can be asked twice.
///
/// `exact` is what the list can't show: the whole of every value that would be written over,
/// with the proof under each line and the version of its file, and the number of each claim
/// that would end. The same agent can have the issue again by now, and that is another claim
/// than the one that was shown. The number of the last check of a fact is in it for the same
/// reason. No time says that, because a clock can go back.
///
/// Where an issue stands by now is shown and isn't part of the mark. Where it would go is.
pub(crate) fn mark_of(over: &[ChangedSince], step: Option<i64>, mut exact: Vec<String>) -> String {
    let one = |one: &ChangedSince| {
        let ChangedSince {
            what,
            field,
            called,
            now,
            back,
            by,
            at: _,
            also,
        } = one;
        // Nothing of that is lost when it goes back, as above.
        let now = now.as_ref().filter(|_| *field != Some(Field::Order));
        json!([what, field, called, now, back, by, also]).to_string()
    };
    exact.extend(
        over.iter()
            .filter(|change| change.field != Some(Field::DoneMeans))
            .map(one),
    );
    exact.sort_unstable();
    hex(&Sha256::digest(json!([step, exact]).to_string())[..8])
}

/// Leaves out the places that say nothing. An issue that has another status by now isn't where
/// it was put either. And one can stand in another column just as it will stand there then.
fn without_places(over: &mut Vec<ChangedSince>) {
    let moved: Vec<String> = over
        .iter()
        .filter(|one| one.field == Some(Field::Status))
        .map(|one| one.what.clone())
        .collect();
    over.retain(|one| {
        one.field != Some(Field::Order) || (one.now != one.back && !moved.contains(&one.what))
    });
}

/// A value as an edit takes it, in words.
pub(crate) fn value_words(
    conn: &Connection,
    field: Field,
    value: &Value,
) -> Result<Option<String>, CoreError> {
    let words = match field {
        Field::Status => {
            let status = value.get("status").unwrap_or(value).as_i64();
            one(
                conn,
                "SELECT name FROM statuses WHERE id = ?1",
                status.unwrap_or_default(),
            )?
        }
        Field::Labels => label_names(conn, value)?,
        // These two are in words already, if somebody is asked about them.
        Field::Order => value.as_str().map(str::to_owned),
        Field::Teams if value.is_string() => value.as_str().map(str::to_owned),
        // With how many would lose a label, it is an object.
        Field::Group | Field::PickOne if value.is_object() => {
            field_words(conn, field, &value[name_of(field)])?
        }
        _ => field_words(conn, field, value)?,
    };
    Ok(words.map(|words| given_back(&words)))
}

type WhoAndWhen = (Option<String>, Option<Ms>);

/// Who made something what it was, between these two events.
pub(crate) fn who_changed(
    conn: &Connection,
    [event, last]: [i64; 2],
    thing: &Thing,
    field: Field,
) -> Result<WhoAndWhen, CoreError> {
    // A move to another team changes these too, and a proof changes a line. So does a check that
    // passes.
    let also: &[&str] = match field {
        Field::Status
        | Field::Order
        | Field::Project
        | Field::Milestone
        | Field::Cycle
        | Field::Labels => &["issue.team"],
        Field::DoneMeans => &["proof.add", "check.pass"],
        _ => &[],
    };
    let (name, _) = thing.kind.in_events();
    let sql = format!(
        "SELECT actor, at FROM events made
               WHERE id > ?1 AND id <= ?6 AND (after -> 'fields' -> ?2 IS NOT NULL
                       OR (kind IN (SELECT value FROM json_each(?3))
                           AND (kind != 'check.pass' OR json_array_length(after, '$.ids') > 0)))
                 AND iif(?4 = 'issue', issue_id, after ->> ?4) = ?5
                 AND (?2 <> 'who_checks' OR EXISTS (
                     SELECT 1 FROM events it WHERE it.id = ?1 AND {}))
               ORDER BY id DESC LIMIT 1",
        crate::edit::SAME_CHECK_LINE
    );
    let also = json!(also).to_string();
    let values = params![event, name_of(field), also, name, thing.id, last];
    let found: Option<(String, Ms)> = conn
        .query_row(&sql, values, |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    Ok(match found {
        Some((actor, at)) => (Some(shown(conn, actor)?), Some(at)),
        None => (None, None),
    })
}

// ---- What is said of it ----

/// What was done, for the sentence that says it.
#[derive(Default)]
struct Told {
    /// What was edited, and which field the event was about.
    edited: Vec<(What, Field)>,
    /// What is so again, or isn't any more. With the ID of an issue that came out of the trash
    /// or went there.
    also: Vec<(Option<String>, String)>,
    moved: Vec<Moving>,
    /// The issues that keep the owner's level, because the label for that is on.
    level_stays: Vec<i64>,
    /// Whose claims had ended, by the numbers of the issue and of the crew member.
    ended: Vec<(i64, i64)>,
}

impl Told {
    fn edited(&mut self, back: &Edit, event: &Event) {
        if let Some((_, field)) = changed_by(&event.kind) {
            let one = (back.what.clone(), field);
            if !self.edited.contains(&one) {
                self.edited.push(one);
            }
        }
    }

    fn tied(&mut self, side: &Value, again: bool, hidden: Option<String>) {
        if let Some(mut tie) = relation(side, !again) {
            tie.push_str(if again { " again." } else { "." });
            if let Some(issue) = hidden {
                tie.push_str(&format!(
                    " You won't see the relationship until {issue} is restored from Trash."
                ));
            }
            // It stands on both issues.
            let tie = (None, tie);
            if !self.also.contains(&tie) {
                self.also.push(tie);
            }
        }
    }

    /// Whether this issue came out of the trash or went there.
    fn turned(&self, issue: Option<&str>) -> bool {
        issue.is_some() && self.also.iter().any(|(it, _)| it.as_deref() == issue)
    }

    fn moving(&mut self, moving: Moving) {
        self.moved.push(moving);
    }

    fn ended(&mut self, event: &Event) {
        if event.kind == "claim.end"
            && let (Some(issue), Some(crew)) = (event.issue, event.before["crew"].as_i64())
        {
            self.ended.push((issue, crew));
        }
    }

    /// What an issue is called until this is saved. One that went back to another team has
    /// another ID by now.
    fn called(&self, conn: &Connection, issue: i64) -> Result<String, CoreError> {
        let name = issue_name(conn, issue)?;
        let mut moved = self.moved.iter().map(|moving| &moving.moved);
        Ok(match moved.find(|moved| moved.to == name) {
            Some(moved) => moved.from.clone(),
            None => name,
        })
    }

    /// What had changed on an issue in the team that it came back from.
    fn moving_over(
        &mut self,
        conn: &Connection,
        last: i64,
    ) -> Result<Vec<ChangedSince>, CoreError> {
        let mut over = Vec::new();
        for moving in &mut self.moved {
            for one in moving.over.drain(..) {
                let field = one.field.unwrap_or(Field::Order);
                let thing = Thing::find(conn, &What::Issue(moving.moved.to.clone()))?;
                let (by, at) = who_changed(conn, [moving.event, last], &thing, field)?;
                over.push(ChangedSince { by, at, ..one });
            }
        }
        Ok(over)
    }

    /// Those that nobody has now, unless they are in the trash.
    fn had_it(&self, conn: &Connection) -> Result<Vec<HadIt>, CoreError> {
        let mut had = Vec::new();
        for (issue, crew) in &self.ended {
            if is_there(conn, *issue)? && holder(conn, *issue)?.is_none() {
                let id =
                    conn.query_row("SELECT status_id FROM issues WHERE id=?1", [issue], |r| {
                        r.get(0)
                    })?;
                let status = crate::teams::status_numbered(conn, id)?;
                had.push(HadIt {
                    issue: issue_name(conn, *issue)?,
                    status: if status.outside {
                        nonlinear_wire::status_word(&status.kind).into()
                    } else {
                        status.name
                    },
                    crew: shown(conn, Actor::Crew(*crew).author()?)?,
                });
            }
        }
        Ok(had)
    }

    fn message(
        &self,
        conn: &Connection,
        had: &[HadIt],
        over: &[ChangedSince],
        step: Option<i64>,
    ) -> Result<String, CoreError> {
        let mut said = Vec::new();
        // Redo can put an issue back in Trash with its project or team after
        // moving it out of the status it had while claimed. It still has an ID.
        let about = |what: &What| -> Result<String, CoreError> {
            match what {
                What::Issue(id) => Ok(crate::issues::known_issue(conn, id)?.0.name),
                _ => Ok(Thing::find(conn, what)?.name),
            }
        };
        // One that somebody had is spoken of below, and one that came out of the trash or went
        // there too.
        let is_had = |issue: &str| had.iter().any(|had| had.issue == issue);
        let spoken_of = |what: &What| match what {
            What::Issue(issue) => is_had(issue) || self.turned(Some(issue)),
            _ => false,
        };
        let edited: Vec<_> = self
            .edited
            .iter()
            .filter(|(what, _)| !spoken_of(what))
            .collect();
        match edited.as_slice() {
            [] => {}
            [(what, field)] => said.push(format!(
                "Undid the change to the {} of {}.",
                field.called(),
                about(what)?
            )),
            [(what, field), rest @ ..] => {
                let same_field = rest.iter().all(|(_, other)| other == field);
                let issues = edited
                    .iter()
                    .all(|(what, _)| matches!(what, What::Issue(_)));
                said.push(if same_field && issues {
                    format!(
                        "Undid the change to the {} of {} issues.",
                        field.called(),
                        edited.len()
                    )
                } else if rest.iter().all(|(other, _)| other == what) {
                    format!("Undid {} changes to {}.", edited.len(), about(what)?)
                } else {
                    format!("Undid {} changes.", edited.len())
                });
            }
        }
        let also = self.also.iter();
        let also = also.filter(|(issue, _)| !issue.as_deref().is_some_and(is_had));
        said.extend(also.map(|(_, so)| so.clone()));
        for moving in &self.moved {
            let MovedIssue { from, to, .. } = &moving.moved;
            said.push(format!("{from} is {to} again."));
        }
        for HadIt {
            issue,
            status,
            crew,
        } in had
        {
            said.push(format!(
                "{issue} is back in {status}. Nobody is working on it now: {crew} had it before."
            ));
        }
        // The verdict changed neither the status nor who has the issue now.
        let check: Option<(String, i64, bool)> = conn
            .query_row(
                "WITH RECURSIVE back(step, undoes, again) AS (
                 SELECT step, undoes, 0 FROM events WHERE id = ?1
                 UNION SELECT e.step, e.undoes, NOT again FROM back
                       JOIN events e ON e.id = back.undoes)
             SELECT e.actor, e.issue_id, again FROM back JOIN events e ON e.id = back.step
             WHERE e.op = 'check'",
                [step],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        if let Some((actor, issue, again)) = check
            && self.edited.is_empty()
            && self.moved.is_empty()
            && self.also.is_empty()
        {
            let who = shown(conn, actor)?;
            let id = issue_name(conn, issue)?;
            let action = if again { "Put back" } else { "Took back" };
            said = vec![format!("{action} {who}'s check of {id}.")];
            if !again && status_kind(conn, issue)? == NEEDS_CHECK && holder(conn, issue)?.is_none()
            {
                said.push("It waits for a check as before.".into());
            }
        }
        // One in the trash isn't anywhere that it could be back in.
        for one in over.iter().filter(|one| is_a_claim(one)) {
            if let (true, Some(crew)) = (self.turned(Some(&one.what)), &one.by) {
                said.push(format!("The claim of {crew} on {} ended.", one.what));
            }
        }
        // Who had an issue or owned one is said already.
        let written_over = |one: &&ChangedSince| {
            !is_a_claim(one) && !is_about_an_owner(one) && !nobody_changed(one)
        };
        for one in over.iter().filter(written_over) {
            let was = one.now.as_deref().map(|now| {
                let end = if now.ends_with(['.', '!', '?', '…']) {
                    ""
                } else {
                    "."
                };
                format!(" The value was “{now}”{end}")
            });
            let (what, was) = (begin(&one.what), was.unwrap_or_default());
            said.push(match one.field {
                Some(Field::NotStuck) if one.back.is_none() => {
                    format!("{what} was later marked as stuck. Undo cleared that flag.{was}")
                }
                _ => format!("Undo overwrote a later edit ({what}, {}).{was}", one.called),
            });
        }
        let with_more = |fields: &[Field]| {
            let mut also = over.iter().filter(|one| one.also.is_some());
            also.any(|one| one.field.is_some_and(|field| fields.contains(&field)))
        };
        if with_more(&[Field::Group, Field::PickOne]) {
            said.push(
                "Where there was more than one label of that group, only the one that was put on \
                 last is still on."
                    .into(),
            );
        }
        if with_more(&[Field::Labels]) {
            said.push(format!("{ONLY_THE_LAST} is on."));
        }
        for issue in &self.level_stays {
            // A move that went back after that can have taken both along.
            if !one_shows(&own_looks(conn, *issue)?) {
                continue;
            }
            said.push(format!(
                "The level of proof of {} stays, because the label \"{OWNER_CHECKS}\" is on.",
                issue_name(conn, *issue)?
            ));
        }
        Ok(said.join(" "))
    }
}

#[cfg(test)]
#[path = "undo_tests.rs"]
mod undo_tests;
