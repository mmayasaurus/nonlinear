//! What is said about a run without its agent doing anything: by the hooks of its
//! program, or by `non run`, which started it.
//!
//! Here a run is only ever found by its exact name. Several programs can be at work
//! in one folder, some of them started by others, and none of them may keep another
//! one's claims going, take them on or end them by mistake. Only a start can begin a
//! session. One that has no name is gone on with by a start, or by a later hook if a
//! command that named no run began it or took it over. A program whose commands always
//! name their run does neither where somebody else is at work.

use nonlinear_wire::{HeldIssue, Process, Report, Reported, RunsWith, Start};
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::claims::{self, held_by, refresh};
use crate::crew::{
    Session, come_on_shift, crew_member, end_with_last_claim, goes_on_with, live_sessions, resume,
    take_run,
};
use crate::issues::issue_name;
use crate::store::SYSTEM;
use crate::{Actor, CoreError, Ctx, Limits, Ms, Sign, SignOn, Spot, Store, Tx, is_a_models_name};

/// How long after a run has ended a hook of it can still arrive that was sent before.
/// A hook gives up after 1.5 seconds.
const UNDER_WAY: Ms = 5000;

/// What `non run` started for somebody without anybody knowing which process it is. Then only its
/// companion shows that it is there, which says so every minute.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Nameless {
    crew: i64,
    run: String,
    /// When its companion was last heard.
    pub heard: Ms,
}

/// What `non run` started for somebody, and whose end nobody has said yet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Launched {
    crew: i64,
    run: String,
    pub process: Process,
}

/// Who said with which model a run works.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToldBy {
    /// The program itself, by one of its hooks.
    Hook,
    /// Whoever started it: it stands in the command that `non run` was given.
    Start,
}

/// How hard a run thought from a moment on, as its program's own file says it. Codex says it
/// nowhere else. `said_by` is `file` then.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Thinks {
    pub run: String,
    pub at: Ms,
    pub effort: String,
}

impl Thinks {
    /// Notes it if it was another one before that. A file can be read late, and more than once.
    pub(crate) fn note(&self, conn: &Connection) -> Result<(), CoreError> {
        if !is_an_effort(&self.effort) {
            return Ok(());
        }
        conn.prepare_cached(
            "INSERT INTO run_models(run, at, effort, said_by) SELECT ?1, ?2, ?3, 'file'
             WHERE EXISTS(SELECT 1 FROM session_runs WHERE run = ?1)
               AND NOT EXISTS(SELECT 1 FROM run_models WHERE run = ?1 AND at = ?2 AND effort = ?3)
               AND ?3 IS NOT (SELECT effort FROM run_models
                   WHERE run = ?1 AND effort IS NOT NULL AND at <= ?2
                   ORDER BY at DESC, id DESC LIMIT 1)",
        )?
        .execute(params![self.run, self.at, self.effort])?;
        Ok(())
    }
}

impl Nameless {
    pub fn is_run_of(&self, crew: i64, run: &str) -> bool {
        self.crew == crew && self.run == run
    }
}

/// Whether this can be a word for how hard a model thinks, such as `high`.
fn is_an_effort(word: &str) -> bool {
    let plain = |b: u8| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_');
    !word.is_empty() && word.len() <= 30 && word.bytes().all(plain)
}

impl Store {
    /// Notes which process the program of `non run` is, for as long as nobody has said that it
    /// ended. Whoever asks has made sure that it is there. Says whether there is such a run.
    pub fn runs_as(&self, crew: i64, run: &str, process: &Process) -> Result<bool, CoreError> {
        self.without_history(|tx| {
            let noted = tx.conn.execute(
                "UPDATE session_runs SET pid = ?1, began = ?2
                 WHERE run = ?3 AND session_id IN (
                     SELECT id FROM sessions
                     WHERE crew_id = ?4 AND external_id = ?3 AND companion_heard IS NOT NULL)",
                params![process.pid, process.began, run, crew],
            )?;
            Ok(noted > 0)
        })
    }

