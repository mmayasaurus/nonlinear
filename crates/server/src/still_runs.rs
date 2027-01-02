//! Whether what `non run` started is still there. Its companion says when it has ended, but
//! nobody hears that while Nonlinear is closed, and a companion can be stopped too. Then its
//! agent would pass for somebody at work, and couldn't start again for half an hour. So the
//! server looks for itself: at each start, before it answers anybody, and in each round.

use std::collections::BTreeMap;
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::{CoreError, Launched, Nameless, Store};
use nonlinear_wire::Process;
use rustix::io::Errno;
use rustix::process::{Pid, test_kill_process};
use tokio::sync::Semaphore;

use crate::door::WhatRuns;

/// How long the system may take to say what runs. A start waits for that.
const LONGEST: Duration = Duration::from_secs(5);

/// For the log. It happens if `ps` isn't allowed where the agent runs, or says nothing.
pub(crate) const NAMELESS: &str = "couldn't find out which process an agent's program is. If it \
                                   ends while Nonlinear is closed, that is noticed a few minutes \
                                   after the next start";

/// Whether the process that somebody says it is runs here. In a container it can be another one
/// by the same number, whose end would say nothing about this one's. If the system doesn't say,
/// it isn't known to.
pub(crate) fn is_there(what_runs: WhatRuns, said: Process) -> bool {
    let found = in_time(move || what_runs(&[said.pid]).is_some_and(|there| there.contains(&said)));
    found == Some(true)
}

/// At a start. The computer can have been started anew since, and then the number of one that has
/// ended is most likely another one's. So this goes by when each began, too. Says whether the
/// system has answered. If not, the next round does the same again.
pub(crate) fn look_at_all(store: &Store, what_runs: WhatRuns) -> Result<bool, CoreError> {
    let launched = store.launched()?;
    if launched.is_empty() {
        return Ok(true);
    }
    let pids: Vec<u32> = launched.iter().map(|it| it.process.pid).collect();
    let Some(there) = in_time(move || what_runs(&pids)).flatten() else {
        return Ok(false);
    };
    end(store, &launched, |it| !there.contains(&it.process))?;
    Ok(true)
}

/// In each round, which costs next to nothing. A number that is free has no process.
pub(crate) fn look_again(store: &Store) -> Result<(), CoreError> {
    let launched = store.launched()?;
    end(store, &launched, |it| {
        let pid = i32::try_from(it.process.pid).ok().and_then(Pid::from_raw);
        // Whoever isn't allowed to ask hears that too, and then it is there.
        pid.is_some_and(|pid| test_kill_process(pid) == Err(Errno::SRCH))
    })
}

/// The runs of which nobody knows the process, and since when their companions have said nothing.
/// Only the time counts in which this server was awake to hear them.
#[derive(Default)]
pub(crate) struct Quiet(BTreeMap<Nameless, Instant>);

impl Quiet {
    /// In each round: ends those that have said nothing for longer than `most`.
    pub(crate) fn listen(&mut self, store: &Store, most: Duration) -> Result<(), CoreError> {
        let now = Instant::now();
        // One that was heard since is another entry, and begins anew.
        let still = store.nameless()?.into_iter().map(|run| {
            let since = self.0.get(&run).copied().unwrap_or(now);
            (run, since)
        });
        self.0 = still.collect();
        let silent = self.0.iter().filter(|(_, since)| now - **since >= most);
        // One that can't be saved keeps none of the others waiting.
        let done: Vec<_> = silent.map(|(run, _)| store.fell_silent(run)).collect();
        done.into_iter().collect()
    }

    /// Nothing could be saved for a while, so nobody was heard.
    pub(crate) fn begin_anew(&mut self) {
        self.0.clear();
    }
}

fn end(
    store: &Store,
    launched: &[Launched],
    is_gone: impl Fn(&Launched) -> bool,
) -> Result<(), CoreError> {
    let gone = launched.iter().filter(|it| is_gone(it));
    // One that can't be saved keeps none of the others waiting.
    let done: Vec<_> = gone.map(|it| store.has_gone(it)).collect();
    done.into_iter().collect()
}

pub(crate) fn in_time<T: Send + 'static>(ask: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    within(LONGEST, ask)
}

/// The same for somebody who has less time.
pub(crate) fn within<T: Send + 'static>(
    most: Duration,
    ask: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    // Rounds and companions ask the same system. If it hangs, only the thread that
    // asked can give its place back, even after its caller has stopped waiting.
    static ROOM: Semaphore = Semaphore::const_new(8);
    let place = ROOM.try_acquire().ok()?;
    let (say, said) = mpsc::channel();
    let asks = thread::Builder::new().name("what runs".into());
    asks.spawn(move || {
        let answer = ask();
        drop(place);
        let _ = say.send(answer);
    })
    .ok()?;
    said.recv_timeout(most).ok()
}

/// A timeout lets the caller go on. The system can still be busy with the question.
#[test]
#[allow(clippy::unwrap_used)]
fn eight_unanswered_questions_leave_no_room_for_another_even_after_the_timeout() {
    let (began, started) = mpsc::channel();
    let mut waiting = Vec::new();
    thread::scope(|scope| {
        for _ in 0..8 {
            let (go, wait) = mpsc::channel::<()>();
            waiting.push(go);
            let began = began.clone();
            scope.spawn(move || {
                let answer = in_time(move || {
                    began.send(()).unwrap();
                    let _ = wait.recv();
                });
                assert_eq!(answer, None);
            });
        }
    });
    for _ in 0..8 {
        started.recv_timeout(LONGEST).unwrap();
    }
    let answer = in_time(|| true);
    drop(waiting);
    assert_eq!(answer, None);
}
