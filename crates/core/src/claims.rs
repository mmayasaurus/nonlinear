//! Claims: an agent's temporary hold on an issue. Who may take one, what keeps
//! it going, and every way it ends.
//!
//! A sign of life refreshes a session and its live claims together. Time the
//! computer was asleep never counts against either.

use std::collections::{BTreeSet, HashSet};
use std::path::{Path, PathBuf};

pub(crate) use nonlinear_wire::NEEDS_CHECK;
use nonlinear_wire::name_key;
use rusqlite::{Connection, OptionalExtension, ToSql, named_params, params};
use serde_json::{Value, json};

use crate::access::find_to_change;
use crate::asks::waits;
use crate::clock::ago;
use crate::crew::{self, SHIFTS};
use crate::inbox::{self, About};
use crate::issues::{Found, find_issue, is_there, issue_name, optional, shown_id};
use crate::moved_issues::old_ids;
use crate::overlaps::overlaps;
use crate::proof::{may_take_check, pass_waits};
use crate::sizes::{LONG, OTHERS, SHORTER, at_most_if_any};
use crate::store::SYSTEM;
use crate::teams::{Status, Way, finishes, move_issue, move_to};
use crate::views::{blockers, branch_name, handoffs};
use crate::{
    Actor, ClaimReply, CoreError, Ctx, Field, Had, HeldIssue, InboxKind, Limits, Ms, Sign, Spot,
    StandDownCode, Store, TrashKind, Tx,
};

/// The two tables that keep `last_heard`, `last_moved`, `expires_at` and
/// `ended_at`, each with the column that says which session a row is about.
pub(crate) const TIMED: [(&str, &str); 2] = [("sessions", "id"), ("claims", "session_id")];

/// Which sessions count as being on shift, for whoever wants to give work to
/// their agent or waits for it. One that started by itself and holds no claim
/// doesn't: its agent only said something, and may have been closed since. Nor
/// does one whose run has ended, which is only open for what it had claimed.
pub(crate) const ON_SHIFT: &str = "sessions.ended_at IS NULL AND sessions.run_ended_at IS NULL
     AND sessions.expires_at >= :now
     AND (NOT sessions.by_itself OR EXISTS(
         SELECT 1 FROM claims
         WHERE claims.session_id = sessions.id AND claims.ended_at IS NULL))";

/// Which sessions count as being at work: on shift, and with an issue to work on or to
/// check. The one place that decides it, for the owner's list of the crew and for the app.
pub(crate) fn working() -> String {
    format!(
        "{ON_SHIFT} AND EXISTS(SELECT 1 FROM claims
             WHERE claims.session_id = sessions.id AND claims.ended_at IS NULL)"
    )
}

/// The settings that hold a time: when the housekeeping last ran, and when the
/// computer last woke up or had its clock set, from which on quiet time counts.
const LAST_TICK: &str = "last_tick";
const COUNTS_FROM: &str = "counts_from";

/// What comes before the reason of an agent that let go of a check. Without it the
/// reason would read as if the work had been given up.
const OF_THE_CHECK: &str = "Only the check was let go, not the work: ";

/// How many of its comments an automatic handoff quotes, and how much of each.
const TRIED_COMMENTS: usize = 5;
const TRIED_LENGTH: usize = 300;

/// Whose doing it was that a claim ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Whose {
    /// The agent's own: it did something that ends a claim, and knows.
    Own,
    /// Not the agent's. It lost the claim, and may still be at work on the issue.
    Lost,
}