    /// Notes with which model a run works and how hard it thinks, if one of them has changed. Only
    /// for a run of somebody in the crew. What can't be either is taken for not said.
    pub fn runs_with(&self, at: &Spot, with: &RunsWith, by: ToldBy) -> Result<(), CoreError> {
        // The files with the tokens go by the program's own name too.
        let Some(run) = at.program_run.as_ref().or(at.run.as_ref()) else {
            return Ok(());
        };
        let model = with.model.as_deref().filter(|name| is_a_models_name(name));
        let effort = with.effort.as_deref().filter(|effort| is_an_effort(effort));
        if model.is_none() && effort.is_none() {
            return Ok(());
        }
        let is_new = |conn: &Connection| -> Result<bool, CoreError> {
            // What was said last of each. A sign can leave one of them out. A file is read
            // late, so what it says is no reason to leave out what is said now.
            let sql = "SELECT EXISTS(SELECT 1 FROM session_runs WHERE run = ?1) AND (
                 ?2 IS NOT NULL AND ?2 IS NOT (SELECT model FROM run_models
                     WHERE run = ?1 AND model IS NOT NULL ORDER BY id DESC LIMIT 1)
                 OR ?3 IS NOT NULL AND ?3 IS NOT (SELECT effort FROM run_models
                     WHERE run = ?1 AND effort IS NOT NULL AND said_by <> 'file'
                     ORDER BY id DESC LIMIT 1))";
            let mut statement = conn.prepare_cached(sql)?;
            Ok(statement.query_row(params![run, model, effort], |r| r.get(0))?)
        };
        // Most often it is as before, and then nobody waits for a turn to write.
        if !self.read(is_new)? {
            return Ok(());
        }
        self.without_history(|tx| {
            if is_new(tx.conn)? {
                let by = match by {
                    ToldBy::Hook => "hook",
                    ToldBy::Start => "start",
                };
                tx.conn.execute(
                    "INSERT INTO run_models(run, at, model, effort, said_by)
                     VALUES(?1, ?2, ?3, ?4, ?5)",
                    params![run, tx.now, model, effort, by],
                )?;
            }
            Ok(())
        })
    }

    /// Everything that `non run` started, that may still run, and of which nobody knows the
    /// process.
    pub fn nameless(&self) -> Result<Vec<Nameless>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT crew_id, external_id, max(companion_heard) FROM sessions
                 WHERE companion_heard IS NOT NULL AND external_id IS NOT NULL
                   AND NOT EXISTS(SELECT 1 FROM session_runs
                                  WHERE run = external_id AND pid IS NOT NULL)
                 GROUP BY crew_id, external_id",
            )?;
            let nameless = statement
                .query_map([], |r| {
                    Ok(Nameless {
                        crew: r.get(0)?,
                        run: r.get(1)?,
                        heard: r.get(2)?,
                    })
                })?
                .collect::<Result<_, _>>()?;
            Ok(nameless)
        })
    }

    /// Nothing was heard from that companion for so long that its program has ended too, or
    /// nobody will ever say it. The same end as in `has_gone`. If the companion has said
    /// anything since, nothing happens.
    pub fn fell_silent(&self, nameless: &Nameless) -> Result<(), CoreError> {
        let Nameless { crew, run, heard } = nameless;
        let is_so = "SELECT (SELECT max(companion_heard) FROM sessions
                         WHERE external_id = ?1 AND crew_id = ?2) IS ?3
                     AND NOT EXISTS(SELECT 1 FROM session_runs WHERE run = ?1 AND pid IS NOT NULL)";
        self.ends_without_a_word(*crew, run, |conn| {
            Ok(conn.query_row(is_so, params![run, crew, heard], |r| r.get(0))?)
        })
    }

    /// Everything that `non run` started and that may still run, as far as anybody has said.
    pub fn launched(&self) -> Result<Vec<Launched>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT DISTINCT crew_id, run, pid, began FROM session_runs
                 JOIN sessions ON sessions.id = session_id WHERE pid IS NOT NULL ORDER BY run",
            )?;
            let launched = statement
                .query_map([], |r| {
                    Ok(Launched {
                        crew: r.get(0)?,
                        run: r.get(1)?,
                        process: Process {
                            pid: r.get(2)?,
                            began: r.get(3)?,
                        },
                    })
                })?
                .collect::<Result<_, _>>()?;
            Ok(launched)
        })
    }

    /// That process isn't there any more, and nobody said so: Nonlinear was closed when it
    /// ended, or the companion of `non run` was stopped too. It is the same end as if the
    /// companion had said it, but nobody was heard from. If somebody has said it since, or the
    /// run has another process by now, nothing happens. A newer run has another name, so this
    /// never ends one.
    pub fn has_gone(&self, launched: &Launched) -> Result<(), CoreError> {
        let Launched { crew, run, process } = launched;
        let is_open =
            "SELECT EXISTS(SELECT 1 FROM session_runs WHERE run = ?1 AND pid = ?2 AND began = ?3)";
        self.ends_without_a_word(*crew, run, |conn| {
            let process = params![run, process.pid, process.began];
            Ok(conn.query_row(is_open, process, |r| r.get(0))?)
        })
    }

    /// Ends a run for everybody in it, if that is still so once nothing else can change.
    fn ends_without_a_word(
        &self,
        crew: i64,
        run: &str,
        is_so: impl Fn(&Connection) -> Result<bool, CoreError>,
    ) -> Result<(), CoreError> {
        let only_the_hold = self.write(&SYSTEM, "run_ended", &(run, crew), |tx| {
            if !is_so(tx.conn)? {
                return Ok(false);
            }
            let before = tx.conn.total_changes();
            let at = Spot::in_run(run);
            if known_run(tx.conn, crew, &at)?.is_none() {
                waits_no_more(tx, crew, &at)?;
            }
            for (id, _) in agents_in_run(tx.conn, run, None)? {
                if let Some(shift) = known_run(tx.conn, id, &at)? {
                    is_over(tx, &shift, &at)?;
                }
            }
            if tx.conn.total_changes() == before {
                return Ok(true);
            }
            // The companion must find the hold gone as soon as the end is in the history.
            nothing_runs(tx, crew, run)?;
            Ok(false)
        })?;
        if !only_the_hold {
            return Ok(());
        }
        // After sign-off or retirement there may be no shift left to end. The hold alone
        // has no history. Ask again here, in case the companion spoke or a shift began.
        self.without_history(|tx| {
            if is_so(tx.conn)? && agents_in_run(tx.conn, run, None)?.is_empty() {
                nothing_runs(tx, crew, run)?;
            }
            Ok(())
        })
    }

    /// Notes what was said about the run at `at`, by a program that is called
    /// `program`. A start can be refused, as signing on is. Whatever else is said about
    /// a run that nobody knows gives it nothing, and the answer says so.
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
        // A shared program is still there. Its hooks say nothing about whose
        // work it is, so neither the claims nor the history change.
        if matches!(
            report,
            Report::Working | Report::OutOfPlan | Report::Stopping | Report::Started(_)
        ) && self.read(|conn| another_agent(conn, crew, at))?
        {
            self.without_history(|tx| {
                // One of them may have left since the hook asked.
                if !another_agent(tx.conn, crew, at)? || known_run(tx.conn, crew, at)?.is_none() {
                    return Ok(());
                }
                tx.conn.execute(
                    "UPDATE sessions SET program_heard = ?1
                     WHERE external_id = ?2 AND ended_at IS NULL AND program_run IS ?3
                       AND (?3 IS NULL OR program_heard IS NOT NULL)",
                    params![tx.now, at.run, at.program_run],
                )?;
                Ok(())
            })?;
            return Ok(Reported::default());
        }
        match report {
            Report::Started(start) => self.started(&ctx, crew, program, at, start),
            Report::OutOfPlan => self.write(&ctx, "run_limit", &(&at.run, &at.program_run), |tx| {
                let Some(session) = known_run(tx.conn, crew, at)? else {
                    return Ok(Reported::default());
                };
                crate::resting::reported(tx, crew, &session.id)?;
                Ok(Reported {
                    known: true,
                    issues: Vec::new(),
                })
            }),
            Report::Working => self.is_there(&ctx, crew, at, Sign::Hook),
            Report::Running => self.is_there(&ctx, crew, at, Sign::Running),
            Report::Stopping if self.work_stopped() => Ok(Reported {
                known: false,
                issues: Vec::new(),
            }),
            Report::Stopping => self.stopping(&ctx, crew, at),
            Report::Cleared => self.cleared(&ctx, crew, at),
            Report::Ended => self.ended(&ctx, crew, at),
        }
    }

    /// After retirement only the hold on the account can change. Never start a
    /// session, renew a claim or give back anything about the crew.
    pub fn report_after_retirement(
        &self,
        key: i64,
        run: &str,
        report: Report,
    ) -> Result<Reported, CoreError> {
        self.without_history(|tx| {
            let heard = match report {
                Report::Running => Some(tx.now),
                Report::Ended => None,
                _ => return Err(CoreError::UnknownKey),
            };
            let changed = tx.conn.execute(
                "UPDATE sessions SET companion_heard = ?1
                 WHERE companion_key = ?2 AND external_id = ?3 AND companion_heard IS NOT NULL
                 AND companion_key IN (SELECT id FROM crew_keys WHERE revoked_at IS NOT NULL)",
                params![heard, key, run],
            )?;
            if changed == 0 {
                return Err(CoreError::UnknownKey);
            }
            if report == Report::Ended {
                tx.conn.execute(
                    "UPDATE session_runs SET pid = NULL, began = NULL WHERE run = ?1",
                    [run],
                )?;
            }
            Ok(Reported {
                known: true,
                issues: Vec::new(),
            })
        })
    }

    fn started(
        &self,
        ctx: &Ctx,
        crew: i64,
        program: &str,
        at: &Spot,
        start: Start,
    ) -> Result<Reported, CoreError> {
        let cleared = start == Start::Cleared;
        let on = SignOn {
            program: program.into(),
            folder: at.folder.clone().into(),
            worktree: at.worktree.clone().map(Into::into),
            external_id: at.run.clone(),
            hooked: true,
            // Its companion says so itself. It may have ended already, and only what it
            // started goes on.
            wrapped: false,
            take_over: false,
        };
        let session = self.write(ctx, "run_started", &(&on, &at.program_run, start), |tx| {
            if tx.work_stopped() || another_agent(tx.conn, crew, at)? {
                return Ok(None);
            }
            let sessions = live_sessions(tx.conn, crew)?;
            let same_run = sessions
                .iter()
                .find(|s| s.external_id.is_some() && s.external_id == at.run);
            // The one that was at work has most likely crashed, and was started again. Only
            // somebody who has just been started can be that: a helper that goes on may be
            // what the other one is waiting for. Nobody but the program itself says that it
            // is there. Files that change don't show it: by now that is most likely the
            // work of the one that was started again.
            let crashed = |session: &Session| {
                start == Start::New && session.program_is_silent(tx.now, tx.limits)
            };
            // The session to go on with, and whether that takes the place of the run in it.
            let goes_on = match same_run {
                Some(session) if !session.is_around(at) => Some((session, false)),
                Some(session) if cleared && session.was_cleared(tx.now) => Some((session, false)),
                Some(session) if crashed(session) => Some((session, true)),
                // A program that was started inside the one that is at work.
                Some(_) => return Ok(None),
                None => sessions.iter().find_map(|session| {
                    // One that `non run` named keeps that name when it is cleared.
                    let cleared = cleared
                        && at.program_run.is_none()
                        && session.program_run.is_none()
                        && session.was_cleared_for(at, tx.now);
                    let crashed = crashed(session) && !session.wrapped && session.is_at(at);
                    (cleared || crashed).then_some((session, crashed))
                }),
            };
            let session = match goes_on {
                Some((session, takes_its_place)) => {
                    resume(tx, session, &on, at, true)?;
                    // It may not have crashed, and only have been in one long command that
                    // started this one. Then it gets the place back when this one has ended.
                    if takes_its_place {
                        tx.conn.execute(
                            "UPDATE sessions SET run_before = ?1 WHERE id = ?2",
                            params![session.own_run(), session.id],
                        )?;
                    }
                    session.id.clone()
                }
                None => come_on_shift(tx, crew, &on, at, false)?,
            };
            crate::house_rules::tell_again(tx, &session)?;
            // Only this hook says that the run is this agent's, and it may have gone by the
            // name of a folder. If it began the shift, 0. If the shift was in this run
            // already, what is known of that stays.
            let by_hook = match sessions.iter().find(|before| before.id == session) {
                None => Some(0),
                Some(before) if before.external_id == at.run && !before.is_around(at) => {
                    before.run_by_hook
                }
                Some(before) => {
                    if before.run_by_hook.is_some() {
                        claims::forget_run(tx, &session)?;
                    }
                    Some(before.before_a_hook())
                }
            };
            only_a_hook_says(tx, &session, by_hook)?;
            // The event for it was written with the start.
            tie(tx, &session, at, Sign::Hook)?;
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

    /// All the agents whose shifts belong to this conversation, even where
    /// no one of them can speak for the others.
    pub fn names_in_run(
        &self,
        run: &str,
        program_run: Option<&str>,
    ) -> Result<Vec<String>, CoreError> {
        self.read(|conn| {
            let agents = agents_in_run(conn, run, program_run)?;
            Ok(agents.into_iter().map(|(_, name)| name).collect())
        })
    }

    /// Only a sign of life, of the program itself or of the companion of `non run`. But
    /// the first hook of a run that a command made known shows more than that: its hooks
    /// can be heard. That is saved as what the agent's program said, with its line in the
    /// history. The same for the first word of a companion that nobody knew of.
    fn is_there(&self, ctx: &Ctx, crew: i64, at: &Spot, sign: Sign) -> Result<Reported, CoreError> {
        let is_news = |conn: &Connection| match known_run(conn, crew, at)? {
            Some(session) => shows_hooks(conn, &session.id),
            None => Ok(false),
        };
        if sign == Sign::Hook && self.read(is_news)? {
            let run = (&at.run, &at.program_run);
            // Looked up again in there. If another hook of the run was quicker, this one
            // is only a sign of life, which is saved below.
            let first = self.write(ctx, "run_heard", &run, |tx| match is_news(tx.conn)? {
                true => Ok(Some(heard(tx, crew, at)?.is_some())),
                false => Ok(None),
            })?;
            if let Some(known) = first {
                return Ok(Reported {
                    known,
                    issues: Vec::new(),
                });
            }
        }
        // Whoever signed on in this run didn't have to know that it has a companion. The
        // first word of one shows it, which changes the limit as hooks do. So it is saved
        // in the same way.
        let has_none = |conn: &Connection| {
            let session = known_run(conn, crew, at)?;
            Ok(session.filter(|session| !session.wrapped))
        };
        if sign == Sign::Running && self.read(has_none)?.is_some() {
            let run = (&at.run, &at.program_run);
            let first = self.write(ctx, "run_wrapped", &run, |tx| {
                let Some(session) = has_none(tx.conn)? else {
                    return Ok(false);
                };
                tx.conn.execute(
                    "UPDATE sessions SET wrapped = 1 WHERE id = ?1",
                    [&session.id],
                )?;
                goes_on_with(tx, &session.id, "wrapped", true)?;
                refresh(tx, &session.id, sign)?;
                companion_heard(tx, crew, at, Some(&session))?;
                Ok(true)
            })?;
            if first {
                return Ok(Reported {
                    known: true,
                    issues: Vec::new(),
                });
            }
        }
        let known = self.without_history(|tx| {
            if sign == Sign::Hook {
                return Ok(heard(tx, crew, at)?.is_some());
            }
            let session = known_run(tx.conn, crew, at)?;
            if let Some(session) = &session {
                refresh(tx, &session.id, sign)?;
            }
            companion_heard(tx, crew, at, session.as_ref())?;
            Ok(session.is_some())
        })?;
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
        let limits = self.limits();
        let to_ask = |conn: &Connection, now| match at_work(conn, crew, at, (now, limits))? {
            Some((session, _)) => without_handoff(conn, &session.id),
            None => Ok(Vec::new()),
        };
        let any = self.read(|conn| Ok(!to_ask(conn, self.now())?.is_empty()))?;
        // If the answer got lost on its way, the same request comes again, and gets what
        // it got then. With nothing to ask it was only a sign of life. That is saved too if
        // it was the first hook of its run, and such a request is one for good, whatever
        // the agent has claimed since.
        // That is the name under which the question below is saved.
        let asked_before = self.has_answered_as(ctx, "ask_for_handoffs")?;
        if !asked_before && (!any || self.has_answered(ctx)?) {
            return self.is_there(ctx, crew, at, Sign::Hook);
        }
        self.write(ctx, "ask_for_handoffs", &(&at.run, &at.program_run), |tx| {
            // Looked up again: it may have let go of one just now.
            if tx.work_stopped() {
                return Ok(Reported::default());
            }
            let claims = to_ask(tx.conn, tx.now)?;
            let known = match claims.is_empty() {
                true => at_work(tx.conn, crew, at, (tx.now, tx.limits))?.is_some(),
                false => heard(tx, crew, at)?.is_some(),
            };
            let mut issues = Vec::new();
            for (claim, issue) in claims {
                tx.conn.execute(
                    "UPDATE claims SET handoff_asked_at = ?1 WHERE id = ?2",
                    [tx.now, claim],
                )?;
                let asked = json!({ "claim": claim });
                tx.event("claim.ask_handoff", Some(issue), Value::Null, asked)?;
                issues.push(held_issue(tx.conn, crew, issue, false)?);
            }
            Ok(Reported { known, issues })
        })
    }

    /// The conversation goes on in a moment, under a name that isn't known yet. So where
    /// this comes from is all that will show which one it is. That start says one name. For
    /// anybody else in the conversation it is over, as at an ordinary end.
    fn cleared(&self, ctx: &Ctx, crew: i64, at: &Spot) -> Result<Reported, CoreError> {
        self.on_known(ctx, "run_cleared", crew, at, |tx, session, reports| {
            if !reports {
                return is_over(tx, session, at);
            }
            // The next start may never arrive. The old conversation is over now.
            if session.run_by_hook.is_some() {
                claims::forget_run(tx, &session.id)?;
            }
            tx.conn.execute(
                "UPDATE sessions SET cleared_at = ?1, cleared_in = ?2 WHERE id = ?3",
                params![tx.now, at.path().to_str(), session.id],
            )?;
            let after = json!({ "session": session.id });
            tx.event("session.clear", None, Value::Null, after)
        })
    }

    /// The run is over, and its name with it. What it has claimed stays for as long
    /// as it would have, so that the next run here can go on with it. Without a
    /// claim nothing is left to go on with, and the agent isn't on shift any more.
    fn ended(&self, ctx: &Ctx, crew: i64, at: &Spot) -> Result<Reported, CoreError> {
        if at.program_run.is_none() {
            self.program_is_closed(crew, at)?;
        }
        self.on_known(ctx, "run_ended", crew, at, |tx, session, _| {
            is_over(tx, session, at)
        })
    }

    /// What `non run` started is over, so it holds no account any more. Also where its agent had
    /// signed off before, and nobody knows the run.
    fn program_is_closed(&self, crew: i64, at: &Spot) -> Result<(), CoreError> {
        let Some(run) = &at.run else {
            return Ok(());
        };
        let is_open = "SELECT EXISTS(SELECT 1 FROM sessions
                 WHERE external_id = ?1 AND crew_id = ?2 AND companion_heard IS NOT NULL)
             OR EXISTS(SELECT 1 FROM session_runs WHERE run = ?1 AND pid IS NOT NULL)";
        if !self.read(|conn| Ok(conn.query_row(is_open, params![run, crew], |r| r.get(0))?))? {
            return Ok(());
        }
        self.without_history(|tx| nothing_runs(tx, crew, run))
    }

    /// Changes something about a run that is known, when its name is over. That it was
    /// heard from is noted before, by what is known about it until then. One that another
    /// run took the place of isn't known, and no longer waits to get it back.
    fn on_known(
        &self,
        ctx: &Ctx,
        op: &str,
        crew: i64,
        at: &Spot,
        change: impl Fn(&Tx, &Session, bool) -> Result<(), CoreError>,
    ) -> Result<Reported, CoreError> {
        let known = self.write(ctx, op, &(&at.run, &at.program_run), |tx| {
            let own = known_run(tx.conn, crew, at)?;
            if own.is_none() {
                waits_no_more(tx, crew, at)?;
                // A hook can be on its way when its agent signs off. A companion
                // can outlive that shift and still report the end of its own run.
                // The plus sign keeps SQLite on the few shifts of this run.
                let companion = op == "run_ended" && at.program_run.is_none();
                let belonged: bool = tx.conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM session_runs
                     JOIN sessions ON sessions.id = session_runs.session_id
                     WHERE run = ?2 AND crew_id = ?1 AND +external_id = ?2 AND ended_at IS NOT NULL
                       AND (?3 IS NULL OR (program_run = ?3 AND program_heard IS NOT NULL))
                       AND (ended_at BETWEEN ?4 AND ?5 OR (?6 AND wrapped)))",
                    params![
                        crew,
                        at.run,
                        at.program_run,
                        tx.now - UNDER_WAY,
                        tx.now,
                        companion
                    ],
                    |r| r.get(0),
                )?;
                if !belonged {
                    return Ok(false);
                }
            }
            // The end or clearing is true for every shift in the conversation, also if the
            // one whose key says it has just signed off. It says nothing about whose work
            // it was. Only the companion of `non run` speaks for its own shift as well.
            let agents = match &at.run {
                Some(run) => agents_in_run(tx.conn, run, at.program_run.as_deref())?,
                None => Vec::new(),
            };
            let alone = agents.iter().all(|(id, _)| *id == crew);
            if let Some(session) = &own
                && (alone || (session.wrapped && at.program_run.is_none()))
            {
                refresh(tx, &session.id, Sign::Hook)?;
            }
            if let (Some(session), true) = (&own, alone) {
                change(tx, session, true)?;
                return Ok(true);
            }
            let everybody = Tx {
                ctx: &SYSTEM,
                ..*tx
            };
            for (id, _) in agents {
                if let Some(shift) = known_run(tx.conn, id, at)? {
                    change(&everybody, &shift, id == crew)?;
                }
            }
            Ok(own.is_some())
        })?;
        Ok(Reported {
            known,
            issues: Vec::new(),
        })
    }
}

