//! What an old state brings back, however it got into its place: by going back in Nonlinear, or
//! by hand. It gives nobody anything back without a word, and whoever opens it hears how old it
//! is.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use common::edits::new_project;
use common::{DAY, new_issue, question};
use nonlinear_core::testing::{TestClock, owner_ctx, shown};
use nonlinear_core::{
    Actor, Ctx, Home, NewCrew, NewIssue, NewLabel, SignOn, Snapshot, Store, TrashId, TrashKind,
    go_back, restore_into,
};
use tempfile::TempDir;
use uuid::Uuid;

const PUT_BACK: &str = "Nonlinear's database was put back from a backup.";
const WENT_BACK: &str = "Nonlinear went back to a backup.";

struct Place {
    store: Arc<Store>,
    clock: Arc<TestClock>,
    data: PathBuf,
    // Last, so that the store closes first.
    top: TempDir,
}

/// Opens a data folder as the server does at a start.
fn starts(data: &Path, clock: &Arc<TestClock>) -> Arc<Store> {
    let store = Store::open(Home::open(data).unwrap(), clock.clone()).unwrap();
    store.start_worked().unwrap();
    store.after_going_back().unwrap();
    Arc::new(store)
}

fn place() -> Place {
    let top = TempDir::new().unwrap();
    let clock = Arc::new(TestClock::new());
    let store = starts(&top.path().join("data"), &clock);
    store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    Place {
        data: store.dir().to_owned(),
        store,
        clock,
        top,
    }
}

fn issue(store: &Store, title: &str) -> String {
    let new = NewIssue {
        kind: Some("feature".into()),
        ..new_issue(title)
    };
    store.create_issue(&owner_ctx(), new, true).unwrap()
}

