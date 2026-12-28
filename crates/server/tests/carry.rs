//! Carriers that never answer. Nothing in the server speaks with one yet, so the test does it,
//! in a server's own runtime.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::net::TcpListener;
use std::sync::Arc;
use std::sync::mpsc::{RecvTimeoutError, channel};
use std::thread;
use std::time::Duration;

use common::Server;
use nonlinear_server::carry::{Asking, CarryError, OverHttp, Reached};
use nonlinear_wire::carry::{DoorKey, Mark, PlaceId};
use serde_json::json;
use tokio::task::JoinSet;

/// Longer than anything here takes, and far shorter than the carriers may stay silent.
const LONG: Duration = Duration::from_secs(60);

#[test]
fn fifty_carriers_that_never_answer_hold_up_nobody() {
    // Whoever is held up can't say so. So it is looked at from outside.
    let (done, over) = channel();
    let work = thread::spawn(move || {
        among_silent_carriers();
        let _ = done.send(());
    });
    match over.recv_timeout(LONG) {
        // It went on to the end, or broke off and says why itself.
        Ok(()) | Err(RecvTimeoutError::Disconnected) => work.join().unwrap(),
        Err(RecvTimeoutError::Timeout) => panic!("somebody was held up"),
    }
}

/// As the server's own runtime, but with so few threads that one carrier too many would show.
fn among_silent_carriers() {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .max_blocking_threads(60)
        .enable_all()
        .build()
        .unwrap();
    runtime.block_on(async {
        // The system takes these connections, and nobody ever reads from them.
        let silent = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", silent.local_addr().unwrap());
        let patience = 10 * LONG;
        let mut asked = JoinSet::new();
        for _ in 0..50 {
            let carrier = OverHttp::new(&address, Some(patience)).unwrap();
            let carrier = Arc::new(Reached::new(Arc::new(carrier)));
            let (key, place) = (DoorKey::random().unwrap(), PlaceId::random().unwrap());
            // Two short calls and one that may be held, each at once.
            for _ in 0..2 {
                let (carrier, key) = (Arc::clone(&carrier), key.clone());
                asked.spawn(async move { carrier.ask(move |it| it.about(&key).map(drop)).await });
            }
            let how = Asking {
                looking: true,
                wait: 60,
            };
            asked.spawn(async move {
                let got = carrier.wait_for(key, place, Mark::default(), how).await;
                got.map(drop)
            });
        }
        tokio::time::sleep(Duration::from_millis(500)).await;

        // Meanwhile a server in the same runtime answers, and so does another carrier's round.
        let server = Server::new();
        let owner = server.owner();
        for n in 0..100 {
            let title = format!("one {n}");
            let made = server
                .call(&owner, json!({ "create": { "issue": { "title": title } } }))
                .await;
            made.ok();
        }
        let gone = TcpListener::bind("127.0.0.1:0").unwrap().local_addr();
        let other = OverHttp::new(&format!("http://{}", gone.unwrap()), Some(patience)).unwrap();
        let key = DoorKey::random().unwrap();
        let other = Reached::new(Arc::new(other));
        let got = other.ask(move |it| it.about(&key)).await;
        assert_eq!(got, Err(CarryError::NotThere));
        // None of them has ended, so all that was while they were waiting.
        assert!(asked.try_join_next().is_none());
    });
    runtime.shutdown_background();
}
