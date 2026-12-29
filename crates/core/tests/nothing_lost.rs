//! Nothing that somebody did gets lost, is done twice, or is told wrongly: by an older database
//! that is put back, by emptying the trash, by a clock that was wrong, or by a yes to something
//! else than what was shown.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;
use std::sync::Arc;

use common::asked::undo;
use common::bin::{attach, empty, files, open, put_back, reads_on, these, trash};
use common::edits::{change_it, edit, events_after, new_project, nothing_changes, set};
use common::{DAY, create, new_issue, newest_event, row_number};
use nonlinear_core::testing::{Bench, TestClock, chat_with_file, owner_ctx, shown};
use nonlinear_core::{
    CoreError, Field, Home, Ms, NewFile, NewLabel, ProofFile, Store, TrashKind, What,
    no_longer_needed,
};
use rusqlite::hooks::{AuthAction, AuthContext, Authorization};
use serde_json::{Value, json};

const HOUR: Ms = 60 * 60_000;

// ---- An older database that is put back ----

fn database(dir: &Path) -> Vec<u8> {
    fs::read(dir.join("nonlinear.db")).unwrap()
}

/// Puts a database in the place of the one that is there, as somebody does by hand.
fn put(dir: &Path, bytes: &[u8]) {
    for beside in ["nonlinear.db-wal", "nonlinear.db-shm"] {
        let _ = fs::remove_file(dir.join(beside));
    }
    fs::write(dir.join("nonlinear.db"), bytes).unwrap();
}

/// Works with an older database for three days, as the server does, and then puts the newer one
/// back. Gives that one back.
fn tries_the_older_one(b: Bench, older: &[u8]) -> (Store, tempfile::TempDir) {
    let Bench { store, dir, .. } = b;
    store.fold_in_the_log().unwrap();
    drop(store);
    let newer = database(dir.path());
    works_with(dir.path(), older, 3, |_| ());
    put(dir.path(), &newer);
    (open(dir.path()), dir)
}

/// Puts a database there, does this in it, and lets it run for so many days, as the server
/// does. Gives back what it is like after that.
fn works_with(dir: &Path, bytes: &[u8], days: i64, does: impl FnOnce(&Store)) -> Vec<u8> {
    put(dir, bytes);
    let clock = Arc::new(TestClock::new());
    let store = Store::open(Home::open(dir).unwrap(), clock.clone()).unwrap();
    store.start_worked().unwrap();
    does(&store);
    for _ in 0..days {
        clock.advance(DAY);
        store.forget_unattached().unwrap();
        store.finish_emptying().unwrap();
    }
    store.fold_in_the_log().unwrap();
    drop(store);
    database(dir)
}

/// The older database knows only that the file was sent. Nobody sent it again after that: it
/// was only attached, in each of the ways that there are.
#[test]
fn an_older_database_takes_no_file_that_was_attached_since() {
    let b = Bench::quick();
    let id = b.issue("One");
    let words = ["On an issue", "With a new issue", "In a chat"];
    let sent = words.map(|words| b.store.save_blob(&owner_ctx(), words.as_bytes()).unwrap().0);
    b.store.fold_in_the_log().unwrap();
    let older = database(b.dir.path());

    b.store
        .attach(&owner_ctx(), &id, "a.csv", &sent[0])
        .unwrap();
    let mut new = new_issue("Two");
    new.files = vec![NewFile {
        name: "b.csv".into(),
        sha: sent[1].clone(),
    }];
    create(&b, new);
    let (chat, _) = chat_with_file(&b.store, b"Another one");
    let in_chat = nonlinear_core::NewChatFile {
        name: "c.csv".into(),
        sha: sent[2].clone(),
    };
    b.store
        .chat_say(&owner_ctx(), chat, "", &[in_chat])
        .unwrap();

    let (store, dir) = tries_the_older_one(b, &older);
    let there = files(dir.path());
    for words in words {
        assert!(there.iter().any(|file| file == words), "{words}: {there:?}");
    }
    for sha in sent {
        store.blob_path(&sha).unwrap();
    }
}

/// Nobody can take anything out of the folder meanwhile.
fn cant_change(folder: &Path, meanwhile: impl FnOnce()) {
    use std::os::unix::fs::PermissionsExt;
    let mode = |mode| fs::set_permissions(folder, fs::Permissions::from_mode(mode)).unwrap();
    mode(0o500);
    meanwhile();
    mode(0o700);
}

/// The older one was in the middle of emptying its trash. The file was still there then, and
/// somebody attached it to something else without sending it again.
#[test]
fn an_older_database_that_goes_on_emptying_takes_no_file_that_was_attached_since() {
    let b = Bench::quick();
    let (goes, stays) = (b.issue("Goes"), b.issue("Stays"));
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"Both"[..]).unwrap();
    b.store.attach(&owner_ctx(), &goes, "a.csv", &sha).unwrap();
    trash(&b, TrashKind::Issue, &goes);
    // Without its file going. That is what a cut in the middle leaves.
    let file = b.store.blob_path(&sha).unwrap();
    let reader = reads_on(&b);
    cant_change(file.parent().unwrap(), || {
        let one = shown(&b.store, &these(&[(TrashKind::Issue, &goes)]));
        assert!(!b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    });
    drop(reader);
    b.store.fold_in_the_log().unwrap();
    let older = database(b.dir.path());

    b.store.attach(&owner_ctx(), &stays, "b.csv", &sha).unwrap();
    let (store, dir) = tries_the_older_one(b, &older);
    assert_eq!(files(dir.path()), ["Both"]);
    store.blob_path(&sha).unwrap();
}