/// Makes `Ending` with a list of all the ways there are, the word that each is stored as,
/// and whose doing it is. So a new way can't be without any of these.
macro_rules! endings {
    ($($(#[$about:meta])* $name:ident: $stored:literal, $whose:ident,)*) => {
        /// Why a claim ended.
        #[derive(Debug, Clone, Copy, PartialEq, Eq)]
        pub(crate) enum Ending {
            $($(#[$about])* $name,)*
        }

        impl Ending {
            const ALL: &[Ending] = &[$(Ending::$name,)*];

            /// As it is stored.
            fn reason(self) -> &'static str {
                match self {
                    $(Ending::$name => $stored,)*
                }
            }

            /// Whether the agent ended it itself, or lost the claim.
            fn whose(self) -> Whose {
                match self {
                    $(Ending::$name => Whose::$whose,)*
                }
            }
        }
    };
}

endings! {
    /// Nothing was heard from the agent for too long.
    Quiet: "quiet", Lost,
    /// The agent let it go.
    Unclaimed: "unclaimed", Own,
    /// The agent signed off.
    SignedOff: "signed off", Own,
    /// The agent took over from this session in another one.
    TakenOver: "taken over", Lost,
    /// The session had gone quiet when the agent started another one.
    Lapsed: "lapsed", Lost,
    /// The owner ended it.
    Owner: "owner", Lost,
    /// The owner gave the issue to someone else.
    Moved: "moved", Lost,
    /// The issue was finished.
    Finished: "finished", Own,
    /// A pull request that finishes the issue was merged.
    Merged: "merged", Lost,
    /// The agent claimed something else while its question here was open.
    Waiting: "waiting", Own,
    /// The check gave its verdict: it failed.
    Checked: "checked", Own,
    /// The owner moved the issue into or out of needing a check. Kept as the
    /// owner's, and ending it leaves the status the owner chose.
    Overruled: "owner", Lost,
    /// Somebody moved the issue to where nobody works on it.
    NewStatus: "new status", Lost,
    /// The issue went to another team, and the agent doesn't work there.
    AnotherTeam: "another team", Lost,
    /// Nonlinear went back to a backup in which the claim was still open.
    WentBack: "went back", Lost,
    /// The agent isn't in the crew any more.
    Retired: "retired", Lost,
    /// The issue went into the trash.
    Trashed: "trash", Lost,
}

impl Ending {
    /// Whether a claim that ended for this reason, as it is stored, was lost. `by_itself`
    /// says that its agent was the one that ended it. An issue can be finished, and a
    /// check get its verdict, by the owner as well, and then the agent has done nothing.
    /// A reason that nobody knows counts as lost, and so does an end of which nobody knows
    /// who did it: an agent is better told once too often than left at work on what
    /// somebody else has.
    fn lost(reason: Option<&str>, by_itself: bool) -> bool {
        let own = |way: &Ending| way.whose() == Whose::Own && Some(way.reason()) == reason;
        !by_itself || !Ending::ALL.iter().any(own)
    }
}

/// What happened to a claim, for the agent that had it, from the stored reason.
fn what_happened(reason: Option<&str>) -> &'static str {
    match reason {
        Some("quiet") => "nothing was heard from you for too long",
        Some("unclaimed") => "you let it go",
        Some("signed off") => "you signed off",
        Some("taken over" | "lapsed") => "you started a new session",
        Some("owner") => "the owner ended it",
        Some("moved") => "the owner gave the issue to someone else",
        Some("finished") => "the issue was finished",
        Some("merged") => "its pull request was merged",
        Some("waiting") => "you claimed something else while it waited for an answer",
        // Only a check that failed ends a claim like this.
        Some("checked") => "the work was sent back",
        Some("new status") => "the issue was given another status",
        Some("another team") => "the issue went to another team",
        Some("went back") => "Nonlinear restored a backup",
        Some("retired") => "the owner retired you",
        Some("trash") => "the owner moved it to Trash",
        _ => "it was ended",
    }
}

/// A claim that hasn't ended.
pub(crate) struct Held {
    pub id: i64,
    pub issue: i64,
    /// It is a claim to check the work, not to do it.
    pub check: bool,
    pub crew: i64,
    /// The crew member's name.
    pub name: String,
    pub session: String,
    pub since: Ms,
    pub last_heard: Ms,
}

impl Store {
    /// Takes an issue for the agent that asks. `anyway` takes one that is
    /// blocked, and nothing else that would be refused. `with` names the other
    /// issues of the same command: none of them is let go because a question
    /// waits there. What isn't an issue's ID is ignored in it.
    pub fn claim(
        &self,
        ctx: &Ctx,
        id: &str,
        anyway: bool,
        with: &[String],
    ) -> Result<ClaimReply, CoreError> {
        self.claim_at(ctx, id, anyway, with, None)
    }

    /// A first claim can also start the shift. A refusal must leave neither behind.
    pub fn claim_at(
        &self,
        ctx: &Ctx,
        id: &str,
        anyway: bool,
        with: &[String],
        start_here: Option<(crate::SignOn, &Spot)>,
    ) -> Result<ClaimReply, CoreError> {
        // Checked here because a repeated request never reaches the change.
        let crew = crew_member(
            ctx,
            "Claims are how agents hold an issue while they work on it, so you don't need one. \
             Set the issue's status or its owners instead.",
        )?;
        let others = others(with);
        self.write(ctx, "claim", &(id, anyway, with), |tx| {
            let others = others?;
            let started;
            let on_shift;
            let tx = if let (None, Some((mut on, at))) = (&ctx.session, start_here) {
                on.take_over = false;
                let session = crew::come_on_shift(tx, crew, &on, at, true)?;
                crate::runs::tie(tx, &session, at, Sign::Command)?;
                started = Ctx {
                    session: Some(session),
                    ..ctx.clone()
                };
                on_shift = Tx {
                    ctx: &started,
                    ..*tx
                };
                &on_shift
            } else {
                tx
            };
            let (session, limit) = own_session(tx.conn, tx.ctx, true)?.ok_or_else(|| {
                CoreError::SignOnRequired(
                    "You must be on shift to claim an issue. Sign on first, then try again.".into(),
                )
            })?;
            let issue = find_to_change(tx, id)?;
            if !may_work_in(tx.conn, crew, issue.team)? {
                return Err(wrong_team(tx.conn, &issue, "claim")?);
            }
            // An issue that needs a check is claimed for that.
            let needs_check = status_kind(tx.conn, issue.id)? == NEEDS_CHECK;
            if !needs_check {
                can_be_worked_on(tx, &issue)?;
            }
            let reply = |claim, check: bool, already_yours, let_go| {
                let handoffs = handoffs(tx.conn, issue.id)?;
                let (paused_project, paused_project_outside) = paused_project(tx.conn, issue.id)?;
                Ok(ClaimReply {
                    claim,
                    kind: kind_name(check).into(),
                    already_yours,
                    worktree: if already_yours {
                        crate::git_work::claimed_place(tx.conn, issue.id)?.map(|(_, place)| place)
                    } else {
                        None
                    },
                    pass_waits: check && pass_waits(tx.conn, claim, &issue)?,
                    overlaps: if check {
                        Vec::new()
                    } else {
                        overlaps(tx.conn, &issue, ctx.actor)?
                    },
                    handoffs,
                    let_go,
                    paused_project,
                    paused_project_outside,
                })
            };
            if let Some(claim) = holder(tx.conn, issue.id)? {
                return if claim.session == session {
                    reply(claim.id, claim.check, true, Vec::new())
                } else {
                    Err(claimed(tx, &claim, &issue.name))
                };
            }
            crate::next_for::check(tx.conn, crew, &issue)?;
            let kept = crate::next_for::of(tx.conn, issue.id)?.is_some();
            crate::resting::check_new(tx, crew, session)?;
            crate::pause::check(tx, crew, session, &issue)?;
            // A number chosen by the agent is subject to the same hold as next.
            // The owner gives work directly in end_claim, and a repeat returned above. What the
            // owner keeps for this agent is given, too.
            if !needs_check
                && !kept
                && let Some(waiting) =
                    crate::waits_for_me::held_back(tx.conn, issue.id, crew, limit)?
            {
                let reason = nonlinear_wire::waiting_for_owner(waiting);
                return Err(CoreError::StandDown {
                    code: StandDownCode::WaitsForMe,
                    message: format!(
                        "{reason} Take no new work. Work that has begun goes on. \
                         Continue it, check finished work or follow up on answers. \
                         Otherwise stop until the owner lifts the hold."
                    ),
                    detail: json!({ "waiting": waiting }),
                });
            }
            // Being blocked doesn't keep work from being checked.
            let blocked_by = if needs_check {
                may_take_check(tx.conn, tx.now, crew, &issue)?;
                Vec::new()
            } else {
                blockers(tx.conn, issue.id)?
            };
            if !blocked_by.is_empty() {
                if !anyway {
                    return Err(blocked(&issue.name, &blocked_by));
                }
                tx.event(
                    "claim.override",
                    Some(issue.id),
                    Value::Null,
                    json!({ "blocked_by": blocked_by }),
                )?;
            }
            let claim = start(tx, issue.id, session, needs_check, false)?;
            // Before the reply, so that what is let go isn't named as overlapping.
            let let_go = let_go_waiting(tx, crew, issue.id, &others)?;
            reply(claim, needs_check, false, let_go)
        })
    }

    /// Lets go of an issue the agent has now. `reason` is kept in the history, and
    /// in a handoff for whoever takes the issue next.
    pub fn unclaim(&self, ctx: &Ctx, id: &str, reason: Option<&str>) -> Result<(), CoreError> {
        crew_member(
            ctx,
            "Only the agent holding a claim can release it. As the owner, you can end or reassign \
             the claim.",
        )?;
        let fits = at_most_if_any(LONG, reason, "A reason", SHORTER);
        self.write(ctx, "unclaim", &(id, reason), |tx| {
            fits?;
            let issue = find_to_change(tx, id)?;
            free_or_mine(tx, issue.id)?;
            let claim = holder(tx.conn, issue.id)?.ok_or_else(|| {
                CoreError::Invalid(format!("You have no claim on {} to release.", issue.name))
            })?;
            end(tx, &claim, Ending::Unclaimed, optional(reason))
        })
    }

    /// Ends the claim on an issue, or gives the issue to the crew member `move_to`: to work on
    /// it, or to check it if that is what it needs. Owner only. If that one isn't on shift, the
    /// issue waits for it. Without `move_to`, an issue that waits for somebody is free again.
    ///
    /// `had` is who had the issue when it was shown to the owner. If somebody else has it by
    /// now, or the same agent with a later claim, nothing happens, and the refusal says who
    /// has it, as for a move by hand.
    pub fn end_claim(
        &self,
        ctx: &Ctx,
        id: &str,
        move_to: Option<i64>,
        had: Option<&Had>,
    ) -> Result<(), CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can end or reassign a claim. To release your own claim, unclaim \
                 the issue."
                    .into(),
            ));
        }
        self.write(ctx, "end_claim", &(id, move_to, had), |tx| {
            let issue = find_to_change(tx, id)?;
            let claim = holder(tx.conn, issue.id)?;
            let Some(crew) = move_to else {
                if claim.is_none()
                    && had.is_none()
                    && crate::next_for::of(tx.conn, issue.id)?.is_some()
                {
                    return crate::next_for::keep(tx, issue.id, None);
                }
                let claim = claim.ok_or_else(|| {
                    CoreError::Invalid(format!(
                        "{} is unclaimed. There’s no claim to end.",
                        issue.name
                    ))
                })?;
                was_shown(tx.conn, &claim, had)?;
                return end(tx, &claim, Ending::Owner, None);
            };
            if claim.as_ref().is_some_and(|claim| claim.crew == crew) {
                return Ok(());
            }
            if let Some(claim) = &claim {
                was_shown(tx.conn, claim, had)?;
            }
            let needs_check = can_be_given(tx, crew, &issue)?;
            let Some(session) = on_shift(tx, crew)? else {
                if let Some(claim) = claim {
                    end(tx, &claim, Ending::Owner, None)?;
                }
                return crate::next_for::keep(tx, issue.id, Some(crew));
            };
            crate::resting::check_new(tx, crew, &session)?;
            if let Some(claim) = claim {
                end(tx, &claim, Ending::Moved, None)?;
            }
            start(tx, issue.id, &session, needs_check, true)?;
            Ok(())
        })
    }

    /// How many agents are at work now: on shift, with an issue to work on or to check. For
    /// the app, which asks the owner before it leaves them alone. Whoever has just stopped
    /// doesn't count, although its issue still waits for it.
    pub fn agents_at_work(&self) -> Result<u32, CoreError> {
        self.read(|conn| {
            let now = awake_until(conn, self.now(), self.limits())?;
            let count = format!(
                "SELECT count(DISTINCT crew_id) FROM sessions WHERE {}",
                working()
            );
            Ok(conn.query_row(&count, named_params! { ":now": now }, |r| r.get(0))?)
        })
    }

    /// Notes a sign of life from a session, which adds nothing to the history,
    /// and says whether it is still open. One from a session that has ended, if
    /// only in this very moment, changes nothing. A command is the agent's own word,
    /// also one that only looks: that is how a look is counted.
    pub fn heard(&self, session: &str, sign: Sign) -> Result<bool, CoreError> {
        let live = self.without_history(|tx| {
            let live: Option<bool> = tx
                .conn
                .query_row(
                    "SELECT ended_at IS NULL FROM sessions WHERE id = ?1",
                    [session],
                    |r| r.get(0),
                )
                .optional()?;
            match (live, sign) {
                (Some(true), Sign::Command) => said_itself(tx, session)?,
                (Some(true), _) => refresh(tx, session, sign)?,
                _ => {}
            }
            Ok(live)
        })?;
        live.ok_or_else(|| CoreError::NotFound("There's no such session.".into()))
    }

    /// The same for a change that a session's agent asked for from this place. Where there are
    /// neither hooks nor a wrapper, only such a command says where the agent is at work.
    /// So the session goes along to another git worktree, and what changes there counts
    /// from now on. Where there is no git, nothing can be watched, and the session stays
    /// where it was: its agent may only have looked something up.
    pub fn asked_from(&self, session: &str, from: &Spot) -> Result<(), CoreError> {
        let limits = self.limits();
        let moves = |conn: &Connection| {
            // Time the computer slept doesn't count, as when signing on.
            moves_to(conn, session, from, awake_until(conn, self.now(), limits)?)
        };
        let Some(crew) = self.read(moves)? else {
            return self.without_history(|tx| said_itself(tx, session));
        };
        let ctx = Ctx {
            actor: Actor::Crew(crew),
            session: None,
            request_id: None,
        };
        let (folder, worktree) = (&from.folder, &from.worktree);
        self.write(&ctx, "asked_from", worktree, |tx| {
            // Looked up again: it may have ended just now, or be there already.
            if moves_to(tx.conn, session, from, tx.now)?.is_some() {
                continue_in(tx, session, folder, worktree.as_deref())?;
            }
            said_itself(tx, session)
        })
    }

    /// Lets what an ended run has left wait for as long as a command gives an agent that
    /// shows only by its commands that it is there. A command that only looks and names
    /// no run came from where the session is. It may be such an agent that goes on with
    /// its issue, and then nothing else would keep it while it works. It may as well be
    /// somebody who only looked. So this is no sign of life and names nobody: the session
    /// stays an ended run's, and whoever starts there next is not kept out.
    pub fn looked_at(&self, session: &str) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let until = tx.now + tx.limits.unseen;
            for (table, owner) in TIMED {
                // What has run out stays so.
                tx.conn.execute(
                    &format!(
                        "UPDATE {table} SET expires_at = max(expires_at, ?1)
                         WHERE {owner} = ?2 AND ended_at IS NULL AND expires_at >= ?3"
                    ),
                    params![until, session, tx.now],
                )?;
            }
            Ok(())
        })
    }

    /// The git worktrees where a file that changes is a sign of life: an agent works
    /// there on what it has claimed, and nobody else is there. First come those of
    /// agents that have no hooks and no wrapper, in case there isn't room for all.
    pub fn worktrees_to_watch(&self) -> Result<Vec<PathBuf>, CoreError> {
        let limits = self.limits();
        self.read(|conn| {
            // Time the computer slept doesn't count, as when signing on.
            let going = going_on(conn, awake_until(conn, self.now(), limits)?)?;
            let alone = alone(&going).map(|(_, worktree)| worktree.into());
            Ok(alone.collect())
        })
    }

    /// Notes where files are being watched right now: in these worktrees, and nowhere
    /// else. Most of the time that is noted already, and then nothing is written.
    pub fn note_watched(&self, worktrees: &[PathBuf]) -> Result<(), CoreError> {
        let limits = self.limits();
        let as_noted = self.read(|conn| {
            let going = going_on(conn, awake_until(conn, self.now(), limits)?)?;
            Ok(turned(&going, worktrees).is_empty())
        })?;
        if as_noted {
            return Ok(());
        }
        self.write(&SYSTEM, "note_watched", &(), |tx| {
            for (session, watched) in turned(&going_on(tx.conn, tx.now)?, worktrees) {
                set_watched(tx, session, watched)?;
            }
            Ok(())
        })
    }

    /// Notes that a file changed in a worktree, which is a sign of life of whoever
    /// works there alone. If it could have been one of several, it is nobody's.
    pub fn note_change_in(&self, worktree: &Path) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let going = going_on(tx.conn, tx.now)?;
            let whose = alone(&going).find(|(_, place)| Path::new(place) == worktree);
            match whose {
                Some((session, _)) => refresh(tx, &session.id, Sign::FileChange),
                None => Ok(()),
            }
        })
    }
}

// ---- Time ----

/// Makes up for time the computer was asleep, or a clock that went back: a
/// whole new limit for everything that hadn't run out at the last tick. What
/// had stays run out. Runs before anything else, so that nobody can take an
/// issue in the moment after waking.
pub(crate) fn catch_up(tx: &Tx) -> Result<(), CoreError> {
    let last = last_tick(tx.conn)?;
    keep_time(tx, LAST_TICK)?;
    // The first time there is nothing to make up for.
    let Some(last) = last else {
        return Ok(());
    };
    let passed = tx.now - last;
    // Freeze both sides of a claim together. A long gap or a clock change
    // still gets the ordinary wake-up treatment below.
    if let Some(pressed) = tx.work_gate.stopped_at()
        && passed > 0
        && passed <= tx.limits.gap
    {
        // A claim can have run out between the last tick and the press.
        let from = last.max(pressed);
        if from >= tx.now {
            return Ok(());
        }
        for (table, _) in TIMED {
            tx.conn.execute(
                &format!(
                    "UPDATE {table} SET expires_at=expires_at+?1, last_moved=min(last_moved+?1,?2)
                 WHERE ended_at IS NULL AND expires_at>=?3"
                ),
                [tx.now - from, tx.now, from],
            )?;
        }
    }
    // Keep the age of a wrapper's end at the last tick. Otherwise a delayed hook
    // could revive it at once, or a real continuation could wait for the clock to catch up.
    if passed < -crate::clock::SMALL_CORRECTION {
        tx.conn.execute(
            "UPDATE sessions SET run_ended_at = run_ended_at + ?1
             WHERE ended_at IS NULL AND run_ended_at > ?2",
            [passed, tx.now],
        )?;
    }
    // Up to `gap` either way is a late tick, or a small correction of the clock.
    if passed.abs() <= tx.limits.gap {
        return Ok(());
    }
    keep_time(tx, COUNTS_FROM)?;
    let slept = passed > 0;
    if !slept {
        // By the new time these would have a while to go. They stay as long
        // past their limit as they were. Claims need no such thing: the change
        // that set the last tick also ended every claim that had run out.
        tx.conn.execute(
            "UPDATE sessions SET expires_at = expires_at + ?1
             WHERE ended_at IS NULL AND expires_at < ?2",
            [passed, last],
        )?;
    }
    for session in live_sessions(tx.conn)? {
        let fresh = tx.now + limit_of(tx, &session)?;
        for (table, owner) in TIMED {
            // Sleep never makes a limit shorter. After the clock went back, the
            // old one means nothing. `last_heard` stays: nobody was heard from.
            // `last_moved` is only for counting quiet time, which this wasn't.
            tx.conn.execute(
                &format!(
                    "UPDATE {table} SET expires_at = iif(?1, max(expires_at, ?2), ?2),
                         last_moved = min(last_moved + ?3, ?4)
                     WHERE {owner} = ?5 AND ended_at IS NULL AND expires_at >= ?6"
                ),
                params![slept, fresh, passed.max(0), tx.now, session, last],
            )?;
        }
    }
    // A companion can outlast its session. Sleep doesn't count as silence, but it
    // doesn't take away the silence before it either.
    tx.conn.execute(
        "UPDATE sessions SET companion_heard = iif(companion_heard >= ?1, min(companion_heard + ?2, ?3), NULL)
         WHERE companion_heard IS NOT NULL",
        [last - tx.limits.quiet, passed, tx.now],
    )?;
    // Nor was that time in which a program in a wrapper was silent.
    tx.conn.execute(
        "UPDATE sessions SET program_heard = min(program_heard + ?1, ?2) WHERE ended_at IS NULL",
        [passed.max(0), tx.now],
    )?;
    tx.event(
        "clock.gap",
        None,
        Value::Null,
        json!({ "from": last, "to": tx.now }),
    )
}

