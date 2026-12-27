use super::{Life, Now};
use crate::problem::Problem;
use crate::reasons;
use crate::running::Running;

fn problem(words: &str) -> Problem {
    Problem {
        words: words.into(),
        ..reasons::still_finishing()
    }
}

fn runs(life: &Life) -> bool {
    matches!(life.now, Now::Running(_))
}

/// It stopped, the owner pressed "Try again", and only now the first one is heard of again.
#[test]
fn the_end_of_an_old_start_isnt_the_end_of_the_new_one() {
    let mut life = Life::new();
    let first = life.start(true).unwrap();
    life.began(Err(problem("no")));
    let second = life.start(true).unwrap();
    assert_ne!(first, second);
    // While the new one starts, and when it runs.
    assert!(!life.ended(first, problem("late")));
    assert!(life.began(Ok(Running::for_a_test())));
    assert!(runs(&life));
    assert!(!life.ended(first, problem("later")));
    assert!(runs(&life));
    // Its own end counts.
    assert!(life.ended(second, problem("over")));
    assert!(matches!(&life.now, Now::Stopped(shown) if *shown == problem("over")));
}

#[test]
fn one_that_ends_before_anybody_knows_that_it_began_has_stopped() {
    let mut life = Life::new();
    let number = life.start(false).unwrap();
    assert!(!life.ended(number, problem("at once")));
    // Out of sight or not: a problem is shown.
    assert!(life.began(Ok(Running::for_a_test())));
    assert!(matches!(&life.now, Now::Stopped(shown) if *shown == problem("at once")));
}

#[test]
fn there_is_one_start_at_a_time() {
    let mut life = Life::new();
    assert_eq!(life.start(false), Some(1));
    assert_eq!(life.start(true), None);
    assert!(!life.began(Ok(Running::for_a_test())));
    assert_eq!(life.start(true), None);
}

/// Quitting waits longer for a start that has the folder, so each start says that for itself.
#[test]
fn a_start_has_the_folder_only_when_it_says_so() {
    let has_it = |life: &Life| matches!(life.now, Now::Starting { has_folder, .. } if has_folder);
    let mut life = Life::new();
    for _ in 0..2 {
        life.start(true).unwrap();
        assert!(!has_it(&life));
        assert!(life.got_the_folder());
        assert!(has_it(&life));
        life.began(Err(problem("no")));
    }
}

/// The owner quit while it was starting. Nothing keeps this server then, so it stops.
#[test]
fn a_server_that_comes_when_the_app_ends_is_let_go() {
    let mut life = Life::new();
    life.start(true).unwrap();
    assert!(life.got_the_folder());
    life.now = Now::NotYet;
    assert!(!life.got_the_folder());
    assert!(!life.began(Ok(Running::for_a_test())));
    assert!(matches!(life.now, Now::NotYet));
}

/// An old server may still say how many things wait, while the next one runs or after it has stopped
/// itself. Then nobody can answer any of them.
#[test]
fn only_the_server_that_runs_says_what_waits() {
    let mut life = Life::new();
    let first = life.start(true).unwrap();
    // It may say so before anybody knows that it runs.
    assert!(life.is_served_by(first));
    life.began(Ok(Running::for_a_test()));
    assert!(life.is_served_by(first));
    life.ended(first, problem("over"));
    assert!(!life.is_served_by(first));
    let second = life.start(true).unwrap();
    assert!(life.is_served_by(second) && !life.is_served_by(first));
    life.began(Err(problem("no")));
    assert!(!life.is_served_by(second));
}

#[test]
fn only_the_server_that_runs_and_counts_is_taken_out_to_start_again() {
    let mut life = Life::new();
    assert!(life.take_to_start_again(0).is_none());
    let number = life.start(true).unwrap();
    // Not while it only starts.
    assert!(life.take_to_start_again(number).is_none());
    assert!(matches!(life.now, Now::Starting { .. }));
    life.began(Ok(Running::for_a_test()));
    // Not for another start than the one that counts.
    assert!(life.take_to_start_again(number + 1).is_none());
    assert!(matches!(life.now, Now::Running(_)));
    assert!(life.take_to_start_again(number).is_some());
    // And the next start can begin at once.
    assert!(matches!(life.now, Now::NotYet));
    assert_eq!(life.start(true), Some(number + 1));
}

/// A click on a notice can be what starts the app.
#[test]
fn a_page_that_is_wanted_while_it_starts_is_kept() {
    let mut life = Life::new();
    assert_eq!(life.take_wanted(), None);
    life.start(false).unwrap();
    assert_eq!(life.take_wanted(), None);
    let Now::Starting { wanted, .. } = &mut life.now else {
        panic!("it starts");
    };
    *wanted = Some("/waiting".into());
    assert_eq!(life.take_wanted().as_deref(), Some("/waiting"));
    assert_eq!(life.take_wanted(), None);
    // The next start begins without one.
    life.began(Err(problem("no")));
    life.start(true).unwrap();
    assert_eq!(life.take_wanted(), None);
}
