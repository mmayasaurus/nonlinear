//! Claims: who gets an issue, what keeps a claim going, and what ends it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Barrier};
use std::thread;

use nonlinear_core::testing::{Agent, Bench, TestClock, owner_ctx};
use nonlinear_core::{
    Actor, ClaimReply, Clock, CoreError, Ctx, GAP, Handoff, Home, IssueView, Limits, NewCrew,
    NewHandoff, NewIssue, Overlap, QUIET, QUIET_UNSEEN, Sign, SignOn, StandDownCode, Store,
};
use proptest::prelude::*;
use rusqlite::{Connection, params};
use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

const MINUTE: i64 = 60_000;
const HOUR: i64 = 60 * MINUTE;

const EVERY_SIGN: [Sign; 4] = [Sign::Command, Sign::Hook, Sign::FileChange, Sign::Running];

fn view(b: &Bench, id: &str) -> IssueView {
    b.store.view_issue(id).unwrap()
}

fn held(b: &Bench, id: &str) -> bool {
    view(b, id).claim.is_some()
}

fn holder(b: &Bench, id: &str) -> Option<String> {
    view(b, id).claim.map(|claim| claim.crew)
}

fn running_quiet(b: &Bench, id: &str) -> bool {
    view(b, id).claim.expect("a live claim").running_quiet
}

fn stood_down<T: std::fmt::Debug>(result: Result<T, CoreError>) -> (StandDownCode, String, Value) {
    match result {
        Err(CoreError::StandDown {
            code,
            message,
            detail,
        }) => (code, message, detail),
        other => panic!("expected a stand down, not {other:?}"),
    }
}

fn invalid<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result {
        Err(CoreError::Invalid(message) | CoreError::SignOnRequired(message)) => message,
        other => panic!("expected it to be invalid, not {other:?}"),
    }
}

/// Nobody has it, and the owner keeps it for an agent that isn't on shift.
fn only_waits(b: &Bench, id: &str) -> bool {
    let view = view(b, id);
    view.claim.is_none() && view.next_for.is_some()
}

fn forbidden<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result {
        Err(CoreError::Forbidden(message)) => message,
        other => panic!("expected it to be forbidden, not {other:?}"),
    }
}

/// Changes the database the way a later task's call will.
fn seed(b: &Bench, sql: &str) {
    b.store
        .write(&owner_ctx(), "seed", &sql, |tx| {
            tx.conn.execute_batch(sql)?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
}

fn one<T: rusqlite::types::FromSql>(b: &Bench, sql: &str, p: impl rusqlite::Params) -> T {
    b.store
        .read(|c| Ok(c.query_row(sql, p, |r| r.get(0))?))
        .unwrap()
}

/// One row of the history.
#[derive(Debug)]
struct Event {
    actor: String,
    issue: Option<i64>,
    before: Value,
    after: Value,
}

/// The history of one kind, oldest first.
fn events(b: &Bench, kind: &str) -> Vec<Event> {
    b.store
        .read(|c| {
            let mut rows = c.prepare(
                "SELECT actor, issue_id, before, after FROM events WHERE kind = ?1 ORDER BY id",
            )?;
            let found = rows
                .query_map([kind], |r| {
                    let text = |column| -> rusqlite::Result<Value> {
                        Ok(serde_json::from_str(&r.get::<_, String>(column)?).unwrap())
                    };
                    Ok(Event {
                        actor: r.get(0)?,
                        issue: r.get(1)?,
                        before: text(2)?,
                        after: text(3)?,
                    })
                })?
                .collect::<Result<_, _>>()?;
            Ok(found)
        })
        .unwrap()
}

fn event_count(b: &Bench) -> i64 {
    one(b, "SELECT count(*) FROM events", [])
}

/// A claim as it is stored.
#[derive(Debug, Clone, PartialEq)]
struct Row {
    id: i64,
    session: String,
    ended_at: Option<i64>,
    reason: Option<String>,
}

/// Every claim there has been, oldest first.
fn claims(b: &Bench) -> Vec<Row> {
    b.store
        .read(|c| {
            let mut rows =
                c.prepare("SELECT id, session_id, ended_at, end_reason FROM claims ORDER BY id")?;
            let found = rows
                .query_map([], |r| {
                    Ok(Row {
                        id: r.get(0)?,
                        session: r.get(1)?,
                        ended_at: r.get(2)?,
                        reason: r.get(3)?,
                    })
                })?
                .collect::<Result<_, _>>()?;
            Ok(found)
        })
        .unwrap()
}

fn reasons(b: &Bench) -> Vec<Option<String>> {
    claims(b).into_iter().map(|claim| claim.reason).collect()
}

/// When something was last heard, when it last moved and when it runs out.
type Times = (i64, i64, i64);

fn session_times(b: &Bench, session: &str) -> Times {
    b.store
        .read(|c| {
            Ok(c.query_row(
                "SELECT last_heard, last_moved, expires_at FROM sessions WHERE id = ?1",
                [session],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )?)
        })
        .unwrap()
}

fn claim_times(b: &Bench, claim: i64) -> Times {
    b.store
        .read(|c| {
            Ok(c.query_row(
                "SELECT last_heard, last_moved, expires_at FROM claims WHERE id = ?1",
                [claim],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )?)
        })
        .unwrap()
}

fn on(folder: PathBuf) -> SignOn {
    SignOn {
        program: "test".into(),
        folder,
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: false,
    }
}

fn folder(b: &Bench, name: &str) -> PathBuf {
    let path = b.dir.path().join(name);
    fs::create_dir_all(&path).unwrap();
    path
}

fn crew_ctx(id: i64, session: Option<&str>) -> Ctx {
    Ctx {
        actor: Actor::Crew(id),
        session: session.map(Into::into),
        request_id: Some(Uuid::new_v4()),
    }
}

/// The folder the bench gave an agent.
fn own_folder(b: &Bench, agent: &Agent) -> PathBuf {
    b.dir.path().join(format!("crew-{}", agent.id))
}

/// A crew member with its own teams and its own way of being seen.
fn agent_with(b: &Bench, name: &str, teams: &[&str], hooked: bool, wrapped: bool) -> Agent {
    let new = NewCrew {
        name: name.into(),
        family: "a family".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: teams.iter().map(|team| (*team).into()).collect(),
    };
    let (id, key) = b.store.add_crew(&owner_ctx(), new).unwrap();
    let on = SignOn {
        hooked,
        wrapped,
        ..on(folder(b, name))
    };
    let session = b.store.sign_on(&crew_ctx(id, None), on).unwrap();
    Agent { id, key, session }
}

/// An issue in a team, with the files it will touch.
fn issue_touching(b: &Bench, team: &str, touches: &[&str]) -> String {
    let new = NewIssue {
        fields: Vec::new(),
        team: Some(team.into()),
        title: "An issue".into(),
        description: String::new(),
        kind: Some("feature".into()),
        area: None,
        priority: 0,
        project: None,
        milestone: None,
        parent: None,
        labels: Vec::new(),
        done_means: Vec::new(),
        touches: touches.iter().map(|path| (*path).into()).collect(),
        outside: false,
        status: None,
        owners: Vec::new(),
        cycle: None,
        estimate: None,
        starts_on: None,
        due_on: None,
        files: Vec::new(),
    };
    b.store.create_issue(&owner_ctx(), new, true).unwrap()
}

fn set_status(b: &Bench, id: &str, kind: &str) {
    b.store.set_status(&owner_ctx(), id, kind).unwrap();
}

/// A bench with one issue and two agents on shift, both with hooks.
fn two_agents() -> (Bench, String, Agent, Agent) {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-z", "two");
    (b, id, a, z)
}

// ---- The plan's seventeen ----

#[test]
fn the_first_agent_gets_it_and_the_second_is_told_who() {
    let (b, id, a, z) = two_agents();
    let reply = b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert!(!reply.already_yours);
    b.pass(12 * MINUTE);
    b.store.heard(&a.session, Sign::Hook).unwrap();
    b.pass(3 * MINUTE);

    let (code, message, detail) = stood_down(b.store.claim(&z.ctx(), &id, false, &[]));
    assert_eq!(code, StandDownCode::Claimed);
    assert!(message.contains("agent-a"), "{message}");
    assert!(message.contains(&id), "{message}");
    assert!(message.contains("15 minutes ago"), "{message}");
    assert!(
        message.contains("last heard from 3 minutes ago"),
        "{message}"
    );
    assert!(message.contains("something else"), "{message}");
    let now = b.clock.now();
    assert_eq!(
        detail,
        json!({
            "crew": "agent-a",
            "claim": reply.claim,
            "since": now - 15 * MINUTE,
            "last_heard": now - 3 * MINUTE,
        })
    );
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-a"));
}

#[test]
fn claiming_moves_todo_to_progress_but_leaves_review_alone() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert_eq!(view(&b, &id).status_kind, "progress");

    let review = b.issue("Being reviewed");
    set_status(&b, &review, "review");
    b.store.claim(&a.ctx(), &review, false, &[]).unwrap();
    assert_eq!(view(&b, &review).status_kind, "review");
}

#[test]
fn claiming_twice_changes_nothing() {
    let (b, id, a, _) = two_agents();
    let first = b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let before = event_count(&b);
    b.pass(MINUTE);
    let again = b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert!(again.already_yours);
    assert_eq!(again.claim, first.claim);
    assert_eq!(claims(&b).len(), 1);
    assert_eq!(event_count(&b), before);
    let started = events(&b, "claim.start");
    assert_eq!(started.len(), 1);
    assert_eq!(started[0].actor, format!("crew:{}", a.id));
    assert!(started[0].issue.is_some());
    assert_eq!(
        started[0].after,
        json!({ "claim": first.claim, "crew": a.id, "session": a.session, "kind": "work" })
    );
}

#[test]
fn two_connections_cannot_both_win() {
    let (b, id, a, z) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    // Even a program that skips every rule can't make a second live claim.
    let other = Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    let second = other.execute(
        "INSERT INTO claims(issue_id, kind, crew_id, session_id, started_at, last_heard,
             last_moved, expires_at)
         SELECT issue_id, kind, ?1, ?2, started_at, last_heard, last_moved, expires_at
         FROM claims",
        params![z.id, z.session],
    );
    let error = second.unwrap_err().to_string();
    assert!(
        error.contains("UNIQUE constraint failed: claims.issue_id"),
        "{error}"
    );
    assert_eq!(claims(&b).len(), 1);
}

#[test]
fn thirty_quiet_minutes_ends_it() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(QUIET - MINUTE);
    assert!(held(&b, &id));
    b.pass(2 * MINUTE);
    assert!(!held(&b, &id));
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "todo");
    assert_eq!(v.status_since, v.handoffs[0].at);
    assert_eq!(b.store.in_statuses(&id).unwrap().len(), 2);
    assert!(v.handoffs[0].automatic);
    assert_eq!(reasons(&b), [Some("quiet".into())]);
    let ended = events(&b, "claim.end");
    assert_eq!(ended.len(), 1);
    assert_eq!(ended[0].actor, "system");
}

#[test]
fn an_issue_in_review_stays_in_review_and_needs_an_owner() {
    let (b, id, a, _) = two_agents();
    assert!(!view(&b, &id).needs_owner, "only an issue in review");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    set_status(&b, &id, "review");
    assert!(held(&b, &id));
    assert!(!view(&b, &id).needs_owner);
    b.pass(QUIET + MINUTE);
    let v = view(&b, &id);
    assert_eq!(v.claim, None);
    assert_eq!(v.status_kind, "review");
    assert!(v.needs_owner);
}

#[test]
fn file_changes_keep_a_silent_worker_going() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    for _ in 0..9 {
        b.pass(5 * MINUTE);
        b.store.heard(&a.session, Sign::FileChange).unwrap();
    }
    assert!(held(&b, &id));
}

#[test]
fn an_agent_we_cannot_see_gets_two_hours() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let a = agent_with(&b, "agent-a", &[], false, false);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(2 * HOUR - MINUTE);
    assert!(held(&b, &id));
    b.pass(2 * MINUTE);
    assert!(!held(&b, &id));
}

/// Time passes with nothing to go by but the program still running.
fn only_running(b: &Bench, a: &Agent, ms: i64) {
    let mut left = ms;
    while left > 0 {
        let step = left.min(5 * MINUTE);
        b.pass(step);
        b.store.heard(&a.session, Sign::Running).unwrap();
        left -= step;
    }
}

#[test]
fn running_but_quiet_is_shown_and_never_ended() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    only_running(&b, &a, 3 * HOUR);
    assert!(held(&b, &id));
    assert!(running_quiet(&b, &id));
}

#[test]
fn sleep_ends_nothing() {
    let (b, id, a, z) = two_agents();
    let limits = b.store.limits();
    assert_eq!(
        (limits.quiet, limits.unseen, limits.gap),
        (30 * MINUTE, 2 * HOUR, 2 * MINUTE)
    );
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.sleep(9 * HOUR);
    // The very first call after waking, before any tick.
    assert!(b.store.claim(&z.ctx(), &id, false, &[]).is_err());
    b.pass(29 * MINUTE);
    assert!(held(&b, &id));
}

