//! Handoffs, done-means, proof, checks, done and stuck: when work counts as
//! done, and who can accept it.

use std::collections::{BTreeMap, BTreeSet};

use nonlinear_wire::{ChecksIt, WhoChecks, name_key};
use rusqlite::{Connection, OptionalExtension, named_params, params};
use serde::Serialize;
use serde_json::{Value, json};

use crate::access::find_to_change;
use crate::access::in_the_team;
use crate::board::by_hand;
use crate::brief_parts;
use crate::claims::{
    self, Ending, Held, NEEDS_CHECK, ON_SHIFT, awake_until, free_or_mine, holder, may_work_in,
    not_finished, status_kind, wrong_team,
};
use crate::inbox::{self, About};
use crate::issues::{Found, add_comment, clean_type, find_issue, issue_name, proof_level, touch};
use crate::sizes::{ATTACH, LONG, PATH, SHORTER, at_most, at_most_if_any};
use crate::stats_times::{self, Jumps};
use crate::store::newest_event;
use crate::stuck::{Stuck, set_stuck, stuck_now};
use crate::teams::{Way, first_status, hand_to_checkers, move_to, team_id};
use crate::undo_rules::events_of_step;
use crate::views::shown;
use crate::{
    Actor, CoreError, Ctx, Had, InboxKind, Limits, Ms, NewHandoff, Outcome, ProofFile, Spent,
    StandDownCode, Store, Tx,
};

/// How many versions a refusal lists.
const VERSIONS_LISTED: usize = 10;

/// Which line a choice of who checks comes from.
pub use nonlinear_wire::SetFor as From;

/// What somebody is to check.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum What {
    /// A finished issue.
    Issue,
    /// A pull request.
    Pull,
}

/// The whole team, as a line of `who_checks` names its project.
pub(crate) const WHOLE_TEAM: i64 = 0;
/// Every type, as a line of `who_checks` names its type.
pub(crate) const EVERY_TYPE: &str = "*";

impl Store {
    /// Writes down what was tried, what works and what comes next. The claim
    /// stays as it is.
    pub fn handoff(&self, ctx: &Ctx, id: &str, h: NewHandoff) -> Result<(), CoreError> {
        let fits = handoff_fits(&h);
        self.write(ctx, "handoff", &(id, &h), |tx| {
            fits?;
            let issue = find_to_change(tx, id)?;
            not_finished(tx, &issue)?;
            in_the_team(tx, &issue)?;
            may_leave_a_note(tx, &issue, "claim the check first, or leave a comment")?;
            let branch = h.branch.as_deref().unwrap_or_default();
            if [&h.tried, &h.works, &h.next, branch]
                .iter()
                .all(|text| text.trim().is_empty())
            {
                return Err(CoreError::Invalid("A handoff can't be empty.".into()));
            }
            // Only an agent's handoff stands in for its claim's automatic one.
            let held = holder(tx.conn, issue.id)?;
            let its_own = has_it_here(tx, held.as_ref());
            let claim = match tx.ctx.actor {
                Actor::Crew(crew) => held
                    .filter(|claim| claim.crew == crew)
                    .map(|claim| claim.id),
                _ => None,
            };
            if claim.is_none() || its_own {
                note_work(tx, issue.id)?;
            }
            let handoff = add_handoff(tx, issue.id, claim, &h)?;
            touch(tx, issue.id)?;
            tx.event(
                "handoff.add",
                Some(issue.id),
                Value::Null,
                json!({ "handoff": handoff }),
            )
        })
    }

