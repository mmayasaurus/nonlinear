//! What the hooks of a program and `non run` say about a run, and which session
//! that is about.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Barrier, Mutex};
use std::thread;

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    Actor, Change, CoreError, Ctx, Edit, Field, Had, Ms, NewCrew, NewHandoff, Part, QUIET,
    QUIET_UNSEEN, Report, Reported, Sign, SignOn, Spot, StandDownCode, Start, TrashKind, What,
};
use nonlinear_wire::{Place, Process};
use serde_json::{Value, json};
use uuid::Uuid;

const MINUTE: Ms = 60_000;
const START: Report = Report::Started(Start::New);
const CLEAR_START: Report = Report::Started(Start::Cleared);

/// A run of an agent program: who it is, where, and what it is called.
#[derive(Clone)]
struct Run<'a> {
    b: &'a Bench,
    crew: i64,
    folder: PathBuf,
    name: Option<String>,
    program_run: Option<String>,
    /// What the program is called. The commands of "claude" always name their run.
    program: &'static str,
}

fn agent(b: &Bench, name: &str) -> i64 {
    let new = NewCrew {
        name: name.into(),
        family: "a family".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    };
    b.store.add_crew(&owner_ctx(), new).unwrap().0
}

fn folder(b: &Bench, name: &str) -> PathBuf {
    let path = b.dir.path().join(name);
    fs::create_dir_all(&path).unwrap();
    path
}

impl<'a> Run<'a> {
    /// A program that was started as it is.
    fn plain(b: &'a Bench, crew: i64, folder: &Path, name: &str) -> Run<'a> {
        Run {
            b,
            crew,
            folder: folder.into(),
            name: Some(name.into()),
            program_run: None,
            program: "program",
        }
    }

    /// The same run of Claude Code, whose commands always name their run.
    fn of_claude(&self) -> Run<'a> {
        Run {
            program: "claude",
            ..self.clone()
        }
    }

    /// The same program after its conversation got another name.
    fn named(&self, name: &str) -> Run<'a> {
        let mut run = self.clone();
        match &mut run.program_run {
            Some(program_run) => *program_run = name.into(),
            None => run.name = Some(name.into()),
        }
        run
    }

    /// A program in this run, which `non run` started.
    fn program(&self, name: &str) -> Run<'a> {
        Run {
            program_run: Some(name.into()),
            ..self.clone()
        }
    }

    fn spot(&self) -> Spot {
        Spot::look_up(&Place {
            program: self.program.into(),
            folder: self.folder.clone(),
            worktree: None,
            session: self.name.clone(),
            program_run: self.program_run.clone(),
            settings: None,
        })
        .unwrap()
    }

    fn says(&self, report: Report) -> Result<Reported, CoreError> {
        self.b
            .store
            .report(&self.ctx(None), self.program, &self.spot(), report)
    }

    fn known(&self, report: Report) -> bool {
        self.says(report).unwrap().known
    }

    fn ctx(&self, session: Option<String>) -> Ctx {
        Ctx {
            actor: Actor::Crew(self.crew),
            session,
            request_id: Some(Uuid::new_v4()),
        }
    }

    /// What `non run` does before it starts the program.
    fn wraps(&self) -> Result<String, CoreError> {
        self.signs_on(true, false)
    }

    fn signs_on(&self, wrapped: bool, take_over: bool) -> Result<String, CoreError> {
        let on = SignOn {
            program: "wrapped".into(),
            folder: self.folder.clone(),
            worktree: None,
            external_id: self.name.clone(),
            hooked: false,
            wrapped,
            take_over,
        };
        self.b.store.sign_on_at(&self.ctx(None), &on, &self.spot())
    }

    /// The session that a command of this run's agent goes to.
    fn session(&self) -> Result<Option<String>, CoreError> {
        self.b.store.session_for(self.crew, &self.spot())
    }

    /// The session of this run's agent, looked up without a sign of it.
    fn session_to_look(&self) -> String {
        let store = &self.b.store;
        let found = store.session_to_look(self.crew, &self.spot());
        found.unwrap().unwrap()
    }

    /// What a sign-on by hand says: no hooks, and no companion.
    fn by_hand(&self) -> SignOn {
        SignOn {
            program: self.program.into(),
            folder: self.folder.clone(),
            worktree: None,
            external_id: self.name.clone(),
            hooked: false,
            wrapped: false,
            take_over: false,
        }
    }

    /// Claims an issue as this run's agent.
    fn claims(&self, id: &str) {
        let ctx = self.ctx(self.session().unwrap());
        self.b.store.claim(&ctx, id, false, &[]).unwrap();
    }
}

fn row<T: rusqlite::types::FromSql>(b: &Bench, column: &str, session: &str) -> T {
    let sql = format!("SELECT {column} FROM sessions WHERE id = ?1");
    b.store
        .read(|c| Ok(c.query_row(&sql, [session], |r| r.get(0))?))
        .unwrap()
}

fn live(b: &Bench, session: &str) -> bool {
    row(b, "ended_at IS NULL", session)
}

fn claim_runs(b: &Bench, session: &str) -> String {
    row(
        b,
        "(SELECT coalesce(group_concat(p.run ORDER BY p.id), '') FROM work_places p
          JOIN claims c ON c.id = p.claim_id WHERE c.session_id = sessions.id AND c.ended_at IS NULL)",
        session,
    )
}

fn count(b: &Bench, sql: &str) -> i64 {
    b.store
        .read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?))
        .unwrap()
}

/// Which session has the issue now.
fn holder(b: &Bench, id: &str) -> Option<String> {
    let number: i64 = id.trim_start_matches("TST-").parse().unwrap();
    b.store
        .read(|c| {
            let mut statement = c.prepare(
                "SELECT session_id FROM claims JOIN issues ON issues.id = claims.issue_id
                 WHERE issues.number = ?1 AND claims.ended_at IS NULL",
            )?;
            let mut rows = statement.query([number])?;
            Ok(rows.next()?.map(|r| r.get(0)).transpose()?)
        })
        .unwrap()
}

fn refusal<T: std::fmt::Debug>(result: Result<T, CoreError>) -> (String, Value) {
    match result {
        Err(CoreError::StandDown {
            code: StandDownCode::NameInUse,
            message,
            detail,
        }) => (message, detail),
        other => panic!("expected that the name is in use, not {other:?}"),
    }
}

fn ids(reported: &Reported) -> Vec<&str> {
    reported
        .issues
        .iter()
        .map(|issue| issue.id.as_str())
        .collect()
}

/// What `non run` started here, and its session.
fn wrapped<'a>(b: &'a Bench, crew: i64, folder: &Path) -> (Run<'a>, String) {
    let wrapper = Run::plain(b, crew, folder, "wrapper-1");
    let session = wrapper.wraps().unwrap();
    (wrapper, session)
}

#[test]
fn a_start_signs_on_and_says_what_the_agent_has() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    let id = b.issue("One");
    let first = run.says(START).unwrap();
    assert!(first.known && first.issues.is_empty());
    let session = run.session().unwrap().unwrap();
    assert!(row::<bool>(
        &b,
        "hooked AND NOT wrapped AND NOT by_itself",
        &session
    ));
    assert_eq!(row::<String>(&b, "external_id", &session), "run-1");
    run.claims(&id);
    // Compacted, resumed or back after a crash: the same name is the same run.
    b.pass(QUIET - MINUTE);
    let again = run.says(START).unwrap();
    assert_eq!(ids(&again), [id.as_str()]);
    assert_eq!(again.issues[0].title, "One");
    assert!(!again.issues[0].outside && !again.issues[0].check);
    assert_eq!(holder(&b, &id), Some(session));
    assert_eq!(count(&b, "SELECT count(*) FROM sessions"), 1);
}

#[test]
fn what_a_run_says_keeps_its_own_claims_going_and_no_others() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let (a, other) = (agent(&b, "agent-a"), agent(&b, "agent-b"));
    let (run, second) = (
        Run::plain(&b, a, &here, "run-1"),
        Run::plain(&b, other, &here, "run-2"),
    );
    let (one, two) = (b.issue("One"), b.issue("Two"));
    assert!(run.known(START) && second.known(START));
    run.claims(&one);
    second.claims(&two);
    for _ in 0..5 {
        b.pass(20 * MINUTE);
        assert!(run.known(Report::Working));
    }
    assert!(holder(&b, &one).is_some());
    assert_eq!(holder(&b, &two), None);
    // What only shows that it runs is no progress.
    let session = run.session().unwrap().unwrap();
    let moved: Ms = row(&b, "last_moved", &session);
    b.pass(MINUTE);
    assert!(run.known(Report::Running));
    assert_eq!(row::<Ms>(&b, "last_moved", &session), moved);
    assert_eq!(row::<Ms>(&b, "last_heard", &session), moved + MINUTE);
}

#[test]
fn a_run_that_never_started_is_nobody() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let ghost = Run::plain(&b, crew, &here, "ghost");
    let reports = [
        Report::Working,
        Report::Stopping,
        Report::Cleared,
        Report::Running,
        Report::Ended,
    ];
    // Nobody is there, or an agent that signed on by hand and has no name, or
    // another run. None of them is taken for the one that nobody knows.
    let by_hand = Run {
        name: None,
        ..ghost.clone()
    };
    for step in 0..3 {
        let before = match step {
            0 => None,
            1 => Some(by_hand.signs_on(false, false).unwrap()),
            _ => {
                assert!(ghost.named("run-1").known(START));
                by_hand.session().unwrap()
            }
        };
        let state = |b: &Bench| {
            b.store
                .read(|c| {
                    let sql = "SELECT json_group_array(json_array(id, external_id, last_heard,
                                   ended_at, cleared_at)) FROM sessions";
                    Ok(c.query_row(sql, [], |r| r.get::<_, String>(0))?)
                })
                .unwrap()
        };
        b.pass(MINUTE);
        let was = state(&b);
        for report in reports {
            assert_eq!(
                ghost.says(report).unwrap(),
                Reported::default(),
                "{report:?}"
            );
        }
        assert_eq!(state(&b), was);
        assert_eq!(by_hand.session().unwrap(), before);
    }
}

#[test]
fn a_program_in_a_wrapper_is_the_wrappers_run() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let (wrapper, session) = wrapped(&b, crew, &here);
    let program = wrapper.program("run-1");
    let id = b.issue("One");
    program.claims(&id);
    let started = program.says(START).unwrap();
    assert_eq!(ids(&started), [id.as_str()]);
    assert_eq!(count(&b, "SELECT count(*) FROM sessions"), 1);
    // Both kinds of signs are known to come, and each stays known.
    assert!(row::<bool>(&b, "hooked AND wrapped", &session));
    assert_eq!(row::<String>(&b, "external_id", &session), "wrapper-1");
    assert_eq!(row::<String>(&b, "program_run", &session), "run-1");
    // Also when the agent signs on by hand, as the help says to.
    program.signs_on(false, false).unwrap();
    assert!(row::<bool>(&b, "hooked AND wrapped", &session));
    assert_eq!(row::<String>(&b, "program", &session), "program");
    for report in [Report::Working, Report::Stopping, START] {
        assert!(program.known(report), "{report:?}");
    }
    assert!(wrapper.known(Report::Running));
    assert_eq!(program.session().unwrap(), Some(session));
}

#[test]
fn a_program_started_inside_a_wrapped_one_does_nothing() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let (wrapper, session) = wrapped(&b, crew, &here);
    let (program, inner) = (wrapper.program("run-1"), wrapper.program("run-2"));
    let id = b.issue("One");
    assert!(program.known(START));
    program.claims(&id);
    b.pass(MINUTE);
    let heard: Ms = row(&b, "last_heard", &session);
    for report in [
        START,
        CLEAR_START,
        Report::Working,
        Report::Stopping,
        Report::Cleared,
        Report::Ended,
    ] {
        assert_eq!(
            inner.says(report).unwrap(),
            Reported::default(),
            "{report:?}"
        );
    }
    // Nor can its agent act as the other one.
    let (message, detail) = refusal(inner.session());
    let both = "as another program in the same run of `non run` as you";
    assert!(message.contains(both), "{message}");
    assert!(
        message.contains("non run --agent NAME -- COMMAND"),
        "{message}"
    );
    assert_eq!(detail["started_this"], true);
    refusal(inner.signs_on(false, false));
    assert_eq!(row::<Ms>(&b, "last_heard", &session), heard);
    assert_eq!(row::<String>(&b, "program_run", &session), "run-1");
    assert_eq!(holder(&b, &id).as_ref(), Some(&session));
    // The one it was started by goes on.
    assert!(program.known(Report::Working));
    assert_eq!(program.session().unwrap().as_ref(), Some(&session));
    // An agent whose clearing went by unnoticed looks the same, and has a way out.
    let taken = inner.signs_on(false, true).unwrap();
    assert_ne!(taken, session);
    assert_eq!(inner.session().unwrap(), Some(taken));
}

#[test]
fn programs_one_after_the_other_in_one_wrapper_all_count() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let (wrapper, session) = wrapped(&b, crew, &here);
    let id = b.issue("One");
    for name in ["run-1", "run-2", "run-3"] {
        let program = wrapper.program(name);
        assert!(program.known(START), "{name}");
        if name == "run-1" {
            program.claims(&id);
        }
        assert!(program.known(Report::Working), "{name}");
        assert!(program.known(Report::Ended), "{name}");
        // The wrapper still runs, and says so. Its hooks are gone.
        assert!(row::<bool>(
            &b,
            "wrapped AND NOT hooked AND NOT by_itself",
            &session
        ));
        assert!(wrapper.known(Report::Running));
        assert_eq!(holder(&b, &id).as_ref(), Some(&session));
    }
}

#[test]
fn a_start_signs_on_for_a_wrapper_that_couldnt() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    // The server was closed when it wanted to.
    let wrapper = Run::plain(&b, crew, &here, "wrapper-1");
    let program = wrapper.program("run-1");
    assert!(!wrapper.known(Report::Running));
    assert!(program.known(START));
    let session = program.session().unwrap().unwrap();
    // Whether anybody will say that the wrapper has ended shows once it speaks.
    assert!(row::<bool>(&b, "hooked AND NOT wrapped", &session));
    assert!(wrapper.known(Report::Running));
    assert!(row::<bool>(&b, "hooked AND wrapped", &session));
    assert_eq!(wrapper.wraps().unwrap(), session);
    assert_eq!(row::<String>(&b, "program_run", &session), "run-1");
}

/// Time passes in which the wrapper says that it runs, as it does every minute.
fn runs_for(wrapper: &Run, minutes: Ms) {
    for _ in 0..minutes {
        wrapper.b.pass(MINUTE);
        assert!(wrapper.known(Report::Running));
    }
}

#[test]
fn a_wrapped_programs_commands_keep_its_place_without_hooks() {
    let b = Bench::quick();
    let (wrapper, session) = wrapped(&b, agent(&b, "agent-a"), &folder(&b, "here"));
    let program = wrapper.program("run-1");
    let id = b.issue("One");
    program.claims(&id);
    let before = newest(&b);
    for _ in 0..24 {
        runs_for(&wrapper, 5);
        assert_eq!(program.session().unwrap().as_ref(), Some(&session));
        b.store.asked_from(&session, &program.spot()).unwrap();
    }
    let state = all_of(&b, &session);
    let helper = wrapper.program("helper");
    assert_eq!(helper.says(START).unwrap(), Reported::default());
    assert_eq!(helper.says(Report::Ended).unwrap(), Reported::default());
    assert_eq!(all_of(&b, &session), state);
    assert_eq!(newest(&b), before);
    assert!(row::<bool>(
        &b,
        "program_heard = last_heard AND NOT hooked",
        &session
    ));
    assert_eq!(holder(&b, &id), Some(session));
}

#[test]
fn a_program_that_waits_cannot_take_the_place_of_one_that_keeps_asking() {
    let b = Bench::quick();
    let (wrapper, session) = wrapped(&b, agent(&b, "agent-a"), &folder(&b, "here"));
    let first = wrapper.program("run-1");
    let next = wrapper.program("run-2");
    assert!(first.known(START));
    runs_for(&wrapper, 30);
    assert!(next.known(START));
    runs_for(&wrapper, 20);
    assert_eq!(next.session().unwrap().as_ref(), Some(&session));
    b.store.heard(&session, Sign::Command).unwrap();
    runs_for(&wrapper, 10);
    assert!(!first.known(Report::Working));
    // Signing on again names the program too.
    assert_eq!(next.signs_on(false, false).unwrap(), session);
    runs_for(&wrapper, 20);
    assert!(!first.known(Report::Working));
    runs_for(&wrapper, 10);
    assert!(first.known(Report::Working));
}

#[test]
fn a_wrapped_program_can_think_for_an_hour_without_hooks() {
    let b = Bench::quick();
    let (wrapper, session) = wrapped(&b, agent(&b, "agent-a"), &folder(&b, "here"));
    let program = wrapper.program("run-1");
    let id = b.issue("One");
    program.claims(&id);
    runs_for(&wrapper, 60);
    assert_eq!(holder(&b, &id).as_ref(), Some(&session));
    assert_eq!(
        row::<Ms>(&b, "last_heard - program_heard", &session),
        60 * MINUTE
    );
    assert_eq!(row::<Ms>(&b, "expires_at - last_heard", &session), QUIET);
    assert_eq!(program.session().unwrap(), Some(session));
}

#[test]
fn an_unnamed_expiry_stays_where_the_claim_ran_out() {
    let b = Bench::quick();
    let crew = agent(&b, "agent-a");
    let mut first = Run::plain(&b, crew, &folder(&b, "here"), "one");
    first.name = None;
    let session = first.signs_on(false, false).unwrap();
    first.claims(&b.issue("One"));
    b.pass(3 * 60 * MINUTE);
    let mut next = first.named("next");
    assert_eq!(next.session().unwrap().as_ref(), Some(&session));
    next.folder = folder(&b, "elsewhere");
    assert_eq!(next.signs_on(false, false).unwrap(), session);
    next.name = None;
    let news = |run: &Run| b.store.notice_after(crew, Some(&run.spot()), None).unwrap();
    assert!(news(&first).is_some());
    assert!(news(&next).is_none());
}

#[test]
fn signing_back_on_after_a_helper_doesnt_give_a_plain_run_an_inner_name() {
    let b = Bench::quick();
    let id = b.issue("One");
    let (run, _, helper, session) = at_work(&b, How::Named, &id);
    let other = b.issue("Two");
    run.claims(&other);
    files_change(&b, &session, 30);
    assert!(helper.known(START));
    assert!(helper.known(Report::Ended));
    // Let one claim expire while the other keeps the session.
    b.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            tx.conn
                .execute("UPDATE claims SET expires_at = 0 WHERE id = 1", [])?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
    b.pass(MINUTE);
    assert_eq!(holder(&b, &id), None);
    assert_eq!(run.signs_on(false, false).unwrap(), session);
    run.claims(&id);
    assert!(b.store.notice_for(run.crew).unwrap().is_none());
    b.pass(3 * 60 * MINUTE);
    assert_eq!(held(&b), 0);
    assert_eq!(count(&b, "SELECT count(quiet_program) FROM claims"), 0);
}

#[test]
fn a_later_program_in_the_same_wrapper_leaves_the_first_ones_loss_alone() {
    let b = Bench::quick();
    let crew = agent(&b, "agent-a");
    let (wrapper, session) = wrapped(&b, crew, &folder(&b, "here"));
    let first = wrapper.program("run-1");
    let next = wrapper.program("run-2");
    let id = b.issue("One");
    assert!(first.known(START));
    first.claims(&id);
    b.pass(3 * 60 * MINUTE);
    assert!(next.known(START));
    assert_eq!(next.session_to_look(), session);
    let news = |run: &Run| b.store.notice_after(crew, Some(&run.spot()), None).unwrap();
    let lost = news(&first).unwrap();
    assert!(news(&next).is_none());
    next.claims(&id);
    assert!(news(&next).is_none());
    assert_eq!(news(&first).unwrap().news, lost.news);
}