#[test]
fn a_clock_set_backward_ends_nothing() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.sleep(-3 * HOUR);
    b.pass(29 * MINUTE);
    assert!(held(&b, &id));
    // And it isn't kept for the three hours that will come round again.
    b.pass(2 * MINUTE);
    assert!(!held(&b, &id));
}

#[test]
fn a_returning_agent_is_refused() {
    let (b, id, a, z) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(QUIET + MINUTE);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    let (code, message, _) = stood_down(b.store.unclaim(&a.ctx(), &id, None));
    assert_eq!(code, StandDownCode::Claimed);
    assert!(message.contains("agent-z"), "{message}");
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-z"));
}

#[test]
fn a_blocked_issue_is_refused_unless_anyway() {
    let (b, id, a, _) = two_agents();
    let (first, second, finished) = (b.issue("first"), b.issue("second"), b.issue("finished"));
    for blocker in [&first, &second, &finished] {
        b.store
            .relate(&owner_ctx(), blocker, "blocks", &id)
            .unwrap();
    }
    set_status(&b, &finished, "done");

    let (code, message, detail) = stood_down(b.store.claim(&a.ctx(), &id, false, &[]));
    assert_eq!(code, StandDownCode::Blocked);
    assert!(message.contains(&first), "{message}");
    assert!(message.contains(&second), "{message}");
    assert!(!message.contains(&finished), "{message}");
    assert_eq!(detail, json!({ "blocked_by": [first, second] }));
    assert!(!held(&b, &id));
    assert_eq!(view(&b, &id).status_kind, "todo");

    b.store.claim(&a.ctx(), &id, true, &[]).unwrap();
    assert!(held(&b, &id));
    let overrides = events(&b, "claim.override");
    assert_eq!(overrides.len(), 1);
    assert_eq!(overrides[0].actor, format!("crew:{}", a.id));
    assert_eq!(overrides[0].after["blocked_by"], json!([first, second]));

    // Nothing to override, so nothing said about it.
    b.store.claim(&a.ctx(), &first, true, &[]).unwrap();
    assert_eq!(events(&b, "claim.override").len(), 1);
}

#[test]
fn overlapping_files_warn_but_allow() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-z", "two"));
    let theirs = issue_touching(&b, "TST", &["src/a.rs", "README.md"]);
    let mine = issue_touching(&b, "TST", &["src/b.rs", "src/a.rs"]);
    let reply = b.store.claim(&z.ctx(), &theirs, false, &[]).unwrap();
    assert_eq!(reply.overlaps, []);
    let reply = b.store.claim(&a.ctx(), &mine, false, &[]).unwrap();
    let expected = [Overlap {
        real: false,
        issue: theirs,
        files: vec!["src/a.rs".into()],
        outside: false,
    }];
    assert_eq!(reply.overlaps, expected);
    assert_eq!(holder(&b, &mine).as_deref(), Some("agent-a"));
    // Asking again says it again.
    let again = b.store.claim(&a.ctx(), &mine, false, &[]).unwrap();
    assert_eq!(again.overlaps, expected);
}

#[test]
fn an_overlap_says_if_somebody_outside_wrote_one_of_the_two() {
    for (mine, theirs) in [(false, false), (true, false), (false, true), (true, true)] {
        let b = Bench::quick();
        let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-z", "two"));
        let touching = |outside: bool| {
            let id = issue_touching(&b, "TST", &["src"]);
            let number = id.rsplit_once('-').unwrap().1;
            seed(
                &b,
                &format!("UPDATE issues SET outside = {outside} WHERE number = {number}"),
            );
            id
        };
        let (theirs_id, mine_id) = (touching(theirs), touching(mine));
        b.store.claim(&z.ctx(), &theirs_id, false, &[]).unwrap();
        let offered = b.store.next(&a.ctx(), None, 0).unwrap();
        let claimed = b.store.claim(&a.ctx(), &mine_id, false, &[]).unwrap();
        for overlaps in [&offered[0].overlaps, &claimed.overlaps] {
            assert_eq!(overlaps[0].outside, mine || theirs, "{mine} {theirs}");
        }
    }
}

#[test]
fn an_agent_outside_its_teams_is_refused() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let id = b.issue("An issue");
    let theirs = issue_touching(&b, "OTH", &[]);
    let a = agent_with(&b, "agent-a", &["OTH"], true, false);
    let (code, message, detail) = stood_down(b.store.claim(&a.ctx(), &id, false, &[]));
    assert_eq!(code, StandDownCode::WrongTeam);
    assert!(message.contains("TST"), "{message}");
    assert_eq!(detail, json!({ "team": "TST" }));
    // Not even to override a block.
    assert_eq!(
        stood_down(b.store.claim(&a.ctx(), &id, true, &[])).0,
        StandDownCode::WrongTeam
    );
    assert!(!held(&b, &id));
    b.store.claim(&a.ctx(), &theirs, false, &[]).unwrap();

    let both = agent_with(&b, "agent-b", &["OTH", "TST"], true, false);
    b.store.claim(&both.ctx(), &id, false, &[]).unwrap();
}

#[test]
fn the_owner_can_end_or_move_any_claim() {
    let (b, id, a, z) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .end_claim(&owner_ctx(), &id, None, b.shown(&id).as_ref())
        .unwrap();
    assert!(!held(&b, &id));
    assert_eq!(view(&b, &id).status_kind, "todo");

    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let statuses = events(&b, "issue.status").len();
    b.store
        .end_claim(&owner_ctx(), &id, Some(z.id), b.shown(&id).as_ref())
        .unwrap();
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-z"));
    assert_eq!(view(&b, &id).status_kind, "progress");
    assert_eq!(
        events(&b, "issue.status").len(),
        statuses,
        "it never passed through to do"
    );
    assert_eq!(
        reasons(&b),
        [Some("owner".into()), Some("moved".into()), None]
    );
    let started = events(&b, "claim.start");
    assert_eq!(started.last().unwrap().actor, "owner");
    assert_eq!(started.last().unwrap().after["session"], json!(z.session));
}

#[test]
fn signing_off_ends_claims_at_once() {
    let (b, id, a, z) = two_agents();
    let second = b.issue("Another");
    let theirs = b.issue("Someone else's");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.claim(&a.ctx(), &second, false, &[]).unwrap();
    b.store.claim(&z.ctx(), &theirs, false, &[]).unwrap();
    b.store.sign_off(&a.ctx()).unwrap();
    for ended in [&id, &second] {
        assert!(!held(&b, ended));
        assert_eq!(view(&b, ended).status_kind, "todo");
    }
    assert!(held(&b, &theirs));
    assert_eq!(
        reasons(&b),
        [Some("signed off".into()), Some("signed off".into()), None]
    );
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
}

// ---- Time ----

#[test]
fn a_claim_lasts_exactly_as_long_as_its_limit() {
    // Files that are watched make it no shorter: the agent may be at work somewhere else.
    for (hooked, wrapped, watched, limit) in [
        (true, false, false, QUIET),
        (false, true, false, QUIET),
        (false, false, true, QUIET_UNSEEN),
        (false, false, false, QUIET_UNSEEN),
    ] {
        let b = Bench::quick();
        let id = b.issue("An issue");
        let a = agent_with(&b, "agent-a", &[], hooked, wrapped);
        if watched {
            seed(&b, "UPDATE sessions SET watched = 1");
        }
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        b.pass(limit);
        assert!(held(&b, &id), "still within {limit}");
        b.clock.advance(1);
        if watched {
            // Its limit passed between the previous tick and the press.
            b.store.block_work(&owner_ctx(), vec![]).unwrap();
        }
        b.store.tick().unwrap();
        assert!(!held(&b, &id), "past {limit}");
    }
}

#[test]
fn the_limits_come_from_the_store() {
    let dir = TempDir::new().unwrap();
    let clock = Arc::new(TestClock::new());
    let limits = Limits {
        quiet: 3 * MINUTE,
        unseen: 5 * MINUTE,
        gap: MINUTE,
        ..Limits::default()
    };
    let home = Home::open(dir.path()).unwrap();
    let store = Store::open_with_limits(home, clock.clone(), limits).unwrap();
    assert_eq!(store.limits().quiet, 3 * MINUTE);
    let b = Bench { store, clock, dir };
    b.store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    let (seen, unseen) = (b.issue("seen"), b.issue("unseen"));
    let a = b.agent("agent-a", "one");
    let z = agent_with(&b, "agent-z", &[], false, false);
    b.store.claim(&a.ctx(), &seen, false, &[]).unwrap();
    b.store.claim(&z.ctx(), &unseen, false, &[]).unwrap();
    b.pass(3 * MINUTE);
    assert!(held(&b, &seen));
    b.pass(MINUTE);
    assert!(!held(&b, &seen));
    assert!(held(&b, &unseen));
    // Longer than this gap, though shorter than the usual one.
    b.sleep(MINUTE + 1);
    b.store.tick().unwrap();
    assert_eq!(events(&b, "clock.gap").len(), 1);
}

fn last_tick(b: &Bench) -> i64 {
    one::<String>(b, "SELECT value FROM settings WHERE key = 'last_tick'", [])
        .parse()
        .unwrap()
}

#[test]
fn the_first_tick_only_remembers_the_time() {
    let b = Bench::empty();
    b.sleep(9 * HOUR);
    b.store.tick().unwrap();
    assert_eq!(last_tick(&b), b.clock.now());
    assert_eq!(event_count(&b), 0);
}

#[test]
fn every_tick_write_and_sign_remembers_the_time() {
    let (b, id, a, _) = two_agents();
    b.sleep(MINUTE);
    b.store.tick().unwrap();
    assert_eq!(last_tick(&b), b.clock.now());
    b.sleep(MINUTE);
    b.store.comment(&owner_ctx(), &id, "a comment").unwrap();
    assert_eq!(last_tick(&b), b.clock.now());
    b.sleep(MINUTE);
    b.store.heard(&a.session, Sign::Running).unwrap();
    assert_eq!(last_tick(&b), b.clock.now());
    assert_eq!(events(&b, "clock.gap").len(), 0);
}

#[test]
fn only_more_than_the_gap_counts_as_sleep() {
    let b = Bench::quick();
    b.sleep(GAP);
    b.store.tick().unwrap();
    assert_eq!(events(&b, "clock.gap").len(), 0);
    let from = b.clock.now();
    b.sleep(GAP + 1);
    b.store.tick().unwrap();
    let gaps = events(&b, "clock.gap");
    assert_eq!(gaps.len(), 1);
    assert_eq!(gaps[0].actor, "system");
    assert_eq!(gaps[0].issue, None);
    assert_eq!(gaps[0].after, json!({ "from": from, "to": from + GAP + 1 }));
    // Once is enough.
    b.store.tick().unwrap();
    assert_eq!(events(&b, "clock.gap").len(), 1);

    for small in [-1, -GAP] {
        b.sleep(small);
        b.store.tick().unwrap();
        assert_eq!(events(&b, "clock.gap").len(), 1, "{small}");
    }
    let from = b.clock.now();
    b.sleep(-GAP - 1);
    b.store.tick().unwrap();
    let gaps = events(&b, "clock.gap");
    assert_eq!(gaps.len(), 2);
    assert_eq!(gaps[1].after, json!({ "from": from, "to": from - GAP - 1 }));
}

#[test]
fn a_small_correction_of_the_clock_changes_only_the_last_tick() {
    let (b, id, a, _) = two_agents();
    let claim = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
    b.pass(20 * MINUTE);
    let before = (claim_times(&b, claim), session_times(&b, &a.session));
    for small in [-1, -GAP] {
        b.sleep(small);
        b.store.tick().unwrap();
        assert_eq!(last_tick(&b), b.clock.now());
        assert_eq!(
            (claim_times(&b, claim), session_times(&b, &a.session)),
            before,
            "{small}"
        );
    }
}

#[test]
fn small_corrections_do_not_keep_a_dead_agents_claim() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    // A second back every minute, so the limit comes half a minute later.
    for _ in 0..32 {
        b.pass(MINUTE);
        b.sleep(-1000);
        b.store.tick().unwrap();
    }
    assert!(!held(&b, &id));
    assert_eq!(reasons(&b), [Some("quiet".into())]);
}

#[test]
fn an_agent_gone_before_the_sleep_stays_gone() {
    // Back by less than it was gone for, and by more.
    for jump in [9 * HOUR, -2 * HOUR, -9 * HOUR] {
        let (b, id, a, _) = two_agents();
        b.pass(5 * HOUR);
        let heard = session_times(&b, &a.session).0;
        b.sleep(jump);
        // The first call after waking, and again once it has been noticed.
        for _ in 0..2 {
            b.store
                .end_claim(&owner_ctx(), &id, Some(a.id), b.shown(&id).as_ref())
                .unwrap();
            assert!(only_waits(&b, &id), "{jump}");
        }
        assert_eq!(session_times(&b, &a.session).0, heard, "{jump}");
        // So its name is free to sign on somewhere else.
        let there = on(folder(&b, "elsewhere"));
        b.store.sign_on(&crew_ctx(a.id, None), there).unwrap();
        assert_eq!(events(&b, "session.lapse").len(), 1, "{jump}");
    }
}

