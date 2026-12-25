//! Calls: what each one is, who may make it, which session it comes from, and
//! which part of the core does it.

use std::path::Path;
use std::sync::Arc;

use axum::http::StatusCode;
use nonlinear_core::{CoreError, Ctx, ListFilter, SignOn, Store};
use nonlinear_wire::{BackedUp, Call, Op, OwnerOp, Place, Sign, is_readable_line};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::auth::Caller;
use crate::door::{App, blocking};
use crate::jobs;
use crate::refusal::Refusal;

/// What the log calls a call that can't be read.
pub(crate) const UNREADABLE: &str = "unreadable call";

/// How long what an agent says about its program and its run can be.
const LABEL_LIMIT: usize = 200;
/// The same for its folder.
const PATH_LIMIT: usize = 1024;

/// What a call does, which decides who may make it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Needs {
    /// It only looks.
    Looks,
    /// It changes something as crew. An agent without a session gets one.
    Works,
    /// It is about the agent's session itself, and never starts one by itself.
    Shift,
    /// It is the owner's.
    Owner,
}

/// The name of each call and what it does. There is no "everything else": a new
/// one doesn't compile until somebody has decided this for it.
fn rule(op: &Op) -> (&'static str, Needs) {
    use Needs::{Looks, Owner, Shift, Works};
    match op {
        Op::Whoami => ("whoami", Looks),
        Op::Next { .. } => ("next", Looks),
        Op::List(_) => ("list", Looks),
        Op::Areas { .. } => ("areas", Looks),
        Op::Mine => ("mine", Looks),
        Op::View { .. } => ("view", Looks),
        Op::Comments { .. } => ("comments", Looks),
        Op::File { .. } => ("file", Looks),
        Op::Search { .. } => ("search", Looks),
        Op::Brief { .. } => ("brief", Looks),
        Op::AskList => ("ask list", Looks),
        Op::SignOn { .. } => ("sign on", Shift),
        Op::SignOff => ("sign off", Shift),
        Op::Heard { .. } => ("heard", Shift),
        Op::Told { .. } => ("told", Shift),
        Op::Claim { .. } => ("claim", Works),
        Op::Unclaim { .. } => ("unclaim", Works),
        Op::Comment { .. } => ("comment", Works),
        Op::Handoff { .. } => ("handoff", Works),
        Op::Attach { .. } => ("attach", Works),
        Op::Prove { .. } => ("prove", Works),
        Op::Check { .. } => ("check", Works),
        Op::Ask(_) => ("ask", Works),
        Op::AskAnswered { .. } => ("ask answered", Works),
        Op::Stuck { .. } => ("stuck", Works),
        Op::Create { .. } => ("create", Works),
        Op::Resolve { .. } => ("resolve", Works),
        Op::Done { .. } => ("done", Works),
        Op::Learn { .. } => ("learn", Works),
        Op::Owner(OwnerOp::AddTeam { .. }) => ("add team", Owner),
        Op::Owner(OwnerOp::AddCrew(_)) => ("add crew", Owner),
        Op::Owner(OwnerOp::RenameCrew { .. }) => ("rename crew", Owner),
        Op::Owner(OwnerOp::Answer { .. }) => ("answer", Owner),
        Op::Owner(OwnerOp::RejectReport { .. }) => ("reject report", Owner),
        Op::Owner(OwnerOp::EndClaim { .. }) => ("end claim", Owner),
        Op::Owner(OwnerOp::MarkDone { .. }) => ("mark done", Owner),
        Op::Owner(OwnerOp::SetSecondBackupFolder { .. }) => ("set second backup folder", Owner),
        Op::Owner(OwnerOp::BackUpNow) => ("back up now", Owner),
    }
}

/// Refuses whoever may not do this. The core refuses them too.
pub(crate) fn allowed(caller: Caller, needs: Needs) -> Result<(), Refusal> {
    match (caller, needs) {
        (Caller::Owner, Needs::Looks | Needs::Works | Needs::Shift | Needs::Owner)
        | (Caller::Crew(_), Needs::Looks | Needs::Works | Needs::Shift)
        | (Caller::ReadOnly, Needs::Looks) => Ok(()),
        (Caller::Crew(_), Needs::Owner) => Err(Refusal::forbidden(
            "Only the owner can do that. If you need it, ask the owner.",
        )),
        (Caller::ReadOnly, Needs::Works | Needs::Shift | Needs::Owner) => Err(Refusal::forbidden(
            "This key can only look, not change anything. To change something, use the key of \
                 a crew member.",
        )),
    }
}