#[test]
fn going_on_after_the_wrapper_ends_keeps_the_other_programs_loss() {
    for how in ["hook", "command", "start", "sign on", "wrapper first"] {
        let b = Bench::quick();
        let crew = agent(&b, "agent-a");
        let (wrapper, session) = wrapped(&b, crew, &folder(&b, "here"));
        let first = wrapper.program("one");
        let next = wrapper.program("two");
        let id = b.issue("One");
        assert!(first.known(START));
        first.claims(&id);
        b.pass(3 * 60 * MINUTE);
        assert!(next.known(START));
        next.claims(&id);
        let news = |run: &Run| b.store.notice_after(crew, Some(&run.spot()), None).unwrap();
        let lost = news(&first).unwrap();
        assert!(wrapper.known(Report::Ended));
        b.clock.advance(6000);
        match how {
            "hook" => assert!(next.known(Report::Working)),
            "command" => assert_eq!(next.session().unwrap().as_ref(), Some(&session)),
            "start" => assert!(next.known(START)),
            "wrapper first" => {
                assert_eq!(wrapper.wraps().unwrap(), session);
                assert!(next.known(START));
            }
            _ => assert_eq!(next.signs_on(false, false).unwrap(), session),
        }
        assert_eq!(holder(&b, &id), Some(session));
        assert!(news(&next).is_none());
        b.store.told_in(crew, Some(&next.spot()), &lost).unwrap();
        assert_eq!(news(&first).map(|n| n.news), Some(lost.news), "{how}");
    }
}

#[test]
fn the_wrapper_alone_doesnt_settle_a_programs_loss() {
    let b = Bench::quick();
    let crew = agent(&b, "agent-a");
    let (wrapper, _) = wrapped(&b, crew, &folder(&b, "here"));
    let first = wrapper.program("one");
    let id = b.issue("One");
    assert!(first.known(START));
    first.claims(&id);
    b.pass(3 * 60 * MINUTE);
    assert!(first.known(Report::Ended));
    wrapper.claims(&id);
    assert!(wrapper.program("two").known(START));
    assert!(
        b.store
            .notice_after(crew, Some(&first.spot()), None)
            .unwrap()
            .is_some()
    );
}

#[test]
fn a_returning_run_settles_its_loss_when_the_helper_took_the_issue_back() {
    for how in [
        "take back",
        "program hook",
        "program command",
        "program start",
    ] {
        let b = Bench::quick();
        let crew = agent(&b, "agent-a");
        let here = folder(&b, "here");
        let first = if how == "take back" {
            Run::plain(&b, crew, &here, "one")
        } else {
            wrapped(&b, crew, &here).0.program("one")
        };
        let helper = first.named("helper");
        let id = b.issue("One");
        assert!(first.known(START));
        first.claims(&id);
        let session = holder(&b, &id).unwrap();
        b.pass(3 * 60 * MINUTE);
        assert!(helper.known(START));
        helper.claims(&id);
        assert!(b.store.notice_for(crew).unwrap().is_some());
        assert!(helper.known(Report::Ended));
        match how {
            "program command" => assert_eq!(first.session().unwrap().as_ref(), Some(&session)),
            "program start" => assert!(first.known(START)),
            _ => assert!(first.known(Report::Working)),
        }
        assert_eq!(holder(&b, &id), Some(session));
        assert!(b.store.notice_for(crew).unwrap().is_none(), "{how}");
    }
}

#[test]
fn a_wrapped_program_hears_of_expiry_after_its_helper_ends() {
    let b = Bench::quick();
    let crew = agent(&b, "agent-a");
    let (wrapper, _) = wrapped(&b, crew, &folder(&b, "here"));
    let program = wrapper.program("run-1");
    let helper = wrapper.program("helper");
    program.claims(&b.issue("One"));
    runs_for(&wrapper, 60);
    assert!(helper.known(START));
    assert!(helper.known(Report::Ended));
    b.pass(3 * 60 * MINUTE);
    let news = |run: &Run| b.store.notice_after(crew, Some(&run.spot()), None).unwrap();
    assert!(news(&helper).is_none());
    let notice = news(&wrapper).unwrap();
    assert_eq!(news(&program), Some(notice.clone()));
    b.store
        .told_in(crew, Some(&program.spot()), &notice)
        .unwrap();
    assert!(news(&wrapper).is_none());
}

#[test]
fn a_wrapped_programs_command_after_a_helper_ends_keeps_the_place_again() {
    let b = Bench::quick();
    let (wrapper, session) = wrapped(&b, agent(&b, "agent-a"), &folder(&b, "here"));
    let program = wrapper.program("run-1");
    let id = b.issue("One");
    program.claims(&id);
    runs_for(&wrapper, 60);
    // Only the companion spoke, so a new start can be a restart after a crash.
    let helper = wrapper.program("helper");
    assert_eq!(ids(&helper.says(START).unwrap()), [id.as_str()]);
    assert_eq!(row::<String>(&b, "run_before", &session), "run-1");
    refusal(program.session());
    assert!(helper.known(Report::Ended));
    assert_eq!(program.session().unwrap().as_ref(), Some(&session));
    b.store.heard(&session, Sign::Command).unwrap();
    assert!(!wrapper.program("next").known(START));
    assert!(row::<bool>(
        &b,
        "run_before IS NULL AND NOT hooked",
        &session
    ));
    assert_eq!(holder(&b, &id), Some(session));
}

#[test]
fn a_wrapped_programs_first_hook_is_news_even_after_a_command_named_it() {
    for companion in [false, true] {
        let b = Bench::quick();
        let here = folder(&b, "here");
        let wrapper = Run::plain(&b, agent(&b, "agent-a"), &here, "wrapper-1");
        let program = wrapper.program("run-1");
        let session = if companion {
            wrapper.wraps().unwrap()
        } else {
            program.signs_on(false, false).unwrap()
        };
        program.claims(&b.issue("One"));
        let limit = || row::<Ms>(&b, "expires_at - last_heard", &session);
        assert_eq!(limit(), if companion { QUIET } else { QUIET_UNSEEN });
        assert!(!row::<bool>(&b, "hooked", &session));
        let before = newest(&b);
        assert!(program.known(Report::Working));
        assert!(row::<bool>(&b, "hooked", &session));
        assert_eq!(limit(), QUIET);
        b.pass(MINUTE);
        assert!(program.known(Report::Working));
        let lines = said_since(&b, before);
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].1, "session.continue");
    }
}

#[test]
fn a_program_that_crashed_in_a_wrapper_makes_way_for_the_next_one() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let (wrapper, session) = wrapped(&b, crew, &here);
    let id = b.issue("One");
    let crashed = wrapper.program("run-1");
    assert!(crashed.known(START));
    crashed.claims(&id);
    // A script starts it again. For all that is known the first one is at work, and
    // this one was started by it.
    let next = wrapper.program("run-2");
    runs_for(&wrapper, 10);
    assert!(!next.known(START));
    // A file that somebody changes says nothing about that program.
    b.store.heard(&session, Sign::FileChange).unwrap();
    runs_for(&wrapper, 19);
    assert!(!next.known(START));
    runs_for(&wrapper, 1);
    // What was running already isn't a new start, or a helper that has been at work
    // for that long would take the place of the agent that waits for it.
    for report in [
        Report::Started(Start::Compacted),
        CLEAR_START,
        Report::Working,
        Report::Stopping,
    ] {
        assert_eq!(
            next.says(report).unwrap(),
            Reported::default(),
            "{report:?}"
        );
    }
    assert_eq!(ids(&next.says(START).unwrap()), [id.as_str()]);
    assert_eq!(next.session().unwrap().as_ref(), Some(&session));
    assert!(next.known(Report::Working));
    assert_eq!(holder(&b, &id), Some(session));
    // If the other one was there after all, it is the one inside now, until this one
    // has ended. Then it counts again with the next thing it does.
    assert!(!crashed.known(Report::Working));
    refusal(crashed.session());
    assert!(next.known(Report::Ended));
    assert!(crashed.known(Report::Working));
    assert!(!wrapper.program("run-3").known(START));
}

/// A helper that was stopped hard never says that it ended. Once nothing was heard from
/// it for as long as its limit is, it counts as gone, here as everywhere else, and the
/// program that waits has its place back with its next hook. Until then it is told that
/// the other one is inside the same run.
#[test]
fn a_program_that_lost_its_place_to_a_helper_takes_it_back_once_that_one_is_gone() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let (wrapper, session) = wrapped(&b, crew, &here);
    let id = b.issue("One");
    let program = wrapper.program("run-1");
    assert!(program.known(START));
    program.claims(&id);
    // It says nothing for so long that what it starts then passes for the next one. And
    // that one is stopped before it can say that it has ended.
    runs_for(&wrapper, 30);
    assert!(wrapper.program("run-2").known(START));
    runs_for(&wrapper, 25);
    assert!(!program.known(Report::Working));
    let (_, detail) = refusal(program.session());
    assert_eq!(detail["started_this"], true);
    runs_for(&wrapper, 5);
    assert!(program.known(Report::Working));
    // From then on it is the one inside again, for its commands and its hooks.
    assert_eq!(program.session().unwrap().as_ref(), Some(&session));
    assert_eq!(holder(&b, &id), Some(session));
    assert!(!wrapper.program("run-3").known(START));
}

/// How the agent of a run that has hooks was started, and what its commands say.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum How {
    /// As it is. Its commands name the run, as those of Claude Code do.
    Named,
    /// As it is. Its commands name no run, as those of Codex do.
    Nameless,
    /// By `non run`, whose first process has ended since.
    InTheBackground,
}

/// An agent at work on something that it has claimed: its program, what its commands say,
/// a helper that it could start, and the session.
fn at_work<'a>(b: &'a Bench, how: How, id: &str) -> (Run<'a>, Run<'a>, Run<'a>, String) {
    let (crew, here) = (agent(b, "agent-a"), folder(b, "here"));
    let wrapper = Run::plain(b, crew, &here, "wrapper-1");
    let (program, helper) = match how {
        How::InTheBackground => (wrapper.program("run-1"), wrapper.program("helper")),
        _ => (
            Run::plain(b, crew, &here, "run-1"),
            Run::plain(b, crew, &here, "helper"),
        ),
    };
    if how == How::InTheBackground {
        wrapper.wraps().unwrap();
    }
    assert!(program.known(START));
    let mut commands = program.clone();
    if how == How::Nameless {
        commands.name = None;
    }
    commands.claims(id);
    let session = commands.session().unwrap().unwrap();
    if how == How::InTheBackground {
        assert!(wrapper.known(Report::Ended));
        b.pass(MINUTE);
        assert!(program.known(Report::Working));
    }
    (program, commands, helper, session)
}

/// Time in which only files change, in steps of five minutes.
fn files_change(b: &Bench, session: &str, minutes: Ms) {
    for _ in 0..minutes / 5 {
        b.pass(5 * MINUTE);
        b.store.heard(session, Sign::FileChange).unwrap();
    }
}

/// In one long command an agent says nothing. If that starts another program at its end,
/// the place passes to that one. Afterwards the agent goes on, and what it does counts.
#[test]
fn an_agent_gets_its_place_back_once_a_helper_has_ended() {
    for how in [How::Named, How::Nameless, How::InTheBackground] {
        for command_first in [false, true] {
            let case = format!("{how:?}, a command first: {command_first}");
            let b = Bench::quick();
            let id = b.issue("One");
            let (program, commands, helper, session) = at_work(&b, how, &id);
            files_change(&b, &session, 30);
            assert_eq!(ids(&helper.says(START).unwrap()), [id.as_str()], "{case}");
            b.pass(MINUTE);
            assert!(!program.known(Report::Working), "{case}");
            assert!(helper.known(Report::Ended), "{case}");
            // The place is for the one that had it. Somebody else who happens to be there,
            // such as a second window, gets nothing by going on.
            b.clock.advance(6000);
            let window = helper.named("window");
            for report in [Report::Working, Report::Stopping] {
                assert_eq!(window.says(report).unwrap(), Reported::default(), "{case}");
            }
            if command_first {
                assert_eq!(commands.session().unwrap().as_ref(), Some(&session));
            }
            for _ in 0..24 {
                assert!(program.known(Report::Working), "{case}");
                b.pass(10 * MINUTE);
            }
            assert_eq!(holder(&b, &id).as_ref(), Some(&session), "{case}");
            assert_eq!(commands.session().unwrap().as_ref(), Some(&session));
            assert_eq!(ids(&program.says(Report::Stopping).unwrap()), [id.as_str()]);
            // Nobody else has the place now.
            assert!(!helper.says(START).is_ok_and(|said| said.known), "{case}");
            // It is on shift as before, also once it has let go of what it had.
            let ctx = commands.ctx(Some(session.clone()));
            b.store.unclaim(&ctx, &id, None).unwrap();
            assert!(live(&b, &session), "{case}");
            commands.claims(&id);
            assert!(program.known(Report::Working), "{case}");
            assert_eq!(holder(&b, &id), Some(session), "{case}");
        }
    }
}

/// The helper was stopped hard and never says that it ended. The agent goes on, and its
/// hooks come every five minutes. They count for nothing while the helper may still be
/// there. Once nothing was heard from that one for as long as its limit is, the agent has
/// its place back, and whoever is started there afterwards doesn't get it.
#[test]
fn an_agent_gets_its_place_back_from_a_helper_that_went_silent() {
    for how in [How::Named, How::Nameless, How::InTheBackground] {
        let case = format!("{how:?}");
        let b = Bench::quick();
        let id = b.issue("One");
        let (program, commands, helper, session) = at_work(&b, how, &id);
        files_change(&b, &session, 30);
        assert_eq!(ids(&helper.says(START).unwrap()), [id.as_str()], "{case}");
        for minutes in [5, 10, 15, 20, 25] {
            files_change(&b, &session, 5);
            assert!(!program.known(Report::Working), "{case}, after {minutes}");
        }
        files_change(&b, &session, 5);
        assert!(program.known(Report::Working), "{case}");
        assert_eq!(commands.session().unwrap().as_ref(), Some(&session));
        assert_eq!(claim_runs(&b, &session), "run-1", "{case}");
        let second = helper.named("helper-2");
        assert!(!second.says(START).is_ok_and(|said| said.known), "{case}");
        for _ in 0..24 {
            b.pass(10 * MINUTE);
            assert!(program.known(Report::Working), "{case}");
        }
        assert_eq!(holder(&b, &id), Some(session), "{case}");
    }
}

/// Two windows of one agent in one folder. The second took the first one's place while
/// that one was idle, and is then in one long command of its own, in which only files
/// change. The first is used once and has the place back, because by then the second
/// counts as gone. But it isn't, so it gets the place back in the same way: once nothing
/// was heard from the first for as long as its limit is. What it claimed is still there.
#[test]
fn a_second_window_that_lost_its_place_to_the_first_gets_it_back_too() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let first = Run::plain(&b, crew, &here, "run-1").of_claude();
    let second = first.named("run-2");
    assert!(first.known(START));
    let one = b.issue("One");
    first.claims(&one);
    let session = holder(&b, &one).unwrap();
    files_change(&b, &session, 30);
    assert_eq!(ids(&second.says(START).unwrap()), [one.as_str()]);
    let two = b.issue("Two");
    second.claims(&two);
    // Its long command. Then somebody types something in the first window.
    files_change(&b, &session, 30);
    assert!(first.known(Report::Working));
    assert_eq!(first.session().unwrap().as_ref(), Some(&session));
    for minutes in [5, 10, 15, 20, 25] {
        files_change(&b, &session, 5);
        assert!(!second.known(Report::Working), "after {minutes}");
    }
    files_change(&b, &session, 5);
    assert!(second.known(Report::Working));
    assert_eq!(second.session().unwrap().as_ref(), Some(&session));
    for _ in 0..24 {
        b.pass(10 * MINUTE);
        assert!(second.known(Report::Working));
    }
    for id in [&one, &two] {
        assert_eq!(holder(&b, id).as_ref(), Some(&session), "{id}");
    }
    // And the first one in the same way again, if it is the one that goes on.
    files_change(&b, &session, 30);
    assert!(first.known(Report::Working));
    assert_eq!(holder(&b, &two), Some(session));
}

/// Somebody types a command by hand where an agent waits for its place, after its helper
/// has ended. The command names no run, so it goes on with what is there, as the agent's
/// own could. The agent still has its place back with its next hook, also if it is
/// Claude Code, which a session without a name that holds something is closed to.
#[test]
fn a_command_without_a_name_leaves_the_place_to_the_run_that_waits() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let program = Run::plain(&b, crew, &here, "run-1").of_claude();
    let helper = program.named("helper");
    let by_hand = Run {
        name: None,
        program: "non",
        ..program.clone()
    };
    assert!(program.known(START));
    let id = b.issue("One");
    program.claims(&id);
    let session = holder(&b, &id).unwrap();
    files_change(&b, &session, 30);
    assert_eq!(ids(&helper.says(START).unwrap()), [id.as_str()]);
    b.pass(MINUTE);
    assert!(helper.known(Report::Ended));
    b.pass(MINUTE);
    assert_eq!(by_hand.session().unwrap().as_ref(), Some(&session));
    b.pass(MINUTE);
    assert!(program.known(Report::Working));
    assert_eq!(program.session().unwrap().as_ref(), Some(&session));
    for _ in 0..24 {
        b.pass(10 * MINUTE);
        assert!(program.known(Report::Working));
    }
    assert_eq!(holder(&b, &id), Some(session));
}

/// One long command can start several programs, one after the other. Each goes on with
/// what the one before it left, and the agent still gets its place back at the end.
#[test]
fn an_agent_gets_its_place_back_after_helpers_one_after_the_other() {
    for how in [How::Named, How::Nameless, How::InTheBackground] {
        let case = format!("{how:?}");
        let b = Bench::quick();
        let id = b.issue("One");
        let (program, commands, helper, session) = at_work(&b, how, &id);
        files_change(&b, &session, 30);
        for name in ["helper", "helper-2", "helper-3"] {
            let helper = helper.named(name);
            assert_eq!(ids(&helper.says(START).unwrap()), [id.as_str()], "{case}");
            b.pass(MINUTE);
            assert!(!program.known(Report::Working), "{case}");
            assert!(helper.known(Report::Ended), "{case}");
            b.pass(MINUTE);
        }
        for _ in 0..24 {
            assert!(program.known(Report::Working), "{case}");
            b.pass(10 * MINUTE);
        }
        assert_eq!(holder(&b, &id).as_ref(), Some(&session), "{case}");
        assert_eq!(commands.session().unwrap(), Some(session), "{case}");
    }
}

/// Once it has its place back, nobody waits for it any more. So what it still sends after
/// its own end takes nothing, and the next run there goes on with what it left.
#[test]
fn an_agent_that_has_its_place_back_and_ends_takes_nothing_afterwards() {
    // It comes back with a hook, or with a start: it was started again with its old
    // conversation, or that was made shorter.
    let back = [Report::Working, START, Report::Started(Start::Compacted)];
    for how in [How::Named, How::Nameless, How::InTheBackground] {
        for back in back {
            let case = format!("{how:?}, back with {back:?}");
            let b = Bench::quick();
            let id = b.issue("One");
            let (program, _, helper, session) = at_work(&b, how, &id);
            files_change(&b, &session, 30);
            assert!(helper.known(START), "{case}");
            b.pass(MINUTE);
            assert!(helper.known(Report::Ended), "{case}");
            b.pass(MINUTE);
            assert!(program.known(back), "{case}");
            b.pass(MINUTE);
            assert!(program.known(Report::Ended), "{case}");
            // Sent before its end, and held up on the way.
            b.clock.advance(1000);
            assert!(!program.known(Report::Working), "{case}");
            let next = program.named("run-2");
            assert_eq!(ids(&next.says(START).unwrap()), [id.as_str()], "{case}");
            assert_eq!(holder(&b, &id), Some(session), "{case}");
        }
    }
}

