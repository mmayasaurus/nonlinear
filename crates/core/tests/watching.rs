//! Files that change where an agent works: which worktrees are worth watching, whom
//! a change is a sign of life of, and what a watch that starts or stops does to the
//! limits.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::{Path, PathBuf};

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    Actor, Change, Clock, Ctx, Edit, Field, GAP, NewCrew, QUIET, QUIET_UNSEEN, Sign, SignOn, What,
};
use serde_json::{Value, json};
use uuid::Uuid;

const MINUTE: i64 = 60_000;
const HOUR: i64 = 60 * MINUTE;

/// A bench that doesn't wait for the disk. Nothing in it outlives its test, and hours of
/// ticks would take long.
fn bench() -> Bench {
    let b = Bench::new();
    b.store
        .with_writer(|c| Ok(c.pragma_update(None, "synchronous", "OFF")?))
        .unwrap();
    b
}

/// An agent with a session in a worktree, or in a folder without one.
struct Agent {
    crew: i64,
    session: String,
}

impl Agent {
    fn ctx(&self) -> Ctx {
        ctx(self.crew, Some(&self.session))
    }
}

fn ctx(crew: i64, session: Option<&str>) -> Ctx {
    Ctx {
        actor: Actor::Crew(crew),
        session: session.map(Into::into),
        request_id: Some(Uuid::new_v4()),
    }
}

/// The real path of a folder in the bench's own, made if it isn't there.
fn folder(b: &Bench, name: &str) -> PathBuf {
    let path = b.dir.path().join(name);
    fs::create_dir_all(&path).unwrap();
    path.canonicalize().unwrap()
}

/// Signed on in a worktree, with nothing that shows that it is still there.
fn in_worktree(b: &Bench, name: &str, worktree: &Path) -> Agent {
    signed_on(b, name, worktree, Some(worktree), |_| ())
}

fn signed_on(
    b: &Bench,
    name: &str,
    folder: &Path,
    worktree: Option<&Path>,
    change: impl FnOnce(&mut SignOn),
) -> Agent {
    let new = NewCrew {
        name: name.into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    };
    let (crew, _) = b.store.add_crew(&owner_ctx(), new).unwrap();
    let mut on = SignOn {
        program: "test".into(),
        folder: folder.into(),
        worktree: worktree.map(Into::into),
        external_id: None,
        hooked: false,
        wrapped: false,
        take_over: false,
    };
    change(&mut on);
    let session = b.store.sign_on(&ctx(crew, None), on).unwrap();
    Agent { crew, session }
}

/// One change to anything.
fn change(what: What, field: Field, from: impl Into<Value>, to: impl Into<Value>) -> Edit {
    let (from, to) = (from.into(), to.into());
    let changes = vec![Change { field, from, to }];
    Edit { what, changes }
}

/// An issue that this agent has claimed, and the claim's number.
fn claim(b: &Bench, agent: &Agent) -> (String, i64) {
    let id = b.issue("An issue");
    let claim = b.store.claim(&agent.ctx(), &id, false, &[]).unwrap().claim;
    (id, claim)
}

fn one<T: rusqlite::types::FromSql>(b: &Bench, sql: &str, p: impl rusqlite::Params) -> T {
    b.store
        .read(|c| Ok(c.query_row(sql, p, |r| r.get(0))?))
        .unwrap()
}

fn watched(b: &Bench, agent: &Agent) -> bool {
    let sql = "SELECT watched FROM sessions WHERE id = ?1";
    one(b, sql, [&agent.session])
}

fn heard(b: &Bench, agent: &Agent) -> i64 {
    let sql = "SELECT last_heard FROM sessions WHERE id = ?1";
    one(b, sql, [&agent.session])
}

/// When the session runs out, and when its only claim does.
fn runs_out(b: &Bench, agent: &Agent) -> (i64, i64) {
    let session = "SELECT expires_at FROM sessions WHERE id = ?1";
    let claim = "SELECT expires_at FROM claims WHERE session_id = ?1 AND ended_at IS NULL";
    let of = |sql| one(b, sql, [&agent.session]);
    (of(session), of(claim))
}

fn held(b: &Bench, id: &str) -> bool {
    b.store.view_issue(id).unwrap().claim.is_some()
}

