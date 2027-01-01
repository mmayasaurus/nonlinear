use std::path::Path;
use std::sync::mpsc;
use std::time::{Duration, Instant};

use super::stand_in::a_disk_that_hangs;
use super::{ask_disk, ask_disk_for, ask_disk_to, ask_patiently};

#[test]
fn a_disk_that_never_answers_is_waited_for_once() {
    let disk = Path::new("/nowhere/that-hangs");
    let folder = &disk.join("folder");
    let hangs = a_disk_that_hangs(folder);
    let begun = Instant::now();
    assert_eq!(ask_disk(folder, || 1), None);
    let first = begun.elapsed();
    assert!(first >= Duration::from_secs(3), "{first:?}");
    // It still owes that answer. So nobody else waits, also for what is in the folder.
    let begun = Instant::now();
    // The stand-in shortens deadlines inside the hanging folder. Ask about
    // its parent so this question really does have ten seconds of its own.
    assert_eq!(ask_disk_for(disk, Duration::from_secs(10), || 1), None);
    for _ in 0..50 {
        assert_eq!(ask_disk(&folder.join("inside"), || 1), None);
    }
    assert!(begun.elapsed() < Duration::from_secs(2));
    // Other disks have nothing to do with it.
    assert_eq!(ask_disk(Path::new("/nowhere/else"), || 1), Some(1));

    // It answers again, and somebody with patience gets to hear it.
    drop(hangs);
    assert_eq!(ask_patiently(folder, || 1), Some(1));
    assert_eq!(ask_disk(folder, || 1), Some(1));
}

/// Such as a folder that is there by now, and that nobody will ever use.
#[test]
fn an_answer_that_comes_too_late_can_be_cleared_away() {
    let folder = Path::new("/nowhere/that-is-slow");
    let hangs = a_disk_that_hangs(folder);
    let (late, is_late) = mpsc::channel();
    let too_late = move |answer| late.send(answer).unwrap();
    assert_eq!(ask_disk_to(folder, || "made", too_late), None);
    drop(hangs);
    let long = Duration::from_secs(20);
    assert_eq!(is_late.recv_timeout(long).unwrap(), "made");
}

#[test]
fn a_question_that_crashes_leaves_nobody_waiting() {
    let folder = Path::new("/nowhere/that-crashes");
    let crashes = || -> i32 { panic!("on purpose") };
    assert_eq!(ask_disk(folder, crashes), None);
    assert_eq!(ask_disk(folder, || 1), Some(1));
}