/// An agent on shift, and its key.
fn agent(p: &Place, name: &str) -> (Ctx, String) {
    let new = NewCrew {
        name: name.into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    };
    let (id, key) = p.store.add_crew(&owner_ctx(), new).unwrap();
    let folder = p.top.path().join(format!("work-{id}"));
    fs::create_dir_all(&folder).unwrap();
    let on = SignOn {
        program: "test".into(),
        folder,
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    let mut ctx = Ctx {
        actor: Actor::Crew(id),
        session: None,
        request_id: Some(Uuid::new_v4()),
    };
    ctx.session = Some(p.store.sign_on(&ctx, on).unwrap());
    (ctx, key)
}

fn again(ctx: &Ctx) -> Ctx {
    Ctx {
        request_id: Some(Uuid::new_v4()),
        ..ctx.clone()
    }
}

fn number(ctx: &Ctx) -> i64 {
    match ctx.actor {
        Actor::Crew(id) => id,
        _ => panic!("not somebody of the crew: {ctx:?}"),
    }
}

fn count(store: &Store, sql: &str) -> i64 {
    let count = store.read(|conn| Ok(conn.query_row(sql, [], |row| row.get(0))?));
    count.unwrap()
}

fn sessions(store: &Store) -> i64 {
    count(
        store,
        "SELECT count(*) FROM sessions WHERE ended_at IS NULL",
    )
}

fn claims(store: &Store) -> i64 {
    count(store, "SELECT count(*) FROM claims WHERE ended_at IS NULL")
}

/// The notices that begin like this.
fn notices(store: &Store, what: &str) -> Vec<String> {
    let all = store.open_asks().unwrap().into_iter();
    let texts = all.map(|ask| ask.question);
    texts.filter(|text| text.starts_with(what)).collect()
}

/// An issue that an agent has, a comment on it, and a backup.
fn worked(p: &Place) -> (Snapshot, Ctx, String) {
    let id = issue(&p.store, "One");
    p.store
        .comment(&owner_ctx(), &id, "These words go.")
        .unwrap();
    let (a, key) = agent(p, "agent-a");
    p.store.claim(&again(&a), &id, false, &[]).unwrap();
    (p.store.back_up().unwrap(), a, key)
}

/// Goes back to a backup as the app does, and starts again.
fn goes_back(p: &mut Place, to: &Snapshot) {
    let ready = p.store.get_ready_to_go_back(&to.dir).unwrap();
    let other = starts(&p.top.path().join("elsewhere"), &p.clock);
    drop(std::mem::replace(&mut p.store, other));
    go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.store = starts(&p.data, &p.clock);
}

// ---- By hand ----

/// Restored into a folder of its own, or copied into the place of the database as the text
/// beside the copies says: the first start does the same.
#[test]
fn a_backup_that_was_put_back_by_hand_says_so_and_gives_nobody_a_claim_back() {
    for by_hand in [false, true] {
        let p = place();
        let (snapshot, a, key) = worked(&p);
        p.clock.advance(40 * DAY);
        let new = p.top.path().join("new");
        if by_hand {
            fs::create_dir(&new).unwrap();
            let to = new.join("nonlinear.db");
            fs::copy(snapshot.dir.join("nonlinear.db"), to).unwrap();
        } else {
            restore_into(&snapshot.dir, &new).unwrap();
        }
        let store = starts(&new, &p.clock);
        assert_eq!((claims(&store), sessions(&store)), (0, 0), "{by_hand}");
        let told = notices(&store, PUT_BACK);
        assert_eq!(told.len(), 1, "{told:?}");
        for part in [
            "The last thing in it is from ",
            "What was done after that isn't here.",
            "retired",
            "can mean another issue",
        ] {
            assert!(told[0].contains(part), "{part}: {}", told[0]);
        }
        // Whoever had the issue finds a note there.
        let left = store.view_issue("TST-1").unwrap().handoffs;
        assert_eq!(left.len(), 1);

        // Every key is made anew when the server starts, and the old one opens nothing.
        store.issue_keys(&[number(&a)]).unwrap();
        assert_eq!(store.crew_for_key(&key).unwrap(), None);

        // That is said once. Later starts end nobody's work.
        for ask in store.open_asks().unwrap() {
            store.answer(&owner_ctx(), ask.id, "Read it.").unwrap();
        }
        assert!(Arc::into_inner(store).unwrap().close().is_some());
        let store = starts(&new, &p.clock);
        assert_eq!(notices(&store, PUT_BACK), [""; 0]);
    }
}

/// Stopped before the owner was told. The next start still knows.
#[test]
fn a_start_that_is_cut_off_forgets_nothing_of_it() {
    let p = place();
    let (snapshot, ..) = worked(&p);
    let new = p.top.path().join("new");
    restore_into(&snapshot.dir, &new).unwrap();
    let store = Store::open(Home::open(&new).unwrap(), p.clock.clone()).unwrap();
    store.start_worked().unwrap();
    drop(store);
    let store = starts(&new, &p.clock);
    assert_eq!(notices(&store, PUT_BACK).len(), 1);
    assert_eq!(claims(&store), 0);
}

/// Nothing of this is so for a data folder that goes on, also if it was moved, or if its
/// database was written anew because something was removed for good.
#[test]
fn a_usual_start_says_nothing_of_it() {
    let p = place();
    let (_, _, _) = worked(&p);
    let Place { store, data, .. } = &p;
    let (data, clock) = (data.clone(), p.clock.clone());
    let comment = store.view_issue("TST-1").unwrap().comments[0].id;
    let (kind, id) = (TrashKind::Comment, comment.to_string());
    store.trash(&owner_ctx(), kind, &id).unwrap();
    let these = shown(store, &[TrashId { kind, id }]);
    assert!(store.empty_trash(&owner_ctx(), &these).unwrap().finished);
    assert_eq!(notices(store, PUT_BACK), [""; 0]);
    let Place { store, top, .. } = p;
    assert!(Arc::into_inner(store).unwrap().close().is_some());
    let moved = top.path().join("moved");
    fs::create_dir(&moved).unwrap();
    fs::copy(data.join("nonlinear.db"), moved.join("nonlinear.db")).unwrap();
    for folder in [&data, &moved] {
        let store = starts(folder, &clock);
        assert_eq!(notices(&store, PUT_BACK), [""; 0]);
        assert_eq!((claims(&store), sessions(&store)), (1, 1));
    }
}

// ---- By going back in Nonlinear ----

/// The numbers of the database that is replaced are read before it goes. What was filed after
/// the backup keeps its ID for itself: it stands in branches and in notes.
#[test]
fn new_numbers_begin_above_those_that_were_given_out() {
    let mut p = place();
    let (snapshot, a, _) = worked(&p);
    let asks = |p: &Place, ctx: &Ctx| {
        let mut ask = question("TST-1");
        ask.question = "Which one?".into();
        p.store.ask(&again(ctx), ask).unwrap()
    };
    for title in ["Two", "Three"] {
        issue(&p.store, title);
    }
    let first = asks(&p, &a);
    let comment = p.store.comment(&owner_ctx(), "TST-1", "Hm.").unwrap();
    p.clock.advance(61_000);
    goes_back(&mut p, &snapshot);
    assert_eq!(sessions(&p.store), 0);
    assert_eq!(issue(&p.store, "Another"), "TST-4");
    assert!(p.store.comment(&owner_ctx(), "TST-1", "Hm.").unwrap() > comment);
    let newest = count(&p.store, "SELECT max(id) FROM asks");
    assert!(newest > first, "the notice has a number of its own");
}

/// The same for a team that the backup doesn't have, if the owner makes it again. Nobody has to
/// do that at once: the number is kept, also when Nonlinear goes back once more.
#[test]
fn a_team_that_the_backup_doesnt_have_goes_on_with_its_numbers() {
    let mut p = place();
    let (snapshot, ..) = worked(&p);
    let files = |p: &Place, title: &str| {
        let new = NewIssue {
            team: Some("OTH".into()),
            ..new_issue(title)
        };
        p.store.create_issue(&owner_ctx(), new, true).unwrap()
    };
    p.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    assert_eq!(files(&p, "One"), "OTH-1");
    assert_eq!(files(&p, "Two"), "OTH-2");
    for _ in 0..2 {
        p.clock.advance(61_000);
        goes_back(&mut p, &snapshot);
    }
    p.store.add_team(&owner_ctx(), "oth", "Other").unwrap();
    assert_eq!(files(&p, "Three"), "OTH-3");
    p.store.add_team(&owner_ctx(), "NEW", "New").unwrap();
    let next = "SELECT next_number FROM teams WHERE prefix = ";
    assert_eq!(count(&p.store, &format!("{next}'NEW'")), 1);

    // Nothing is left of it once there is such a team, and the next going back knows the team's
    // own number.
    let kept = "SELECT count(*) FROM settings WHERE key = 'next_numbers'";
    assert_eq!(count(&p.store, kept), 0);
    p.clock.advance(61_000);
    goes_back(&mut p, &snapshot);
    p.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    assert_eq!(files(&p, "Four"), "OTH-4");
}

/// What has only a number in the history, in drafts and in what an agent was told keeps it for
/// itself too.
#[test]
fn a_new_team_status_agent_project_or_label_gets_a_number_of_its_own() {
    let tables = ["teams", "statuses", "crew", "projects", "labels"];
    let mut p = place();
    let (snapshot, ..) = worked(&p);
    let makes = |p: &Place, name: &str| {
        p.store.add_team(&owner_ctx(), name, name).unwrap();
        agent(p, name);
        p.store
            .add_project(&owner_ctx(), new_project(name))
            .unwrap();
        let label = NewLabel {
            team: Some(name.into()),
            group: None,
            name: name.into(),
            color: None,
        };
        p.store.add_label_to_team(&owner_ctx(), label).unwrap();
    };
    let highest = |p: &Place| {
        tables.map(|table| {
            count(
                &p.store,
                &format!("SELECT coalesce(max(id), 0) FROM {table}"),
            )
        })
    };
    let in_the_backup = highest(&p);
    makes(&p, "ONE");
    let given_out = highest(&p);
    p.clock.advance(61_000);
    goes_back(&mut p, &snapshot);
    assert_eq!(highest(&p), in_the_backup);
    makes(&p, "TWO");
    for (at, table) in tables.iter().enumerate() {
        let new = format!(
            "SELECT min(id) FROM {table} WHERE id > {}",
            in_the_backup[at]
        );
        assert_eq!(count(&p.store, &new), given_out[at] + 1, "{table}");
    }
}

/// The notice says who is in the crew again although they were retired since, and that what
/// was removed for good is back.
#[test]
fn the_notice_says_what_the_backup_brought_back() {
    let mut p = place();
    let (snapshot, a, key) = worked(&p);
    let (b, _) = agent(&p, "agent-b");
    let id = "TST-1";
    p.store.unclaim(&again(&a), id, None).unwrap();
    for retired in [&a, &b] {
        let retired = number(retired).to_string();
        p.store
            .trash(&owner_ctx(), TrashKind::Crew, &retired)
            .unwrap();
    }
    let comment = p.store.view_issue(id).unwrap().comments[0].id.to_string();
    p.store
        .trash(&owner_ctx(), TrashKind::Comment, &comment)
        .unwrap();
    let kind = TrashKind::Comment;
    let these = shown(&p.store, &[TrashId { kind, id: comment }]);
    p.store.empty_trash(&owner_ctx(), &these).unwrap();
    p.clock.advance(61_000);
    goes_back(&mut p, &snapshot);
    let told = notices(&p.store, WENT_BACK);
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(
        told[0].contains(
            "These were retired after the backup and are in the crew again: \"agent-a\". Retire \
             them again if they should go."
        ),
        "{}",
        told[0]
    );
    assert!(
        told[0]
            .contains("What you removed from the trash for good after the backup is there again."),
        "{}",
        told[0]
    );
    // It is said once, and by one notice.
    assert_eq!(notices(&p.store, PUT_BACK), [""; 0]);
    // The key from before opens nothing once the server has made new ones.
    p.store.issue_keys(&[number(&a)]).unwrap();
    assert_eq!(p.store.crew_for_key(&key).unwrap(), None);
}

/// If neither is so, the notice says nothing of it.
#[test]
fn the_notice_names_only_what_is_so() {
    let mut p = place();
    let (snapshot, ..) = worked(&p);
    issue(&p.store, "Two");
    p.clock.advance(61_000);
    goes_back(&mut p, &snapshot);
    let told = &notices(&p.store, WENT_BACK)[0];
    for part in ["in the crew again", "for good"] {
        assert!(!told.contains(part), "{part}: {told}");
    }
}
