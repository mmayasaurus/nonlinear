//! Files that change where an agent works: which worktrees are worth watching, whom
//! a change is a sign of life of, and what a watch that starts or stops does to the
//! limits.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::{Path, PathBuf};

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    Actor, Change, Clock, CoreError, Ctx, Edit, Field, GAP, Had, NewCrew, QUIET, QUIET_UNSEEN,
    Report, Sign, SignOn, Spot, Start, What,
};
use nonlinear_wire::Place;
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

/// What a hook of an agent's program says in a worktree, or the companion of `non run`,
/// and whether the run is known. A name of its own is only given in a wrapper.
fn says(b: &Bench, crew: i64, tree: &Path, run: (&str, Option<&str>), report: Report) -> bool {
    tries(b, crew, tree, run, report).unwrap()
}

fn tries(
    b: &Bench,
    crew: i64,
    tree: &Path,
    run: (&str, Option<&str>),
    report: Report,
) -> Result<bool, CoreError> {
    let spot = Spot::look_up(&Place {
        program: "test".into(),
        folder: tree.into(),
        worktree: Some(tree.into()),
        session: Some(run.0.into()),
        program_run: run.1.map(Into::into),
        settings: None,
    });
    let said = b
        .store
        .report(&ctx(crew, None), "test", &spot.unwrap(), report);
    Ok(said?.known)
}

const START: Report = Report::Started(Start::New);

/// An agent whose program has hooks and is at work in a worktree, as the run "run-1".
fn with_hooks(b: &Bench, name: &str, tree: &Path) -> Agent {
    with_hooks_in(b, name, tree, "run-1")
}

fn with_hooks_in(b: &Bench, name: &str, tree: &Path, run: &str) -> Agent {
    let mut agent = in_worktree(b, name, tree);
    b.store.sign_off(&agent.ctx()).unwrap();
    assert!(says(b, agent.crew, tree, (run, None), START));
    let newest = "SELECT id FROM sessions WHERE crew_id = ?1 ORDER BY rowid DESC LIMIT 1";
    agent.session = one(b, newest, [agent.crew]);
    agent
}

/// Goes on for this long in steps of five minutes, as far as files say something: each
/// time one has changed in a worktree, and the round notes what is watched.
fn files_change(b: &Bench, tree: &Path, minutes: i64) {
    for _ in 0..minutes / 5 {
        b.pass(5 * MINUTE);
        b.store.note_watched(&to_watch(b)).unwrap();
        b.store.note_change_in(tree).unwrap();
    }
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

/// Whether its program has hooks, or `non run` looks after it.
fn agent_is_heard(b: &Bench, agent: &Agent) -> bool {
    let sql = "SELECT hooked OR wrapped FROM sessions WHERE id = ?1";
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

/// Who has an issue, as its card says it.
fn had(b: &Bench, id: &str) -> Option<Had> {
    let claim = b.store.view_issue(id).unwrap().claim?;
    Some(Had {
        crew: claim.crew,
        since: claim.since,
    })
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
            let had = had(b, id);
            let placed = b
                .store
                .place(&owner_ctx(), id, from, done, None, had.as_ref());
            placed.unwrap();
        },
        |b, from, _, id| {
            let todo: i64 = one(b, "SELECT min(id) FROM statuses WHERE kind = 'todo'", []);
            let from = json!({ "status": from, "had": had(b, id) });
            let change = change(What::Issue(id.into()), Field::Status, from, todo);
            b.store.edit(&owner_ctx(), &[change]).unwrap();
        },
        |b, _, _, id| {
            let crew = What::Crew(one(b, "SELECT id FROM crew", []));
            let only = change(crew, Field::Teams, json!([]), json!(["TST"]));
            b.store.edit(&owner_ctx(), &[only]).unwrap();
            b.store
                .move_to_team(
                    &owner_ctx(),
                    &[id.into()],
                    "OTH",
                    &b.shown_all(&[id.into()]),
                )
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
    b.store
        .move_to_team(
            &owner_ctx(),
            std::slice::from_ref(&id),
            "OTH",
            &b.shown_all(std::slice::from_ref(&id)),
        )
        .unwrap();
    assert_eq!(times(), before);
    assert_eq!(to_watch(&b), [tree.as_path()]);
    b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
    assert!(watched(&b, &a));
    // Near the end of what its command gave, it is the file that gives more.
    b.pass(QUIET_UNSEEN - QUIET);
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
    // A file that changes leaves what is there, as long as that is more.
    b.store.note_change_in(&tree).unwrap();
    assert_eq!(runs_out(&b, &a), before);
    b.pass(10 * MINUTE);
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
    // Long after the claim, so that what a file gives is all that is left.
    b.pass(100 * MINUTE);
    b.store.note_change_in(&tree).unwrap();
    let sign = b.clock.now();
    assert_eq!(runs_out(&b, &a), (sign + QUIET, sign + QUIET));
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
        let given = b
            .store
            .end_claim(&owner_ctx(), &id, Some(a.crew), b.shown(&id).as_ref());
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
    b.pass(QUIET_UNSEEN + 1);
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

// ---- An agent that shows nothing but its commands ----

/// It may work where nobody sees it: in another worktree, or on something that changes no
/// file for a while. So a command is always good for the longer limit.
#[test]
fn a_command_gives_the_longer_limit_also_where_files_are_watched() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    let (id, _) = claim(&b, &a);
    files_change(&b, &tree, 5);
    assert!(watched(&b, &a));
    b.store.heard(&a.session, Sign::Command).unwrap();
    let long = b.clock.now() + QUIET_UNSEEN;
    assert_eq!(runs_out(&b, &a), (long, long));
    // Something that it claims later has as long.
    b.pass(MINUTE);
    let second = b.issue("Another");
    b.store.claim(&a.ctx(), &second, false, &[]).unwrap();
    let newest = "SELECT expires_at FROM claims ORDER BY id DESC LIMIT 1";
    assert_eq!(one::<i64>(&b, newest, []), b.clock.now() + QUIET_UNSEEN);
    b.pass(QUIET_UNSEEN - 1);
    assert!(held(&b, &id) && held(&b, &second));
}

/// A file that changes shows that the agent is there, for the shorter limit from then. It
/// takes nothing away from what a command gave before.
#[test]
fn a_file_that_changes_never_shortens_a_limit() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    let (id, _) = claim(&b, &a);
    let long = b.clock.now() + QUIET_UNSEEN;
    b.store.note_watched(std::slice::from_ref(&tree)).unwrap();
    for _ in 0..3 {
        b.pass(10 * MINUTE);
        b.store.note_change_in(&tree).unwrap();
        assert_eq!(heard(&b, &a), b.clock.now());
        assert_eq!(runs_out(&b, &a), (long, long));
    }
    // Near the end of that, it is the file that gives more.
    b.pass(QUIET_UNSEEN - 40 * MINUTE);
    b.store.note_change_in(&tree).unwrap();
    let short = b.clock.now() + QUIET;
    assert_eq!(runs_out(&b, &a), (short, short));
    b.pass(QUIET);
    assert!(held(&b, &id));
    b.pass(1);
    assert!(!held(&b, &id));
}

/// After a sleep everybody has a whole limit again. For an agent that shows nothing but
/// its commands that is the longer one, as after a command.
#[test]
fn waking_gives_an_agent_without_hooks_the_longer_limit() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = in_worktree(&b, "agent-a", &tree);
    claim(&b, &a);
    files_change(&b, &tree, 5);
    assert!(watched(&b, &a));
    b.sleep(9 * HOUR);
    b.store.tick().unwrap();
    let long = b.clock.now() + QUIET_UNSEEN;
    assert_eq!(runs_out(&b, &a), (long, long));
}