/// Two databases on one folder of files. In one of them the file is attached. In the other one
/// somebody sends the same file and can't attach it, as when the issue isn't there. That one
/// doesn't know whose the file is, so it leaves it alone. It makes no difference which of them
/// was there first, or whether both know that it was sent once.
#[test]
fn a_file_of_another_database_stays_if_it_is_sent_again() {
    let send = |store: &Store| {
        store
            .save_blob(&owner_ctx(), &b"The only one"[..])
            .unwrap()
            .0
    };
    let sends = |store: &Store| {
        let sha = send(store);
        let refused = store.attach(&owner_ctx(), "TST-99", "a.csv", &sha);
        refused.unwrap_err();
    };
    for sent_before in [false, true] {
        for attached_first in [true, false] {
            let b = Bench::quick();
            let id = b.issue("In both");
            if sent_before {
                send(&b.store);
            }
            b.store.fold_in_the_log().unwrap();
            let Bench { store, dir, .. } = b;
            drop(store);
            let dir = dir.path();
            let attaches = |store: &Store| {
                let sha = send(store);
                store.attach(&owner_ctx(), &id, "a.csv", &sha).unwrap();
            };
            let both = database(dir);
            let has_it = if attached_first {
                let has_it = works_with(dir, &both, 0, attaches);
                works_with(dir, &both, 3, sends);
                has_it
            } else {
                let only_sent = works_with(dir, &both, 0, sends);
                let has_it = works_with(dir, &both, 0, attaches);
                works_with(dir, &only_sent, 3, |_| ());
                has_it
            };
            let which = format!("sent before: {sent_before}, attached first: {attached_first}");
            assert_eq!(files(dir), ["The only one"], "{which}");
            put(dir, &has_it);
            let file = open(dir).attached_file(1, None).unwrap();
            assert_eq!(file.name, "a.csv");
        }
    }
}

/// Nobody attaches it in either of the two. The one that it was sent to first still takes it
/// away, because the other one leaves the file as it was.
#[test]
fn a_file_that_two_databases_were_sent_goes_with_the_first() {
    let b = Bench::quick();
    b.store.fold_in_the_log().unwrap();
    let Bench { store, dir, .. } = b;
    drop(store);
    let dir = dir.path();
    let sends = |store: &Store| {
        store.save_blob(&owner_ctx(), &b"Nobody's"[..]).unwrap();
    };
    let both = database(dir);
    let first = works_with(dir, &both, 0, sends);
    works_with(dir, &both, 3, sends);
    assert_eq!(files(dir), ["Nobody's"]);
    works_with(dir, &first, 3, |_| ());
    assert_eq!(files(dir), [""; 0]);
}

/// Emptying the trash can leave a file for later, and that is a note too: it is this
/// database's own file. If it is sent again, it is as new, and goes if nobody attaches it.
#[test]
fn a_file_that_is_about_to_go_and_is_sent_again_is_as_new() {
    for attaches in [true, false] {
        let b = Bench::quick();
        let (goes, stays) = (b.issue("Goes"), b.issue("Stays"));
        let send = || b.store.save_blob(&owner_ctx(), &b"Both"[..]).unwrap().0;
        let sha = send();
        b.store.attach(&owner_ctx(), &goes, "a.csv", &sha).unwrap();
        trash(&b, TrashKind::Issue, &goes);
        let reader = reads_on(&b);
        let file = b.store.blob_path(&sha).unwrap();
        cant_change(file.parent().unwrap(), || {
            let one = shown(&b.store, &these(&[(TrashKind::Issue, &goes)]));
            assert!(!b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
        });
        drop(reader);
        send();
        b.store.finish_emptying().unwrap();
        if attaches {
            b.store.attach(&owner_ctx(), &stays, "b.csv", &sha).unwrap();
        }
        b.clock.advance(3 * DAY);
        b.store.forget_unattached().unwrap();
        b.store.finish_emptying().unwrap();
        let left: &[&str] = if attaches { &["Both"] } else { &[] };
        assert_eq!(files(b.dir.path()), left);
    }
}

/// A file that nobody attached still goes, also if somebody tried to attach it and couldn't.
#[test]
fn a_file_that_nobody_could_attach_still_goes() {
    let b = Bench::quick();
    let id = b.issue("One");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"Sent"[..]).unwrap();
    refuses(&b, "requests");
    let refused = b.store.attach(&owner_ctx(), &id, "a.csv", &sha);
    refused.unwrap_err();
    allows_all(&b);
    b.clock.advance(DAY);
    b.store.forget_unattached().unwrap();
    assert_eq!(files(b.dir.path()), [""; 0]);
}

/// Has the database refuse to write into a table from now on, as a disk that is full does.
fn refuses(b: &Bench, table: &'static str) {
    meddle(
        b,
        move |action| matches!(action, AuthAction::Insert { table_name } if table_name == table),
    );
}

/// Asks this before every statement whether to refuse it.
fn meddle(b: &Bench, mut refuses: impl FnMut(AuthAction) -> bool + Send + 'static) {
    let hook = move |asked: AuthContext| match refuses(asked.action) {
        true => Authorization::Deny,
        false => Authorization::Allow,
    };
    let set = b.store.with_writer(|conn| {
        conn.flush_prepared_statement_cache();
        Ok(conn.authorizer(Some(hook))?)
    });
    set.unwrap();
}