fn to_watch(b: &Bench) -> Vec<PathBuf> {
    b.store.worktrees_to_watch().unwrap()
}

/// What the history says about watching: who, and whether its files are watched now.
fn history(b: &Bench) -> Vec<(String, Value, Value)> {
    b.store
        .read(|c| {
            let mut rows = c.prepare(
                "SELECT actor, before, after FROM events WHERE kind = 'session.watch' ORDER BY id",
            )?;
            let json = |text: String| serde_json::from_str(&text).unwrap();
            let found = rows
                .query_map([], |r| Ok((r.get(0)?, json(r.get(1)?), json(r.get(2)?))))?
                .collect::<Result<_, _>>()?;
            Ok(found)
        })
        .unwrap()
}

// ---- Where to watch ----

#[test]
fn only_a_worktree_with_a_live_claim_is_watched() {
    let b = bench();
    let (tree, plain) = (folder(&b, "tree"), folder(&b, "plain"));
    let a = in_worktree(&b, "agent-a", &tree);
    let z = signed_on(&b, "agent-b", &plain, None, |_| ());
    // Signed on is not enough, and a folder without git has nothing that says what
    // counts there.
    assert_eq!(to_watch(&b), [] as [PathBuf; 0]);
    let (id, _) = claim(&b, &a);
    claim(&b, &z);
    assert_eq!(to_watch(&b), [tree.as_path()]);
    // A check is work too.
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    assert_eq!(to_watch(&b), [] as [PathBuf; 0]);
    let checks = in_worktree(&b, "agent-c", &folder(&b, "checks"));
    b.store.claim(&checks.ctx(), &id, false, &[]).unwrap();
    assert_eq!(to_watch(&b), [folder(&b, "checks")]);
    b.store.sign_off(&checks.ctx()).unwrap();
    assert_eq!(to_watch(&b), [] as [PathBuf; 0]);
}

#[test]
fn a_worktree_with_two_agents_in_it_is_not_watched() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    claim(&b, &a);
    assert_eq!(to_watch(&b), [tree.as_path()]);
    // It has claimed nothing, but it can change files all the same.
    let z = in_worktree(&b, "agent-b", &tree);
    assert_eq!(to_watch(&b), [] as [PathBuf; 0]);
    b.store.sign_off(&z.ctx()).unwrap();
    assert_eq!(to_watch(&b), [tree.as_path()]);

    // One that started in there before there was a worktree, and one that only looks
    // as if it were in there.
    let inside = signed_on(&b, "agent-c", &folder(&b, "tree/src"), None, |_| ());
    assert_eq!(to_watch(&b), [] as [PathBuf; 0]);
    b.store.sign_off(&inside.ctx()).unwrap();
    signed_on(&b, "agent-d", &folder(&b, "tree-2"), None, |_| ());
    // A worktree inside this one is another one.
    b.clock.advance(1000);
    let nested = in_worktree(&b, "agent-e", &folder(&b, "tree/.worktrees/one"));
    assert_eq!(to_watch(&b), [tree.as_path()]);
    claim(&b, &nested);
    assert_eq!(
        to_watch(&b),
        [tree.clone(), folder(&b, "tree/.worktrees/one")]
    );
}

/// The files of an agent say nothing about an issue that it doesn't have any more, however
/// the owner took it away.
#[test]
fn work_that_an_edit_ended_is_not_watched() {
    let of_kind = |b: &Bench, kind: &str| -> i64 {
        let sql = "SELECT id FROM statuses WHERE kind = ?1 ORDER BY team_id, position LIMIT 1";
        one(b, sql, [kind])
    };
    let ways: [fn(&Bench, i64, i64, &str); 3] = [
        |b, from, done, id| {
            b.store.place(&owner_ctx(), id, from, done, None).unwrap();
        },
        |b, from, _, id| {
            let todo: i64 = one(b, "SELECT min(id) FROM statuses WHERE kind = 'todo'", []);
            let change = change(What::Issue(id.into()), Field::Status, from, todo);
            b.store.edit(&owner_ctx(), &[change]).unwrap();
        },
        |b, _, _, id| {
            let crew = What::Crew(one(b, "SELECT id FROM crew", []));
            let only = change(crew, Field::Teams, json!([]), json!(["TST"]));
            b.store.edit(&owner_ctx(), &[only]).unwrap();
            b.store
                .move_to_team(&owner_ctx(), &[id.into()], "OTH")
                .unwrap();
        },
    ];
    for way in ways {
        let b = bench();
        b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
        let tree = folder(&b, "tree");
        let a = in_worktree(&b, "agent-a", &tree);
        let (id, _) = claim(&b, &a);
        b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
        assert!(watched(&b, &a));
        way(&b, of_kind(&b, "progress"), of_kind(&b, "done"), &id);
        assert!(!held(&b, &id));
        assert_eq!(to_watch(&b), [] as [PathBuf; 0]);
        let before = heard(&b, &a);
        b.pass(MINUTE);
        b.store.note_change_in(&tree).unwrap();
        assert_eq!(heard(&b, &a), before);
        b.store.note_watched(&[]).unwrap();
        assert!(!watched(&b, &a));
    }
}