// ---- A run that has ended ----

/// Its claims stay for the next run there. Whoever else is there and changes files must
/// not keep them for ever, and nobody waits for one that isn't there.
#[test]
fn files_keep_no_claim_of_a_run_that_has_ended() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = with_hooks(&b, "agent-a", &tree);
    let (id, _) = claim(&b, &a);
    files_change(&b, &tree, 60);
    assert!(watched(&b, &a) && held(&b, &id));
    assert!(says(&b, a.crew, &tree, ("run-1", None), Report::Ended));
    let ended = b.clock.now();
    assert_eq!(to_watch(&b), [] as [PathBuf; 0]);
    assert!(!watched(&b, &a));
    let silent = "SELECT program_heard IS NULL FROM sessions WHERE id = ?1";
    assert!(one::<bool>(&b, silent, [&a.session]), "it has said its end");
    files_change(&b, &tree, 30);
    assert_eq!(heard(&b, &a), ended);
    assert!(held(&b, &id));
    b.pass(1);
    assert!(!held(&b, &id));

    // One that goes on there is at work again, and so is what changes.
    assert!(says(&b, a.crew, &tree, ("run-2", None), START));
    let a = with_hooks(&b, "agent-b", &folder(&b, "other"));
    let tree = folder(&b, "other");
    let (id, _) = claim(&b, &a);
    assert!(says(&b, a.crew, &tree, ("run-1", None), Report::Ended));
    b.pass(20 * MINUTE);
    assert!(says(&b, a.crew, &tree, ("run-3", None), START));
    files_change(&b, &tree, 60);
    assert!(watched(&b, &a) && held(&b, &id));
}

#[test]
fn a_run_that_has_ended_is_no_second_one_in_a_worktree() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = with_hooks(&b, "agent-a", &tree);
    let (left, _) = claim(&b, &a);
    let z = in_worktree(&b, "agent-b", &tree);
    let (id, _) = claim(&b, &z);
    files_change(&b, &tree, 5);
    assert!(!watched(&b, &a) && !watched(&b, &z), "either could be it");
    assert!(says(&b, a.crew, &tree, ("run-1", None), Report::Ended));
    let ended = heard(&b, &a);
    // From now on it is only the other one that changes something there.
    files_change(&b, &tree, 5);
    assert!(watched(&b, &z) && !watched(&b, &a));
    assert_eq!((heard(&b, &z), heard(&b, &a)), (b.clock.now(), ended));
    assert!(held(&b, &id) && held(&b, &left));
    files_change(&b, &tree, 30);
    assert_eq!((heard(&b, &z), heard(&b, &a)), (b.clock.now(), ended));
    assert!(held(&b, &id) && !held(&b, &left));
}