/// A call as it arrived.
pub(crate) struct Arrived {
    /// For the log.
    pub name: &'static str,
    needs: Needs,
    request_id: Uuid,
    place: Place,
    op: Result<Op, serde_json::Error>,
}

impl Arrived {
    /// Reads a call in two steps, so that one this server doesn't know still says
    /// where it comes from, and counts as a sign of life.
    pub(crate) fn read(bytes: &[u8]) -> Result<Arrived, Refusal> {
        let call: Call<Value> =
            serde_json::from_slice(bytes).map_err(|why| Refusal::unreadable(&why))?;
        let op = Op::deserialize(&call.op);
        let (name, needs) = op.as_ref().map_or((UNREADABLE, Needs::Looks), rule);
        Ok(Arrived {
            name,
            needs,
            request_id: call.request_id,
            place: call.place,
            op,
        })
    }
}

/// Answers a call.
pub(crate) async fn answer(
    app: &Arc<App>,
    caller: Caller,
    call: Arrived,
) -> Result<Value, Refusal> {
    // Its turn comes first, from finding its session to the end, and its place
    // among those that are worked on second. So whoever has a place waits for no
    // turn, and the places can't fill up with calls that wait for a call without
    // one. Nor can all the calls of one agent take more than one of them.
    let turn = match caller {
        // Looking changes nothing, so it waits for nobody.
        Caller::Crew(crew) if call.needs != Needs::Looks => Some(app.turns.wait_for(crew).await),
        Caller::Crew(_) | Caller::Owner | Caller::ReadOnly => None,
    };
    let place = Arc::clone(&app.at_once).acquire_owned().await.ok();
    let app = Arc::clone(app);
    blocking(move || {
        let answer = work_on(&app, caller, call);
        // Not before it is done, whether or not anybody still waits for it.
        drop((place, turn));
        answer
    })
    .await?
}

/// Does what a call asks for, once it is its turn.
fn work_on(app: &App, caller: Caller, call: Arrived) -> Result<Value, Refusal> {
    let Arrived { needs, op, .. } = call;
    let answer = || {
        // Again, because it may have waited.
        app.in_place()?;
        let mut asked = Asked {
            app,
            caller,
            place: &call.place,
            ctx: Ctx {
                actor: caller.actor(),
                session: None,
                request_id: Some(call.request_id),
            },
        };
        let session = match &op {
            // Signing on finds its session itself, and may take one over.
            Ok(Op::SignOn { .. }) => Ok(None),
            // That it is there is all that is asked for, so it is noted later.
            Ok(Op::Heard { .. }) => match crew_at(caller, &call.place)? {
                Some(crew) => app.store.session_for(crew, &call.place).map_err(Into::into),
                None => Ok(None),
            },
            _ => visit(&app.store, caller, needs, &call.place),
        };
        let mut repeated = false;
        asked.ctx.session = match session {
            // It gets its first answer again, whoever is on shift here by now.
            Err(_) if needs != Needs::Looks && app.store.has_answered(&asked.ctx)? => {
                repeated = true;
                None
            }
            session => session?,
        };
        let op = op.map_err(|why| Refusal::unreadable(&why))?;
        allowed(caller, needs)?;
        if needs == Needs::Works && !repeated {
            asked.come_on_shift()?;
        }
        asked.carry_out(op)
    };
    answer().map_err(|refusal| {
        let broke = refusal.status == StatusCode::INTERNAL_SERVER_ERROR;
        if !broke || app.in_place().is_ok() {
            return refusal;
        }
        // The folder went away in the middle. The words say what was done.
        Refusal {
            status: StatusCode::SERVICE_UNAVAILABLE,
            ..refusal
        }
    })
}

/// Finds the session that an agent's request comes from, and notes that the
/// agent is there. That is so whatever becomes of the request.
pub(crate) fn visit(
    store: &Store,
    caller: Caller,
    needs: Needs,
    place: &Place,
) -> Result<Option<String>, Refusal> {
    let Some(crew) = crew_at(caller, place)? else {
        return Ok(None);
    };
    let session = match store.session_for(crew, place) {
        // Which run this is can't be noted, such as on a full disk. Looking goes
        // on. A change could be another run's, and waits until it can be.
        Err(CoreError::Internal(_)) if needs == Needs::Looks => {
            return Ok(store.session_to_look(crew, place)?);
        }
        session => session?,
    };
    if let Some(session) = &session {
        // What was asked for matters more than this.
        let _ = store.heard(session, Sign::Command);
    }
    Ok(session)
}

