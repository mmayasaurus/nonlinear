use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_server::Log;

use super::{END, STAY, ago, decide, if_it_answers, last_input};

/// Agents may be at work, and nobody has said yes.
#[test]
fn the_app_stays_if_asking_goes_wrong() {
    assert_eq!(decide(|| panic!("the question crashes")), STAY);
    // It can be asked again after that.
    assert_eq!(decide(|| true), END);
    assert_eq!(decide(|| false), STAY);
}

#[test]
fn a_second_time_while_the_question_is_open_ends_nothing() {
    let mut second = None;
    let first = decide(|| {
        second = Some(decide(|| true));
        true
    });
    assert_eq!((first, second), (END, Some(STAY)));
}

/// The number can be any, because nobody may have been at this Mac for days, or somebody types.
#[test]
fn the_mac_says_when_somebody_was_there_last() {
    let (before, log) = (Instant::now(), Log::new(|_| {}));
    let first = last_input(&log);
    if first == Duration::MAX {
        // In a command sandbox it never says it.
        return;
    }
    thread::sleep(Duration::from_millis(20));
    let second = last_input(&log);
    assert!(second < first + before.elapsed() + Duration::from_secs(1));
    assert!(
        second > first || second < Duration::from_secs(1),
        "{first:?} {second:?}"
    );
}

/// Taken for just now, the notice would go to a page that may be in front of nobody.
#[test]
fn what_cant_be_a_time_is_longer_ago_than_anything() {
    assert_eq!(ago(1.5), Duration::from_millis(1500));
    for odd in [f64::NAN, -1.0, f64::INFINITY, 1e300] {
        assert_eq!(ago(odd), Duration::MAX, "{odd}");
    }
}

/// Seen in a command sandbox. Whoever asked would wait for ever, and every notice with them. But a
/// Mac that just woke up may only have been slow.
#[test]
fn a_mac_that_doesnt_answer_is_asked_again_after_five_minutes() {
    let said = Arc::<Mutex<Vec<String>>>::default();
    let lines = Arc::clone(&said);
    let log = Log::new(move |line| lines.lock().unwrap().push(line.to_owned()));
    let how_often_said = || said.lock().unwrap().len();
    let (silent, begin) = (Mutex::new(None), Instant::now());
    let at = |seconds| begin + Duration::from_secs(seconds);
    let hangs = |seconds| {
        let ((_never, comes), (asks, asked)) = (mpsc::channel::<u8>(), mpsc::channel());
        let answer = if_it_answers(&silent, at(seconds), &log, move || {
            asks.send(()).unwrap();
            comes.recv()
        });
        assert_eq!((answer, asked.recv()), (None, Ok(())));
    };
    assert_eq!(if_it_answers(&silent, at(0), &log, || 1), Some(1));
    assert_eq!(how_often_said(), 0);
    hangs(10);
    assert_eq!(how_often_said(), 1);
    // Until then nobody waits for it.
    assert_eq!(if_it_answers(&silent, at(309), &log, || 2), None);
    // Once is enough in the log, as long as it stays like that.
    hangs(310);
    assert_eq!(if_it_answers(&silent, at(609), &log, || 3), None);
    assert_eq!(how_often_said(), 1);
    assert_eq!(if_it_answers(&silent, at(610), &log, || 4), Some(4));
    assert_eq!(if_it_answers(&silent, at(611), &log, || 5), Some(5));
    hangs(612);
    assert_eq!(how_often_said(), 2);
}