/// Ends the claims that have run out.
pub(crate) fn end_quiet(tx: &Tx) -> Result<(), CoreError> {
    for claim in live_where(tx.conn, "claims.expires_at < ?1", tx.now)? {
        end(tx, &claim, Ending::Quiet, None)?;
    }
    Ok(())
}

/// Ends claims taken on after `after` that have run out, leaving earlier ones from a pending
/// restore for `put_back::settle` to end with its note.
pub(crate) fn end_quiet_after(tx: &Tx, after: i64) -> Result<(), CoreError> {
    for claim in live_where(tx.conn, "claims.expires_at < ?1", tx.now)? {
        if claim.id > after {
            end(tx, &claim, Ending::Quiet, None)?;
        }
    }
    Ok(())
}

/// When the housekeeping last ran.
pub(crate) fn last_tick(conn: &Connection) -> Result<Option<Ms>, CoreError> {
    kept_time(conn, LAST_TICK)
}

/// Remembers now under a name.
fn keep_time(tx: &Tx, name: &str) -> Result<(), CoreError> {
    tx.conn.execute(
        "INSERT INTO settings(key, value) VALUES(?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [name, &tx.now.to_string()],
    )?;
    Ok(())
}

fn kept_time(conn: &Connection, name: &str) -> Result<Option<Ms>, CoreError> {
    Ok(conn
        .query_row(
            "SELECT CAST(value AS INTEGER) FROM settings WHERE key = ?1",
            [name],
            |r| r.get(0),
        )
        .optional()?)
}

/// A live claim that last moved before this is running but quiet.
pub(crate) fn quiet_before(conn: &Connection, now: Ms, limits: Limits) -> Result<Ms, CoreError> {
    Ok(awake_until(conn, now, limits)? - limits.unseen)
}

/// Now, as far as time counts. Someone may look before `catch_up` has made up
/// for sleep or a clock change. Hold the time at the last tick in either direction.
pub(crate) fn awake_until(conn: &Connection, now: Ms, limits: Limits) -> Result<Ms, CoreError> {
    Ok(match last_tick(conn)? {
        Some(last) if now.abs_diff(last) > limits.gap.unsigned_abs() => last,
        _ => now,
    })
}

/// Whether a session's agent is heard from wherever it is at work, for a query on
/// sessions: its program has hooks, or `non run` looks after it. The one place that decides
/// it. Where the end of the run was heard, it isn't that something could have gone unseen
/// either. Files that are watched don't make it so: the agent may be at work in another
/// folder, or on something that changes no file for a while.
pub(crate) const SEEN: &str = "hooked OR wrapped OR run_ended_at IS NOT NULL";

/// How long a session may stay quiet.
pub(crate) fn limit_of(tx: &Tx, session: &str) -> Result<Ms, CoreError> {
    let seen = tx.conn.query_row(
        &format!("SELECT {SEEN} FROM sessions WHERE id = ?1"),
        [session],
        |r| r.get(0),
    )?;
    Ok(tx.limits.of(seen))
}

/// Notes a sign of life for a session that hasn't ended and for its live
/// claims. What has ended stays as it is. A file that changes where all of them are
/// seen is good for the shorter limit from then, and it never takes away what there was:
/// a command may have given more.
pub(crate) fn refresh(tx: &Tx, session: &str, sign: Sign) -> Result<(), CoreError> {
    if !crate::resting::active(tx, session, sign)? {
        return Ok(());
    }
    let file = sign == Sign::FileChange;
    let watched = "SELECT watched FROM sessions WHERE id = ?1";
    let limit = if file && tx.conn.query_row(watched, [session], |r| r.get(0))? {
        tx.limits.quiet
    } else {
        limit_of(tx, session)?
    };
    if sign != Sign::Running {
        crate::bells::before_activity(tx, session)?;
    }
    for (table, owner) in TIMED {
        tx.conn.execute(
            &format!(
                "UPDATE {table} SET last_heard = ?1,
                     expires_at = iif(?5, max(expires_at, ?2), ?2),
                     last_moved = iif(?3, ?1, last_moved)
                 WHERE {owner} = ?4 AND ended_at IS NULL"
            ),
            params![tx.now, tx.now + limit, sign != Sign::Running, session, file],
        )?;
    }
    Ok(())
}

/// Whose session this is, if a command from there moves it to another git worktree.
fn moves_to(
    conn: &Connection,
    session: &str,
    from: &Spot,
    now: Ms,
) -> Result<Option<i64>, CoreError> {
    let Some(worktree) = &from.worktree else {
        return Ok(None);
    };
    if is_somebody_elses(conn, worktree, session, now)? {
        return Ok(None);
    }
    Ok(conn
        .query_row(
            "SELECT crew_id FROM sessions
             WHERE id = ?1 AND ended_at IS NULL AND NOT (hooked OR wrapped)
                 AND worktree IS NOT ?2",
            [session, worktree],
            |r| r.get(0),
        )
        .optional()?)
}

/// Whether somebody else has a claim in this worktree. Then no session moves in: from
/// then on a file that changes there would be a sign of neither of them.
pub(crate) fn is_somebody_elses(
    conn: &Connection,
    worktree: &str,
    session: &str,
    now: Ms,
) -> Result<bool, CoreError> {
    let is_theirs = |one: &Going| one.id != session && one.has_claim && one.is_in(worktree);
    Ok(going_on(conn, now)?.iter().any(is_theirs))
}

// ---- Files that change ----

/// A session that somebody works in, and what counts when files change where it is.
struct Going {
    id: String,
    folder: String,
    worktree: Option<String>,
    /// It is noted that the files there are watched.
    watched: bool,
    has_claim: bool,
    /// Nothing was heard from it for so long that nobody waits for it any more.
    run_out: bool,
}

impl Going {
    /// Whether its agent can be the one that changes files in this worktree. One
    /// that knows of no worktree may have started before there was one around it.
    fn is_in(&self, worktree: &str) -> bool {
        let in_it = match &self.worktree {
            Some(mine) => mine == worktree,
            None => Path::new(&self.folder).starts_with(worktree),
        };
        in_it && !self.run_out
    }
}

/// The sessions that somebody works in. Those with no hooks and no wrapper come first,
/// and then the oldest. One whose run has ended is open only for its claims: whatever
/// changes there, it was somebody else.
fn going_on(conn: &Connection, now: Ms) -> Result<Vec<Going>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, folder, worktree, watched, expires_at < ?1, EXISTS(
             SELECT 1 FROM claims
             WHERE claims.session_id = sessions.id AND claims.ended_at IS NULL)
         FROM sessions WHERE ended_at IS NULL AND run_ended_at IS NULL
         ORDER BY hooked OR wrapped, started_at, rowid",
    )?;
    let going = statement
        .query_map([now], |r| {
            Ok(Going {
                id: r.get(0)?,
                folder: r.get(1)?,
                worktree: r.get(2)?,
                watched: r.get(3)?,
                run_out: r.get(4)?,
                has_claim: r.get(5)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(going)
}

/// Those that have a claim and a worktree of their own, each with that worktree.
fn alone(going: &[Going]) -> impl Iterator<Item = (&Going, &str)> {
    let has_it_alone = |worktree| going.iter().filter(|one| one.is_in(worktree)).count() == 1;
    going.iter().filter_map(move |one| {
        let worktree = one.worktree.as_deref()?;
        let counts = one.has_claim && one.is_in(worktree) && has_it_alone(worktree);
        counts.then_some((one, worktree))
    })
}

/// The sessions for which it is noted wrongly whether their files are watched, if
/// they are in these worktrees, and what is right.
fn turned<'a>(going: &'a [Going], watched: &[PathBuf]) -> Vec<(&'a str, bool)> {
    let watched: HashSet<&str> = alone(going)
        .filter(|(_, worktree)| watched.iter().any(|one| one == Path::new(worktree)))
        .map(|(session, _)| session.id.as_str())
        .collect();
    let of_each = going.iter().map(|one| (one, watched.contains(&*one.id)));
    of_each
        .filter(|(one, now)| one.watched != *now)
        .map(|(one, now)| (one.id.as_str(), now))
        .collect()
}

/// Notes that the files of a session are watched from now on, or not any more. That
/// never makes a limit shorter. When they no longer are, a file that changed may have
/// been the last sign, and nobody sees the next one. So the longer limit counts from the
/// last sign, or from when time last began to count.
fn set_watched(tx: &Tx, session: &str, watched: bool) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE sessions SET watched = ?1 WHERE id = ?2",
        params![watched, session],
    )?;
    if !watched {
        lengthen(tx, session)?;
    }
    tx.event(
        "session.watch",
        None,
        json!({ "session": session, "watched": !watched }),
        json!({ "session": session, "watched": watched }),
    )
}

/// Gives a session and its claims the limit that goes for it now, from the last sign or
/// from when time last began to count, if that is longer than what they have. This is
/// for when its agent may be where nobody sees what it does, and it is no sign of life.
pub(crate) fn lengthen(tx: &Tx, session: &str) -> Result<(), CoreError> {
    let limit = limit_of(tx, session)?;
    let from = kept_time(tx.conn, COUNTS_FROM)?.unwrap_or(0);
    for (table, owner) in TIMED {
        // What has run out stays so. A sign from a time that hasn't come yet is from
        // before the clock went back, and says nothing.
        tx.conn.execute(
            &format!(
                "UPDATE {table} SET expires_at = max(expires_at,
                     max(iif(last_heard - ?1 > ?2, 0, last_heard), ?3) + ?4)
                 WHERE {owner} = ?5 AND ended_at IS NULL AND expires_at >= ?1"
            ),
            params![tx.now, tx.limits.gap, from, limit, session],
        )?;
    }
    Ok(())
}

/// Counts a request as a sign of life, if it comes from a live session of the
/// crew member's own. It is the agent itself that asks, so its run isn't one that only a
/// hook has put it into any more.
pub(crate) fn asked(tx: &Tx) -> Result<(), CoreError> {
    match own_session(tx.conn, tx.ctx, false)? {
        Some((session, _)) => said_itself(tx, session),
        None => Ok(()),
    }
}

/// A command of a session's own agent has come from it: a sign of life, and the word
/// that it is the agent itself who is in this run.
fn said_itself(tx: &Tx, session: &str) -> Result<(), CoreError> {
    its_own_command(tx, session)?;
    refresh(tx, session, Sign::Command)
}

