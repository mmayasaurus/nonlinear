//! What is said about a run without its agent doing anything: by the hooks of its
//! program, or by `non run`, which started it.
//!
//! Here a run is only ever found by its exact name. Several programs can be at work
//! in one folder, some of them started by others, and none of them may keep another
//! one's claims going, take them on or end them by mistake. Only a start can begin a
//! session, or go on with one that has no name.

use nonlinear_wire::{HeldIssue, Report, Reported};
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::claims::{held_by, refresh};
use crate::crew::{
    Session, come_on_shift, crew_member, end_with_last_claim, live_sessions, resume,
};
use crate::issues::issue_name;
use crate::{Actor, CoreError, Ctx, Sign, SignOn, Spot, Store, Tx};

impl Store {
    /// Notes what was said about the run at `at`, by a program that is called
    /// `program`. A start can be refused, as signing on is. Everything else that is
    /// about a run nobody knows does nothing, and the answer says so.
    pub fn report(
        &self,
        ctx: &Ctx,
        program: &str,
        at: &Spot,
        report: Report,
    ) -> Result<Reported, CoreError> {
        let crew = crew_member(ctx)?;
        // From no session: whether it is a sign of life for one is still to be seen.
        let ctx = Ctx {
            actor: Actor::Crew(crew),
            session: None,
            request_id: ctx.request_id,
        };
        match report {
            Report::Started { cleared } => self.started(&ctx, crew, program, at, cleared),
            Report::Working => self.is_there(crew, at, Sign::Hook),
            Report::Running => self.is_there(crew, at, Sign::Running),
            Report::Stopping => self.stopping(&ctx, crew, at),
            Report::Cleared => self.cleared(&ctx, crew, at),
            Report::Ended => self.ended(&ctx, crew, at),
        }
    }

    fn started(
        &self,
        ctx: &Ctx,
        crew: i64,
        program: &str,
        at: &Spot,
        cleared: bool,
    ) -> Result<Reported, CoreError> {
        let on = SignOn {
            program: program.into(),
            folder: at.folder.clone().into(),
            worktree: at.worktree.clone().map(Into::into),
            external_id: at.run.clone(),
            hooked: true,
            // Only `non run` gives a run a name beside the program's own.
            wrapped: at.program_run.is_some(),
            take_over: false,
        };
        let session = self.write(ctx, "run_started", &(&on, &at.program_run, cleared), |tx| {
            let sessions = live_sessions(tx.conn, crew)?;
            let same_run = sessions
                .iter()
                .find(|s| s.external_id.is_some() && s.external_id == at.run);
            let goes_on = match same_run {
                Some(session) if !session.is_around(at) => Some(session),
                Some(session) if cleared && session.was_cleared(tx.now) => Some(session),
                // A program that was started inside the one that is at work.
                Some(_) => return Ok(None),
                None => sessions.iter().find(|session| {
                    // One that `non run` named keeps that name when it is cleared.
                    cleared
                        && at.program_run.is_none()
                        && session.program_run.is_none()
                        && session.was_cleared(tx.now)
                        && session.is_at(at)
                }),
            };
            let session = match goes_on {
                Some(session) => {
                    resume(tx, session, &on, at, true)?;
                    session.id.clone()
                }
                None => come_on_shift(tx, crew, &on, at, false)?,
            };
            if at.program_run.is_some() {
                // The event for it was written with the start.
                tx.conn.execute(
                    "UPDATE sessions SET program_run = ?1 WHERE id = ?2",
                    params![at.program_run, session],
                )?;
            }
            Ok(Some(session))
        })?;
        let Some(session) = session else {
            return Ok(Reported::default());
        };
        Ok(Reported {
            known: true,
            issues: self.read(|conn| held_issues(conn, &session))?,
        })
    }

    /// Only a sign of life.
    fn is_there(&self, crew: i64, at: &Spot, sign: Sign) -> Result<Reported, CoreError> {
        let known = self.without_history(|tx| Ok(note(tx, crew, at, sign)?.is_some()))?;
        Ok(Reported {
            known,
            issues: Vec::new(),
        })
    }

    /// A sign of life too. An agent that stops while it has an issue is asked for a
    /// handoff once per claim: each time it is, that uses some of the owner's plan.
    /// Its program waits for the answer, and saving takes the longest, so whatever
    /// there is to save is saved in one go.
    fn stopping(&self, ctx: &Ctx, crew: i64, at: &Spot) -> Result<Reported, CoreError> {
        let to_ask = |conn: &Connection| match known_run(conn, crew, at)? {
            Some(session) => without_handoff(conn, &session.id),
            None => Ok(Vec::new()),
        };
        let any = self.read(|conn| Ok(!to_ask(conn)?.is_empty()))?;
        // If the answer got lost on its way, the same request comes again.
        if !any && !self.has_answered(ctx)? {
            return self.is_there(crew, at, Sign::Hook);
        }
        self.write(ctx, "ask_for_handoffs", &(&at.run, &at.program_run), |tx| {
            // Looked up again: it may have let go of one just now.
            let claims = to_ask(tx.conn)?;
            let known = match claims.is_empty() {
                true => known_run(tx.conn, crew, at)?.is_some(),
                false => note(tx, crew, at, Sign::Hook)?.is_some(),
            };
            let mut issues = Vec::new();
            for (claim, issue) in claims {
                tx.conn.execute(
                    "UPDATE claims SET handoff_asked_at = ?1 WHERE id = ?2",
                    [tx.now, claim],
                )?;
                let asked = json!({ "claim": claim });
                tx.event("claim.ask_handoff", Some(issue), Value::Null, asked)?;
                issues.push(held_issue(tx.conn, issue, false)?);
            }
            Ok(Reported { known, issues })
        })
    }