/// After sign-off the original session still holds the account. A later shift
/// in that run must not leave a second hold that the original key can't release.
fn companion_heard(tx: &Tx, crew: i64, at: &Spot, live: Option<&Session>) -> Result<(), CoreError> {
    let held = tx.conn.execute(
        "UPDATE sessions SET companion_heard = ?1
         WHERE external_id = ?2 AND crew_id = ?3 AND companion_heard IS NOT NULL",
        params![tx.now, at.run, crew],
    )?;
    if held == 0
        && let Some(session) = live
    {
        tx.conn.execute(
            "UPDATE sessions SET companion_heard = ?1, companion_key = (
                 SELECT id FROM crew_keys WHERE crew_id = ?2 AND revoked_at IS NULL
             ) WHERE id = ?3",
            params![tx.now, crew, session.id],
        )?;
    }
    Ok(())
}

/// What `non run` started in this run is over. It holds no account any more, and nobody has to
/// look for its process.
fn nothing_runs(tx: &Tx, crew: i64, run: &str) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE sessions SET companion_heard = NULL
         WHERE external_id = ?1 AND crew_id = ?2 AND companion_heard IS NOT NULL",
        params![run, crew],
    )?;
    tx.conn.execute(
        "UPDATE session_runs SET pid = NULL, began = NULL
         WHERE run = ?1 AND session_id IN (SELECT id FROM sessions WHERE crew_id = ?2)",
        params![run, crew],
    )?;
    Ok(())
}