    /// Attaches proof: to one line of "done means", counted from 1 as the issue
    /// shows them, or else to the issue as a comment.
    pub fn prove(
        &self,
        ctx: &Ctx,
        id: &str,
        line: Option<u32>,
        text: &str,
        attachment: Option<ProofFile>,
    ) -> Result<(), CoreError> {
        let fits = match line {
            Some(_) => at_most(LONG, text, "The proof of one line", ATTACH),
            // A comment has its own limit.
            None => Ok(()),
        };
        self.write(ctx, "prove", &(id, line, text, attachment), |tx| {
            fits?;
            let issue = find_to_change(tx, id)?;
            not_finished(tx, &issue)?;
            in_the_team(tx, &issue)?;
            // Whoever did the work had its claim ended when it said so, and may
            // still show that it works, unless somebody is checking it.
            let own_work = waits_on_own_work(tx, issue.id)?;
            if own_work {
                not_under_check(tx, &issue)?;
            } else {
                free_or_mine(tx, issue.id)?;
            }
            let held = holder(tx.conn, issue.id)?;
            if has_it_here(tx, held.as_ref())
                || matches!(tx.ctx.actor, Actor::Crew(_))
                    && held.is_none()
                    && (own_work || status_kind(tx.conn, issue.id)? != NEEDS_CHECK)
            {
                note_work(tx, issue.id)?;
            }
            let words = Some(text).filter(|text| !text.trim().is_empty());
            if words.is_none() && attachment.is_none() {
                return Err(CoreError::Invalid(
                    "Describe your proof or attach a file.".into(),
                ));
            }
            let file = attachment
                .map(|wanted| usable(tx, &issue, wanted))
                .transpose()?;
            let (before, after) = match line {
                Some(line) => {
                    if let Actor::Crew(crew) = ctx.actor
                        && line > 0
                    {
                        let seen = self.read.at(crew, ctx, issue.id);
                        // A line can keep its number but have different words, or
                        // keep its words while another takes its place. An edit
                        // elsewhere on the list needn't hold this proof up.
                        let path = format!("$.fields.done_means[{}]", line - 1);
                        let changed: bool = tx.conn.query_row(
                            "SELECT EXISTS(SELECT 1 FROM events WHERE issue_id = ?1 AND id > ?2
                             AND kind = 'issue.done_means' AND (before -> 'removed' IS NOT NULL
                                OR before -> ?3 ->> 'id' IS NOT after -> ?3 ->> 'id'
                                OR before -> ?3 ->> 'text' IS NOT after -> ?3 ->> 'text'))",
                            params![issue.id, seen.lines, path],
                            |r| r.get(0),
                        )?;
                        if changed {
                            return Err(CoreError::Invalid(format!(
                                "Line {line} of {0} has changed. Read non brief {0} again, \
                                 then give the proof for the line you mean.",
                                issue.name
                            )));
                        }
                    }
                    prove_line(tx, &issue, line, words, file)?
                }
                None => {
                    let comment = add_comment(tx, issue.id, "proof", text, file)?;
                    let after = json!({
                        "comment": comment,
                        "attachment": file.map(|(id, _)| id),
                        "version": file.map(|(_, version)| version),
                    });
                    (Value::Null, after)
                }
            };
            touch(tx, issue.id)?;
            tx.event("proof.add", Some(issue.id), before, after)
        })
    }

    /// An agent says that its work is done, or the owner that an issue is. An
    /// agent's work that needs a check then waits until somebody else has done it.
    pub fn done(&self, ctx: &Ctx, id: &str, text: &str) -> Result<Outcome, CoreError> {
        self.finish(ctx, &(id, text), id, text, None)
    }

    /// The owner says that an issue is done, from where they see who has it. `had` is who
    /// that was, or nobody. This ends the claim on it. So if somebody else has it by now,
    /// nothing happens, and the refusal says who. Owner only.
    pub fn mark_done(
        &self,
        ctx: &Ctx,
        id: &str,
        text: &str,
        had: Option<&Had>,
    ) -> Result<Outcome, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner marks an issue as done. When your own work is done, say so \
                 with done."
                    .into(),
            ));
        }
        self.finish(ctx, &(id, text, had), id, text, Some(had))
    }

    /// What `done` does. `shown` is who had the issue when the owner saw it, if they say.
    fn finish(
        &self,
        ctx: &Ctx,
        asked: &impl Serialize,
        id: &str,
        text: &str,
        shown: Option<Option<&Had>>,
    ) -> Result<Outcome, CoreError> {
        self.write(ctx, "done", asked, |tx| {
            let issue = find_to_change(tx, id)?;
            not_finished(tx, &issue)?;
            let says = !text.trim().is_empty();
            if tx.ctx.actor == Actor::System {
                return Err(CoreError::Forbidden(format!(
                    "Only the owner or an agent can say that {} is done. Leave it for one of \
                     them.",
                    issue.name
                )));
            }
            if tx.ctx.actor == Actor::Owner {
                if says {
                    add_comment(tx, issue.id, "resolution", text, None)?;
                }
                let done = first_status(tx.conn, issue.team, "done")?;
                if let Some(had) = shown {
                    claims::as_it_was_shown(tx.conn, issue.id, &done, had)?;
                }
                by_hand(tx, issue.id, &done, Way::default())?;
                return Ok(Outcome::Done);
            }
            in_the_team(tx, &issue)?;
            not_checking(tx, &issue)?;
            if status_kind(tx.conn, issue.id)? == NEEDS_CHECK {
                if let Some(ended) = claims::ended_by_a_merge(tx, &issue)? {
                    return Err(ended);
                }
                return Err(already_waits(tx, &issue)?);
            }
            free_or_mine(tx, issue.id)?;
            if !says {
                return Err(CoreError::Invalid("Say what you did.".into()));
            }
            note_work(tx, issue.id)?;
            add_comment(tx, issue.id, "resolution", text, None)?;
            let level = proof_level(tx.conn, issue.id)?;
            let linked = level == "checks"
                && tx
                    .conn
                    .prepare_cached(
                        "SELECT 1 FROM teams WHERE id=?1 AND json_array_length(repos)>0",
                    )?
                    .exists([issue.team])?;
            if linked && let Some(pull) = crate::merged::pending(tx.conn, issue.id)? {
                return Ok(Outcome::WaitsForMerge { pull });
            }
            if !linked && nobody_has_to_look(tx.conn, issue.id)? {
                move_to(tx, issue.id, "done")?;
                return Ok(Outcome::Done);
            }
            // Moved first: ending a claim on work in progress would move it too.
            hand_to_checkers(tx, issue.id)?;
            let moved = newest_event(tx.conn)?;
            if let Some(claim) = holder(tx.conn, issue.id)? {
                claims::end(tx, &claim, Ending::Finished, None)?;
            }
            let owners = only_the_owner_checks(tx, issue.id, &level)?;
            if owners {
                let said = inbox::said_in_this_change(tx, issue.id)?;
                let about = About::issue(issue.id).comment(said);
                inbox::tell_about(tx, InboxKind::NeedsYourCheck, about, moved)?;
            }
            // Work that checks alone would have passed still needs a look.
            let level = if owners { "owner" } else { "agent" };
            Ok(Outcome::NeedsCheck {
                level: level.into(),
            })
        })
    }

    /// The verdict of whoever checks an issue. The owner's
    /// needs no claim.
    pub fn check(&self, ctx: &Ctx, id: &str, pass: bool, text: &str) -> Result<Outcome, CoreError> {
        self.check_as_shown(ctx, id, pass, text, None)
    }

    /// The owner can overrule a checker only after seeing that very claim.
    pub fn check_as_shown(
        &self,
        ctx: &Ctx,
        id: &str,
        pass: bool,
        text: &str,
        had: Option<&Had>,
    ) -> Result<Outcome, CoreError> {
        let fits = at_most(LONG, text, "What a check found", ATTACH);
        self.write(ctx, "check", &(id, pass, text, had), |tx| {
            fits?;
            let issue = find_to_change(tx, id)?;
            if status_kind(tx.conn, issue.id)? != NEEDS_CHECK {
                return Err(CoreError::Invalid(format!(
                    "{} isn't waiting for a check.",
                    issue.name
                )));
            }
            let level = proof_level(tx.conn, issue.id)?;
            // The claim of the agent that gives the verdict. The owner has none.
            let mine = match tx.ctx.actor {
                Actor::Crew(crew) => Some(own_check(tx, &issue, crew, &level)?),
                Actor::Owner => None,
                // Whoever may only look was refused before this.
                Actor::System | Actor::ReadOnly => {
                    return Err(CoreError::Forbidden(format!(
                        "Only the owner or an agent that claimed the check can give a verdict \
                         on {}. Leave it for one of them.",
                        issue.name
                    )));
                }
            };
            if text.trim().is_empty() {
                return Err(CoreError::Invalid("Say what you found.".into()));
            }
            if tx.ctx.actor == Actor::Owner
                && let Some(claim) = holder(tx.conn, issue.id)?
            {
                claims::was_shown(tx.conn, &claim, had)?;
            }
            // A pass adds proof. It must not turn a claim ended by a merge into work.
            let mark = match &mine {
                Some(claim) => check_mark(tx.conn, claim)?,
                None => None,
            };
            let kind = if pass { "proof" } else { "comment" };
            let comment = add_comment(tx, issue.id, kind, text, None)?;
            if let (Some(claim), Some(mark)) = (&mine, mark) {
                tx.conn.execute(
                    "UPDATE comments SET check_mark = ?1 WHERE id = ?2",
                    params![mark, comment],
                )?;
                if pass && mark == SAME_RUN {
                    // The owner still has to look. Leave every unproven line for them.
                    claims::end(tx, claim, Ending::Checked, None)?;
                    tx.event(
                        "check.pass",
                        Some(issue.id),
                        Value::Null,
                        json!({ "comment": comment, "lines": [], "ids": [], "waits": true }),
                    )?;
                    let about = About::issue(issue.id).comment(Some(comment));
                    inbox::tell(tx, InboxKind::NeedsYourCheck, about)?;
                    return Ok(Outcome::NeedsCheck {
                        level: "owner".into(),
                    });
                }
            }
            if pass {
                if let Some(claim) = &mine {
                    let read = self.read.at(claim.crew, tx.ctx, issue.id);
                    let changed: bool = tx.conn.query_row(
                        "SELECT EXISTS(SELECT 1 FROM events WHERE issue_id = ?1 AND id > min(?2, ?3) AND
                         ((id > ?2 AND kind IN ('issue.description', 'issue.title'))
                           OR (id > ?3 AND kind = 'issue.done_means')))",
                        [issue.id, read.issue, read.lines],
                        |row| row.get(0),
                    )?;
                    if changed {
                        return Err(CoreError::Invalid(format!(
                            "What {0} asks for has changed. Read it again with non brief {0}, \
                             then check the new words before passing it.",
                            issue.name
                        )));
                    }
                }
                accept(tx, &issue, comment, text)?;
                Ok(Outcome::Done)
            } else {
                send_back(tx, &issue, mine, comment, text)?;
                Ok(Outcome::SentBack)
            }
        })
    }

    /// Writes down how something was resolved, and changes nothing else.
    pub fn resolve(&self, ctx: &Ctx, id: &str, text: &str) -> Result<(), CoreError> {
        self.write(ctx, "resolve", &(id, text), |tx| {
            let issue = find_to_change(tx, id)?;
            // The owner may add to a finished issue.
            if tx.ctx.actor != Actor::Owner {
                not_finished(tx, &issue)?;
            }
            in_the_team(tx, &issue)?;
            not_checking(tx, &issue)?;
            // Having the check would not let it resolve, so that isn't offered.
            may_leave_a_note(tx, &issue, "leave a comment")?;
            if text.trim().is_empty() {
                return Err(CoreError::Invalid("A resolution can't be empty.".into()));
            }
            note_work(tx, issue.id)?;
            add_comment(tx, issue.id, "resolution", text, None)?;
            Ok(())
        })
    }

    /// Marks an issue as stuck and says why, or with `None` takes the mark away.
    /// Its status and its claim stay.
    pub fn stuck(&self, ctx: &Ctx, id: &str, why: Option<&str>) -> Result<Vec<i64>, CoreError> {
        let fits = at_most_if_any(LONG, why, "A reason", SHORTER);
        self.write(ctx, "stuck", &(id, why), |tx| {
            fits?;
            let since = newest_event(tx.conn)?;
            let issue = open_to_act(tx, id)?;
            if why.is_some_and(|why| why.trim().is_empty()) {
                return Err(CoreError::Invalid("Say why it is stuck.".into()));
            }
            leaves_the_marks_of_others(tx, &issue)?;
            let stuck = why.map(|why| {
                Ok::<_, CoreError>(Stuck {
                    reason: why.into(),
                    at: tx.now,
                    by: tx.ctx.actor.author()?,
                })
            });
            set_stuck(tx, issue.id, stuck.transpose()?)?;
            events_of_step(tx.conn, since)
        })
    }

    /// How long agents have worked on an issue: the lengths of their claims,
    /// leaving out checks, less every jump of the clock while each was live,
    /// which is a sleep or a clock that was set. A correction of the clock under
    /// two minutes (`Limits::gap`) isn't recorded, so the time can be off by
    /// that much.
    pub fn time_spent(&self, id: &str) -> Result<Ms, CoreError> {
        self.read(|conn| Ok(spent_on(conn, id, self.now(), self.limits())?.ms))
    }
}

