use std::thread;
use std::time::{Duration, Instant};

use super::{END, STAY, decide, last_input};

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
    let before = Instant::now();
    let first = last_input();
    thread::sleep(Duration::from_millis(20));
    let second = last_input();
    assert!(second < first + before.elapsed() + Duration::from_secs(1));
    assert!(
        second > first || second < Duration::from_secs(1),
        "{first:?} {second:?}"
    );
}