fn allows_all(b: &Bench) {
    meddle(b, |_| false);
}

// ---- What was attached ----

/// Nothing is wrong once the attachment, its line in the history and the answer are saved,
/// whatever becomes of what Nonlinear notes for itself after that.
#[test]
fn a_file_that_is_attached_is_never_said_to_have_failed() {
    let b = Bench::quick();
    let id = b.issue("One");
    let attach = |words: &str, again: bool| {
        let (sha, _) = b.store.save_blob(&owner_ctx(), words.as_bytes()).unwrap();
        // The change itself may take the note away once. Whatever comes after it can't.
        let mut left = usize::from(!again);
        meddle(&b, move |action| match action {
            AuthAction::Delete {
                table_name: "sent_files",
            } if left == 0 => true,
            AuthAction::Delete {
                table_name: "sent_files",
            } => {
                left -= 1;
                false
            }
            _ => false,
        });
        let attached = b.store.attach(&owner_ctx(), &id, "a.csv", &sha);
        allows_all(&b);
        attached.unwrap_or_else(|why| panic!("{words}, again: {again}: {why}"))
    };
    assert_eq!(attach("One", false).version, 1);
    assert_eq!(attach("Two", false).version, 2);
    // Sent once more, and nothing has changed.
    assert_eq!(attach("Two", true).version, 2);
}

// ---- Emptying the trash ----

/// The lines of an issue as somebody wrote them.
fn with_lines(b: &Bench, title: &str, lines: &[&str]) -> String {
    let mut new = new_issue(title);
    new.done_means = lines.iter().map(|line| (*line).into()).collect();
    create(b, new)
}