#[test]
fn an_agent_within_its_limit_at_the_last_tick_is_renewed() {
    for (quiet, renewed) in [(QUIET, true), (QUIET + 1, false)] {
        for jump in [9 * HOUR, -9 * HOUR] {
            let (b, id, a, _) = two_agents();
            b.pass(quiet);
            b.sleep(jump);
            b.store
                .end_claim(&owner_ctx(), &id, Some(a.id), b.shown(&id).as_ref())
                .unwrap();
            assert_eq!(held(&b, &id), renewed, "{quiet} {jump}");
            let whole = session_times(&b, &a.session).2 == b.clock.now() + QUIET;
            assert_eq!(whole, renewed, "{quiet} {jump}");
        }
    }
}

#[test]
fn waking_never_shortens_a_limit() {
    // Its hooks are heard since its last sign, so the short limit is the one from now on.
    let heard = |jump: i64| {
        let b = Bench::quick();
        let id = b.issue("An issue");
        let a = agent_with(&b, "agent-a", &[], false, false);
        let claim = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
        let before = claim_times(&b, claim).2;
        assert_eq!(before, b.clock.now() + QUIET_UNSEEN);
        seed(&b, "UPDATE sessions SET hooked = 1");
        b.sleep(jump);
        b.store.tick().unwrap();
        let after = (claim_times(&b, claim).2, session_times(&b, &a.session).2);
        (before, after, b.clock.now())
    };
    let (before, after, _) = heard(GAP + 1);
    assert_eq!(after, (before, before));
    // Once the old time is the shorter one, the new one counts.
    let (_, after, now) = heard(9 * HOUR);
    assert_eq!(after, (now + QUIET, now + QUIET));
    // A clock that went back leaves the old time meaning nothing.
    let (_, after, now) = heard(-9 * HOUR);
    assert_eq!(after, (now + QUIET, now + QUIET));
}

#[test]
fn waking_gives_claims_and_sessions_a_whole_new_limit() {
    for jump in [9 * HOUR, -9 * HOUR] {
        let (b, id, a, _) = two_agents();
        let unseen_issue = b.issue("Another");
        let unseen = agent_with(&b, "agent-b", &[], false, false);
        let seen_claim = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
        let unseen_claim = b
            .store
            .claim(&unseen.ctx(), &unseen_issue, false, &[])
            .unwrap()
            .claim;
        let heard = b.clock.now();
        b.pass(20 * MINUTE);
        b.sleep(jump);
        b.store.tick().unwrap();

        // Nobody was heard from, so the times say nothing of the kind.
        let now = b.clock.now();
        let moved = if jump > 0 {
            now - 20 * MINUTE
        } else {
            heard.min(now)
        };
        for (times, limit) in [
            (claim_times(&b, seen_claim), QUIET),
            (session_times(&b, &a.session), QUIET),
            (claim_times(&b, unseen_claim), QUIET_UNSEEN),
            (session_times(&b, &unseen.session), QUIET_UNSEEN),
        ] {
            assert_eq!(times, (heard, moved, now + limit), "{jump}");
        }
        assert_eq!(view(&b, &id).claim.unwrap().last_heard, heard);

        // A session is on shift as long as its claims would last.
        let sign_on_elsewhere = || {
            b.store
                .sign_on(&crew_ctx(a.id, None), on(folder(&b, "elsewhere")))
        };
        b.pass(QUIET);
        assert!(held(&b, &id));
        assert_eq!(stood_down(sign_on_elsewhere()).0, StandDownCode::NameInUse);
        b.pass(1);
        assert!(!held(&b, &id));
        assert!(held(&b, &unseen_issue));
        sign_on_elsewhere().unwrap();
    }
}

#[test]
fn a_refusal_after_waking_says_when_the_agent_was_really_heard_from() {
    let (b, id, a, z) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.sleep(9 * HOUR);
    let (_, message, _) = stood_down(b.store.claim(&z.ctx(), &id, false, &[]));
    assert!(message.contains("last heard from 9 hours ago"), "{message}");
}

#[test]
fn a_time_from_before_the_clock_went_back_is_called_unknown() {
    let unknown = "at an unknown time (the clock was changed)";
    let (b, id, a, z) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(29 * MINUTE);
    b.sleep(-3 * HOUR);
    let (_, message, _) = stood_down(b.store.claim(&z.ctx(), &id, false, &[]));
    assert!(
        message.contains(&format!("claimed {unknown} and last heard from {unknown}.")),
        "{message}"
    );
    let elsewhere = b
        .store
        .sign_on(&crew_ctx(a.id, None), on(folder(&b, "elsewhere")));
    let (_, message, _) = stood_down(elsewhere);
    assert!(
        message.contains(&format!("last heard from {unknown}.")),
        "{message}"
    );

    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    b.sleep(-3 * HOUR);
    let (_, message, _) = stood_down(b.store.unclaim(&a.ctx(), &id, None));
    assert!(
        message.contains(&format!("ended {unknown}: you let it go.")),
        "{message}"
    );
}

#[test]
fn an_ended_claim_gets_no_new_limit_from_waking() {
    let (b, id, a, _) = two_agents();
    let claim = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
    b.store.sign_off(&a.ctx()).unwrap();
    let before = (claim_times(&b, claim), session_times(&b, &a.session));
    b.sleep(9 * HOUR);
    b.store.tick().unwrap();
    assert_eq!(
        (claim_times(&b, claim), session_times(&b, &a.session)),
        before
    );
    assert!(!held(&b, &id));
}

#[test]
fn the_housekeeping_stays_when_the_request_is_refused() {
    let refused = |b: &Bench| {
        let result = b.store.comment(&owner_ctx(), "TST-99", "a comment");
        assert!(matches!(result, Err(CoreError::NotFound(_))));
    };
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();

    b.sleep(9 * HOUR);
    refused(&b);
    assert_eq!(last_tick(&b), b.clock.now());
    let gaps = events(&b, "clock.gap");
    assert_eq!(gaps.len(), 1);
    assert_eq!(gaps[0].actor, "system");

    b.pass(QUIET);
    b.sleep(1);
    assert!(held(&b, &id));
    refused(&b);
    assert!(!held(&b, &id));
    let ended = events(&b, "claim.end");
    assert_eq!(ended.len(), 1);
    assert_eq!(ended[0].actor, "system");
    assert_eq!(ended[0].after["reason"], "quiet");
}

// ---- Signs of life ----

#[test]
fn every_sign_keeps_the_claims_going_and_only_running_is_not_progress() {
    for sign in EVERY_SIGN {
        let (b, id, a, z) = two_agents();
        let second = b.issue("Another");
        let theirs = b.issue("Someone else's");
        let first = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
        let second = b.store.claim(&a.ctx(), &second, false, &[]).unwrap().claim;
        let theirs = b.store.claim(&z.ctx(), &theirs, false, &[]).unwrap().claim;
        let start = b.clock.now();
        b.pass(20 * MINUTE);
        let before = event_count(&b);
        b.store.heard(&a.session, sign).unwrap();

        let now = b.clock.now();
        let moved = if sign == Sign::Running { start } else { now };
        let fresh = (now, moved, now + QUIET);
        assert_eq!(session_times(&b, &a.session), fresh, "{sign:?}");
        assert_eq!(claim_times(&b, first), fresh, "{sign:?}");
        assert_eq!(claim_times(&b, second), fresh, "{sign:?}");
        let untouched = (start, start, start + QUIET);
        assert_eq!(claim_times(&b, theirs), untouched, "{sign:?}");
        assert_eq!(session_times(&b, &z.session), untouched, "{sign:?}");
        assert_eq!(event_count(&b), before, "a sign isn't history");
    }
}

#[test]
fn any_request_from_its_session_is_a_sign_of_life() {
    let (b, id, a, _) = two_agents();
    let claim = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
    b.pass(20 * MINUTE);
    b.store.comment(&a.ctx(), &id, "still here").unwrap();
    let now = b.clock.now();
    assert_eq!(claim_times(&b, claim), (now, now, now + QUIET));
    assert_eq!(session_times(&b, &a.session), (now, now, now + QUIET));
}

#[test]
fn a_refused_request_is_still_a_sign_of_life() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(20 * MINUTE);
    let refused = b.store.comment(&a.ctx(), "TST-99", "a comment");
    assert!(matches!(refused, Err(CoreError::NotFound(_))));
    b.pass(20 * MINUTE);
    assert!(held(&b, &id));
}

#[test]
fn a_request_that_is_not_from_its_own_session_is_no_sign() {
    let (b, id, a, z) = two_agents();
    let claim = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
    let before = (claim_times(&b, claim), session_times(&b, &a.session));
    b.pass(MINUTE);
    let owner = Ctx {
        session: Some(a.session.clone()),
        ..owner_ctx()
    };
    for ctx in [
        crew_ctx(z.id, Some(&a.session)),
        crew_ctx(a.id, None),
        owner,
        owner_ctx(),
    ] {
        b.store.comment(&ctx, &id, "a comment").unwrap();
        assert_eq!(
            (claim_times(&b, claim), session_times(&b, &a.session)),
            before,
            "{ctx:?}"
        );
    }
}

#[test]
fn a_repeated_request_gets_its_first_reply_and_is_no_sign() {
    let (b, id, a, _) = two_agents();
    let ctx = a.ctx();
    let first = b.store.claim(&ctx, &id, false, &[]).unwrap();
    b.pass(20 * MINUTE);
    let again = b.store.claim(&ctx, &id, false, &[]).unwrap();
    assert_eq!(again.claim, first.claim);
    assert!(!again.already_yours);
    b.pass(11 * MINUTE);
    assert!(!held(&b, &id));
}

#[test]
fn a_sign_after_the_limit_brings_nothing_back() {
    for sign in EVERY_SIGN {
        let (b, id, a, _) = two_agents();
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        b.pass(QUIET);
        // Past the limit, with no tick to notice it before the sign comes.
        b.sleep(1);
        assert!(held(&b, &id));
        b.store.heard(&a.session, sign).unwrap();
        assert!(!held(&b, &id), "{sign:?}");
        assert_eq!(reasons(&b), [Some("quiet".into())]);
        // The session goes on, and can claim again.
        assert_eq!(session_times(&b, &a.session).0, b.clock.now());
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        assert!(held(&b, &id));
    }
}

#[test]
fn a_sign_right_after_waking_finds_the_claim_alive() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.sleep(9 * HOUR);
    b.store.heard(&a.session, Sign::Hook).unwrap();
    assert!(held(&b, &id));
    assert_eq!(events(&b, "clock.gap").len(), 1);
}

#[test]
fn an_ended_session_is_never_brought_back() {
    let (b, id, a, _) = two_agents();
    let claim = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
    b.store.sign_off(&a.ctx()).unwrap();
    let before = (claim_times(&b, claim), session_times(&b, &a.session));
    let rows = claims(&b);
    b.pass(MINUTE);
    for sign in EVERY_SIGN {
        b.store.heard(&a.session, sign).unwrap();
    }
    b.store.comment(&a.ctx(), &id, "one more thing").unwrap();
    assert_eq!(
        (claim_times(&b, claim), session_times(&b, &a.session)),
        before
    );
    assert_eq!(claims(&b), rows);
    assert!(!one::<bool>(
        &b,
        "SELECT ended_at IS NULL FROM sessions WHERE id = ?1",
        [&a.session]
    ));
}

#[test]
fn an_ended_claim_stays_as_it_was_while_its_session_goes_on() {
    let (b, id, a, _) = two_agents();
    let second = b.issue("Another");
    let ended = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
    let live = b.store.claim(&a.ctx(), &second, false, &[]).unwrap().claim;
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let before = claim_times(&b, ended);
    b.pass(MINUTE);
    for sign in EVERY_SIGN {
        b.store.heard(&a.session, sign).unwrap();
    }
    b.sleep(9 * HOUR);
    b.store.tick().unwrap();
    assert_eq!(claim_times(&b, ended), before);
    assert!(!held(&b, &id));
    assert_eq!(claim_times(&b, live).2, b.clock.now() + QUIET);
}

#[test]
fn a_sign_from_an_unknown_session_is_not_found() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.sleep(MINUTE);
    let unknown = b.store.heard("nothing", Sign::Hook);
    assert!(matches!(unknown, Err(CoreError::NotFound(_))));
    // The housekeeping that came first stays.
    assert_eq!(last_tick(&b), b.clock.now());
}

#[test]
fn signing_on_again_in_the_same_place_keeps_the_claims() {
    let (b, id, a, _) = two_agents();
    let claim = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
    b.pass(20 * MINUTE);
    // Now with nothing to see it by, so its limit is the long one.
    let again = SignOn {
        hooked: false,
        ..on(own_folder(&b, &a))
    };
    let session = b.store.sign_on(&crew_ctx(a.id, None), again).unwrap();
    assert_eq!(session, a.session);
    let now = b.clock.now();
    let fresh = (now, now, now + QUIET_UNSEEN);
    assert_eq!(claim_times(&b, claim), fresh);
    assert_eq!(session_times(&b, &session), fresh);
}

#[test]
fn signing_on_somewhere_else_is_no_sign_for_the_old_session() {
    let (b, id, a, _) = two_agents();
    let claim = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
    let before = (claim_times(&b, claim), session_times(&b, &a.session));
    b.pass(20 * MINUTE);
    // Even if the request says it comes from that session.
    let refused = b.store.sign_on(&a.ctx(), on(folder(&b, "elsewhere")));
    let (code, message, _) = stood_down(refused);
    assert_eq!(code, StandDownCode::NameInUse);
    assert!(message.contains("20 minutes ago"), "{message}");
    assert_eq!(
        (claim_times(&b, claim), session_times(&b, &a.session)),
        before
    );
}