/// The same, and whether a claim to work on it is live, so that the time still grows.
pub(crate) fn spent_on(
    conn: &Connection,
    id: &str,
    now: Ms,
    limits: Limits,
) -> Result<Spent, CoreError> {
    let issue = find_issue(conn, id)?;
    let now = awake_until(conn, now, limits)?;
    let mut statement = conn.prepare(
        "SELECT started_at, ended_at, after_event, ended_event FROM claims
                 WHERE issue_id = ?1 AND kind = 'work'",
    )?;
    let claims: Vec<stats_times::Held> = statement
        .query_map([issue.id], |r| {
            Ok(stats_times::Held {
                time: (r.get(0)?, r.get::<_, Option<Ms>>(1)?.unwrap_or(now)),
                after_event: r.get(2)?,
                ended_event: r.get(3)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    // Only what was recorded while somebody worked on it.
    let ends = |claim: &stats_times::Held| claim.ended_event.unwrap_or(i64::MAX);
    let first = claims.iter().map(|claim| claim.after_event).min();
    let last = claims.iter().map(ends).max();
    let jumps = Jumps::of(conn, first.unwrap_or(0), last.unwrap_or(0))?;
    let mut spent = Spent {
        ms: 0,
        counting: false,
    };
    for claim in &claims {
        let stretches = jumps.between(claim).into_iter();
        let long: Ms = stretches.map(|one| one.time.1 - one.time.0).sum();
        spent.ms += long.max(0);
        spent.counting |= claim.ended_event.is_none();
    }
    Ok(spent)
}

/// The issue, if whoever asks may act on it as the one who works on it.
fn open_to_act(tx: &Tx, id: &str) -> Result<Found, CoreError> {
    let issue = find_to_change(tx, id)?;
    not_finished(tx, &issue)?;
    in_the_team(tx, &issue)?;
    free_or_mine(tx, issue.id)?;
    Ok(issue)
}

/// Whether the issue needs a check and whoever asks worked on it. Its claim
/// ended when it said so, and it may still speak for its work.
fn waits_on_own_work(tx: &Tx, issue: i64) -> Result<bool, CoreError> {
    let Actor::Crew(crew) = tx.ctx.actor else {
        return Ok(false);
    };
    Ok(status_kind(tx.conn, issue)? == NEEDS_CHECK && worked_on(tx.conn, issue, crew)?)
}

/// Refuses while somebody else is checking the issue, so that a checker never
/// passes something it didn't see. Asked about whoever counts as having worked
/// on it, which by then may be the checker too, as `check` allows for.
fn not_under_check(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    let Some(claim) = holder(tx.conn, issue.id)?.filter(|claim| claim.check) else {
        return Ok(());
    };
    if tx.ctx.actor == Actor::Crew(claim.crew) {
        return Ok(());
    }
    Err(CoreError::StandDown {
        code: StandDownCode::Claimed,
        message: format!(
            "\"{}\" is checking {}, so its proof can't change until that is over. Leave a \
             comment instead.",
            claim.name, issue.name
        ),
        detail: json!({ "crew": claim.name, "claim": claim.id, "since": claim.since }),
    })
}

/// Passes if whoever asks may write a note on an issue. On one that waits for
/// proof, only the owner, whoever worked on it and whoever is checking it may:
/// a note from anyone else would bar it, and its model family, from checking.
/// The refusal tells the others what to do instead.
fn may_leave_a_note(tx: &Tx, issue: &Found, instead: &str) -> Result<(), CoreError> {
    if waits_on_own_work(tx, issue.id)? {
        return Ok(());
    }
    free_or_mine(tx, issue.id)?;
    let Actor::Crew(crew) = tx.ctx.actor else {
        return Ok(());
    };
    if status_kind(tx.conn, issue.id)? == NEEDS_CHECK
        && !holder(tx.conn, issue.id)?.is_some_and(|claim| claim.check && claim.crew == crew)
    {
        return Err(CoreError::Invalid(format!(
            "{} waits to be checked. To say something about it, {instead}.",
            issue.name
        )));
    }
    Ok(())
}

/// Refuses an agent to take off or replace what somebody else said about why an issue is
/// stuck, while that waits for a check or is being checked. It goes by the status and not
/// by the claim, or an agent could do it first and claim the check after that.
fn leaves_the_marks_of_others(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    if tx.ctx.actor == Actor::Owner || status_kind(tx.conn, issue.id)? != NEEDS_CHECK {
        return Ok(());
    }
    let me = tx.ctx.actor.author()?;
    if stuck_now(tx.conn, issue.id)?.is_none_or(|mark| mark.by == me) {
        return Ok(());
    }
    Err(CoreError::Forbidden(format!(
        "While {} waits for a check, you can take off or replace only a mark as stuck that you \
         set yourself.",
        issue.name
    )))
}

/// Refuses the agent that is checking an issue what its worker would say.
fn not_checking(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    let Actor::Crew(crew) = tx.ctx.actor else {
        return Ok(());
    };
    if holder(tx.conn, issue.id)?.is_some_and(|claim| claim.check && claim.crew == crew) {
        return Err(CoreError::Invalid(format!(
            "You're checking {}. Say whether it passed or failed with check.",
            issue.name
        )));
    }
    Ok(())
}

/// Whether a `crew` row had the work on the issue `?1`: by a claim to work on
/// it, or by writing how it was resolved. An author is written as
/// `Actor::author` writes it.
///
/// A claim that ended because a pull request was merged says nothing by itself. If all pull
/// requests of the issue were known before it began, somebody else has opened them. Then it
/// takes something that the agent wrote or tied to the issue: a handoff of its own, which is
/// where its branch stands, or proof.
macro_rules! had_the_work {
    () => {
        "(EXISTS(SELECT 1 FROM claims
              WHERE issue_id = ?1 AND crew_id = crew.id AND kind = 'work'
                AND (end_reason IS NOT 'merged'
                  OR EXISTS(SELECT 1 FROM events
                      WHERE events.issue_id = ?1 AND events.kind = 'pull.new'
                        AND events.id > after_event AND events.id <= ended_event
                        AND NOT EXISTS(SELECT 1 FROM issue_pulls
                            WHERE issue_id = ?1 AND pull_id = events.after ->> 'pull'
                              AND kind = 'not'))
                  OR EXISTS(SELECT 1 FROM handoffs LEFT JOIN claims hc ON hc.id = handoffs.claim_id
                      WHERE handoffs.issue_id = ?1 AND NOT handoffs.automatic AND hc.kind IS NOT 'check'
                        AND handoffs.author = 'crew:' || crew.id)
                  OR EXISTS(SELECT 1 FROM events
                      WHERE events.issue_id = ?1 AND events.kind = 'proof.add'
                        AND events.actor = 'crew:' || crew.id
                        AND events.id > after_event AND events.id <= ended_event)
                  OR EXISTS(SELECT 1 FROM issue_pulls
                      WHERE issue_pulls.issue_id = ?1 AND issue_pulls.kind <> 'not'
                        AND issue_pulls.by = 'crew:' || crew.id)))
          OR EXISTS(SELECT 1 FROM comments
              WHERE issue_id = ?1 AND author = 'crew:' || crew.id AND kind = 'resolution'))"
    };
}

/// Whose note written by hand counts as the worker's.
pub(crate) const HAD_THE_WORK: &str = had_the_work!();

macro_rules! known_to_have_worked {
    () => {
        concat!(
            "(",
            had_the_work!(),
            " OR EXISTS(SELECT 1 FROM handoffs LEFT JOIN claims ON claims.id = handoffs.claim_id
                  WHERE handoffs.issue_id = ?1 AND handoffs.author = 'crew:' || crew.id
                    AND claims.kind IS NOT 'check' AND NOT handoffs.automatic))"
        )
    };
}