/// Notes that a command of a session's own agent has come from it. One that only looks
/// is such a command too: it is a sign of life everywhere else, and the start hook itself
/// tells an agent to read its issue. Whoever reads for hours is at work, and losing an
/// issue that somebody works on is worse than keeping one for 2 hours too long.
pub(crate) fn its_own_command(tx: &Tx, session: &str) -> Result<(), CoreError> {
    let first = tx.conn.execute(
        "UPDATE sessions SET run_by_hook = NULL WHERE id = ?1 AND run_by_hook IS NOT NULL",
        [session],
    )?;
    if first != 0 {
        tx.conn.execute(
            "UPDATE work_places SET by_hook = 0 WHERE by_hook AND session_id = ?1",
            [session],
        )?;
    }
    Ok(())
}

/// Sets a session and what it holds back to when its agent was last really heard from,
/// with the time that goes for it from then. What has run out by that ends with the next
/// look, as it does for everybody. What had run out before stays so.
pub(crate) fn heard_last(tx: &Tx, session: &str, heard: Ms) -> Result<(), CoreError> {
    for (table, owner) in TIMED {
        tx.conn.execute(
            &format!(
                "UPDATE {table} SET last_heard = ?1, expires_at = min(expires_at, ?2)
                 WHERE {owner} = ?3 AND ended_at IS NULL"
            ),
            params![heard, tx.now, session],
        )?;
    }
    lengthen(tx, session)
}

// ---- Who has what ----

/// The session a request comes from, if it is live and the crew member's own.
pub(crate) fn own_session<'a>(
    conn: &Connection,
    ctx: &'a Ctx,
    taking_work: bool,
) -> Result<Option<(&'a str, Option<u32>)>, CoreError> {
    let (Actor::Crew(crew), Some(session)) = (ctx.actor, ctx.session.as_deref()) else {
        return Ok(None);
    };
    // Read the limit with the session so that next and claim need no extra
    // query with no limit. A sign of life doesn't look at settings at all.
    let sql = "SELECT CASE WHEN ?3 THEN (SELECT value ->> '$' FROM settings WHERE key = 'waits_for_me') END
               FROM sessions WHERE id = ?1 AND crew_id = ?2 AND ended_at IS NULL";
    Ok(conn
        .prepare_cached(sql)?
        .query_row(params![session, crew, taking_work], |r| {
            Ok((session, r.get(0)?))
        })
        .optional()?)
}

fn live_sessions(conn: &Connection) -> Result<Vec<String>, CoreError> {
    let mut statement = conn.prepare("SELECT id FROM sessions WHERE ended_at IS NULL")?;
    let sessions = statement
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(sessions)
}

