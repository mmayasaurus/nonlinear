//! A suggestion belongs to one completed answer. Only a separate owner request
//! can act on it, naming the checked lines and titles for a list of issues.

use std::collections::{HashMap, HashSet};

use nonlinear_wire::{
    ChatOffer, FoundInNotes, LikeIssue, NoteOrder, NoteTaken, NotesView, OfferState, OfferTaken,
    OfferView, OfferWords, Offered, Proposal, ProposedIssue,
};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde_json::{Value, json};

use crate::chats::owner_only;
use crate::claims::{self, Ending, holder, may_work_in};
use crate::edit::{Purpose, edit_in};
use crate::issues::{Found, clean_title, find_issue, fits_description};
use crate::orchestrator::chat_project;
use crate::people::person;
use crate::sizes::{AT_ONCE, with_commas};
use crate::store::newest_event;
use crate::teams::first_status;
use crate::trash::{Binned, nobody_works_there, put_in};
use crate::undo_rules::{Verdict, events_of_step, step_of, why_not_in_history};
use crate::{Change, CoreError, Ctx, Edit, Field, Ms, NewIssue, Store, TrashKind, Tx, What};

const DAY: Ms = 24 * 60 * 60 * 1000;

pub(crate) fn too_many(proposal: &Proposal) -> Option<usize> {
    match proposal {
        Proposal::Issues(lines) if lines.len() > AT_ONCE => Some(lines.len()),
        _ => None,
    }
}

/// A bad suggestion doesn't cost the owner the answer. Both are saved in
/// the transaction that finishes it, under the same chat.answer event.
pub(crate) fn propose(
    tx: &Tx,
    project: i64,
    chat: i64,
    answer: i64,
    mut proposal: Proposal,
) -> Result<bool, CoreError> {
    let conn = tx.conn;
    let Some(asked) = conn
        .query_row(
            "SELECT o.id FROM chat_said a JOIN chat_said o ON o.id=a.answers
             WHERE a.id=?1 AND a.chat_id=?2 AND a.said_by='model' AND a.state='whole'
               AND o.chat_id=?2 AND o.said_by='owner' AND o.state='whole'",
            (answer, chat),
            |r| r.get::<_, i64>(0),
        )
        .optional()?
    else {
        return Ok(false);
    };
    if let Some(count) = too_many(&proposal) {
        crate::chat_says::add_note(
            tx,
            chat,
            &format!(
                "This proposal has {} issues. At most {} can be created at once. Ask for them in parts.",
                with_commas(count),
                with_commas(AT_ONCE)
            ),
        )?;
        return Ok(true);
    }
    let (issue, event) = match &mut proposal {
        Proposal::Issues(lines) => {
            if !from_owner(conn, chat, asked, lines)? {
                return Ok(false);
            }
            proposed_estimates(conn, project, lines)?;
            (None, None)
        }
        Proposal::Trash { issue, .. }
        | Proposal::MarkDone { issue, .. }
        | Proposal::GiveTo { issue, .. }
        | Proposal::EndClaim { issue, .. } => {
            let target = match find_issue(conn, issue) {
                Err(CoreError::Invalid(_) | CoreError::NotFound(_)) => return Ok(false),
                other => other?,
            };
            if target.name != *issue || !in_project(conn, chat, project, &target)? {
                return Ok(false);
            }
            if details(conn, &target, &proposal, project, tx.now)?.is_none() {
                return Ok(false);
            }
            conn.execute(
                "UPDATE chat_offers SET state=CASE WHEN state='open' THEN 'over' ELSE state END,
                     choice_event=NULL WHERE issue_id=?1 AND state IN ('open','left')",
                [target.id],
            )?;
            (Some(target.id), Some(newest_event(conn)?))
        }
    };
    conn.execute(
        "INSERT INTO chat_offers(answer, chat_id, offered_at, proposal, issue_id, issue_event)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            answer,
            chat,
            tx.now,
            serde_json::to_string(&proposal)?,
            issue,
            event
        ],
    )?;
    Ok(true)
}