/// It is the same work under another ID. That the owner moved it says nothing about
/// whether its agent is still there.
#[test]
fn an_issue_that_goes_to_another_team_is_still_watched() {
    let b = bench();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    let (id, _) = claim(&b, &a);
    b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
    b.store.note_change_in(&tree).unwrap();
    let times = || -> String {
        let sql = "SELECT json_array(claims.last_heard, claims.last_moved, claims.expires_at,
                       sessions.last_heard, sessions.expires_at)
                   FROM claims JOIN sessions ON sessions.id = session_id
                   WHERE claims.ended_at IS NULL";
        one(&b, sql, [])
    };
    let before = times();
    b.pass(MINUTE);
    b.store.move_to_team(&owner_ctx(), &[id], "OTH").unwrap();
    assert_eq!(times(), before);
    assert_eq!(to_watch(&b), [tree.as_path()]);
    b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
    assert!(watched(&b, &a));
    b.store.note_change_in(&tree).unwrap();
    let short = b.clock.now() + QUIET;
    assert_eq!(runs_out(&b, &a), (short, short));
    assert!(held(&b, "OTH-1"));
}

/// Nobody ends the session of an agent that was closed without a word.
#[test]
fn an_agent_that_is_long_gone_is_in_nobodys_way() {
    let b = bench();
    let tree = folder(&b, "tree");
    let gone = in_worktree(&b, "agent-a", &tree);
    b.pass(QUIET_UNSEEN);
    let a = in_worktree(&b, "agent-b", &tree);
    claim(&b, &a);
    assert_eq!(to_watch(&b), [] as [PathBuf; 0], "within its limit");
    b.pass(1);
    assert_eq!(to_watch(&b), [tree.as_path()]);
    b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
    assert!(watched(&b, &a) && !watched(&b, &gone));
    // Nor is one gone because the computer slept for longer than that.
    b.sleep(9 * HOUR);
    assert_eq!(to_watch(&b), [tree]);
}

/// There may not be room for all of them.
#[test]
fn whoever_shows_nothing_else_comes_first() {
    let b = bench();
    let mut places = Vec::new();
    for (name, hooked, wrapped) in [
        ("agent-a", true, false),
        ("agent-b", false, true),
        ("agent-c", false, false),
        ("agent-d", false, false),
    ] {
        let place = folder(&b, name);
        let agent = signed_on(&b, name, &place, Some(&place), |on| {
            (on.hooked, on.wrapped) = (hooked, wrapped);
        });
        claim(&b, &agent);
        b.clock.advance(1000);
        places.push(place);
    }
    places.rotate_left(2);
    assert_eq!(to_watch(&b), places);
}

// ---- Whom a change is a sign of ----