/// The live claims that fit a condition on one value, oldest first. The
/// condition goes into the query as it is, so it has to be text from this
/// program (`'static`), never text that came in.
fn live_where(
    conn: &Connection,
    condition: &'static str,
    value: impl ToSql,
) -> Result<Vec<Held>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT claims.id, claims.issue_id, claims.crew_id, crew.name, claims.session_id,
             claims.started_at, claims.last_heard, claims.kind = 'check'
         FROM claims JOIN crew ON crew.id = claims.crew_id
         WHERE claims.ended_at IS NULL AND {condition}"
    ))?;
    let mut claims: Vec<Held> = statement
        .query_map([value], |r| {
            Ok(Held {
                id: r.get(0)?,
                issue: r.get(1)?,
                crew: r.get(2)?,
                name: r.get(3)?,
                session: r.get(4)?,
                since: r.get(5)?,
                last_heard: r.get(6)?,
                check: r.get(7)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    // Asked to do this, SQLite reads every claim there ever was, in order.
    claims.sort_unstable_by_key(|claim| claim.id);
    Ok(claims)
}

/// The live claim on an issue. There is never more than one.
pub(crate) fn holder(conn: &Connection, issue: i64) -> Result<Option<Held>, CoreError> {
    Ok(live_where(conn, "claims.issue_id = ?1", issue)?.pop())
}

/// The issues that somebody has and that are to go into the trash: this one, or those of a
/// project or a team. For a crew member those that it has.
pub(crate) fn holding(
    conn: &Connection,
    kind: TrashKind,
    id: i64,
) -> Result<Vec<HeldIssue>, CoreError> {
    let which = match kind {
        TrashKind::Issue => "i.id = ?1",
        TrashKind::Project => "i.project_id = ?1",
        TrashKind::Team => "i.team_id = ?1",
        TrashKind::Crew => "claims.crew_id = ?1",
        // Nobody works on these.
        TrashKind::Link
        | TrashKind::Comment
        | TrashKind::File
        | TrashKind::Initiative
        | TrashKind::Automation
        | TrashKind::HouseRule
        | TrashKind::Template
        | TrashKind::Milestone
        | TrashKind::Status
        | TrashKind::Label
        | TrashKind::Fact
        | TrashKind::View
        | TrashKind::OwnField
        | TrashKind::Message
        | TrashKind::DocsFolder
        | TrashKind::Page
        | TrashKind::Canvas
        | TrashKind::Note
        | TrashKind::Chat
        | TrashKind::Look
        | TrashKind::Font => {
            return Ok(Vec::new());
        }
    };
    let mut statement = conn.prepare(&format!(
        "SELECT t.prefix || '-' || i.number, i.title, i.outside, crew.name, claims.kind = 'check',
             claims.started_at
         FROM claims JOIN issues i ON i.id = claims.issue_id JOIN teams t ON t.id = i.team_id
         JOIN crew ON crew.id = claims.crew_id
         WHERE claims.ended_at IS NULL AND i.trashed_at IS NULL AND {which}
         ORDER BY t.prefix, i.number"
    ))?;
    let held = statement
        .query_map([id], |r| {
            Ok(HeldIssue {
                id: r.get(0)?,
                title: r.get(1)?,
                outside: r.get(2)?,
                crew: r.get(3)?,
                check: r.get(4)?,
                since: r.get(5)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(held)
}

/// The name of an issue's project, if the owner has paused it. `next` offers nothing of
/// such a project, and a claim on one of its issues says so.
fn paused_project(conn: &Connection, issue: i64) -> Result<(Option<String>, bool), CoreError> {
    let sql = "SELECT p.id, p.name FROM issues i JOIN projects p ON p.id = i.project_id
               WHERE i.id = ?1 AND p.state = 'paused' AND p.trashed_at IS NULL";
    let project = conn
        .query_row(sql, [issue], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    match project {
        Some((id, name)) => Ok((
            Some(name),
            crate::imported::from_outside(conn, "project", id)?,
        )),
        None => Ok((None, false)),
    }
}

/// The live claims of a session.
pub(crate) fn held_by(conn: &Connection, session: &str) -> Result<Vec<Held>, CoreError> {
    live_where(conn, "claims.session_id = ?1", session)
}

/// Passes if whoever asks may change an issue as the one who works on it: they
/// have it from this very session, or nobody has it and they never did. The
/// owner always may.
pub(crate) fn free_or_mine(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    let crew = match tx.ctx.actor {
        Actor::Crew(id) => id,
        Actor::Owner | Actor::System => return Ok(()),
        // Refused here.
        Actor::ReadOnly => return tx.ctx.actor.author().map(drop),
    };
    if let Some(claim) = holder(tx.conn, issue)? {
        let name = issue_name(tx.conn, issue)?;
        if claim.crew != crew {
            return Err(claimed(tx, &claim, &name));
        }
        let message = match tx.ctx.session.as_deref() {
            Some(session) if session == claim.session => return Ok(()),
            Some(_) => format!(
                "Another session of yours has {name} now, so this one can't change it. \
                 Carry on in that one."
            ),
            None => format!(
                "You have {name} in a session, and this request didn't say which session \
                 it comes from. Sign on again in that session's folder, then repeat it."
            ),
        };
        return Err(CoreError::StandDown {
            code: StandDownCode::ClaimEnded,
            message,
            detail: json!({ "claim": claim.id, "since": claim.since, "can_claim": false }),
        });
    }
    // Nobody has it, so all of this crew member's claims on it have ended.
    match how_it_ended(tx.conn, (tx.now, tx.limits), issue, crew, None, None)? {
        Some(ended) => Err(ended.refusal()),
        None => Ok(()),
    }
}

/// What to do first to go on with an issue that the owner took away.
const ASK_FIRST: &str = " Ask the owner before continuing.";

/// What became of the last claim that a crew member had on an issue which it doesn't have
/// now.
struct Ended {
    /// When it ended and why, and what the issue needs now.
    message: String,
    /// What to do first to go on with it, if that can be done. It begins with a space.
    to_go_on: &'static str,
    /// A merge ended it, and the issue is still where that put it.
    as_it_was: bool,
    detail: Value,
}

impl Ended {
    /// As something that is told, and not a refusal of what was asked.
    fn into_news(self) -> String {
        // Only the advice to claim again loses "first" outside a refusal.
        if self.to_go_on != ASK_FIRST
            && let Some(again) = self.to_go_on.strip_suffix(" first.")
        {
            return format!("{}{again}.", self.message);
        }
        format!("{}{}", self.message, self.to_go_on)
    }

    fn refusal(self) -> CoreError {
        CoreError::StandDown {
            code: StandDownCode::ClaimEnded,
            message: format!("{}{}", self.message, self.to_go_on),
            detail: self.detail,
        }
    }
}

fn how_it_ended(
    conn: &Connection,
    (now, limits): (Ms, Limits),
    issue: i64,
    crew: i64,
    holder: Option<&Held>,
    which: Option<i64>,
) -> Result<Option<Ended>, CoreError> {
    type Row = (i64, Ms, Option<String>, bool, bool, Option<String>);
    let ended: Option<Row> = conn
        .query_row(
            "SELECT claims.id, claims.ended_at, end_reason, kind = 'check',
                 (SELECT run_ended_at IS NOT NULL FROM sessions WHERE id = session_id), ended_by
             FROM claims WHERE issue_id = ?1 AND crew_id = ?2 AND claims.ended_at IS NOT NULL
               AND (?3 IS NULL OR claims.id = ?3)
             ORDER BY claims.id DESC LIMIT 1",
            params![issue, crew, which],
            |r| {
                let (id, at, reason) = (r.get(0)?, r.get(1)?, r.get(2)?);
                Ok((id, at, reason, r.get(3)?, r.get(4)?, r.get(5)?))
            },
        )
        .optional()?;
    let Some((claim, at, reason, checking, after_a_run, ended_by)) = ended else {
        return Ok(None);
    };
    let status = status_kind(conn, issue)?;
    let by_itself = ended_by.is_some() && ended_by == Actor::Crew(crew).author().ok();
    let by_the_owner = ended_by == Actor::Owner.author().ok();
    let lost = Ending::lost(reason.as_deref(), by_itself);
    let pull = merged_with(conn, issue, claim)?;
    let as_it_was = pull.is_some() && !moved_since(conn, issue, claim)?;
    // Then there is nothing to go on with, whoever is asked about it.
    let in_the_trash = !is_there(conn, issue)?;
    let is_over = !in_the_trash
        && as_it_was
        && holder.is_none()
        && (status == NEEDS_CHECK || status == "done");
    if let Some(pull) = pull.filter(|_| is_over) {
        return Ok(Some(Ended {
            message: format!(
                "Pull request {pull} was merged, so {} {}. Your claim ended. Stop working on it. \
                 If something is still missing, say so on the issue, or file a new one.",
                issue_name(conn, issue)?,
                once_merged(&status),
            ),
            to_go_on: "",
            as_it_was,
            detail: json!({
                "claim": claim, "reason": reason, "ended_at": at, "in_the_trash": false,
                "is_over": true, "can_claim": false, "finished": finishes(&status),
            }),
        }));
    }
    let merged = pull.map(|pull| format!("pull request {pull} was merged"));
    let happened = match reason.as_deref() {
        // Several endings are stored as "finished". Say what the issue shows now.
        Some("finished") if status == "canceled" => "the issue was canceled",
        Some("finished") if status == "duplicate" => "the issue was closed as a duplicate",
        Some("finished") if checking && finishes(&status) => match ended_by.as_deref() {
            _ if by_the_owner => "the work was accepted by the owner",
            Some(_) if lost => "the work was accepted by somebody else",
            _ => "the work was accepted",
        },
        Some("finished") if by_the_owner => "the owner finished it",
        Some("checked") if by_the_owner => "the work was sent back by the owner",
        // An older row may not say who did it.
        Some("finished" | "checked") if ended_by.is_none() => what_happened(reason.as_deref()),
        Some("finished") if lost => "somebody else finished it",
        Some("checked") if lost => "the work was sent back by somebody else",
        // `done` ends a claim as finished, though the issue may only need a check,
        // or be open again after a check that failed.
        Some("finished") if !finishes(&status) => "you said it was done",
        // Whoever was last at work there said that it ended. That is the agent itself, or
        // a program that it started and that had its place: nothing shows which.
        Some("quiet") if after_a_run => {
            "the run that had it ended, and nobody went on there in time. That can have been a \
             program that you started, which had your place"
        }
        reason => merged.as_deref().unwrap_or(what_happened(reason)),
    };
    let (team, team_name): (i64, String) = conn.query_row(
        "SELECT teams.id, prefix FROM issues JOIN teams ON teams.id = issues.team_id
         WHERE issues.id = ?1",
        [issue],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let may_not = !may_work_in(conn, crew, team)?;
    // Somebody else may have it by now. Then two could be at work on it, and there is
    // nothing to claim again.
    let has_it = match holder {
        Some(claim) => format!(
            "\"{}\" has it now, claimed {} and last heard from {}. Pick something else.",
            claim.name,
            ago(now - claim.since, limits.gap),
            ago(now - claim.last_heard, limits.gap),
        ),
        // Nobody can claim it there.
        None if in_the_trash && pull.is_some() => "It is in Trash. Stop working on it.".into(),
        None if in_the_trash => "Stop working on it.".into(),
        // A check is over once the work was sent back or accepted, or the issue is
        // somewhere else: there is nothing to go on with.
        None if checking && status != NEEDS_CHECK => "Nobody has to check it now.".into(),
        // It may have been somebody else who finished or canceled it.
        None if finishes(&status) => "Stop working on it.".into(),
        // It would be refused if it claimed it there.
        None if may_not && reason.as_deref() == Some(Ending::AnotherTeam.reason()) => {
            "You're not on that team. Stop working on this issue.".into()
        }
        None if may_not => format!(
            "This issue is now on team {team_name}. You don't work on that team. Stop working on \
             this issue."
        ),
        None => "The issue is unclaimed.".into(),
    };
    let mut message = format!(
        "Your claim on {} ended {}: {happened}. {has_it}",
        issue_name(conn, issue)?,
        ago(now - at, limits.gap),
    );
    // The owner took it away, in whichever way: by ending the claim, by giving the issue to
    // somebody else, by another status, or by finishing it and opening it again. So the
    // agent asks before it takes it back. What the owner has put back from the trash, and
    // whom they have brought back, goes on.
    let came_back = [Ending::Trashed, Ending::Retired]
        .iter()
        .any(|way| Some(way.reason()) == reason.as_deref());
    let by_owner = by_the_owner && !came_back;
    let go_on = |otherwise: &'static str| if by_owner { ASK_FIRST } else { otherwise };
    // By what the issue is now, whatever ended the claim.
    let mut to_go_on = "";
    if holder.is_some() || in_the_trash || may_not {
        // Whoever has it, or works there, sees to what it needs.
    } else if status == NEEDS_CHECK {
        message.push_str(" It needs a check.");
        if checking {
            to_go_on = go_on(" Claim the issue again before continuing your review.");
        }
    } else if !checking && !finishes(&status) {
        to_go_on = go_on(" If you're still working on it, claim it again first.");
    }
    Ok(Some(Ended {
        message,
        to_go_on,
        as_it_was,
        detail: json!({
            "claim": claim, "reason": reason, "ended_at": at, "in_the_trash": in_the_trash,
            "finished": finishes(&status),
            "by_owner": by_owner, "can_claim": !by_owner && !to_go_on.is_empty(),
        }),
    }))
}

/// The number of the pull request that ended a claim, if one did. The history has it.
fn merged_with(conn: &Connection, issue: i64, claim: i64) -> Result<Option<i64>, CoreError> {
    let sql = "SELECT after ->> 'pull' FROM events
               WHERE issue_id = ?1 AND kind = 'claim.end' AND before ->> 'claim' = ?2";
    let pull = conn.query_row(sql, [issue, claim], |r| r.get(0));
    Ok(pull.optional()?.flatten())
}

/// Whether something has moved the issue since the merge that ended this claim. What the merge
/// did itself comes right after the end.
fn moved_since(conn: &Connection, issue: i64, claim: i64) -> Result<bool, CoreError> {
    let moved = crate::teams::status_moved();
    let sql = format!(
        "SELECT count(*) > 1 FROM events WHERE issue_id = ?1 AND {moved}
             AND id > (SELECT ended_event FROM claims WHERE claims.id = ?2)"
    );
    Ok(conn.query_row(&sql, [issue, claim], |r| r.get(0))?)
}

/// What an issue with this kind of status is, now that its pull request was merged.
fn once_merged(kind: &str) -> &'static str {
    match kind {
        NEEDS_CHECK => "needs a check now",
        _ => "is done now",
    }
}

/// What an agent is told about a claim that it lost, whatever it does next: when it ended
/// and why, who has the issue now, and what to do to go on. No words if `said` has them
/// already: a refusal can tell it in the same answer.
pub(crate) fn how_it_was_lost(
    conn: &Connection,
    when: (Ms, Limits),
    issue: i64,
    crew: i64,
    claim: i64,
    said: Option<&str>,
) -> Result<Option<String>, CoreError> {
    let holder = holder(conn, issue)?;
    let Some(ended) = how_it_ended(conn, when, issue, crew, holder.as_ref(), Some(claim))? else {
        return Ok(None);
    };
    if said.is_some_and(|said| said.contains(&ended.message)) {
        return Ok(Some(String::new()));
    }
    Ok(Some(ended.into_news()))
}

// ---- Starting and ending ----

// A claim can expire or be lost on restore. The session in a backup can
// belong to a different run than the one at work when it was restored.
// Compare the current run here, not the one that may come back after a helper.
pub(crate) const CLAIM_SHIFT: &str = "CASE
    WHEN claims.end_reason IS NOT 'quiet' AND claims.end_reason IS NOT 'went back' THEN s.shift
    WHEN s.external_id IS claims.quiet_run AND s.active_program IS claims.quiet_program
      AND (s.external_id IS NOT NULL OR (s.worktree IS claims.quiet_worktree
           AND (s.worktree IS NOT NULL OR s.folder = claims.quiet_folder))) THEN s.shift
    END AS shift,
    iif(claims.end_reason IN ('quiet','went back'), claims.quiet_run, s.run) AS run,
    iif(claims.end_reason IN ('quiet','went back'), claims.quiet_program, s.program) AS program,
    iif(claims.end_reason IN ('quiet','went back'), claims.quiet_folder, s.folder) AS folder,
    iif(claims.end_reason IN ('quiet','went back'), claims.quiet_worktree, s.worktree) AS worktree";

/// Only a hook placed this shift in the run. A claim may have ended since
/// then. Keep the folder and the runs a command confirmed.
pub(crate) fn forget_run(tx: &Tx, session: &str) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE work_places SET run = NULL, wrapper = NULL, by_hook = 0
         WHERE by_hook AND session_id = ?1",
        [session],
    )?;
    Ok(())
}

pub(crate) const ACTIVE_RUN: &str =
    "nullif(coalesce(iif(program_heard IS NOT NULL, program_run, NULL), external_id), '')";

pub(crate) fn continue_in(
    tx: &Tx,
    session: &str,
    folder: &str,
    worktree: Option<&str>,
) -> Result<(), CoreError> {
    let program: String = tx.conn.query_row(
        "UPDATE sessions SET folder = ?1, worktree = ?2, watched = 0
                     WHERE id = ?3 RETURNING program",
        params![folder, worktree, session],
        |r| r.get(0),
    )?;
    tx.event(
        "session.continue",
        None,
        Value::Null,
        json!({ "session": session, "program": program, "folder": folder,
                        "worktree": worktree }),
    )?;
    Ok(())
}

/// Remember the place of one issue, or of every live claim when a run becomes
/// known. A resolution or a handoff can be the only record of the work. Going to
/// another folder notes nothing by itself: the agent may be there for another issue.
pub(crate) fn note_place(tx: &Tx, session: &str, issue: Option<i64>) -> Result<(), CoreError> {
    let (folder, run): (String, Option<String>) = tx.conn.query_row(
        &format!("SELECT folder, {ACTIVE_RUN} FROM sessions WHERE id = ?1"),
        [session],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let folder = (!folder.is_empty()).then_some(folder);
    if run.is_none() && folder.is_none() {
        return Ok(());
    }
    tx.conn.execute(
        "INSERT INTO work_places(issue_id, session_id, claim_id, run, folder, wrapper, by_hook)
         SELECT coalesce(?2, c.issue_id), ?1, c.id, ?3, ?4, nullif(s.external_id, ?3),
                s.run_by_hook IS NOT NULL
         FROM sessions s LEFT JOIN claims c ON c.session_id = s.id AND c.ended_at IS NULL
              AND (?2 IS NULL OR c.issue_id = ?2)
         WHERE s.id = ?1 AND (c.id IS NOT NULL OR ?2 IS NOT NULL)
           AND (s.cleared_at IS NULL OR s.run_by_hook IS NULL)
           AND NOT EXISTS (SELECT 1 FROM work_places p
               WHERE p.issue_id = coalesce(?2, c.issue_id) AND p.session_id = ?1
                 AND p.claim_id IS c.id AND p.run IS ?3 AND p.folder IS ?4
                 AND p.wrapper IS nullif(s.external_id, ?3))",
        params![session, issue, run, folder],
    )?;
    Ok(())
}

/// Gives an issue nobody has to a live session, with a whole limit from now. A
/// claim to work on it moves it to in progress if it was earlier. Gives back the
/// claim's number. `given`: the owner gave it, so its agent has to hear of a claim that it
/// didn't take itself.
pub(crate) fn start(
    tx: &Tx,
    issue: i64,
    session: &str,
    check: bool,
    given: bool,
) -> Result<i64, CoreError> {
    if tx.work_stopped() {
        if tx.ctx.actor == Actor::Owner {
            return Err(CoreError::Invalid(
                "Everything is stopped. Resume work in Crew before you assign this.".into(),
            ));
        }
        return Err(crate::stop_all::held());
    }
    let expires = tx.now + limit_of(tx, session)?;
    let given = given.then_some(0);
    crate::next_for::is_taken(tx, issue)?;
    // `last_heard` is the session's own: the owner may be the one doing this.
    let (claim, crew): (i64, i64) = tx.conn.query_row(
        "INSERT INTO claims(issue_id, kind, crew_id, session_id, started_at, last_heard,
             last_moved, expires_at, after_event, after_comment, given)
         SELECT ?1, ?5, crew_id, id, ?2, last_heard, ?2, max(?3, expires_at),
             (SELECT coalesce(max(id), 0) FROM events),
             (SELECT coalesce(max(id), 0) FROM comments), ?6
         FROM sessions WHERE id = ?4
         RETURNING id, crew_id",
        params![issue, tx.now, expires, session, kind_name(check), given],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    settle_losses(tx, session, Some(claim))?;
    note_place(tx, session, Some(issue))?;
    tx.event(
        "claim.start",
        Some(issue),
        Value::Null,
        json!({ "claim": claim, "crew": crew, "session": session, "kind": kind_name(check) }),
    )?;
    if !check {
        crate::overlaps::warn(tx.conn, &[issue], given.is_some())?;
    }
    if !check && matches!(status_kind(tx.conn, issue)?.as_str(), "backlog" | "todo") {
        move_to(tx, issue, "progress")?;
    }
    Ok(claim)
}

/// Taking an issue back settles this shift's loss. When a run or program
/// comes back, check every issue the shift already holds.
pub(crate) fn settle_losses(tx: &Tx, session: &str, claim: Option<i64>) -> Result<(), CoreError> {
    let mut losses = tx.conn.prepare(&format!(
        "SELECT claims.id, held.id, {CLAIM_SHIFT}
         FROM claims held JOIN claims ON claims.issue_id = held.issue_id AND claims.crew_id = held.crew_id
         JOIN {SHIFTS} s ON s.id = claims.session_id
         WHERE held.session_id = ?1 AND held.ended_at IS NULL AND (?2 IS NULL OR held.id = ?2)
           AND claims.end_untold = 1 AND claims.ended_at IS NOT NULL"
    ))?;
    let mut rows = losses.query(params![session, claim])?;
    let Some(mut row) = rows.next()? else {
        return Ok(());
    };
    let here = tx.conn.query_row(
        &format!("SELECT * FROM {SHIFTS} WHERE id = ?1"),
        [session],
        Spot::from_shift,
    )?;
    let mut waiting = Vec::new();
    loop {
        if !here.awaits_its_program(row)? && here.was_at(row)? {
            waiting.push((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?));
        }
        let Some(next) = rows.next()? else { break };
        row = next;
    }
    for (previous, held) in waiting {
        tx.conn.execute(
            "UPDATE claims SET end_untold = NULL WHERE id = ?1",
            [previous],
        )?;
        // Carry the loss until the agent hears that the owner gave the issue back.
        tx.conn.execute(
            "UPDATE claims SET end_untold = 1 WHERE id = ?1 AND given = 0",
            [held],
        )?;
    }
    Ok(())
}

/// Ends a claim. `words` are the agent's own, if it gave any.
pub(crate) fn end(
    tx: &Tx,
    claim: &Held,
    ending: Ending,
    words: Option<&str>,
) -> Result<(), CoreError> {
    // Whoever takes over has to know that nobody can be asked.
    let note = (ending == Ending::Retired).then_some("The owner retired its agent.");
    end_with(tx, claim, ending, words, note, None)
}

// A claim the owner gave an agent is news only once the agent could know of
// it. Work since the assignment counts too, as does a loss still to be told.
const KNEW: &str = "claims.given IS NOT 0 OR claims.end_untold IS NOT NULL OR EXISTS(
    SELECT 1 FROM events WHERE events.issue_id = claims.issue_id
        AND events.id > claims.after_event AND events.actor = 'crew:' || claims.crew_id)";

/// Ends a claim. Nothing else does. `note` is what Nonlinear says about it in the
/// handoff, which there always is then. `pull` is the pull request that was merged, if that is
/// why.
fn end_with(
    tx: &Tx,
    claim: &Held,
    ending: Ending,
    words: Option<&str>,
    note: Option<&str>,
    pull: Option<u32>,
) -> Result<(), CoreError> {
    // What its agent did itself, it knows: also that a new session of its own took the
    // place of the one that had this claim, which it was told before it asked for that.
    // What the owner or another agent did, it doesn't know, whatever the ending is called:
    // the owner can finish or cancel an issue that it works on, or decide a check that it
    // has.
    let own = match tx.ctx.actor {
        Actor::Crew(crew) => crew == claim.crew,
        Actor::Owner => false,
        Actor::System | Actor::ReadOnly => ending.whose() == Whose::Own,
    };
    let untold = (!own).then_some(1);
    tx.conn.execute(
        &format!(
            "UPDATE claims SET ended_at = ?1, end_reason = ?2, ended_by = ?5,
             ended_event = (SELECT coalesce(max(id), 0) FROM events),
             (quiet_run, quiet_program, quiet_folder, quiet_worktree) = (
                 SELECT run, program, iif(run IS NULL AND worktree IS NULL, folder, NULL),
                     iif(run IS NULL, worktree, NULL)
                 FROM {SHIFTS} WHERE id = claims.session_id AND ?2 IN ('quiet','went back')),
             end_untold = iif({KNEW}, ?4, NULL)
         WHERE id = ?3"
        ),
        params![
            tx.now,
            ending.reason(),
            claim.id,
            untold,
            tx.ctx.actor.author()?
        ],
    )?;
    // A check leaves the work as it was, so it has nothing to hand on but words.
    let hands_on = ending != Ending::Finished && (!claim.check || words.is_some());
    if note.is_some() || hands_on {
        let of_what = if claim.check { OF_THE_CHECK } else { "" };
        let words = words.map(|words| format!("{of_what}{words}"));
        hand_on(tx, claim, words.as_deref().or(note))?;
    }
    let mut after = json!({ "reason": ending.reason(), "words": words });
    if let Some(pull) = pull {
        after["pull"] = json!(pull);
    }
    tx.event(
        "claim.end",
        Some(claim.issue),
        json!({ "claim": claim.id, "crew": claim.crew, "session": claim.session }),
        after,
    )?;
    // The work isn't finished, and nobody has it now. One that waits for an answer is
    // told about as a question.
    let left_open = matches!(
        ending,
        Ending::Quiet | Ending::Unclaimed | Ending::SignedOff | Ending::TakenOver | Ending::Lapsed
    );
    if !claim.check && left_open {
        inbox::tell(tx, InboxKind::NeedsSomebody, About::issue(claim.issue))?;
    }
    // One that is moved goes straight to whoever has it next. A status that somebody
    // chose stands, and one that is finished doesn't come back.
    let stays = matches!(
        ending,
        Ending::Moved | Ending::Overruled | Ending::NewStatus | Ending::Finished | Ending::Merged
    );
    if !claim.check && !stays && status_kind(tx.conn, claim.issue)? == "progress" {
        let way = Way {
            let_go: true,
            ..Way::default()
        };
        move_issue(tx, claim.issue, "todo", way)?;
    }
    crew::end_with_last_claim(tx, &claim.session)
}

/// Writes the automatic handoff for a claim that has none: why the agent let go,
/// what it said last, and the branch. If the agent wrote one, only the reason is
/// added to the latest.
fn hand_on(tx: &Tx, claim: &Held, reason: Option<&str>) -> Result<(), CoreError> {
    let written: Option<i64> = tx.conn.query_row(
        "SELECT max(id) FROM handoffs WHERE issue_id = ?1 AND claim_id = ?2",
        [claim.issue, claim.id],
        |r| r.get(0),
    )?;
    if let Some(written) = written {
        if reason.is_some() {
            tx.conn.execute(
                "UPDATE handoffs SET reason = ?1 WHERE id = ?2",
                params![reason, written],
            )?;
        }
        return Ok(());
    }
    let (said, branch) = if claim.check {
        (Vec::new(), None)
    } else {
        (said_last(tx, claim)?, Some(default_branch(tx, claim)?))
    };
    let (tried, quotes) = quoting(&said);
    tx.conn.execute(
        "INSERT INTO handoffs(issue_id, claim_id, reason, tried, quotes, branch, automatic, at,
             author)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8)",
        params![
            claim.issue,
            claim.id,
            reason,
            tried,
            quotes,
            branch,
            tx.now,
            Actor::Crew(claim.crew).author()?
        ],
    )?;
    Ok(())
}

/// The last things that an agent said on its claim, each with the number of its comment, the
/// newest at the end.
fn said_last(tx: &Tx, claim: &Held) -> Result<Vec<(i64, String)>, CoreError> {
    let author = Actor::Crew(claim.crew).author()?;
    // By the order they were saved in: the clock can go backward.
    let mut statement = tx.conn.prepare(
        "SELECT id, body FROM comments
         WHERE issue_id = ?1 AND author = ?2 AND trashed_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM imported_ids WHERE kind='comment' AND ours=comments.id)
           AND id > (SELECT after_comment FROM claims WHERE claims.id = ?3)
         ORDER BY id DESC",
    )?;
    let mut said = Vec::new();
    for one in statement.query_map(params![claim.issue, author, claim.id], |r| {
        Ok((r.get(0)?, r.get::<_, String>(1)?))
    })? {
        let (id, body) = one?;
        // Proof that is only a file has no words to quote.
        if !body.trim().is_empty() {
            said.push((id, quote_of(body)));
        }
        if said.len() == TRIED_COMMENTS {
            break;
        }
    }
    said.reverse();
    Ok(said)
}

/// The quotes one below the other, and the note beside them that says whose they are.
fn quoting(said: &[(i64, String)]) -> (String, String) {
    let tried: Vec<&str> = said.iter().map(|(_, quote)| quote.as_str()).collect();
    let whose: Vec<_> = said.iter().map(|(id, quote)| (id, quote.len())).collect();
    (tried.join("\n"), json!(whose).to_string())
}

/// What an automatic handoff says without the quotes of these comments, and the note for
/// that. Nothing if it has none of them.
pub(crate) fn without_quotes(
    tried: &str,
    whose: &str,
    gone: &BTreeSet<i64>,
) -> Result<Option<(String, String)>, CoreError> {
    let whose: Vec<(i64, usize)> = serde_json::from_str(whose)?;
    if !whose.iter().any(|(id, _)| gone.contains(id)) {
        return Ok(None);
    }
    let mut stay = Vec::new();
    let mut at = 0;
    for (id, length) in whose {
        let quote = tried.get(at..at + length).unwrap_or_default();
        // After the line break behind it.
        at += length + 1;
        if !gone.contains(&id) {
            stay.push((id, quote.to_owned()));
        }
    }
    Ok(Some(quoting(&stay)))
}

/// The name that a branch for the issue could have. It goes by the ID and the title from
/// when the agent began, because that is when it made one.
fn default_branch(tx: &Tx, claim: &Held) -> Result<String, CoreError> {
    let first = |kind: &str, was: &str| {
        format!(
            "(SELECT before ->> '{was}' FROM events
              WHERE issue_id = claims.issue_id AND kind = '{kind}' AND id > after_event
              ORDER BY id LIMIT 1)"
        )
    };
    let sql = format!(
        "SELECT {}, coalesce({}, issues.title) FROM claims
         JOIN issues ON issues.id = claims.issue_id WHERE claims.id = ?1",
        first("issue.team", "$.issue"),
        first("issue.title", "$.fields.title")
    );
    let (id, title): (Option<String>, String) = tx
        .conn
        .query_row(&sql, [claim.id], |r| Ok((r.get(0)?, r.get(1)?)))?;
    let id = id.map_or_else(|| issue_name(tx.conn, claim.issue), Ok)?;
    Ok(branch_name(&id, &title))
}

/// A comment as an automatic handoff quotes it.
fn quote_of(body: String) -> String {
    match body.char_indices().nth(TRIED_LENGTH) {
        Some((end, _)) => format!("{}…", &body[..end]),
        None => body,
    }
}

/// Ends the claim on an issue that somebody is about to move by hand, with a handoff
/// that says who did and where to. Not if it is still being worked on there: moving an
/// issue from In progress to In review takes it from nobody. A claim's kind always fits
/// the status, so one also ends if the issue comes to need a check, or needs none any
/// more.
pub(crate) fn end_by_a_move(tx: &Tx, issue: i64, to: &Status) -> Result<(), CoreError> {
    let Some((claim, ending)) = ended_by_a_move(tx.conn, issue, to)? else {
        return Ok(());
    };
    let who = match tx.ctx.actor {
        Actor::Owner => "The owner",
        _ => "Nonlinear",
    };
    let status = if to.outside {
        nonlinear_wire::status_word(&to.kind)
    } else {
        &to.name
    };
    let note = format!("{who} moved it to \"{status}\".");
    end_with(tx, &claim, ending, None, Some(&note), None)
}

/// Ends the claim on an issue whose pull request was merged, whoever has it. It is about to
/// be moved to a status of this kind.
pub(crate) fn end_by_a_merge(tx: &Tx, issue: i64, pull: u32, to: &str) -> Result<(), CoreError> {
    let Some(claim) = holder(tx.conn, issue)? else {
        return Ok(());
    };
    let note = format!("Pull request {pull} was merged, so it {}.", once_merged(to));
    end_with(tx, &claim, Ending::Merged, None, Some(&note), Some(pull))
}

/// The claim that a move to this status would end, and how. Nothing if nobody has the issue,
/// or if whoever has it keeps it there.
fn ended_by_a_move(
    conn: &Connection,
    issue: i64,
    to: &Status,
) -> Result<Option<(Held, Ending)>, CoreError> {
    let Some(claim) = holder(conn, issue)? else {
        return Ok(None);
    };
    let from = status_kind(conn, issue)?;
    let ending = if from != to.kind && (from == NEEDS_CHECK || to.kind == NEEDS_CHECK) {
        Ending::Overruled
    } else if finishes(&to.kind) {
        Ending::Finished
    } else if matches!(to.kind.as_str(), "triage" | "backlog" | "todo") {
        Ending::NewStatus
    } else {
        return Ok(None);
    };
    Ok(Some((claim, ending)))
}

/// Refuses a move by hand that would end a claim which whoever asks hasn't seen. `had` is
/// who had the issue when it was shown to them. A claim that began since then is another
/// one, also if it is the same agent's.
///
/// Nothing asks here. Whoever is refused asks the owner, and says it again with who has it.
pub(crate) fn as_it_was_shown(
    conn: &Connection,
    issue: i64,
    to: &Status,
    had: Option<&Had>,
) -> Result<(), CoreError> {
    let sql = "SELECT status_id FROM issues WHERE id = ?1";
    let status: i64 = conn.query_row(sql, [issue], |r| r.get(0))?;
    // It is there already, so nothing moves and nothing ends.
    if status == to.id {
        return Ok(());
    }
    let Some((claim, _)) = ended_by_a_move(conn, issue, to)? else {
        return Ok(());
    };
    was_shown(conn, &claim, had)
}

/// Refuses to end a claim that whoever asks for it wasn't shown: `had` is who had the issue
/// then. The rule is the same wherever the owner ends a claim by hand. The refusal says the
/// status of the issue and who has it.
pub(crate) fn was_shown(
    conn: &Connection,
    claim: &Held,
    had: Option<&Had>,
) -> Result<(), CoreError> {
    let shown =
        |had: &Had| name_key(&had.crew) == name_key(&claim.name) && had.since == claim.since;
    if had.is_some_and(shown) {
        return Ok(());
    }
    let sql = "SELECT status_id FROM issues WHERE id = ?1";
    let status: i64 = conn.query_row(sql, [claim.issue], |r| r.get(0))?;
    let had = Had {
        crew: claim.name.clone(),
        since: claim.since,
    };
    Err(CoreError::Changed {
        what: issue_name(conn, claim.issue)?,
        field: Field::Status,
        now: json!({ "status": status, "had": had }),
        asked: None,
    })
}

/// The claim on an issue that would end if it went to another team: its agent may not work
/// there.
pub(crate) fn ends_in_another_team(
    conn: &Connection,
    issue: i64,
    team: i64,
) -> Result<Option<Held>, CoreError> {
    let Some(claim) = holder(conn, issue)? else {
        return Ok(None);
    };
    Ok((!may_work_in(conn, claim.crew, team)?).then_some(claim))
}

/// Ends the claim on an issue that is about to go to another team, unless its agent may
/// work there too. The handoff says where it went. `id` is what it is called there.
pub(crate) fn end_in_another_team(
    tx: &Tx,
    issue: &Found,
    team: i64,
    id: &str,
) -> Result<(), CoreError> {
    let Some(claim) = ends_in_another_team(tx.conn, issue.id, team)? else {
        return Ok(());
    };
    let team = team_prefix(tx.conn, team)?;
    let note = format!("The owner moved it to the team {team}, where it is {id} now.");
    end_with(tx, &claim, Ending::AnotherTeam, None, Some(&note), None)
}

/// Ends every claim there is (or up to `through`, so claims taken on after a restore start
/// survive a delayed settle), because this is a backup that Nonlinear is going back to. What
/// was done since it was made isn't in here, and whoever had a claim then may have finished
/// long ago, or work on something else. The handoff of each says so. Gives back how many
/// there were.
pub(crate) fn end_all_after_going_back(
    tx: &Tx,
    note: &str,
    through: Option<i64>,
) -> Result<usize, CoreError> {
    let all: Vec<Held> = live_where(tx.conn, "?1", true)?
        .into_iter()
        .filter(|claim| through.is_none_or(|max| claim.id <= max))
        .collect();
    for claim in &all {
        end_with(tx, claim, Ending::WentBack, None, Some(note), None)?;
    }
    Ok(all.len())
}

/// A claim as it is in another data folder: who has which issue there, and from where.
#[derive(Debug, Clone)]
pub(crate) struct HeldThere {
    id: i64,
    /// The agent's name.
    pub agent: String,
    /// The issue's ID, such as `ABC-12`.
    pub issue: String,
    /// When the issue was filed. An issue with the same ID that was filed at another time is
    /// another issue.
    issue_made: Ms,
    check: bool,
    session: String,
    program: String,
    folder: String,
    worktree: Option<String>,
    session_started: Ms,
    run: Option<String>,
    program_run: Option<String>,
    since: Ms,
    last_heard: Ms,
}

/// What became in the copy of a backup of a claim that somebody held at the last moment.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Carried {
    /// The backup had the claim itself, and it was ended with the others.
    HadIt,
    /// An ended claim was written.
    Ended,
    /// The backup's crew doesn't have the agent.
    NoAgent,
    /// The backup doesn't have the issue.
    NoIssue,
}

/// Every claim that its agent could know about, for a data folder that Nonlinear is about to
/// go back from.
pub(crate) fn held_there(conn: &Connection) -> Result<Vec<HeldThere>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT claims.id, crew.name, teams.prefix || '-' || issues.number, issues.created_at,
             claims.kind = 'check', s.id, s.started, s.folder, s.worktree, s.started_at,
             claims.started_at, claims.last_heard, s.run, s.program
         FROM claims JOIN crew ON crew.id = claims.crew_id
             JOIN issues ON issues.id = claims.issue_id JOIN teams ON teams.id = issues.team_id
             JOIN {SHIFTS} s ON s.id = claims.session_id
         WHERE claims.ended_at IS NULL AND ({KNEW}) ORDER BY claims.id",
    ))?;
    let held = statement
        .query_map([], |r| {
            Ok(HeldThere {
                id: r.get(0)?,
                agent: r.get(1)?,
                issue: r.get(2)?,
                issue_made: r.get(3)?,
                check: r.get(4)?,
                session: r.get(5)?,
                program: r.get(6)?,
                folder: r.get(7)?,
                worktree: r.get(8)?,
                session_started: r.get(9)?,
                since: r.get(10)?,
                last_heard: r.get(11)?,
                run: r.get(12)?,
                program_run: r.get(13)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(held)
}

/// For the copy of a backup that Nonlinear is going back to, after
/// `end_all_after_going_back`: somebody held this claim in the data folder at the last
/// moment. If the copy has the agent and the issue, and didn't have the claim itself, an
/// ended claim is written here, so that the agent hears what became of it as everybody does
/// whose claim ended.
///
/// If the copy doesn't have one of them, nothing is written.
pub(crate) fn end_one_from_after_the_backup(
    tx: &Tx,
    held: &HeldThere,
    note: &str,
) -> Result<Carried, CoreError> {
    let crew: Option<(i64, String)> = tx
        .conn
        .query_row(
            "SELECT id, name FROM crew WHERE name_key = ?1 AND trashed_at IS NULL",
            [name_key(&held.agent)],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let Some((crew, name)) = crew else {
        return Ok(Carried::NoAgent);
    };
    // The same ID and the same moment: after Nonlinear went back once, a new issue can have
    // the ID of one that only an older backup has.
    let issue = match find_issue(tx.conn, &held.issue) {
        Ok(found) => Some(found.id),
        Err(CoreError::NotFound(_) | CoreError::Invalid(_)) => None,
        Err(other) => return Err(other),
    };
    let same = |issue: &i64| -> Result<bool, CoreError> {
        Ok(tx.conn.query_row(
            "SELECT created_at = ?2 FROM issues WHERE id = ?1",
            params![issue, held.issue_made],
            |r| r.get(0),
        )?)
    };
    let Some(issue) = issue.filter(|issue| same(issue).unwrap_or(false)) else {
        return Ok(Carried::NoIssue);
    };
    // The session in the backup may have had no run yet, and the agent
    // may have heard of the assignment only since the backup.
    let remember = |claim: i64| {
        tx.conn.execute(
            "UPDATE claims SET end_untold = 1, quiet_run = ?2, quiet_program = ?3,
                 quiet_folder = iif(?2 IS NULL AND ?5 IS NULL, ?4, NULL),
                 quiet_worktree = iif(?2 IS NULL, ?5, NULL) WHERE id = ?1",
            params![
                claim,
                held.run,
                held.program_run,
                held.folder,
                held.worktree
            ],
        )
    };
    // The backup had this claim itself, and it was ended a moment ago.
    let told: Option<i64> = tx
        .conn
        .query_row(
            "SELECT id FROM claims WHERE id = ?1 AND issue_id = ?2 AND crew_id = ?3
             AND session_id = ?4 AND end_reason = ?5 AND ended_at = ?6",
            params![
                held.id,
                issue,
                crew,
                held.session,
                Ending::WentBack.reason(),
                tx.now
            ],
            |r| r.get(0),
        )
        .optional()?;
    // Since the backup its agent let the issue go and took it again. That is a claim of its own,
    // and the agent lost the issue only once.
    let same_loss = || {
        let sql = "SELECT id FROM claims WHERE issue_id = ?1 AND crew_id = ?2 AND kind = ?3
                     AND end_reason = ?4 AND ended_at = ?5
                     AND (session_id = ?6
                          OR quiet_run IS ?7 AND quiet_program IS ?8
                             AND quiet_folder IS iif(?7 IS NULL AND ?10 IS NULL, ?9, NULL)
                             AND quiet_worktree IS iif(?7 IS NULL, ?10, NULL))
                   ORDER BY id DESC LIMIT 1";
        let of_this_agent = params![
            issue,
            crew,
            kind_name(held.check),
            Ending::WentBack.reason(),
            tx.now,
            held.session,
            held.run,
            held.program_run,
            held.folder,
            held.worktree
        ];
        tx.conn
            .query_row(sql, of_this_agent, |r| r.get(0))
            .optional()
    };
    let told = match told {
        Some(claim) => Some(claim),
        None => same_loss()?,
    };
    if let Some(claim) = told {
        remember(claim)?;
        return Ok(Carried::HadIt);
    }
    // The session as it was, and over: a claim has to be somebody's.
    tx.conn.execute(
        "INSERT OR IGNORE INTO sessions(id, crew_id, program, folder, worktree, started_at,
             last_heard, last_moved, expires_at, ended_at)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?8, ?8)",
        params![
            held.session,
            crew,
            held.program,
            held.folder,
            held.worktree,
            held.session_started,
            held.last_heard,
            tx.now
        ],
    )?;
    let claim: i64 = tx.conn.query_row(
        "INSERT INTO claims(issue_id, kind, crew_id, session_id, started_at, last_heard,
             last_moved, expires_at, ended_at, end_reason, after_event, after_comment,
             ended_event)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?5, ?7, ?7, ?8,
             (SELECT coalesce(max(id), 0) FROM events),
             (SELECT coalesce(max(id), 0) FROM comments),
             (SELECT coalesce(max(id), 0) FROM events))
         RETURNING id",
        params![
            issue,
            kind_name(held.check),
            crew,
            held.session,
            held.since,
            held.last_heard,
            tx.now,
            Ending::WentBack.reason()
        ],
        |r| r.get(0),
    )?;
    remember(claim)?;
    let ended = Held {
        id: claim,
        issue,
        check: held.check,
        crew,
        name,
        session: held.session.clone(),
        since: held.since,
        last_heard: held.last_heard,
    };
    hand_on(tx, &ended, Some(note))?;
    tx.event(
        "claim.end",
        Some(issue),
        json!({ "claim": claim, "crew": crew, "session": ended.session }),
        json!({ "reason": Ending::WentBack.reason(), "words": Value::Null }),
    )?;
    Ok(Carried::Ended)
}