/// A check that passed proved one line, and somebody else had proved the other one. Both were
/// taken away in one edit, so the history has the only copy of them. The words of the check go
/// with its comment, and nothing else does.
#[test]
fn only_the_words_of_the_comment_go_from_the_history_of_the_lines() {
    const CHECKED: &str = "Looked at all of it.";
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = with_lines(&b, "An issue", &["It is quick.", "It is small."]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .prove(&a.ctx(), &id, Some(2), "It has 3 KB.", None)
        .unwrap();
    b.store.done(&a.ctx(), &id, "Done.").unwrap();
    b.store.check(&owner_ctx(), &id, true, CHECKED).unwrap();
    b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
    // The first line is proven anew, which has the words of the check in its line too.
    b.store
        .prove(&owner_ctx(), &id, Some(1), "Measured it: 2 ms.", None)
        .unwrap();
    let again = newest_event(&b);
    let lines = b.store.view_issue(&id).unwrap().done_means;
    let all: Value = lines.iter().map(|line| json!({ "id": line.id })).collect();
    let away = set(&b, &id, Field::DoneMeans, all, json!([])).unwrap()[0];

    // And a second issue, on which the check's own proof was still there when it went.
    let other = with_lines(&b, "Another", &["It is quick.", "It is small."]);
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    b.store
        .prove(&a.ctx(), &other, Some(2), "It has 3 KB.", None)
        .unwrap();
    b.store.done(&a.ctx(), &other, "Done.").unwrap();
    b.store.check(&owner_ctx(), &other, true, CHECKED).unwrap();
    b.store.set_status(&owner_ctx(), &other, "todo").unwrap();
    let lines = b.store.view_issue(&other).unwrap().done_means;
    let all: Value = lines.iter().map(|line| json!({ "id": line.id })).collect();
    let both = set(&b, &other, Field::DoneMeans, all, json!([])).unwrap()[0];

    for id in [&id, &other] {
        let comments = b.store.view_issue(id).unwrap().comments;
        let comment = comments.iter().find(|one| one.body == CHECKED).unwrap().id;
        trash(&b, TrashKind::Comment, comment);
        empty(&b, &[(TrashKind::Comment, &comment)]);
    }
    let events = events_after(&b, 0);
    let event = |id: i64| events.iter().find(|event| event.id == id).unwrap();
    assert!(
        !events
            .iter()
            .any(|event| event.before.to_string().contains(CHECKED)
                || event.after.to_string().contains(CHECKED))
    );
    assert_eq!(event(again).after["proof"], "Measured it: 2 ms.");
    for (event, first) in [
        (event(away), json!("Measured it: 2 ms.")),
        (event(both), json!(null)),
    ] {
        let lines = event.before["fields"]["done_means"].as_array().unwrap();
        let words: Vec<_> = lines.iter().map(|line| &line["text"]).collect();
        assert_eq!(words, ["It is quick.", "It is small."]);
        assert_eq!(lines[0]["met"]["proof"], first);
        assert_eq!(lines[1]["met"]["proof"], "It has 3 KB.");
    }

    // So both can come back.
    undo(&b, both).unwrap();
    let lines = b.store.view_issue(&other).unwrap().done_means;
    let proofs: Vec<_> = lines.iter().map(|line| line.proof.as_deref()).collect();
    assert_eq!(proofs, [None, Some("It has 3 KB.")]);
    assert!(lines.iter().all(|line| line.met_at.is_some()));
}

/// Whoever checked it had shown one line by themselves before, in the same moment and with the
/// same words. That is no copy of the comment, so it stays when the comment goes, also in the
/// history. It makes no difference that the lines stand in another order by then.
#[test]
fn a_proof_with_the_same_words_as_the_check_stays() {
    const WORDS: &str = "I saw it.";
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = with_lines(&b, "An issue", &["It is quick.", "It is small."]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Done.").unwrap();
    b.store
        .prove(&owner_ctx(), &id, Some(2), WORDS, None)
        .unwrap();
    b.store.check(&owner_ctx(), &id, true, WORDS).unwrap();
    b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
    let lines = b.store.view_issue(&id).unwrap().done_means;
    assert_eq!(lines[0].met_at, lines[1].met_at);
    let order = |of: [usize; 2]| -> Value {
        let all = of.iter().map(|at| json!({ "id": lines[*at].id }));
        all.collect()
    };
    set(&b, &id, Field::DoneMeans, order([0, 1]), order([1, 0])).unwrap();
    // Both are proven anew, so only the history has what was there before.
    let since = newest_event(&b);
    for line in [1, 2] {
        b.store
            .prove(&owner_ctx(), &id, Some(line), "Measured it.", None)
            .unwrap();
    }
    let comments = b.store.view_issue(&id).unwrap().comments;
    let comment = comments.iter().find(|one| one.body == WORDS).unwrap().id;
    trash(&b, TrashKind::Comment, comment);
    empty(&b, &[(TrashKind::Comment, &comment)]);
    let events = events_after(&b, since);
    let anew = events.iter().filter(|event| event.kind == "proof.add");
    let before: Vec<_> = anew.map(|event| event.before["proof"].clone()).collect();
    assert_eq!(before, [json!(WORDS), json!(null)]);
}

/// The database lets nobody change the history, but for the words of a proof that go.
#[test]
fn nothing_else_of_the_history_can_be_changed() {
    let b = Bench::quick();
    let id = with_lines(&b, "An issue", &["It is quick."]);
    let lines = b.store.view_issue(&id).unwrap().done_means;
    let met = |proof: &str| json!([{ "id": lines[0].id, "met": { "proof": proof } }]);
    let seen = json!([{ "id": lines[0].id }]);
    set(&b, &id, Field::DoneMeans, seen, met("Measured.")).unwrap();
    let event = newest_event(&b);
    let change = |what: &str| {
        b.store.with_writer(|conn| {
            let sql = format!("UPDATE events SET {what} WHERE id = {event}");
            let transaction = conn.transaction()?;
            Ok(transaction.execute(&sql, [])?)
        })
    };
    let proof = "$.fields.done_means[0].met.proof";
    let gone = format!("after = json_set(after, '{proof}', NULL)");
    assert_eq!(change(&gone).unwrap(), 1);
    for (what, sql) in [
        (
            "other words",
            format!("after = json_set(after, '{proof}', 'Hm.')"),
        ),
        (
            "no proof at all",
            format!("after = json_remove(after, '{proof}')"),
        ),
        (
            "the line",
            "after = json_set(after, '$.fields.done_means[0].text', 'Hm.')".into(),
        ),
        (
            "when it was met",
            "after = json_set(after, '$.fields.done_means[0].met.at', NULL)".into(),
        ),
        (
            "one more",
            "after = json_set(after, '$.fields.more', NULL)".into(),
        ),
        ("one side", "after = '{\"removed\":true}'".into()),
        ("who", format!("{gone}, actor = 'system'")),
        ("no JSON", "after = ''".into()),
    ] {
        assert!(change(&sql).is_err(), "{what}");
    }
}

/// What stays loses its parent, what holds it up and its label. Each of them says so in its own
/// history, with who did it.
#[test]
fn what_stays_says_which_ties_the_emptying_took() {
    let b = Bench::quick();
    let above = b.issue("Above");
    let below = b.issue("Below");
    set(&b, &below, Field::Parent, json!(null), json!(above)).unwrap();
    let waits = b.issue("Waits");
    b.store
        .relate(&owner_ctx(), &above, "blocks", &waits)
        .unwrap();
    let label = NewLabel {
        team: Some("TST".into()),
        group: None,
        name: "urgent".into(),
        color: None,
    };
    let label = b.store.add_label_to_team(&owner_ctx(), label).unwrap();
    b.store.add_label(&owner_ctx(), &waits, "urgent").unwrap();
    let project = b.store.add_project(&owner_ctx(), new_project("P")).unwrap();
    let on = json!({ "add": [label], "remove": [] });
    change_it(&b, What::Project(project), Field::Labels, json!(null), on).unwrap();
    trash(&b, TrashKind::Issue, &above);
    trash(&b, TrashKind::Label, label);
    let since = newest_event(&b);
    empty(
        &b,
        &[(TrashKind::Issue, &above), (TrashKind::Label, &label)],
    );

    let said: Vec<_> = events_after(&b, since)
        .into_iter()
        .filter(|event| !event.kind.starts_with("trash."))
        .collect();
    let of = |kind: &str, issue: Option<&str>| {
        let number = issue.map(|id| row_number(&b, id));
        let mut its = said
            .iter()
            .filter(|event| event.kind == kind && event.issue == number);
        let found = its.next().unwrap_or_else(|| panic!("{kind}: {said:?}"));
        assert!(its.next().is_none(), "{kind} is there twice");
        assert_eq!(found.actor, "owner");
        found
    };
    let parent = of("issue.parent", Some(&below));
    assert_eq!(parent.before["fields"]["parent"], json!(above));
    assert_eq!(parent.after["fields"]["parent"], json!(null));
    // The tie itself is gone too, and isn't only left out where the issue is shown.
    let tied = "SELECT count(*) FROM issues WHERE parent_id IS NOT NULL";
    let tied = b
        .store
        .read(|c| Ok(c.query_row(tied, [], |r| r.get::<_, i64>(0))?));
    assert_eq!(tied.unwrap(), 0);
    let untied = of("issue.unrelate", Some(&waits));
    let tie = json!({ "from": above, "kind": "blocks", "to": waits });
    assert_eq!((&untied.before, &untied.after), (&tie, &json!(null)));
    let off = of("issue.label", Some(&waits));
    assert_eq!(off.before["fields"]["labels"]["add"], json!([label]));
    let off = of("project.labels", None);
    assert_eq!(off.before["project"], json!(project));
    assert_eq!(said.len(), 4, "{said:?}");

    // The history says it in words, and names nothing that was removed.
    let lines = b.store.history(Some(&waits), None, 10).unwrap();
    let line = lines
        .iter()
        .find(|line| line.what == "issue.label")
        .unwrap();
    assert_eq!(
        line.before.as_deref(),
        Some("a label that was removed for good")
    );
    // Nobody can bring any of it back.
    assert!(
        lines
            .iter()
            .filter(|line| line.event > since)
            .all(|line| !line.can_undo)
    );
}

// ---- A yes to what was shown ----

/// The clock went back between the two, so the time says that it is the same. Something was
/// written on it since.
#[test]
fn a_yes_to_the_trash_counts_for_that_trip_only() {
    let b = Bench::quick();
    let id = b.issue("One");
    trash(&b, TrashKind::Issue, &id);
    let seen = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    put_back(&b, TrashKind::Issue, &id);
    b.store
        .comment(&owner_ctx(), &id, "An hour of work.")
        .unwrap();
    // In the same millisecond, by this clock.
    trash(&b, TrashKind::Issue, &id);
    let refused = nothing_changes(&b, &owner_ctx(), |ctx| b.store.empty_trash(ctx, &seen));
    assert!(
        refused.to_string().starts_with("Nothing was removed"),
        "{refused}"
    );
    empty(&b, &[(TrashKind::Issue, &id)]);
}

/// The owner is asked about words, and an agent proves the line anew before the yes. The words
/// are the same, so only the proof says that it is another question.
#[test]
fn a_yes_to_an_undo_counts_for_the_proof_that_was_shown() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = with_lines(&b, "An issue", &["It is quik."]);
    let line = b.store.view_issue(&id).unwrap().done_means[0].id;
    let event = set(
        &b,
        &id,
        Field::DoneMeans,
        json!([{ "id": line }]),
        json!([{ "id": line, "text": "It is quick." }]),
    )
    .unwrap()[0];
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let prove = |words: &str, file: Option<ProofFile>| {
        b.store.prove(&a.ctx(), &id, Some(1), words, file).unwrap();
    };
    let asked = || match undo(&b, event) {
        Err(CoreError::ChangedSince { changed, shown }) => (changed, shown),
        other => panic!("nobody was asked: {other:?}"),
    };
    prove("The first run: 9 ms.", None);
    let (changed, first) = asked();
    // Whoever says yes has seen what goes.
    assert_eq!(
        changed[0].also.as_deref(),
        Some(
            "This proof would go: \"It is quick.\" was proven by agent-a with \"The first run: 9 \
             ms.\"."
        )
    );
    assert_eq!(asked().1, first, "the same question");

    // In the same millisecond, by the same agent. The words of the line are the same.
    let file = attach(&b, &a.ctx(), &id, "log.txt", b"One");
    let version = |version| {
        Some(ProofFile {
            id: file,
            version: Some(version),
        })
    };
    let mut marks = vec![first];
    prove("The second run: 2 ms.", None);
    marks.push(asked().1);
    prove("The second run: 2 ms.", version(1));
    marks.push(asked().1);
    attach(&b, &a.ctx(), &id, "log.txt", b"Two");
    prove("The second run: 2 ms.", version(2));
    let (changed, last) = asked();
    assert_eq!(
        changed[0].also.as_deref(),
        Some(
            "This proof would go: \"It is quick.\" was proven by agent-a with \"The second run: 2 \
             ms.\" and version 2 of the file \"log.txt\"."
        )
    );
    for (at, mark) in marks.iter().enumerate() {
        assert_ne!(*mark, last, "{at}");
        let refused = b.store.undo(&owner_ctx(), event, Some(mark));
        assert!(
            matches!(refused, Err(CoreError::ChangedSince { .. })),
            "{at}: {refused:?}"
        );
    }
    let proof = b.store.view_issue(&id).unwrap().done_means[0].proof.clone();
    assert_eq!(proof.as_deref(), Some("The second run: 2 ms."));
    b.store.undo(&owner_ctx(), event, Some(&last)).unwrap();
}

/// Only the beginning of a long text is shown. Somebody changes its end twice in the same
/// millisecond, by a clock that went back.
#[test]
fn a_yes_to_an_undo_counts_for_the_long_text_that_was_shown() {
    let b = Bench::quick();
    let id = b.issue("One");
    let long = |end: &str| json!(format!("{}{end}", "word ".repeat(400)));
    let event = set(&b, &id, Field::Description, json!(""), json!("Short.")).unwrap()[0];
    set(&b, &id, Field::Description, json!("Short."), long("one")).unwrap();
    let CoreError::ChangedSince { shown, .. } = undo(&b, event).unwrap_err() else {
        panic!("nobody was asked");
    };
    set(&b, &id, Field::Description, long("one"), long("two")).unwrap();
    let refused = b.store.undo(&owner_ctx(), event, Some(&shown));
    assert!(
        matches!(refused, Err(CoreError::ChangedSince { .. })),
        "{refused:?}"
    );
}

// ---- Who said what ----

/// The history has the words that were there at each of its lines, so nobody seems to have
/// written what somebody else did later.
#[test]
fn the_history_has_the_words_of_then() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let fact = b
        .store
        .learn(&a.ctx(), "learned", "The door opens inward.", None, None)
        .unwrap();
    let id = b.issue("One");
    let comment = b.store.comment(&owner_ctx(), &id, "First.").unwrap();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Done.").unwrap();
    b.store.check(&owner_ctx(), &id, true, "Fine.").unwrap();
    let checked = b.store.view_issue(&id).unwrap().comments;
    let checked = checked.iter().find(|one| one.body == "Fine.").unwrap().id;
    let words = |kind: &str| -> Vec<(String, Option<String>)> {
        let lines = b.store.history(None, None, 100).unwrap();
        let lines = lines.into_iter().filter(|line| line.what == kind);
        lines.map(|line| (line.by, line.after)).collect()
    };
    let was = ["brain.add", "comment.add", "check.pass"].map(words);
    assert_eq!(
        was[0],
        [("agent-a".into(), Some("The door opens inward.".into()))]
    );

    for (what, field, texts) in [
        (
            What::Fact(fact),
            Field::Text,
            ["The door opens inward.", "It opens outward.", "It slides."],
        ),
        (
            What::Comment(comment),
            Field::Body,
            ["First.", "Second.", "Third."],
        ),
        (
            What::Comment(checked),
            Field::Body,
            ["Fine.", "Not so fine.", "Bad."],
        ),
    ] {
        for pair in texts.windows(2) {
            change_it(&b, what.clone(), field, json!(pair[0]), json!(pair[1])).unwrap();
        }
    }
    assert_eq!(["brain.add", "comment.add", "check.pass"].map(words), was);
    // What is there now is said where it is shown as it is now.
    let view = b.store.view_issue(&id).unwrap();
    assert!(view.comments.iter().any(|one| one.body == "Third."));

    // Nobody reads it while it is in the trash, and nothing is left once it is gone.
    trash(&b, TrashKind::Comment, comment);
    let left = words("comment.add");
    for text in ["First.", "Second.", "Third."] {
        assert!(!left.iter().any(|(_, said)| said.as_deref() == Some(text)));
    }
    empty(&b, &[(TrashKind::Comment, &comment)]);
    trash(&b, TrashKind::Fact, fact);
    empty(&b, &[(TrashKind::Fact, &fact)]);
    let all = b.store.history(None, None, 100).unwrap();
    let all = format!("{all:?}");
    for gone in ["First.", "Second.", "opens inward", "opens outward"] {
        assert!(!all.contains(gone), "{gone}");
    }
}