/// Check both when the proposal arrives and when the owner reviews or accepts it.
/// An estimate left out while the scale is off must not appear if it is turned on later.
fn proposed_estimates(
    conn: &Connection,
    project: i64,
    lines: &mut [ProposedIssue],
) -> Result<(i64, nonlinear_wire::Estimates), CoreError> {
    let team = conn.query_row("SELECT team_id FROM projects WHERE id=?1", [project], |r| {
        r.get(0)
    })?;
    let estimates = crate::estimates::of_team(conn, team)?;
    for line in lines {
        line.estimate = line.estimate.filter(|&size| {
            estimates.scale != nonlinear_wire::Scale::Off && estimates.allows(size)
        });
    }
    Ok((team, estimates))
}

/// An earlier message can hold the notes for a later question. A message
/// waiting behind this one cannot, even when its ID precedes the answer's.
fn from_owner(
    conn: &Connection,
    chat: i64,
    asked: i64,
    lines: &[ProposedIssue],
) -> Result<bool, CoreError> {
    if lines.is_empty() {
        return Ok(false);
    }
    let mut missing = HashSet::new();
    for line in lines {
        if clean_title(&line.title).is_err()
            || crate::chat_says::says_nothing(&line.sentence)
            || fits_description(&line.sentence).is_err()
        {
            return Ok(false);
        }
        missing.insert(nonlinear_wire::normalized_lines(&line.sentence));
    }
    let mut messages = conn.prepare(
        "SELECT id, words, plan_notes FROM chat_said WHERE chat_id=?1 AND id<=?2
         AND said_by='owner' AND state='whole' ORDER BY id DESC",
    )?;
    let mut rows = messages.query((chat, asked))?;
    while let Some(row) = rows.next()? {
        let text: String = row.get(1)?;
        let text = nonlinear_wire::normalized_lines(&text);
        missing.retain(|sentence| !text.contains(sentence));
        // An import is about this exact text, even in an old conversation.
        if missing.is_empty() || (row.get::<_, bool>(2)? && row.get::<_, i64>(0)? == asked) {
            return Ok(missing.is_empty());
        }
    }
    Ok(false)
}

fn in_project(
    conn: &Connection,
    chat: i64,
    project: i64,
    issue: &Found,
) -> Result<bool, CoreError> {
    let lead = conn
        .query_row(
            "SELECT c.lead_crew FROM chats c JOIN issues i ON i.project_id=c.lead_project
             WHERE c.id=?1 AND i.id=?2 AND c.lead_project=?3",
            (chat, issue.id, project),
            |r| r.get(0),
        )
        .optional()?;
    match lead {
        Some(crew) => crate::access::leads(conn, crew, issue),
        None => Ok(false),
    }
}

impl Store {
    pub fn offers(&self, ctx: &Ctx, chat: i64) -> Result<Vec<ChatOffer>, CoreError> {
        owner_only(ctx)?;
        self.read(|conn| {
            let row = crate::chats::there(conn, chat)?.row;
            let Some(project) = row.lead_project else {
                return Ok(Vec::new());
            };
            // Like the rest of this chat, a suggestion stays readable after
            // the role changes. Only a current role can still offer a choice.
            let active = match crate::chats::check_lead(conn, &row) {
                Err(CoreError::Forbidden(_)) => false,
                other => {
                    other?;
                    true
                }
            };
            let mut statement =
                conn.prepare(&format!("{READ} WHERE chat_id=?1 ORDER BY answer"))?;
            let mut rows = statement.query([chat])?;
            let now = self.now();
            let mut offers = Vec::new();
            while let Some(row) = rows.next()? {
                offers.push(view(conn, row, project, now, active)?);
            }
            Ok(offers)
        })
    }

    pub fn leave_offer(&self, ctx: &Ctx, id: i64, seal: &str) -> Result<i64, CoreError> {
        owner_only(ctx)?;
        self.write(ctx, "leave_offer", &(id, seal), |tx| {
            let (chat, _) = as_shown(tx, id, seal)?;
            decide(tx, chat, id, true)
        })
    }