/// It can end while another run has its place, as when a window is closed with everything
/// in it. Then it waits for nothing, and what it sent before its end takes nothing either.
#[test]
fn a_run_that_ends_while_it_waits_for_its_place_gets_none() {
    for how in [How::Named, How::Nameless, How::InTheBackground] {
        let case = format!("{how:?}");
        let b = Bench::quick();
        let id = b.issue("One");
        let (program, _, helper, session) = at_work(&b, how, &id);
        files_change(&b, &session, 30);
        assert!(helper.known(START), "{case}");
        b.pass(MINUTE);
        assert!(!program.known(Report::Ended), "{case}");
        assert!(helper.known(Report::Ended), "{case}");
        b.clock.advance(1000);
        assert!(!program.known(Report::Working), "{case}");
        b.pass(MINUTE);
        assert!(!program.known(Report::Working), "{case}");
        let next = program.named("run-2");
        assert_eq!(ids(&next.says(START).unwrap()), [id.as_str()], "{case}");
        assert_eq!(holder(&b, &id), Some(session), "{case}");
    }
}

/// The start of its program wasn't heard, as when the server was closed then. The first
/// command of its agent began a session, and didn't say of which run.
#[test]
fn hooks_count_for_a_session_that_a_command_without_a_name_began() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    let nameless = Run {
        name: None,
        ..run.clone()
    };
    let on = SignOn {
        program: "program".into(),
        folder: here,
        worktree: None,
        external_id: None,
        hooked: false,
        wrapped: false,
        take_over: false,
    };
    // One that a command of another run began is that run's.
    let another = run.named("run-0");
    let of_another = SignOn {
        external_id: another.name.clone(),
        ..on.clone()
    };
    let other = agent(&b, "agent-b");
    let another = Run {
        crew: other,
        ..another
    };
    let spot = another.spot();
    b.store.start_session_at(other, of_another, &spot).unwrap();
    another.claims(&b.issue("Another"));
    assert!(!another.named("run-1").known(Report::Working));

    let session = b.store.start_session_at(crew, on, &nameless.spot());
    let session = session.unwrap();
    let id = b.issue("One");
    nameless.claims(&id);
    // One that is inside what `non run` started would have named that.
    let inside = Run::plain(&b, crew, &nameless.folder, "wrapper-1").program("run-2");
    assert!(!inside.known(Report::Working));
    assert!(run.known(Report::Working));
    assert!(row::<bool>(&b, "hooked AND NOT by_itself", &session));
    assert_eq!(nameless.session().unwrap(), Some(session.clone()));
    assert_eq!(ids(&run.says(Report::Stopping).unwrap()), [id.as_str()]);
    assert_eq!(holder(&b, &id), Some(session));
}

/// An agent is at work here whose commands name no run, as those of a program without
/// hooks do. Claude Code under the same name is a helper that it started, or a window
/// that was open already: its own commands would have named the session. Whatever that
/// one does, the agent keeps what it has, and can go on for as long as before.
#[test]
fn a_session_without_a_name_that_holds_something_is_never_claude_codes() {
    for began_by_hand in [false, true] {
        for comes_in in ["with its start", "with a later hook", "with a command"] {
            let case = format!("began by hand: {began_by_hand}, it comes in {comes_in}");
            let b = Bench::quick();
            let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
            let worker = Run {
                name: None,
                ..Run::plain(&b, crew, &here, "")
            };
            let session = if began_by_hand {
                worker.signs_on(false, false).unwrap()
            } else {
                let on = SignOn {
                    program: "program".into(),
                    folder: here.clone(),
                    worktree: None,
                    external_id: None,
                    hooked: false,
                    wrapped: false,
                    take_over: false,
                };
                b.store.start_session_at(crew, on, &worker.spot()).unwrap()
            };
            let id = b.issue("One");
            worker.claims(&id);
            b.pass(10 * MINUTE);
            let helper = Run::plain(&b, crew, &here, "helper").of_claude();
            match comes_in {
                "with its start" => {
                    let (message, detail) = refusal(helper.says(START));
                    for part in [
                        "in this same place",
                        "by a command that didn't say which run it came from",
                        "It has TST-1, and was last heard from 10 minutes ago",
                        "it makes way by itself in 110 minutes.",
                        "end that shift, and claim again what you go on with",
                    ] {
                        assert!(message.contains(part), "{case}, {part}: {message}");
                    }
                    assert_eq!(detail["same_place"], true);
                    assert_eq!(
                        (&detail["no_run"], &detail["issues"]),
                        (&json!(true), &json!([id]))
                    );
                }
                "with a command" => drop(refusal(helper.session())),
                _ => {}
            }
            for report in [
                Report::Working,
                Report::Stopping,
                Report::Cleared,
                Report::Ended,
            ] {
                let said = helper.says(report).unwrap();
                assert_eq!(said, Reported::default(), "{case}: {report:?}");
            }
            let as_it_was = "external_id IS NULL AND NOT hooked AND run_ended_at IS NULL";
            assert!(row::<bool>(&b, as_it_was, &session), "{case}");
            // The agent goes on without a command for a while, as it may.
            b.pass(100 * MINUTE);
            assert_eq!(holder(&b, &id).as_ref(), Some(&session), "{case}");
            assert_eq!(worker.session().unwrap(), Some(session), "{case}");
        }
    }
}

/// Nothing can be lost there, and whoever began it may have been this program after all.
#[test]
fn claude_code_goes_on_with_a_session_without_a_name_that_holds_nothing() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let by_hand = Run {
        name: None,
        ..Run::plain(&b, crew, &here, "")
    };
    let session = by_hand.signs_on(false, false).unwrap();
    let run = Run::plain(&b, crew, &here, "run-1").of_claude();
    assert!(run.known(START));
    assert_eq!(run.session().unwrap().as_ref(), Some(&session));
    // And with what a run that has ended left behind, as every program does.
    let id = b.issue("One");
    run.claims(&id);
    assert!(run.known(Report::Ended));
    let next = run.named("run-2");
    assert_eq!(ids(&next.says(START).unwrap()), [id.as_str()]);
    assert_eq!(holder(&b, &id), Some(session));
}

/// The agent has ended and left an issue for its next run. A helper that it started and
/// that goes on, or a second window of the same program, was never at work on that. So
/// it takes nothing by going on, and what nobody works on ends by itself.
#[test]
fn whoever_goes_on_beside_a_run_that_has_ended_gets_nothing_of_it() {
    for (how, asked_for_a_handoff) in [
        (How::Named, false),
        (How::Named, true),
        (How::Nameless, false),
        (How::InTheBackground, false),
    ] {
        let case = format!("{how:?}, asked for a handoff: {asked_for_a_handoff}");
        let b = Bench::quick();
        let id = b.issue("One");
        let (program, _, second, session) = at_work(&b, how, &id);
        // It was refused when it started, and is used for something else.
        assert!(!second.says(START).is_ok_and(|said| said.known), "{case}");
        assert!(!second.known(Report::Working), "{case}");
        if asked_for_a_handoff {
            assert_eq!(ids(&program.says(Report::Stopping).unwrap()), [id.as_str()]);
        }
        b.pass(MINUTE);
        assert!(program.known(Report::Ended), "{case}");
        let ended = b.store.now();
        // Two days of its own work.
        for step in 0..(48 * 6) {
            b.pass(10 * MINUTE);
            for report in [Report::Working, Report::Stopping] {
                let said = second.says(report).unwrap();
                assert_eq!(said, Reported::default(), "{case}, {report:?}");
            }
            let still = b.store.now() <= ended + QUIET;
            assert_eq!(holder(&b, &id).is_some(), still, "{case}, step {step}");
        }
        assert!(!live(&b, &session), "{case}");
    }
}

/// A window that is closed and opened again a few seconds later goes on with what it had,
/// whatever a second window did meanwhile.
#[test]
fn a_run_that_comes_back_goes_on_although_a_second_window_is_open() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let first = Run::plain(&b, crew, &here, "window-1").of_claude();
    let second = first.named("window-2");
    let id = b.issue("One");
    assert!(first.known(START));
    first.claims(&id);
    let session = holder(&b, &id);
    refusal(second.says(START));
    assert!(first.known(Report::Ended));
    b.clock.advance(7000);
    assert!(!second.known(Report::Working));
    assert_eq!(ids(&first.says(START).unwrap()), [id.as_str()]);
    assert_eq!(first.session().unwrap(), session);
    assert!(first.known(Report::Working));
    refusal(second.session());
}

/// An agent that is heard right before it starts something never loses its place to it,
/// even if that is ended hard and never says so.
#[test]
fn a_word_before_a_helper_starts_keeps_the_place() {
    for how in [How::Named, How::Nameless, How::InTheBackground] {
        let b = Bench::quick();
        let id = b.issue("One");
        let (program, commands, helper, session) = at_work(&b, how, &id);
        files_change(&b, &session, 60);
        assert!(program.known(Report::Working));
        assert!(!helper.says(START).is_ok_and(|said| said.known), "{how:?}");
        assert!(!helper.known(Report::Working), "{how:?}");
        for _ in 0..24 {
            b.pass(10 * MINUTE);
            assert!(program.known(Report::Working), "{how:?}");
        }
        assert_eq!(holder(&b, &id).as_ref(), Some(&session), "{how:?}");
        assert_eq!(commands.session().unwrap(), Some(session), "{how:?}");
    }
}

#[test]
fn a_program_that_was_heard_from_keeps_its_place_in_a_wrapper() {
    for asleep in [false, true] {
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let (wrapper, _) = wrapped(&b, crew, &here);
        let program = wrapper.program("run-1");
        assert!(program.known(START));
        runs_for(&wrapper, 20);
        if asleep {
            // It couldn't say anything while the computer slept.
            b.sleep(8 * 60 * MINUTE);
            runs_for(&wrapper, 9);
        } else {
            assert!(program.known(Report::Working));
            runs_for(&wrapper, 29);
        }
        assert!(!wrapper.program("run-2").known(START), "asleep: {asleep}");
        assert!(program.known(Report::Working));
    }
}

#[test]
fn a_program_whose_start_went_unheard_counts_from_the_next_thing_it_does() {
    for (report, took_over) in [
        (Report::Working, false),
        (Report::Stopping, false),
        (Report::Working, true),
        (Report::Stopping, true),
    ] {
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let (wrapper, _) = wrapped(&b, crew, &here);
        let id = b.issue("One");
        let program = wrapper.program("run-1");
        // The other way to come to this: it was told to take over, and did.
        if took_over {
            assert!(wrapper.program("run-0").known(START));
            program.signs_on(false, true).unwrap();
        }
        program.claims(&id);
        let said = program.says(report).unwrap();
        assert!(said.known, "{report:?}");
        let asked = if report == Report::Stopping {
            vec![id.as_str()]
        } else {
            vec![]
        };
        assert_eq!(ids(&said), asked);
        let session = holder(&b, &id).unwrap();
        assert!(row::<bool>(&b, "hooked", &session));
        // So one that it starts now can't pass for it.
        let helper = wrapper.program("run-2");
        assert_eq!(helper.says(START).unwrap(), Reported::default());
        refusal(helper.session());
        assert_eq!(program.session().unwrap(), Some(session.clone()));
        // Once the wrapper speaks, this is again a program in it that ends, and not all
        // of it.
        assert!(wrapper.known(Report::Running));
        assert!(program.known(Report::Ended));
        assert!(row::<bool>(&b, "external_id = 'wrapper-1'", &session));
    }
}

/// The agent signed on by hand, as when the server was closed while its program started.
/// What its hooks say later shows that they can be heard, so the shorter limit is enough.
#[test]
fn a_plain_run_whose_start_went_unheard_is_known_to_have_hooks_later() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    let session = run.signs_on(false, false).unwrap();
    let limit = |b: &Bench| row::<Ms>(b, "expires_at - last_heard", &session);
    assert_eq!(limit(&b), QUIET_UNSEEN);
    assert!(run.known(Report::Working));
    assert!(row::<bool>(&b, "hooked", &session));
    assert_eq!(limit(&b), QUIET);
}

/// The number of the newest line of the history.
fn newest(b: &Bench) -> i64 {
    count(b, "SELECT coalesce(max(id), 0) FROM events")
}

/// The lines of the history after this one, the oldest first: by whom, of which kind, and
/// what each says is there since.
fn said_since(b: &Bench, event: i64) -> Vec<(String, String, String)> {
    let mut lines = b.store.history(None, None, 100).unwrap();
    lines.retain(|line| line.event > event);
    lines.reverse();
    let line = |line: nonlinear_core::HistoryLine| {
        let after = line.after.unwrap_or_default();
        (line.by, line.what, after)
    };
    lines.into_iter().map(line).collect()
}

/// A command can make a run known before any of its hooks is heard: it began the session
/// by naming its run, or the agent signed on by hand. The first hook then changes what
/// is known about the session. Its hooks can be heard, which gives it the shorter limit,
/// and it isn't there by itself any more, so it is on shift until they say that it has
/// ended. That is in the history once, as what the agent's program said, and whoever
/// listens hears of it once. Every hook after it is only a sign of life.
#[test]
fn the_first_hook_of_a_run_that_a_command_made_known_is_in_the_history_once() {
    for (began_by_itself, stops_first) in [(true, false), (false, false), (true, true)] {
        let case = format!("by itself: {began_by_itself}, a stop first: {stops_first}");
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let run = Run::plain(&b, crew, &here, "run-1");
        let by_a_command = SignOn {
            program: "program".into(),
            folder: here.clone(),
            worktree: None,
            external_id: run.name.clone(),
            hooked: false,
            wrapped: false,
            take_over: false,
        };
        let session = match began_by_itself {
            true => b.store.start_session_at(crew, by_a_command, &run.spot()),
            false => run.signs_on(false, false),
        };
        let session = session.unwrap();
        let marks = |b: &Bench| -> (bool, bool) {
            (row(b, "hooked", &session), row(b, "by_itself", &session))
        };
        assert_eq!(marks(&b), (false, began_by_itself), "{case}");
        // A stop asks for a handoff if something is claimed, which is saved in another way.
        let id = b.issue("One");
        if stops_first {
            run.claims(&id);
        }
        let told = Arc::new(Mutex::new(Vec::new()));
        let list = Arc::clone(&told);
        b.store
            .when_changed(Box::new(move |at| list.lock().unwrap().push(at)));
        let take = || std::mem::take(&mut *told.lock().unwrap());
        let before = newest(&b);
        let first = match stops_first {
            true => Report::Stopping,
            false => Report::Working,
        };
        assert!(run.known(first), "{case}");
        assert_eq!(marks(&b), (true, false), "{case}");
        let place = format!(
            "{} in {}",
            row::<String>(&b, "program", &session),
            row::<String>(&b, "folder", &session)
        );
        let goes_on = ("agent-a".to_owned(), "session.continue".to_owned(), place);
        let asked = (
            "agent-a".into(),
            "claim.ask_handoff".into(),
            "agent-a".into(),
        );
        match stops_first {
            true => assert_eq!(said_since(&b, before), [goes_on, asked], "{case}"),
            false => assert_eq!(said_since(&b, before), [goes_on], "{case}"),
        }
        assert_eq!(take(), [newest(&b)], "{case}");
        let changes = b.store.changes_since(before).unwrap();
        assert_eq!(changes.parts, [Part::Crew], "{case}");
        // What comes after it changes nothing that is known.
        let after = newest(&b);
        for report in [Report::Working, Report::Stopping, Report::Working] {
            b.pass(MINUTE);
            assert!(run.known(report), "{case}");
        }
        assert_eq!((newest(&b), take()), (after, Vec::new()), "{case}");
    }
}

/// A program can do several things at once, and then several of its hooks come at the
/// same time. One of them is the first. The others are signs of life, and none of them
/// fails because the first one was quicker.
#[test]
fn of_several_hooks_at_once_one_is_the_first() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    run.signs_on(false, false).unwrap();
    let before = newest(&b);
    let together = Barrier::new(8);
    let known: Vec<bool> = thread::scope(|scope| {
        let hooks: Vec<_> = (0..8)
            .map(|_| {
                scope.spawn(|| {
                    together.wait();
                    run.says(Report::Working).map(|said| said.known)
                })
            })
            .collect();
        let said = hooks.into_iter().map(|hook| hook.join().unwrap());
        said.collect::<Result<_, _>>().unwrap()
    });
    assert_eq!(known, [true; 8]);
    let kinds: Vec<_> = said_since(&b, before)
        .into_iter()
        .map(|(_, kind, _)| kind)
        .collect();
    assert_eq!(kinds, ["session.continue"]);
}

/// Where a first hook shows more than that, the history has a line for it already: which
/// run a session is that a command without a name began, or which program is at work in
/// what `non run` started. So it gets no second one for what it shows about hooks.
#[test]
fn a_first_hook_that_shows_which_run_it_is_has_one_line_in_the_history() {
    for inside_a_wrapper in [false, true] {
        let case = format!("inside a wrapper: {inside_a_wrapper}");
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let wrapper = Run::plain(&b, crew, &here, "wrapper-1");
        let (session, run) = if inside_a_wrapper {
            (wrapper.wraps().unwrap(), wrapper.program("run-1"))
        } else {
            let run = Run::plain(&b, crew, &here, "run-1");
            let nameless = Run {
                name: None,
                ..run.clone()
            };
            let on = SignOn {
                program: "program".into(),
                folder: here.clone(),
                worktree: None,
                external_id: None,
                hooked: false,
                wrapped: false,
                take_over: false,
            };
            let session = b.store.start_session_at(crew, on, &nameless.spot());
            (session.unwrap(), run)
        };
        assert!(!row::<bool>(&b, "hooked", &session), "{case}");
        let kinds = |b: &Bench, since: i64| -> Vec<String> {
            let said = said_since(b, since);
            said.into_iter().map(|(_, kind, _)| kind).collect()
        };
        let before = newest(&b);
        assert!(run.known(Report::Working), "{case}");
        assert!(
            row::<bool>(&b, "hooked AND NOT by_itself", &session),
            "{case}"
        );
        assert_eq!(kinds(&b, before), ["session.run"], "{case}");
        let after = newest(&b);
        b.pass(MINUTE);
        assert!(run.known(Report::Working), "{case}");
        assert_eq!(newest(&b), after, "{case}");
    }
}

#[test]
fn a_program_that_has_ended_says_nothing_more() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let (wrapper, _) = wrapped(&b, crew, &here);
    let (program, next) = (wrapper.program("run-1"), wrapper.program("run-2"));
    assert!(program.known(START));
    assert!(program.known(Report::Ended));
    // A hook that was held up on its way. The next program in the script isn't one that
    // this one has started.
    for report in [Report::Working, Report::Stopping] {
        assert!(!program.known(report), "{report:?}");
    }
    assert!(next.known(START));
    // Unless it is started again.
    assert!(next.known(Report::Ended));
    assert!(program.known(START));
    assert!(program.known(Report::Working));
}

#[test]
fn a_program_that_outlives_its_wrapper_keeps_its_claims() {
    // With a command of its agent in between or without, and also if the server was closed
    // until the program had started, and all it ever heard of the wrapper is its end.
    for (says_something, signs_on, delay) in [
        (true, true, -1),
        (false, true, -60 * MINUTE),
        (false, false, 1500),
    ] {
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let wrapper = Run::plain(&b, crew, &here, "wrapper-1");
        let accounts = b.store.accounts().unwrap();
        let original = accounts[0].which();
        b.store.move_crew(&owner_ctx(), &[crew], original).unwrap();
        if signs_on {
            wrapper.wraps().unwrap();
        }
        let id = b.issue("One");
        let program = wrapper.program("run-1");
        assert!(program.known(START));
        let session = program.session().unwrap().unwrap();
        program.claims(&id);
        b.store
            .move_crew(&owner_ctx(), &[crew], accounts[1].which())
            .unwrap();
        assert!(wrapper.known(Report::Ended));
        // One that was under way when everything ended shows nothing.
        b.clock.advance(delay);
        assert!(!program.known(Report::Working));
        b.pass(6000);
        if delay > 0 {
            b.clock.advance(-60 * MINUTE);
        }
        // It goes on, so nobody takes its place just by working here.
        let other = Run::plain(&b, crew, &here, "run-2");
        assert!(!other.known(Report::Working));
        if says_something {
            assert_eq!(program.session().unwrap().as_ref(), Some(&session));
        }
        assert!(program.known(Report::Working));
        for _ in 0..QUIET / MINUTE + 10 {
            b.pass(MINUTE);
            assert!(program.known(Report::Working));
        }
        assert_eq!(holder(&b, &id).as_ref(), Some(&session));
        assert_eq!(b.store.at_work_on().unwrap()[0].0, original);
        assert!(row::<bool>(
            &b,
            "hooked AND NOT wrapped AND run_ended_at IS NULL",
            &session
        ));
        // It is asked for a handoff too, and nobody else gets in.
        assert_eq!(ids(&program.says(Report::Stopping).unwrap()), [id.as_str()]);
        refusal(Run::plain(&b, crew, &here, "run-2").says(START));
        // Nobody is left who could say more than that it has ended.
        assert!(program.known(Report::Ended));
        let next = Run::plain(&b, crew, &here, "run-2");
        assert_eq!(ids(&next.says(START).unwrap()), [id.as_str()]);
    }
}