#[test]
fn running_quiet_begins_just_past_the_long_limit() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    only_running(&b, &a, QUIET_UNSEEN);
    assert!(!running_quiet(&b, &id));
    b.pass(1);
    assert!(running_quiet(&b, &id));
    // Anything but running ends the quiet.
    b.store.heard(&a.session, Sign::FileChange).unwrap();
    assert!(!running_quiet(&b, &id));
}

#[test]
fn sleep_does_not_count_as_running_quiet() {
    for jump in [9 * HOUR, -9 * HOUR] {
        let (b, id, a, _) = two_agents();
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        only_running(&b, &a, HOUR);
        b.sleep(jump);
        // Looked at before anything has noticed, and after.
        assert!(!running_quiet(&b, &id), "{jump}");
        b.store.tick().unwrap();
        assert!(!running_quiet(&b, &id), "{jump}");
        // The hour before a sleep still counts. After the clock went back, the
        // time before it can't be told, so the two hours start again.
        let rest = if jump > 0 { HOUR } else { 2 * HOUR };
        only_running(&b, &a, rest);
        assert!(!running_quiet(&b, &id), "{jump}");
        b.pass(1);
        assert!(running_quiet(&b, &id), "{jump}");
    }
}

#[test]
fn a_short_step_back_does_not_hide_that_it_is_quiet() {
    // A correction, and the shortest step that counts as more.
    for back in [-1, -GAP - 1] {
        let (b, id, a, _) = two_agents();
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        only_running(&b, &a, 3 * HOUR);
        b.sleep(back);
        b.store.tick().unwrap();
        assert!(running_quiet(&b, &id), "{back}");
    }
}

// ---- Claiming ----

#[test]
fn only_a_crew_member_on_shift_can_claim() {
    let (b, id, a, z) = two_agents();
    let as_actor = |actor| Ctx {
        actor,
        ..owner_ctx()
    };
    let owner = forbidden(b.store.claim(&owner_ctx(), &id, false, &[]));
    assert!(owner.contains("status"), "{owner}");
    forbidden(b.store.claim(&as_actor(Actor::System), &id, false, &[]));
    forbidden(b.store.claim(&as_actor(Actor::ReadOnly), &id, false, &[]));

    b.store.sign_off(&z.ctx()).unwrap();
    for ctx in [
        crew_ctx(a.id, None),
        crew_ctx(a.id, Some("nothing")),
        crew_ctx(z.id, Some(&a.session)),
        z.ctx(),
    ] {
        let message = invalid(b.store.claim(&ctx, &id, false, &[]));
        assert!(message.contains("Sign on"), "{message}");
    }
    assert!(claims(&b).is_empty());
    assert_eq!(view(&b, &id).status_kind, "todo");
}

#[test]
fn a_finished_issue_cannot_be_claimed() {
    let (b, id, a, _) = two_agents();
    for (kind, says) in [
        ("done", "TST-1 is already done."),
        ("canceled", "TST-1 is already canceled."),
        ("duplicate", "TST-1 is already marked as a duplicate."),
    ] {
        set_status(&b, &id, kind);
        assert_eq!(invalid(b.store.claim(&a.ctx(), &id, true, &[])), says);
    }
    let unknown = b.store.claim(&a.ctx(), "TST-99", false, &[]);
    assert!(matches!(unknown, Err(CoreError::NotFound(_))));
    assert!(claims(&b).is_empty());
}

#[test]
fn the_reasons_to_refuse_come_in_order() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (id, blocker) = (b.issue("An issue"), b.issue("Blocks it"));
    b.store
        .relate(&owner_ctx(), &blocker, "blocks", &id)
        .unwrap();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-z", "two");
    let outsider = agent_with(&b, "agent-b", &["OTH"], true, false);
    b.store.claim(&a.ctx(), &id, true, &[]).unwrap();
    // Taken comes before blocked, and `anyway` doesn't get round it.
    for anyway in [false, true] {
        let (code, ..) = stood_down(b.store.claim(&z.ctx(), &id, anyway, &[]));
        assert_eq!(code, StandDownCode::Claimed);
    }
    // Yours comes before blocked.
    assert!(
        b.store
            .claim(&a.ctx(), &id, false, &[])
            .is_ok_and(|reply| reply.already_yours)
    );
    // The team comes before taken and before finished.
    let wrong_team = || stood_down(b.store.claim(&outsider.ctx(), &id, false, &[])).0;
    assert_eq!(wrong_team(), StandDownCode::WrongTeam);
    set_status(&b, &id, "done");
    assert_eq!(wrong_team(), StandDownCode::WrongTeam);
    // Finished comes before blocked.
    assert!(invalid(b.store.claim(&z.ctx(), &id, false, &[])).contains("already done"));
}

#[test]
fn only_backlog_can_be_claimed_before_to_do() {
    let (b, _, a, _) = two_agents();
    seed(&b, "UPDATE statuses SET hidden = 0");
    for kind in ["triage", "backlog"] {
        let id = b.issue(kind);
        set_status(&b, &id, kind);
        if kind == "triage" {
            for anyway in [false, true] {
                assert!(matches!(
                    b.store.claim(&a.ctx(), &id, anyway, &[]),
                    Err(CoreError::StandDown { .. })
                ));
            }
            continue;
        }
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        assert_eq!(view(&b, &id).status_kind, "progress", "{kind}");
    }
}

#[test]
fn a_rule_moves_an_issue_even_to_a_hidden_status() {
    let (b, id, a, _) = two_agents();
    seed(
        &b,
        "UPDATE statuses SET hidden = 1 WHERE kind IN ('todo', 'progress')",
    );
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert_eq!(view(&b, &id).status_kind, "progress");
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(view(&b, &id).status_kind, "todo");
    // A person still can't choose one.
    let message = invalid(b.store.set_status(&owner_ctx(), &id, "progress"));
    assert!(message.contains("hidden"), "{message}");
}

#[test]
fn a_stuck_issue_can_be_claimed_and_stays_stuck() {
    let (b, id, a, _) = two_agents();
    seed(
        &b,
        "UPDATE issues SET stuck_reason = 'waiting for a part', stuck_at = 1",
    );
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let v = view(&b, &id);
    assert!(v.claim.is_some());
    assert_eq!(v.stuck.as_deref(), Some("waiting for a part"));
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert!(view(&b, &id).stuck.is_some());
}

#[test]
fn paths_overlap_when_one_is_or_holds_the_other() {
    for (mine, theirs, meet) in [
        ("src/a.rs", "src/a.rs", Some("src/a.rs")),
        ("./src/a.rs", "src/a.rs", Some("src/a.rs")),
        ("src/", "src/a.rs", Some("src/a.rs")),
        ("src/a.rs", "./src", Some("src/a.rs")),
        ("src/deep/", "src", Some("src/deep")),
        (".", "src/a.rs", Some("src/a.rs")),
        ("./", ".", Some(".")),
        ("src/a.rs", "src/b.rs", None),
        ("src/a", "src/ab", None),
        ("a.rs", "src/a.rs", None),
    ] {
        assert_meet(mine, theirs, meet);
    }
}

#[test]
fn two_dots_in_a_path_are_resolved_by_the_text_alone() {
    for (mine, theirs, meet) in [
        ("src/../Cargo.toml", "Cargo.toml", Some("Cargo.toml")),
        ("a/c/d.rs", "a/b/../c", Some("a/c/d.rs")),
        ("src", "src/x/../a.rs", Some("src/a.rs")),
        ("a/b/../c/", "a", Some("a/c")),
        ("a/..", "src/a.rs", Some("src/a.rs")),
        ("a/..", ".", Some(".")),
        ("../x", "x", None),
        ("a/../../x", "x", None),
        ("a/../../x", "../x", Some("../x")),
        ("../../x", "x", None),
        ("/../x", "/x", Some("/x")),
    ] {
        assert_meet(mine, theirs, meet);
    }
}

/// What the overlap shows when two agents have issues that touch these paths.
fn assert_meet(mine: &str, theirs: &str, meet: Option<&str>) {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-z", "two"));
    let their_issue = issue_touching(&b, "TST", &[theirs]);
    let my_issue = issue_touching(&b, "TST", &[mine]);
    b.store.claim(&z.ctx(), &their_issue, false, &[]).unwrap();
    let reply = b.store.claim(&a.ctx(), &my_issue, false, &[]).unwrap();
    let files: Vec<&str> = reply
        .overlaps
        .iter()
        .flat_map(|overlap| overlap.files.iter().map(String::as_str))
        .collect();
    assert_eq!(files, Vec::from_iter(meet), "{mine} and {theirs}");
}

#[test]
fn only_live_claims_in_the_same_team_overlap() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-z", "two"));
    let _nobody_has_it = issue_touching(&b, "TST", &["src"]);
    let let_go = issue_touching(&b, "TST", &["src"]);
    let other_team = issue_touching(&b, "OTH", &["src"]);
    let their_own = issue_touching(&b, "TST", &["src/b.rs", "src/a.rs", "./src/a.rs"]);
    let mine = issue_touching(&b, "TST", &["src", "src/a.rs"]);
    b.store.claim(&z.ctx(), &let_go, false, &[]).unwrap();
    b.store.unclaim(&z.ctx(), &let_go, None).unwrap();
    b.store.claim(&z.ctx(), &other_team, false, &[]).unwrap();
    // One of the agent's own counts as well.
    b.store.claim(&a.ctx(), &their_own, false, &[]).unwrap();
    let reply = b.store.claim(&a.ctx(), &mine, false, &[]).unwrap();
    assert_eq!(
        reply.overlaps,
        [Overlap {
            real: false,
            issue: their_own,
            files: vec!["src/a.rs".into(), "src/b.rs".into()],
            outside: false,
        }]
    );
}

#[test]
fn the_latest_handoff_comes_with_the_claim() {
    let (b, id, a, z) = two_agents();
    let first = b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert_eq!(first.handoffs, []);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    // Written later, on a clock that has gone back since.
    seed(
        &b,
        "INSERT INTO handoffs(issue_id, tried, works, next, branch, at, author)
         VALUES(1, 'one way', 'half of it', 'the rest', 'a-branch', 5, 'owner')",
    );
    let reply = b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    let handoff = reply.handoffs[0].clone();
    assert_eq!(handoff.tried, "one way");
    assert_eq!(handoff.works, "half of it");
    assert_eq!(handoff.next, "the rest");
    assert_eq!(handoff.branch.as_deref(), Some("a-branch"));
    assert_eq!(handoff.at, 5);
    assert!(!handoff.automatic);
    assert_eq!(view(&b, &id).handoffs, [handoff]);
    let other = b.issue("Another");
    assert_eq!(view(&b, &other).handoffs, []);
}

#[test]
fn an_automatic_handoff_never_hides_what_an_agent_wrote() {
    let (b, id, a, z) = two_agents();
    let write = |claim: i64, next: &str| {
        seed(
            &b,
            &format!(
                "INSERT INTO handoffs(issue_id, claim_id, next, at, author)
                 VALUES(1, {claim}, '{next}', 1, 'owner')"
            ),
        );
    };
    // What the next agent gets, and what everybody sees.
    let next_agent = |agent: &Agent| {
        let reply = b.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
        assert_eq!(reply.handoffs, view(&b, &id).handoffs);
        reply
    };
    let said = |found: &[Handoff]| -> Vec<(bool, String)> {
        found
            .iter()
            .map(|h| (h.automatic, h.next.clone()))
            .collect()
    };
    let note = |next: &str| (false, next.to_owned());
    let silent = (true, String::new());

    let first = next_agent(&a);
    assert_eq!(first.handoffs, []);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    // Nobody has written one yet.
    let second = next_agent(&a);
    assert_eq!(said(&second.handoffs), std::slice::from_ref(&silent));
    write(second.claim, "older notes");
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let third = next_agent(&a);
    write(third.claim, "the notes");
    b.store.unclaim(&a.ctx(), &id, None).unwrap();

    let fourth = next_agent(&z);
    assert_eq!(
        said(&fourth.handoffs),
        [note("the notes"), note("older notes")]
    );
    // Two agents in a row leave without writing any. The latest of those is
    // shown, and nothing else that says nothing.
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.sign_off(&z.ctx()).unwrap();
    let last = next_agent(&a);
    assert_eq!(
        said(&last.handoffs),
        [silent, note("the notes"), note("older notes")]
    );
}