/// The pull requests of the issue `?1` that got new commits while the `crew` row had it, until
/// one was merged. Nobody can tell whose those commits are, so they may be its own.
macro_rules! new_commits {
    () => {
        "FROM claims
         JOIN issue_pulls ON issue_pulls.issue_id = claims.issue_id AND issue_pulls.kind <> 'not'
         JOIN pull_requests ON pull_requests.id = issue_pulls.pull_id
         JOIN pull_commits ON pull_commits.pull_id = pull_requests.id
         WHERE claims.issue_id = ?1 AND claims.crew_id = crew.id AND claims.kind = 'work'
           AND claims.end_reason = 'merged'
           AND seen_at >= claims.started_at AND after <= claims.ended_at"
    };
}

/// Who ever worked on an issue: whoever had the work, or left a handoff that
/// wasn't a checker's. An automatic one says no more than the claim that it is about.
const WORKED_ON_IT: &str = concat!(
    "(",
    known_to_have_worked!(),
    " OR EXISTS(SELECT 1 ",
    new_commits!(),
    "))"
);

/// The same without those of whom it is only possible.
const SURELY_WORKED_ON_IT: &str = known_to_have_worked!();

/// A check of the whole covers every finished part that nobody checked. Go by what
/// finished it this time. A part already finished on import has no such move here.
fn work_to_check(conn: &Connection, issue: i64) -> Result<Vec<i64>, CoreError> {
    let sql = format!(
        "WITH RECURSIVE below(id) AS (
             VALUES(?1)
             UNION SELECT issues.id FROM below JOIN issues ON issues.parent_id = below.id
                 WHERE issues.trashed_at IS NULL)
         SELECT issues.id FROM below JOIN issues USING(id)
         WHERE issues.id = ?1 OR (finished_at IS NOT NULL AND
             (SELECT op IS NOT 'check' FROM events WHERE issue_id = issues.id AND {moved}
                  AND (kind = 'issue.team' OR before ->> 'kind' IS NOT after ->> 'kind')
              ORDER BY id DESC LIMIT 1))",
        moved = crate::teams::status_moved()
    );
    Ok(conn
        .prepare_cached(&sql)?
        .query_map([issue], |r| r.get(0))?
        .collect::<Result<_, _>>()?)
}

/// Whether this crew member worked on the issue here.
fn worked_on(conn: &Connection, issue: i64, crew: i64) -> Result<bool, CoreError> {
    let sql = format!("SELECT EXISTS(SELECT 1 FROM crew WHERE id = ?2 AND {WORKED_ON_IT})");
    Ok(conn
        .prepare_cached(&sql)?
        .query_row([issue, crew], |r| r.get(0))?)
}

#[derive(Clone, Copy)]
enum Checker {
    OnShift(i64),
    Claim(i64),
}

/// Before a claim, compare the runs on shift. Afterwards compare every run of
/// this check, but never a previous check. A wrapper alone can name a run,
/// but two programs that name their own runs inside it are different workers.
fn same_place(
    conn: &Connection,
    issue: i64,
    checker: Checker,
) -> Result<(Option<String>, bool), CoreError> {
    let (ours, id) = match checker {
        Checker::OnShift(crew) => (
            format!(
                "SELECT run, nullif(external_id, run), NULL, NULL FROM (
                 SELECT external_id, {} AS run FROM sessions
                 WHERE crew_id = ?2 AND ended_at IS NULL
                   AND (cleared_at IS NULL OR run_by_hook IS NULL))",
                claims::ACTIVE_RUN
            ),
            crew,
        ),
        Checker::Claim(claim) => (
            "SELECT p.run, p.wrapper, p.folder, s.folder FROM work_places p
             JOIN sessions s ON s.id = p.session_id WHERE p.claim_id = ?2"
                .to_owned(),
            claim,
        ),
    };
    let sql = format!(
        "WITH ours(run, wrapper, folder, here) AS ({ours})
         SELECT max(CASE WHEN work.run = ours.run OR (ours.wrapper IS NULL AND work.wrapper = ours.run)
                         OR (work.wrapper IS NULL AND work.run = ours.wrapper)
                         THEN crew.name END),
                coalesce(max(work.folder IN (ours.folder, ours.here)), 0)
         FROM ours JOIN work_places work ON work.issue_id = ?1
         JOIN sessions worker ON worker.id = work.session_id
         JOIN crew ON crew.id = worker.crew_id
         LEFT JOIN claims c ON c.id = work.claim_id
         WHERE c.kind IS NOT 'check' AND (c.end_reason IS NOT 'merged' OR {WORKED_ON_IT})"
    );
    Ok(conn
        .prepare_cached(&sql)?
        .query_row([issue, id], |r| Ok((r.get(0)?, r.get(1)?)))?)
}

/// Whether anybody began this issue, whatever its status has been since.
pub(crate) fn begun(conn: &Connection, issue: i64) -> Result<bool, CoreError> {
    // Allow a second to give a claim straight back, unless the clock went
    // back or jumped during it. Hide silent returns from WORKED_ON_IT only
    // here. They still rule out a self-check.
    let sql = format!(
        "WITH past AS (
             SELECT c.*, c.ended_at - c.started_at >= 1000 OR c.ended_at < c.started_at OR EXISTS(
                 SELECT 1 FROM events e WHERE e.kind = 'clock.gap'
                   AND e.id > c.after_event AND e.id <= c.ended_event
             ) OR EXISTS(
                 SELECT 1 FROM handoffs h WHERE h.issue_id = ?1 AND h.claim_id = c.id
                   AND (NOT h.automatic OR h.reason IS NOT NULL OR h.tried <> '')
             ) AS begun FROM main.claims c WHERE c.issue_id = ?1
         ), claims AS (
             SELECT * FROM past WHERE begun OR end_reason NOT IN ('unclaimed', 'signed off')
         )
         SELECT EXISTS(SELECT 1 FROM events WHERE issue_id = ?1 AND kind = 'check.fail')
             OR EXISTS(SELECT 1 FROM past WHERE begun)
             OR EXISTS(SELECT 1 FROM done_means WHERE issue_id = ?1 AND author LIKE 'crew:%')
             OR EXISTS(SELECT 1 FROM comments WHERE issue_id = ?1 AND trashed_at IS NULL
                       AND kind = 'proof' AND author LIKE 'crew:%')
             OR EXISTS(SELECT 1 FROM crew WHERE {WORKED_ON_IT})"
    );
    Ok(conn
        .prepare_cached(&sql)?
        .query_row([issue], |r| r.get(0))?)
}

