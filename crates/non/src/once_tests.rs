use std::fs::{self, File};
use std::os::unix::fs::PermissionsExt;
use std::thread;
use std::time::{Duration, SystemTime};

use tempfile::TempDir;

use super::Once;

const EVERY: Duration = Duration::from_secs(20);

fn last_was(once: &Once, at: SystemTime) {
    let file = File::options().write(true).open(&once.file).unwrap();
    file.set_modified(at).unwrap();
}

#[test]
fn it_is_due_the_first_time_and_then_only_after_a_while() {
    let dir = TempDir::new().unwrap();
    let once = Once::within(dir.path(), &["a", "b"]);
    assert!(once.is_due(EVERY));
    assert!(!once.is_due(EVERY));
    last_was(&once, SystemTime::now() - Duration::from_secs(10));
    assert!(!once.is_due(EVERY));
    last_was(&once, SystemTime::now() - EVERY);
    assert!(once.is_due(EVERY));
    // That was noted.
    assert!(!once.is_due(EVERY));
    // The clock went back: nobody knows when that was.
    last_was(&once, SystemTime::now() + Duration::from_secs(3600));
    assert!(once.is_due(EVERY));
    assert!(!once.is_due(EVERY));
    // Nobody else can open it, or they could hold its lock, and no sign would go out.
    let mode = fs::metadata(&once.file).unwrap().permissions().mode();
    assert_eq!(mode & 0o777, 0o600);
    // Nothing is in the file, and it goes when nobody will ask again.
    assert_eq!(fs::read(&once.file).unwrap(), b"");
    once.forget();
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    once.forget();
}

#[test]
fn each_thing_has_a_count_of_its_own() {
    let dir = TempDir::new().unwrap();
    // Also where the parts only look the same once they are put together.
    for what in [&["a", "b"][..], &["ab", ""], &["ab"], &["", "ab"]] {
        let once = Once::within(dir.path(), what);
        assert!(once.is_due(EVERY), "{what:?}");
        assert!(!once.is_due(EVERY), "{what:?}");
    }
}

#[test]
fn of_several_at_once_one_gets_a_yes() {
    let dir = TempDir::new().unwrap();
    for round in 0..20 {
        // The first time there is no file yet, and later there is an old one.
        if round > 0 {
            let once = Once::within(dir.path(), &["a"]);
            last_was(&once, SystemTime::now() - EVERY);
        }
        let asks = || Once::within(dir.path(), &["a"]).is_due(EVERY);
        let yes = thread::scope(|scope| {
            let all: Vec<_> = (0..8).map(|_| scope.spawn(asks)).collect();
            let all = all.into_iter().map(|one| one.join().unwrap());
            all.filter(|yes| *yes).count()
        });
        assert_eq!(yes, 1, "round {round}");
    }
}