#[test]
fn the_reason_for_letting_go_reaches_whoever_takes_it_next() {
    let (b, id, a, z) = two_agents();
    let let_go = |agent: &Agent, reason: Option<&str>| {
        b.store.unclaim(&agent.ctx(), &id, reason).unwrap();
        view(&b, &id).handoffs
    };
    let claim = |agent: &Agent| b.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
    // Nothing else was said.
    claim(&a);
    let handoffs = let_go(&a, Some(" It needs two screens.\n"));
    assert_eq!(handoffs.len(), 1);
    assert_eq!(handoffs[0].reason.as_deref(), Some("It needs two screens."));
    assert!(handoffs[0].automatic && handoffs[0].says_something());
    assert_eq!(handoffs[0].tried, "");
    assert_eq!(claim(&z).handoffs, handoffs);
    // Together with what the agent said before. Without a reason there is none.
    b.store.comment(&z.ctx(), &id, "One is enough.").unwrap();
    let handoffs = let_go(&z, Some("No time."));
    assert_eq!(handoffs[0].tried, "One is enough.");
    assert_eq!(handoffs[0].reason.as_deref(), Some("No time."));
    claim(&a);
    assert_eq!(let_go(&a, Some("  "))[0].reason, None);

    // An agent that wrote a handoff itself has the reason in that one, and what it
    // wrote stays as it is.
    let taken = claim(&a).claim;
    for next in ["older", "the rest"] {
        let new = NewHandoff {
            next: next.into(),
            ..NewHandoff::default()
        };
        b.store.handoff(&a.ctx(), &id, new).unwrap();
    }
    let handoffs = let_go(&a, Some("My shift ends."));
    let of_it = "SELECT count(*) FROM handoffs WHERE claim_id = ?1";
    assert_eq!(one::<i64>(&b, of_it, [taken]), 2);
    let said: Vec<_> = handoffs[..2]
        .iter()
        .map(|one| (one.next.as_str(), one.reason.as_deref(), one.automatic))
        .collect();
    let expected = [
        ("the rest", Some("My shift ends."), false),
        ("older", None, false),
    ];
    assert_eq!(said, expected);
}

#[test]
fn the_reason_for_letting_go_of_a_check_is_kept_too() {
    let (b, id, a, z) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    let let_go = |reason: Option<&str>| {
        assert_eq!(
            b.store.claim(&z.ctx(), &id, false, &[]).unwrap().kind,
            "check"
        );
        b.store.comment(&z.ctx(), &id, "I look at it.").unwrap();
        b.store.unclaim(&z.ctx(), &id, reason).unwrap();
        view(&b, &id).handoffs
    };
    // A check leaves the work as it was, so without a reason there is nothing to say.
    assert_eq!(let_go(None), []);
    // With one it has to be plain that nobody gave up the work.
    let handoffs = let_go(Some("I have no iPad."));
    assert_eq!(handoffs.len(), 1);
    let handoff = &handoffs[0];
    let of_the_check = "Only the check was let go, not the work: I have no iPad.";
    assert_eq!(handoff.reason.as_deref(), Some(of_the_check));
    assert_eq!((handoff.tried.as_str(), &handoff.branch), ("", &None));
    // The history has the agent's words as they were.
    let ended = events(&b, "claim.end");
    assert_eq!(ended.last().unwrap().after["words"], "I have no iPad.");
    // The same if it wrote a handoff itself.
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    let new = NewHandoff {
        next: "try it on an iPad".into(),
        ..NewHandoff::default()
    };
    b.store.handoff(&z.ctx(), &id, new).unwrap();
    b.store
        .unclaim(&z.ctx(), &id, Some("I have no iPad."))
        .unwrap();
    let handoff = &view(&b, &id).handoffs[0];
    assert_eq!(handoff.next, "try it on an iPad");
    assert_eq!(handoff.reason.as_deref(), Some(of_the_check));
    // Also a reason as long as one can be.
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    let longest = "x".repeat(100_000);
    b.store.unclaim(&z.ctx(), &id, Some(&longest)).unwrap();
    let reason = view(&b, &id).handoffs[0].reason.clone().unwrap();
    assert!(reason.starts_with("Only the check") && reason.ends_with(&longest));
    b.store.brief(&z.ctx(), &id, None).unwrap();
    // It isn't work on the issue, so the same agent may still check it.
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, true, "Good.").unwrap();
}

// ---- Ending ----

/// One way for `a`'s claim to end, given somebody else who is on shift.
type Way = fn(&Bench, &str, &Agent, &Agent);

fn take_over(b: &Bench, agent: &Agent, place: &str) -> Agent {
    let on = SignOn {
        take_over: true,
        ..on(folder(b, place))
    };
    let session = b.store.sign_on(&crew_ctx(agent.id, None), on).unwrap();
    Agent {
        id: agent.id,
        key: agent.key.clone(),
        session,
    }
}

/// The owner gives an agent an issue late in its session's limit, so the claim
/// outlives the session. Then the agent signs on somewhere else.
fn lapse(b: &Bench, id: &str, a: &Agent, _: &Agent) {
    b.store.unclaim(&a.ctx(), id, None).unwrap();
    b.pass(25 * MINUTE);
    b.store
        .end_claim(&owner_ctx(), id, Some(a.id), b.shown(id).as_ref())
        .unwrap();
    b.pass(6 * MINUTE);
    assert_eq!(holder(b, id).as_deref(), Some("agent-a"));
    b.store
        .sign_on(&crew_ctx(a.id, None), on(folder(b, "elsewhere")))
        .unwrap();
}

#[test]
fn every_way_of_ending_says_why_and_leaves_a_handoff() {
    let ways: [(&str, &str, Way); 8] = [
        ("quiet", "todo", |b, _, _, _| b.pass(QUIET + MINUTE)),
        ("unclaimed", "todo", |b, id, a, _| {
            b.store.unclaim(&a.ctx(), id, None).unwrap();
        }),
        ("signed off", "todo", |b, _, a, _| {
            b.store.sign_off(&a.ctx()).unwrap();
        }),
        ("taken over", "todo", |b, _, a, _| {
            take_over(b, a, "elsewhere");
        }),
        ("lapsed", "todo", lapse),
        ("owner", "todo", |b, id, _, _| {
            b.store
                .end_claim(&owner_ctx(), id, None, b.shown(id).as_ref())
                .unwrap();
        }),
        ("moved", "progress", |b, id, _, z| {
            b.store
                .end_claim(&owner_ctx(), id, Some(z.id), b.shown(id).as_ref())
                .unwrap();
        }),
        ("finished", "done", |b, id, _, _| set_status(b, id, "done")),
    ];
    for (reason, status, way) in ways {
        let (b, id, a, z) = two_agents();
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        way(&b, &id, &a, &z);

        let mine: Vec<Row> = claims(&b)
            .into_iter()
            .filter(|claim| claim.session == a.session)
            .collect();
        let claim = mine.last().unwrap();
        assert_eq!(claim.reason.as_deref(), Some(reason));
        assert!(claim.ended_at.is_some(), "{reason}");
        assert_eq!(view(&b, &id).status_kind, status, "{reason}");

        let ended: Vec<Event> = events(&b, "claim.end")
            .into_iter()
            .filter(|event| event.before["claim"] == json!(claim.id))
            .collect();
        assert_eq!(ended.len(), 1, "{reason}");
        assert_eq!(ended[0].issue, Some(1), "{reason}");
        assert_eq!(
            ended[0].before,
            json!({ "claim": claim.id, "crew": a.id, "session": a.session })
        );
        assert_eq!(ended[0].after, json!({ "reason": reason, "words": null }));

        let handoffs: i64 = one(
            &b,
            "SELECT count(*) FROM handoffs WHERE claim_id = ?1 AND issue_id = 1
                 AND automatic = 1 AND tried = '' AND works = '' AND next = ''",
            [claim.id],
        );
        assert_eq!(handoffs, 1, "{reason}");
    }
}

#[test]
fn a_claim_with_a_handoff_gets_no_automatic_one() {
    let (b, id, a, _) = two_agents();
    let claim = b.store.claim(&a.ctx(), &id, false, &[]).unwrap().claim;
    seed(
        &b,
        &format!(
            "INSERT INTO handoffs(issue_id, claim_id, next, at, author)
             VALUES(1, {claim}, 'the rest', 1, 'owner')"
        ),
    );
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(one::<i64>(&b, "SELECT count(*) FROM handoffs", []), 1);
    assert_eq!(view(&b, &id).handoffs[0].next, "the rest");
    // The next claim is another claim, and hasn't one yet.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(one::<i64>(&b, "SELECT count(*) FROM handoffs", []), 2);
    let v = view(&b, &id);
    assert!(v.handoffs[0].automatic);
    assert_eq!(v.handoffs[1].next, "the rest");
}

#[test]
fn finishing_an_issue_in_any_way_ends_its_claim() {
    for kind in ["done", "canceled", "duplicate"] {
        let (b, id, a, _) = two_agents();
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        set_status(&b, &id, kind);
        let v = view(&b, &id);
        assert_eq!(v.claim, None, "{kind}");
        assert_eq!(v.status_kind, kind);
        let (_, _, detail) = stood_down(b.store.unclaim(&a.ctx(), &id, None));
        assert_eq!(detail["finished"], true, "{kind}");
        // Somebody was at it, and may want to know why it is over.
        let says = format!("The owner moved it to \"{}\".", v.status);
        assert_eq!(v.handoffs[0].reason.as_deref(), Some(&*says));
        assert_eq!(reasons(&b), [Some("finished".into())]);
        // One who finishes it has nobody to tell.
        let own = b.issue("Another");
        let checks = "UPDATE issues SET proof_level = 'checks'";
        seed(&b, checks);
        b.store.claim(&a.ctx(), &own, false, &[]).unwrap();
        b.store.done(&a.ctx(), &own, "Did it.").unwrap();
        assert_eq!(view(&b, &own).handoffs, []);
        assert_eq!(reasons(&b).last(), Some(&Some("finished".into())));
    }
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    set_status(&b, &id, "review");
    assert!(held(&b, &id), "it is still being worked on");
    set_status(&b, &id, "backlog");
    assert!(!held(&b, &id), "nobody works on it there");
}

#[test]
fn letting_go_keeps_the_words_and_frees_the_issue() {
    let (b, id, a, z) = two_agents();
    for (given, kept) in [
        (Some("  too big for me  "), json!("too big for me")),
        (Some("   "), Value::Null),
        (None, Value::Null),
    ] {
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        b.store.unclaim(&a.ctx(), &id, given).unwrap();
        let ended = events(&b, "claim.end");
        assert_eq!(ended.last().unwrap().after["words"], kept);
    }
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
}

#[test]
fn only_the_holder_can_let_go() {
    let (b, id, a, z) = two_agents();
    let message = invalid(b.store.unclaim(&a.ctx(), &id, None));
    assert!(message.contains(&id), "{message}");
    let owner = forbidden(b.store.unclaim(&owner_ctx(), &id, None));
    assert!(owner.contains("owner"), "{owner}");

    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let (code, message, _) = stood_down(b.store.unclaim(&z.ctx(), &id, None));
    assert_eq!(code, StandDownCode::Claimed);
    assert!(message.contains("agent-a"), "{message}");

    b.pass(QUIET + MINUTE);
    b.pass(4 * MINUTE);
    let (code, message, detail) = stood_down(b.store.unclaim(&a.ctx(), &id, None));
    assert_eq!(code, StandDownCode::ClaimEnded);
    assert!(message.contains("4 minutes ago"), "{message}");
    assert!(message.contains("heard"), "{message}");
    assert!(message.contains("laim it again"), "{message}");
    assert_eq!(detail["reason"], "quiet");
    assert_eq!(detail["claim"], json!(claims(&b)[0].id));
    // It has never been this one's.
    invalid(b.store.unclaim(&z.ctx(), &id, None));
}

#[test]
fn an_agent_is_told_how_its_last_claim_ended() {
    let (b, id, a, z) = two_agents();
    // What it is told to do about it: claim it again, ask the owner first, or nothing.
    let told = |ctx: &Ctx, reason: &str, says: &str, to_do: &str| {
        let (code, message, detail) = stood_down(b.store.unclaim(ctx, &id, None));
        assert_eq!(code, StandDownCode::ClaimEnded);
        assert!(message.contains(says), "{message}");
        // Nobody can claim an issue that is finished. And what the owner took away isn't
        // taken back without a word to them, whichever way they took it.
        let advice = message.contains("claim it again first.");
        assert_eq!(advice, to_do == "claim", "{message}");
        let ask = message.ends_with(" Ask the owner before continuing.");
        assert_eq!(detail["can_claim"], to_do == "claim", "{message}");
        assert_eq!(ask, to_do == "ask", "{message}");
        // In all of these but "claim" it was the owner who ended it.
        assert_eq!(detail["by_owner"], to_do != "claim", "{message}");
        assert_eq!(detail["reason"], reason);
        assert_eq!(detail["ended_at"], json!(b.clock.now()));
        let rows = claims(&b);
        let mine = rows.iter().rfind(|row| row.session != z.session);
        assert_eq!(detail["claim"], json!(mine.unwrap().id));
    };
    let claim = |ctx: &Ctx| b.store.claim(ctx, &id, false, &[]).unwrap();

    claim(&a.ctx());
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    told(&a.ctx(), "unclaimed", "you let it go", "claim");
    claim(&a.ctx());
    b.store
        .end_claim(&owner_ctx(), &id, None, b.shown(&id).as_ref())
        .unwrap();
    told(&a.ctx(), "owner", "the owner ended it", "ask");
    claim(&a.ctx());
    b.store
        .end_claim(&owner_ctx(), &id, Some(z.id), b.shown(&id).as_ref())
        .unwrap();
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    told(&a.ctx(), "moved", "gave the issue to someone else", "ask");
    claim(&a.ctx());
    let newer = take_over(&b, &a, "elsewhere");
    told(&a.ctx(), "taken over", "you started a new session", "claim");
    claim(&newer.ctx());
    b.store.sign_off(&newer.ctx()).unwrap();
    told(&newer.ctx(), "signed off", "you signed off", "claim");
    let back = take_over(&b, &a, "elsewhere");
    claim(&back.ctx());
    set_status(&b, &id, "done");
    told(&back.ctx(), "finished", "the owner finished it", "nothing");
    // The owner opens it again. That is no word to whoever had it.
    set_status(&b, &id, "todo");
    told(&back.ctx(), "finished", "the owner finished it", "ask");
    // The owner takes it out of the work that is going on.
    claim(&back.ctx());
    set_status(&b, &id, "backlog");
    let another = "the issue was given another status";
    told(&back.ctx(), "new status", another, "ask");
    // What the owner has put back from the trash goes on.
    set_status(&b, &id, "todo");
    claim(&back.ctx());
    let held = nonlinear_core::ToTrash {
        kind: nonlinear_core::TrashKind::Issue,
        id: id.clone(),
        had: std::collections::BTreeMap::default(),
        held_by: b.shown(&id),
    };
    b.store.trash_all(&owner_ctx(), &[held]).unwrap();
    b.store
        .put_back(&owner_ctx(), nonlinear_core::TrashKind::Issue, &id)
        .unwrap();
    told(&back.ctx(), "trash", "the owner moved it to Trash", "claim");
    // And so does somebody whom the owner has brought back.
    claim(&back.ctx());
    let crew = a.id.to_string();
    let retire = nonlinear_core::ToTrash {
        kind: nonlinear_core::TrashKind::Crew,
        id: crew.clone(),
        had: b.shown_all(std::slice::from_ref(&id)),
        held_by: None,
    };
    b.store.trash_all(&owner_ctx(), &[retire]).unwrap();
    b.store
        .put_back(&owner_ctx(), nonlinear_core::TrashKind::Crew, &crew)
        .unwrap();
    told(&back.ctx(), "retired", "the owner retired you", "claim");
}