    pub fn take_offer(
        &self,
        ctx: &Ctx,
        id: i64,
        seal: &str,
        taken: Vec<NoteTaken>,
    ) -> Result<OfferTaken, CoreError> {
        owner_only(ctx)?;
        self.write(ctx, "take_offer", &(id, seal, &taken), |tx| {
            let (chat, what) = as_shown(tx, id, seal)?;
            let since = newest_event(tx.conn)?;
            let ends_claim = matches!(what, Offered::EndClaim { .. });
            let issues = match what {
                Offered::MakeIssues { issues } => {
                    let chosen = selected(issues, &taken)?;
                    crate::issues::from_notes(tx, &chosen)?
                }
                _ if !taken.is_empty() => {
                    return Err(CoreError::Invalid(
                        "This offer has no list of issues.".into(),
                    ));
                }
                Offered::Trash { issue } => {
                    let one = Binned::find(tx.conn, TrashKind::Issue, &issue)?.outside(tx.conn)?;
                    nobody_works_there(tx.conn, std::slice::from_ref(&one), &[])?;
                    put_in(tx, &one, None)?;
                    vec![issue]
                }
                Offered::MarkDone { issue } => {
                    crate::issues::status_by_hand(tx, &issue, "done")?;
                    vec![issue]
                }
                Offered::GiveTo { issue, crew } => {
                    let name = person(tx.conn, &json!(crew))?.can_be_chosen()?.name;
                    let edit = Edit {
                        what: What::Issue(issue.clone()),
                        changes: vec![Change {
                            field: Field::Owners,
                            from: Value::Null,
                            to: json!({"add": [name]}),
                        }],
                    };
                    edit_in(tx, &[edit], Purpose::Change)?;
                    vec![issue]
                }
                Offered::EndClaim { issue } => {
                    let one = find_issue(tx.conn, &issue)?;
                    let claim = holder(tx.conn, one.id)?.ok_or_else(changed)?;
                    claims::end(tx, &claim, Ending::Owner, None)?;
                    vec![issue]
                }
            };
            crate::chats::said_of(tx, "chat.took_offer", chat)?;
            let events = if ends_claim {
                Vec::new()
            } else {
                events_of_step(tx.conn, since)?
            };
            let result = OfferTaken { issues, events };
            tx.conn.execute(
                "UPDATE chat_offers SET state='taken', taken=?1 WHERE answer=?2",
                (serde_json::to_string(&result)?, id),
            )?;
            Ok(result)
        })
    }
}

fn decide(tx: &Tx, chat: i64, answer: i64, left: bool) -> Result<i64, CoreError> {
    let side = |left: bool| json!({"chat": chat, "answer": answer, "left": left});
    tx.event("chat.offer_choice", None, side(!left), side(left))?;
    let event = newest_event(tx.conn)?;
    tx.conn.execute(
        "UPDATE chat_offers SET state=?1, choice_event=?2 WHERE answer=?3",
        (if left { "left" } else { "open" }, event, answer),
    )?;
    Ok(event)
}

/// Reopening is a fresh review. No action is taken, and a newer proposal,
/// decision or expired role cannot be bypassed by undoing a previous choice.
pub(crate) fn take_back(tx: &Tx, event: &crate::undo::Event) -> Result<String, CoreError> {
    let chat = event.after["chat"].as_i64().ok_or_else(changed)?;
    let id = event.after["answer"].as_i64().ok_or_else(changed)?;
    let left = event.before["left"].as_bool().ok_or_else(changed)?;
    let project = chat_project(tx.conn, chat)?;
    let state = if left { "open" } else { "left" };
    if !tx.conn.prepare_cached(
        "SELECT 1 FROM chat_offers WHERE answer=?1 AND chat_id=?2 AND choice_event=?3 AND state=?4"
    )?.exists((id, chat, event.id, state))? {
        return Err(changed());
    }
    decide(tx, chat, id, left)?;
    if left {
        return Ok("Declined the proposal.".into());
    }
    let mut statement = tx.conn.prepare(&format!("{READ} WHERE answer=?1"))?;
    let mut rows = statement.query([id])?;
    let row = rows.next()?.ok_or_else(changed)?;
    if let OfferState::Over(why) = view(tx.conn, row, project, tx.now, true)?.offer.state {
        return Err(CoreError::Invalid(why));
    }
    Ok("Reopened the proposal for review.".into())
}