#[test]
fn a_program_that_outlives_its_wrapper_gives_way_to_whoever_goes_on_there() {
    for goes_on in [
        "a start",
        "a wrapper",
        "a command",
        "a command without a name",
    ] {
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let (wrapper, session) = wrapped(&b, crew, &here);
        let id = b.issue("One");
        let program = wrapper.program("run-1");
        assert!(program.known(START));
        program.claims(&id);
        assert!(wrapper.known(Report::Ended));
        let next = Run::plain(&b, crew, &here, "run-2");
        match goes_on {
            "a start" => assert!(next.known(START)),
            "a wrapper" => assert_eq!(next.wraps().unwrap(), session),
            "a command" => assert_eq!(next.session().unwrap().as_ref(), Some(&session)),
            _ => {
                let nameless = Run { name: None, ..next };
                assert_eq!(nameless.session().unwrap().as_ref(), Some(&session));
            }
        }
        b.pass(MINUTE);
        for report in [Report::Working, Report::Stopping, Report::Ended] {
            assert!(!program.known(report), "{goes_on}: {report:?}");
        }
        assert_eq!(row::<Option<String>>(&b, "program_run", &session), None);
        assert_eq!(holder(&b, &id), Some(session), "{goes_on}");
    }
}

#[test]
fn a_program_that_starts_after_its_wrapper_has_ended_is_a_run_of_its_own() {
    // As when the wrapper only started a terminal in the background.
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let (wrapper, _) = wrapped(&b, crew, &here);
    assert!(wrapper.known(Report::Ended));
    let program = wrapper.program("run-1");
    assert!(program.known(START));
    let id = b.issue("One");
    program.claims(&id);
    assert!(program.known(Report::Working));
    // Nobody will say that the wrapper ends, so its end is the end of all.
    assert!(program.known(Report::Ended));
    let next = Run::plain(&b, crew, &here, "run-2");
    assert_eq!(ids(&next.says(START).unwrap()), [id.as_str()]);
}

#[test]
fn clearing_keeps_the_session_and_its_claims() {
    for in_a_wrapper in [false, true] {
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let run = if in_a_wrapper {
            wrapped(&b, crew, &here).0.program("run-1")
        } else {
            Run::plain(&b, crew, &here, "run-1")
        };
        let id = b.issue("One");
        assert!(run.known(START));
        run.claims(&id);
        let session = holder(&b, &id);
        assert!(run.known(Report::Cleared));
        let next = run.named("run-2");
        // Another run isn't let in meanwhile.
        if !in_a_wrapper {
            refusal(next.says(START));
        }
        b.clock.advance(200);
        let started = next.says(CLEAR_START).unwrap();
        assert_eq!(ids(&started), [id.as_str()]);
        assert_eq!(holder(&b, &id), session);
        assert_eq!(next.session().unwrap(), session);
        assert!(next.known(Report::Working));
        // The old name is nobody's now, and the mark is used up.
        assert!(!run.known(Report::Working));
        let third = run.named("run-3").says(CLEAR_START);
        if in_a_wrapper {
            assert_eq!(third.unwrap(), Reported::default());
        } else {
            refusal(third);
        }
    }
}

/// It claimed in one place and went on in another, a worktree that it made for the work.
/// Its hooks say where it is, and there it clears its conversation.
#[test]
fn clearing_in_another_place_keeps_the_session_and_its_claims() {
    for goes_on_in in ["the place where it cleared", "the place of its session"] {
        let b = Bench::quick();
        let crew = agent(&b, "agent-a");
        let (here, there) = (folder(&b, "here"), folder(&b, "there"));
        let run = Run::plain(&b, crew, &here, "run-1");
        let id = b.issue("One");
        assert!(run.known(START));
        run.claims(&id);
        let session = holder(&b, &id);
        let moved = Run {
            folder: there.clone(),
            ..run.clone()
        };
        assert!(moved.known(Report::Working));
        assert!(moved.known(Report::Cleared));
        b.clock.advance(200);
        let next = match goes_on_in {
            "the place where it cleared" => moved.named("run-2"),
            _ => run.named("run-2"),
        };
        let started = next.says(CLEAR_START).unwrap();
        assert_eq!(ids(&started), [id.as_str()], "{goes_on_in}");
        assert_eq!(next.session().unwrap(), session, "{goes_on_in}");
        // From then on it works there, and keeps what it has.
        let next = moved.named("run-2");
        for _ in 0..24 {
            b.pass(10 * MINUTE);
            assert!(next.known(Report::Working), "{goes_on_in}");
        }
        assert_eq!(holder(&b, &id), session, "{goes_on_in}");
        assert_eq!(next.session().unwrap(), session, "{goes_on_in}");
    }
    // Somebody in a third place is another run.
    let b = Bench::quick();
    let crew = agent(&b, "agent-a");
    let run = Run::plain(&b, crew, &folder(&b, "here"), "run-1");
    assert!(run.known(START));
    let moved = Run {
        folder: folder(&b, "there"),
        ..run.clone()
    };
    assert!(moved.known(Report::Cleared));
    let third = Run {
        folder: folder(&b, "a third"),
        ..run.named("run-2")
    };
    refusal(third.says(CLEAR_START));
    assert!(moved.named("run-3").known(CLEAR_START));
}

#[test]
fn a_clear_that_nobody_announced_is_a_plain_start() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    // Nobody is there: it signs on like any other.
    assert!(run.known(CLEAR_START));
    refusal(run.named("run-2").says(CLEAR_START));
    // The mark is for this place only, and not for long.
    assert!(run.known(Report::Cleared));
    let elsewhere = Run {
        folder: folder(&b, "there"),
        ..run.named("run-2")
    };
    refusal(elsewhere.says(CLEAR_START));
    b.pass(2 * MINUTE + 1);
    refusal(run.named("run-2").says(CLEAR_START));
    b.clock.advance(-60 * MINUTE);
    refusal(run.named("run-2").says(CLEAR_START));
    // The run that was cleared comes back under its own name.
    assert!(run.known(START));
    assert!(run.known(Report::Cleared));
    b.clock.advance(-1);
    assert!(run.named("run-3").known(CLEAR_START));
}

#[test]
fn a_run_that_ends_leaves_its_claims_to_the_next_one_here() {
    for in_a_wrapper in [false, true] {
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let first = Run::plain(&b, crew, &here, "run-1");
        if in_a_wrapper {
            first.wraps().unwrap();
        }
        assert!(first.known(if in_a_wrapper { Report::Running } else { START }));
        let id = b.issue("One");
        first.claims(&id);
        let session = holder(&b, &id).unwrap();
        b.pass(10 * MINUTE);
        assert!(first.known(Report::Ended));
        assert!(!first.known(Report::Ended));
        let over = "run_ended_at IS NOT NULL AND external_id IS NULL AND by_itself
                    AND NOT (hooked OR wrapped OR watched)";
        assert!(row::<bool>(&b, over, &session));
        // From elsewhere nobody is told that it is still at work.
        let elsewhere = Run {
            folder: folder(&b, "there"),
            ..first.named("run-9")
        };
        let (message, detail) = refusal(elsewhere.says(START));
        assert!(message.contains("isn't at work any more"), "{message}");
        assert!(message.contains("free in 30 minutes"), "{message}");
        assert_eq!(detail["same_place"], false);
        // Its claim lasts as long as it would have without another word.
        b.pass(QUIET - MINUTE);
        assert_eq!(holder(&b, &id).as_ref(), Some(&session));
        let next = Run::plain(&b, crew, &here, "run-2");
        assert_eq!(ids(&next.says(START).unwrap()), [id.as_str()]);
        assert_eq!(holder(&b, &id).as_ref(), Some(&session));
        // From here on it is this one's, and no longer ends with its last claim.
        let again = "hooked AND NOT wrapped AND NOT by_itself AND run_ended_at IS NULL";
        assert!(row::<bool>(&b, again, &session));
        assert!(next.known(Report::Ended));
        b.pass(QUIET + MINUTE);
        assert_eq!(holder(&b, &id), None);
        assert!(!live(&b, &session));
    }
}

#[test]
fn an_end_without_claims_leaves_nobody_on_shift() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    assert!(run.known(START));
    let session = run.session().unwrap().unwrap();
    assert!(run.known(Report::Ended));
    assert!(!live(&b, &session));
    // So it can start anywhere else at once.
    assert!(Run::plain(&b, crew, &folder(&b, "there"), "run-2").known(START));
}

#[test]
fn what_was_known_of_an_ended_run_isnt_held_against_the_next_one() {
    // That one had hooks. The next one has none, so nobody hears from it while it is
    // busy, and it gets the longer limit.
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    let id = b.issue("One");
    assert!(run.known(START));
    run.claims(&id);
    assert!(run.known(Report::Ended));
    let session = holder(&b, &id).unwrap();
    let is_over = || row::<bool>(&b, "run_ended_at IS NOT NULL", &session);
    assert!(is_over());
    // Whoever goes on there without signing on works there, with a name or without.
    let nameless = Run {
        name: None,
        ..run.clone()
    };
    assert_eq!(nameless.session().unwrap().as_ref(), Some(&session));
    assert!(!is_over());
    let next = run.named("run-2");
    assert_eq!(next.session().unwrap().as_ref(), Some(&session));
    assert_eq!(row::<String>(&b, "external_id", &session), "run-2");
    b.store.heard(&session, Sign::Command).unwrap();
    b.pass(QUIET_UNSEEN - MINUTE);
    assert_eq!(holder(&b, &id), Some(session));
}

#[test]
fn switching_to_another_conversation_keeps_the_claims() {
    for in_a_wrapper in [false, true] {
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let run = if in_a_wrapper {
            wrapped(&b, crew, &here).0.program("run-1")
        } else {
            Run::plain(&b, crew, &here, "run-1")
        };
        let id = b.issue("One");
        assert!(run.known(START));
        run.claims(&id);
        let session = holder(&b, &id);
        assert!(run.known(Report::Ended));
        let other = run.named("run-0");
        assert_eq!(ids(&other.says(START).unwrap()), [id.as_str()]);
        assert_eq!(other.session().unwrap(), session);
        assert_eq!(holder(&b, &id), session);
    }
}

#[test]
fn after_a_crash_another_run_is_told_what_stands_there() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let (run, next) = (
        Run::plain(&b, crew, &here, "run-1"),
        Run::plain(&b, crew, &here, "run-2"),
    );
    let id = b.issue("One");
    assert!(run.known(START));
    run.claims(&id);
    b.pass(4 * MINUTE + 1);
    let (message, detail) = refusal(next.says(START));
    for part in [
        "in this same place",
        "last heard from 4 minutes ago",
        "it makes way by itself in 26 minutes.",
        "take over",
    ] {
        assert!(message.contains(part), "{part}: {message}");
    }
    assert_eq!(detail["same_place"], true);
    assert_eq!(detail["started_this"], false);
    // That was no sign of life for the one that crashed.
    b.pass(26 * MINUTE);
    assert_eq!(holder(&b, &id), None);
    assert!(next.says(START).unwrap().issues.is_empty());
    assert!(!run.known(Report::Working));
    refusal(run.says(START));
}

#[test]
fn two_programs_in_one_folder_never_share() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let (a, other) = (agent(&b, "agent-a"), agent(&b, "agent-b"));
    let first = Run::plain(&b, a, &here, "run-1");
    let id = b.issue("One");
    assert!(first.known(START));
    first.claims(&id);
    // One name: the second is refused, also a copy of the first conversation, and
    // nothing it says changes that.
    let second = first.named("run-2");
    refusal(second.says(START));
    refusal(second.session());
    assert_eq!(second.says(Report::Ended).unwrap(), Reported::default());
    // Two names: each has its own.
    let third = Run::plain(&b, other, &here, "run-3");
    assert!(third.says(START).unwrap().issues.is_empty());
    assert!(third.known(Report::Ended));
    assert_eq!(holder(&b, &id), first.session().unwrap());
}

#[test]
fn taking_over_without_a_name_ends_a_named_run_in_the_same_place() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    let id = b.issue("One");
    assert!(run.known(START));
    run.claims(&id);
    let old = holder(&b, &id).unwrap();
    // The run itself has nobody to take over from.
    assert_eq!(run.signs_on(false, true).unwrap(), old);
    let by_hand = Run {
        name: None,
        ..run.clone()
    };
    // Without taking over it goes on, as before.
    assert_eq!(by_hand.signs_on(false, false).unwrap(), old);
    let new = by_hand.signs_on(false, true).unwrap();
    assert_ne!(new, old);
    assert!(!live(&b, &old));
    assert_eq!(holder(&b, &id), None);
    // It has no name yet, so the next run that says one takes it.
    assert!(run.named("run-2").known(START));
    assert_eq!(run.named("run-2").session().unwrap(), Some(new));
}

/// A program whose commands name no run crashes and is started again at once. It is
/// refused, and takes over as it is told. Its hooks name the run, and nothing else says
/// that they belong here. So they count in what its command took over, and what it
/// starts afterwards doesn't get its place.
#[test]
fn hooks_count_in_what_a_command_without_a_name_took_over() {
    let b = Bench::quick();
    let id = b.issue("One");
    let (program, commands, helper, old) = at_work(&b, How::Nameless, &id);
    b.pass(10 * MINUTE);
    let again = program.named("run-2");
    refusal(again.says(START));
    let new = commands.signs_on(false, true).unwrap();
    assert_ne!(new, old);
    commands.claims(&id);
    // Claude Code's own command would have named the run.
    assert!(!again.of_claude().known(Report::Working));
    assert!(again.known(Report::Working));
    b.pass(5 * MINUTE);
    assert!(!helper.says(START).is_ok_and(|said| said.known));
    for _ in 0..24 {
        b.pass(10 * MINUTE);
        assert!(again.known(Report::Working));
    }
    assert_eq!(holder(&b, &id).as_ref(), Some(&new));
    assert_eq!(commands.session().unwrap(), Some(new));
}

/// The mark is for the hooks of whoever took over, and it goes once a run has taken the
/// session on: with a hook, with a start, or with a command that names its run, as those
/// of Claude Code do. When that run has ended and somebody signs on here by hand, a hook
/// of a run that nobody knows takes nothing, as with anybody else who signs on by hand.
#[test]
fn the_mark_of_a_take_over_goes_with_the_first_run() {
    for way in ["a hook", "a start", "a command"] {
        let b = Bench::quick();
        let id = b.issue("One");
        let (program, commands, _, _) = at_work(&b, How::Nameless, &id);
        b.pass(10 * MINUTE);
        let new = commands.signs_on(false, true).unwrap();
        let again = program.named("run-2");
        let again = match way {
            // Its first hook comes only when it ends. A session without a name is open to
            // it as long as that holds nothing.
            "a command" => {
                let again = again.of_claude();
                assert_eq!(again.session().unwrap().as_ref(), Some(&new), "{way}");
                again.claims(&id);
                again
            }
            _ => {
                commands.claims(&id);
                let first = if way == "a start" {
                    START
                } else {
                    Report::Working
                };
                assert!(again.known(first), "{way}");
                again
            }
        };
        b.pass(MINUTE);
        assert!(again.known(Report::Ended), "{way}");
        b.pass(MINUTE);
        assert_eq!(commands.signs_on(false, false).unwrap(), new, "{way}");
        let ghost = program.named("ghost");
        for report in [Report::Working, Report::Stopping] {
            let said = ghost.says(report).unwrap();
            assert_eq!(said, Reported::default(), "{way}, {report:?}");
        }
        assert_eq!(commands.session().unwrap().as_ref(), Some(&new), "{way}");
        assert_eq!(holder(&b, &id), Some(new), "{way}");
    }
}

/// Whose hook the first one is, nothing says. If another run of such a program is at work
/// in the same place, a second window or something that was started there before, its
/// hook can come first. Then that one has the session. The agent that took over is not
/// heard through its own hooks, only through what it types, and the other one's hooks
/// keep its claim whatever that one works on. This is a known limit.
#[test]
fn the_first_hook_after_a_take_over_has_the_session_whoever_sent_it() {
    let b = Bench::quick();
    let id = b.issue("One");
    let (program, commands, _, _) = at_work(&b, How::Nameless, &id);
    b.pass(10 * MINUTE);
    let new = commands.signs_on(false, true).unwrap();
    commands.claims(&id);
    let (agent, window) = (program.named("run-2"), program.named("window"));
    assert!(window.known(Report::Working));
    for _ in 0..12 {
        assert!(!agent.known(Report::Working));
        b.pass(10 * MINUTE);
        assert!(window.known(Report::Working));
    }
    assert_eq!(holder(&b, &id).as_ref(), Some(&new));
    assert_eq!(commands.session().unwrap().as_ref(), Some(&new));
    // When the window ends, the agent has as long as after any run that is over.
    assert!(window.known(Report::Ended));
    assert!(!agent.known(Report::Working));
    b.pass(QUIET);
    assert_eq!(holder(&b, &id), Some(new));
    b.pass(MINUTE);
    assert_eq!(holder(&b, &id), None);
}

// ---- What the owner changes ----

/// A status of the first team that is of this kind.
fn status(b: &Bench, kind: &str) -> i64 {
    let sql = "SELECT id FROM statuses WHERE kind = ?1 ORDER BY team_id, position LIMIT 1";
    b.store
        .read(|c| Ok(c.query_row(sql, [kind], |r| r.get(0))?))
        .unwrap()
}

fn edit(b: &Bench, what: What, field: Field, from: Value, to: Value) {
    let changes = vec![Change { field, from, to }];
    let edits = [Edit { what, changes }];
    b.store.edit(&owner_ctx(), &edits).unwrap();
}

/// Who has an issue, as its card says it.
fn had(b: &Bench, id: &str) -> Option<Had> {
    let claim = b.store.view_issue(id).unwrap().claim?;
    Some(Had {
        crew: claim.crew,
        since: claim.since,
    })
}

/// Takes an issue from the crew member that has it.
type TakesAway = fn(&Bench, i64, &str);