// ---- Clocks ----

/// One backup each hour. Then the clock is 400 days ahead for some hours, and right again.
#[test]
fn a_clock_that_was_wrong_takes_no_young_backup_away() {
    for wrong in [1, 3, 24] {
        let begin: Ms = 1_700_000_000_000;
        let (mut there, mut real) = (Vec::new(), Vec::new());
        let back_up = |there: &mut Vec<Ms>, now: Ms| {
            there.push(now);
            let gone = no_longer_needed(there, now);
            there.retain(|at| !gone.contains(at));
        };
        for hour in 0..30 {
            real.push(begin + hour * HOUR);
            back_up(&mut there, begin + hour * HOUR);
        }
        for hour in 30..30 + wrong {
            back_up(&mut there, begin + hour * HOUR + 400 * DAY);
        }
        back_up(&mut there, begin + (30 + wrong) * HOUR);
        // What goes then is what goes with a clock that was right all the time.
        let now = begin + (30 + wrong) * HOUR;
        real.push(now);
        let gone = no_longer_needed(&real, now);
        let lost: BTreeSet<Ms> = real.into_iter().filter(|at| !there.contains(at)).collect();
        assert_eq!(lost, gone.into_iter().collect(), "wrong for {wrong} hours");
    }
}

/// The same if the clock is ahead by a few days only, also if that happens twice. Whatever is
/// younger than two days by the right clock is there when it is right again.
#[test]
fn a_clock_that_was_wrong_by_some_days_takes_no_young_backup_away() {
    for days in [1, 2, 3, 5, 10, 20, 31, 33] {
        for (wrong, times) in [(1, 1), (24, 1), (3, 2)] {
            let mut now: Ms = 1_700_000_000_000;
            let (mut there, mut real) = (Vec::new(), Vec::new());
            let back_up = |there: &mut Vec<Ms>, now: Ms| {
                there.push(now);
                let gone = no_longer_needed(there, now);
                there.retain(|at| !gone.contains(at));
            };
            for _ in 0..49 {
                now += HOUR;
                real.push(now);
                back_up(&mut there, now);
            }
            for time in 1..=times {
                for _ in 0..wrong {
                    now += HOUR;
                    back_up(&mut there, now + time * days * DAY);
                }
            }
            now += HOUR;
            back_up(&mut there, now);
            let young = real.iter().filter(|at| now - **at < 2 * DAY);
            let lost = young.filter(|at| !there.contains(at)).count();
            assert_eq!(lost, 0, "{days} days ahead, {times} times {wrong} hours");
        }
    }
}