/// A run that another one took the place of has ended, so it doesn't wait for the place any more.
fn waits_no_more(tx: &Tx, crew: i64, at: &Spot) -> Result<(), CoreError> {
    let waited = |session: &&Session| {
        session.run_before.is_some() && session.run_before.as_deref() == at.own_run()
    };
    for session in live_sessions(tx.conn, crew)?.iter().filter(waited) {
        tx.conn.execute(
            "UPDATE sessions SET run_before = NULL WHERE id = ?1",
            [&session.id],
        )?;
        let before = json!({ "session": session.id, "run": at.own_run() });
        tx.event("session.run_end", None, before, Value::Null)?;
    }
    Ok(())
}

/// What `ended` notes about one shift.
fn is_over(tx: &Tx, session: &Session, at: &Spot) -> Result<(), CoreError> {
    if session.run_by_hook.is_some() {
        claims::forget_run(tx, &session.id)?;
    }
    // If only a program in it ended, `non run` says when all of it has. Until
    // then the next one can start in it. Without a companion nobody would say so.
    let only_the_program = at.program_run.is_some() && session.wrapped;
    // If `non run` says it, what it started may still be there: a program that
    // was put into the background. Then its hooks go on.
    let may_go_on = at.program_run.is_none();
    // What is known about how to hear from the agent was about this run. From here
    // on a file that changes there is no sign of it either.
    tx.conn.execute(
        "UPDATE sessions SET cleared_at = NULL, cleared_in = NULL, hooked = 0,
             run_by_hook = NULL,
             program_heard = iif(?2 AND program_run IS NOT NULL, program_heard, NULL)
         WHERE id = ?1",
        params![session.id, may_go_on],
    )?;
    if !only_the_program {
        tx.conn.execute(
            "UPDATE sessions SET external_id = NULL, wrapped = 0, watched = 0,
                 by_itself = 1, run_ended_at = ?1, companion_heard = NULL
             WHERE id = ?2",
            params![tx.now, session.id],
        )?;
        // Or the end of its process would later end a program that goes on in the background.
        tx.conn.execute(
            "UPDATE session_runs SET pid = NULL, began = NULL WHERE run = ?1 AND session_id = ?2",
            params![at.run, session.id],
        )?;
    }
    let before = json!({ "session": session.id, "run": at.own_run() });
    tx.event("session.run_end", None, before, Value::Null)?;
    if only_the_program {
        return Ok(());
    }
    end_with_last_claim(tx, &session.id)
}