/// So the owner can't give it something that nobody would work on.
#[test]
fn an_agent_whose_run_has_ended_isnt_on_shift() {
    let b = bench();
    let a = with_hooks(&b, "agent-a", &folder(&b, "a"));
    claim(&b, &a);
    let id = b.issue("Another");
    let give = || {
        b.store
            .end_claim(&owner_ctx(), &id, Some(a.crew), b.shown(&id).as_ref())
    };
    give().unwrap();
    b.store
        .end_claim(&owner_ctx(), &id, None, b.shown(&id).as_ref())
        .unwrap();
    let tree = folder(&b, "a");
    assert!(says(&b, a.crew, &tree, ("run-1", None), Report::Ended));
    let Err(CoreError::Invalid(why)) = give() else {
        panic!("nobody is there to take it");
    };
    assert!(why.contains("isn't on shift"), "{why}");
    assert!(says(&b, a.crew, &tree, ("run-2", None), START));
    give().unwrap();
}

/// Waking gives every claim a whole limit again. For a run that has ended that is the
/// shorter one, as at its end.
#[test]
fn a_sleep_gives_a_run_that_has_ended_no_more_than_its_end_did() {
    for jump in [9 * HOUR, -9 * HOUR] {
        let b = bench();
        let tree = folder(&b, "tree");
        let a = with_hooks(&b, "agent-a", &tree);
        let (id, _) = claim(&b, &a);
        files_change(&b, &tree, 10);
        assert!(says(&b, a.crew, &tree, ("run-1", None), Report::Ended));
        b.pass(20 * MINUTE);
        b.sleep(jump);
        b.store.tick().unwrap();
        files_change(&b, &tree, 30);
        assert!(held(&b, &id), "{jump}");
        b.pass(1);
        assert!(!held(&b, &id), "{jump}");
    }
}

/// The agent that is started again changes files where the last one was. Taken for signs
/// of that one, they would keep it at work for ever.
#[test]
fn a_run_that_crashed_makes_way_for_the_next_start_though_files_change() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = with_hooks(&b, "agent-a", &tree);
    let (id, _) = claim(&b, &a);
    let starts =
        |run: &str, start: Start| tries(&b, a.crew, &tree, (run, None), Report::Started(start));
    let refused = |run: &str, start: Start| {
        let said = starts(run, start);
        assert!(
            matches!(said, Err(CoreError::StandDown { .. })),
            "{run}: {said:?}"
        );
    };
    // For all that is known the first one is still there, and this could be its helper.
    refused("run-2", Start::New);
    files_change(&b, &tree, 25);
    refused("run-3", Start::New);
    // Its hooks count, and not those of anybody else.
    assert!(says(&b, a.crew, &tree, ("run-1", None), Report::Working));
    assert!(!says(&b, a.crew, &tree, ("run-2", None), Report::Working));
    files_change(&b, &tree, 25);
    refused("run-4", Start::New);
    files_change(&b, &tree, 5);
    assert!(held(&b, &id));
    // One that goes on for long isn't one that has just been started.
    refused("run-2", Start::Compacted);
    refused("run-2", Start::Cleared);
    assert!(starts("run-5", Start::New).unwrap());
    let newest = "SELECT id FROM sessions ORDER BY rowid DESC LIMIT 1";
    assert_eq!(one::<String>(&b, newest, []), a.session, "with its claim");
    assert!(held(&b, &id));
    assert!(!says(&b, a.crew, &tree, ("run-1", None), Report::Working));
    assert!(says(&b, a.crew, &tree, ("run-5", None), Report::Working));
}

/// What `non run` started isn't gone because its hooks are silent. Its companion says so.
#[test]
fn a_start_beside_a_wrapper_never_takes_its_place() {
    let b = bench();
    let tree = folder(&b, "tree");
    let a = with_hooks(&b, "agent-a", &tree);
    claim(&b, &a);
    assert!(says(&b, a.crew, &tree, ("run-1", None), Report::Running));
    for _ in 0..60 {
        b.pass(MINUTE);
        assert!(says(&b, a.crew, &tree, ("run-1", None), Report::Running));
    }
    let said = tries(&b, a.crew, &tree, ("run-2", None), START);
    assert!(matches!(said, Err(CoreError::StandDown { .. })), "{said:?}");
}

// ---- Hooks and files together ----