fn own_work(message: String) -> CoreError {
    CoreError::StandDown {
        code: StandDownCode::CantCheckOwnWork,
        message,
        detail: Value::Null,
    }
}

/// Why a crew member can't check this work, if it did any of it.
fn own_part(
    conn: &Connection,
    issue: &Found,
    crew: i64,
    work: &[i64],
    checker: Checker,
) -> Result<Option<String>, CoreError> {
    for &part in work {
        // On the issue itself a pass from the same run waits for the owner. A check
        // of the whole must never pass the run's unchecked work on a part.
        let how = if worked_on(conn, part, crew)? {
            how_it_worked(conn, part, crew)?
        } else if part != issue.id
            && let Some(name) = same_place(conn, part, checker)?.0
        {
            format!("You worked on {} as \"{name}\"", issue_name(conn, part)?)
        } else {
            continue;
        };
        return Ok(Some(if part == issue.id {
            how
        } else {
            format!("{how}. Nobody checked that part of {}", issue.name)
        }));
    }
    Ok(None)
}

/// Why a crew member counts as having worked on an issue, for itself.
fn how_it_worked(conn: &Connection, issue: i64, crew: i64) -> Result<String, CoreError> {
    let id = issue_name(conn, issue)?;
    let sql = concat!("SELECT max(pull_requests.number) ", new_commits!());
    let sql = format!("SELECT {SURELY_WORKED_ON_IT}, ({sql}) FROM crew WHERE id = ?2");
    let (surely, pull): (bool, Option<i64>) =
        conn.query_row(&sql, [issue, crew], |r| Ok((r.get(0)?, r.get(1)?)))?;
    if !surely && let Some(pull) = pull {
        return Ok(format!(
            "Pull request {pull} got new commits while you had {id}"
        ));
    }
    Ok(format!("You worked on {id}"))
}

/// A review leaves the claim with the writer. Even a second name in the
/// same run cannot give that writer an independent review.
pub(crate) fn may_review(conn: &Connection, issue: &Found, crew: i64) -> Result<(), CoreError> {
    let checker = Checker::OnShift(crew);
    if own_part(conn, issue, crew, &work_to_check(conn, issue.id)?, checker)?.is_some()
        || same_place(conn, issue.id, checker)?.0.is_some()
    {
        return Err(own_work(format!(
            "You worked on {}, so another reviewer must check it.",
            issue.name
        )));
    }
    Ok(())
}

/// Whose model an agent is. What its program said about the shift counts before the family
/// that it has in Crew: Claude by way of another service is still Claude.
pub(crate) fn maker_of(
    conn: &Connection,
    crew: i64,
    session: Option<&str>,
) -> Result<Option<&'static str>, CoreError> {
    if let Some(session) = session
        && let Some(model) = crate::resting::model_of(conn, session)?
        && let Some(maker) = crate::permissions::maker(&model)
    {
        return Ok(Some(maker));
    }
    let family: Option<String> = conn
        .query_row("SELECT family FROM crew WHERE id = ?1", [crew], |r| {
            r.get(0)
        })
        .optional()?;
    Ok(family.as_deref().and_then(crate::permissions::maker))
}

/// The makers of the AIs that wrote an issue's work, as far as they are known. Every shift that
/// had the work counts with the model it ran, also after another agent took the issue over.
pub(crate) fn makers(conn: &Connection, issue: i64) -> Result<BTreeSet<&'static str>, CoreError> {
    let writer = holder(conn, issue)?.filter(|one| !one.check);
    let sql = format!("SELECT id FROM crew WHERE {WORKED_ON_IT} ORDER BY id");
    let worked: Vec<i64> = conn
        .prepare(&sql)?
        .query_map([issue], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    let mut shifts = conn.prepare(
        "SELECT DISTINCT session_id FROM claims WHERE issue_id=?1 AND crew_id=?2 AND kind='work'",
    )?;
    let mut makers = BTreeSet::new();
    for crew in worked {
        let its: Vec<String> = shifts
            .query_map([issue, crew], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        for session in &its {
            makers.extend(maker_of(conn, crew, Some(session))?);
        }
        if its.is_empty() {
            makers.extend(maker_of(conn, crew, None)?);
        }
    }
    if let Some(one) = writer
        && let Some(maker) = maker_of(conn, one.crew, Some(&one.session))?
    {
        makers.insert(maker);
    }
    Ok(makers)
}

/// Refuses a claim to check an issue to whoever may not check it. It only
/// reads, so that `next` can ask it too. `now` decides who is on shift.
pub(crate) fn may_take_check(
    conn: &Connection,
    now: Ms,
    crew: i64,
    issue: &Found,
) -> Result<(), CoreError> {
    if proof_level(conn, issue.id)? == "owner" {
        return Err(waits_for_owner(&issue.name));
    }
    let checks = checks_issue(conn, issue.id)?;
    let who = checks.who.of_waiting();
    if who == WhoChecks::Owner {
        return Err(CoreError::Invalid(the_owner_checks(issue, &checks, "")));
    }
    let work = work_to_check(conn, issue.id)?;
    if let Some(how) = own_part(conn, issue, crew, &work, Checker::OnShift(crew))? {
        return Err(own_work(format!(
            "{how}, so somebody else has to check it. Pick something else."
        )));
    }
    // Any agent that didn't work on it, of whichever kind.
    if who == WhoChecks::AnyOther {
        return Ok(());
    }
    let worked = worked_families(conn, &work)?;
    let better = families_on_shift(conn, now, issue, &work, &worked)?;
    if better.is_empty() {
        return Ok(());
    }
    let mine: String = conn.query_row("SELECT family FROM crew WHERE id = ?1", [crew], |r| {
        r.get(0)
    })?;
    if !worked.contains_key(&name_key(&mine)) {
        return Ok(());
    }
    Err(own_work(format!(
        "Your model family worked on {}, and an agent of another one is on shift to check it{}. \
         It waits for one of these families: {}. Pick something else.",
        issue.name,
        by_the_line(&checks),
        better.into_values().collect::<Vec<_>>().join(", ")
    )))
}

/// The families of those who worked on an issue, by the form they are compared
/// in.
fn worked_families(conn: &Connection, work: &[i64]) -> Result<BTreeMap<String, String>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT family FROM crew WHERE {WORKED_ON_IT} ORDER BY id"
    ))?;
    let mut families = BTreeMap::new();
    for &issue in work {
        for family in statement.query_map([issue], |r| r.get::<_, String>(0))? {
            let family = family?;
            families.entry(name_key(&family)).or_insert(family);
        }
    }
    Ok(families)
}

/// The families, none of which worked on the issue, of those on shift who could
/// check it now.
fn families_on_shift(
    conn: &Connection,
    now: Ms,
    issue: &Found,
    work: &[i64],
    worked: &BTreeMap<String, String>,
) -> Result<BTreeMap<String, String>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT crew.id, crew.family FROM crew
         JOIN sessions ON sessions.crew_id = crew.id
         WHERE crew.trashed_at IS NULL AND {ON_SHIFT}
         ORDER BY crew.id"
    ))?;
    let on_shift: Vec<(i64, String)> = statement
        .query_map(named_params! { ":now": now }, |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?
        .collect::<Result<_, _>>()?;
    let mut families = BTreeMap::new();
    'candidate: for (crew, family) in on_shift {
        // One who worked on it has a family that did, so this leaves it out too. One whose run
        // did under another name can have a family that didn't, and isn't among these.
        let key = name_key(&family);
        if !worked.contains_key(&key) && may_work_in(conn, crew, issue.team)? {
            for &part in work {
                if same_place(conn, part, Checker::OnShift(crew))?.0.is_some() {
                    continue 'candidate;
                }
            }
            families.entry(key).or_insert(family);
        }
    }
    Ok(families)
}