/// All the shifts of this exact run and program, including those named only by a command.
pub(crate) fn agents_in_run(
    conn: &Connection,
    run: &str,
    program_run: Option<&str>,
) -> Result<Vec<(i64, String)>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT crew.id, crew.name FROM sessions JOIN crew ON crew.id = sessions.crew_id
         WHERE sessions.ended_at IS NULL AND crew.trashed_at IS NULL
           AND sessions.external_id = ?1
           AND (?2 IS NULL OR
                (sessions.program_heard IS NOT NULL AND sessions.program_run = ?2))
         ORDER BY sessions.rowid",
    )?;
    let names = statement
        .query_map(params![run, program_run], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(names)
}

/// A hook may have gone by the folder just before somebody else signed on.
/// Even one other name rules out that guess. Check again inside the change.
fn another_agent(conn: &Connection, crew: i64, at: &Spot) -> Result<bool, CoreError> {
    let Some(run) = &at.run else {
        return Ok(false);
    };
    Ok(agents_in_run(conn, run, at.program_run.as_deref())?
        .iter()
        .any(|(id, _)| *id != crew))
}

/// The session of exactly this run, and in a run that `non run` named, of exactly
/// this program.
pub(crate) fn known_run(
    conn: &Connection,
    crew: i64,
    at: &Spot,
) -> Result<Option<Session>, CoreError> {
    if at.run.is_none() {
        return Ok(None);
    }
    let is_it = |session: &Session| {
        session.external_id == at.run
            && (at.program_run.is_none() || session.program() == at.program_run.as_deref())
    };
    Ok(live_sessions(conn, crew)?.into_iter().find(is_it))
}