/// Somebody who works one day a week never has two days of backups without a gap. Old ones go
/// all the same.
#[test]
fn backups_dont_pile_up_if_the_mac_is_on_for_a_day_a_week() {
    let mut there: Vec<Ms> = Vec::new();
    for week in 0..80 {
        for hour in 0..8 {
            let now = 1_700_000_000_000 + week * 7 * DAY + hour * HOUR;
            there.push(now);
            let gone = no_longer_needed(&there, now);
            there.retain(|at| !gone.contains(at));
        }
    }
    assert!(there.len() < 150, "{}", there.len());
}

/// The owner hears why no backup goes, but only if one would have gone. Once there are two days
/// of new ones, the old ones go and the notice is closed.
#[test]
fn a_clock_that_jumps_is_told_while_it_keeps_old_backups() {
    let waits = |b: &Bench| {
        let open = b.store.open_asks().unwrap().into_iter();
        let begins = "Nonlinear takes no old backups away for now.";
        open.filter(|ask| ask.question.starts_with(begins)).count()
    };
    for (before, told) in [(1, 0), (6, 1)] {
        let b = Bench::quick();
        b.issue("One");
        for _ in 0..before {
            b.store.back_up().unwrap();
            b.clock.advance(20 * 60_000);
        }
        assert_eq!(waits(&b), 0);
        b.clock.advance(400 * DAY);
        // Several of the same hour would be too many by now.
        for made in 1..=8 {
            b.store.back_up().unwrap();
            assert_eq!(b.store.snapshots().unwrap().len(), before + made);
            assert_eq!(waits(&b), told, "{before} before, {made} since");
            b.clock.advance(6 * HOUR);
        }
        b.store.back_up().unwrap();
        assert_eq!(waits(&b), 0, "two days are over");
        if told == 1 {
            assert!(b.store.snapshots().unwrap().len() < before + 9);
        }
    }
}