fn selected(issues: Vec<NewIssue>, taken: &[NoteTaken]) -> Result<Vec<NewIssue>, CoreError> {
    if taken.is_empty() {
        return Err(CoreError::Invalid(
            "Select at least one issue to create.".into(),
        ));
    }
    let mut titles: HashMap<_, _> = taken.iter().map(|t| (t.key.as_str(), &t.title)).collect();
    let mut chosen = Vec::new();
    for (index, mut issue) in issues.into_iter().enumerate() {
        if let Some(title) = titles.remove(index.to_string().as_str()) {
            issue.title = title.clone();
            chosen.push(issue);
        }
    }
    // Neither a missing key nor a repeated one can be silently accepted.
    if chosen.len() != taken.len() {
        return Err(changed());
    }
    Ok(chosen)
}

fn changed() -> CoreError {
    CoreError::Invalid("This offer has changed. Look at it again before deciding.".into())
}

const READ: &str = "SELECT answer, chat_id, offered_at, proposal, issue_id, issue_event, state, taken, choice_event FROM chat_offers";

/// Check in the same transaction as the choice, including the exact claim and
/// any likely duplicates that the owner saw. A second window can't take it too.
fn as_shown(tx: &Tx, id: i64, seal: &str) -> Result<(i64, Offered), CoreError> {
    let mut statement = tx.conn.prepare(&format!("{READ} WHERE answer=?1"))?;
    let mut rows = statement.query([id])?;
    let row = rows.next()?.ok_or_else(changed)?;
    let chat = row.get(1)?;
    let project = chat_project(tx.conn, chat)?;
    let shown = view(tx.conn, row, project, tx.now, true)?;
    match shown.offer.state {
        OfferState::Open if seal == shown.seal => Ok((chat, shown.offer.what)),
        OfferState::Over(why) => Err(CoreError::Invalid(why)),
        _ => Err(changed()),
    }
}

