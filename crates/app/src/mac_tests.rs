use std::env;
use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_server::Log;
use tempfile::TempDir;

use super::{END, STAY, ago, decide, if_it_answers, last_input, to_the_trash};

#[test]
fn a_work_question_ignores_early_presses_and_enter() {
    use super::accepts_work_press;
    assert!(!accepts_work_press(Duration::from_millis(599), false));
    assert!(accepts_work_press(Duration::from_millis(600), false));
    assert!(!accepts_work_press(Duration::from_secs(1), true));
}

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
    let said = Arc::<Mutex<Vec<String>>>::default();
    let lines = Arc::clone(&said);
    let (before, log) = (
        Instant::now(),
        Log::new(move |line| lines.lock().unwrap().push(line.to_owned())),
    );
    let first = last_input(&log);
    if first == Duration::MAX {
        // In a command sandbox CoreGraphics hangs until `if_it_answers` times out and logs.
        // On CI, or if CoreGraphics returned an invalid value without timing out, fail instead
        // of passing vacuously.
        assert!(
            env::var_os("CI").is_none(),
            "mac::last_input returned Duration::MAX in CI (logged: {:?})",
            said.lock().unwrap()
        );
        assert!(
            !said.lock().unwrap().is_empty(),
            "mac::last_input returned Duration::MAX without timing out"
        );
        eprintln!(
            "SKIPPED: the Mac doesn't answer about input here. Run this outside of the sandbox."
        );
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

/// The real Trash, with one small folder of this test's own. It comes back out right away, and
/// nothing else in there is looked at. Where a program may not look into the Trash, it couldn't
/// take that out again, so it doesn't put anything there.
#[test]
fn a_folder_goes_to_the_trash_with_all_that_is_in_it() {
    let Some(home) = env::var_os("HOME") else {
        return;
    };
    let may_look = fs::read_dir(Path::new(&home).join(".Trash")).is_ok();
    if !may_look {
        eprintln!("Not tried: this program may not look into the Trash.");
        return;
    }
    let dir = TempDir::new().unwrap();
    let name = dir.path().file_name().unwrap().to_str().unwrap();
    let folder = dir.path().join(format!("nonlinear-test-{name}"));
    fs::create_dir(&folder).unwrap();
    fs::write(folder.join("one.txt"), "one").unwrap();
    let there = to_the_trash(&folder).unwrap();
    assert!(!folder.exists());
    let back = dir.path().join("back");
    fs::rename(&there, &back).unwrap_or_else(|error| {
        panic!("{} is still in the Trash: {error}", there.display());
    });
    // On another disk than the home folder it is `.Trashes` there.
    let is_the_trash = |part: &Path| part.ends_with(".Trash") || part.ends_with(".Trashes");
    assert!(there.ancestors().any(is_the_trash), "{there:?}");
    assert_eq!(fs::read_to_string(back.join("one.txt")).unwrap(), "one");
    // What isn't there can't go.
    assert!(!to_the_trash(&folder).unwrap_err().is_empty());
}