/// How the owner does that: dragged to where it is finished, given a status in which
/// nobody works on it, or moved to a team where that one doesn't work.
fn taken_away() -> [(&'static str, TakesAway); 3] {
    [
        ("dragged to where it is finished", |b, _, id| {
            let (from, to) = (status(b, "progress"), status(b, "done"));
            let had = had(b, id);
            let placed = b
                .store
                .place(&owner_ctx(), id, from, to, None, had.as_ref());
            placed.unwrap();
        }),
        ("given another status", |b, _, id| {
            let (from, to) = (status(b, "progress"), status(b, "todo"));
            let from = json!({ "status": from, "had": had(b, id) });
            edit(b, What::Issue(id.into()), Field::Status, from, to.into());
        }),
        ("moved to another team", |b, crew, id| {
            edit(b, What::Crew(crew), Field::Teams, json!([]), json!(["TST"]));
            let moved = b.store.move_to_team(
                &owner_ctx(),
                &[id.into()],
                "OTH",
                &b.shown_all(&[id.into()]),
            );
            moved.unwrap();
        }),
    ]
}

/// A bench with a second team.
fn two_teams() -> Bench {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    b
}

/// How many issues anybody has.
fn held(b: &Bench) -> i64 {
    count(b, "SELECT count(*) FROM claims WHERE ended_at IS NULL")
}

/// All that is noted about a session.
fn all_of(b: &Bench, session: &str) -> Vec<rusqlite::types::Value> {
    b.store
        .read(|c| {
            let mut statement = c.prepare("SELECT * FROM sessions WHERE id = ?1")?;
            let columns = statement.column_count();
            let all = |r: &rusqlite::Row| (0..columns).map(|at| r.get(at)).collect();
            Ok(statement.query_row([session], all)?)
        })
        .unwrap()
}

/// A run has ended and left an issue for the next one here. Once the owner has taken
/// that issue, nothing is left to go on with, and the agent isn't on shift any more.
#[test]
fn what_the_owner_takes_from_a_run_that_has_ended_leaves_nobody_on_shift() {
    for (how, takes_away) in taken_away() {
        let b = two_teams();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let run = Run::plain(&b, crew, &here, "run-1");
        assert!(run.known(START));
        let id = b.issue("One");
        run.claims(&id);
        let session = holder(&b, &id).unwrap();
        assert!(run.known(Report::Ended));
        assert!(live(&b, &session), "{how}");
        takes_away(&b, crew, &id);
        assert_eq!(held(&b), 0, "{how}");
        assert!(!live(&b, &session), "{how}");
        // So it can start anywhere else at once, and is told of nothing.
        let next = Run::plain(&b, crew, &folder(&b, "there"), "run-2");
        let said = next.says(START).unwrap();
        assert!(said.known && said.issues.is_empty(), "{how}");
    }
}

/// A run that goes on is still there when the owner has taken what it had. It is asked
/// for no handoff then, and its end leaves nobody on shift.
#[test]
fn a_run_that_goes_on_stays_when_the_owner_takes_its_issue() {
    for (how, takes_away) in taken_away() {
        let b = two_teams();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let run = Run::plain(&b, crew, &here, "run-1");
        assert!(run.known(START));
        let id = b.issue("One");
        run.claims(&id);
        let session = holder(&b, &id).unwrap();
        b.pass(MINUTE);
        takes_away(&b, crew, &id);
        assert_eq!(held(&b), 0, "{how}");
        assert!(live(&b, &session), "{how}");
        assert_eq!(run.session().unwrap().as_ref(), Some(&session), "{how}");
        let said = run.says(Report::Stopping).unwrap();
        assert!(said.known && said.issues.is_empty(), "{how}");
        assert!(run.known(Report::Ended), "{how}");
        assert!(!live(&b, &session), "{how}");
    }
}

/// An agent lost its place to a helper and waits to get it back. What the owner takes
/// meanwhile is gone for both. The session was only there for the issue once the helper
/// has ended, so it ends with it, and the agent begins anew with its next command.
#[test]
fn an_agent_that_waits_for_its_place_gets_nothing_that_the_owner_took() {
    for (how, takes_away) in taken_away() {
        for helper_has_ended in [false, true] {
            let case = format!("{how}, the helper has ended: {helper_has_ended}");
            let b = two_teams();
            let id = b.issue("One");
            let (program, commands, helper, session) = at_work(&b, How::Named, &id);
            files_change(&b, &session, 30);
            assert_eq!(ids(&helper.says(START).unwrap()), [id.as_str()], "{case}");
            b.pass(MINUTE);
            if helper_has_ended {
                assert!(helper.known(Report::Ended), "{case}");
            }
            assert!(row::<bool>(&b, "run_before = 'run-1'", &session), "{case}");
            takes_away(&b, program.crew, &id);
            assert_eq!(held(&b), 0, "{case}");
            assert_eq!(live(&b, &session), !helper_has_ended, "{case}");
            if !helper_has_ended {
                assert!(helper.known(Report::Ended), "{case}");
                assert!(!live(&b, &session), "{case}");
            }
            b.pass(MINUTE);
            assert!(!program.known(Report::Working), "{case}");
            assert_eq!(commands.session().unwrap(), None, "{case}");
            // Nobody is on shift under its name, here or anywhere else.
            let elsewhere = Run::plain(&b, program.crew, &folder(&b, "there"), "run-9");
            assert!(elsewhere.known(START), "{case}");
        }
    }
}

/// A session without a name that held something is closed to Claude Code. Once the owner
/// has taken what it held, it holds nothing, and the rule for those applies: nothing can
/// be lost there. One that began by itself has ended with its last claim, and one that
/// was begun by hand is still there and is the run's from then on. The agent's own next
/// command goes to the same session, as a command without a name does in any run.
#[test]
fn a_session_without_a_name_is_open_to_claude_code_once_the_owner_took_what_it_held() {
    for (how, takes_away) in taken_away() {
        for began_by_hand in [false, true] {
            let case = format!("{how}, began by hand: {began_by_hand}");
            let b = two_teams();
            let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
            let worker = Run {
                name: None,
                ..Run::plain(&b, crew, &here, "")
            };
            let session = if began_by_hand {
                worker.signs_on(false, false).unwrap()
            } else {
                let on = SignOn {
                    program: "program".into(),
                    folder: here.clone(),
                    worktree: None,
                    external_id: None,
                    hooked: false,
                    wrapped: false,
                    take_over: false,
                };
                b.store.start_session_at(crew, on, &worker.spot()).unwrap()
            };
            let id = b.issue("One");
            worker.claims(&id);
            b.pass(10 * MINUTE);
            let helper = Run::plain(&b, crew, &here, "helper").of_claude();
            refusal(helper.says(START));
            takes_away(&b, crew, &id);
            assert_eq!(held(&b), 0, "{case}");
            assert_eq!(live(&b, &session), began_by_hand, "{case}");
            let said = helper.says(START).unwrap();
            assert!(said.known && said.issues.is_empty(), "{case}");
            let its = helper.session().unwrap().unwrap();
            assert_eq!(its == session, began_by_hand, "{case}");
            assert_eq!(worker.session().unwrap(), Some(its), "{case}");
        }
    }
}

/// An issue that goes to a team where its agent works too is the same work under another
/// ID. Nothing that is noted about the session changes with it. So an agent that waits
/// for its place gets it back, and whatever a run is told names the issue as it is called
/// now.
#[test]
fn an_issue_that_goes_to_another_team_changes_nothing_about_its_run() {
    for how in [How::Named, How::Nameless, How::InTheBackground] {
        let case = format!("{how:?}");
        let b = two_teams();
        let id = b.issue("One");
        let (program, commands, helper, session) = at_work(&b, how, &id);
        files_change(&b, &session, 30);
        assert!(helper.known(START), "{case}");
        b.pass(MINUTE);
        assert!(helper.known(Report::Ended), "{case}");
        assert!(
            row::<bool>(&b, "run_before IS NOT NULL", &session),
            "{case}"
        );
        let before = all_of(&b, &session);
        let moved = b
            .store
            .move_to_team(
                &owner_ctx(),
                std::slice::from_ref(&id),
                "OTH",
                &b.shown_all(std::slice::from_ref(&id)),
            )
            .unwrap();
        assert_eq!(moved.issues.len(), 1, "{case}");
        assert_eq!(all_of(&b, &session), before, "{case}");
        assert_eq!(held(&b), 1, "{case}");
        b.pass(MINUTE);
        assert!(program.known(Report::Working), "{case}");
        assert_eq!(commands.session().unwrap().as_ref(), Some(&session));
        assert_eq!(ids(&program.says(Report::Stopping).unwrap()), ["OTH-1"]);
        b.pass(MINUTE);
        assert!(program.known(Report::Ended), "{case}");
        let next = program.named("run-2");
        assert_eq!(ids(&next.says(START).unwrap()), ["OTH-1"], "{case}");
        assert_eq!(next.session().unwrap(), Some(session), "{case}");
    }
}

/// Nor does it change what is noted only for a while: that a conversation was cleared a
/// moment ago, and that a session was taken over by hand.
#[test]
fn an_issue_that_goes_to_another_team_leaves_the_marks_of_its_session() {
    // Cleared, and the conversation goes on under another name.
    let b = two_teams();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    assert!(run.known(START));
    let id = b.issue("One");
    run.claims(&id);
    let session = holder(&b, &id).unwrap();
    assert!(run.known(Report::Cleared));
    let before = all_of(&b, &session);
    assert!(row::<bool>(&b, "cleared_in IS NOT NULL", &session));
    b.store
        .move_to_team(
            &owner_ctx(),
            std::slice::from_ref(&id),
            "OTH",
            &b.shown_all(std::slice::from_ref(&id)),
        )
        .unwrap();
    assert_eq!(all_of(&b, &session), before);
    b.clock.advance(200);
    let next = run.named("run-2");
    assert_eq!(ids(&next.says(CLEAR_START).unwrap()), ["OTH-1"]);
    assert_eq!(next.session().unwrap(), Some(session));

    // Taken over by hand, and the hooks of whoever did that come afterwards.
    let b = two_teams();
    let id = b.issue("One");
    let (program, commands, _, _) = at_work(&b, How::Nameless, &id);
    b.pass(10 * MINUTE);
    let new = commands.signs_on(false, true).unwrap();
    commands.claims(&id);
    let before = all_of(&b, &new);
    assert!(row::<bool>(&b, "took_over", &new));
    b.store
        .move_to_team(
            &owner_ctx(),
            std::slice::from_ref(&id),
            "OTH",
            &b.shown_all(std::slice::from_ref(&id)),
        )
        .unwrap();
    assert_eq!(all_of(&b, &new), before);
    let again = program.named("run-2");
    assert_eq!(ids(&again.says(Report::Stopping).unwrap()), ["OTH-1"]);
    assert!(row::<bool>(&b, "NOT took_over", &new));
    assert_eq!(commands.session().unwrap(), Some(new));
}

#[test]
fn a_handoff_is_asked_for_once_per_claim() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    assert!(run.known(START));
    assert_eq!(ids(&run.says(Report::Stopping).unwrap()), [""; 0]);
    let (one, two, three) = (b.issue("One"), b.issue("Two"), b.issue("Three"));
    run.claims(&one);
    run.claims(&two);
    b.pass(MINUTE);
    let request = run.ctx(None);
    let stops = || {
        let (at, stopping) = (run.spot(), Report::Stopping);
        b.store.report(&request, "program", &at, stopping).unwrap()
    };
    let asked = stops();
    assert_eq!(ids(&asked), [one.as_str(), two.as_str()]);
    assert!(asked.known);
    // It is a sign of life all the same.
    let session = run.session().unwrap().unwrap();
    let silent = b.store.now() - row::<Ms>(&b, "last_moved", &session);
    assert_eq!(silent, 0);
    // The answer may have been lost on its way, so the same request gets it again.
    assert_eq!(stops(), asked);
    let again = run.says(Report::Stopping).unwrap();
    assert!(again.known && again.issues.is_empty());
    // A new claim is asked about anew, but not if the agent wrote one by itself.
    let ctx = || run.ctx(run.session().unwrap());
    b.store.unclaim(&ctx(), &one, None).unwrap();
    run.claims(&one);
    run.claims(&three);
    let handoff = NewHandoff {
        next: "Go on".into(),
        ..NewHandoff::default()
    };
    b.store.handoff(&ctx(), &three, handoff).unwrap();
    assert_eq!(ids(&run.says(Report::Stopping).unwrap()), [one.as_str()]);
    let events = "SELECT count(*) FROM events WHERE kind = 'claim.ask_handoff'";
    assert_eq!(count(&b, events), 3);
}

#[test]
fn only_an_agent_reports() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    for report in [START, Report::Working, Report::Stopping, Report::Ended] {
        let said = b.store.report(&owner_ctx(), "program", &run.spot(), report);
        assert!(matches!(said, Err(CoreError::Forbidden(_))), "{said:?}");
    }
    assert_eq!(count(&b, "SELECT count(*) FROM sessions"), 0);
}

/// A hook gets every name on shift in this conversation, wherever it asks from.
#[test]
fn a_run_is_only_the_agents_whose_shift_has_exactly_its_name() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let [a, other, third] = ["agent-a", "agent-b", "agent-c"].map(|name| agent(&b, name));
    let whose = |run: &str| b.store.names_in_run(run, None).unwrap();
    // Nobody has signed on from it yet.
    assert!(whose("run-1").is_empty());
    let first = Run::plain(&b, a, &here, "run-1").of_claude();
    first.signs_on(false, false).unwrap();
    assert_eq!(whose("run-1"), ["agent-a"]);
    // Another conversation in the same folder is nobody's, whoever is at work there.
    assert!(whose("run-2").is_empty());
    // A second agent in that folder has its own run.
    let second = Run::plain(&b, other, &here, "run-2").of_claude();
    second.signs_on(false, false).unwrap();
    assert_eq!(whose("run-2"), ["agent-b"]);
    assert_eq!(whose("run-1"), ["agent-a"]);
    // It has said its end, and its name went with it.
    assert!(second.known(Report::Ended));
    assert!(whose("run-2").is_empty());
    // With two shifts the hook gets both names.
    let also = Run::plain(&b, third, &here, "run-1").of_claude();
    also.signs_on(false, false).unwrap();
    assert_eq!(whose("run-1"), ["agent-a", "agent-c"]);
    // A folder that names one of them can't settle it either.
    for report in [START, Report::Working, Report::Stopping] {
        assert!(!first.known(report), "{report:?}");
    }
    // The conversation was cleared. The start that comes now is the first one's. For the
    // other one, who holds nothing, it is over.
    assert!(first.known(Report::Cleared));
    let session = first.session().unwrap().unwrap();
    assert!(row::<bool>(&b, "cleared_at IS NOT NULL", &session));
    assert_eq!(also.session().unwrap(), None);
    also.signs_on(false, false).unwrap();
    // One of them was retired, which ends its shift.
    let retired = third.to_string();
    b.store
        .trash(&owner_ctx(), TrashKind::Crew, &retired)
        .unwrap();
    assert_eq!(whose("run-1"), ["agent-a"]);
    b.store
        .sign_off(&first.ctx(first.session().unwrap()))
        .unwrap();
    assert!(whose("run-1").is_empty());
}

#[test]
fn a_command_names_the_program_in_a_wrapper_before_any_hook() {
    let b = Bench::quick();
    let (wrapper, session) = wrapped(&b, agent(&b, "agent-a"), &folder(&b, "here"));
    wrapper.program("program-1").claims(&b.issue("One"));
    assert_eq!(claim_runs(&b, &session), "program-1");
    assert!(wrapper.known(Report::Ended));
    assert!(row::<bool>(&b, "external_id IS NULL", &session));
    assert_eq!(claim_runs(&b, &session), "program-1");
}

#[test]
fn a_command_by_hand_leaves_the_program_run_and_history_alone() {
    let b = Bench::quick();
    let (wrapper, session) = wrapped(&b, agent(&b, "agent-a"), &folder(&b, "here"));
    let program = wrapper.program("program-1");
    program.claims(&b.issue("One"));
    let before = newest(&b);
    let hand = Run {
        name: None,
        ..wrapper
    };
    assert_eq!(hand.session().unwrap().as_ref(), Some(&session));
    assert!(row::<bool>(
        &b,
        "program_run IS 'program-1' AND program_heard IS NOT NULL",
        &session
    ));
    assert_eq!(claim_runs(&b, &session), "program-1");
    assert_eq!(program.session().unwrap(), Some(session));
    assert_eq!(newest(&b), before);
}

#[test]
fn a_refused_window_never_appears_in_the_claim_after_a_shared_clear() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let run = Run::plain(&b, agent(&b, "agent-a"), &here, "first").of_claude();
    let session = run.signs_on(false, false).unwrap();
    run.claims(&b.issue("One"));
    let helper = Run::plain(&b, agent(&b, "agent-b"), &here, "first");
    helper.signs_on(false, false).unwrap();
    let window = run.named("beside");
    refusal(window.session());
    assert!(run.known(Report::Cleared));
    let answer = window.session();
    assert_eq!(claim_runs(&b, &session), "first");
    refusal(answer);
    refusal(window.signs_on(false, false));
    assert!(run.named("next").known(CLEAR_START));
    refusal(window.session());
    assert_eq!(claim_runs(&b, &session), "first,next");
}

#[test]
fn a_later_hook_cannot_take_a_commanded_run_out_of_the_claim() {
    for ends in [false, true] {
        let b = Bench::quick();
        let here = folder(&b, "here");
        let run = Run::plain(&b, agent(&b, "agent-a"), &here, "first");
        let session = run.signs_on(false, false).unwrap();
        run.claims(&b.issue("One"));
        assert!(run.known(Report::Ended));
        // The same conversation can be taken up again without a command.
        assert!(run.known(START));
        if ends {
            assert!(run.known(Report::Ended));
        } else {
            Run::plain(&b, agent(&b, "agent-b"), &here, "first")
                .signs_on(false, false)
                .unwrap();
        }
        assert_eq!(claim_runs(&b, &session), "first", "ends: {ends}");
    }
}

#[test]
fn two_agents_in_one_conversation_each_show_their_own_work() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let shifts = ["agent-a", "agent-b"].map(|name| {
        let run = Run::plain(&b, agent(&b, name), &here, "run-1").of_claude();
        let session = run.signs_on(false, false).unwrap();
        let id = b.issue(name);
        run.claims(&id);
        (run, session, id)
    });
    let check = |active| {
        let all = b.store.crew_at_work().unwrap();
        assert_eq!(all.len(), 2);
        for (member, (run, session, id)) in all.iter().zip(&shifts) {
            assert_eq!(member.crew.id, run.crew);
            assert_eq!((member.crew.on_shift, member.working), (active, active));
            assert_eq!(member.work.held_by, [(id.clone(), session.clone())]);
            assert_eq!(member.work.has[0].id, *id);
            assert_eq!(*member, b.store.member_at_work(run.crew).unwrap());
        }
    };
    check(true);
    let at = newest(&b);
    assert!(shifts[0].0.known(Report::Ended));
    check(false);
    let lines = b.store.history(None, None, 2).unwrap();
    assert_eq!(lines.len(), 2);
    for line in lines {
        assert!(line.event > at);
        assert_eq!(line.by, "system");
        assert_eq!(line.what, "session.run_end");
        assert!(line.before.is_some_and(|place| place.contains("here")));
    }
}

#[test]
fn a_run_only_a_hook_supposed_is_forgotten_when_it_ends() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let run = Run::plain(&b, agent(&b, "agent-a"), &here, "first");
    let session = run.signs_on(false, false).unwrap();
    run.claims(&b.issue("One"));
    assert!(run.known(Report::Ended));
    let other = run.named("other");
    assert!(other.known(START));
    assert_eq!(claim_runs(&b, &session), "first,other");
    assert!(other.known(Report::Ended));
    assert_eq!(claim_runs(&b, &session), "first");
    assert!(row::<bool>(&b, "run_by_hook IS NULL", &session));
    assert!(other.known(START));
    assert!(other.known(Report::Cleared));
    assert_eq!(claim_runs(&b, &session), "first");
    // A hook that was on its way mustn't put the old guess back.
    other.says(Report::Working).unwrap();
    assert_eq!(claim_runs(&b, &session), "first");
    let next = run.named("next");
    assert!(next.known(CLEAR_START));
    assert!(b.store.heard(&session, Sign::Command).unwrap());
    assert!(next.known(Report::Ended));
    assert_eq!(claim_runs(&b, &session), "first,next");
}