#[test]
fn an_old_session_cannot_act_on_a_newer_ones_claim() {
    let (b, id, a, _) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let newer = take_over(&b, &a, "elsewhere");
    let claim = b.store.claim(&newer.ctx(), &id, false, &[]).unwrap().claim;
    for (ctx, says) in [
        (a.ctx(), "Another session of yours"),
        (crew_ctx(a.id, None), "didn't say which session"),
    ] {
        let (code, message, detail) = stood_down(b.store.unclaim(&ctx, &id, None));
        assert_eq!(code, StandDownCode::ClaimEnded);
        assert!(message.contains(says), "{message}");
        assert_eq!(detail["claim"], json!(claim));
    }
    invalid(b.store.claim(&a.ctx(), &id, false, &[]));
    assert!(held(&b, &id));
    b.store.unclaim(&newer.ctx(), &id, None).unwrap();
}

#[test]
fn two_runs_of_one_agent_in_one_folder_never_share_a_claim() {
    let (b, id, _, z) = two_agents();
    let run = |name: &str, take_over: bool| {
        let on = SignOn {
            external_id: Some(name.into()),
            take_over,
            ..on(folder(&b, "shared"))
        };
        b.store.sign_on(&crew_ctx(z.id, None), on)
    };
    b.store.sign_off(&z.ctx()).unwrap();
    let from = |session: &str| crew_ctx(z.id, Some(session));
    let first = run("run-1", false).unwrap();
    b.store.claim(&from(&first), &id, false, &[]).unwrap();
    assert_eq!(stood_down(run("run-2", false)).0, StandDownCode::NameInUse);
    assert!(held(&b, &id));

    let second = run("run-2", true).unwrap();
    assert_eq!(reasons(&b), [Some("taken over".into())]);
    let reply = b.store.claim(&from(&second), &id, false, &[]).unwrap();
    assert!(!reply.already_yours);
    // The first run can't touch what the second has now.
    let (code, ..) = stood_down(b.store.unclaim(&from(&first), &id, None));
    assert_eq!(code, StandDownCode::ClaimEnded);
}

/// The owner gives a run an issue late in its session's limit, so the claim
/// outlives the session. Whoever signs on there next isn't handed it, unless
/// it is that same run.
#[test]
fn a_run_past_its_limit_leaves_no_claim_to_a_run_without_a_name() {
    for (next, keeps) in [(Some("run-1"), true), (None, false)] {
        let (b, id, _, z) = two_agents();
        b.store.sign_off(&z.ctx()).unwrap();
        let run = |name: Option<&str>| {
            let on = SignOn {
                external_id: name.map(Into::into),
                ..on(folder(&b, "shared"))
            };
            b.store.sign_on(&crew_ctx(z.id, None), on).unwrap()
        };
        run(Some("run-1"));
        b.pass(25 * MINUTE);
        b.store
            .end_claim(&owner_ctx(), &id, Some(z.id), b.shown(&id).as_ref())
            .unwrap();
        b.pass(6 * MINUTE);
        assert!(held(&b, &id));

        run(next);
        assert_eq!(held(&b, &id), keeps, "{next:?}");
        let reason = (!keeps).then(|| "lapsed".to_owned());
        assert_eq!(reasons(&b), [reason]);
    }
}

#[test]
fn only_the_owner_ends_or_moves_a_claim() {
    let (b, id, a, z) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let system = Ctx {
        actor: Actor::System,
        ..owner_ctx()
    };
    for ctx in [a.ctx(), z.ctx(), system] {
        forbidden(b.store.end_claim(&ctx, &id, None, b.shown(&id).as_ref()));
        forbidden(
            b.store
                .end_claim(&ctx, &id, Some(z.id), b.shown(&id).as_ref()),
        );
    }
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-a"));
}

#[test]
fn the_owner_is_told_when_there_is_nothing_to_end_or_nobody_to_move_it_to() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let id = b.issue("An issue");
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-z", "two");
    let outsider = agent_with(&b, "agent-b", &["OTH"], true, false);
    let end = |to: Option<i64>| {
        b.store
            .end_claim(&owner_ctx(), &id, to, b.shown(&id).as_ref())
    };

    assert!(invalid(end(None)).contains(&id));
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.sign_off(&z.ctx()).unwrap();
    let before = event_count(&b);
    assert!(matches!(end(Some(999)), Err(CoreError::NotFound(_))));
    let message = invalid(end(Some(outsider.id)));
    assert!(
        message.contains("agent-b") && message.contains("TST"),
        "{message}"
    );
    // To whoever has it already.
    end(Some(a.id)).unwrap();
    assert_eq!(event_count(&b), before);
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-a"));
    assert_eq!(claims(&b).len(), 1);
    // To one that isn't there: nobody works on it until then, so it doesn't look as if.
    end(Some(z.id)).unwrap();
    assert!(only_waits(&b, &id));
    assert_eq!(view(&b, &id).status_kind, "todo");
}

#[test]
fn the_owner_cannot_move_a_finished_issue() {
    let (b, id, a, _) = two_agents();
    for (kind, says) in [
        ("done", "already done"),
        ("canceled", "already canceled"),
        ("duplicate", "duplicate"),
    ] {
        set_status(&b, &id, kind);
        let message =
            invalid(
                b.store
                    .end_claim(&owner_ctx(), &id, Some(a.id), b.shown(&id).as_ref()),
            );
        assert!(message.contains(says), "{message}");
    }
    assert!(claims(&b).is_empty());
}

#[test]
fn the_owner_can_give_out_an_issue_nobody_has_even_a_blocked_one() {
    let (b, id, a, _) = two_agents();
    let blocker = b.issue("Blocks it");
    b.store
        .relate(&owner_ctx(), &blocker, "blocks", &id)
        .unwrap();
    b.store
        .end_claim(&owner_ctx(), &id, Some(a.id), b.shown(&id).as_ref())
        .unwrap();
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-a"));
    assert_eq!(view(&b, &id).status_kind, "progress");
    assert!(events(&b, "claim.override").is_empty());
    // It is the agent's own from then on.
    assert!(
        b.store
            .claim(&a.ctx(), &id, false, &[])
            .is_ok_and(|reply| reply.already_yours)
    );
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
}

#[test]
fn a_claim_the_owner_moves_gets_a_whole_limit_and_the_true_last_heard() {
    let (b, id, a, z) = two_agents();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let heard = session_times(&b, &z.session);
    b.pass(29 * MINUTE);
    b.store
        .end_claim(&owner_ctx(), &id, Some(z.id), b.shown(&id).as_ref())
        .unwrap();
    let now = b.clock.now();
    let moved = claims(&b).last().unwrap().id;
    assert_eq!(claim_times(&b, moved), (heard.0, now, now + QUIET));
    assert_eq!(session_times(&b, &z.session), heard);
    assert_eq!(view(&b, &id).claim.unwrap().since, now);

    b.pass(QUIET);
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-z"));
    b.pass(1);
    assert!(!held(&b, &id));
}

#[test]
fn a_claim_the_owner_moves_is_not_quiet_from_the_start() {
    let (b, id, a, z) = two_agents();
    only_running(&b, &z, 3 * HOUR);
    b.store.heard(&a.session, Sign::Command).unwrap();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .end_claim(&owner_ctx(), &id, Some(z.id), b.shown(&id).as_ref())
        .unwrap();
    assert!(!running_quiet(&b, &id));
    only_running(&b, &z, 2 * HOUR);
    assert!(!running_quiet(&b, &id));
    b.pass(1);
    assert!(running_quiet(&b, &id));
}

#[test]
fn the_owner_gives_nothing_to_an_agent_that_only_said_something() {
    let (b, id, a, z) = two_agents();
    let (other, third) = (b.issue("Another"), b.issue("A third one"));
    // What somebody else holds says nothing about it.
    b.store.claim(&z.ctx(), &third, false, &[]).unwrap();
    let a = b.unseen(&a);
    b.store
        .end_claim(&owner_ctx(), &id, Some(a.id), b.shown(&id).as_ref())
        .unwrap();
    assert!(only_waits(&b, &id));
    // With work of its own it is there.
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    b.store
        .end_claim(&owner_ctx(), &id, Some(a.id), b.shown(&id).as_ref())
        .unwrap();
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-a"));
}

#[test]
fn an_agent_past_its_limit_is_not_on_shift_until_it_is_heard_from() {
    let (b, id, a, _) = two_agents();
    b.pass(QUIET);
    b.store
        .end_claim(&owner_ctx(), &id, Some(a.id), b.shown(&id).as_ref())
        .unwrap();
    b.store
        .end_claim(&owner_ctx(), &id, None, b.shown(&id).as_ref())
        .unwrap();
    b.pass(1);
    b.store
        .end_claim(&owner_ctx(), &id, Some(a.id), b.shown(&id).as_ref())
        .unwrap();
    assert!(only_waits(&b, &id));
    b.store.heard(&a.session, Sign::Hook).unwrap();
    b.store
        .end_claim(&owner_ctx(), &id, Some(a.id), b.shown(&id).as_ref())
        .unwrap();
    assert!(held(&b, &id));
}

// ---- All at once, and in any order ----

/// The app asks this before it ends.
#[test]
fn agents_at_work_are_counted_once_each() {
    let b = Bench::quick();
    let count = || b.store.agents_at_work().unwrap();
    assert_eq!(count(), 0);
    let ids = [b.issue("one"), b.issue("two"), b.issue("three")];
    let (one, two) = (b.agent("agent-a", "x"), b.agent("agent-b", "y"));
    // On shift, and with nothing to do.
    assert_eq!(count(), 0);
    for id in &ids[..2] {
        b.store.claim(&one.ctx(), id, false, &[]).unwrap();
    }
    assert_eq!(count(), 1);
    b.store.claim(&two.ctx(), &ids[2], false, &[]).unwrap();
    assert_eq!(count(), 2);
    b.store.unclaim(&one.ctx(), &ids[0], None).unwrap();
    assert_eq!(count(), 2);
    b.store.unclaim(&one.ctx(), &ids[1], None).unwrap();
    assert_eq!(count(), 1);
}

#[test]
fn eight_agents_at_once_make_one_winner() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let names = ["a", "b", "c", "d", "e", "f", "g", "h"].map(|letter| format!("agent-{letter}"));
    let agents: Vec<Agent> = names.iter().map(|name| b.agent(name, "one")).collect();
    let together = Barrier::new(agents.len());
    let results: Vec<Result<ClaimReply, CoreError>> = thread::scope(|scope| {
        let threads: Vec<_> = agents
            .iter()
            .map(|agent| {
                scope.spawn(|| {
                    together.wait();
                    b.store.claim(&agent.ctx(), &id, false, &[])
                })
            })
            .collect();
        threads
            .into_iter()
            .map(|thread| thread.join().unwrap())
            .collect()
    });
    let winner = holder(&b, &id).unwrap();
    let mut won = 0;
    for (name, result) in names.iter().zip(results) {
        if result.is_ok() {
            won += 1;
            assert_eq!(*name, winner);
        } else {
            let (code, message, _) = stood_down(result);
            assert_eq!(code, StandDownCode::Claimed);
            assert!(message.contains(&winner), "{message}");
        }
    }
    assert_eq!(won, 1);
    assert_eq!(claims(&b).len(), 1);
}

/// The bench's ticks are this far apart.
const TICK: i64 = 30_000;