/// What a hook of a program that is at work shows about its session.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Shows {
    /// Nothing new.
    Known,
    /// Which program is at work in what `non run` started. Its start wasn't heard.
    Program,
    /// That the program goes on, although what `non run` started has ended.
    GoesOn,
    /// That it is at work in a place that nobody has: only a command came from there, and
    /// it named no run.
    TakesOn,
    /// That it is at work in the place that it had until another run took it. That one has
    /// ended, or is gone without a word.
    TakesBack,
}

/// The session that a program is at work in, as its hooks say.
fn at_work(
    conn: &Connection,
    crew: i64,
    at: &Spot,
    (now, limits): (Ms, Limits),
) -> Result<Option<(Session, Shows)>, CoreError> {
    if another_agent(conn, crew, at)? {
        return Ok(None);
    }
    if let Some(session) = known_run(conn, crew, at)? {
        return Ok(Some((session, Shows::Known)));
    }
    if at.run.is_none() {
        return Ok(None);
    }
    let shows = |session: &Session| {
        at.program_run.as_ref()?;
        let same_program = session.program_run == at.program_run;
        let nobody_yet = session.external_id == at.run && session.program().is_none();
        // What a program that has said its end still sends was held up on its way.
        if nobody_yet && !same_program {
            return Some(Shows::Program);
        }
        let over = session.run_ended_at.is_some_and(|at| now - at > UNDER_WAY);
        let goes_on = over && same_program && session.program().is_some();
        goes_on.then_some(Shows::GoesOn)
    };
    // An agent can lose its place to a program that it started, while it was in one long
    // command. When that has ended, or the last of several, this is how the agent gets it
    // back, and nobody else does. A helper that goes on after its agent has ended, or a
    // second window, was never at work on what that one left.
    let gets_back = |session: &Session| {
        let had_it = session.run_before.is_some() && session.run_before.as_deref() == at.own_run();
        // The run that took the place has ended. Since then a command without a name may
        // have gone on with what it left.
        let left = session.run_ended_at.is_some() || session.external_id.is_none();
        let nobodys = left && session.program().is_none();
        // Or it was stopped hard, and never said so.
        let free = nobodys || session.program_is_gone(now, limits);
        (had_it && free).then_some(Shows::TakesBack)
    };
    // A command that named no run began it, went on with it, or took it over. That may
    // have been this program's agent, unless its commands always name their run. In one
    // that `non run` started, commands have a name.
    let takes_on = |session: &Session| {
        let nobodys = session.external_id.is_none()
            && session.program().is_none()
            && session.run_ended_at.is_none();
        let may_be_its = (session.by_itself || session.took_over) && at.program_run.is_none();
        let takes = nobodys && may_be_its && session.is_at(at) && session.may_be_run(at, now);
        takes.then_some(Shows::TakesOn)
    };
    let sessions = live_sessions(conn, crew)?;
    let find = |shows: &dyn Fn(&Session) -> Option<Shows>| {
        let mut all = sessions.iter();
        all.find_map(|session| shows(session).map(|shows| (session.clone(), shows)))
    };
    Ok(find(&shows)
        .or_else(|| find(&gets_back))
        .or_else(|| find(&takes_on)))
}