/// Either of them shows that the agent is there, and one is enough for the shorter limit.
/// A sleep of the computer in between changes nothing about that.
#[test]
fn hooks_and_files_each_keep_a_claim_without_the_other() {
    for (hooks, files, sleeps) in [
        (true, false, false),
        (false, true, false),
        (true, true, false),
        (true, false, true),
        (false, true, true),
        (true, true, true),
    ] {
        let case = format!("hooks {hooks}, files {files}, sleeps {sleeps}");
        let b = bench();
        let tree = folder(&b, "tree");
        let a = with_hooks(&b, "agent-a", &tree);
        let (id, _) = claim(&b, &a);
        files_change(&b, &tree, 5);
        let from_now = |b: &Bench| (b.clock.now() + QUIET, b.clock.now() + QUIET);
        assert_eq!(runs_out(&b, &a), from_now(&b), "{case}");
        for round in 0..12 {
            if sleeps && round % 4 == 1 {
                b.sleep(9 * HOUR);
                b.store.tick().unwrap();
                assert_eq!(runs_out(&b, &a), from_now(&b), "{case}");
            }
            if files {
                files_change(&b, &tree, 10);
            } else {
                b.pass(10 * MINUTE);
            }
            if hooks {
                assert!(says(&b, a.crew, &tree, ("run-1", None), Report::Working));
            }
        }
        // Once both have gone quiet, it is over as soon as with one of them.
        assert_eq!(runs_out(&b, &a), from_now(&b), "{case}");
        b.pass(QUIET);
        assert!(held(&b, &id), "{case}");
        b.pass(1);
        assert!(!held(&b, &id), "{case}");
    }
}

/// The watch of an agent with hooks may stop. It would still be heard from, so it gets no
/// longer limit for that, and what its hooks said counts on.
#[test]
fn a_watch_that_stops_leaves_an_agent_with_hooks_as_it_is() {
    for asleep in [false, true] {
        let b = bench();
        let tree = folder(&b, "tree");
        let a = with_hooks(&b, "agent-a", &tree);
        let (id, _) = claim(&b, &a);
        files_change(&b, &tree, 10);
        b.pass(20 * MINUTE);
        let mut last = b.clock.now() - 20 * MINUTE;
        if asleep {
            // After that everybody has a whole limit, and the disk may be gone.
            b.sleep(9 * HOUR);
            last = b.clock.now();
        }
        b.store.note_watched(&[]).unwrap();
        assert!(!watched(&b, &a));
        assert_eq!(runs_out(&b, &a), (last + QUIET, last + QUIET), "{asleep}");
        assert!(says(&b, a.crew, &tree, ("run-1", None), Report::Working));
        b.pass(QUIET);
        assert!(held(&b, &id));
        b.pass(1);
        assert!(!held(&b, &id));
    }
}

/// In a script that `non run` started, a program can end and the script goes on. What
/// changes then is still its work. Only at the end of all of it nobody is there.
#[test]
fn files_count_for_as_long_as_a_wrapper_goes_on() {
    let b = bench();
    let tree = folder(&b, "tree");
    let mut a = in_worktree(&b, "agent-a", &tree);
    b.store.sign_off(&a.ctx()).unwrap();
    let on = SignOn {
        program: "test".into(),
        folder: tree.clone(),
        worktree: Some(tree.clone()),
        external_id: Some("wrapper-1".into()),
        hooked: false,
        wrapped: true,
        take_over: false,
    };
    a.session = b.store.sign_on(&ctx(a.crew, None), on).unwrap();
    let (id, _) = claim(&b, &a);
    let program = ("wrapper-1", Some("run-1"));
    assert!(says(&b, a.crew, &tree, program, START));
    assert!(says(&b, a.crew, &tree, program, Report::Ended));
    files_change(&b, &tree, 60);
    assert!(watched(&b, &a) && held(&b, &id));
    // The agent's program was put into the background, and outlives the script.
    let last = ("wrapper-1", Some("run-2"));
    assert!(says(&b, a.crew, &tree, last, START));
    assert!(says(&b, a.crew, &tree, ("wrapper-1", None), Report::Ended));
    assert!(!watched(&b, &a));
    assert_eq!(to_watch(&b), [] as [PathBuf; 0]);
    b.pass(MINUTE);
    assert!(says(&b, a.crew, &tree, last, Report::Working));
    files_change(&b, &tree, 60);
    assert!(watched(&b, &a) && held(&b, &id));
}

// ---- An agent that goes somewhere else ----

/// An agent that shows nothing but its commands.
struct Goes {
    b: Bench,
    agent: Agent,
    id: String,
    /// What its commands call the run, if they say that.
    run: Option<String>,
}

impl Goes {
    /// It has claimed something in a worktree, and its files are watched.
    fn from(tree: &str, change: impl FnOnce(&mut SignOn)) -> Goes {
        let b = bench();
        let tree = folder(&b, tree);
        let mut run = None;
        let agent = signed_on(&b, "agent-a", &tree, Some(&tree), |on| {
            on.external_id = Some("run-1".into());
            change(on);
            run = on.external_id.clone();
        });
        let (id, _) = claim(&b, &agent);
        let limit = if agent_is_heard(&b, &agent) {
            QUIET
        } else {
            QUIET_UNSEEN
        };
        let until = b.clock.now() + limit;
        files_change(&b, &tree, 5);
        assert!(watched(&b, &agent));
        // The file took nothing from what the claim gave.
        assert_eq!(runs_out(&b, &agent).0, until.max(b.clock.now() + QUIET));
        Goes { b, agent, id, run }
    }