/// A Mac that was off for two months clears its old backups all the same, once there are two
/// days of new ones.
#[test]
fn after_a_long_pause_old_backups_go_again() {
    let begin: Ms = 1_700_000_000_000;
    let mut there: Vec<Ms> = (0..100).map(|hour| begin + hour * HOUR).collect();
    let back = begin + 60 * DAY;
    for hour in 0..=50 {
        there.push(back + hour * HOUR);
        let gone = no_longer_needed(&there, back + hour * HOUR);
        there.retain(|at| !gone.contains(at));
    }
    let old = there.iter().filter(|at| **at < back).count();
    assert!(old < 10, "{old}");
}

// ---- Words ----

/// Every door says of a project in the trash that it is there.
#[test]
fn a_fact_for_a_project_in_the_trash_is_refused_in_the_same_words() {
    let b = Bench::quick();
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Goes"))
        .unwrap();
    let id = b.issue("One");
    let learn = || {
        let learned = b
            .store
            .learn(&owner_ctx(), "rule", "Be kind.", None, Some(project));
        learned.unwrap_err().to_string()
    };
    let choose = || {
        let into = edit(
            What::Issue(id.clone()),
            Field::Project,
            json!(null),
            json!(project),
        );
        let refused = b.store.edit(&owner_ctx(), &[into]);
        refused.unwrap_err().to_string()
    };
    trash(&b, TrashKind::Project, project);
    assert_eq!(learn(), "The project \"Goes\" is in the trash.");
    assert_eq!(learn(), choose());
    put_back(&b, TrashKind::Project, project);
    trash(&b, TrashKind::Team, "TST");
    let said = learn();
    assert!(said.contains("is in the trash"), "{said}");
}

/// Undo confirmation for a `done_means` edit hides trashed proof filenames and never renders
/// empty quotes for a proof file that was removed for good.
#[test]
fn an_undo_confirmation_hides_trashed_and_emptied_proof_files() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = with_lines(&b, "An issue", &["It is quik."]);
    let line = b.store.view_issue(&id).unwrap().done_means[0].id;
    let event = set(
        &b,
        &id,
        Field::DoneMeans,
        json!([{ "id": line }]),
        json!([{ "id": line, "text": "It is quick." }]),
    )
    .unwrap()[0];
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let file = attach(&b, &a.ctx(), &id, "secret-name.png", b"data");
    b.store
        .prove(
            &a.ctx(),
            &id,
            Some(1),
            "",
            Some(ProofFile {
                id: file,
                version: Some(1),
            }),
        )
        .unwrap();

    // While in the trash, the filename must not leak.
    trash(&b, TrashKind::File, file);
    let CoreError::ChangedSince { changed, .. } = undo(&b, event).unwrap_err() else {
        panic!("expected ChangedSince while file is trashed");
    };
    let also = changed[0].also.as_deref().unwrap_or_default();
    assert!(
        !also.contains("secret-name.png"),
        "leaked trashed name: {also}"
    );
    assert!(
        also.contains("version 1 of a file that is in the trash"),
        "unexpected trashed text: {also}"
    );

    // Once removed for good, must not render `the file ""`.
    empty(&b, &[(TrashKind::File, &file)]);
    let CoreError::ChangedSince { changed, .. } = undo(&b, event).unwrap_err() else {
        panic!("expected ChangedSince after file is emptied");
    };
    let also = changed[0].also.as_deref().unwrap_or_default();
    assert!(!also.contains("\"\""), "empty filename rendered: {also}");
    assert!(
        also.contains("version 1 of a file that was removed for good"),
        "unexpected emptied text: {also}"
    );
}