/// The agent that asks, if it is one, once its place can be read.
fn crew_at(caller: Caller, place: &Place) -> Result<Option<i64>, Refusal> {
    readable(place)?;
    Ok(match caller {
        Caller::Crew(crew) => Some(crew),
        Caller::Owner | Caller::ReadOnly => None,
    })
}

/// Refuses a place with a name in it that says nothing, says too much or hides
/// something. Other agents and the owner get to see them. The core looks at where
/// a folder really is.
fn readable(place: &Place) -> Result<(), Refusal> {
    let path = |path: &Path| path.to_string_lossy().into_owned();
    for (field, limit, text) in [
        ("program", LABEL_LIMIT, Some(place.program.clone())),
        ("session", LABEL_LIMIT, place.session.clone()),
        ("folder", PATH_LIMIT, Some(path(&place.folder))),
        ("worktree", PATH_LIMIT, place.worktree.as_deref().map(path)),
    ] {
        let fits = text.is_none_or(|text| {
            !text.trim().is_empty() && text.chars().count() <= limit && is_readable_line(&text)
        });
        if !fits {
            return Err(Refusal::invalid(format!(
                "In the call's place, \"{field}\" has to be one line of 1 to {limit} characters, \
                 and none of them invisible."
            )));
        }
    }
    Ok(())
}

/// A call that its caller may make.
struct Asked<'a> {
    app: &'a App,
    caller: Caller,
    place: &'a Place,
    ctx: Ctx,
}