/// Notes a sign of life of the program that is at work, and what it shows.
fn heard(tx: &Tx, crew: i64, at: &Spot) -> Result<Option<Session>, CoreError> {
    let Some((session, shows)) = at_work(tx.conn, crew, at, (tx.now, tx.limits))? else {
        return Ok(None);
    };
    if tx.work_stopped() && !matches!(shows, Shows::Known) {
        return Ok(None);
    }
    match shows {
        Shows::Known => {}
        Shows::Program => {
            let after = json!({ "session": session.id, "run": at.program_run });
            tx.event("session.run", None, Value::Null, after)?;
        }
        Shows::GoesOn => take_run(tx, &session, at.run.as_deref())?,
        Shows::TakesOn => {
            take_run(tx, &session, at.run.as_deref())?;
            only_a_hook_says(tx, &session.id, Some(session.before_a_hook()))?;
        }
        // How it came into the run that it gets back isn't known any more. So it counts
        // as there by a command of its own, and nobody takes that run away from it.
        Shows::TakesBack => {
            if session.run_by_hook.is_some() {
                claims::forget_run(tx, &session.id)?;
            }
            take_back(tx, &session, at)?;
            only_a_hook_says(tx, &session.id, None)?;
        }
    }
    // Whatever else it shows has its line in the history by now. Of a run that was known
    // this is all, and only the first time.
    let first_hook = shows == Shows::Known && shows_hooks(tx.conn, &session.id)?;
    tie(tx, &session.id, at, Sign::Hook)?;
    if first_hook {
        goes_on_with(tx, &session.id, "hooked", true)?;
    }
    refresh(tx, &session.id, Sign::Hook)?;
    Ok(Some(session))
}