#[derive(Debug, Clone)]
enum Step {
    Claim(usize, usize),
    Unclaim(usize, usize),
    Heard(usize, Sign),
    /// The owner gives an issue to an agent.
    Move(usize, usize),
    /// So many ticks.
    Pass(i64),
    /// So many hours, forward or back. Whole hours, so that two in a row never
    /// add up to a jump too small to be noticed.
    Sleep(i64),
    /// The clock is set back by so many seconds, no more than the gap.
    Correct(i64),
}

fn step() -> impl Strategy<Value = Step> {
    let sign = prop::sample::select(EVERY_SIGN.to_vec());
    prop_oneof![
        5 => (0..4_usize, 0..3_usize).prop_map(|(agent, issue)| Step::Claim(agent, issue)),
        2 => (0..4_usize, 0..3_usize).prop_map(|(agent, issue)| Step::Unclaim(agent, issue)),
        4 => (0..4_usize, sign).prop_map(|(agent, sign)| Step::Heard(agent, sign)),
        3 => (0..4_usize, 0..3_usize).prop_map(|(agent, issue)| Step::Move(agent, issue)),
        5 => (1..=70_i64).prop_map(Step::Pass),
        2 => prop_oneof![1..=10_i64, -10..=-1_i64].prop_map(Step::Sleep),
        2 => (1..=GAP / 1000).prop_map(Step::Correct),
    ]
}

/// The test's own two clocks. Neither moves while the computer sleeps.
#[derive(Debug, Clone, Copy, Default)]
struct Awake {
    /// How long everybody has been awake.
    real: i64,
    /// The same as the computer's clock counts it, small corrections and all.
    shown: i64,
}

/// How long something has been quiet.
#[derive(Debug, Clone, Copy)]
struct Silence {
    /// When its limit last began, by `Awake::real`. It can't be over before a
    /// whole limit has passed since.
    began: i64,
    /// The latest that its limit can have begun, by `Awake::shown`. It must be
    /// over once a whole limit has passed since.
    latest: i64,
    limit: i64,
}

impl Silence {
    fn from(now: Awake, limit: i64) -> Silence {
        Silence {
            began: now.real,
            latest: now.shown,
            limit,
        }
    }

    /// A whole new limit begins at the first tick after waking, or before.
    fn slept(&mut self, now: Awake) {
        self.latest = self.latest.max(now.shown + TICK);
    }

    fn may_be_over(&self, now: Awake) -> bool {
        now.real - self.began > self.limit
    }

    fn must_be_over(&self, now: Awake) -> bool {
        now.shown - self.latest > self.limit
    }
}

/// What the test itself remembers about a claim that should be going on.
#[derive(Debug, Clone, Copy)]
struct Kept {
    claim: i64,
    agent: usize,
    silence: Silence,
}

fn live_claims(b: &Bench) -> Vec<(i64, i64, i64)> {
    b.store
        .read(|c| {
            let mut rows =
                c.prepare("SELECT issue_id, id, crew_id FROM claims WHERE ended_at IS NULL")?;
            let found = rows
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<Result<_, _>>()?;
            Ok(found)
        })
        .unwrap()
}

/// Runs the steps, and after each one compares what the store says with a
/// record that knows only who claimed what, and how long everybody was awake.
fn check(steps: &[Step]) -> Result<(), TestCaseError> {
    let b = Bench::quick();
    let issues = ["one", "two", "three"].map(|title| b.issue(title));
    // The last one has the long limit.
    let agents = [
        b.agent("agent-a", "one"),
        b.agent("agent-b", "one"),
        b.agent("agent-c", "one"),
        agent_with(&b, "agent-d", &[], false, false),
    ];
    let limits = [QUIET, QUIET, QUIET, QUIET_UNSEEN];

    let mut kept: [Option<Kept>; 3] = [None; 3];
    let mut had: HashSet<(usize, usize)> = HashSet::new();
    let mut now = Awake::default();
    // Each agent's session, which can run out while a claim goes on.
    let mut shifts = limits.map(|limit| Silence::from(now, limit));
    for step in steps {
        // A request is a sign of life too, whatever comes of it.
        if let Step::Claim(agent, _) | Step::Unclaim(agent, _) | Step::Heard(agent, _) = step {
            let fresh = Silence::from(now, limits[*agent]);
            // A file that changes never takes away what there was. After the clock was
            // set back, that can be more than a whole limit from now.
            let only_a_file = matches!(step, Step::Heard(_, Sign::FileChange));
            let from_now = |old: Silence| Silence {
                latest: if only_a_file {
                    old.latest.max(fresh.latest)
                } else {
                    fresh.latest
                },
                ..fresh
            };
            shifts[*agent] = from_now(shifts[*agent]);
            for claim in kept.iter_mut().flatten().filter(|c| c.agent == *agent) {
                claim.silence = from_now(claim.silence);
            }
        }
        match step {
            Step::Claim(agent, issue) => {
                let result = b
                    .store
                    .claim(&agents[*agent].ctx(), &issues[*issue], false, &[]);
                match kept[*issue] {
                    None => {
                        let reply = result.unwrap();
                        prop_assert!(!reply.already_yours);
                        had.insert((*agent, *issue));
                        kept[*issue] = Some(Kept {
                            claim: reply.claim,
                            agent: *agent,
                            silence: Silence::from(now, limits[*agent]),
                        });
                    }
                    Some(claim) if claim.agent == *agent => {
                        let reply = result.unwrap();
                        prop_assert!(reply.already_yours);
                        prop_assert_eq!(reply.claim, claim.claim);
                    }
                    Some(_) => prop_assert_eq!(stood_down(result).0, StandDownCode::Claimed),
                }
            }
            Step::Unclaim(agent, issue) => {
                let result = b
                    .store
                    .unclaim(&agents[*agent].ctx(), &issues[*issue], None);
                match kept[*issue] {
                    Some(claim) if claim.agent == *agent => {
                        result.unwrap();
                        kept[*issue] = None;
                    }
                    Some(_) => prop_assert_eq!(stood_down(result).0, StandDownCode::Claimed),
                    None if had.contains(&(*agent, *issue)) => {
                        prop_assert_eq!(stood_down(result).0, StandDownCode::ClaimEnded);
                    }
                    None => drop(invalid(result)),
                }
            }
            Step::Heard(agent, sign) => {
                b.store.heard(&agents[*agent].session, *sign).unwrap();
            }
            Step::Move(agent, issue) => {
                let to = agents[*agent].id;
                let result = b.store.end_claim(
                    &owner_ctx(),
                    &issues[*issue],
                    Some(to),
                    b.shown(&issues[*issue]).as_ref(),
                );
                let shift = shifts[*agent];
                match kept[*issue] {
                    // Already there, on shift or not.
                    Some(claim) if claim.agent == *agent => result.unwrap(),
                    _ => {
                        result.unwrap();
                        let moved = live_claims(&b)
                            .into_iter()
                            .find(|(at, ..)| usize::try_from(*at) == Ok(issue + 1));
                        if let Some(moved) = moved {
                            prop_assert!(
                                !shift.must_be_over(now),
                                "gone, yet on shift: {:?}",
                                shift
                            );
                            had.insert((*agent, *issue));
                            kept[*issue] = Some(Kept {
                                claim: moved.1,
                                agent: *agent,
                                silence: Silence::from(now, limits[*agent]),
                            });
                        } else {
                            // It waits for an agent that isn't there. Here it is free again at once.
                            prop_assert!(shift.may_be_over(now), "on shift, yet gone: {:?}", shift);
                            prop_assert!(only_waits(&b, &issues[*issue]));
                            b.store
                                .end_claim(&owner_ctx(), &issues[*issue], None, None)
                                .unwrap();
                            kept[*issue] = None;
                        }
                    }
                }
            }
            Step::Pass(ticks) => {
                b.pass(ticks * TICK);
                now.real += ticks * TICK;
                now.shown += ticks * TICK;
            }
            Step::Sleep(hours) => {
                b.sleep(hours * HOUR);
                for shift in &mut shifts {
                    // Whoever was gone before stays gone.
                    if !shift.must_be_over(now) {
                        shift.slept(now);
                    }
                }
                for claim in kept.iter_mut().flatten() {
                    claim.silence.slept(now);
                }
            }
            Step::Correct(seconds) => {
                b.sleep(-seconds * 1000);
                // Noticed at once, or two in a row could add up to more.
                b.store.tick().unwrap();
                now.shown -= seconds * 1000;
            }
        }

        let live = live_claims(&b);
        for (issue, kept) in (1_i64..).zip(&mut kept) {
            let there: Vec<_> = live.iter().filter(|(at, ..)| *at == issue).collect();
            prop_assert!(
                there.len() <= 1,
                "two live claims on one issue: {:?}",
                there
            );
            let Some(claim) = *kept else {
                prop_assert!(there.is_empty(), "should have ended: {:?}", there);
                continue;
            };
            if let Some((_, id, crew)) = there.first() {
                prop_assert_eq!((*id, *crew), (claim.claim, agents[claim.agent].id));
                prop_assert!(
                    !claim.silence.must_be_over(now),
                    "kept too long: {:?}",
                    claim
                );
            } else {
                prop_assert!(
                    claim.silence.may_be_over(now),
                    "ended too soon: {:?}",
                    claim
                );
                *kept = None;
            }
        }
    }
    Ok(())
}

/// A course that the random ones found once in a few thousand. The clock is set back by
/// half a minute, then a file changes. That gives 30 minutes from then, but takes nothing
/// away from the 30 minutes that the agent had before, which end half a minute later.
#[test]
fn a_file_that_changes_after_the_clock_was_set_back_takes_nothing_away() {
    let steps = [
        Step::Correct(30),
        Step::Heard(0, Sign::FileChange),
        Step::Pass(61),
        Step::Move(0, 0),
    ];
    check(&steps).unwrap();
    // One tick later the agent is gone, and the owner is told so.
    let steps = [
        Step::Correct(30),
        Step::Heard(0, Sign::FileChange),
        Step::Pass(62),
        Step::Move(0, 0),
    ];
    check(&steps).unwrap();
}

proptest! {
    #![proptest_config(common::proptest_cases(32))]

    #[test]
    fn any_order_of_events_keeps_claims_apart_and_busy_agents_working(
        steps in prop::collection::vec(step(), 1..24)
    ) {
        check(&steps)?;
    }
}

#[test]
fn pauses_overlap_but_never_take_away_a_claim() {
    use nonlinear_wire::PauseWhat;
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let held = b.issue("Started");
    let project = b
        .store
        .add_project(&owner_ctx(), common::edits::new_project("Work"))
        .unwrap();
    let new = common::create(
        &b,
        NewIssue {
            project: Some(project),
            ..common::new_issue("Next")
        },
    );
    b.store.claim(&a.ctx(), &held, false, &[]).unwrap();
    let account = b.store.accounts().unwrap().remove(0);
    b.store
        .move_crew(&owner_ctx(), &[a.id], account.which())
        .unwrap();
    for what in [
        PauseWhat::Crew(a.id),
        PauseWhat::Account(account.label),
        PauseWhat::Project(project),
    ] {
        b.store.pause(&owner_ctx(), &what, None).unwrap();
        let next = b.store.next_with_hold(&a.ctx(), None, 0).unwrap();
        assert!(
            next.items.is_empty() && next.held.unwrap().paused.is_some(),
            "{what:?}"
        );
        b.store.go_on(&owner_ctx(), &what).unwrap();
    }
    assert!(b.store.pause(&a.ctx(), &PauseWhat::All, None).is_err());
    let start = b.store.pause(&owner_ctx(), &PauseWhat::All, None).unwrap()[0];
    b.store
        .pause(
            &owner_ctx(),
            &PauseWhat::Team("TST".into()),
            Some(b.store.now() + HOUR),
        )
        .unwrap();
    assert!(
        b.store
            .claim(&a.ctx(), &held, false, &[])
            .unwrap()
            .already_yours
    );
    assert!(b.store.next(&a.ctx(), None, 0).unwrap().is_empty());
    assert!(b.store.go_on(&a.ctx(), &PauseWhat::All).is_err());
    let resume = b.store.go_on(&owner_ctx(), &PauseWhat::All).unwrap()[0];
    let (code, message, _) = stood_down(b.store.claim(&a.ctx(), &new, true, &[]));
    assert_eq!(code, StandDownCode::Paused);
    assert!(message.contains("TST") && message.contains("until"));
    b.store.undo(&owner_ctx(), resume, None).unwrap();
    b.sleep(HOUR);
    assert_eq!(b.store.pauses().unwrap().len(), 1);
    b.store.undo(&owner_ctx(), start, None).unwrap();
    assert_eq!(b.store.next(&a.ctx(), None, 0).unwrap()[0].issue.id, new);
    b.store.claim(&a.ctx(), &new, false, &[]).unwrap();
}

