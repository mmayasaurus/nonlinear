//! Putting things into the trash and removing them for good.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

use std::fs;
use std::path::Path;
use std::sync::Arc;

use nonlinear_core::testing::{Bench, TestClock, owner_ctx, shown};
use nonlinear_core::{
    CoreError, Ctx, Had, HeldIssue, Home, Store, ToTrash, TrashId, TrashItem, TrashKind, What,
};
use rusqlite::Connection;

pub fn pick_docs_folder(
    b: &Bench,
) -> (tempfile::TempDir, nonlinear_core::docs_folders::DocsFolder) {
    let dir = tempfile::Builder::new()
        .prefix("test-")
        .tempdir_in("/tmp")
        .unwrap();
    let folder = b.store.pick_docs_folder(dir.path(), None).unwrap();
    (dir, folder)
}

pub fn annotated(b: &Bench, issue: &str) -> (i64, i64) {
    let canvas = b
        .store
        .add_canvas(
            &owner_ctx(),
            nonlinear_wire::NewCanvas {
                of: nonlinear_wire::CanvasOf::Issue(issue.into()),
                title: "Sketch".into(),
            },
        )
        .unwrap();
    let note = serde_json::json!({"body":"Here","pin":{"canvas":{"canvas":canvas,
        "spot":{"change":0,"mark":{"point":{"x":0,"y":0}},"on":[]}}}});
    (
        canvas,
        b.store
            .add_note(&owner_ctx(), serde_json::from_value(note).unwrap())
            .unwrap(),
    )
}

/// A note on lines of the code of an issue.
pub fn code_note(b: &Bench, issue: &str, words: &str) -> i64 {
    let spot = nonlinear_wire::CodeSpot {
        issue: issue.into(),
        folder: "f".into(),
        path: "src/a.rs".into(),
        side: nonlinear_wire::CodeSide::Now,
        from: 4,
        to: 4,
        quote: nonlinear_wire::QuotedCode {
            lines: format!("let {words} = 1;"),
            above: String::new(),
            below: String::new(),
        },
        seen: None,
    };
    let new = nonlinear_wire::NewNote {
        pin: nonlinear_wire::PinnedTo::Lines(spot.clone()),
        body: format!("Why {words}?"),
        for_who: None,
        picture: None,
        plain: None,
    };
    b.store
        .add_note_on_lines(&owner_ctx(), &new, Ok(spot))
        .unwrap()
}

pub fn issue(id: &str) -> What {
    What::Issue(id.into())
}

pub fn room_message(b: &Bench, text: &str) -> String {
    let sent = b
        .store
        .say(
            &owner_ctx(),
            &nonlinear_core::Say {
                room: nonlinear_core::RoomId::Everyone,
                text: text.into(),
                names: vec![],
                files: vec![],
                answers: None,
            },
        )
        .unwrap();
    let nonlinear_core::SaidId::Message(id) = sent.id else {
        unreachable!()
    };
    id.to_string()
}

pub fn trash(b: &Bench, kind: TrashKind, id: impl ToString) {
    let id = id.to_string();
    if matches!(kind, TrashKind::Crew | TrashKind::Issue) {
        b.store
            .trash_all(&owner_ctx(), &[seen(b, TrashId { kind, id })])
            .unwrap();
    } else {
        b.store.trash(&owner_ctx(), kind, &id).unwrap();
    }
}

/// What the window sends after showing who works there.
pub fn seen(b: &Bench, one: TrashId) -> ToTrash {
    let mut shown = ToTrash::from(one);
    if let Ok(before) = b.store.before_trash(shown.kind, &shown.id) {
        for held in before.held {
            let had = Had {
                crew: held.crew,
                since: held.since,
            };
            match shown.kind {
                TrashKind::Issue => shown.held_by = Some(had),
                TrashKind::Crew | TrashKind::Project | TrashKind::Team => {
                    shown.had.insert(held.id, had);
                }
                _ => {}
            }
        }
    }
    shown
}

pub fn put_back(b: &Bench, kind: TrashKind, id: impl ToString) {
    b.store
        .put_back(&owner_ctx(), kind, &id.to_string())
        .unwrap();
}

pub fn these(all: &[(TrashKind, &dyn ToString)]) -> Vec<TrashId> {
    all.iter()
        .map(|(kind, id)| TrashId {
            kind: *kind,
            id: id.to_string(),
        })
        .collect()
}

/// For things that nobody works on.
pub fn to_trash(these: &[TrashId]) -> Vec<ToTrash> {
    these.iter().cloned().map(Into::into).collect()
}

pub fn empty(b: &Bench, all: &[(TrashKind, &dyn ToString)]) {
    let emptied = b
        .store
        .empty_trash(&owner_ctx(), &shown(&b.store, &these(all)))
        .unwrap();
    assert_eq!(emptied.removed as usize, all.len());
    assert!(emptied.finished, "traces are left");
}

pub fn trashed(b: &Bench) -> Vec<TrashItem> {
    b.store.trashed().unwrap().items
}

/// What each thing in the trash is called there, in its order.
pub fn titles(b: &Bench) -> Vec<String> {
    trashed(b).into_iter().map(|item| item.title).collect()
}

pub fn not_found<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result {
        Err(CoreError::NotFound(message)) => message,
        other => panic!("found: {other:?}"),
    }
}

/// Who has something, and the words of the refusal.
pub fn held<T: std::fmt::Debug>(result: Result<T, CoreError>) -> (String, Vec<HeldIssue>) {
    match result {
        Err(CoreError::Held { message, held }) => (message, held),
        other => panic!("nobody has it: {other:?}"),
    }
}

pub fn attach(b: &Bench, ctx: &Ctx, id: &str, name: &str, content: &[u8]) -> i64 {
    let (sha, _) = b.store.save_blob(ctx, content).unwrap();
    b.store.attach(ctx, id, name, &sha).unwrap().id
}

/// What is in each of the files that a data folder keeps, in their order.
pub fn files(dir: &Path) -> Vec<String> {
    let mut all = Vec::new();
    for folder in fs::read_dir(dir.join("files")).unwrap() {
        for file in fs::read_dir(folder.unwrap().path()).unwrap() {
            all.push(fs::read_to_string(file.unwrap().path()).unwrap());
        }
    }
    all.sort();
    all
}

/// Reads the database as another program does, and goes on reading until it is dropped. So
/// nothing that was there leaves the files meanwhile.
pub fn reads_on(b: &Bench) -> Connection {
    let reader = Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    reader.execute_batch("BEGIN").unwrap();
    let count = |r: &rusqlite::Row| r.get::<_, i64>(0);
    reader
        .query_row("SELECT count(*) FROM issues", [], count)
        .unwrap();
    reader
}

/// Reopen the same database without going back to the start of the test clock.
pub fn restart(b: Bench) -> Bench {
    let Bench { store, clock, dir } = b;
    drop(store);
    let store = open_at(dir.path(), clock.clone());
    Bench { store, clock, dir }
}

pub fn open(dir: &Path) -> Store {
    open_at(dir, Arc::new(TestClock::new()))
}

fn open_at(dir: &Path, clock: Arc<TestClock>) -> Store {
    let store = Store::open(Home::open(dir).unwrap(), clock).unwrap();
    store.start_worked().unwrap();
    store
}

pub fn copy_folder(from: &Path, to: &Path) {
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let to = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            fs::create_dir(&to).unwrap();
            copy_folder(&entry.path(), &to);
        } else {
            fs::copy(entry.path(), to).unwrap();
        }
    }
}
