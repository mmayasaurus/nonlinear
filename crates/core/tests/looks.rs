//! Looks at the data that take long, and who waits for them.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use nonlinear_core::Store;
use nonlinear_core::testing::{Bench, owner_ctx};

const LONG: Duration = Duration::from_secs(30);
/// Longer than any of this takes.
const A_WHILE: Duration = Duration::from_millis(300);

/// Does something in a thread of its own, and says when it is done.
fn start<T: Send + 'static>(
    store: &Arc<Store>,
    work: impl FnOnce(&Store) -> T + Send + 'static,
) -> Receiver<T> {
    let (store, (done, ended)) = (Arc::clone(store), mpsc::channel());
    thread::spawn(move || done.send(work(&store)));
    ended
}

/// Looks that go on until they are told to end, by what this gives back.
fn slow_looks(store: &Arc<Store>, many: usize) -> Vec<Sender<()>> {
    let looks = (0..many).map(|_| {
        let (end, ends) = mpsc::channel();
        let (begun, begins) = mpsc::channel();
        let ends = Mutex::new(ends);
        start(store, move |store| {
            store.read(|conn| {
                // From here on it sees the data as it is now.
                conn.query_row("SELECT count(*) FROM issues", [], |_| Ok(()))?;
                begun.send(()).unwrap();
                let _ = ends.lock().unwrap().recv_timeout(LONG);
                Ok(())
            })
        });
        begins.recv_timeout(LONG).expect("a look that begins");
        end
    });
    looks.collect()
}

#[test]
fn a_slow_look_keeps_nobody_else_waiting() {
    let b = Bench::new();
    let id = b.issue("one");
    let agent = b.agent("agent-a", "x");
    let store = Arc::new(b.store);
    let mut slow = slow_looks(&store, 3);

    let (issue, key) = (id.clone(), agent.key.clone());
    let seen = start(&store, move |store| store.view_issue(&issue).unwrap());
    assert_eq!(seen.recv_timeout(LONG).unwrap().comments.len(), 0);
    let whose = move |store: &Store| store.crew_for_key(&key).unwrap();
    let check = start(&store, whose.clone());
    assert_eq!(check.recv_timeout(LONG).unwrap(), Some(agent.id));
    // A change goes on, and whoever looks after it sees it.
    let issue = id.clone();
    let said = start(&store, move |store| {
        store.comment(&owner_ctx(), &issue, "Hello.").unwrap();
        store.view_issue(&issue).unwrap()
    });
    assert_eq!(said.recv_timeout(LONG).unwrap().comments.len(), 1);

    // With one more there is no room for another look until one of them ends. A
    // check of a key and a change need none.
    slow.extend(slow_looks(&store, 1));
    let issue = id.clone();
    let waits = start(&store, move |store| store.view_issue(&issue).unwrap());
    let nothing = waits.recv_timeout(A_WHILE).unwrap_err();
    assert_eq!(nothing, RecvTimeoutError::Timeout);
    let check = start(&store, whose);
    assert_eq!(check.recv_timeout(LONG).unwrap(), Some(agent.id));
    let said = start(&store, move |store| {
        store.comment(&owner_ctx(), &id, "Hello again.").unwrap()
    });
    said.recv_timeout(LONG).unwrap();
    slow.pop().unwrap().send(()).unwrap();
    assert_eq!(waits.recv_timeout(LONG).unwrap().comments.len(), 2);
}

#[test]
fn a_look_that_crashes_takes_no_room_away() {
    let b = Bench::new();
    let id = b.issue("one");
    for _ in 0..10 {
        let look = || b.store.read(|_| -> Result<(), _> { panic!("on purpose") });
        assert!(catch_unwind(AssertUnwindSafe(look)).is_err());
    }
    let store = Arc::new(b.store);
    let _slow = slow_looks(&store, 3);
    let seen = start(&store, move |store| store.view_issue(&id).unwrap().title);
    assert_eq!(seen.recv_timeout(LONG).unwrap(), "one");
}