#[test]
fn the_end_of_a_shared_run_reaches_every_shift_without_giving_any_claim_more_time() {
    for end in [Report::Ended, Report::Cleared] {
        let b = Bench::quick();
        let here = folder(&b, "here");
        let shifts = ["agent-a", "agent-b", "agent-c"].map(|name| {
            let run = Run::plain(&b, agent(&b, name), &here, "run-1").of_claude();
            let session = run.signs_on(false, false).unwrap();
            let id = b.issue("One");
            run.claims(&id);
            let until = row::<Ms>(&b, "expires_at", &session);
            (run, session, id, until)
        });
        b.pass(MINUTE);
        assert!(shifts[0].0.known(end));
        // No one agent spoke for the others.
        let ends = "SELECT count(*) FROM events WHERE actor = 'system'
                    AND kind IN ('session.run_end', 'session.clear')";
        assert_eq!(count(&b, ends), 3);
        let reports = shifts[0].0.crew;
        for (run, session, id, until) in shifts {
            assert_eq!(row::<Ms>(&b, "expires_at", &session), until);
            assert_eq!(holder(&b, &id).as_ref(), Some(&session));
            assert_eq!(claim_runs(&b, &session), "run-1");
            let next = run.named(&format!("next-{}", run.crew));
            if end == Report::Cleared && run.crew == reports {
                refusal(next.session());
                assert_eq!(ids(&next.says(CLEAR_START).unwrap()), [id.as_str()]);
            }
            assert_eq!(next.session().unwrap().as_ref(), Some(&session));
            assert_eq!(claim_runs(&b, &session), format!("run-1,next-{}", run.crew));
            refusal(run.session());
        }
    }
}

#[test]
fn a_programs_end_reaches_the_helper_that_signed_on_by_command() {
    for (end, names_it_later, names_run_later) in [
        (Report::Ended, false, false),
        (Report::Cleared, false, false),
        (Report::Ended, true, false),
        (Report::Ended, true, true),
    ] {
        let b = Bench::quick();
        let here = folder(&b, "here");
        let accounts = b.store.accounts().unwrap();
        let crew = agent(&b, "agent-a");
        b.store
            .move_crew(&owner_ctx(), &[crew], accounts[0].which())
            .unwrap();
        let (wrapper, first) = wrapped(&b, crew, &here);
        let program = wrapper.program("program-1");
        assert!(program.known(START));
        let helper = Run {
            crew: agent(&b, "agent-b"),
            ..program.clone()
        };
        b.store
            .move_crew(&owner_ctx(), &[helper.crew], accounts[1].which())
            .unwrap();
        // A command in the script may have signed on before the program started.
        let mut on = helper.clone();
        if names_it_later {
            on.program_run = None;
        }
        if names_run_later {
            on.name = None;
        }
        let session = on.signs_on(false, false).unwrap();
        let id = b.issue("One");
        helper.claims(&id);
        let working = b.store.at_work_on().unwrap();
        assert_eq!(working.len(), 2);
        assert_eq!(working[1].0, accounts[0].which());
        let until = row::<Ms>(&b, "expires_at", &session);
        b.pass(MINUTE);
        let heard = program.known(Report::Working);
        assert!(program.known(end));
        assert!(row::<bool>(&b, "wrapped", &first));
        assert_eq!(claim_runs(&b, &session), "program-1");
        assert!(row::<bool>(&b, "external_id IS NULL", &session));
        assert_eq!(b.store.at_work_on().unwrap().len(), 1);
        assert!(!heard);
        assert_eq!(row::<Ms>(&b, "expires_at", &session), until);
        let next = Run::plain(&b, helper.crew, &here, "next");
        assert_eq!(next.session().unwrap(), Some(session.clone()));
        assert_eq!(b.store.at_work_on().unwrap()[1].0, accounts[1].which());
        assert_eq!(holder(&b, &id), Some(session));
    }
}

#[test]
fn a_helper_that_names_the_program_late_cannot_pass_its_work_after_the_end() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let (wrapper, _) = wrapped(&b, agent(&b, "agent-a"), &here);
    let program = wrapper.program("program-1");
    assert!(program.known(START));
    let helper = Run {
        crew: agent(&b, "agent-b"),
        ..wrapper.clone()
    };
    let session = helper.signs_on(false, false).unwrap();
    let id = b.issue("One");
    program.claims(&id);
    b.store
        .done(&program.ctx(program.session().unwrap()), &id, "Built.")
        .unwrap();
    let helper = helper.program("program-1");
    let check = b
        .store
        .claim(&helper.ctx(helper.session().unwrap()), &id, false, &[])
        .unwrap();
    assert!(check.pass_waits);
    assert!(program.known(Report::Ended));
    let next = Run::plain(&b, helper.crew, &here, "next");
    assert_eq!(next.session().unwrap(), Some(session.clone()));
    b.store
        .check(&next.ctx(Some(session)), &id, true, "Seen.")
        .unwrap();
    assert!(b.store.view_issue(&id).unwrap().owner_accepts);
}

#[test]
fn an_agent_outside_a_run_cannot_end_or_clear_it() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let first = Run::plain(&b, agent(&b, "agent-a"), &here, "run-1");
    assert!(first.known(START));
    let id = b.issue("One");
    first.claims(&id);
    let session = first.session_to_look();
    let other = Run::plain(&b, agent(&b, "agent-b"), &here, "run-1");
    for end in [Report::Ended, Report::Cleared] {
        assert!(!other.known(end));
        assert!(row::<bool>(
            &b,
            "hooked AND external_id = 'run-1' AND cleared_at IS NULL",
            &session
        ));
        assert_eq!(holder(&b, &id).as_ref(), Some(&session));
    }
    let left = other.signs_on(false, false).unwrap();
    b.store.sign_off(&other.ctx(Some(left))).unwrap();
    b.pass(MINUTE);
    assert!(!other.known(Report::Ended));
    assert!(row::<bool>(&b, "external_id = 'run-1'", &session));
}

#[test]
fn an_end_on_its_way_when_the_reporter_signs_off_still_counts() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let first = Run::plain(&b, agent(&b, "agent-a"), &here, "run-1");
    let other = Run::plain(&b, agent(&b, "agent-b"), &here, "run-1");
    let left = first.signs_on(false, false).unwrap();
    let session = other.signs_on(false, false).unwrap();
    b.store.sign_off(&first.ctx(Some(left))).unwrap();
    b.clock.advance(100);
    assert!(!first.known(Report::Ended));
    assert!(!live(&b, &session));
}

/// The hook may have asked who was there just before the first agent signed off.
#[test]
fn the_companions_end_reaches_the_helper_even_if_the_first_agent_just_signed_off() {
    for left in [true, false] {
        let b = Bench::quick();
        let here = folder(&b, "here");
        let (wrapper, first) = wrapped(&b, agent(&b, "agent-b"), &here);
        let program = wrapper.of_claude().program("program-1");
        assert!(program.known(START));
        let own = b.issue("Two");
        program.claims(&own);
        let helper = Run {
            crew: agent(&b, "agent-a"),
            ..program
        };
        let session = helper.signs_on(false, false).unwrap();
        let id = b.issue("One");
        helper.claims(&id);
        let until = row::<Ms>(&b, "expires_at", &session);
        assert_eq!(
            b.store.names_in_run("wrapper-1", None).unwrap(),
            ["agent-b", "agent-a"]
        );
        if left {
            b.store.sign_off(&wrapper.ctx(Some(first.clone()))).unwrap();
        }
        b.pass(MINUTE);
        assert_eq!(wrapper.known(Report::Ended), !left);
        assert_eq!(row::<Ms>(&b, "expires_at", &session), until);
        assert_eq!(claim_runs(&b, &session), "program-1");
        if !left {
            assert_eq!(claim_runs(&b, &first), "program-1");
            let next = Run::plain(&b, wrapper.crew, &here, "run-3").of_claude();
            assert_eq!(next.session().unwrap().as_ref(), Some(&first));
            assert_eq!(claim_runs(&b, &first), "program-1,run-3");
        }
        let next = Run::plain(&b, helper.crew, &here, "run-2").of_claude();
        assert_eq!(next.session().unwrap(), Some(session.clone()));
        assert_eq!(claim_runs(&b, &session), "program-1,run-2");
        assert_eq!(holder(&b, &id), Some(session));
    }
}

/// In a run that `non run` named, a program that was started inside the one at work has
/// the same name for the run, and only its own name tells the two apart.
#[test]
fn inside_a_named_run_only_the_program_at_work_is_its_agent() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let wrapper = Run::plain(&b, crew, &here, "run-1");
    wrapper.wraps().unwrap();
    let whose = |program: &str| b.store.names_in_run("run-1", Some(program)).unwrap();
    // No hook of a program has been heard yet.
    assert!(whose("program-1").is_empty());
    assert!(wrapper.program("program-1").known(START));
    assert_eq!(whose("program-1"), ["agent-a"]);
    assert!(whose("program-2").is_empty());
    // The program has said its end. What `non run` started is still there, and keeps the
    // program's name for the next one, but nobody is at work in it.
    assert!(wrapper.program("program-1").known(Report::Ended));
    let kept: String = row(&b, "program_run", &wrapper.session_to_look());
    assert_eq!(kept, "program-1");
    assert!(whose("program-1").is_empty());
}

/// A stop can be the first hook of a run that a command made known. With nothing to ask,
/// it is saved as what shows that the hooks are heard. If its answer gets lost, the same
/// request comes again. It gets an answer then too, whatever the agent has claimed since.
#[test]
fn a_stop_that_was_the_first_hook_of_its_run_can_come_again() {
    for claims_meanwhile in [false, true] {
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let run = Run::plain(&b, crew, &here, "run-1");
        run.signs_on(false, false).unwrap();
        let ctx = run.ctx(None);
        let stops = || {
            b.store
                .report(&ctx, run.program, &run.spot(), Report::Stopping)
        };
        let known = Reported {
            known: true,
            issues: Vec::new(),
        };
        assert_eq!(stops().unwrap(), known);
        if claims_meanwhile {
            run.claims(&b.issue("One"));
        }
        let after = newest(&b);
        assert_eq!(stops().unwrap(), known, "{claims_meanwhile}");
        assert_eq!(newest(&b), after, "{claims_meanwhile}");
        // One that had something to ask still gets its first answer again.
        if claims_meanwhile {
            let ctx = run.ctx(None);
            let asks = || {
                b.store
                    .report(&ctx, run.program, &run.spot(), Report::Stopping)
            };
            let asked = asks().unwrap();
            assert_eq!(asked.issues.len(), 1);
            assert_eq!(asks().unwrap(), asked);
        }
    }
}

#[test]
fn a_command_that_only_supplies_a_missing_run_name_keeps_the_original_account() {
    let b = Bench::quick();
    let crew = agent(&b, "agent-a");
    let accounts = b.store.accounts().unwrap();
    let run = Run::plain(&b, crew, &folder(&b, "here"), "run-1");
    let unnamed = Run {
        name: None,
        ..run.clone()
    };
    b.store
        .move_crew(&owner_ctx(), &[crew], accounts[0].which())
        .unwrap();
    let session = unnamed.signs_on(false, false).unwrap();
    b.store
        .move_crew(&owner_ctx(), &[crew], accounts[1].which())
        .unwrap();
    assert_eq!(run.session().unwrap(), Some(session));
    assert_eq!(b.store.at_work_on().unwrap()[0].0, accounts[0].which());
}

#[test]
fn a_shared_runs_end_leaves_no_companion_hold_on_the_other_shift() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let crew = agent(&b, "agent-a");
    let account = b.store.accounts().unwrap()[0].which();
    b.store.move_crew(&owner_ctx(), &[crew], account).unwrap();
    let run = Run::plain(&b, crew, &here, "run-1");
    run.wraps().unwrap();
    let other = Run::plain(&b, agent(&b, "agent-b"), &here, "run-1");
    other.signs_on(false, false).unwrap();
    assert!(other.known(Report::Ended));
    assert!(b.store.at_work_on().unwrap().is_empty());
}

#[test]
fn the_first_word_of_a_companion_holds_the_account_of_a_program_named_by_command() {
    let b = Bench::quick();
    let crew = agent(&b, "agent-a");
    let account = b.store.accounts().unwrap()[0].which();
    b.store.move_crew(&owner_ctx(), &[crew], account).unwrap();
    let run = Run::plain(&b, crew, &folder(&b, "here"), "run-1");
    let session = run.signs_on(false, false).unwrap();
    assert_eq!(
        run.program("inner").session().unwrap(),
        Some(session.clone())
    );
    assert!(run.known(Report::Running));
    assert!(run.program("inner").known(Report::Ended));
    b.store.sign_off(&run.ctx(Some(session))).unwrap();
    let held = b.store.at_work_on().unwrap();
    assert_eq!(held.len(), 1);
    assert_eq!(held[0].0, account);
    assert!(!held[0].1.on_shift);
    assert!(!run.known(Report::Ended));
    assert!(b.store.at_work_on().unwrap().is_empty());
}

/// A process that nobody has. What the core is told about one is all that it knows.
fn process(pid: u32) -> Process {
    Process {
        pid,
        began: "at some time".into(),
    }
}

/// Nonlinear finds out by itself that what `non run` started isn't there any more. Then the next
/// run starts at once and goes on with the work. Nobody was heard from, so nothing gets more time.
#[test]
fn a_run_whose_process_has_gone_makes_way_and_keeps_its_work() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    let session = run.wraps().unwrap();
    b.store.runs_as(crew, "run-1", &process(7)).unwrap();
    let id = b.issue("One");
    run.claims(&id);
    let (until, heard) = (
        row::<Ms>(&b, "expires_at", &session),
        row::<Ms>(&b, "last_heard", &session),
    );
    b.pass(MINUTE);
    let next = Run::plain(&b, crew, &here, "run-2");
    refusal(next.wraps());

    let launched = b.store.launched().unwrap();
    assert_eq!(launched.len(), 1);
    assert_eq!(launched[0].process, process(7));
    b.store.has_gone(&launched[0]).unwrap();
    assert_eq!(b.store.launched().unwrap(), []);
    assert_eq!(row::<Ms>(&b, "expires_at", &session), until);
    assert_eq!(row::<Ms>(&b, "last_heard", &session), heard);
    let ends = "SELECT count(*) FROM events WHERE actor = 'system' AND kind = 'session.run_end'";
    assert_eq!(count(&b, ends), 1);
    assert_eq!(next.wraps().unwrap(), session);
    assert_eq!(holder(&b, &id), Some(session));
}

/// Between the look and the end that is noted, the companion can have said it, and the next run
/// can be there, in the same shift. That one goes on.
#[test]
fn an_end_that_is_found_late_never_ends_a_newer_run() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    let session = run.wraps().unwrap();
    b.store.runs_as(crew, "run-1", &process(7)).unwrap();
    run.claims(&b.issue("One"));
    let old = b.store.launched().unwrap().remove(0);
    assert!(run.known(Report::Ended));
    let next = Run::plain(&b, crew, &here, "run-2");
    assert_eq!(next.wraps().unwrap(), session);
    // By chance it has the same number.
    b.store.runs_as(crew, "run-2", &process(7)).unwrap();
    let before = count(&b, "SELECT count(*) FROM events");
    b.store.has_gone(&old).unwrap();
    assert_eq!(count(&b, "SELECT count(*) FROM events"), before);
    assert_eq!(b.store.launched().unwrap().len(), 1);
    refusal(run.wraps());
    assert_eq!(next.wraps().unwrap(), session);
}

/// The same if the companion could still say it: nothing is left to look for. What the program
/// left in the background, and goes on by its hooks, isn't ended by a process that has gone.
#[test]
fn once_the_companion_has_said_the_end_nobody_looks_for_the_process() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    let session = run.wraps().unwrap();
    b.store.runs_as(crew, "run-1", &process(7)).unwrap();
    run.claims(&b.issue("One"));
    let inner = run.program("inner");
    assert!(inner.known(Report::Working));
    let old = b.store.launched().unwrap().remove(0);
    assert!(run.known(Report::Ended));
    assert_eq!(b.store.launched().unwrap(), []);
    b.pass(MINUTE);
    assert!(inner.known(Report::Working));
    b.store.has_gone(&old).unwrap();
    assert_eq!(
        row::<Option<String>>(&b, "external_id", &session).as_deref(),
        Some("run-1")
    );
}

/// Whoever has signed off can leave the program open, and it holds the account. A second agent
/// can be in the same run. Both hear of the end, as from the companion.
#[test]
fn a_process_that_has_gone_ends_the_run_for_everybody_in_it_and_frees_the_account() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let crew = agent(&b, "agent-a");
    let account = b.store.accounts().unwrap()[0].which();
    b.store.move_crew(&owner_ctx(), &[crew], account).unwrap();
    let run = Run::plain(&b, crew, &here, "run-1");
    let session = run.wraps().unwrap();
    b.store.runs_as(crew, "run-1", &process(7)).unwrap();
    let helper = Run::plain(&b, agent(&b, "agent-b"), &here, "run-1");
    let other = helper.signs_on(false, false).unwrap();
    b.store.sign_off(&run.ctx(Some(session))).unwrap();
    let holds = || {
        let all = b.store.at_work_on().unwrap();
        all.iter().any(|(_, who)| who.id == crew)
    };
    assert!(holds());
    for one in b.store.launched().unwrap() {
        b.store.has_gone(&one).unwrap();
    }
    assert!(!holds());
    assert_eq!(row::<Option<String>>(&b, "external_id", &other), None);
}

/// With nobody else in the run, that changes no shift, and still nobody looks for it any more.
#[test]
fn a_process_that_has_gone_after_its_agent_signed_off_or_was_retired_is_forgotten() {
    for retired in [false, true] {
        let b = Bench::quick();
        let crew = agent(&b, "agent-a");
        let account = b.store.accounts().unwrap()[0].which();
        b.store.move_crew(&owner_ctx(), &[crew], account).unwrap();
        let run = Run::plain(&b, crew, &folder(&b, "here"), "run-1");
        let session = run.wraps().unwrap();
        b.store.runs_as(crew, "run-1", &process(7)).unwrap();
        if retired {
            let id = crew.to_string();
            b.store.trash(&owner_ctx(), TrashKind::Crew, &id).unwrap();
        } else {
            b.store.sign_off(&run.ctx(Some(session))).unwrap();
        }
        assert_eq!(b.store.at_work_on().unwrap().len(), 1);
        let gone = b.store.launched().unwrap().remove(0);
        b.store.has_gone(&gone).unwrap();
        assert_eq!(b.store.launched().unwrap(), []);
        assert!(b.store.at_work_on().unwrap().is_empty());
    }
}

/// If nobody could say which process it is, only the companion shows that the program is there. Its
/// silence ends the run, also after its agent signed off, but not if it was heard since, or if
/// somebody has named the process by now.
#[test]
fn a_companion_that_fell_silent_ends_its_run_if_that_is_still_so() {
    for signs_off in [false, true] {
        let b = Bench::quick();
        let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
        let run = Run::plain(&b, crew, &here, "run-1");
        let session = run.wraps().unwrap();
        if signs_off {
            b.store.sign_off(&run.ctx(Some(session))).unwrap();
        }
        let nameless = || b.store.nameless().unwrap();
        let before = nameless().remove(0);
        b.pass(MINUTE);
        run.known(Report::Running);
        b.store.fell_silent(&before).unwrap();
        let now = nameless().remove(0);
        assert!(now.heard > before.heard);
        b.clock.advance(-60 * MINUTE);
        assert_eq!(run.known(Report::Running), !signs_off);
        b.store.fell_silent(&now).unwrap();
        assert_eq!(nameless().len(), 1);
        assert_eq!(run.known(Report::Running), !signs_off);
        let now = nameless().remove(0);
        assert!(b.store.runs_as(crew, "run-1", &process(7)).unwrap());
        assert_eq!(nameless(), []);
        b.store.fell_silent(&now).unwrap();
        assert_eq!(b.store.launched().unwrap().len(), 1);

        // The next one, which nobody names.
        run.says(Report::Ended).unwrap();
        let next = Run::plain(&b, crew, &here, "run-2");
        let session = next.wraps().unwrap();
        next.claims(&b.issue("One"));
        if signs_off {
            b.store.sign_off(&next.ctx(Some(session))).unwrap();
        }
        let silent = nameless().remove(0);
        b.store.fell_silent(&silent).unwrap();
        assert_eq!(nameless(), []);
        Run::plain(&b, crew, &here, "run-3").wraps().unwrap();
    }
}