    /// Somebody with its name types a command there that doesn't count for it.
    fn somebody_types_in(&self, there: &Path, worktree: Option<&Path>, run: Option<&str>) {
        let spot = Spot::look_up(&Place {
            program: "test".into(),
            folder: there.into(),
            worktree: worktree.map(Into::into),
            session: run.map(Into::into),
            program_run: None,
            settings: None,
        });
        let spot = spot.unwrap();
        let session = self.b.store.session_for(self.agent.crew, &spot).unwrap();
        assert_eq!(session, None);
        let before = (self.is_in(), heard(&self.b, &self.agent), self.events());
        self.b
            .store
            .asked_elsewhere(self.agent.crew, &spot)
            .unwrap();
        // It is no sign of life, moves nothing, and says nothing in the history.
        let after = (self.is_in(), heard(&self.b, &self.agent), self.events());
        assert_eq!(after, before);
    }

    /// It types a command there that counts for it.
    fn types_in(&self, there: &Path, worktree: Option<&Path>) {
        let spot = Spot::look_up(&Place {
            program: "test".into(),
            folder: there.into(),
            worktree: worktree.map(Into::into),
            session: self.run.clone(),
            program_run: None,
            settings: None,
        });
        let spot = spot.unwrap();
        let session = self.b.store.session_for(self.agent.crew, &spot).unwrap();
        assert_eq!(session.as_ref(), Some(&self.agent.session));
        self.b.store.asked_from(&self.agent.session, &spot).unwrap();
    }

    fn is_in(&self) -> (String, Option<String>) {
        let place = |c: &str| {
            let sql = format!("SELECT {c} FROM sessions WHERE id = ?1");
            one(&self.b, &sql, [&self.agent.session])
        };
        let folder = "SELECT folder FROM sessions WHERE id = ?1";
        (
            one(&self.b, folder, [&self.agent.session]),
            place("worktree"),
        )
    }

    fn events(&self) -> i64 {
        one(&self.b, "SELECT count(*) FROM events", [])
    }

    /// How long both the session and its claim have from now on.
    fn has(&self) -> i64 {
        let (session, claim) = runs_out(&self.b, &self.agent);
        assert_eq!(session, claim);
        session - self.b.clock.now()
    }

    fn holds(&self) -> bool {
        held(&self.b, &self.id)
    }
}

/// Claimed in the main checkout, then a worktree for it, and the work in there. That is
/// an ordinary course.
#[test]
fn an_agent_that_goes_on_in_another_worktree_is_watched_there() {
    let goes = Goes::from("main", |_| ());
    let b = &goes.b;
    let (main, tree) = (folder(b, "main"), folder(b, "tree"));
    let inside = folder(b, "tree/src");
    goes.types_in(&inside, Some(&tree));
    let path = |path: &Path| path.to_str().unwrap().to_owned();
    assert_eq!(goes.is_in(), (path(&inside), Some(path(&tree))));
    // Nothing is known about that place yet, so it has the longer limit.
    assert!(!watched(b, &goes.agent));
    assert_eq!(goes.has(), QUIET_UNSEEN);
    assert_eq!(to_watch(b), [tree.as_path()]);
    // It is a change that the history tells of, and only once.
    let newest = |what: &str| -> String {
        let sql = format!("SELECT {what} FROM events ORDER BY id DESC LIMIT 1");
        one(b, &sql, [])
    };
    assert_eq!(newest("kind"), "session.continue");
    assert_eq!(newest("after ->> 'worktree'"), path(&tree));
    assert_eq!(newest("actor"), format!("crew:{}", goes.agent.crew));
    let events = goes.events();
    goes.types_in(&tree, Some(&tree));
    assert_eq!(goes.events(), events);
    // Whatever changes where it was before isn't its work any more.
    files_change(b, &main, 90);
    assert_eq!(goes.has(), QUIET_UNSEEN - 90 * MINUTE);
    files_change(b, &tree, 180);
    assert!(watched(b, &goes.agent) && goes.holds());
    assert_eq!(goes.has(), QUIET);

    // And back again.
    goes.types_in(&main, Some(&main));
    assert_eq!(goes.is_in(), (path(&main), Some(path(&main))));
    assert_eq!(goes.has(), QUIET_UNSEEN);
    files_change(b, &main, 180);
    assert!(watched(b, &goes.agent) && goes.holds());
    b.pass(QUIET + 1);
    assert!(!goes.holds());
}

/// Its shell stays where it claimed, and what it changes is in another worktree, where
/// nobody watches for it. Or it types there, is told to carry on where it claimed, and does
/// that. All that shows it is a command now and then.
#[test]
fn an_agent_that_types_in_one_worktree_and_works_in_another_keeps_its_claim() {
    for (run, tries_there) in [(Some("run-1"), false), (None, false), (None, true)] {
        let case = format!("its commands name {run:?}, it tries there first: {tries_there}");
        let goes = Goes::from("main", |on| on.external_id = run.map(Into::into));
        let b = &goes.b;
        let (main, tree) = (folder(b, "main"), folder(b, "tree"));
        for _ in 0..6 {
            files_change(b, &tree, 40);
            assert!(goes.holds(), "{case}");
            if tries_there {
                goes.somebody_types_in(&tree, Some(&tree), None);
            }
            goes.types_in(&main, Some(&main));
        }
        assert_eq!(goes.has(), QUIET_UNSEEN, "{case}");
    }
}

