//! What can't be seen from outside about how the words of answers are saved.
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