/// Ends the claim on an issue that is about to go into the trash, if somebody has it.
pub(crate) fn end_in_the_trash(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    let Some(claim) = holder(tx.conn, issue)? else {
        return Ok(());
    };
    let note = "The owner moved it to Trash.";
    end_with(tx, &claim, Ending::Trashed, None, Some(note), None)
}

/// What an agent hears about an issue in the trash that was its own until it went there. For
/// anybody else there is nothing more to say than where it is.
pub(crate) fn ended_in_the_trash(tx: &Tx, issue: &Found) -> Result<Option<CoreError>, CoreError> {
    let ended = how_mine_ended(tx, issue)?;
    let ended = ended.filter(|ended| ended.detail["reason"] == Ending::Trashed.reason());
    Ok(ended.map(Ended::refusal))
}

/// The same about one that was finished by a merge, or that needs a check since. Not if
/// something else has moved it after that.
pub(crate) fn ended_by_a_merge(tx: &Tx, issue: &Found) -> Result<Option<CoreError>, CoreError> {
    let ended = how_mine_ended(tx, issue)?.filter(|ended| ended.as_it_was);
    Ok(ended.map(Ended::refusal))
}

/// What became of the last claim that whoever asks had on it.
fn how_mine_ended(tx: &Tx, issue: &Found) -> Result<Option<Ended>, CoreError> {
    let Actor::Crew(crew) = tx.ctx.actor else {
        return Ok(None);
    };
    let (when, holder) = ((tx.now, tx.limits), holder(tx.conn, issue.id)?);
    how_it_ended(tx.conn, when, issue.id, crew, holder.as_ref(), None)
}