// ---- Who checks an agent's work ----

/// Whether work that is said to be done is done with that, and nobody has to look. An agent
/// that says done goes by this, and so does a pull request that merges.
///
/// At the level "Checks" it is so with every line of "Done means" proven, also where only
/// the owner checks: that setting says who looks at work that needs a look. At the level
/// "Another agent" it is so where nobody checks an agent's work, and at that level alone.
pub(crate) fn nobody_has_to_look(conn: &Connection, issue: i64) -> Result<bool, CoreError> {
    let level = proof_level(conn, issue)?;
    if level == "checks" {
        let unproven: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM done_means WHERE issue_id = ?1 AND met_at IS NULL)",
            [issue],
            |r| r.get(0),
        )?;
        return Ok(!unproven);
    }
    Ok(level == "agent" && checks_issue(conn, issue)?.who == WhoChecks::Nobody)
}

/// The nearest line of "Who checks an agent's work" for a team, a project and a type. Those
/// are the first three values that come with the question, or what a row of `issues` has
/// under this name. A project or a type that is `NULL` has only the lines above it. A
/// project in the trash took its lines along: they count for nothing until it is back.
fn nearest(columns: &str, row: Option<&str>) -> String {
    let of = |column: &str, value: &str| match row {
        Some(row) => format!("{row}.{column}"),
        None => value.to_owned(),
    };
    let (team, project, kind) = (
        of("team_id", "?1"),
        of("project_id", "?2"),
        of("type", "?3"),
    );
    format!(
        "SELECT {columns} FROM who_checks w
         WHERE w.team_id = {team} AND w.project_id IN ({WHOLE_TEAM}, coalesce({project}, {WHOLE_TEAM}))
           AND w.type IN ('{EVERY_TYPE}', coalesce({kind}, '{EVERY_TYPE}'))
           AND NOT EXISTS(SELECT 1 FROM projects away
                          WHERE away.id = w.project_id AND away.trashed_at IS NOT NULL)
         ORDER BY w.project_id = {WHOLE_TEAM}, w.type = '{EVERY_TYPE}' LIMIT 1"
    )
}

/// Who checks finished issues, as SQL for each row `i` of `issues`: the word of the choice.
/// `rows.rs` asks so for many issues at once, and `who_checks` below is the same for one.
pub(crate) fn who_checks_each() -> String {
    let nearest = nearest("w.issues AS who", Some("i"));
    format!("coalesce(({nearest}), '{}')", WhoChecks::OtherKind.word())
}

/// The one place that decides who checks an agent's work, and which line says so. The
/// nearest one counts: the type in this project, the project, the type in the team, the team.
/// A team that never chose has "Another kind of model". For a pull request it is what the
/// same line says for those, and without that the same as for finished issues.
pub(crate) fn who_checks(
    conn: &Connection,
    team: i64,
    project: Option<i64>,
    kind: Option<&str>,
    what: What,
) -> Result<(WhoChecks, From), CoreError> {
    let columns =
        format!("w.issues, w.pulls, w.project_id <> {WHOLE_TEAM}, w.type <> '{EVERY_TYPE}'");
    let sql = nearest(&columns, None);
    let found: Option<(String, Option<String>, bool, bool)> = conn
        .query_row(&sql, params![team, project, kind], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })
        .optional()?;
    let Some((issues, pulls, of_project, of_type)) = found else {
        return Ok((WhoChecks::OtherKind, From::Team));
    };
    let word = match what {
        What::Issue => issues,
        What::Pull => pulls.unwrap_or(issues),
    };
    let who = WhoChecks::of(&word).ok_or_else(|| {
        CoreError::Internal(format!(
            "Nonlinear doesn't know who \"{word}\" is, in the setting for who checks an agent's \
             work. This is a bug in Nonlinear."
        ))
    })?;
    let from = match (of_project, of_type) {
        (true, true) => From::TypeInProject,
        (true, false) => From::Project,
        (false, true) => From::Type,
        (false, false) => From::Team,
    };
    Ok((who, from))
}

type ReviewScope = (Option<i64>, Option<String>);