impl Asked<'_> {
    /// Starts a session for an agent that changes something and has none.
    fn come_on_shift(&mut self) -> Result<(), Refusal> {
        let Caller::Crew(crew) = self.caller else {
            return Ok(());
        };
        let store = &self.app.store;
        // Looked up again: noting the sign of life may have ended the last claim
        // of a session that started by itself, and the session with it.
        self.ctx.session = store.session_for(crew, self.place)?;
        // Repeating a request that was answered does nothing, so it needs none.
        if self.ctx.session.is_none() && !store.has_answered(&self.ctx)? {
            let on = self.signing_on(false, false, false);
            self.ctx.session = Some(store.start_session(crew, on)?);
        }
        Ok(())
    }

    fn signing_on(&self, hooked: bool, wrapped: bool, take_over: bool) -> SignOn {
        SignOn {
            program: self.place.program.clone(),
            folder: self.place.folder.clone(),
            worktree: self.place.worktree.clone(),
            external_id: self.place.session.clone(),
            hooked,
            wrapped,
            take_over,
        }
    }

    fn sign_on(&self, on: SignOn) -> Result<String, Refusal> {
        readable(self.place)?;
        let store = &self.app.store;
        let session = store.sign_on(&self.ctx, on.clone())?;
        let open = store.session_for(self.crew()?, self.place)?;
        if open.as_ref() == Some(&session) {
            return Ok(session);
        }
        // A repeated request gets the first answer again, and that session has
        // ended since. Whoever took over from it meanwhile stays.
        let ctx = Ctx {
            request_id: None,
            ..self.ctx.clone()
        };
        let again = SignOn {
            take_over: false,
            ..on
        };
        Ok(store.sign_on(&ctx, again)?)
    }

    /// The number of the crew member that asks.
    fn crew(&self) -> Result<i64, Refusal> {
        match self.caller {
            Caller::Crew(id) => Ok(id),
            Caller::Owner | Caller::ReadOnly => {
                Err(Refusal::forbidden("Only an agent can do that, for itself."))
            }
        }
    }

    fn carry_out(&self, op: Op) -> Result<Value, Refusal> {
        let (store, ctx) = (&self.app.store, &self.ctx);
        match op {
            Op::Whoami => value(store.whoami(ctx)),
            Op::SignOn {
                hooked,
                wrapped,
                take_over,
            } => value(Ok(
                self.sign_on(self.signing_on(hooked, wrapped, take_over))?
            )),
            Op::SignOff => value(store.sign_off(ctx)),
            Op::Next { area, limit } => value(store.next(ctx, area.as_deref(), limit)),
            Op::List(filter) => value(store.list_issues(ctx, filter)),
            Op::Areas { team } => value(store.areas(team.as_deref())),
            Op::Mine => {
                let mine = ListFilter {
                    mine: true,
                    ..ListFilter::default()
                };
                value(store.list_issues(ctx, mine))
            }
            Op::View { id } => value(store.view_issue(&id)),
            Op::Comments { id } => value(store.view_issue(&id).map(|issue| issue.comments)),
            Op::File { id, version } => value(store.attached_file(id, version)),
            Op::Search { words, limit } => value(store.search(&words, limit)),
            Op::Brief { id, part } => value(store.brief(ctx, &id, part.as_deref())),
            Op::Claim { id, anyway, with } => value(store.claim(ctx, &id, anyway, &with)),
            Op::Unclaim { id, reason } => value(store.unclaim(ctx, &id, reason.as_deref())),
            Op::Comment { id, body } => value(store.comment(ctx, &id, &body)),
            Op::Handoff { id, handoff } => value(store.handoff(ctx, &id, handoff)),
            Op::Attach { issue, name, sha } => value(store.attach(ctx, &issue, &name, &sha)),
            Op::Prove {
                id,
                line,
                text,
                attachment,
            } => value(store.prove(ctx, &id, line, &text, attachment)),
            Op::Check { id, pass, text } => value(store.check(ctx, &id, pass, &text)),
            Op::Ask(new) => value(store.ask(ctx, new)),
            Op::AskList => value(store.open_asks()),
            Op::AskAnswered { issue, answer } => {
                value(store.report_answer(ctx, &issue, answer.as_deref()))
            }
            Op::Stuck { id, why } => value(store.stuck(ctx, &id, why.as_deref())),
            Op::Create { issue, anyway } => value(store.create_issue(ctx, issue, anyway)),
            Op::Resolve { id, text } => value(store.resolve(ctx, &id, &text)),
            Op::Done { id, text } => value(store.done(ctx, &id, &text)),
            Op::Learn {
                kind,
                text,
                source,
                project,
            } => value(store.learn(ctx, &kind, &text, source.as_deref(), project)),
            Op::Heard { sign } => {
                self.crew()?;
                // The session may have ended just now, with its last claim.
                let open = match &ctx.session {
                    Some(session) => store.heard(session, sign)?,
                    None => false,
                };
                if open {
                    return Ok(Value::Null);
                }
                Err(Refusal::invalid(
                    "There's no session here to keep going. Sign on first.",
                ))
            }
            Op::Told { notice } => value(store.told(self.crew()?, &notice)),
            Op::Owner(op) => self.carry_out_for_owner(op),
        }
    }

    fn carry_out_for_owner(&self, op: OwnerOp) -> Result<Value, Refusal> {
        let (store, ctx) = (&self.app.store, &self.ctx);
        let keys = &self.app.keys;
        match op {
            OwnerOp::AddTeam { prefix, name } => value(store.add_team(ctx, &prefix, &name)),
            OwnerOp::AddCrew(new) => value(keys.add_crew(store, ctx, new)),
            OwnerOp::RenameCrew { id, name } => value(keys.rename_crew(store, ctx, id, &name)),
            OwnerOp::Answer { ask, answer } => value(store.answer(ctx, ask, &answer)),
            OwnerOp::RejectReport { ask } => value(store.reject_report(ctx, ask)),
            OwnerOp::EndClaim { id, move_to } => value(store.end_claim(ctx, &id, move_to)),
            OwnerOp::MarkDone { id, text } => value(store.done(ctx, &id, &text)),
            OwnerOp::SetSecondBackupFolder { folder } => {
                value(store.set_second_backup_folder(ctx, folder.as_deref()))
            }
            OwnerOp::BackUpNow => {
                jobs::none_just_made(store)?;
                let backup = jobs::back_up(store, &self.app.settings.log);
                value(match backup.recv_timeout(jobs::WAIT_FOR_BACKUP) {
                    Ok(made) => made.map(BackedUp::Made),
                    Err(_) => Ok(BackedUp::StillRunning),
                })
            }
        }
    }
}

fn value<T: Serialize>(result: Result<T, CoreError>) -> Result<Value, Refusal> {
    let value = serde_json::to_value(result?).map_err(CoreError::from)?;
    Ok(value)
}