/// The original shift still holds the account after sign-off. As soon as the helper's
/// end is in the history, even a late word from the companion must find the hold gone.
#[test]
fn a_silent_companions_hold_ends_together_with_the_helpers_shift() {
    let b = Arc::new(Bench::quick());
    let here = folder(&b, "here");
    let crew = agent(&b, "agent-a");
    let run = Run::plain(&b, crew, &here, "run-1");
    let session = run.wraps().unwrap();
    let helper = Run::plain(&b, agent(&b, "agent-b"), &here, "run-1");
    helper.signs_on(false, false).unwrap();
    b.store.sign_off(&run.ctx(Some(session))).unwrap();
    let silent = b.store.nameless().unwrap().remove(0);
    b.clock.advance(MINUTE);

    let weak = Arc::downgrade(&b);
    let (send, seen) = std::sync::mpsc::channel();
    b.store.when_changed(Box::new(move |_| {
        let b = weak.upgrade().unwrap();
        let run = Run::plain(&b, crew, &here, "run-1");
        run.says(Report::Running).unwrap();
        send.send(b.store.nameless().unwrap()).unwrap();
    }));
    b.store.fell_silent(&silent).unwrap();
    assert_eq!(seen.try_recv().unwrap(), []);
}

/// If a helper in the same conversation says the end first, that is the end for everybody too.
#[test]
fn an_end_that_a_helper_says_leaves_no_process_to_look_for() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    run.wraps().unwrap();
    b.store.runs_as(crew, "run-1", &process(7)).unwrap();
    let helper = Run::plain(&b, agent(&b, "agent-b"), &here, "run-1");
    helper.signs_on(false, false).unwrap();
    assert!(helper.known(Report::Ended));
    assert_eq!(b.store.launched().unwrap(), []);
}

/// Whoever is retired can have left the program open. The companion's word still counts.
#[test]
fn a_retired_agents_process_is_looked_for_until_its_end_is_known() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let key = "SELECT max(id) FROM crew_keys";
    let run = Run::plain(&b, crew, &here, "run-1");
    run.wraps().unwrap();
    b.store.runs_as(crew, "run-1", &process(7)).unwrap();
    let id = crew.to_string();
    b.store.trash(&owner_ctx(), TrashKind::Crew, &id).unwrap();
    assert_eq!(b.store.launched().unwrap().len(), 1);
    let ended = b
        .store
        .report_after_retirement(count(&b, key), "run-1", Report::Ended);
    assert!(ended.unwrap().known);
    assert_eq!(b.store.launched().unwrap(), []);
}

/// Only the word of `non run` about its own run counts.
#[test]
fn a_process_is_noted_only_for_a_run_of_ones_own_that_has_a_companion() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let by_hand = Run::plain(&b, crew, &here, "run-1");
    by_hand.signs_on(false, false).unwrap();
    let other = Run::plain(&b, agent(&b, "agent-b"), &folder(&b, "there"), "run-2");
    other.wraps().unwrap();
    for run in ["run-1", "run-2", "run-3"] {
        assert!(!b.store.runs_as(crew, run, &process(7)).unwrap());
    }
    assert_eq!(b.store.launched().unwrap(), []);
}

/// The companion of `non run` says that the run goes on. Whoever signed on in that run
/// didn't have to know that there is one. So the first such word changes the limit and how
/// long the agent is on shift, and that has a line in the history, once.
#[test]
fn a_run_that_turns_out_to_have_a_companion_has_one_line_in_the_history() {
    let b = Bench::quick();
    let (crew, here) = (agent(&b, "agent-a"), folder(&b, "here"));
    let run = Run::plain(&b, crew, &here, "run-1");
    let session = run.signs_on(false, false).unwrap();
    assert!(!row::<bool>(&b, "wrapped", &session));
    let told = Arc::new(Mutex::new(Vec::new()));
    let list = Arc::clone(&told);
    b.store
        .when_changed(Box::new(move |at| list.lock().unwrap().push(at)));
    let take = || std::mem::take(&mut *told.lock().unwrap());
    let before = newest(&b);
    assert!(run.known(Report::Running));
    assert!(row::<bool>(&b, "wrapped", &session));
    let place = format!(
        "{} in {}",
        row::<String>(&b, "program", &session),
        row::<String>(&b, "folder", &session)
    );
    let goes_on = ("agent-a".to_owned(), "session.continue".to_owned(), place);
    assert_eq!(said_since(&b, before), [goes_on]);
    assert_eq!(take(), [newest(&b)]);
    assert_eq!(b.store.changes_since(before).unwrap().parts, [Part::Crew]);
    // After that it is a sign of life and nothing else.
    let after = newest(&b);
    let heard: Ms = row(&b, "last_heard", &session);
    for _ in 0..3 {
        b.pass(MINUTE);
        assert!(run.known(Report::Running));
    }
    assert_eq!((newest(&b), take()), (after, Vec::new()));
    assert!(row::<Ms>(&b, "last_heard", &session) > heard);
    // A run that nobody knows gets nothing.
    assert!(!run.named("run-2").known(Report::Running));
    assert_eq!(newest(&b), after);
}

/// What a hook does that finds no name where it runs: it asks whose run it is, and says
/// what happened with one of their keys. The server checks who shares the run.
fn says_by_its_run(b: &Bench, run: &Run, report: Report, folders: Option<i64>) -> Option<Reported> {
    let name = run.name.as_deref().unwrap();
    let names = b
        .store
        .names_in_run(name, run.program_run.as_deref())
        .unwrap();
    let sql = "SELECT id FROM crew WHERE name = ?1";
    let id = |name: &String| -> i64 {
        b.store
            .read(|c| Ok(c.query_row(sql, [name], |r| r.get(0))?))
            .unwrap()
    };
    let all: Vec<i64> = names.iter().map(id).collect();
    let said_here = folders.filter(|crew| all.contains(crew));
    let crew = said_here.or(all.first().copied())?;
    let its = Run {
        crew,
        ..run.clone()
    };
    // As in non hook: the start after a clear cannot find a name that only
    // the agent gave, so the old run ends.
    let report = if report == Report::Cleared && run.program_run.is_none() && said_here.is_none() {
        Report::Ended
    } else {
        report
    };
    Some(its.says(report).unwrap())
}

/// A helper with a name of its own signs on from the conversation of the agent that
/// started it. From then on the run has two shifts, and its hooks count for nobody. So the
/// first agent isn't heard as one with hooks any more, and must not lose its issue after
/// the short time that such a one has.
#[test]
fn an_agent_whose_run_gets_a_second_name_has_the_time_of_one_without_hooks() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let (a, other) = (agent(&b, "agent-a"), agent(&b, "agent-b"));
    let first = Run::plain(&b, a, &here, "run-1").of_claude();
    let session = first.signs_on(false, false).unwrap();
    let id = b.issue("One");
    first.claims(&id);
    let limit = || row::<Ms>(&b, "expires_at - last_heard", &session);
    assert!(
        says_by_its_run(&b, &first, Report::Working, None)
            .unwrap()
            .known
    );
    assert!(row::<bool>(&b, "hooked", &session));
    assert_eq!(limit(), QUIET);

    let before = newest(&b);
    let helper = Run::plain(&b, other, &here, "run-1").of_claude();
    helper.signs_on(false, false).unwrap();
    assert_eq!(
        b.store.names_in_run("run-1", None).unwrap(),
        ["agent-a", "agent-b"]
    );
    assert!(!row::<bool>(&b, "hooked", &session));
    assert_eq!(limit(), QUIET_UNSEEN);
    // That changes how long the first one has, so the history says it, once.
    let kinds = |since| -> Vec<String> {
        let said = said_since(&b, since).into_iter();
        said.map(|(_, kind, _)| kind).collect()
    };
    assert_eq!(kinds(before), ["session.start", "session.continue"]);
    // It works on, with a tool every ten minutes, and nothing else is heard from it.
    for minutes in (10..=110).step_by(10) {
        b.pass(10 * MINUTE);
        assert_eq!(
            says_by_its_run(&b, &first, Report::Working, None),
            Some(Reported::default())
        );
        assert_eq!(holder(&b, &id).as_ref(), Some(&session), "{minutes}");
    }
    b.pass(20 * MINUTE);
    assert_eq!(holder(&b, &id), None);

    // Once the helper has signed off, the run is the first agent's alone again.
    let ctx = helper.ctx(helper.session().unwrap());
    b.store.sign_off(&ctx).unwrap();
    first.claims(&id);
    let before = newest(&b);
    assert!(
        says_by_its_run(&b, &first, Report::Working, None)
            .unwrap()
            .known
    );
    assert!(row::<bool>(&b, "hooked", &session));
    assert_eq!(kinds(before), ["session.continue"]);
    // A second name changes nothing for somebody whose hooks were never heard.
    let again = Run::plain(&b, other, &here, "run-1").of_claude();
    let quiet = folder(&b, "quiet");
    let third = Run::plain(&b, agent(&b, "agent-c"), &quiet, "run-2").of_claude();
    let theirs = third.signs_on(false, false).unwrap();
    let before = newest(&b);
    again.named("run-2").signs_on(false, false).unwrap();
    assert_eq!(kinds(before), ["session.start"]);
    assert!(live(&b, &theirs));
}

/// An agent's program ended in a folder whose file names it, and left an issue. The next
/// conversation there starts, and its hook goes by the folder: the run is nobody's yet. Then
/// that conversation is told to be somebody else, and signs on so. Only a hook had said that
/// the run is the first agent's, so the sign-on takes it away. The first agent's shift goes
/// on without the run and without the short time of one with hooks, from when it was last
/// really heard. Otherwise each tool of the new conversation would keep its issue for it.
#[test]
fn a_sign_on_by_hand_takes_the_run_from_a_shift_that_only_a_hook_put_into_it() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let (a, other) = (agent(&b, "agent-a"), agent(&b, "agent-b"));
    let id = b.issue("One");
    let theirs = Run::plain(&b, other, &here, "run-b").of_claude();
    assert!(theirs.known(START));
    theirs.claims(&id);
    let session = theirs.session_to_look();
    assert!(theirs.known(Report::Ended));
    let last_real: Ms = row(&b, "last_heard", &session);
    b.pass(MINUTE);
    // The start of the next conversation, by the folder's name.
    let as_theirs = Run::plain(&b, other, &here, "run-a").of_claude();
    assert_eq!(as_theirs.says(START).unwrap().issues.len(), 1);
    assert_eq!(b.store.names_in_run("run-a", None).unwrap(), ["agent-b"]);
    for _ in 0..3 {
        b.pass(10 * MINUTE);
        assert!(says_by_its_run(&b, &as_theirs, Report::Working, None).is_some());
        // Files change there too. That is the conversation's work, and no word of the
        // agent that the folder names.
        assert!(b.store.heard(&session, Sign::FileChange).unwrap());
    }
    assert!(row::<Ms>(&b, "last_heard", &session) > last_real);

    let before = newest(&b);
    let mine = Run::plain(&b, a, &here, "run-a").of_claude();
    mine.signs_on(false, false).unwrap();
    assert_eq!(b.store.names_in_run("run-a", None).unwrap(), ["agent-a"]);
    let stands = "external_id IS NULL AND NOT hooked AND program_heard IS NULL";
    assert!(row::<bool>(&b, stands, &session));
    assert_eq!(row::<Ms>(&b, "last_heard", &session), last_real);
    assert_eq!(
        row::<Ms>(&b, "expires_at", &session),
        last_real + QUIET_UNSEEN
    );
    let kinds: Vec<String> = said_since(&b, before)
        .into_iter()
        .map(|(_, kind, _)| kind)
        .collect();
    assert_eq!(kinds, ["session.start", "session.run_end"]);
    // The new conversation works on, and its tools are its own agent's.
    let mut held = Vec::new();
    for _ in 0..12 {
        b.pass(10 * MINUTE);
        let said = says_by_its_run(&b, &mine, Report::Working, None).unwrap();
        assert!(said.known);
        held.push(holder(&b, &id).is_some());
    }
    // 31 minutes had passed. The issue is free two hours after the last real sign.
    assert_eq!(held, [[true; 8].as_slice(), &[false; 4]].concat());
    // Its shift has run out with it, and nothing of the new conversation has reached it.
    assert_eq!(row::<Ms>(&b, "last_heard", &session), last_real);
    assert!(row::<Ms>(&b, "expires_at", &session) < b.store.now());
}

#[test]
fn a_shift_that_lost_its_run_can_leave_its_account_and_join_another_program() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let crew = agent(&b, "agent-a");
    let accounts = b.store.accounts().unwrap();
    let (old, new) = (accounts[0].which(), accounts[1].which());
    b.store.move_crew(&owner_ctx(), &[crew], old).unwrap();
    let first = Run::plain(&b, crew, &here, "run-1");
    assert!(first.known(START));
    first.claims(&b.issue("One"));
    let session = first.session_to_look();
    assert!(first.known(Report::Ended));
    assert!(first.named("run-2").known(START));
    Run::plain(&b, agent(&b, "agent-b"), &here, "run-2")
        .signs_on(false, false)
        .unwrap();
    assert!(row::<bool>(&b, "run_ended_at IS NOT NULL", &session));
    let change = nonlinear_core::AccountMove { crew, account: new };
    b.store
        .remove_account(&owner_ctx(), old, &[change])
        .unwrap();
    let next = first.named("run-3").program("inner");
    assert_eq!(next.session().unwrap(), Some(session));
    let held = b.store.at_work_on().unwrap();
    assert_eq!(held.len(), 1);
    assert_eq!(held[0].0, new);
    assert!(next.known(Report::Ended));
    assert!(b.store.at_work_on().unwrap().is_empty());
}

/// The conversation that the hook took for the first agent's was silent for longer than an
/// agent with hooks may be. So the shift ran out, and what it held is free. A sign-on by
/// hand from that run still takes the run away, and says when the agent was last really
/// heard. But what has run out stays so: the longer time isn't given afterwards.
#[test]
fn a_shift_that_had_run_out_when_its_run_is_taken_away_stays_so() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let (a, other) = (agent(&b, "agent-a"), agent(&b, "agent-b"));
    let id = b.issue("One");
    let theirs = Run::plain(&b, other, &here, "run-b").of_claude();
    assert!(theirs.known(START));
    theirs.claims(&id);
    let session = theirs.session_to_look();
    assert!(theirs.known(Report::Ended));
    let last_real: Ms = row(&b, "last_heard", &session);
    b.pass(MINUTE);
    let as_theirs = Run::plain(&b, other, &here, "run-a").of_claude();
    assert_eq!(as_theirs.says(START).unwrap().issues.len(), 1);
    b.pass(40 * MINUTE);
    assert!(row::<Ms>(&b, "expires_at", &session) < b.store.now());

    Run::plain(&b, a, &here, "run-a")
        .of_claude()
        .signs_on(false, false)
        .unwrap();
    assert_eq!(holder(&b, &id), None);
    assert!(row::<bool>(&b, "external_id IS NULL", &session));
    assert_eq!(row::<Ms>(&b, "last_heard", &session), last_real);
    assert!(row::<Ms>(&b, "expires_at", &session) < b.store.now());
}

/// An agent lost its place to a helper that it started, and has it back. How it once came
/// into its run isn't known any more then. So it counts as there by a command of its own,
/// and a second name in its run doesn't take the run away from it.
#[test]
fn a_run_that_an_agent_got_back_is_not_taken_away_from_it() {
    let b = Bench::quick();
    let id = b.issue("One");
    let (program, _, helper, session) = at_work(&b, How::Named, &id);
    files_change(&b, &session, 30);
    assert!(helper.known(START));
    b.pass(MINUTE);
    assert!(helper.known(Report::Ended));
    b.clock.advance(6000);
    assert!(program.known(Report::Working));
    assert_eq!(row::<String>(&b, "external_id", &session), "run-1");

    let second = Run::plain(&b, agent(&b, "agent-b"), &program.folder, "run-1");
    second.signs_on(false, false).unwrap();
    assert_eq!(row::<String>(&b, "external_id", &session), "run-1");
    assert!(!row::<bool>(&b, "hooked", &session));
    assert_eq!(
        b.store.names_in_run("run-1", None).unwrap(),
        ["agent-a", "agent-b"]
    );
    assert_eq!(holder(&b, &id), Some(session));
}

/// The same where the hook began the shift and nothing was ever claimed in it: nothing is
/// left that it could go on for, so it ends. A shift that its own agent's command has come
/// from stays as it is, and is one of two in the run then.
#[test]
fn a_shift_that_only_a_hook_began_ends_when_somebody_else_signs_on_from_its_run() {
    for (compacts, own_command) in [
        (false, ""),
        (true, ""),
        (false, "sign-on"),
        (false, "claim"),
    ] {
        let b = Bench::quick();
        let here = folder(&b, "here");
        let (a, other) = (agent(&b, "agent-a"), agent(&b, "agent-b"));
        let as_theirs = Run::plain(&b, other, &here, "run-a").of_claude();
        assert!(as_theirs.known(START));
        let session = as_theirs.session_to_look();
        if compacts {
            assert!(as_theirs.known(Report::Started(Start::Compacted)));
        }
        // A word of its own from that run is a sign of the agent itself, whatever it asks.
        if own_command == "sign-on" {
            let ctx = as_theirs.ctx(None);
            b.store
                .sign_on_at(&ctx, &as_theirs.by_hand(), &as_theirs.spot())
                .unwrap();
        }
        if own_command == "claim" {
            as_theirs.claims(&b.issue("One"));
        }
        let mine = Run::plain(&b, a, &here, "run-a").of_claude();
        mine.signs_on(false, false).unwrap();
        let whose = b.store.names_in_run("run-a", None).unwrap();
        match own_command {
            "" => {
                assert!(!live(&b, &session), "{compacts}");
                assert_eq!(whose, ["agent-a"], "{compacts}");
            }
            _ => {
                assert!(live(&b, &session), "{own_command}");
                let run: String = row(&b, "external_id", &session);
                assert_eq!(run, "run-a", "{own_command}");
                assert!(!row::<bool>(&b, "hooked", &session), "{own_command}");
                assert_eq!(whose, ["agent-b", "agent-a"], "{own_command}");
            }
        }
    }
}

#[test]
fn a_command_can_name_the_run_after_the_hook_asked() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let folder = Run::plain(&b, agent(&b, "agent-a"), &here, "run-1");
    let nameless = Run {
        name: None,
        ..folder.clone()
    };
    let session = b
        .store
        .start_session_at(folder.crew, nameless.by_hand(), &nameless.spot())
        .unwrap();
    nameless.claims(&b.issue("One"));
    // The hook found nobody and will report with the key from the folder.
    assert!(b.store.names_in_run("run-1", None).unwrap().is_empty());
    let other = Run::plain(&b, agent(&b, "agent-b"), &here, "run-1");
    other.signs_on(false, false).unwrap();
    for report in [Report::Working, Report::Stopping, START] {
        assert!(!folder.known(report));
        assert!(row::<bool>(
            &b,
            "external_id IS NULL AND NOT hooked",
            &session
        ));
        assert_eq!(b.store.names_in_run("run-1", None).unwrap(), ["agent-b"]);
    }
}