/// Nothing says what counts in a folder that isn't in git, so nothing is watched there.
/// The agent may only have looked something up. Its session stays where it is, and what
/// changes in its worktree is still its work.
#[test]
fn a_command_from_a_folder_without_git_leaves_the_session_where_it_is() {
    let goes = Goes::from("tree", |_| ());
    let b = &goes.b;
    let (tree, plain) = (folder(b, "tree"), folder(b, "plain"));
    let (was, events) = (goes.is_in(), goes.events());
    goes.types_in(&plain, None);
    assert_eq!(goes.is_in(), was);
    assert_eq!(goes.events(), events, "where it looks is no change");
    assert_eq!(to_watch(b), [tree.as_path()]);
    assert_eq!(goes.has(), QUIET_UNSEEN);
    files_change(b, &tree, 180);
    assert!(watched(b, &goes.agent) && goes.holds());
    assert_eq!(goes.has(), QUIET);
    b.pass(QUIET);
    assert!(goes.holds());
    b.pass(1);
    assert!(!goes.holds());
}

/// The commands of some programs name no run. From another worktree nobody can tell
/// whether it is this agent, so its session isn't moved. But it may be, and then nobody
/// sees it any more.
#[test]
fn an_agent_whose_commands_name_no_run_has_two_hours_somewhere_else() {
    for (in_git, run) in [(true, None), (false, None), (true, Some("run-1"))] {
        let goes = Goes::from("main", |on| on.external_id = run.map(Into::into));
        let b = &goes.b;
        let (main, there) = (folder(b, "main"), folder(b, "there"));
        let types = || goes.somebody_types_in(&there, in_git.then_some(&there), None);
        b.pass(20 * MINUTE);
        types();
        assert_eq!(goes.has(), QUIET_UNSEEN - 20 * MINUTE);
        assert_eq!(to_watch(b), [main.as_path()]);
        // It works there, and types something now and then.
        for _ in 0..3 {
            files_change(b, &there, 30);
            types();
        }
        assert_eq!(goes.has(), 10 * MINUTE);
        assert!(goes.holds());
        // Back again, what it types counts, and its files are enough.
        let back = |folder: &Path| {
            Spot::look_up(&Place {
                program: "test".into(),
                folder: folder.into(),
                worktree: Some(main.clone()),
                session: run.map(Into::into),
                program_run: None,
                settings: None,
            })
        };
        b.store
            .asked_from(&goes.agent.session, &back(&main).unwrap())
            .unwrap();
        assert_eq!(goes.has(), QUIET_UNSEEN);
        files_change(b, &main, 180);
        assert_eq!(goes.has(), QUIET);
        // It goes away once more, and doesn't come back.
        types();
        assert_eq!(goes.has(), QUIET_UNSEEN);
        b.pass(QUIET_UNSEEN);
        assert!(goes.holds());
        b.pass(1);
        assert!(!goes.holds());
    }
}

/// It could be another program that has the same name. That costs the time in which an
/// issue stays taken after a crash, and nothing else.
#[test]
fn a_second_program_with_the_same_name_keeps_no_claim_going() {
    let goes = Goes::from("main", |on| on.external_id = None);
    let b = &goes.b;
    let (main, tree) = (folder(b, "main"), folder(b, "tree"));
    let types = || goes.somebody_types_in(&tree, Some(&tree), None);
    types();
    // The first one goes on, and its files count as before.
    files_change(b, &main, 180);
    assert!(watched(b, &goes.agent) && goes.holds());
    // Then it crashes. The other one stays, and types something all the time.
    for left in (0..12).rev() {
        b.pass(10 * MINUTE);
        types();
        assert_eq!(goes.has(), left * 10 * MINUTE);
    }
    assert!(goes.holds());
    b.pass(1);
    assert!(!goes.holds());
    // Nor does that bring back what has run out.
    types();
    assert!(!goes.holds());
    assert_eq!(b.store.view_issue(&goes.id).unwrap().claim, None);

    // One that names another run than the session's is surely somebody else. Its last
    // sign was a file, so more time would show.
    let goes = Goes::from("main", |_| ());
    files_change(&goes.b, &folder(&goes.b, "main"), 120);
    assert_eq!(goes.has(), QUIET);
    let tree = folder(&goes.b, "tree");
    goes.somebody_types_in(&tree, Some(&tree), Some("run-2"));
    assert_eq!(goes.has(), QUIET);
    // And whoever is where the session is isn't somewhere else.
    let main = folder(&goes.b, "main");
    let here = Spot::look_up(&Place {
        program: "test".into(),
        folder: main.clone(),
        worktree: Some(main),
        session: Some("run-1".into()),
        program_run: None,
        settings: None,
    });
    goes.b
        .store
        .asked_elsewhere(goes.agent.crew, &here.unwrap())
        .unwrap();
    assert_eq!(goes.has(), QUIET);
}

