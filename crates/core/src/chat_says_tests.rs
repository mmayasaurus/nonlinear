//! What can't be seen from outside about chats: how the words of answers are saved, and how
//! the database goes about what it is asked.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::{TryLockError, mpsc};
use std::thread;
use std::time::Duration;

use nonlinear_wire::{AiProgram, ChatPlace, NewChat};
use rusqlite::trace::{TraceEvent, TraceEventCodes};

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
    let plan = plan(&b, &super::COMING.replace("?1", "50"));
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
    let plan = plan(
        &b,
        &listed
            .replace("?1", "50")
            .replace("?2", "100")
            .replace("?3", "1"),
    );
    assert!(plan.contains("INDEX chats_by_use"), "{plan}");
    assert!(!plan.contains("TEMP B-TREE"), "{plan}");
}

/// Whether a text says nothing is asked without reading all of it, where that can be told
/// from a letter. The answer is the same as for what shows of the whole text.
#[test]
fn whether_a_text_says_nothing_is_the_same_by_the_short_way() {
    let texts = [
        "",
        " \n\t",
        "a",
        "  word",
        "?",
        "\u{1f642}",
        "\u{3164}",
        "\u{3164}\u{ffa0} \u{115f}",
        "\u{3164}a",
        "\u{202e}\u{200b}",
        "\u{200b}7",
        "\0",
        "\u{200d}",
        "\u{fe0f}",
        "\u{200d}\u{fe0f}",
        "-\u{fe01}\u{200d}\u{fe01}\u{200d}",
        "a\u{fe01}\u{200d}\u{fe01}\u{200d}\u{fe01}\u{200d}\u{fe01}\u{200d}\u{fe01}\u{200d}\u{fe01}\u{200d}b",
    ];
    for text in texts {
        let nothing = super::shown(text).is_empty();
        assert_eq!(super::says_nothing(text), nothing, "{text:?}");
    }
    assert!(super::says_nothing("\u{3164}"));
    assert!(!super::says_nothing("?"));
    // A joiner or a selector alone is nothing, and hidden ones that hang on one another all
    // go, however many there are.
    assert!(super::says_nothing("\u{200d}") && super::says_nothing("\u{fe0f}"));
    assert_eq!(super::shown("-\u{fe01}\u{200d}\u{fe01}\u{200d}"), "-");
    let many = format!("a{}b", "\u{fe01}\u{200d}".repeat(1000));
    assert_eq!(super::shown(&many), "ab");
    // The name of a chat comes from the beginning of a long message, or from further on if
    // nothing shows there.
    let b = Bench::quick();
    let new = NewChat {
        place: ChatPlace::Account {
            program: AiProgram::Codex,
            account: None,
        },
        model: "model-a".into(),
    };
    let named_by = |words: &str| {
        let chat = b.store.chat_new(&owner_ctx(), &new).unwrap();
        b.store.chat_say(&owner_ctx(), chat, words, &[]).unwrap();
        b.store.chat(chat, None).unwrap().chat.name
    };
    let long = format!("Begins here. {}", "and goes on ".repeat(1000));
    assert!(named_by(&long).starts_with("Begins here. and goes on"));
    let late = format!("{}Late words.", " ".repeat(super::BEGINNING + 10));
    assert_eq!(named_by(&late), "Late words.");
}

/// Whoever saves words holds the lock until the save is over: while the words go into the
/// database, and still when the change itself is saved. Somebody who let it go before could
/// have its words put back behind newer ones.
#[test]
fn the_lock_is_held_until_the_save_is_over() {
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

    // The save stands still at these two moments, until it is let go on.
    let (at, is_at) = mpsc::channel();
    let (go_on, may_go_on) = mpsc::channel::<()>();
    let listen = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event {
            let sql = statement.sql();
            let sql = sql.trim();
            if sql.starts_with("UPDATE chat_said SET words") || sql.eq_ignore_ascii_case("COMMIT") {
                // Only as long as somebody waits for it.
                let _ = at.send(sql.to_owned());
                let _ = may_go_on.recv();
            }
        }
    };
    b.store
        .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(listen))?))
        .unwrap();
    // Looked at here and held against it only afterwards: the save has to go on whatever
    // is seen, or a fault would make this wait for ever.
    let seen = thread::scope(|scope| {
        let saving = scope.spawn(|| b.store.chat_save());
        let mut seen = Vec::new();
        for _ in 0..2 {
            let moment = is_at.recv_timeout(Duration::from_secs(60));
            let held = matches!(
                b.store.chat_saving.try_lock(),
                Err(TryLockError::WouldBlock)
            );
            seen.push((moment, held));
            let _ = go_on.send(());
        }
        (seen, saving.join().unwrap())
    });
    let (moments, saved) = seen;
    for (moment, held) in moments {
        assert!(held, "it was let go before: {moment:?}");
        assert!(moment.is_ok(), "the save never got there");
    }
    assert_eq!(saved.unwrap(), [0; 0]);
    drop((is_at, go_on));
    assert!(b.store.chat_saving.try_lock().is_ok());
    assert_eq!(words(&b), "One two");
}