/// The other issues of one command, each once, however it is written. What isn't
/// an ID counts too, though nothing comes of it.
fn others(with: &[String]) -> Result<HashSet<String>, CoreError> {
    let names: HashSet<String> = with
        .iter()
        .map(|id| shown_id(id).unwrap_or_else(|| id.clone()))
        .collect();
    if names.len() > OTHERS {
        return Err(CoreError::Invalid(format!(
            "A claim can include up to {OTHERS} other issues. Claim fewer at a time."
        )));
    }
    Ok(names)
}

/// Ends the claims a crew member has on issues where it waits for an answer,
/// because it has taken `taken` instead, but none on those that `others` names.
/// Gives back their IDs. For an agent's own new claim, not for one that the
/// owner moves to it.
pub(crate) fn let_go_waiting(
    tx: &Tx,
    crew: i64,
    taken: i64,
    others: &HashSet<String>,
) -> Result<Vec<String>, CoreError> {
    // Through the live sessions, so that no ended claim is read.
    let held = live_where(
        tx.conn,
        "claims.session_id IN
             (SELECT id FROM sessions WHERE crew_id = ?1 AND ended_at IS NULL)",
        crew,
    )?;
    let mut let_go = Vec::new();
    for claim in held {
        if claim.issue == taken || !waits(tx.conn, claim.issue, crew)? {
            continue;
        }
        let name = issue_name(tx.conn, claim.issue)?;
        let named = |id: &String| others.contains(id);
        if named(&name) || old_ids(tx.conn, claim.issue)?.iter().any(named) {
            continue;
        }
        end(tx, &claim, Ending::Waiting, None)?;
        let_go.push(name);
    }
    Ok(let_go)
}