fn view(
    conn: &Connection,
    row: &Row<'_>,
    project: i64,
    now: Ms,
    active: bool,
) -> Result<ChatOffer, CoreError> {
    let answer = row.get(0)?;
    let chat = row.get(1)?;
    let at: Ms = row.get(2)?;
    let proposal: Proposal = serde_json::from_str(&row.get::<_, String>(3)?)?;
    let issue: Option<i64> = row.get(4)?;
    let since: Option<i64> = row.get(5)?;
    let choice: Option<i64> = row.get(8)?;
    let stored: String = row.get(6)?;
    // Check a possible reopening just as take_back does, then show the decision as left.
    let state = match stored.as_str() {
        "taken" => OfferState::Taken,
        "left" if choice.is_none() => OfferState::Left,
        "over" if since.is_none() => {
            OfferState::Over("This offer is from a backup. Ask for a new suggestion.".into())
        }
        "over" => OfferState::Over("There’s a newer offer for this issue.".into()),
        _ if !active => {
            OfferState::Over("This chat no longer has the project’s orchestrator.".into())
        }
        _ if now.saturating_sub(at) >= DAY => OfferState::Over("This offer is a day old.".into()),
        _ => OfferState::Open,
    };
    let taken: Option<OfferTaken> = row
        .get::<_, Option<String>>(7)?
        .as_deref()
        .map(serde_json::from_str)
        .transpose()?;
    let mut undo_event = None;
    let undone = if let Some(&event) = taken.as_ref().and_then(|t| t.events.first())
        && let Some(Some(step)) = step_of(conn, event)?
    {
        let verdict = Verdict::of(conn, step)?;
        if why_not_in_history(Some(&verdict), event).is_none() {
            undo_event = Some(event);
        }
        verdict.undone_by.is_some()
    } else {
        false
    };
    let mut offer = OfferView {
        id: answer,
        what: Offered::MakeIssues { issues: Vec::new() },
        title: None,
        words: OfferWords {
            button: String::new(),
            says: String::new(),
        },
        why: String::new(),
        state,
    };
    let mut notes = None;
    if let Some(id) = issue {
        let (what, why) = action(&proposal)?;
        offer.what = what;
        offer.why = why;
        let (team, title) =
            conn.query_row("SELECT team_id, title FROM issues WHERE id=?1", [id], |r| {
                Ok((r.get(0)?, r.get::<_, String>(1)?))
            })?;
        offer.title = (!title.is_empty()).then_some(title);
        if offer.state == OfferState::Open {
            let since = since.ok_or_else(changed)?;
            let target = Found {
                id,
                team,
                name: crate::issues::issue_name(conn, id)?,
            };
            if let Some(reason) = since_then(conn, &target, since)? {
                offer.state = OfferState::Over(reason);
            } else if in_project(conn, chat, project, &target)?
                && let Some(words) = details(conn, &target, &proposal, project, now)?
            {
                offer.words = words;
            } else {
                offer.state = OfferState::Over("This change is no longer available.".into());
            }
        }
    } else if let Proposal::Issues(mut lines) = proposal {
        let (team, estimates) = proposed_estimates(conn, project, &mut lines)?;
        let prefix = claims::team_prefix(conn, team)?;
        if offer.state == OfferState::Open && stored != "left" {
            notes = Some(notes_for(conn, now, team, answer, &lines, &estimates)?);
            offer.words = OfferWords {
                button: "Review issues".into(),
                says: "Choose which issues to create from your notes.".into(),
            };
        }
        offer.what = Offered::MakeIssues {
            issues: lines
                .into_iter()
                .map(|line| NewIssue {
                    project: Some(project),
                    team: Some(prefix.clone()),
                    title: line.title,
                    description: line.sentence,
                    estimate: line.estimate,
                    outside: true,
                    ..NewIssue::default()
                })
                .collect(),
        };
    } else {
        return Err(changed());
    }
    if stored == "left" {
        undo_event = choice.filter(|_| offer.state == OfferState::Open);
        offer.state = OfferState::Left;
    }
    let seal = crate::undo::mark_of(
        &[],
        Some(answer),
        vec![serde_json::to_string(&(
            chat, project, at, since, choice, &offer, &notes,
        ))?],
    );
    Ok(ChatOffer {
        answer,
        offer,
        notes,
        seal,
        taken,
        undo_event,
        undone,
    })
}

fn since_then(conn: &Connection, issue: &Found, since: i64) -> Result<Option<String>, CoreError> {
    if !crate::issues::is_there(conn, issue.id)? {
        return Ok(Some(crate::issues::why_hidden(
            conn,
            issue.id,
            &issue.name,
        )?));
    }
    let kind: Option<String> = conn
        .query_row(
            "SELECT kind FROM events WHERE issue_id=?1 AND id>?2 ORDER BY id DESC LIMIT 1",
            (issue.id, since),
            |r| r.get(0),
        )
        .optional()?;
    Ok(kind.map(|kind| {
        let id = &issue.name;
        if let Some((_, field)) = crate::edit_rules::changed_by(&kind) {
            format!("The {} of {id} changed after this offer.", field.called())
        } else {
            format!("{id} changed after this offer. Check its history before deciding.")
        }
    }))
}

fn action(proposal: &Proposal) -> Result<(Offered, String), CoreError> {
    let (what, why) = match proposal {
        Proposal::Trash { issue, why } => (
            Offered::Trash {
                issue: issue.clone(),
            },
            why,
        ),
        Proposal::GiveTo { issue, crew, why } => (
            Offered::GiveTo {
                issue: issue.clone(),
                crew: *crew,
            },
            why,
        ),
        Proposal::EndClaim { issue, why } => (
            Offered::EndClaim {
                issue: issue.clone(),
            },
            why,
        ),
        Proposal::MarkDone { issue, why } => (
            Offered::MarkDone {
                issue: issue.clone(),
            },
            why,
        ),
        Proposal::Issues(_) => return Err(changed()),
    };
    Ok((what, why.clone()))
}