/// A hook can bring a run to a shift in other ways than with a start: the shift was begun
/// by a command that named no run, and the first tool of a conversation there counts for
/// it. That is the same kind of guess, and a sign-on by hand from that run ends it in the
/// same way. And it needs no sign-on: a command of somebody whose shift takes the run on
/// says as much.
#[test]
fn a_run_that_a_hook_brought_to_a_shift_some_other_way_is_taken_away_as_well() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let (a, other) = (agent(&b, "agent-a"), agent(&b, "agent-b"));
    let nameless = |crew: i64| Run {
        name: None,
        ..Run::plain(&b, crew, &here, "none")
    };
    let begins = |crew: i64| {
        let run = nameless(crew);
        let on = SignOn {
            external_id: None,
            ..run.by_hand()
        };
        b.store.start_session_at(crew, on, &run.spot()).unwrap()
    };
    // A tool of a conversation takes on what a command without a name began.
    let session = begins(other);
    let id = b.issue("One");
    nameless(other).claims(&id);
    let last_real: Ms = row(&b, "last_heard", &session);
    let as_theirs = Run::plain(&b, other, &here, "run-1");
    for _ in 0..3 {
        b.pass(10 * MINUTE);
        assert!(as_theirs.known(Report::Working));
    }
    assert_eq!(row::<String>(&b, "external_id", &session), "run-1");
    assert!(row::<Ms>(&b, "last_heard", &session) > last_real);
    Run::plain(&b, a, &here, "run-1")
        .signs_on(false, false)
        .unwrap();
    let whose = b.store.names_in_run("run-1", None).unwrap();
    assert_eq!(whose, ["agent-a"]);
    assert!(row::<bool>(
        &b,
        "external_id IS NULL AND NOT hooked",
        &session
    ));
    assert_eq!(row::<Ms>(&b, "last_heard", &session), last_real);
    assert_eq!(holder(&b, &id), Some(session));

    // A command that brings its run to a shift which had none.
    let b = Bench::quick();
    let here = folder(&b, "here");
    let (a, other) = (agent(&b, "agent-a"), agent(&b, "agent-b"));
    let nameless = Run {
        name: None,
        ..Run::plain(&b, a, &here, "none")
    };
    let on = SignOn {
        external_id: None,
        ..nameless.by_hand()
    };
    let mine = b.store.start_session_at(a, on, &nameless.spot()).unwrap();
    let as_theirs = Run::plain(&b, other, &here, "run-2").of_claude();
    assert!(as_theirs.known(START));
    let theirs = as_theirs.session_to_look();
    let whose = b.store.names_in_run("run-2", None).unwrap();
    assert_eq!(whose, ["agent-b"]);
    let from_it = Run::plain(&b, a, &here, "run-2").of_claude();
    assert_eq!(from_it.session().unwrap(), Some(mine));
    assert!(!live(&b, &theirs));
    let whose = b.store.names_in_run("run-2", None).unwrap();
    assert_eq!(whose, ["agent-a"]);
}

/// An agent goes on with what it left, in a new conversation, and only reads for hours:
/// its tools are heard, and all that it types are looks. A look is the agent's own word
/// as much as a comment is. It is a sign of life everywhere else, and the start hook
/// itself tells the agent to read its issue. So a helper that signs on from the
/// conversation after 150 minutes doesn't take the run, and the agent keeps its issue.
/// From then on the run has two names and its hooks count for neither, so the issue is
/// free 2 hours after the agent's last look, and no sooner.
#[test]
fn an_agent_that_only_looks_keeps_its_issue_when_a_helper_signs_on() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let (a, other) = (agent(&b, "agent-a"), agent(&b, "agent-b"));
    let id = b.issue("One");
    let before = Run::plain(&b, other, &here, "run-0").of_claude();
    assert!(before.known(START));
    before.claims(&id);
    assert!(before.known(Report::Ended));
    b.pass(MINUTE);
    // The start of the next conversation, by the folder's name.
    let works = Run::plain(&b, other, &here, "run-1").of_claude();
    assert_eq!(works.says(START).unwrap().issues.len(), 1);
    // What the server does for a request that only looks.
    let looks = || {
        let session = works.session().unwrap().unwrap();
        b.store.heard(&session, Sign::Command).unwrap();
        session
    };
    let mut session = String::new();
    for _ in 0..15 {
        b.pass(10 * MINUTE);
        b.store.tick().unwrap();
        assert!(says_by_its_run(&b, &works, Report::Working, None).is_some());
        session = looks();
    }
    let helper = Run::plain(&b, a, &here, "run-1").of_claude();
    helper.signs_on(false, false).unwrap();
    b.pass(MINUTE);
    b.store.tick().unwrap();
    assert_eq!(holder(&b, &id).as_ref(), Some(&session));
    assert_eq!(row::<String>(&b, "external_id", &session), "run-1");
    assert_eq!(
        b.store.names_in_run("run-1", None).unwrap(),
        ["agent-b", "agent-a"]
    );
    // The folder still names agent-b. Even so, tools from a run with two names
    // count for neither. One minute since the last look has passed.
    for _ in 0..11 {
        b.pass(10 * MINUTE);
        a_hook(&b, &works, Report::Working, Some(other));
        assert_eq!(holder(&b, &id).as_ref(), Some(&session));
    }
    b.pass(9 * MINUTE);
    assert_eq!(holder(&b, &id).as_ref(), Some(&session));
    b.pass(1);
    assert_eq!(holder(&b, &id), None);
}

#[test]
fn a_second_window_cannot_take_a_shared_run_for_crashed_while_its_hooks_are_heard() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let works = Run::plain(&b, agent(&b, "agent-b"), &here, "run-1").of_claude();
    let helper = Run::plain(&b, agent(&b, "agent-a"), &here, "run-1").of_claude();
    let id = b.issue("One");
    assert!(works.known(START));
    works.claims(&id);
    let session = works.session().unwrap();
    let other = helper.signs_on(false, false).unwrap();
    let before = row::<Ms>(&b, "expires_at", &other);
    for _ in 0..4 {
        b.pass(8 * MINUTE);
        assert_eq!(works.says(Report::Working).unwrap(), Reported::default());
        b.store
            .comment(&works.ctx(session.clone()), &id, "Hm.")
            .unwrap();
    }
    let beside = works.named("run-2");
    refusal(beside.says(START));
    assert_eq!(works.session().unwrap(), session);
    assert_eq!(holder(&b, &id), session);
    assert_eq!(row::<Ms>(&b, "expires_at", &other), before);
    // Only the program has to be quiet for half an hour.
    b.pass(QUIET - 1);
    refusal(beside.says(START));
    b.pass(1);
    assert_eq!(ids(&beside.says(START).unwrap()), [id.as_str()]);
}

#[test]
fn tools_in_a_shared_run_only_say_the_program_is_there() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let run = |name| Run::plain(&b, agent(&b, name), &here, "run-1").of_claude();
    let (first, second) = (run("agent-a"), run("agent-b"));
    let sessions = [
        first.signs_on(false, false).unwrap(),
        second.signs_on(false, false).unwrap(),
    ];
    let before = newest(&b);
    let requests = || count(&b, "SELECT count(*) FROM requests WHERE op = 'run_heard'");
    let saved = requests();
    for _ in 0..5 {
        b.pass(MINUTE);
        assert_eq!(first.says(Report::Working).unwrap(), Reported::default());
    }
    assert_eq!(requests(), saved);
    assert_eq!(newest(&b), before);
    for session in sessions {
        assert_eq!(
            row::<Ms>(&b, "program_heard - last_heard", &session),
            5 * MINUTE
        );
        assert!(!row::<bool>(&b, "hooked", &session));
    }
}

/// The last claim of the other shift runs out in the very change that hears the hook.
#[test]
fn a_run_can_stop_being_shared_after_the_hook_asks() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let run = |name| Run::plain(&b, agent(&b, name), &here, "run-1");
    let (first, other) = (run("agent-a"), run("agent-b"));
    let session = first.signs_on(false, false).unwrap();
    let last = b
        .store
        .start_session_at(other.crew, other.by_hand(), &other.spot())
        .unwrap();
    other.claims(&b.issue("One"));
    b.pass(QUIET_UNSEEN);
    assert!(live(&b, &last));
    b.clock.advance(1);
    assert!(!first.known(Report::Working));
    assert!(!live(&b, &last));
    assert!(row::<bool>(&b, "program_heard IS NULL", &session));
}

#[test]
fn a_shared_hook_does_not_touch_a_shift_that_ended() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let first = Run::plain(&b, agent(&b, "agent-a"), &here, "run-1");
    let old = first.signs_on(false, false).unwrap();
    b.store.sign_off(&first.ctx(Some(old.clone()))).unwrap();
    first.signs_on(false, false).unwrap();
    let other = Run::plain(&b, agent(&b, "agent-b"), &here, "run-1");
    other.signs_on(false, false).unwrap();
    assert!(!first.known(Report::Working));
    assert!(row::<bool>(&b, "program_heard IS NULL", &old));
}

#[test]
fn a_shared_hook_only_counts_for_the_program_that_is_still_there() {
    let b = Bench::quick();
    let here = folder(&b, "here");
    let (wrapper, old) = wrapped(&b, agent(&b, "agent-a"), &here);
    let program = wrapper.program("program-1");
    assert!(program.known(START));
    assert!(program.known(Report::Ended));
    // The companion remembers the name even after the program said its end.
    // Two more shifts name that program in their own commands.
    let starts = |name| {
        let run = Run {
            crew: agent(&b, name),
            ..program.clone()
        };
        let session = run.signs_on(false, false).unwrap();
        (run, session)
    };
    let (first, a) = starts("agent-b");
    let (_, second) = starts("agent-c");
    assert_eq!(
        b.store
            .names_in_run("wrapper-1", Some("program-1"))
            .unwrap(),
        ["agent-b", "agent-c"]
    );
    b.pass(MINUTE);
    assert!(!first.known(Report::Working));
    for session in [a, second] {
        assert_eq!(
            row::<Ms>(&b, "program_heard - last_heard", &session),
            MINUTE
        );
    }
    assert!(row::<bool>(&b, "program_heard IS NULL", &old));
    // A different program has started in the same run.
    assert!(wrapper.program("program-2").known(START));
    b.pass(MINUTE);
    assert!(!first.known(Report::Working));
    assert!(row::<bool>(&b, "program_heard = last_heard", &old));
}

/// One thing that can happen in a folder where an agent has left an issue.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Step {
    /// A new conversation begins.
    Start,
    /// The conversation that is there is taken up again, and says its start anew.
    Resume,
    SignOnA,
    SignOnB,
    /// The agent that left the issue comments on it.
    Comment,
    Tool,
    Clear,
    End,
    SignOffA,
    SignOffB,
}

/// What a hook does: it asks by its run first, and goes by the folder's name if the run is
/// nobody's. A refusal is an answer too.
fn a_hook(b: &Bench, run: &Run, report: Report, folders: Option<i64>) {
    if says_by_its_run(b, run, report, folders).is_some() {
        return;
    }
    if let Some(crew) = folders {
        let its = Run {
            crew,
            ..run.clone()
        };
        let _ = its.says(report);
    }
}

/// agent-b has left an issue in a folder. Then three things happen there, in every order:
/// conversations start, are taken up again, are cleared and end, either agent signs on
/// from them or signs off, agent-b comments, tools are used. With a name in the folder
/// and without. Whatever came, nobody has two shifts, and no shift is left that nobody
/// can go on with: a command from the run that it is in gets to it, and if it is in none,
/// a command from the agent's next conversation does.
///
/// A store of its own for each order would take minutes. So each thread has one, and
/// every order has its own folder, issue and runs there, and ends with nobody on shift.
#[test]
fn whatever_happens_in_a_folder_no_shift_is_left_that_nobody_can_go_on_with() {
    use Step::*;
    const ALL: [Step; 10] = [
        Start, Resume, SignOnA, SignOnB, Comment, Tool, Clear, End, SignOffA, SignOffB,
    ];
    const STEPS: u32 = 3;
    let orders = ALL.len().pow(STEPS) * 2;
    let next = std::sync::atomic::AtomicUsize::new(0);
    let one = |b: &Bench, [a, other]: [i64; 2], order: usize| {
        let (mut rest, named) = (order / 2, order % 2 == 0);
        let steps: Vec<Step> = (0..STEPS)
            .map(|_| {
                let step = ALL[rest % ALL.len()];
                rest /= ALL.len();
                step
            })
            .collect();
        let case = format!("a name in the folder: {named}, {steps:?}");
        let here = folder(b, &format!("here {order}"));
        let run = |crew: i64, conversation: &str| {
            Run::plain(b, crew, &here, &format!("run-{order}-{conversation}")).of_claude()
        };
        let folders = named.then_some(other);
        let left = b.issue("Left by agent-b");
        let old = run(other, "0");
        old.signs_on(false, false).unwrap();
        old.claims(&left);
        a_hook(b, &old, Report::Working, folders);
        a_hook(b, &old, Report::Ended, folders);
        let mut over = vec![old.name.unwrap()];
        let mut conversation = 1;
        for step in &steps {
            b.pass(MINUTE);
            if *step == Start {
                conversation += 1;
            }
            let (as_a, as_b) = [a, other]
                .map(|crew| run(crew, &conversation.to_string()))
                .into();
            let signs_off = |run: &Run| {
                if let Ok(Some(session)) = run.session() {
                    b.store.sign_off(&run.ctx(Some(session))).unwrap();
                }
            };
            match step {
                Start | Resume => a_hook(b, &as_b, START, folders),
                Tool => a_hook(b, &as_b, Report::Working, folders),
                End => {
                    a_hook(b, &as_b, Report::Ended, folders);
                    over.push(as_b.name.unwrap());
                    conversation += 1;
                }
                Clear => {
                    a_hook(b, &as_b, Report::Cleared, folders);
                    over.push(as_b.name.unwrap());
                    conversation += 1;
                    let goes_on = run(other, &conversation.to_string());
                    a_hook(b, &goes_on, CLEAR_START, folders);
                }
                // A sign-on can be refused while another conversation is at work.
                SignOnA => drop(as_a.signs_on(false, false)),
                SignOnB => drop(as_b.signs_on(false, false)),
                Comment => {
                    if let Ok(session) = as_b.session() {
                        let _ = b.store.comment(&as_b.ctx(session), &left, "Hm.");
                    }
                }
                SignOffA => signs_off(&as_a),
                SignOffB => signs_off(&as_b),
            }
        }
        for crew in [a, other] {
            let open: Vec<(String, Option<String>, bool)> = b
                .store
                .read(|c| {
                    let mut statement = c.prepare(
                        "SELECT id, external_id, EXISTS(SELECT 1 FROM claims
                             WHERE session_id = sessions.id AND ended_at IS NULL)
                         FROM sessions WHERE crew_id = ?1 AND ended_at IS NULL",
                    )?;
                    let rows =
                        statement.query_map([crew], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
                    Ok(rows.collect::<Result<_, _>>()?)
                })
                .unwrap();
            assert!(open.len() <= 1, "{case}: {open:?}");
            let Some((session, in_run, has_claim)) = open.into_iter().next() else {
                continue;
            };
            // A command cannot come from a conversation that has ended, even if
            // the shift still has its name.
            let from = match in_run {
                Some(name) if !over.contains(&name) => {
                    Run::plain(b, crew, &here, &name).of_claude()
                }
                _ => run(crew, "next"),
            };
            let goes_on = from.session();
            let goes_on = goes_on.unwrap_or_else(|refused| panic!("{case}: {refused}"));
            // Without an issue it keeps nobody out, and a new shift would do as well.
            if has_claim {
                assert_eq!(goes_on.as_ref(), Some(&session), "{case}");
            }
            // The next order begins with nobody on shift.
            let ctx = from.ctx(Some(session));
            b.store.sign_off(&ctx).unwrap();
        }
    };
    thread::scope(|scope| {
        for _ in 0..8 {
            scope.spawn(|| {
                let b = Bench::quick();
                let crew = ["agent-a", "agent-b"].map(|name| agent(&b, name));
                loop {
                    let order = next.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                    if order >= orders {
                        return;
                    }
                    one(&b, crew, order);
                }
            });
        }
    });
}

#[test]
fn a_report_without_a_reset_ends_on_room_work_or_timeout() {
    use nonlinear_core::{AiProgram, Limit, WhichAccount};
    let b = Bench::new();
    let crew = agent(&b, "agent-a");
    let program = AiProgram::Claude;
    b.store
        .move_crew(&owner_ctx(), &[crew], WhichAccount { program, id: None })
        .unwrap();
    let run = Run::plain(&b, crew, &folder(&b, "here"), "run-1").of_claude();
    assert!(run.known(START));
    let ctx = run.ctx(run.session().unwrap());
    let blocked = || {
        b.store
            .next_with_hold(&ctx, None, 0)
            .unwrap()
            .held
            .is_some()
    };
    let report = || {
        assert!(run.known(Report::OutOfPlan));
        assert!(blocked());
    };
    report();
    assert!(run.known(Report::Running));
    assert!(blocked());
    // The hook may name the model after it reported the limit.
    b.store
        .runs_with(
            &run.spot(),
            &nonlinear_wire::RunsWith::said(Some("model-a"), None).unwrap(),
            nonlinear_core::ToldBy::Hook,
        )
        .unwrap();
    b.store
        .save_allowances(
            program,
            None,
            &[Limit {
                name: "Week".into(),
                used: 10.0,
                window: None,
                full_again: None,
            }
            .into()],
        )
        .unwrap();
    assert!(!blocked());
    report();
    assert!(run.known(Report::Working));
    assert!(!blocked());
    report();
    b.pass(20 * MINUTE);
    assert!(!blocked());
}

#[test]
fn a_reported_limit_waits_for_the_reading_that_names_it() {
    use nonlinear_core::{
        AiProgram, Allowance, AllowanceHolds, AllowanceLeft, ForModels, Limit, ToldBy, WhichAccount,
    };
    use nonlinear_wire::{PlanLeft, RunsWith};
    let b = Bench::new();
    let crew = agent(&b, "agent-a");
    let program = AiProgram::Claude;
    b.store
        .move_crew(&owner_ctx(), &[crew], WhichAccount { program, id: None })
        .unwrap();
    let run = Run::plain(&b, crew, &folder(&b, "here"), "run-1").of_claude();
    assert!(run.known(START));
    let issue = b.issue("Held");
    run.claims(&issue);
    b.store
        .runs_with(
            &run.spot(),
            &RunsWith::said(Some("model-a"), None).unwrap(),
            ToldBy::Hook,
        )
        .unwrap();
    assert!(run.known(Report::OutOfPlan));
    assert_eq!(
        b.store.reported_account(crew, &run.spot()).unwrap(),
        Some(WhichAccount { program, id: None })
    );
    let plan = || b.store.member_at_work(crew).unwrap().plan.unwrap();
    assert!(matches!(
        plan().left,
        PlanLeft::Out {
            allowance: None,
            ..
        }
    ));
    let ctx = run.ctx(run.session().unwrap());
    let another = b.issue("Later");
    let offers = b.store.next_with_hold(&ctx, None, 0).unwrap();
    assert!(offers.items.is_empty() && offers.held.is_some());
    assert!(b.store.claim(&ctx, &another, false, &[]).is_err());
    // Even a refused command is a sign of life. The program stops again.
    assert!(!plan().resting);
    assert!(run.known(Report::OutOfPlan));
    let reset = b.store.now() + 90 * MINUTE;
    let mut empty: Allowance = Limit {
        name: "Week".into(),
        used: 100.0,
        window: None,
        full_again: Some(reset),
    }
    .into();
    empty.models = ForModels::Named(vec!["model-b".into()]);
    b.store
        .save_allowances(program, None, &[empty.clone()])
        .unwrap();
    assert!(matches!(
        plan().left,
        PlanLeft::Out {
            allowance: None,
            ..
        }
    ));
    empty.models = ForModels::Named(vec!["model-a".into()]);
    let mut extra = empty.clone();
    extra.name = "Extra".into();
    extra.holds = AllowanceHolds::After;
    extra.costs_money = true;
    extra.left = AllowanceLeft::Credits(5.0);
    let all = [empty, extra];
    b.store.save_allowances(program, None, &all).unwrap();
    assert!(matches!(plan().left, PlanLeft::Out { allowance: Some(name), .. } if name == "Week"));
    assert!(matches!(
        nonlinear_core::plan_left(&all, Some("model-a"), "", true, Some(90), b.store.now()),
        PlanLeft::Fine(_)
    ));
    assert_eq!(
        b.store.view_issue(&issue).unwrap().claim.unwrap().ends_at,
        reset + QUIET
    );
    // Claiming the same issue again is a sign of life, even within the same millisecond.
    assert!(
        b.store
            .claim(&ctx, &issue, false, &[])
            .unwrap()
            .already_yours
    );
    assert!(!plan().resting);
    assert_eq!(
        b.store.view_issue(&issue).unwrap().claim.unwrap().ends_at,
        b.store.now() + QUIET
    );
}