/// Where a team's exceptions say "No review" for pull requests, each as its project and type.
/// Somebody chose that before reviews came before a pull request, and it still means none.
/// A line that only goes by its finished issues says nothing about pull requests here.
pub(crate) fn pulls_without_review(
    conn: &Connection,
    team: i64,
) -> Result<Vec<ReviewScope>, CoreError> {
    let sql = format!(
        "SELECT nullif(project_id, {WHOLE_TEAM}), nullif(type, '{EVERY_TYPE}') FROM who_checks
         WHERE team_id = ?1 AND pulls = '{}' AND (project_id <> {WHOLE_TEAM} OR type <> '{EVERY_TYPE}')",
        WhoChecks::Nobody.word()
    );
    Ok(conn
        .prepare_cached(&sql)?
        .query_map([team], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?)
}

/// Who checks the work of one issue, and the line that says so in words.
pub(crate) fn checks_issue(conn: &Connection, issue: i64) -> Result<ChecksIt, CoreError> {
    let (team, prefix, project, name, kind): (
        i64,
        String,
        Option<i64>,
        Option<String>,
        Option<String>,
    ) = conn.query_row(
        "SELECT i.team_id, t.prefix, i.project_id, p.name, i.type
             FROM issues i JOIN teams t ON t.id = i.team_id
             LEFT JOIN projects p ON p.id = i.project_id
             WHERE i.id = ?1",
        [issue],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )?;
    let (who, from) = who_checks(conn, team, project, kind.as_deref(), What::Issue)?;
    let name = if let Some(id) = project
        && matches!(from, From::Project | From::TypeInProject)
        && crate::imported::from_outside(conn, "project", id)?
    {
        format!("number {id}")
    } else {
        name.unwrap_or_default()
    };
    let kind = kind.unwrap_or_default();
    let set_for = match from {
        From::TypeInProject => format!("the type {kind} in the project {name}"),
        From::Project => format!("the project {name}"),
        From::Type => format!("the type {kind}"),
        From::Team => format!("the team {prefix}"),
    };
    Ok(ChecksIt { who, from, set_for })
}

/// Whether the same choice of who checks counts for an issue as would for one of this team,
/// project and type, for finished issues and for pull requests.
///
/// Who checks its work isn't an agent's to choose. So an agent doesn't put an issue into
/// another place if this says no: see `edit_issue::set`. The type and the team of an issue are
/// the owner's to change.
pub(crate) fn same_choice(
    conn: &Connection,
    issue: i64,
    team: i64,
    project: Option<i64>,
    kind: Option<&str>,
) -> Result<bool, CoreError> {
    let choices = here_and_there(conn, issue, team, project, kind)?;
    Ok(choices.iter().all(|(here, there)| here == there))
}

/// Whether a looser choice would count for one of this team, project and type than for an
/// issue, for finished issues or for pull requests. An agent doesn't file the same work anew
/// there: see `issues::not_filed_around`. A stricter place is no way around a check.
pub(crate) fn looser_choice(
    conn: &Connection,
    issue: i64,
    team: i64,
    project: Option<i64>,
    kind: Option<&str>,
) -> Result<bool, CoreError> {
    let choices = here_and_there(conn, issue, team, project, kind)?;
    Ok(choices
        .iter()
        .any(|(here, there)| there.is_looser_than(*here)))
}

/// Who checks an issue, and who would check one of this team, project and type: for finished
/// issues, and then for pull requests.
fn here_and_there(
    conn: &Connection,
    issue: i64,
    team: i64,
    project: Option<i64>,
    kind: Option<&str>,
) -> Result<[(WhoChecks, WhoChecks); 2], CoreError> {
    let (its_team, its_project, its_kind): (i64, Option<i64>, Option<String>) = conn.query_row(
        "SELECT team_id, project_id, type FROM issues WHERE id = ?1",
        [issue],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let both = |what| -> Result<_, CoreError> {
        let (here, _) = who_checks(conn, its_team, its_project, its_kind.as_deref(), what)?;
        let (there, _) = who_checks(conn, team, project, kind, what)?;
        Ok((here, there))
    };
    Ok([both(What::Issue)?, both(What::Pull)?])
}

/// The line that says who checks, as it follows a sentence about that: " (set for the team
/// TST)". Nothing where the line says "Nobody" and the work waits for a check all the same:
/// then the line isn't the reason.
fn by_the_line(checks: &ChecksIt) -> String {
    match checks.who {
        WhoChecks::Nobody => String::new(),
        _ => format!(" (set for {})", checks.set_for),
    }
}

/// The refusal for an agent where only the owner checks, by the line that says so.
fn the_owner_checks(issue: &Found, checks: &ChecksIt, then: &str) -> String {
    format!(
        "Review pending. Only the owner can review {} (set for {}).{then}",
        issue.name, checks.set_for
    )
}

impl Store {
    /// Who checks an agent's work for a team, a project of it and a type of work, and which
    /// line says so. `what` is a finished issue or a pull request.
    pub fn who_checks(
        &self,
        team: &str,
        project: Option<i64>,
        kind: Option<&str>,
        what: What,
    ) -> Result<(WhoChecks, From), CoreError> {
        let kind = clean_type(kind)?;
        self.read(|conn| {
            let team = team_id(conn, team)?;
            who_checks(conn, team, project, kind.as_deref(), what)
        })
    }
}

fn waits_for_owner(issue: &str) -> CoreError {
    CoreError::Forbidden(format!(
        "Review pending. Only the owner can review {issue}."
    ))
}

/// Whether no agent may check an issue with this level.
pub(crate) fn only_the_owner_checks(tx: &Tx, issue: i64, level: &str) -> Result<bool, CoreError> {
    Ok(crate::views::owner_accepts(
        level,
        checks_issue(tx.conn, issue)?.who,
        NEEDS_CHECK,
    ))
}

fn already_waits(tx: &Tx, issue: &Found) -> Result<CoreError, CoreError> {
    let level = proof_level(tx.conn, issue.id)?;
    let who = if only_the_owner_checks(tx, issue.id, &level)? {
        "the owner"
    } else {
        "another agent, or the owner,"
    };
    // At the level "You" it is the level that says so, and no line of the team's setting.
    let line = match level.as_str() {
        "owner" => String::new(),
        _ => by_the_line(&checks_issue(tx.conn, issue.id)?),
    };
    Ok(CoreError::Invalid(format!(
        "{} already waits for {who} to check it{line}.",
        issue.name
    )))
}

/// What a refusal of a verdict ends with for an agent that holds the check and
/// can never give it.
const LET_IT_GO: &str = "Let it go.";

/// The check claim that this request's verdict comes with.
fn own_check(tx: &Tx, issue: &Found, crew: i64, level: &str) -> Result<Held, CoreError> {
    let claim = holder(tx.conn, issue.id)?;
    let holds = claim
        .as_ref()
        .is_some_and(|claim| claim.check && claim.crew == crew);
    if level == "owner" {
        return Err(match waits_for_owner(&issue.name) {
            CoreError::Forbidden(why) if holds => {
                CoreError::Forbidden(format!("{why} {LET_IT_GO}"))
            }
            refused => refused,
        });
    }
    // Whoever has the check already finishes it under the choice that counted when they took
    // it, also if another kind of model, or nobody, is to check here since. That is meant so:
    // a check once started is kept, whoever signs on later and whatever is chosen. Only
    // "Only me" reaches a check that is under way.
    if holds && only_the_owner_checks(tx, issue.id, level)? {
        let checks = checks_issue(tx.conn, issue.id)?;
        return Err(CoreError::Forbidden(the_owner_checks(
            issue,
            &checks,
            &format!(" {LET_IT_GO}"),
        )));
    }
    // With nobody on it, what a claim would be refused for comes first, so that
    // nobody is told to claim what they can't.
    if claim.is_none() {
        if !may_work_in(tx.conn, crew, issue.team)? {
            return Err(wrong_team(tx.conn, issue, "check")?);
        }
        may_take_check(tx.conn, tx.now, crew, issue)?;
    }
    free_or_mine(tx, issue.id)?;
    let Some(claim) = claim.filter(|claim| claim.check) else {
        return Err(CoreError::Invalid(format!(
            "Claim {} first, then check it.",
            issue.name
        )));
    };
    // Asked again now: it may have worked on the issue since it claimed it.
    let work = work_to_check(tx.conn, issue.id)?;
    if let Some(how) = own_part(tx.conn, issue, crew, &work, Checker::Claim(claim.id))? {
        return Err(own_work(format!(
            "{how}, so you can't check it. Let it go, so that somebody else can check it."
        )));
    }
    Ok(claim)
}

const SAME_RUN: &str = "from the same run as the work";
const SAME_FOLDER: &str = "from the same folder as the work";

/// Whether the session that speaks has this claim. A session can go to another folder for one
/// of its issues only, so the folder counts for the issue that it speaks about from there.
fn has_it_here(tx: &Tx, held: Option<&Held>) -> bool {
    held.is_some_and(|claim| tx.ctx.session.as_ref() == Some(&claim.session))
}

fn note_work(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    if let Some((session, _)) = claims::own_session(tx.conn, tx.ctx, false)? {
        claims::note_place(tx, session, Some(issue))?;
    }
    Ok(())
}

pub(crate) fn pass_waits(conn: &Connection, claim: i64, issue: &Found) -> Result<bool, CoreError> {
    Ok(same_place(conn, issue.id, Checker::Claim(claim))?
        .0
        .is_some())
}

fn check_mark(conn: &Connection, claim: &Held) -> Result<Option<&'static str>, CoreError> {
    let (run, folder) = same_place(conn, claim.issue, Checker::Claim(claim.id))?;
    Ok(if run.is_some() {
        Some(SAME_RUN)
    } else if folder {
        Some(SAME_FOLDER)
    } else {
        None
    })
}

/// A check that passed: every line is met, and the issue is done.
fn accept(tx: &Tx, issue: &Found, comment: i64, text: &str) -> Result<(), CoreError> {
    let mut statement = tx.conn.prepare(
        "SELECT id, met_at IS NULL FROM done_means WHERE issue_id = ?1 ORDER BY position, id",
    )?;
    let all: Vec<(i64, bool)> = statement
        .query_map([issue.id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    // Numbered from 1, as the issue shows them, and by the numbers that they keep.
    let unmet = (1_usize..).zip(all).filter(|(_, (_, unmet))| *unmet);
    let (lines, ids): (Vec<usize>, Vec<i64>) = unmet.map(|(line, (id, _))| (line, id)).unzip();
    tx.conn.execute(
        "UPDATE done_means SET met_at = ?1, proof = ?2, author = ?3
         WHERE issue_id = ?4 AND met_at IS NULL",
        params![tx.now, text, tx.ctx.actor.author()?, issue.id],
    )?;
    tx.event(
        "check.pass",
        Some(issue.id),
        Value::Null,
        json!({ "comment": comment, "lines": lines, "ids": ids }),
    )?;
    // Finishing it ends the claim, whoever's it is.
    move_to(tx, issue.id, "done")
}

/// After a failure, ask for a checker unless "Another agent" would let the same
/// work through on the worker's word alone. A move back by hand counts too.
pub(crate) fn ask_for_a_checker(conn: &Connection, issue: i64) -> Result<bool, CoreError> {
    Ok(crate::issues::chosen_level(conn, issue)? == "checks"
        && checks_issue(conn, issue)?.who != WhoChecks::Nobody)
}

/// A check that failed: back to To do, with the reason for whoever takes it.
/// The handoff holds only that reason, so that nobody's words stand under
/// another's name. What the worker wrote is shown beside it.
fn send_back(
    tx: &Tx,
    issue: &Found,
    mine: Option<Held>,
    comment: i64,
    text: &str,
) -> Result<(), CoreError> {
    // The owner ends whatever check there is.
    let checking = holder(tx.conn, issue.id)?.filter(|claim| claim.check);
    if let Some(claim) = checking {
        claims::end(tx, &claim, Ending::Checked, None)?;
    }
    move_to(tx, issue.id, "todo")?;
    let verdict = NewHandoff {
        next: text.into(),
        ..NewHandoff::default()
    };
    let handoff = add_handoff(tx, issue.id, mine.map(|claim| claim.id), &verdict)?;
    let mut before = json!({});
    let mut after = json!({ "comment": comment, "handoff": handoff });
    // After a failure, meeting the lines alone won't pass it again.
    if ask_for_a_checker(tx.conn, issue.id)? {
        crate::issues::write_level(tx, issue.id, Some("agent"))?;
        before["proof_level"] = json!("checks");
        after["proof_level"] = json!("agent");
    }
    tx.event("check.fail", Some(issue.id), before, after)?;
    let about = About::issue(issue.id).comment(Some(comment));
    inbox::tell(tx, InboxKind::SentBack, about)
}

/// Refuses a handoff with a text that is too long.
fn handoff_fits(h: &NewHandoff) -> Result<(), CoreError> {
    for (text, what) in [
        (&h.tried, "What was tried"),
        (&h.works, "What works"),
        (&h.next, "What comes next"),
    ] {
        at_most(LONG, text, what, ATTACH)?;
    }
    at_most_if_any(
        PATH,
        h.branch.as_deref(),
        "The name of a branch",
        "Give its name and nothing else.",
    )
}

/// Saves a handoff that somebody wrote, and gives back its id.
fn add_handoff(tx: &Tx, issue: i64, claim: Option<i64>, h: &NewHandoff) -> Result<i64, CoreError> {
    tx.conn.execute(
        "INSERT INTO handoffs(issue_id, claim_id, tried, works, next, branch, at, author)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            issue,
            claim,
            h.tried,
            h.works,
            h.next,
            h.branch,
            tx.now,
            tx.ctx.actor.author()?
        ],
    )?;
    Ok(tx.conn.last_insert_rowid())
}

/// The attachment and the version of it that a proof rests on, if they are ones
/// it may.
pub(crate) fn usable(tx: &Tx, issue: &Found, wanted: ProofFile) -> Result<(i64, u32), CoreError> {
    let (on, trashed): (Option<i64>, bool) = tx
        .conn
        .query_row(
            "SELECT issue_id, trashed_at IS NOT NULL FROM attachments WHERE id = ?1",
            [wanted.id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| CoreError::NotFound("There's no such attachment.".into()))?;
    if on != Some(issue.id) {
        return Err(CoreError::Invalid(format!(
            "That attachment isn't on {}.",
            issue.name
        )));
    }
    if trashed {
        return Err(CoreError::Invalid("That attachment is in Trash.".into()));
    }
    Ok((wanted.id, version_of(tx, wanted)?))
}

/// The version that was asked for. Without one it is the newest, but only for
/// whoever added that: anyone else may not have seen what it holds, so they
/// have to say which one they mean.
fn version_of(tx: &Tx, wanted: ProofFile) -> Result<u32, CoreError> {
    let mut statement = tx.conn.prepare(
        "SELECT version, author FROM attachment_versions
         WHERE attachment_id = ?1 ORDER BY version DESC",
    )?;
    let versions: Vec<(u32, String)> = statement
        .query_map([wanted.id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    let Some((newest, author)) = versions.first() else {
        return Err(CoreError::Invalid(
            "That attachment has no saved version.".into(),
        ));
    };
    let why = match wanted.version {
        Some(version) if versions.iter().any(|(there, _)| *there == version) => {
            return Ok(version);
        }
        Some(version) => format!("File number {} has no version {version}.", wanted.id),
        None if *author == tx.ctx.actor.author()? => return Ok(*newest),
        None => format!(
            "Somebody else added the newest version of file number {}, so say which version \
             you mean.",
            wanted.id
        ),
    };
    let mut listed = Vec::new();
    for (version, author) in versions.iter().take(VERSIONS_LISTED) {
        let by = brief_parts::author(
            &shown(tx.conn, author.clone())?,
            author.starts_with("person:"),
        );
        listed.push(format!("version {version} by {by}"));
    }
    let older = versions.len().saturating_sub(VERSIONS_LISTED);
    if older > 0 {
        listed.push(format!("{older} older ones"));
    }
    Err(CoreError::Invalid(format!(
        "{why} It has: {}.",
        listed.join(", ")
    )))
}

/// Marks a line as met with this proof, and gives back what the history keeps:
/// what the line had before, and what it has now.
fn prove_line(
    tx: &Tx,
    issue: &Found,
    line: u32,
    words: Option<&str>,
    file: Option<(i64, u32)>,
) -> Result<(Value, Value), CoreError> {
    let mut statement = tx
        .conn
        .prepare("SELECT id FROM done_means WHERE issue_id = ?1 ORDER BY position, id")?;
    let lines: Vec<i64> = statement
        .query_map([issue.id], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    let found = usize::try_from(line)
        .ok()
        .and_then(|line| line.checked_sub(1))
        .and_then(|at| lines.get(at));
    let Some(&id) = found else {
        let has = match lines.len() {
            0 => "no \"done means\" lines".into(),
            1 => "1 \"done means\" line".into(),
            count => format!("{count} \"done means\" lines"),
        };
        return Err(CoreError::Invalid(format!(
            "{} has {has}, so there's no line {line}.",
            issue.name
        )));
    };
    let before: Value = tx.conn.query_row(
        "SELECT met_at, proof, attachment_id, author, attachment_version
         FROM done_means WHERE id = ?1",
        [id],
        |r| {
            Ok(json!({
                "line": line,
                // The place of a line changes, and this doesn't.
                "id": id,
                "met_at": r.get::<_, Option<Ms>>(0)?,
                "proof": r.get::<_, Option<String>>(1)?,
                "attachment": r.get::<_, Option<i64>>(2)?,
                "by": r.get::<_, Option<String>>(3)?,
                "version": r.get::<_, Option<u32>>(4)?,
            }))
        },
    )?;
    tx.conn.execute(
        "UPDATE done_means SET met_at = ?1, proof = ?2, attachment_id = ?3,
             attachment_version = ?4, author = ?5
         WHERE id = ?6",
        params![
            tx.now,
            words,
            file.map(|(id, _)| id),
            file.map(|(_, version)| version),
            tx.ctx.actor.author()?,
            id
        ],
    )?;
    let after = json!({
        "line": line,
        "proof": words,
        "attachment": file.map(|(id, _)| id),
        "version": file.map(|(_, version)| version),
    });
    Ok((before, after))
}