/// Names of removed-for-good projects and attachments never stand as empty text in history or
/// the trash list.
#[test]
fn removed_names_never_stand_as_empty_text() {
    let b = Bench::quick();
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Secret Project"))
        .unwrap();
    let id1 = b.issue("In project");
    set(&b, &id1, Field::Project, json!(null), json!(project)).unwrap();
    // Trash the issue by itself, then trash and empty the project.
    trash(&b, TrashKind::Issue, &id1);
    trash(&b, TrashKind::Project, project);
    empty(&b, &[(TrashKind::Project, &project)]);
    // Put the issue back so we can read its history.
    put_back(&b, TrashKind::Issue, &id1);
    let lines = b.store.history(Some(&id1), None, 20).unwrap();
    let detached = lines
        .iter()
        .find(|line| line.what == "issue.project" && line.after.is_none())
        .expect("issue.project detach event");
    assert_eq!(
        detached.before.as_deref(),
        Some("a project that was removed for good")
    );

    // Attachment-only proof comment whose attachment is removed for good:
    // neither history nor trash_list may show empty text or call it merely "in the trash".
    let id2 = b.issue("With proof file");
    let file = attach(&b, &owner_ctx(), &id2, "evidence.png", b"bytes");
    b.store
        .prove(
            &owner_ctx(),
            &id2,
            None,
            "",
            Some(ProofFile {
                id: file,
                version: Some(1),
            }),
        )
        .unwrap();
    let comment_id = b.store.view_issue(&id2).unwrap().comments[0].id;
    trash(&b, TrashKind::File, file);
    empty(&b, &[(TrashKind::File, &file)]);

    let lines = b.store.history(Some(&id2), None, 20).unwrap();
    let proof_line = lines
        .iter()
        .find(|line| line.what == "proof.add")
        .expect("proof.add line");
    assert_eq!(
        proof_line.after.as_deref(),
        Some("a file that was removed for good")
    );

    trash(&b, TrashKind::Comment, comment_id);
    let binned = b.store.trashed().unwrap();
    let item = binned
        .items
        .iter()
        .find(|item| item.kind == TrashKind::Comment && item.id == comment_id.to_string())
        .expect("trashed comment");
    assert_eq!(item.title, "a file that was removed for good");
}

/// With 10,000 `comment.body` edits in the history, `said_until_later` must seek by target ID
/// in `rewordings` instead of scanning every `comment.body` row for each line of a history page.
#[test]
fn history_rewordings_do_not_scan_all_comment_edits() {
    let b = Bench::quick();
    let id = b.issue("Many edits");
    let issue_row = row_number(&b, &id);
    // 50 comments before the 10,000 edits, like an older page of a busy issue's history.
    let mut first_comment = 0;
    for n in 0..50 {
        let c = b
            .store
            .comment(&owner_ctx(), &id, &format!("Original {n}."))
            .unwrap();
        if n == 0 {
            first_comment = c;
        }
    }
    let before_edits = newest_event(&b) + 1;
    // Seed 10,000 `comment.body` events on other comments after those `comment.add` lines.
    b.store
        .write(&owner_ctx(), "seed_edits", &issue_row, |tx| {
            let mut stmt = tx.conn.prepare(
                "INSERT INTO events(at, actor, kind, issue_id, before, after)
                 VALUES(1, 'owner', 'comment.body', ?1, ?2, ?3)",
            )?;
            for n in 100..10_100_i64 {
                let before = format!(r#"{{"comment":{n},"fields":{{"body":"old {n}"}}}}"#);
                let after = format!(r#"{{"comment":{n},"fields":{{"body":"new {n}"}}}}"#);
                stmt.execute(rusqlite::params![issue_row, before, after])?;
            }
            Ok(())
        })
        .unwrap();

    // Check EXPLAIN QUERY PLAN on `said_until_later`'s query AND measure the real
    // 50-line history page call (`b.store.history`), plus count VM steps via SQLite.
    let (plan, steps): (Vec<String>, i32) = b
        .store
        .read(|conn| {
            let sql = "SELECT before ->> '$.fields' ->> 'body' FROM events
                 WHERE kind IN ('brain.text', 'comment.body') AND kind = 'comment.body'
                   AND coalesce(before ->> 'brain', before ->> 'comment') = ?2 AND id > ?1
                 ORDER BY id LIMIT 1";
            let mut explain = conn.prepare(&format!("EXPLAIN QUERY PLAN {sql}"))?;
            let plan = explain
                .query_map([1_i64, first_comment], |r| r.get::<_, String>(3))?
                .collect::<Result<Vec<_>, _>>()?;
            let mut stmt = conn.prepare(sql)?;
            let _: Option<String> = {
                use rusqlite::OptionalExtension;
                stmt.query_row([1_i64, first_comment], |r| r.get(0))
                    .optional()?
            };
            let steps = stmt.get_status(rusqlite::StatementStatus::VmStep);
            Ok((plan, steps))
        })
        .unwrap();
    let started = std::time::Instant::now();
    let page = b.store.history(Some(&id), Some(before_edits), 50).unwrap();
    let elapsed = started.elapsed();
    assert_eq!(page.len(), 50);
    let joined = plan.join(" | ");
    assert!(
        joined.contains("rewordings") && !joined.contains("TEMP B-TREE"),
        "unexpected plan: {joined}"
    );
    assert!(
        steps < 200,
        "said_until_later scanned too many VM steps ({steps}) for 1 line; plan: {joined}; 50-line history took {elapsed:?}"
    );
}
