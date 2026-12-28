use std::time::{Duration, Instant};

use super::{All, HeldUp, How, RIGHT_AFTER, Said, all, said, script};

#[test]
fn a_page_says_one_of_three_things_and_a_page_without_anything_to_save_is_done() {
    assert_eq!(said("\"done\""), Some(Said::Done));
    // Nobody listened: a page about a problem, or the licenses.
    assert_eq!(said("\"none\""), Some(Said::Done));
    assert_eq!(said("\"saving\""), Some(Said::Saving));
    assert_eq!(said("\"needs_you\""), Some(Said::NeedsYou));
}

/// The script broke, or the page is another one than ours.
#[test]
fn anything_else_is_no_answer() {
    for other in [
        "",
        "null",
        "\"yes\"",
        "done",
        "{\"state\":\"done\"}",
        "\"Done\"",
    ] {
        assert_eq!(said(other), None, "{other}");
    }
}

#[test]
fn the_script_asks_with_an_event_and_takes_no_words_from_anybody() {
    for (how, word) in [
        (How::Begin, "begin"),
        (How::Ask, "ask"),
        (How::Stayed, "stayed"),
        (How::Last, "last"),
    ] {
        let script = script(how);
        assert!(script.contains("'nonlinear:leaving'"), "{script}");
        assert!(script.ends_with(&format!(")(\"{word}\")")), "{script}");
    }
}

#[test]
fn all_windows_have_to_be_done_and_one_that_needs_somebody_ends_the_waiting() {
    let (done, saving, needs) = (Some(Said::Done), Some(Said::Saving), Some(Said::NeedsYou));
    assert_eq!(all([]), All::Done);
    assert_eq!(all([done, done]), All::Done);
    assert_eq!(all([done, saving]), All::NotYet);
    // One that says nothing may still say something.
    assert_eq!(all([done, None]), All::NotYet);
    assert_eq!(all([saving, needs, None]), All::NeedsYou);
}

#[test]
fn only_a_second_quit_right_after_goes_through_and_only_once() {
    let now = Instant::now();
    let mut held_up = HeldUp::default();
    assert!(!held_up.was_right_before(now));
    held_up.note(now);
    assert!(!held_up.was_right_before(now + RIGHT_AFTER + Duration::from_secs(1)));
    held_up.note(now);
    assert!(held_up.was_right_before(now + RIGHT_AFTER));
    // That one went through. The next one asks again.
    assert!(!held_up.was_right_before(now + RIGHT_AFTER));
}

#[test]
fn an_old_silence_does_not_close_a_window() {
    let now = Instant::now();
    let later = now + RIGHT_AFTER + Duration::from_secs(1);
    let mut silent = Default::default();
    let mut twice = |id, quiet, at| super::silent_twice(&mut silent, id, quiet, at);
    assert!(!twice("second", true, now));
    assert!(!twice("second", true, later));
    assert!(!twice("third", true, later));
    assert!(!twice("third", false, later));
    assert!(!twice("third", true, later));
    assert!(twice("second", true, later + RIGHT_AFTER));
}
