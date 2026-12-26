//! What agents do with `non`, as Nonlinear's window hears of it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::io::{BufRead, BufReader};
use std::sync::Arc;
use std::sync::mpsc::{self, Receiver};
use std::thread;
use std::time::{Duration, Instant};

use common::{Server, Team};
use nonlinear_server::{StandIn, Window};
use nonlinear_wire::{Changes, CopyKind, Reply};

const LONG: Duration = Duration::from_secs(60);

/// A server with a window, and the key of that.
fn with_a_window() -> (Arc<Server>, String) {
    let window = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let key = window.key.clone();
    let server = Server::with(tempfile::TempDir::new().unwrap(), Some(window));
    (Arc::new(server), key)
}

/// Follows the changes, and gives back each with the moment at which it came.
fn follow(server: &Server, key: &str) -> Receiver<(Instant, Changes)> {
    let at = format!("http://127.0.0.1:{}/v1/changes?at=0", server.file().port);
    let answer = ureq::get(at)
        .header("Authorization", format!("Bearer {key}"))
        .call()
        .unwrap();
    let (heard, hears) = mpsc::channel();
    thread::spawn(move || {
        let lines = BufReader::new(answer.into_body().into_reader()).lines();
        for line in lines.map_while(Result::ok) {
            if let Some(json) = line.strip_prefix("data: ") {
                let reply: Reply = serde_json::from_str(json).unwrap();
                let changes = serde_json::from_value(reply.ok).unwrap();
                if heard.send((Instant::now(), changes)).is_err() {
                    break;
                }
            }
        }
    });
    hears
}

#[test]
fn a_change_arrives_within_a_second() {
    let (server, key) = with_a_window();
    let team = Team::on(Arc::clone(&server));
    let agent = team.agent("agent-a");
    let ids: Vec<String> = (0..200)
        .map(|n| team.issue(&format!("number {n}")))
        .collect();
    let hears = follow(&server, &key);
    let (_, first) = hears.recv_timeout(LONG).unwrap();
    let mut at = first.at;
    // How long each command took, and how long after its answer the window heard of it.
    let (mut took, mut late) = (Vec::new(), Vec::new());
    for id in &ids {
        let asked = Instant::now();
        agent.does(&["comment", id, "Some words."]);
        // From here on it is saved. Nothing else is saved here that a look would wait for,
        // and nothing else happens that would wake anybody who wasn't woken for this.
        let answered = Instant::now();
        let real = team.real(id);
        loop {
            let (heard, changes) = hears.recv_timeout(LONG).unwrap();
            assert!(changes.at > at, "{changes:?} after {at}");
            at = changes.at;
            if changes.issues.contains(&real) {
                took.push(answered - asked);
                // Often the window hears of it before the command has ended.
                late.push(heard.saturating_duration_since(answered));
                break;
            }
        }
    }
    took.sort();
    late.sort();
    let before = late.iter().filter(|late| late.is_zero()).count();
    println!(
        "{before} of 200 changes were heard before their command had ended, and the last of the \
         others {:?} after that. A command took {:?}, and the slowest {:?}",
        late[199], took[99], took[199]
    );
    // A command waits for the disk, for as long as that takes. This doesn't.
    assert!(late[199] < Duration::from_secs(1), "{:?}", &late[190..]);
    // How long the slowest one takes depends on whose turn it is on the disk. The usual one
    // doesn't. If telling the windows held it up, that would be in here, and not above.
    assert!(took[99] < Duration::from_secs(1), "{:?}", &took[90..110]);
}

#[test]
fn ten_windows_dont_slow_an_agent_down() {
    let (server, key) = with_a_window();
    let team = Team::on(Arc::clone(&server));
    let agent = team.agent("agent-a");
    let claims = || {
        let mut took: Vec<Duration> = (0..30)
            .map(|n| {
                let id = team.issue(&format!("number {n}"));
                let since = Instant::now();
                agent.does(&["claim", &id, "--anyway"]);
                let took = since.elapsed();
                agent.does(&["unclaim", &id, "Only a try."]);
                took
            })
            .collect();
        took.sort();
        took[took.len() / 2]
    };
    // The Mac may be busy with something else in one half and not in the other, but not
    // five times in a row.
    let mut all = Vec::new();
    let little = (0..5).any(|_| {
        let without = claims();
        let windows: Vec<_> = (0..10).map(|_| follow(&server, &key)).collect();
        for window in &windows {
            window.recv_timeout(LONG).unwrap();
        }
        let with = claims();
        // They have heard of all of it.
        for window in &windows {
            assert!(window.try_iter().count() > 10);
        }
        all.push((without, with));
        with.saturating_sub(without) < Duration::from_millis(20)
    });
    println!("a claim without and with ten windows took {all:?}");
    assert!(little, "{all:?}");
}