#[test]
fn a_change_is_a_sign_of_whoever_is_alone_there() {
    let b = bench();
    let (tree, other) = (folder(&b, "tree"), folder(&b, "other"));
    let a = in_worktree(&b, "agent-a", &tree);
    let z = in_worktree(&b, "agent-b", &other);
    let (id, _) = claim(&b, &a);
    claim(&b, &z);
    let start = b.clock.now();
    b.pass(10 * MINUTE);
    b.store.note_change_in(&tree).unwrap();
    assert_eq!((heard(&b, &a), heard(&b, &z)), (b.clock.now(), start));
    let last_moved: i64 = one(&b, "SELECT max(last_moved) FROM claims", []);
    assert_eq!(last_moved, b.clock.now());
    assert_eq!(history(&b), [], "a sign of life is no history");

    // From here on somebody else is there too, so it could be either of them.
    let before = b.clock.now();
    let guest = in_worktree(&b, "agent-c", &tree);
    b.pass(10 * MINUTE);
    b.store.note_change_in(&tree).unwrap();
    assert_eq!((heard(&b, &a), heard(&b, &guest)), (before, before));
    b.store.sign_off(&guest.ctx()).unwrap();
    b.store.note_change_in(&tree).unwrap();
    assert_eq!(heard(&b, &a), b.clock.now());

    // Without a claim there is nothing to keep.
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let before = heard(&b, &a);
    b.pass(MINUTE);
    b.store.note_change_in(&tree).unwrap();
    b.store.note_change_in(&folder(&b, "nobody's")).unwrap();
    assert_eq!(heard(&b, &a), before);
}

#[test]
fn a_change_that_comes_too_late_brings_nothing_back() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    let (id, _) = claim(&b, &a);
    b.pass(QUIET_UNSEEN + 1);
    assert!(!held(&b, &id));
    let before = heard(&b, &a);
    b.store.note_change_in(&tree).unwrap();
    assert!(!held(&b, &id));
    assert_eq!(heard(&b, &a), before);
}

// ---- What a watch does to the limits ----

#[test]
fn what_is_noted_is_what_is_watched_right_now() {
    let b = bench();
    let (tree, other) = (folder(&b, "tree"), folder(&b, "other"));
    let a = in_worktree(&b, "agent-a", &tree);
    let z = in_worktree(&b, "agent-b", &other);
    claim(&b, &a);
    claim(&b, &z);
    let both = [tree.clone(), other.clone()];
    b.store.note_watched(&both).unwrap();
    assert!(watched(&b, &a) && watched(&b, &z));
    // One of them stopped.
    b.store.note_watched(std::slice::from_ref(&other)).unwrap();
    assert!(!watched(&b, &a) && watched(&b, &z));
    // Nothing is written as long as that stays so.
    let written = || {
        let changes = b.store.with_writer(|c| Ok(c.total_changes()));
        changes.unwrap()
    };
    let before = written();
    b.store.note_watched(std::slice::from_ref(&other)).unwrap();
    assert_eq!(written(), before);

    let named =
        |agent: &Agent, watched: bool| json!({ "session": agent.session, "watched": watched });
    let turned = |agent, to: bool| ("system".to_owned(), named(agent, !to), named(agent, to));
    assert_eq!(
        history(&b),
        [turned(&a, true), turned(&z, true), turned(&a, false)]
    );

    // With a second agent there, a watch that still runs counts for neither.
    b.store.note_watched(&both).unwrap();
    let guest = in_worktree(&b, "agent-c", &tree);
    b.store.note_watched(&both).unwrap();
    assert!(!watched(&b, &a) && !watched(&b, &guest) && watched(&b, &z));
    claim(&b, &guest);
    b.store.note_watched(&both).unwrap();
    assert!(!watched(&b, &a) && !watched(&b, &guest));
}

#[test]
fn a_watch_that_starts_shortens_nothing() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    let (id, _) = claim(&b, &a);
    let before = runs_out(&b, &a);
    assert_eq!(before.1, b.clock.now() + QUIET_UNSEEN);
    b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
    assert_eq!(runs_out(&b, &a), before);
    b.pass(QUIET + HOUR);
    assert!(held(&b, &id));
    // The shorter limit goes with the next sign.
    b.store.note_change_in(&tree).unwrap();
    let short = b.clock.now() + QUIET;
    assert_eq!(runs_out(&b, &a), (short, short));
}

#[test]
fn a_watch_that_stops_gives_the_longer_limit_from_the_last_sign() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    let (id, _) = claim(&b, &a);
    b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
    b.store.note_change_in(&tree).unwrap();
    let sign = b.clock.now();
    b.pass(29 * MINUTE);
    b.store.note_watched(&[]).unwrap();
    assert_eq!(heard(&b, &a), sign, "nobody was heard from");
    let long = sign + QUIET_UNSEEN;
    assert_eq!(runs_out(&b, &a), (long, long));
    // However often it comes and goes, that is all it gets.
    for _ in 0..5 {
        b.pass(10 * MINUTE);
        b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
        b.pass(MINUTE);
        b.store.note_watched(&[]).unwrap();
        assert_eq!(runs_out(&b, &a), (long, long));
    }
    b.pass(long - b.clock.now());
    assert!(held(&b, &id));
    b.pass(1);
    assert!(!held(&b, &id));
}

