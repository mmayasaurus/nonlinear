//! What can't be seen from outside about chats: how the words of answers are saved, and how
//! the database goes about what it is asked.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use nonlinear_wire::{AiProgram, ChatPlace, NewChat};

use crate::testing::{Bench, owner_ctx};

/// The words of the one answer that there is.
fn words(b: &Bench) -> String {
    let read = b.store.read(|c| {
        let sql = "SELECT words FROM chat_said WHERE said_by = 'model'";
        Ok(c.query_row(sql, [], |r| r.get(0))?)
    });
    read.unwrap()
}

/// While somebody has words out to save them, nobody else takes any. Whoever comes then waits
/// until they are saved or back, or newer words could be saved in front of them.
#[test]
fn one_saves_words_at_a_time() {
    let b = Bench::quick();
    let new = NewChat {
        place: ChatPlace::Account {
            program: AiProgram::Codex,
            account: None,
        },
        model: "model-a".into(),
    };
    let chat = b.store.chat_new(&owner_ctx(), &new).unwrap();
    let asked = b.store.chat_say(&owner_ctx(), chat, "Go.", &[]).unwrap();
    let coming = b.store.chat_take(asked).unwrap().unwrap();
    b.store.chat_add(&[(coming, "One".into())]).unwrap();
    b.store.chat_add(&[(coming, " two".into())]).unwrap();
    assert_eq!(words(&b), "One");

    // As somebody who saves holds it.
    let held = b.store.chat_saving.lock().unwrap();
    let (send, done) = mpsc::channel();
    thread::scope(|scope| {
        scope.spawn(|| send.send(b.store.chat_save()).unwrap());
        // That somebody waits can't be seen, only that nothing has come of it yet.
        assert!(done.recv_timeout(Duration::from_millis(300)).is_err());
        assert_eq!(words(&b), "One");
        drop(held);
        let saved = done.recv_timeout(Duration::from_secs(60)).unwrap();
        assert_eq!(saved.unwrap(), [0; 0]);
    });
    assert_eq!(words(&b), "One two");
}

/// How SQLite goes about a query.
fn plan(b: &Bench, sql: &str) -> String {
    let read = b.store.read(|c| {
        let mut statement = c.prepare(&format!("EXPLAIN QUERY PLAN {sql}"))?;
        let steps = statement.query_map([], |r| r.get::<_, String>(3))?;
        Ok(steps.collect::<Result<Vec<_>, _>>()?.join("\n"))
    });
    read.unwrap()
}

/// At a start, the answers that were still coming are found without reading every message.
#[test]
fn the_answers_that_are_coming_are_found_by_an_index() {
    let b = Bench::quick();
    let plan = plan(&b, super::COMING);
    assert!(plan.contains("INDEX chat_said_coming"), "{plan}");
    assert!(!plan.contains("SCAN chat_said\n"), "{plan}");
    assert!(!plan.ends_with("SCAN chat_said"), "{plan}");
    assert!(!plan.contains("TEMP B-TREE"), "{plan}");
}

/// The list of chats is read in its order, as far as it is asked for, and nothing is sorted.
#[test]
fn the_list_of_chats_is_read_by_an_index_in_its_order() {
    let b = Bench::quick();
    let listed = crate::chats::listed();
    // And it asks for nothing that a list doesn't show.
    assert!(!listed.contains("tuning") && !listed.contains("instructions"));
    let plan = plan(&b, &listed.replace("?1", "50"));
    assert!(plan.contains("INDEX chats_by_use"), "{plan}");
    assert!(!plan.contains("TEMP B-TREE"), "{plan}");
}