/// What runs out does so at the same moment, however often somebody asks elsewhere.
#[test]
fn a_command_elsewhere_every_hour_keeps_no_dead_agents_claim() {
    // Its last sign was its claim, or a file.
    for minutes in [0, 60] {
        let goes = Goes::from("main", |on| on.external_id = None);
        let b = &goes.b;
        let tree = folder(b, "tree");
        files_change(b, &folder(b, "main"), minutes);
        let last = heard(b, &goes.agent);
        let mut held_until = b.clock.now();
        // The first one comes soon enough, and then one every hour.
        b.pass(QUIET - MINUTE);
        for _ in 0..12 {
            goes.somebody_types_in(&tree, Some(&tree), None);
            for _ in 0..60 {
                if goes.holds() {
                    held_until = b.clock.now();
                }
                b.pass(MINUTE);
            }
        }
        assert_eq!(held_until, last + QUIET_UNSEEN);
    }
    // One that comes too late brings nothing back.
    let goes = Goes::from("main", |on| on.external_id = None);
    let tree = folder(&goes.b, "tree");
    goes.b.pass(goes.has() + 1);
    goes.somebody_types_in(&tree, Some(&tree), None);
    assert!(!goes.holds());
    let session = "SELECT expires_at FROM sessions WHERE id = ?1";
    let session: i64 = one(&goes.b, session, [&goes.agent.session]);
    assert_eq!(session, goes.b.clock.now() - 1);
}

/// It is heard wherever it is, and what is around it says where it is at work.
#[test]
fn hooks_or_a_wrapper_leave_a_session_where_it_is() {
    for (hooked, wrapped) in [(true, false), (false, true)] {
        let goes = Goes::from("main", |on| (on.hooked, on.wrapped) = (hooked, wrapped));
        let b = &goes.b;
        let (was, tree) = (goes.is_in(), folder(b, "tree"));
        goes.types_in(&tree, Some(&tree));
        goes.types_in(&folder(b, "plain"), None);
        goes.somebody_types_in(&tree, Some(&tree), None);
        assert_eq!(goes.is_in(), was, "hooked {hooked}");
        assert_eq!(goes.has(), QUIET, "hooked {hooked}");
    }
}

/// A file there could be anybody's then, and neither of them would be seen any more. The
/// other one may be in one long command, with nothing but its files to show it.
#[test]
fn nobody_moves_into_a_worktree_where_somebody_else_has_a_claim() {
    for other_has_hooks in [false, true] {
        let goes = Goes::from("main", |_| ());
        let b = &goes.b;
        let (main, tree) = (folder(b, "main"), folder(b, "tree"));
        let other = match other_has_hooks {
            true => with_hooks_in(b, "agent-b", &tree, "run-b"),
            false => in_worktree(b, "agent-b", &tree),
        };
        let (theirs, _) = claim(b, &other);
        b.store.note_watched(&to_watch(b)).unwrap();
        assert!(watched(b, &other));
        let (was, events) = (goes.is_in(), goes.events());
        // It only looks something up there, or works there from now on.
        goes.types_in(&tree, Some(&tree));
        assert_eq!(goes.is_in(), was, "hooks: {other_has_hooks}");
        assert_eq!(goes.events(), events);
        assert_eq!(goes.has(), QUIET_UNSEEN);
        for _ in 0..48 {
            b.pass(5 * MINUTE);
            b.store.note_watched(&to_watch(b)).unwrap();
            b.store.note_change_in(&tree).unwrap();
            b.store.note_change_in(&main).unwrap();
        }
        assert!(watched(b, &other) && watched(b, &goes.agent));
        assert!(held(b, &theirs), "hooks: {other_has_hooks}");
        assert!(goes.holds(), "hooks: {other_has_hooks}");
        // Once the other one has let go of what it had, the way is free.
        b.store.unclaim(&other.ctx(), &theirs, None).unwrap();
        goes.types_in(&tree, Some(&tree));
        assert_ne!(goes.is_in(), was);
    }
}