#[test]
fn an_agent_that_shows_itself_in_another_way_keeps_its_limit() {
    for (hooked, wrapped) in [(true, false), (false, true)] {
        let b = bench();
        let tree = folder(&b, "tree");
        let a = signed_on(&b, "agent-a", &tree, Some(&tree), |on| {
            (on.hooked, on.wrapped) = (hooked, wrapped);
        });
        claim(&b, &a);
        let before = runs_out(&b, &a);
        assert_eq!(before.0, b.clock.now() + QUIET);
        for place in [std::slice::from_ref(&tree), &[]] {
            b.pass(MINUTE);
            b.store.note_watched(place).unwrap();
            assert_eq!(runs_out(&b, &a), before);
        }
        // An issue that the owner gives it has a whole limit from then, though nothing
        // was heard from the agent for a while.
        b.pass(20 * MINUTE);
        let id = b.issue("Another");
        let given = b.store.end_claim(&owner_ctx(), &id, Some(a.crew));
        given.unwrap();
        b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
        b.store.note_watched(&[]).unwrap();
        let newest = "SELECT expires_at FROM claims ORDER BY id DESC LIMIT 1";
        assert_eq!(one::<i64>(&b, newest, []), b.clock.now() + QUIET);
    }
}

/// The next round may be a while off, and it only looks at sessions that go on.
#[test]
fn a_session_that_has_ended_is_not_watched() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    claim(&b, &a);
    b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
    b.store.sign_off(&a.ctx()).unwrap();
    assert!(!watched(&b, &a));
}

/// Its claims have ended by themselves, and its name is free for another place.
#[test]
fn a_watch_that_stops_brings_nobody_back_who_has_run_out() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    let (id, _) = claim(&b, &a);
    b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
    b.store.note_change_in(&tree).unwrap();
    let session = "SELECT expires_at FROM sessions WHERE id = ?1";
    b.pass(QUIET + 1);
    assert!(!held(&b, &id));
    let before: i64 = one(&b, session, [&a.session]);
    assert_eq!(to_watch(&b), [] as [PathBuf; 0]);
    b.store.note_watched(&[]).unwrap();
    assert!(!watched(&b, &a));
    assert_eq!(one::<i64>(&b, session, [&a.session]), before);
}

/// A drive often goes while the Mac sleeps, and no watch goes on over a restart. The
/// limit after waking counts from then, so the longer one does too.
#[test]
fn a_watch_that_is_gone_after_a_sleep_gives_the_longer_limit_from_then() {
    for jump in [9 * HOUR, GAP + 1, -9 * HOUR] {
        let b = bench();
        let tree = folder(&b, "tree");
        let a = in_worktree(&b, "agent-a", &tree);
        claim(&b, &a);
        b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
        b.store.note_change_in(&tree).unwrap();
        b.pass(20 * MINUTE);
        b.sleep(jump);
        b.store.tick().unwrap();
        let woke = b.clock.now();
        b.pass(5 * MINUTE);
        b.store.note_watched(&[]).unwrap();
        let long = woke + QUIET_UNSEEN;
        assert_eq!(runs_out(&b, &a), (long, long), "{jump}");

        // A sign after that counts for itself again.
        b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
        b.pass(MINUTE);
        b.store.heard(&a.session, Sign::Command).unwrap();
        let long = b.clock.now() + QUIET_UNSEEN;
        b.store.note_watched(&[]).unwrap();
        assert_eq!(runs_out(&b, &a), (long, long), "{jump}");
    }
    // The same if nothing else came first, as at the start of a server.
    let b = bench();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    claim(&b, &a);
    b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
    b.store.note_change_in(&tree).unwrap();
    b.sleep(9 * HOUR);
    b.store.note_watched(&[]).unwrap();
    let long = b.clock.now() + QUIET_UNSEEN;
    assert_eq!(runs_out(&b, &a), (long, long));
}