/// Notes whether only a hook has said that the run of a session is its agent's, and when
/// the agent was last heard from before that. A sign-on by hand of somebody else from the
/// same run takes the run away from it then. The next command of its own agent ends that.
fn only_a_hook_says(tx: &Tx, session: &str, heard_before: Option<Ms>) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE sessions SET run_by_hook = ?1 WHERE id = ?2",
        params![heard_before, session],
    )?;
    Ok(())
}

/// Whether a hook of the program in this session shows something that isn't known yet:
/// that its hooks can be heard, or that it isn't there by itself.
fn shows_hooks(conn: &Connection, session: &str) -> Result<bool, CoreError> {
    let untied = "SELECT NOT hooked OR by_itself FROM sessions WHERE id = ?1";
    Ok(conn.query_row(untied, [session], |r| r.get(0))?)
}

/// Gives a session back to the run that had it, whatever the one that took its place has
/// left there. That nobody waits for it any more is noted where the program is tied to
/// it, which comes next. If the one that took its place never said that it ended, it only
/// counts as gone, and may be in one long command of its own. So that one waits for the
/// place from now on, and gets it back in the same way.
fn take_back(tx: &Tx, session: &Session, at: &Spot) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE sessions SET external_id = ?1, program_run = NULL, program_heard = NULL,
             run_before = iif(run_ended_at IS NULL, coalesce(program_run, external_id), run_before),
             run_ended_at = NULL
         WHERE id = ?2",
        params![at.run, session.id],
    )?;
    let after = json!({ "session": session.id, "run": at.run });
    tx.event("session.run", None, Value::Null, after)
}

/// Both a hook and a command can say which program has the shift. Settle its losses
/// only once we know that too, since two programs can have the same wrapper.
pub(crate) fn tie(tx: &Tx, session: &str, at: &Spot, sign: Sign) -> Result<(), CoreError> {
    if sign == Sign::Hook {
        tx.conn.execute(
            "UPDATE sessions SET program_run = ?1, program_heard = ?2, hooked = 1, by_itself = 0,
                 run_before = iif(run_before IS ?4, NULL, run_before)
             WHERE id = ?3",
            params![at.program_run, tx.now, session, at.own_run()],
        )?;
    } else if let Some(program) = &at.program_run {
        // A command names the program but doesn't say whether its hooks work.
        tx.conn.execute(
            "UPDATE sessions SET program_run = ?1, program_heard = ?2,
                 run_before = iif(run_before = ?1, NULL, run_before)
             WHERE id = ?3 AND external_id = ?4
               AND (program_run IS NOT ?1 OR program_heard IS NOT NULL)",
            params![program, tx.now, session, at.run],
        )?;
    }
    if at.run.is_some() {
        crate::claims::settle_losses(tx, session, None)?;
    }
    claims::note_place(tx, session, None)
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
        .map(|claim| held_issue(conn, claim.crew, claim.issue, claim.check))
        .collect()
}

fn held_issue(
    conn: &Connection,
    crew: i64,
    issue: i64,
    check: bool,
) -> Result<HeldIssue, CoreError> {
    let (title, outside, crew, since) = conn.query_row(
        "SELECT title, outside, crew.name,
             coalesce((SELECT started_at FROM claims
                       WHERE issue_id = issues.id AND ended_at IS NULL), 0)
         FROM issues, crew WHERE issues.id = ?1 AND crew.id = ?2",
        [issue, crew],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    Ok(HeldIssue {
        id: issue_name(conn, issue)?,
        title,
        outside,
        crew,
        check,
        since,
    })
}