/// Only our own words and database facts go into the question. The title
/// and the reason are separate, so that the window can quote them.
fn details(
    conn: &Connection,
    target: &Found,
    proposal: &Proposal,
    project: i64,
    now: Ms,
) -> Result<Option<OfferWords>, CoreError> {
    let id = &target.name;
    let claim = holder(conn, target.id)?;
    let (button, says) = match proposal {
        Proposal::Trash { .. } if claim.is_none() => (
            "Move to Trash",
            format!("{id} will move to Trash. You can restore it there."),
        ),
        Proposal::MarkDone { .. } if claim.is_none() => {
            let to = first_status(conn, target.team, "done")?;
            if to.hidden || claims::status_kind(conn, target.id)? == "done" {
                return Ok(None);
            }
            ("Mark as done", format!("{id} will be marked as done."))
        }
        Proposal::GiveTo { crew, .. } => {
            let who = match person(conn, &json!(crew)) {
                Ok(who) if !who.retired => who,
                Ok(_) | Err(CoreError::Invalid(_)) => return Ok(None),
                Err(error) => return Err(error),
            };
            if !may_work_in(conn, *crew, target.team)?
                || conn
                    .prepare_cached("SELECT 1 FROM issue_owners WHERE issue_id=?1 AND crew_id=?2")?
                    .exists((target.id, crew))?
            {
                return Ok(None);
            }
            let (paused, account) = conn.query_row(
                "SELECT p.state='paused', c.account_label FROM projects p, crew c
                 WHERE p.id=?1 AND c.id=?2",
                (project, crew),
                |r| Ok((r.get::<_, bool>(0)?, r.get(1)?)),
            )?;
            let mut says = format!("{} will be added as an owner of {id}.", who.name);
            if paused {
                says.push_str(" This project is paused.");
            } else if !crate::pause::for_project(
                conn,
                now,
                project,
                target.team,
                &[(*crew, account)],
            )?
            .is_empty()
            {
                says.push_str(" New claims are paused for this agent on this issue.");
            }
            ("Add owner", says)
        }
        Proposal::EndClaim { .. } => {
            let Some(claim) = claim else { return Ok(None) };
            (
                "End claim",
                format!(
                    "{}’s claim on {id} will end. You can’t undo this.",
                    claim.name
                ),
            )
        }
        _ => return Ok(None),
    };
    Ok(Some(OfferWords {
        button: button.into(),
        says,
    }))
}

fn notes_for(
    conn: &Connection,
    now: Ms,
    team: i64,
    answer: i64,
    lines: &[ProposedIssue],
    estimates: &nonlinear_wire::Estimates,
) -> Result<NotesView, CoreError> {
    let mut found = Vec::with_capacity(lines.len());
    // The duplicate search numbers its inputs with a u16. Show every line
    // even when a single search can't number all of them.
    for group in lines.chunks(usize::from(u16::MAX)) {
        let titles: Vec<_> = group
            .iter()
            .map(|line| (team, line.title.as_str(), None))
            .collect();
        for (line, matches) in group
            .iter()
            .zip(crate::duplicates::likely(conn, now, &titles)?)
        {
            let like = matches
                .into_iter()
                .map(|one| LikeIssue {
                    href: format!("/issue/{}", one.id),
                    id: one.id,
                })
                .collect();
            let was_order = crate::search::words(&line.sentence)
                .iter()
                .any(|word| word.eq_ignore_ascii_case("delete"))
                .then_some(NoteOrder::Delete);
            found.push(FoundInNotes {
                key: found.len().to_string(),
                title: line.title.clone(),
                sentence: line.sentence.clone(),
                estimate: line.estimate.map(|size| estimates.name(size)),
                like,
                was_order,
            });
        }
    }
    let status = match crate::triage::for_outside(conn, team)? {
        Some(status) => status,
        None => first_status(conn, team, "todo")?,
    };
    Ok(NotesView {
        offer: answer,
        found,
        left_out: 0,
        status: if status.outside {
            nonlinear_wire::status_word(&status.kind).into()
        } else {
            status.name
        },
    })
}