#[test]
fn rest_keeps_the_claim_and_sleep_starts_the_grace_period_again() {
    use nonlinear_core::{AiProgram, Limit, WhichAccount};
    let b = Bench::new();
    let a = b.agent("agent-a", "codex");
    let other = b.agent("agent-b", "codex");
    let program = AiProgram::Codex;
    b.store
        .move_crew(
            &owner_ctx(),
            &[a.id, other.id],
            WhichAccount { program, id: None },
        )
        .unwrap();
    let issue = b.issue("First");
    let second = b.issue("Second");
    b.store.claim(&a.ctx(), &issue, false, &[]).unwrap();
    b.store.claim(&other.ctx(), &second, false, &[]).unwrap();
    let reset = b.store.now() + 7 * HOUR;
    let empty = Limit {
        name: "Week".into(),
        used: 100.0,
        window: None,
        full_again: Some(reset),
    };
    let save = || {
        b.store
            .save_allowances(program, None, &[empty.clone().into()])
            .unwrap()
    };
    save();
    b.pass(MINUTE);
    b.store.heard(&a.session, Sign::Running).unwrap();
    save();
    assert_eq!(view(&b, &issue).claim.unwrap().ends_at, reset + QUIET);
    assert!(
        b.store
            .member_at_work(a.id)
            .unwrap()
            .plan
            .unwrap()
            .out_of_plan
    );
    assert_eq!(b.store.open_asks().unwrap().len(), 2);
    b.pass(MINUTE);
    b.store.heard(&other.session, Sign::Command).unwrap();
    save();
    assert!(
        !b.store
            .member_at_work(other.id)
            .unwrap()
            .plan
            .unwrap()
            .resting
    );
    b.pass(QUIET + 1);
    assert!(held(&b, &issue));
    assert!(!held(&b, &second));
    assert_eq!(b.store.open_asks().unwrap().len(), 1);
    // The Waiting notice changes with the threshold, including on Undo and Redo.
    let from = b.store.crew_talk().unwrap().settings;
    let mut never = from;
    never.numbers.out_after = None;
    let mut event = b.store.set_crew_talk(&owner_ctx(), from, never).unwrap()[0];
    for out in [false, true, false] {
        assert_eq!(
            b.store
                .member_at_work(a.id)
                .unwrap()
                .plan
                .unwrap()
                .out_of_plan,
            out
        );
        assert_eq!(b.store.open_asks().unwrap().len(), usize::from(out));
        assert_eq!(view(&b, &issue).claim.unwrap().ends_at, reset + QUIET);
        event = b.store.undo(&owner_ctx(), event, None).unwrap().events[0];
    }
    assert_eq!(b.store.open_asks().unwrap().len(), 1);
    b.sleep(8 * HOUR);
    b.store.tick().unwrap();
    assert!(b.store.open_asks().unwrap().is_empty());
    assert_eq!(
        view(&b, &issue).claim.unwrap().ends_at,
        b.store.now() + QUIET
    );
    b.pass(QUIET);
    b.store.heard(&a.session, Sign::Running).unwrap();
    assert!(held(&b, &issue));
    b.pass(1);
    assert!(!held(&b, &issue));
}

#[test]
fn a_different_exhausted_window_cannot_borrow_a_reset() {
    use nonlinear_core::{AiProgram, Limit, WhichAccount};
    let b = Bench::new();
    let a = b.agent("agent-a", "codex");
    let program = AiProgram::Codex;
    b.store
        .move_crew(&owner_ctx(), &[a.id], WhichAccount { program, id: None })
        .unwrap();
    let a = b.unseen(&a);
    let issue = b.issue("Held");
    b.store.claim(&a.ctx(), &issue, false, &[]).unwrap();
    let window = |name: &str, full_again| {
        Limit {
            name: name.into(),
            used: 100.0,
            window: None,
            full_again,
        }
        .into()
    };
    let save = |name: &str, full_again| {
        b.store
            .save_allowances(program, None, &[window(name, full_again)])
            .unwrap()
    };
    let reset = b.store.now() + 7 * HOUR;
    save("Week", Some(reset));
    save("Week", None);
    assert_eq!(view(&b, &issue).claim.unwrap().ends_at, reset + QUIET);
    save("Model only", None);
    let plan = b.store.member_at_work(a.id).unwrap().plan.unwrap();
    assert!(
        matches!(plan.left, nonlinear_wire::PlanLeft::Out { starts_anew: None, allowance: Some(name) } if name == "Model only")
    );
    assert!(plan.resting && !plan.out_of_plan);
    assert!(b.store.open_asks().unwrap().is_empty());
    assert_eq!(
        view(&b, &issue).claim.unwrap().ends_at,
        b.store.now() + QUIET
    );

    // A reset learned earlier for the same name still cannot settle a
    // combined reading if a second exhausted window is now in play.
    save("Week", Some(reset));
    b.store
        .save_allowances(
            program,
            None,
            &[
                window("Week", None),
                window("Model only", Some(reset + HOUR)),
            ],
        )
        .unwrap();
    let plan = b.store.member_at_work(a.id).unwrap().plan.unwrap();
    assert!(matches!(
        plan.left,
        nonlinear_wire::PlanLeft::Out {
            starts_anew: None,
            ..
        }
    ));
}

#[test]
fn moving_an_agent_does_not_change_the_account_of_a_live_run() {
    use nonlinear_core::{AiProgram, Limit, WhichAccount};
    let b = Bench::new();
    let a = b.agent("agent-a", "codex");
    let assign = |program| {
        b.store
            .move_crew(&owner_ctx(), &[a.id], WhichAccount { program, id: None })
            .unwrap()
    };
    assign(AiProgram::Codex);
    let a = b.unseen(&a);
    let issue = b.issue("Held");
    b.store.claim(&a.ctx(), &issue, false, &[]).unwrap();
    let reset = b.store.now() + 7 * HOUR;
    let save = |program, used| {
        b.store
            .save_allowances(
                program,
                None,
                &[Limit {
                    name: "Week".into(),
                    used,
                    window: None,
                    full_again: Some(reset),
                }
                .into()],
            )
            .unwrap()
    };
    let plan = || b.store.member_at_work(a.id).unwrap().plan.unwrap();
    save(AiProgram::Codex, 90.0);
    assign(AiProgram::Claude);
    save(AiProgram::Claude, 100.0);
    assert!(b.store.next_with_hold(&a.ctx(), None, 0).unwrap().nearly);
    assert!(!plan().resting);
    assert_eq!(
        view(&b, &issue).claim.unwrap().ends_at,
        b.store.now() + QUIET
    );
    save(AiProgram::Claude, 1.0);
    save(AiProgram::Codex, 100.0);
    b.store.tick().unwrap();
    assert!(plan().out_of_plan);
    assert_eq!(view(&b, &issue).claim.unwrap().ends_at, reset + QUIET);
    assert_eq!(plan().account, "Codex");
    assert_eq!(plan().family, "Codex");
    assert_eq!(b.store.open_asks().unwrap().len(), 1);
}

#[test]
fn an_unknown_reset_never_renews_a_claim_and_a_new_account_ends_rest() {
    use nonlinear_core::{AiProgram, Limit, WhichAccount};
    let b = Bench::new();
    let a = b.agent("agent-a", "codex");
    let program = AiProgram::Codex;
    b.store
        .move_crew(&owner_ctx(), &[a.id], WhichAccount { program, id: None })
        .unwrap();
    let issue = b.issue("Held");
    b.store.claim(&a.ctx(), &issue, false, &[]).unwrap();
    let save = |full_again| {
        b.store
            .save_allowances(
                program,
                None,
                &[Limit {
                    name: "Week".into(),
                    used: 100.0,
                    window: None,
                    full_again,
                }
                .into()],
            )
            .unwrap()
    };
    let deadline = view(&b, &issue).claim.unwrap().ends_at;
    save(None);
    assert_eq!(view(&b, &issue).claim.unwrap().ends_at, deadline);
    let mut never = b.store.crew_talk().unwrap().settings;
    never.numbers.out_after = None;
    b.store
        .set_crew_talk(&owner_ctx(), Default::default(), never)
        .unwrap();
    save(Some(b.store.now() + 7 * HOUR));
    let plan = b.store.member_at_work(a.id).unwrap().plan.unwrap();
    assert!(plan.resting && !plan.out_of_plan);
    assert!(b.store.open_asks().unwrap().is_empty());
    b.store
        .move_crew(
            &owner_ctx(),
            &[a.id],
            WhichAccount {
                program: AiProgram::Claude,
                id: None,
            },
        )
        .unwrap();
    assert!(!b.store.member_at_work(a.id).unwrap().plan.unwrap().resting);
    b.pass(QUIET + 1);
    assert!(!held(&b, &issue));
}

#[test]
fn an_issue_waits_for_the_agent_that_isnt_there_and_nobody_else_gets_it() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-z", "two"));
    let (id, free) = (b.issue("For one agent"), b.issue("For anybody"));
    b.store.sign_off(&a.ctx()).unwrap();
    let give = |to: Option<i64>| {
        b.store
            .end_claim(&owner_ctx(), &id, to, b.shown(&id).as_ref())
    };
    let asked = Ctx {
        request_id: Some(Uuid::new_v4()),
        ..owner_ctx()
    };
    b.store.end_claim(&asked, &id, Some(a.id), None).unwrap();
    // This goes back, and ⌘Z hears by which event. Of a claim that began it hears nothing.
    let reserved = b.store.history(Some(&id), None, 1).unwrap()[0].event;
    let event = |ctx: &Ctx| b.store.owner_event(ctx.request_id.unwrap()).unwrap();
    assert_eq!(event(&asked), Some(reserved));
    let begins = Ctx {
        request_id: Some(Uuid::new_v4()),
        ..owner_ctx()
    };
    let other = b.issue("For whoever is here");
    b.store
        .end_claim(&begins, &other, Some(z.id), None)
        .unwrap();
    assert_eq!(event(&begins), None);
    b.store.unclaim(&z.ctx(), &other, None).unwrap();
    b.store.set_status(&owner_ctx(), &other, "done").unwrap();
    let kept = view(&b, &id).next_for.unwrap();
    assert_eq!((kept.crew.as_str(), kept.since), ("agent-a", b.store.now()));
    let offered = |to: &Agent| -> Vec<String> {
        let items = b.store.next(&to.ctx(), None, 0).unwrap();
        items.into_iter().map(|item| item.issue.id).collect()
    };
    assert_eq!(offered(&z), std::slice::from_ref(&free));
    let (_, why, _) = stood_down(b.store.claim(&z.ctx(), &id, true, &[]));
    assert!(why.contains("reserved"), "{why}");

    // The owner lets anybody have it, takes that back, and it waits again.
    give(None).unwrap();
    let freed = b.store.history(Some(&id), None, 1).unwrap()[0].event;
    assert_eq!(offered(&z).len(), 2);
    // Not while it is closed: nobody could take it.
    b.store.set_status(&owner_ctx(), &id, "done").unwrap();
    invalid(b.store.undo(&owner_ctx(), freed, None));
    b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
    b.store.undo(&owner_ctx(), freed, None).unwrap();
    assert_eq!(offered(&z).len(), 1);

    // A pause keeps it waiting. Then it is the first thing that the agent is offered.
    let paused = nonlinear_wire::PauseWhat::Crew(a.id);
    b.store.pause(&owner_ctx(), &paused, None).unwrap();
    let signs_on = || Agent {
        session: b
            .store
            .sign_on(&crew_ctx(a.id, None), on(own_folder(&b, &a)))
            .unwrap(),
        ..a.clone()
    };
    let first = signs_on();
    assert!(!held(&b, &id));
    b.store.go_on(&owner_ctx(), &paused).unwrap();
    assert_eq!(offered(&first)[0], id);
    // Whoever only says something gets nothing. An end of a claim that is over frees nothing.
    let said = b.unseen(&first);
    assert!(only_waits(&b, &id));
    let old = nonlinear_wire::Had {
        crew: "agent-z".into(),
        since: 1,
    };
    invalid(b.store.end_claim(&owner_ctx(), &id, None, Some(&old)));
    assert!(only_waits(&b, &id));
    b.store.sign_off(&said.ctx()).unwrap();

    // Signing on hands it over, and the agent hears that the owner gave it.
    let second = signs_on();
    assert!(held(&b, &id));
    assert_eq!(view(&b, &id).next_for, None);
    let line = b
        .store
        .notice_to_send(a.id, None, None)
        .unwrap()
        .unwrap()
        .line;
    assert!(line.contains(&id), "{line}");

    // Nobody waits for an agent that was retired.
    b.store.sign_off(&second.ctx()).unwrap();
    give(Some(a.id)).unwrap();
    seed(
        &b,
        &format!("UPDATE crew SET trashed_at = 1 WHERE id = {}", a.id),
    );
    assert_eq!(offered(&z).len(), 2);
}

#[test]
fn the_owner_gives_a_review_only_to_whoever_may_check_the_work() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-z", "two"));
    let id = b.issue("Finished");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "It works.").unwrap();
    assert_eq!(view(&b, &id).status_kind, "needs_check");
    let give = |to: i64| b.store.end_claim(&owner_ctx(), &id, Some(to), None);
    let why = give(a.id).unwrap_err().to_string();
    assert!(why.contains("somebody else has to review it"), "{why}");
    assert!(!held(&b, &id));
    give(z.id).unwrap();
    let claim = view(&b, &id).claim.unwrap();
    assert_eq!(
        (claim.crew.as_str(), claim.kind.as_str()),
        ("agent-z", "check")
    );
    let notice = b.store.notice_to_send(z.id, None, None).unwrap().unwrap();
    assert!(
        notice.line.contains("then review the issue."),
        "{}",
        notice.line
    );
}