fn kind_name(check: bool) -> &'static str {
    if check { "check" } else { "work" }
}

pub(crate) fn status_kind(conn: &Connection, issue: i64) -> Result<String, CoreError> {
    Ok(conn.query_row(
        "SELECT statuses.kind FROM issues JOIN statuses ON statuses.id = issues.status_id
         WHERE issues.id = ?1",
        [issue],
        |r| r.get(0),
    )?)
}

// ---- Checks before a claim, and how they refuse ----

/// Which crew member is asking. The owner is told what to do instead.
fn crew_member(ctx: &Ctx, owner_instead: &str) -> Result<i64, CoreError> {
    match ctx.actor {
        Actor::Crew(id) => Ok(id),
        Actor::Owner => Err(CoreError::Forbidden(owner_instead.into())),
        Actor::ReadOnly | Actor::System => Err(CoreError::Forbidden(
            "Only crew members can claim an issue or release a claim.".into(),
        )),
    }
}

/// Whether a crew member may work in a team. One with no teams may in any.
pub(crate) fn may_work_in(conn: &Connection, crew: i64, team: i64) -> Result<bool, CoreError> {
    Ok(conn.query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1)
             OR EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1 AND team_id = ?2)",
        [crew, team],
        |r| r.get(0),
    )?)
}

pub(crate) fn team_prefix(conn: &Connection, team: i64) -> Result<String, CoreError> {
    Ok(
        conn.query_row("SELECT prefix FROM teams WHERE id = ?1", [team], |r| {
            r.get(0)
        })?,
    )
}

/// The refusal for one who may not work in a project's team, and so can't add a
/// fact to it.
pub(crate) fn wrong_team_for_a_fact(conn: &Connection, team: i64) -> Result<CoreError, CoreError> {
    let team = team_prefix(conn, team)?;
    let instead = "Choose a project from one of your teams.";
    Ok(not_in_team(team, "add a fact to its projects", instead))
}

/// The words every such refusal has, whatever it was that couldn't be done.
fn not_in_team(team: String, cant: &str, instead: &str) -> CoreError {
    CoreError::StandDown {
        code: StandDownCode::WrongTeam,
        message: format!("You don't work in the team {team}, so you can't {cant}. {instead}"),
        detail: json!({ "team": team }),
    }
}

/// The refusal for one who may not work in the issue's team, and so can't do
/// this to it.
pub(crate) fn wrong_team(
    conn: &Connection,
    issue: &Found,
    act: &'static str,
) -> Result<CoreError, CoreError> {
    let team = team_prefix(conn, issue.team)?;
    let cant = format!("{act} {}", issue.name);
    Ok(not_in_team(
        team,
        &cant,
        "Choose an issue from one of your teams.",
    ))
}

/// An agent cannot start or report work until Triage has accepted it.
pub(crate) fn not_finished(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    let why = match status_kind(tx.conn, issue.id)?.as_str() {
        "triage" if tx.ctx.actor != Actor::Owner => return Err(in_triage(issue)),
        "done" => {
            // Whoever had it until then has said nothing of the kind.
            if let Some(ended) = ended_by_a_merge(tx, issue)? {
                return Err(ended);
            }
            "is already done"
        }
        "canceled" => "is already canceled",
        "duplicate" => "is already marked as a duplicate",
        _ => return Ok(()),
    };
    Err(CoreError::Invalid(format!("{} {why}.", issue.name)))
}

fn in_triage(issue: &Found) -> CoreError {
    CoreError::StandDown {
        code: StandDownCode::Triage,
        message: format!(
            "{} is in Triage. Wait for a decision before starting work.",
            issue.name
        ),
        detail: json!({ "issue": issue.name }),
    }
}

/// Nobody can claim work in Triage, even on behalf of another agent.
fn can_be_worked_on(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    if tx.ctx.actor == Actor::Owner && status_kind(tx.conn, issue.id)? == "triage" {
        return Err(in_triage(issue));
    }
    not_finished(tx, issue)?;
    if status_kind(tx.conn, issue.id)? == NEEDS_CHECK {
        return Err(CoreError::Invalid(format!(
            "Work on {} is finished. Only the review remains.",
            issue.name
        )));
    }
    Ok(())
}

/// Refuses to give a crew member this issue if it can't have it as it is now, on shift or not.
/// Says whether it would be for a check.
pub(crate) fn can_be_given(tx: &Tx, crew: i64, issue: &Found) -> Result<bool, CoreError> {
    let needs_check = status_kind(tx.conn, issue.id)? == NEEDS_CHECK;
    let name = may_be_given(tx, crew, issue)?;
    if needs_check {
        crate::proof::may_be_given_check(tx.conn, tx.now, crew, &name, issue)?;
    } else {
        can_be_worked_on(tx, issue)?;
    }
    Ok(needs_check)
}

/// The name of a crew member that works in the team of this issue.
fn may_be_given(tx: &Tx, crew: i64, issue: &Found) -> Result<String, CoreError> {
    let name: String = tx
        .conn
        .query_row(
            "SELECT name FROM crew WHERE id = ?1 AND trashed_at IS NULL",
            [crew],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| CoreError::NotFound("There's no such crew member.".into()))?;
    if !may_work_in(tx.conn, crew, issue.team)? {
        return Err(CoreError::Invalid(format!(
            "\"{name}\" doesn't work in the team {}, so {} can't go there.",
            team_prefix(tx.conn, issue.team)?,
            issue.name
        )));
    }
    Ok(name)
}

/// The session in which a crew member could take an issue right now.
pub(crate) fn on_shift(tx: &Tx, crew: i64) -> Result<Option<String>, CoreError> {
    Ok(tx
        .conn
        .query_row(
            &format!("SELECT id FROM sessions WHERE crew_id = :crew AND {ON_SHIFT}"),
            named_params! { ":crew": crew, ":now": tx.now },
            |r| r.get(0),
        )
        .optional()?)
}

/// Someone else has the issue.
fn claimed(tx: &Tx, claim: &Held, issue: &str) -> CoreError {
    CoreError::StandDown {
        code: StandDownCode::Claimed,
        message: format!(
            "\"{}\" has {issue}, claimed {} and last heard from {}. Pick something else.",
            claim.name,
            ago(tx.now - claim.since, tx.limits.gap),
            ago(tx.now - claim.last_heard, tx.limits.gap),
        ),
        detail: json!({
            "crew": claim.name,
            "claim": claim.id,
            "since": claim.since,
            "last_heard": claim.last_heard,
        }),
    }
}

fn blocked(issue: &str, by: &[String]) -> CoreError {
    CoreError::StandDown {
        code: StandDownCode::Blocked,
        message: format!(
            "{issue} is blocked until this is finished: {}. \
             Pick something else, or claim it anyway if you're sure that you can start.",
            by.join(", ")
        ),
        detail: json!({ "blocked_by": by }),
    }
}

#[cfg(test)]
#[path = "claims_tests.rs"]
mod claims_tests;