    /// The conversation goes on in a moment, under a name that isn't known yet.
    fn cleared(&self, ctx: &Ctx, crew: i64, at: &Spot) -> Result<Reported, CoreError> {
        self.on_known(ctx, "run_cleared", crew, at, |tx, session| {
            tx.conn.execute(
                "UPDATE sessions SET cleared_at = ?1 WHERE id = ?2",
                params![tx.now, session.id],
            )?;
            let after = json!({ "session": session.id });
            tx.event("session.clear", None, Value::Null, after)
        })
    }

    /// The run is over, and its name with it. What it has claimed stays for as long
    /// as it would have, so that the next run here can go on with it. Without a
    /// claim nothing is left to go on with, and the agent isn't on shift any more.
    fn ended(&self, ctx: &Ctx, crew: i64, at: &Spot) -> Result<Reported, CoreError> {
        self.on_known(ctx, "run_ended", crew, at, |tx, session| {
            // If only a program in it ended, `non run` says when all of it has. Until
            // then the next one can start in it.
            let only_the_program = at.program_run.is_some();
            // What is known about how to hear from the agent was about this run. From here
            // on a file that changes there is no sign of it either.
            tx.conn.execute(
                "UPDATE sessions SET program_run = NULL, cleared_at = NULL, hooked = 0
                 WHERE id = ?1",
                [&session.id],
            )?;
            if !only_the_program {
                tx.conn.execute(
                    "UPDATE sessions SET external_id = NULL, wrapped = 0, watched = 0,
                         by_itself = 1, run_ended_at = ?1
                     WHERE id = ?2",
                    params![tx.now, session.id],
                )?;
            }
            let run = at.program_run.as_ref().or(at.run.as_ref());
            let before = json!({ "session": session.id, "run": run });
            tx.event("session.run_end", None, before, Value::Null)?;
            if only_the_program {
                return Ok(());
            }
            end_with_last_claim(tx, &session.id)
        })
    }

    /// Changes something about a run that is known. That it was heard from is noted
    /// before, by what is known about it until then.
    fn on_known(
        &self,
        ctx: &Ctx,
        op: &str,
        crew: i64,
        at: &Spot,
        change: impl FnOnce(&Tx, &Session) -> Result<(), CoreError>,
    ) -> Result<Reported, CoreError> {
        let known = self.write(ctx, op, &(&at.run, &at.program_run), |tx| {
            let Some(session) = note(tx, crew, at, Sign::Hook)? else {
                return Ok(false);
            };
            change(tx, &session)?;
            Ok(true)
        })?;
        Ok(Reported {
            known,
            issues: Vec::new(),
        })
    }
}

/// The session of exactly this run, and in a run that `non run` named, of exactly
/// this program.
fn known_run(conn: &Connection, crew: i64, at: &Spot) -> Result<Option<Session>, CoreError> {
    if at.run.is_none() {
        return Ok(None);
    }
    let is_it = |session: &Session| {
        session.external_id == at.run
            && (at.program_run.is_none() || session.program_run == at.program_run)
    };
    Ok(live_sessions(conn, crew)?.into_iter().find(is_it))
}

/// Notes a sign of life for the session of this run, if there is one.
fn note(tx: &Tx, crew: i64, at: &Spot, sign: Sign) -> Result<Option<Session>, CoreError> {
    let session = known_run(tx.conn, crew, at)?;
    if let Some(session) = &session {
        refresh(tx, &session.id, sign)?;
    }
    Ok(session)
}

/// The claims of a session to work on something for which nobody was asked to leave a
/// handoff and nobody did, each with its issue.
fn without_handoff(conn: &Connection, session: &str) -> Result<Vec<(i64, i64)>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, issue_id FROM claims
         WHERE session_id = ?1 AND ended_at IS NULL AND kind = 'work'
           AND handoff_asked_at IS NULL AND NOT EXISTS(
               SELECT 1 FROM handoffs
               WHERE handoffs.issue_id = claims.issue_id AND handoffs.claim_id = claims.id)
         ORDER BY id",
    )?;
    let claims = statement
        .query_map([session], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    Ok(claims)
}

fn held_issues(conn: &Connection, session: &str) -> Result<Vec<HeldIssue>, CoreError> {
    let held = held_by(conn, session)?;
    held.iter()
        .map(|claim| held_issue(conn, claim.issue, claim.check))
        .collect()
}

fn held_issue(conn: &Connection, issue: i64, check: bool) -> Result<HeldIssue, CoreError> {
    let (title, outside) = conn.query_row(
        "SELECT title, outside FROM issues WHERE id = ?1",
        [issue],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    Ok(HeldIssue {
        id: issue_name(conn, issue)?,
        title,
        outside,
        check,
    })
}
