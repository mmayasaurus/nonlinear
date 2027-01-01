//! What an old state brings back, however it got into its place: by going back in Nonlinear, or
//! by hand. It gives nobody anything back without a word, and whoever opens it hears how old it
//! is.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use common::edits::{edit, new_project};
use common::{DAY, new_issue, question};
use nonlinear_core::testing::{TestClock, owner_ctx, shown};
use nonlinear_core::{
    AccountMove, Actor, AiProgram, Change, ChatPlace, Clock, CoreError, Ctx, Edit, Field, Home, Ms,
    NewAccount, NewChat, NewCrew, NewIssue, NewLabel, PullState, RepoFacts, RepoSeen, Report,
    SaidState, SeenPull, SignOn, Snapshot, Store, TrashId, TrashKind, What, WhichAccount, go_back,
    restore_into,
};
use nonlinear_wire::VoteResult;
use serde_json::json;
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
    use nonlinear_core::find::{Numbers, WIDTH};
    let stop = std::sync::atomic::AtomicBool::new(false);
    for by_hand in [false, true] {
        let p = place();
        let dir = tempfile::Builder::new()
            .prefix("notes-")
            .tempdir_in("/tmp")
            .unwrap();
        let picked = p.store.pick_docs_folder(dir.path(), None).unwrap();
        let folder = p
            .store
            .save_docs_folder(
                &owner_ctx(),
                &picked,
                nonlinear_core::docs_folders::DocsSettings {
                    agents: true,
                    write: true,
                    ..Default::default()
                },
                false,
                &(),
            )
            .unwrap();
        let file = dir.path().join("note.md");
        fs::write(&file, "original").unwrap();
        let change = p
            .store
            .write_docs_text(
                &owner_ctx(),
                folder,
                0,
                &nonlinear_wire::DocsEdit::Text {
                    path: "note.md".into(),
                    base: "original".into(),
                    text: "new".into(),
                },
                |_| unreachable!(),
            )
            .unwrap();
        if by_hand {
            p.store
                .set_pref(&owner_ctx(), "finding.meaning", true.into())
                .unwrap();
        }
        let (snapshot, a, key) = worked(&p);
        p.clock.advance(40 * DAY);
        let new = p.top.path().join("new");
        if by_hand {
            fs::create_dir(&new).unwrap();
            let to = new.join("nonlinear.db");
            fs::copy(snapshot.dir.join("nonlinear.db"), to).unwrap();
            // A hand restore may leave the previous reader’s stamp beside the backup.
            let round = p.store.finding_round();
            p.store
                .prepared_passages(&round, &[], None, false, &stop)
                .unwrap();
            assert!(
                p.store
                    .same_reader(&round, &Numbers([1; WIDTH]), &stop)
                    .unwrap()
            );
            fs::copy(p.data.join("finding.db"), new.join("finding.db")).unwrap();
        } else {
            restore_into(&snapshot.dir, &new).unwrap();
        }
        let store = Arc::new(Store::open(Home::open(&new).unwrap(), p.clock.clone()).unwrap());
        store.start_worked().unwrap();
        assert!(!store.finding().unwrap().meaning);
        assert_eq!(store.finding_after_backup().unwrap(), by_hand);
        if by_hand {
            store
                .set_pref(&owner_ctx(), "finding.meaning", false.into())
                .unwrap();
            assert!(!store.finding_after_backup().unwrap());
        }
        let round = store.finding_round();
        store
            .prepared_passages(&round, &[], None, false, &stop)
            .unwrap();
        assert!(
            store
                .same_reader(&round, &Numbers([2; WIDTH]), &stop)
                .unwrap()
        );
        let restored = store.docs_folders(&owner_ctx()).unwrap().remove(0);
        assert!(!restored.agents && !restored.write);
        assert_eq!(
            store
                .docs_changes(&owner_ctx(), folder, Some(change))
                .unwrap()[0]
                .before
                .as_deref(),
            Some("original")
        );
        assert_eq!(fs::read_to_string(&file).unwrap(), "new");
        store
            .add_docs_folder(&owner_ctx(), &restored, None, true, false)
            .unwrap();
        store.after_going_back().unwrap();
        assert!(store.docs_folders(&owner_ctx()).unwrap()[0].agents);
        assert_eq!((claims(&store), sessions(&store)), (0, 0), "{by_hand}");
        let told = notices(&store, PUT_BACK);
        assert_eq!(told.len(), 1, "{told:?}");
        for part in [
            "The latest change was ",
            "What was done after that isn't here.",
            "retired",
            "can mean another issue",
            "The backup brought back the list of AI accounts and who uses them. It didn't bring \
             back sign-ins or account folders. Check each agent's account before starting a \
             program.",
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
        told[0].contains(
            "Items you permanently removed from Trash after this backup have been restored."
        ),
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

// ---- Mends for review findings ----

/// A companion key from a backup must stop working from the first moment, and no account
/// may stay locked by a companion from the backup (whether on shift or already signed off).
#[test]
fn an_old_key_of_a_backup_cant_act_as_companion_or_lock_an_account() {
    for by_hand in [false, true] {
        for signed_off in [false, true] {
            let mut p = place();
            let account = NewAccount {
                label: "Second".into(),
                program: AiProgram::Claude,
                own_key: false,
                usual: false,
            };
            let folder = format!("claude-{}", Uuid::new_v4().simple());
            let account_id = p
                .store
                .add_account(&owner_ctx(), &account, &folder)
                .unwrap();
            let which = WhichAccount {
                id: account_id,
                program: AiProgram::Claude,
            };
            let new = NewCrew {
                name: "agent-a".into(),
                family: "one".into(),
                portrait: None,
                strengths: String::new(),
                account_label: Some("Second".into()),
                teams: Vec::new(),
            };
            let (crew_id, key) = p.store.add_crew(&owner_ctx(), new).unwrap();
            let work = p.top.path().join("work-a");
            fs::create_dir_all(&work).unwrap();
            let on = SignOn {
                program: "claude".into(),
                folder: work,
                worktree: None,
                external_id: Some("run-1".into()),
                hooked: false,
                wrapped: true,
                take_over: false,
            };
            let mut ctx = Ctx {
                actor: Actor::Crew(crew_id),
                session: None,
                request_id: Some(Uuid::new_v4()),
            };
            ctx.session = Some(p.store.sign_on(&ctx, on).unwrap());
            let key_id = count(
                &p.store,
                "SELECT id FROM crew_keys WHERE revoked_at IS NULL",
            );
            if signed_off {
                p.store.sign_off(&again(&ctx)).unwrap();
            }
            let snapshot = p.store.back_up().unwrap();
            // More than `Limits::gap` (2 min), so `catch_up` runs on the restored DB.
            p.clock.advance(5 * 60_000);

            let usual = WhichAccount {
                id: None,
                program: AiProgram::Claude,
            };
            let reassign = [AccountMove {
                crew: crew_id,
                account: usual,
            }];
            if by_hand {
                let new_dir = p.top.path().join(format!("hand-{signed_off}"));
                fs::create_dir(&new_dir).unwrap();
                fs::copy(
                    snapshot.dir.join("nonlinear.db"),
                    new_dir.join("nonlinear.db"),
                )
                .unwrap();
                let opened = Store::open(Home::open(&new_dir).unwrap(), p.clock.clone()).unwrap();
                // Dead from the very first moment, even before `after_going_back` or `issue_keys`.
                assert_eq!(
                    opened.crew_for_key(&key).unwrap(),
                    None,
                    "by_hand={by_hand}, signed_off={signed_off}"
                );
                assert_eq!(
                    opened.companion_for_key(&key).unwrap(),
                    None,
                    "by_hand={by_hand}, signed_off={signed_off}"
                );
                opened.start_worked().unwrap();
                opened.issue_keys(&[crew_id]).unwrap();
                opened.tick().unwrap();
                opened.after_going_back().unwrap();
                assert_eq!(
                    opened.companion_for_key(&key).unwrap(),
                    None,
                    "by_hand={by_hand}, signed_off={signed_off}"
                );
                assert!(matches!(
                    opened.report_after_retirement(key_id, "run-1", Report::Running),
                    Err(CoreError::UnknownKey)
                ));
                opened
                    .remove_account(&owner_ctx(), which, &reassign)
                    .unwrap_or_else(|why| {
                        panic!("account stayed locked (by_hand={by_hand}, signed_off={signed_off}): {why}")
                    });
            } else {
                goes_back(&mut p, &snapshot);
                assert_eq!(
                    p.store.crew_for_key(&key).unwrap(),
                    None,
                    "by_hand={by_hand}, signed_off={signed_off}"
                );
                assert_eq!(
                    p.store.companion_for_key(&key).unwrap(),
                    None,
                    "by_hand={by_hand}, signed_off={signed_off}"
                );
                assert!(matches!(
                    p.store
                        .report_after_retirement(key_id, "run-1", Report::Running),
                    Err(CoreError::UnknownKey)
                ));
                p.store
                    .remove_account(&owner_ctx(), which, &reassign)
                    .unwrap_or_else(|why| {
                        panic!("account stayed locked (by_hand={by_hand}, signed_off={signed_off}): {why}")
                    });
            }
        }
    }
}

/// On `go_back` to a backup older than `Limits::gap` (2 min), `catch_up` must not insert a
/// `clock.gap` event with an old event ID from before `numbers_go_on`.
#[test]
fn go_back_writes_no_event_with_an_old_number_after_a_clock_gap() {
    let mut p = place();
    let (snapshot, ..) = worked(&p);
    let snapshot_last: i64 = rusqlite::Connection::open(snapshot.dir.join("nonlinear.db"))
        .unwrap()
        .query_row("SELECT max(id) FROM events", [], |r| r.get(0))
        .unwrap();
    for title in ["Two", "Three", "Four"] {
        issue(&p.store, title);
    }
    let after_backup_last = count(&p.store, "SELECT max(id) FROM events");
    assert!(after_backup_last > snapshot_last);
    // Any normal hourly backup is older than 2 min (`Limits::gap`).
    p.clock.advance(10 * 60_000);
    goes_back(&mut p, &snapshot);
    let reused: Vec<(i64, String)> = p
        .store
        .read(|conn| {
            let mut stmt =
                conn.prepare("SELECT id, kind FROM events WHERE id > ?1 AND id <= ?2 ORDER BY id")?;
            let rows = stmt
                .query_map([snapshot_last, after_backup_last], |r| {
                    Ok((r.get(0)?, r.get(1)?))
                })?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
        .unwrap();
    assert_eq!(
        reused,
        [],
        "events wrote with IDs from before numbers_go_on"
    );
}

/// A claim whose expiry has passed while `|now - last_tick| <= Limits::gap` must end as
/// "went back" with its backup handoff note (and above old IDs on `go_back`), never as "quiet".
#[test]
fn an_expired_claim_ends_by_going_back_not_as_quiet() {
    for by_hand in [false, true] {
        let mut p = place();
        let id = issue(&p.store, "One");
        let (a, _key) = agent(&p, "agent-a");
        p.store.claim(&again(&a), &id, false, &[]).unwrap();
        let expires: Ms = count(
            &p.store,
            "SELECT expires_at FROM claims WHERE ended_at IS NULL",
        );
        // Move to 30 s before expiry and tick so `last_tick = expires - 30_000`.
        let before_expiry = expires - 30_000;
        let advance = before_expiry - p.clock.now();
        // Step in small increments so `catch_up` does not extend `expires_at`.
        let mut left = advance;
        while left > 0 {
            let step = left.min(60_000);
            p.clock.advance(step);
            p.store.tick().unwrap();
            left -= step;
        }
        let snapshot = p.store.back_up().unwrap();
        let backup_event = count(&p.store, "SELECT max(id) FROM events");
        let backup_handoff = count(&p.store, "SELECT coalesce(max(id), 0) FROM handoffs");
        // Write post-backup events and a handoff so old IDs would collide if reused.
        issue(&p.store, "Two");
        p.store
            .handoff(
                &again(&a),
                &id,
                nonlinear_core::NewHandoff {
                    tried: "Tried".into(),
                    works: String::new(),
                    next: String::new(),
                    branch: None,
                },
            )
            .unwrap();
        let after_event = count(&p.store, "SELECT max(id) FROM events");
        let after_handoff = count(&p.store, "SELECT max(id) FROM handoffs");
        // Advance 61 s from `before_expiry`: `<= Limits::gap` (120 s), and `now > expires`!
        p.clock.advance(61_000);

        let store = if by_hand {
            let new_dir = p.top.path().join("hand-expired");
            fs::create_dir(&new_dir).unwrap();
            fs::copy(
                snapshot.dir.join("nonlinear.db"),
                new_dir.join("nonlinear.db"),
            )
            .unwrap();
            let store = Store::open(Home::open(&new_dir).unwrap(), p.clock.clone()).unwrap();
            // Simulate server startup order in `lib.rs`: `issue_keys`, `tick`, `after_going_back`.
            store.issue_keys(&[number(&a)]).unwrap();
            store.tick().unwrap();
            store.start_worked().unwrap();
            store.after_going_back().unwrap();
            Arc::new(store)
        } else {
            goes_back(&mut p, &snapshot);
            Arc::clone(&p.store)
        };

        let reasons: Vec<String> = store
            .read(|c| {
                let mut stmt = c.prepare("SELECT end_reason FROM claims ORDER BY id")?;
                let rows = stmt
                    .query_map([], |r| r.get(0))?
                    .collect::<Result<Vec<_>, _>>()?;
                Ok(rows)
            })
            .unwrap();
        assert_eq!(reasons, ["went back"], "by_hand={by_hand}");
        let handoffs = store.view_issue(&id).unwrap().handoffs;
        assert_eq!(handoffs.len(), 1, "by_hand={by_hand}");
        let note = handoffs[0].reason.as_deref().unwrap_or_default();
        assert!(
            note.contains("in which this claim was still open"),
            "by_hand={by_hand}: {note:?}"
        );
        if !by_hand {
            let ended_event = count(
                &store,
                "SELECT max(id) FROM events WHERE kind = 'claim.end'",
            );
            let handoff_id = count(&store, "SELECT max(id) FROM handoffs");
            assert!(
                ended_event > after_event && ended_event > backup_event,
                "ended_event={ended_event}, after_event={after_event}"
            );
            assert!(
                handoff_id > after_handoff && handoff_id > backup_handoff,
                "handoff_id={handoff_id}, after_handoff={after_handoff}"
            );
        }
    }
}

/// Asks somebody of the crew for a vote on an issue, in a team that has a scale from here on.
fn ask_for_vote(store: &Store, id: &str, who: &str) {
    let (off, any) = (json!({ "scale": "off" }), json!({ "scale": "any" }));
    // It has one already if this isn't the first vote.
    let _ = store.edit(
        &owner_ctx(),
        &[edit(What::Team("TST".into()), Field::Estimates, off, any)],
    );
    store
        .ask_for_vote(&owner_ctx(), &[id.to_owned()], &[who.to_owned()], None)
        .unwrap();
}

/// Whether a vote runs on an issue, and how many gave a number in the rounds that are over.
fn votes_on(store: &Store, id: &str) -> (bool, Vec<usize>) {
    let votes = store
        .votes(Actor::Owner, Some(id), None, None)
        .unwrap()
        .issues
        .remove(0);
    let said = |round: &nonlinear_wire::EndedVote| match &round.result {
        VoteResult::TooFew { said, .. } | VoteResult::AllSay { said, .. } => said.len(),
        VoteResult::Apart { others, .. } => others.len() + 2,
    };
    (
        votes.running.is_some(),
        votes.ended.iter().map(said).collect(),
    )
}

/// Everything a backup can hold from another day is settled in the same way whether Nonlinear
/// goes back through the window or the owner copies the backup database in by hand.
#[test]
fn going_back_and_putting_back_by_hand_do_the_same_things() {
    let mut p = place();
    // 1. Two AI accounts: one stays (with a live companion), one is removed with a pending folder.
    let add_acc = |label: &str| {
        let new = NewAccount {
            label: label.into(),
            program: AiProgram::Claude,
            own_key: false,
            usual: false,
        };
        let folder = format!("claude-{}", Uuid::new_v4().simple());
        let id = p.store.add_account(&owner_ctx(), &new, &folder).unwrap();
        WhichAccount {
            id,
            program: AiProgram::Claude,
        }
    };
    let active_acc = add_acc("Active");
    let removed_acc = add_acc("Removed");
    p.store
        .remove_account(&owner_ctx(), removed_acc, &[])
        .unwrap();
    assert!(p.store.removed_accounts().unwrap()[0].left.is_some());

    // 2. Crew member on `Active`, with a `non run` companion + open claim on TST-1 + signed-off companion.
    let id1 = issue(&p.store, "Claimed issue");
    let id2 = issue(&p.store, "GitHub issue");
    let new = NewCrew {
        name: "agent-a".into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: Some("Active".into()),
        teams: Vec::new(),
    };
    let (crew_id, key) = p.store.add_crew(&owner_ctx(), new).unwrap();
    let work = p.top.path().join("work-all");
    fs::create_dir_all(&work).unwrap();
    let on = SignOn {
        program: "claude".into(),
        folder: work,
        worktree: None,
        external_id: Some("run-all".into()),
        hooked: false,
        wrapped: true,
        take_over: false,
    };
    let mut a = Ctx {
        actor: Actor::Crew(crew_id),
        session: None,
        request_id: Some(Uuid::new_v4()),
    };
    a.session = Some(p.store.sign_on(&a, on).unwrap());
    // The claim starts a pending match. Ending it on restore must not
    // create a match in the other view either.
    for (name, unclaimed) in [("Claimed", false), ("Unclaimed", true)] {
        let (id, _) = p.store.save_view(&owner_ctx(), nonlinear_wire::SavedView {
            id: 0, revision: 0, team: None, project: None, name: name.into(), icon: "list".into(),
            view: json!({"v":2,"layout":"list","filter":[{"by":"who","is":unclaimed,"any":[null]}]}),
            table: json!({}),
        }).unwrap();
        p.store
            .set_bell(
                &owner_ctx(),
                &nonlinear_wire::BellTarget::View(id),
                nonlinear_wire::Bell::View {
                    begins: true,
                    finished: false,
                },
            )
            .unwrap();
    }
    p.store.claim(&again(&a), &id1, false, &[]).unwrap();
    assert_eq!(
        count(
            &p.store,
            "SELECT count(*) FROM saved_views WHERE bell_due IS NOT NULL"
        ),
        1
    );

    // 3. Chat with `their_id` and a `'coming'` answer.
    let chat_id = p
        .store
        .chat_new(
            &owner_ctx(),
            &NewChat {
                place: ChatPlace::Account {
                    program: AiProgram::Claude,
                    account: None,
                },
                model: "model-a".into(),
            },
        )
        .unwrap();
    p.store.chat_their_id(chat_id, Some("their-1")).unwrap();
    let said = p.store.chat_say(&owner_ctx(), chat_id, "Hi", &[]).unwrap();
    let answer = p.store.chat_take(said).unwrap().unwrap();
    p.store.chat_add(&[(answer, "So far".into())]).unwrap();
    p.store.chat_save().unwrap();

    // 4. Linked GitHub repo on team TST.
    let link_edit = Edit {
        what: What::Team("TST".into()),
        changes: vec![Change {
            field: Field::Repos,
            from: json!([]),
            to: json!(["somebody/something"]),
        }],
    };
    p.store.edit(&owner_ctx(), &[link_edit]).unwrap();
    let gh_base = p.clock.now() - 10_000;
    let facts = RepoFacts {
        github_id: 5,
        name: "somebody/something".into(),
        private: true,
        default_branch: "main".into(),
    };
    p.store
        .saw_pulls(
            &RepoSeen {
                linked_as: "somebody/something".into(),
                answered_at: gh_base,
                ahead: Some(0),
                last_look: None,
                whole: true,
                facts: Some(facts.clone()),
            },
            &[],
        )
        .unwrap();

    // 5. Stale pending second-copy marker from the backup's day.
    let pending_at = p.clock.now();
    p.store
        .write(&owner_ctx(), "seed_pending", &pending_at, |tx| {
            tx.conn.execute(
                "INSERT OR REPLACE INTO settings(key, value) VALUES('backup.not_copied', ?1)",
                [json!({
                    "first": [], "second": [], "told": [],
                    "pending": [pending_at, 1]
                })
                .to_string()],
            )?;
            tx.event("note", None, json!(null), json!("seed pending"))
        })
        .unwrap();

    // Votes that run: after the backup somebody may see the numbers in them. One is on an issue
    // in the trash, where it only rests.
    let in_trash = issue(&p.store, "In the trash");
    for id in [&id1, &in_trash] {
        ask_for_vote(&p.store, id, "agent-a");
        p.store.vote(&owner_ctx(), id, Some(5.0), "").unwrap();
    }
    p.store
        .trash(&owner_ctx(), TrashKind::Issue, &in_trash)
        .unwrap();

    // 6. When the attached files of that day were read, which the backup before noted.
    p.store.back_up().unwrap();
    let read_times = "SELECT count(*) FROM settings WHERE key = 'backup.read_parts'";
    assert_eq!(count(&p.store, read_times), 1);

    // Make the backup holding all of the above.
    let snapshot = p.store.back_up().unwrap();
    let gh_between = gh_base + 30_000;
    // Advance clock > 2 min so `catch_up` also runs.
    p.clock.advance(5 * 60_000);
    let gh_restore = gh_base + 5 * 60_000;
    let gh_after = gh_restore + 60_000;

    // Restore Way 2 (by hand) into a separate folder at the same clock time.
    let hand_dir = p.top.path().join("by-hand");
    fs::create_dir(&hand_dir).unwrap();
    fs::copy(
        snapshot.dir.join("nonlinear.db"),
        hand_dir.join("nonlinear.db"),
    )
    .unwrap();
    let hand = Store::open(Home::open(&hand_dir).unwrap(), p.clock.clone()).unwrap();
    hand.issue_keys(&[crew_id]).unwrap();
    hand.tick().unwrap();
    hand.start_worked().unwrap();
    hand.after_going_back().unwrap();
    let hand = Arc::new(hand);

    // Restore Way 1 (`go_back`) at the same clock time (without `note.github`).
    // Clear the live store's github_time so both start from the same knowledge.
    goes_back(&mut p, &snapshot);

    // Inspect and compare BOTH stores across everything a backup can hold.
    let inspect = |store: &Store, label: &str| {
        store.tick().unwrap();
        assert_eq!(
            count(
                store,
                "SELECT count(*) FROM saved_views WHERE bell_due IS NOT NULL"
            ),
            0,
            "{label}"
        );
        assert_eq!(
            count(store, "SELECT count(*) FROM inbox WHERE kind='in_view'"),
            0,
            "{label}"
        );
        assert_eq!(claims(store), 0, "{label}: open claims");
        assert_eq!(sessions(store), 0, "{label}: open sessions");
        assert_eq!(
            count(
                store,
                "SELECT count(*) FROM sessions WHERE companion_heard IS NOT NULL"
            ),
            0,
            "{label}: companion_heard"
        );
        assert_eq!(store.crew_for_key(&key).unwrap(), None, "{label}: crew key");
        assert_eq!(
            store.companion_for_key(&key).unwrap(),
            None,
            "{label}: companion key"
        );
        // Claim ended as "went back" with its handoff note.
        let end_reason: String = store
            .read(|c| {
                Ok(c.query_row(
                    "SELECT end_reason FROM claims ORDER BY id DESC LIMIT 1",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        assert_eq!(end_reason, "went back", "{label}: claim end_reason");
        assert_eq!(
            store.view_issue(&id1).unwrap().handoffs.len(),
            1,
            "{label}: handoff note"
        );
        // Removed account's folder is left alone so `removed::once_more` won't sign out or trash it.
        let removed = store.removed_accounts().unwrap();
        assert_eq!(removed.len(), 1, "{label}: removed_accounts");
        assert_eq!(removed[0].left, None, "{label}: removed.left");
        assert!(removed[0].left_alone, "{label}: removed.left_alone");
        // Active account is NOT locked and can be removed immediately.
        let usual = WhichAccount {
            id: None,
            program: AiProgram::Claude,
        };
        store
            .remove_account(
                &owner_ctx(),
                active_acc,
                &[AccountMove {
                    crew: crew_id,
                    account: usual,
                }],
            )
            .unwrap_or_else(|why| panic!("{label}: active account locked: {why}"));
        // Chat: `their_id` cleared (copies kept), `'coming'` answer stopped with saved words.
        assert_eq!(
            store.chat_to_run(chat_id).unwrap().their_id,
            None,
            "{label}: chat.their_id"
        );
        assert_ne!(
            store
                .read(|c| Ok(
                    c.query_row("SELECT copies FROM chats", [], |r| r.get::<_, String>(0))?
                ))
                .unwrap(),
            "[]",
            "{label}: chat.copies"
        );
        let page = store.chat(chat_id, None).unwrap();
        assert_eq!(page.said[1].words, "So far", "{label}: chat words");
        assert_eq!(
            page.said[1].state,
            SaidState::Stopped,
            "{label}: chat state"
        );
        assert_eq!(
            store.chats_were_cut_off().unwrap(),
            0,
            "{label}: chats_were_cut_off"
        );
        // A vote is over, with what was said in it. Nobody votes who may know the numbers.
        store
            .put_back(&owner_ctx(), TrashKind::Issue, &in_trash)
            .unwrap();
        for id in [&id1, &in_trash] {
            assert_eq!(votes_on(store, id), (false, vec![1]), "{label}: votes");
        }
        // Stale pending second-copy marker cleared and no false notice raised.
        let lacking: Option<String> = store
            .read(|c| {
                use rusqlite::OptionalExtension;
                Ok(c.query_row(
                    "SELECT value FROM settings WHERE key = 'backup.not_copied'",
                    [],
                    |r| r.get(0),
                )
                .optional()?)
            })
            .unwrap();
        let pending = lacking
            .as_deref()
            .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
            .and_then(|v| v.get("pending").cloned());
        assert!(pending.is_none(), "{label}: stale pending={pending:?}");
        let second_notices: Vec<_> = store
            .open_asks()
            .unwrap()
            .into_iter()
            .filter(|a| a.question.contains("confirm the copy"))
            .collect();
        assert!(
            second_notices.is_empty(),
            "{label}: false pending notice: {second_notices:?}"
        );
        // Other files can be there now, so nobody knows when they were read.
        assert_eq!(count(store, read_times), 0, "{label}: read times");
        // `put_back` setting cleared.
        assert_eq!(
            count(
                store,
                "SELECT count(*) FROM settings WHERE key = 'put_back'"
            ),
            0,
            "{label}: put_back setting"
        );
        // GitHub restore baseline: `pulls.restore_event` > 0 and `pulls.github == ""`.
        let restore_event: i64 = store
            .read(|c| {
                Ok(c.query_row(
                    "SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'pulls.restore_event'",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        assert!(restore_event > 0, "{label}: pulls.restore_event");
        let pulls_github: String = store
            .read(|c| {
                Ok(c.query_row(
                    "SELECT value FROM settings WHERE key = 'pulls.github'",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        assert_eq!(pulls_github, "", "{label}: pulls.github");
        // A PR merged after the backup and before the restore must NOT auto-finish TST-2.
        let pr_between = SeenPull {
            number: 5,
            title: format!("Closes {id2}"),
            body: format!("Closes {id2}"),
            branch: "fix-before".into(),
            base: "main".into(),
            stack_base: None,
            commit: "c1".into(),
            state: PullState::Merged,
            from: Some("somebody/something".into()),
            by_a_person: true,
            work: nonlinear_core::SeenWork {
                viewer: true,
                author_id: Some("1".into()),
                checks: Some((1, 0, 0)),
                ..Default::default()
            },
            created_at: gh_between - 1000,
            merged_at: Some(gh_between),
            closed_at: Some(gh_between),
            updated_at: gh_between,
        };
        store
            .saw_pulls(
                &RepoSeen {
                    linked_as: "somebody/something".into(),
                    answered_at: gh_restore,
                    ahead: Some(0),
                    last_look: None,
                    whole: true,
                    facts: Some(facts.clone()),
                },
                &[pr_between],
            )
            .unwrap();
        assert_eq!(
            store.view_issue(&id2).unwrap().status_kind,
            "todo",
            "{label}: pre-restore merge auto-finished restored issue"
        );
        // A PR merged AFTER the restore MUST still move TST-2 (feature -> needs_check).
        let pr_after = SeenPull {
            number: 6,
            title: format!("Closes {id2}"),
            body: format!("Closes {id2}"),
            branch: "fix-after".into(),
            base: "main".into(),
            stack_base: None,
            commit: "c2".into(),
            state: PullState::Merged,
            from: Some("somebody/something".into()),
            by_a_person: true,
            work: nonlinear_core::SeenWork {
                viewer: true,
                author_id: Some("1".into()),
                checks: Some((1, 0, 0)),
                ..Default::default()
            },
            created_at: gh_after - 1000,
            merged_at: Some(gh_after),
            closed_at: Some(gh_after),
            updated_at: gh_after,
        };
        store
            .saw_pulls(
                &RepoSeen {
                    linked_as: "somebody/something".into(),
                    answered_at: gh_after + 1000,
                    ahead: Some(0),
                    last_look: None,
                    whole: true,
                    facts: Some(facts.clone()),
                },
                &[pr_after],
            )
            .unwrap();
        assert_eq!(
            store.view_issue(&id2).unwrap().status_kind,
            "needs_check",
            "{label}: post-restore merge failed to move issue"
        );
    };

    inspect(&p.store, "go_back");
    inspect(&hand, "by_hand");
}

/// If settling a backup put back by hand is delayed until after work has begun on the restored
/// store, settling ends only what came from the backup and leaves post-start claims, sessions,
/// companions, and chats untouched.
#[test]
fn settling_by_hand_leaves_post_start_work_alone() {
    let p = place();
    let add_acc = |label: &str| {
        let new = NewAccount {
            label: label.into(),
            program: AiProgram::Claude,
            own_key: false,
            usual: false,
        };
        let folder = format!("claude-{}", Uuid::new_v4().simple());
        let id = p.store.add_account(&owner_ctx(), &new, &folder).unwrap();
        WhichAccount {
            id,
            program: AiProgram::Claude,
        }
    };
    let active_acc = add_acc("Active");
    let removed_acc = add_acc("Removed");
    p.store
        .remove_account(&owner_ctx(), removed_acc, &[])
        .unwrap();

    let id1 = issue(&p.store, "From backup");
    let id2 = issue(&p.store, "Post-start");
    let new_crew = |name: &str| NewCrew {
        name: name.into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: Some("Active".into()),
        teams: Vec::new(),
    };
    let (a_id, _) = p.store.add_crew(&owner_ctx(), new_crew("agent-a")).unwrap();
    let (b_id, _) = p.store.add_crew(&owner_ctx(), new_crew("agent-b")).unwrap();
    let work_a = p.top.path().join("work-a-backup");
    let work_b = p.top.path().join("work-b-post");
    fs::create_dir_all(&work_a).unwrap();
    fs::create_dir_all(&work_b).unwrap();
    let sign_on = |store: &Store, crew_id: i64, folder: &Path, run: &str| {
        let on = SignOn {
            program: "claude".into(),
            folder: folder.to_owned(),
            worktree: None,
            external_id: Some(run.into()),
            hooked: false,
            wrapped: true,
            take_over: false,
        };
        let mut ctx = Ctx {
            actor: Actor::Crew(crew_id),
            session: None,
            request_id: Some(Uuid::new_v4()),
        };
        ctx.session = Some(store.sign_on(&ctx, on).unwrap());
        ctx
    };
    let a = sign_on(&p.store, a_id, &work_a, "run-a");
    p.store.claim(&again(&a), &id1, false, &[]).unwrap();
    ask_for_vote(&p.store, &id1, "agent-a");

    let chat1 = p
        .store
        .chat_new(
            &owner_ctx(),
            &NewChat {
                place: ChatPlace::Account {
                    program: AiProgram::Claude,
                    account: None,
                },
                model: "model-a".into(),
            },
        )
        .unwrap();
    p.store.chat_their_id(chat1, Some("their-old")).unwrap();
    let q1 = p.store.chat_say(&owner_ctx(), chat1, "Old", &[]).unwrap();
    let ans1 = p.store.chat_take(q1).unwrap().unwrap();
    p.store.chat_add(&[(ans1, "Old partial".into())]).unwrap();
    p.store.chat_save().unwrap();
    p.store.write(&owner_ctx(), "approval", &(), |tx| {
        tx.conn.execute("INSERT INTO repos(name) VALUES('a/b')", [])?;
        tx.conn.execute("INSERT INTO pull_requests(repo_id,number,title,branch,state,into_default,commit_id,approved,updated_at)
            VALUES(last_insert_rowid(),7,'One','work','open',1,'head','head',1)", [])?;
        tx.event("note", None, json!(null), json!("approved a pull request"))
    }).unwrap();

    let snapshot = p.store.back_up().unwrap();
    // Advance past quiet timeout (2 hours).
    p.clock.advance(2 * 60 * 60_000);

    let hand_dir = p.top.path().join("hand-delayed");
    fs::create_dir(&hand_dir).unwrap();
    fs::copy(
        snapshot.dir.join("nonlinear.db"),
        hand_dir.join("nonlinear.db"),
    )
    .unwrap();
    let hand = Store::open(Home::open(&hand_dir).unwrap(), p.clock.clone()).unwrap();
    hand.start_worked().unwrap();
    hand.issue_keys(&[a_id, b_id]).unwrap();
    // Removed account folder from the backup is already marked left_alone on open,
    // before `after_going_back` even runs.
    let removed = hand.removed_accounts().unwrap();
    assert_eq!(removed.len(), 1);
    assert_eq!(removed[0].left, None);
    assert!(removed[0].left_alone);

    // Tick before settling: backup claim must stay open (not ended as quiet).
    hand.tick().unwrap();
    assert_eq!(claims(&hand), 1);

    // Now post-start work happens before `after_going_back` succeeds.
    let b = sign_on(&hand, b_id, &work_b, "run-b");
    hand.claim(&again(&b), &id2, false, &[]).unwrap();
    ask_for_vote(&hand, &id2, "agent-b");
    let chat2 = hand
        .chat_new(
            &owner_ctx(),
            &NewChat {
                place: ChatPlace::Account {
                    program: AiProgram::Claude,
                    account: None,
                },
                model: "model-a".into(),
            },
        )
        .unwrap();
    hand.chat_their_id(chat2, Some("their-new")).unwrap();
    let q2 = hand.chat_say(&owner_ctx(), chat2, "New", &[]).unwrap();
    let ans2 = hand.chat_take(q2).unwrap().unwrap();
    hand.chat_add(&[(ans2, "New partial".into())]).unwrap();
    hand.chat_save().unwrap();

    let approved = || {
        count(
            &hand,
            "SELECT count(*) FROM pull_requests WHERE approved=commit_id",
        )
    };
    assert_eq!(approved(), 0);
    hand.write(&owner_ctx(), "approval", &(), |tx| {
        tx.conn.execute(
            "UPDATE pull_requests SET approved=commit_id WHERE number=7",
            [],
        )?;
        tx.event("note", None, json!(null), json!("approved a pull request"))
    })
    .unwrap();

    // Delayed settle runs now.
    hand.after_going_back().unwrap();

    assert_eq!(approved(), 1);
    // Backup claim & session ended; post-start claim & session survived.
    assert_eq!(claims(&hand), 1, "post-start claim must stay open");
    assert_eq!(sessions(&hand), 1, "post-start session must stay open");
    let v1 = hand.view_issue(&id1).unwrap();
    assert!(v1.claim.is_none(), "backup claim must be ended");
    assert_eq!(v1.handoffs.len(), 1);
    let v2 = hand.view_issue(&id2).unwrap();
    assert_eq!(
        v2.claim.as_ref().map(|c| c.crew.as_str()),
        Some("agent-b"),
        "post-start claim must still belong to agent-b"
    );
    assert_eq!(votes_on(&hand, &id1), (false, vec![0]));
    assert_eq!(votes_on(&hand, &id2), (true, vec![]), "post-start vote");
    // agent-b's session & companion_heard must still hold the Active account open.
    let usual = WhichAccount {
        id: None,
        program: AiProgram::Claude,
    };
    let refused = hand.remove_account(
        &owner_ctx(),
        active_acc,
        &[
            AccountMove {
                crew: a_id,
                account: usual,
            },
            AccountMove {
                crew: b_id,
                account: usual,
            },
        ],
    );
    assert!(refused.is_err(), "active account held by post-start run");
    let b_heard: Option<Ms> = hand
        .read(|c| {
            Ok(c.query_row(
                "SELECT companion_heard FROM sessions WHERE id = ?1",
                [b.session.as_deref().unwrap()],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert!(b_heard.is_some(), "post-start companion_heard wiped");

    // Backup chat stopped & cleared; post-start chat untouched.
    assert_eq!(hand.chat_to_run(chat1).unwrap().their_id, None);
    assert_eq!(
        hand.chat(chat1, None).unwrap().said[1].state,
        SaidState::Stopped
    );
    assert_eq!(
        hand.chat_to_run(chat2).unwrap().their_id.as_deref(),
        Some("their-new")
    );
    assert_eq!(
        hand.chat(chat2, None).unwrap().said[1].state,
        SaidState::Coming
    );

    // Notice raised, `put_back` cleared, and a `note` event recorded.
    assert_eq!(notices(&hand, PUT_BACK).len(), 1);
    assert_eq!(
        count(
            &hand,
            "SELECT count(*) FROM settings WHERE key = 'put_back'"
        ),
        0
    );
    let notes = count(
        &hand,
        "SELECT count(*) FROM events WHERE kind = 'note' AND after LIKE '%put back from a backup%'",
    );
    assert_eq!(notes, 1);
}

/// Settling a second backup whose `PUT_BACK` notice is already open with the exact same words
/// (and with no open claims, sessions, or coming answers) still writes its own history line
/// and clears `put_back`.
#[test]
fn settling_a_second_backup_with_the_same_notice_still_clears_put_back() {
    let p = place();
    let first = p.store.back_up().unwrap();

    // First restore by hand: settles and raises PUT_BACK. Leave that notice open.
    let second_dir = p.top.path().join("second");
    fs::create_dir(&second_dir).unwrap();
    fs::copy(
        first.dir.join("nonlinear.db"),
        second_dir.join("nonlinear.db"),
    )
    .unwrap();
    let s1 = starts(&second_dir, &p.clock);
    assert_eq!(notices(&s1, PUT_BACK).len(), 1);
    let second = s1.back_up().unwrap();

    // Second restore by hand at the same clock minute: same notice text, no open work.
    let third_dir = p.top.path().join("third");
    fs::create_dir(&third_dir).unwrap();
    fs::copy(
        second.dir.join("nonlinear.db"),
        third_dir.join("nonlinear.db"),
    )
    .unwrap();
    let s2 = Store::open(Home::open(&third_dir).unwrap(), p.clock.clone()).unwrap();
    s2.start_worked().unwrap();
    s2.after_going_back()
        .unwrap_or_else(|why| panic!("second settle failed: {why}"));
    assert_eq!(
        count(&s2, "SELECT count(*) FROM settings WHERE key = 'put_back'"),
        0
    );
    let notes = count(
        &s2,
        "SELECT count(*) FROM events WHERE kind = 'note' AND after LIKE '%put back from a backup%'",
    );
    assert!(notes >= 1, "expected note event in history");
}

/// An unreadable `accounts` setting in a backup put back by hand must not stop settling
/// claims, sessions, or the notice.
#[test]
fn unreadable_accounts_setting_does_not_stop_settling_by_hand() {
    let p = place();
    let (snapshot, ..) = worked(&p);
    let hand_dir = p.top.path().join("hand-bad-accounts");
    fs::create_dir(&hand_dir).unwrap();
    let db = hand_dir.join("nonlinear.db");
    fs::copy(snapshot.dir.join("nonlinear.db"), &db).unwrap();
    {
        let conn = rusqlite::Connection::open(&db).unwrap();
        conn.execute(
            "INSERT OR REPLACE INTO settings(key, value) VALUES('accounts', '{damaged json')",
            [],
        )
        .unwrap();
    }
    let store = Store::open(Home::open(&hand_dir).unwrap(), p.clock.clone()).unwrap();
    store.start_worked().unwrap();
    store
        .after_going_back()
        .unwrap_or_else(|why| panic!("settle failed on bad accounts setting: {why}"));
    assert_eq!((claims(&store), sessions(&store)), (0, 0));
    assert_eq!(notices(&store, PUT_BACK).len(), 1);
    assert_eq!(
        count(
            &store,
            "SELECT count(*) FROM settings WHERE key = 'put_back'"
        ),
        0
    );
}

/// After putting a backup back by hand, crew numbers go on above the highest crew number known
/// from the old `keys.json` (active `crew:<N>` or retired `crew:highest`) or from other copies
/// in the folder, so a new agent never reuses an earlier agent's number.
#[test]
fn putting_back_by_hand_raises_crew_numbers_above_old_keys_and_backups() {
    let p = place();
    let (snapshot, ..) = worked(&p);
    let add_agent = |store: &Store, name: &str| {
        store
            .add_crew(
                &owner_ctx(),
                NewCrew {
                    name: name.into(),
                    family: "one".into(),
                    portrait: None,
                    strengths: String::new(),
                    account_label: None,
                    teams: Vec::new(),
                },
            )
            .unwrap()
            .0
    };

    // Case 1: old `keys.json` has active `crew:2`.
    let dir1 = p.top.path().join("hand-keys-active");
    fs::create_dir(&dir1).unwrap();
    fs::write(
        dir1.join("keys.json"),
        json!({
            "crew:1": "AGENT-A",
            "AGENT-A": "k1",
            "crew:2": "AGENT-C",
            "AGENT-C": "k2"
        })
        .to_string(),
    )
    .unwrap();
    fs::copy(snapshot.dir.join("nonlinear.db"), dir1.join("nonlinear.db")).unwrap();
    let s1 = starts(&dir1, &p.clock);
    assert_eq!(add_agent(&s1, "agent-d"), 3, "active crew:2 in keys.json");

    // Case 2: old `keys.json` has retired `crew:highest = "2"` (no active `crew:2`).
    let dir2 = p.top.path().join("hand-keys-highest");
    fs::create_dir(&dir2).unwrap();
    fs::write(
        dir2.join("keys.json"),
        json!({
            "crew:1": "AGENT-A",
            "AGENT-A": "k1",
            "crew:highest": "2"
        })
        .to_string(),
    )
    .unwrap();
    fs::copy(snapshot.dir.join("nonlinear.db"), dir2.join("nonlinear.db")).unwrap();
    let s2 = starts(&dir2, &p.clock);
    assert_eq!(add_agent(&s2, "agent-d"), 3, "crew:highest in keys.json");

    // Case 3: `keys.json` gone, but a newer backup in `backups/` knows crew id 2.
    assert_eq!(add_agent(&p.store, "agent-c"), 2);
    p.clock.advance(61_000);
    let newer = p.store.back_up().unwrap();
    let dir3 = p.top.path().join("hand-backups");
    let newer_name = newer.dir.file_name().unwrap();
    fs::create_dir_all(dir3.join("backups").join(newer_name)).unwrap();
    fs::copy(
        newer.dir.join("nonlinear.db"),
        dir3.join("backups").join(newer_name).join("nonlinear.db"),
    )
    .unwrap();
    fs::copy(snapshot.dir.join("nonlinear.db"), dir3.join("nonlinear.db")).unwrap();
    let s3 = starts(&dir3, &p.clock);
    assert_eq!(add_agent(&s3, "agent-d"), 3, "newer backup in backups/");
}

/// Who checks an agent's work is a part of the data like any other: a backup has the lines of
/// its day, and going back to it brings those, whatever was chosen since.
#[test]
fn who_checks_an_agents_work_is_as_the_backup_has_it() {
    let mut p = place();
    let project = p
        .store
        .add_project(&owner_ctx(), new_project("Website"))
        .unwrap();
    let line = |project: Option<i64>, kind: Option<&str>, issues: Option<&str>| json!({ "project": project, "type": kind, "issues": issues, "pulls": null });
    let set = |store: &Store, from: serde_json::Value, to: serde_json::Value| {
        let change = Change {
            field: Field::WhoChecks,
            from,
            to,
        };
        let edit = Edit {
            what: What::Team("TST".into()),
            changes: vec![change],
        };
        store.edit(&owner_ctx(), &[edit]).unwrap();
    };
    let lines = |store: &Store| {
        let basics = store.basics(nonlinear_core::CopyKind::Test).unwrap();
        serde_json::to_value(&basics.teams[0].who_checks).unwrap()
    };
    let own = |issues| line(None, None, Some(issues));
    let site = |issues| line(Some(project), None, issues);
    set(&p.store, own("other_kind"), own("owner"));
    set(&p.store, site(None), site(Some("nobody")));
    let then = lines(&p.store);
    assert_eq!(then, json!([own("owner"), site(Some("nobody"))]));
    let snapshot = p.store.back_up().unwrap();

    // Another choice, a line less and a line more since.
    set(&p.store, own("owner"), own("any_other"));
    set(&p.store, site(Some("nobody")), site(None));
    let docs = line(None, Some("docs"), Some("owner"));
    set(&p.store, line(None, Some("docs"), None), docs);
    assert_ne!(lines(&p.store), then);
    p.clock.advance(61_000);
    goes_back(&mut p, &snapshot);
    assert_eq!(lines(&p.store), then);
    let asked = |project, kind| {
        let what = nonlinear_core::proof::What::Issue;
        p.store.who_checks("TST", project, kind, what).unwrap().0
    };
    assert_eq!(
        asked(Some(project), None),
        nonlinear_core::WhoChecks::Nobody
    );
    assert_eq!(asked(None, Some("docs")), nonlinear_core::WhoChecks::Owner);
}
