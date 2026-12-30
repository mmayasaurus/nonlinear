use std::time::{Duration, Instant};

use super::{All, HeldUp, How, Left, RIGHT_AFTER, Said, all, each_by_itself, said, script};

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
        for closing in [false, true] {
            let script = script(how, closing);
            assert!(script.contains("'nonlinear:leaving'"), "{script}");
            assert!(
                script.ends_with(&format!(")(\"{word}\", {closing})")),
                "{script}"
            );
        }
    }
}

#[test]
fn all_windows_have_to_be_done_and_one_that_needs_somebody_ends_the_waiting() {
    let windows = [
        ("copy-1", Said::Done),
        ("page-2", Said::Done),
        ("practice-3", Said::NeedsYou),
    ];
    let asked = windows
        .into_iter()
        .filter(|(label, _)| crate::pages::can_edit(label));
    assert_eq!(all(asked.map(|(_, answer)| Some(answer))), All::NeedsYou);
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
fn going_back_waits_for_a_page_that_has_no_store_yet() {
    assert_eq!(super::from_store("\"none\""), None);
    assert_eq!(super::from_store("\"done\""), Some(Said::Done));
}

#[test]
#[allow(clippy::unwrap_used)]
fn a_silent_page_only_holds_up_the_first_try_at_going_back() {
    let now = Instant::now();
    let mut silent = Default::default();
    let mut ask = |answer, allowed: &[String], at| {
        let said = [
            ("page-1".into(), Some(Said::Done)),
            ("more-0".into(), answer),
        ]
        .into();
        super::before_going_back(&said, &mut silent, allowed, at)
    };
    assert!(ask(None, &[], now).is_err());
    let later = now + RIGHT_AFTER + Duration::from_secs(1);
    assert!(ask(None, &[], later).is_err());
    let allowed = ask(None, &[], later).unwrap();
    assert_eq!(allowed, ["more-0"]);
    // Preparing the backup can take longer than a minute.
    assert!(ask(None, &allowed, later + RIGHT_AFTER).is_ok());
    for answer in [Said::NeedsYou, Said::Saving] {
        assert!(ask(Some(answer), &allowed, later).is_err());
        assert!(ask(Some(answer), &[], later).is_err());
    }
    assert!(ask(None, &[], later).is_err());
    assert!(ask(Some(Said::Done), &[], later).is_ok());
    assert!(ask(None, &[], later).is_err());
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

    let mut close = |answer: Left, at| answer.close_copy(&mut silent, "copy-1", at);
    assert!(close(Left::Silent, now));
    assert!(!close(Left::TooLong, now));
    assert!(!close(Left::TooLong, later));
    assert!(!close(Left::NeedsYou, later));
    assert!(!close(Left::TooLong, later));
    assert!(close(Left::TooLong, later + RIGHT_AFTER));
    assert!(close(Left::Done, later));
}

/// One page takes as long as it may, and the others have answered. Their windows go at once, or
/// somebody could still write something in one that nobody asks again.
#[test]
fn a_window_that_may_go_waits_for_no_other_page() {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_time()
        .build()
        .unwrap();
    // Wherever it stands among them.
    for slow in 0..3 {
        let (gone, mut others) = tokio::sync::mpsc::unbounded_channel();
        let (over, is_over) = tokio::sync::oneshot::channel::<()>();
        let mut is_over = Some(is_over);
        let asked = (0..3)
            .map(|window| {
                let waits = is_over.take_if(|_| window == slow);
                (window, async move {
                    if let Some(waits) = waits {
                        let _ = waits.await;
                    }
                })
            })
            .collect();
        let ends = move |window, ()| {
            let _ = gone.send(window);
        };
        let all = runtime.spawn(each_by_itself(asked, ends));
        let first_two = runtime.block_on(async {
            let mut first_two = Vec::new();
            for _ in 0..2 {
                let next = tokio::time::timeout(Duration::from_secs(20), others.recv()).await;
                first_two.push(next.expect("a window waits for the slow page of another one"));
            }
            first_two
        });
        assert!(!first_two.contains(&Some(slow)), "{first_two:?}");
        over.send(()).unwrap();
        runtime.block_on(all).unwrap();
        assert_eq!(runtime.block_on(others.recv()), Some(slow));
    }
}