/// The same for a run that goes on from there: its program is started again or compacted
/// while its agent is in the other one's worktree, its conversation is cleared there, or
/// the agent signs on there by hand.
#[test]
fn a_run_that_goes_on_from_somebody_elses_worktree_stays_where_it_is() {
    for goes_on in ["a start", "a cleared conversation", "signing on by hand"] {
        let b = bench();
        let (main, tree) = (folder(&b, "main"), folder(&b, "tree"));
        let by_hand = goes_on == "signing on by hand";
        let a = match by_hand {
            true => signed_on(&b, "agent-a", &main, Some(&main), |on| {
                on.external_id = Some("run-1".into());
            }),
            false => with_hooks(&b, "agent-a", &main),
        };
        let (mine, _) = claim(&b, &a);
        let other = with_hooks_in(&b, "agent-b", &tree, "run-b");
        let (theirs, _) = claim(&b, &other);
        b.store.note_watched(&to_watch(&b)).unwrap();
        assert!(watched(&b, &other) && watched(&b, &a), "{goes_on}");
        let mut run = "run-1";
        match goes_on {
            "a start" => assert!(says(&b, a.crew, &tree, (run, None), START)),
            "a cleared conversation" => {
                assert!(says(&b, a.crew, &tree, (run, None), Report::Cleared));
                run = "run-2";
                let cleared = Report::Started(Start::Cleared);
                assert!(says(&b, a.crew, &tree, (run, None), cleared));
            }
            _ => {
                let on = SignOn {
                    program: "test".into(),
                    folder: tree.clone(),
                    worktree: Some(tree.clone()),
                    external_id: Some(run.into()),
                    hooked: false,
                    wrapped: false,
                    take_over: false,
                };
                let again = b.store.sign_on(&ctx(a.crew, None), on).unwrap();
                assert_eq!(again, a.session);
            }
        }
        let place = "SELECT worktree FROM sessions WHERE id = ?1";
        let is_in: String = one(&b, place, [&a.session]);
        assert_eq!(Path::new(&is_in), main, "{goes_on}");
        // The other one is in one long command, with nothing but its files to show it.
        for _ in 0..48 {
            b.pass(5 * MINUTE);
            b.store.note_watched(&to_watch(&b)).unwrap();
            b.store.note_change_in(&tree).unwrap();
            match by_hand {
                true => b.store.note_change_in(&main).unwrap(),
                false => assert!(says(&b, a.crew, &tree, (run, None), Report::Working)),
            }
        }
        assert!(held(&b, &theirs), "{goes_on}");
        assert!(held(&b, &mine), "{goes_on}");
    }
}

/// A session that is over doesn't go anywhere.
#[test]
fn a_command_moves_no_session_that_has_ended() {
    let goes = Goes::from("main", |_| ());
    let b = &goes.b;
    b.store.sign_off(&goes.agent.ctx()).unwrap();
    let tree = folder(b, "tree");
    let spot = Spot::look_up(&Place {
        program: "test".into(),
        folder: tree.clone(),
        worktree: Some(tree),
        session: Some("run-1".into()),
        program_run: None,
        settings: None,
    });
    let (was, events) = (goes.is_in(), goes.events());
    b.store
        .asked_from(&goes.agent.session, &spot.unwrap())
        .unwrap();
    assert_eq!((goes.is_in(), goes.events()), (was, events));
}

// ---- What another run is told ----

/// What another run of this agent is told when it wants to sign on there.
fn told(b: &Bench, crew: i64, tree: &Path) -> String {
    let on = SignOn {
        program: "test".into(),
        folder: tree.into(),
        worktree: Some(tree.into()),
        external_id: Some("run-2".into()),
        hooked: false,
        wrapped: false,
        take_over: false,
    };
    match b.store.sign_on(&ctx(crew, None), on) {
        Err(CoreError::StandDown { message, .. }) => message,
        other => panic!("not refused: {other:?}"),
    }
}

/// Files keep a claim, whoever changes them. So the time that is left alone would be wrong
/// for whoever is told that and goes on to work there.
#[test]
fn another_run_is_told_that_files_count() {
    for hooks in [false, true] {
        let b = bench();
        let tree = folder(&b, "tree");
        let agent = match hooks {
            true => with_hooks(&b, "agent-a", &tree),
            false => signed_on(&b, "agent-a", &tree, Some(&tree), |on| {
                on.external_id = Some("run-1".into());
            }),
        };
        // It has claimed nothing yet, so nothing is watched.
        let limit = if hooks { "30 minutes" } else { "2 hours" };
        let no_files =
            format!("If nothing more is heard from it, it makes way by itself in {limit}.");
        let said = told(&b, agent.crew, &tree);
        assert!(said.contains(&no_files), "{said}");

        let (id, _) = claim(&b, &agent);
        b.store.note_watched(&to_watch(&b)).unwrap();
        let unless = |left: &str| {
            format!(
                "If nothing more is heard from it and nothing changes in that folder, it makes \
                 way by itself in {left}. A change there gives it at least 30 minutes from then."
            )
        };
        let here = |left: &str| format!("{} What you change there counts too. If", unless(left));
        b.pass(4 * MINUTE);
        let left = if hooks { "26 minutes" } else { "116 minutes" };
        let said = told(&b, agent.crew, &tree);
        assert!(said.contains(&here(left)), "{said}");

        // With hooks it has crashed by now. Without them it may be at work, or not.
        files_change(&b, &tree, 120);
        b.pass(29 * MINUTE);
        let said = told(&b, agent.crew, &tree);
        assert!(said.contains(&here("1 minute")), "{said}");
        let said = told(&b, agent.crew, &folder(&b, "other"));
        assert!(
            said.contains(&format!("{} If", unless("1 minute"))),
            "{said}"
        );
        // And that is so: one more change, and it has 30 minutes from then.
        assert!(held(&b, &id));
        b.store.note_change_in(&tree).unwrap();
        b.pass(QUIET);
        assert!(held(&b, &id));
        b.pass(1);
        assert!(!held(&b, &id));
    }
}
