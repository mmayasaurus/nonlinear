//! What only the inside of `before_start.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::cell::{Cell, RefCell};
use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::Path;
use std::process::Command;
use std::sync::Arc;
use std::time::{Duration, SystemTime};

use rusqlite::Connection;
use tempfile::TempDir;

use super::{
    Counted, HEADER, IN_LOG, Left, Step, TRIES, beside_others, counted, is_newer, look_and,
    time_made, what_there_is_of_it, why_damaged,
};
use crate::error::damaged;
use crate::home::{INDEX, LOG};
#[cfg(target_os = "macos")]
use crate::made_here::MADE_HERE;
use crate::made_here::{is_only_ours, note_what_it_holds};
use crate::store::newest_version;
use crate::testing::{Bench, TestClock, owner_ctx};
use crate::to_tell::note;
use crate::{Home, Kept, LastLog, Store, ToTell};

const DATABASE: &str = "nonlinear.db";

/// The newest version that a database can have here, however many table files there are by
/// now.
fn newest() -> usize {
    usize::try_from(newest_version()).unwrap()
}

/// Copies with another program. If this one opened a file of the database and closed
/// it again, it would let go of the locks that its own connections have there.
fn copy(from: &Path, to: &Path) {
    let mut copy = Command::new("/bin/cp");
    assert!(copy.arg("-R").args([from, to]).status().unwrap().success());
}

/// Damage is only put down to somebody else who has the old database open if their index
/// still counts what is in no log here. Everything else stays what it was.
#[test]
fn damage_is_somebody_elses_index_only_without_a_log_of_our_own() {
    let dir = TempDir::new().unwrap();
    let home = Home::open(dir.path()).unwrap();
    let says = |in_log: Option<u32>, log: Option<&str>, error| {
        let index = in_log.map(|in_log| {
            let mut index = [0; HEADER];
            index[IN_LOG..][..4].copy_from_slice(&in_log.to_ne_bytes());
            index
        });
        for (name, holds) in [
            (INDEX, index.as_ref().map(|index| &index[..])),
            (LOG, log.map(str::as_bytes)),
        ] {
            let file = dir.path().join(name);
            match holds {
                Some(holds) => fs::write(file, holds).unwrap(),
                None if file.exists() => fs::remove_file(file).unwrap(),
                None => {}
            }
        }
        let said = why_damaged(&home, error).to_string();
        said.contains("Another program still has the database")
    };
    assert!(says(Some(5), Some(""), damaged()));
    assert!(says(Some(5), None, damaged()));
    // A log that is there belongs to it, and an index that counts nothing is our own.
    assert!(!says(Some(5), Some("entries"), damaged()));
    assert!(!says(Some(0), Some(""), damaged()));
    assert!(!says(None, None, damaged()));
    let other = crate::CoreError::Invalid("Something else.".into());
    assert!(!says(Some(5), None, other));
}

/// SQLite's page about the file contradicts itself about where the second number is. If
/// a newer SQLite keeps either of them somewhere else, this notices.
#[test]
fn the_index_says_how_much_of_the_log_is_in_the_database() {
    let b = Bench::new();
    let id = b.issue("one");
    let say = |text: &str| b.store.comment(&owner_ctx(), &id, text).unwrap();
    let place = TempDir::new().unwrap();
    let mut copies = 0;
    let mut both_say = || {
        // As many as somebody who reads lets into the database.
        let asked = b.store.with_writer(|conn| {
            Ok(conn.query_row("PRAGMA wal_checkpoint(PASSIVE)", [], |row| {
                Ok((row.get::<_, u32>(1)?, row.get::<_, u32>(2)?))
            })?)
        });
        let (in_log, in_database) = asked.unwrap();
        copies += 1;
        let index = place.path().join(format!("{copies}"));
        copy(&b.dir.path().join(INDEX), &index);
        let expected = Counted {
            in_log,
            in_database,
        };
        assert_eq!(counted(&index).unwrap(), Some(expected));
        (in_log, in_database)
    };

    say("first");
    let (in_log, in_database) = both_say();
    assert!(in_log > 0);
    assert_eq!(in_database, in_log);

    // From here on, this one keeps back whatever is newer.
    say("second");
    let mut other = Connection::open(b.dir.path().join(DATABASE)).unwrap();
    let reading = other.transaction().unwrap();
    let look = "SELECT count(*) FROM comments";
    reading.query_row(look, [], |_| Ok(())).unwrap();
    say("third");
    let (in_log, in_database) = both_say();
    assert!(0 < in_database && in_database < in_log);

    // After a hard stop, whoever comes first has nothing of the log in the database yet
    // as far as SQLite knows. A number close by says how much was tried, and that is all.
    let left = place.path().join("left");
    fs::create_dir(&left).unwrap();
    for name in [DATABASE, LOG] {
        copy(&b.dir.path().join(name), &left.join(name));
    }
    let first = Connection::open(left.join(DATABASE)).unwrap();
    first.query_row(look, [], |_| Ok(())).unwrap();
    let index = place.path().join("index");
    copy(&left.join(INDEX), &index);
    let expected = Counted {
        in_log,
        in_database: 0,
    };
    assert_eq!(counted(&index).unwrap(), Some(expected));

    // One that is too short says nothing, and neither does one that isn't there.
    let whole = fs::read(place.path().join("2")).unwrap();
    for (length, says) in [(0, false), (3, false), (135, false), (136, true)] {
        let index = place.path().join("cut");
        fs::write(&index, &whole[..length]).unwrap();
        assert_eq!(counted(&index).unwrap().is_some(), says, "{length}");
    }
    assert_eq!(counted(&place.path().join("nothing")).unwrap(), None);
}

/// A data folder as a hard stop leaves it. The team `LOG` is only in the log.
fn cut_off() -> (TempDir, Home) {
    let b = Bench::new();
    b.store.add_team(&owner_ctx(), "LOG", "Test").unwrap();
    let dir = TempDir::new().unwrap();
    for name in [DATABASE, LOG] {
        copy(&b.dir.path().join(name), &dir.path().join(name));
    }
    fs::write(dir.path().join("server.json"), "{}").unwrap();
    let home = Home::open(dir.path()).unwrap();
    (dir, home)
}

fn teams(database: &Path) -> i64 {
    let conn = Connection::open(database).unwrap();
    let count = "SELECT count(*) FROM teams";
    conn.query_row(count, [], |row| row.get(0)).unwrap()
}

/// The folder's lock keeps only Nonlinear out. The last one that closes the database puts
/// all of the log into it and takes that away.
#[test]
fn another_program_that_closes_in_between_loses_nothing() {
    for when in [Step::LookedThrough, Step::LogCopied] {
        let (dir, home) = cut_off();
        let other = Connection::open(dir.path().join(DATABASE)).unwrap();
        other
            .query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
            .unwrap();
        let other = RefCell::new(Some(other));
        let found = look_and(&home, newest(), 0, &|step| {
            if step == when {
                drop(other.take());
                assert!(!dir.path().join(LOG).exists(), "{when:?}");
            }
        });
        let found = found.unwrap();
        assert_eq!(found.copy, Some(Ok("before-start/1".into())), "{when:?}");
        let kept = dir.path().join("before-start/1");
        assert!(!kept.join(LOG).exists(), "{when:?}");
        assert_eq!(teams(&kept.join(DATABASE)), 2, "{when:?}: the copy");

        let store = Store::open(home, Arc::new(TestClock::new())).unwrap();
        let count = "SELECT count(*) FROM teams";
        let now: i64 = store
            .read(|conn| Ok(conn.query_row(count, [], |row| row.get(0))?))
            .unwrap();
        assert_eq!(now, 2, "{when:?}: the start");
    }
}

/// If it puts its work into the database between the two copies, they don't belong together:
/// an older log, and a database that is newer. SQLite would find that in order.
#[test]
fn a_copy_is_made_anew_if_another_program_saves_in_between() {
    // How often that one saves, and how often both files are copied then.
    for (saves, copied) in [(0, 1), (1, 2), (TRIES - 1, TRIES), (u32::MAX, TRIES)] {
        let (dir, home) = cut_off();
        let other = Connection::open(dir.path().join(DATABASE)).unwrap();
        let tries = Cell::new(0);
        let found = look_and(&home, newest(), 0, &|step| {
            if step == Step::LogCopied {
                tries.set(tries.get() + 1);
                if tries.get() <= saves {
                    let new = "INSERT INTO settings(key, value) VALUES(?1, 'new')";
                    other.execute(new, [tries.get()]).unwrap();
                    let all_of_it = "PRAGMA wal_checkpoint(FULL)";
                    let held_up = other.query_row(all_of_it, [], |row| row.get::<_, i64>(0));
                    assert_eq!(held_up, Ok(0));
                }
            }
        });
        assert_eq!(tries.get(), copied, "{saves}");
        let copy_of_it = found.unwrap().copy.unwrap();
        let copies = dir.path().join("before-start");
        if saves < TRIES {
            assert_eq!(copy_of_it, Ok("before-start/1".into()));
            // Read by another program, for the same reason as above.
            let now = dir.path().join("now");
            fs::create_dir(&now).unwrap();
            for name in [DATABASE, LOG] {
                copy(&dir.path().join(name), &now.join(name));
                let kept = fs::read(copies.join("1").join(name)).unwrap();
                assert!(kept == fs::read(now.join(name)).unwrap(), "{saves}: {name}");
            }
        } else {
            let why = copy_of_it.unwrap_err();
            assert_eq!(why, "Another program is just saving to the database");
            assert_eq!(fs::read_dir(&copies).unwrap().count(), 0);
        }
    }
}

/// Another program writes the head of the index twice, one after the other. If the two
/// aren't the same, SQLite makes it anew from the log, but only if nobody is just saving.
/// Otherwise it can't say how much is in there, and that is no sign that something is
/// missing.
#[test]
fn an_index_that_somebody_is_just_writing_says_nothing() {
    let (dir, home) = cut_off();
    let other = Connection::open(dir.path().join(DATABASE)).unwrap();
    other
        .execute_batch("BEGIN IMMEDIATE; INSERT INTO settings(key, value) VALUES('one', 'more')")
        .unwrap();
    let left = Left::by_the_last_run(&home).unwrap();
    let conn = beside_others(&home.database().unwrap()).unwrap();
    let is_there = |conn: &Connection| what_there_is_of_it(conn, &left).unwrap();
    assert_eq!(is_there(&conn), LastLog::Whole);
    // By another program, for the same reason as above.
    let index = format!("of={}", dir.path().join(INDEX).display());
    let mut write = Command::new("/bin/dd");
    write.args([
        "if=/dev/zero",
        &index,
        "bs=1",
        "seek=16",
        "count=4",
        "conv=notrunc",
    ]);
    assert!(write.output().unwrap().status.success());
    assert_eq!(is_there(&conn), LastLog::NotCounted);
}

/// Whatever was in the way for a moment. The database is in order, so the start goes on.
#[test]
fn a_start_goes_on_if_the_log_couldnt_be_counted() {
    let (dir, home) = cut_off();
    let log = dir.path().join(LOG);
    let may = |mode| fs::set_permissions(&log, Permissions::from_mode(mode)).unwrap();
    let found = look_and(&home, newest(), 0, &|step| match step {
        Step::Opened => may(0o000),
        Step::Counted => may(0o600),
        _ => {}
    });
    let found = found.unwrap();
    assert_eq!(found.log, LastLog::NotCounted);
    assert_eq!((found.cut_off, found.to_tell), (true, Vec::new()));
    assert_eq!(found.copy, Some(Ok("before-start/1".into())));
}

/// An older loss is still written down, and this start finds another one. Wherever it is
/// stopped after that, the next start knows of both.
#[test]
fn a_second_loss_is_written_down_before_the_copy_is_made() {
    for stops_at in [Step::Counted, Step::LookedThrough, Step::LogCopied] {
        let (dir, home) = cut_off();
        let path = |name: &str| dir.path().join(name);
        // By another program that is stopped hard too, so that the index counts all of it.
        let other = Connection::open(path(DATABASE)).unwrap();
        other
            .query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
            .unwrap();
        copy(&path(INDEX), &path("counted"));
        copy(&path(LOG), &path("whole"));
        drop(other);
        let (first, second) = cut_off();
        copy(&first.path().join(DATABASE), &path(DATABASE));
        drop(second);
        let log = fs::read(path("whole")).unwrap();
        fs::write(path(LOG), &log[..log.len() - 1]).unwrap();
        copy(&path("counted"), &path(INDEX));
        let older = ToTell {
            log: LastLog::Gone,
            copy: Kept::As(7),
            at: 5,
        };
        note(&home, &[older]).unwrap();
        let stopped = catch_unwind(AssertUnwindSafe(|| {
            look_and(&home, newest(), 10, &|step| {
                assert!(step != stops_at, "stopped");
            })
        }));
        assert!(stopped.is_err(), "{stops_at:?}");
        let found = look_and(&home, newest(), 20, &|_| ()).unwrap();
        assert_eq!(found.log, LastLog::Whole, "{stops_at:?}");
        let newer = ToTell {
            log: LastLog::NotWhole,
            copy: Kept::As(1),
            at: 10,
        };
        assert_eq!(found.to_tell, [older, newer], "{stops_at:?}");
    }
}

/// The number goes first, or somebody could find half a copy under it. And an empty folder
/// doesn't say any more who made it, so it would stay for good.
#[test]
fn a_hard_stop_while_an_old_copy_goes_leaves_no_half_of_it() {
    let (dir, home) = cut_off();
    let copies = dir.path().join("before-start");
    for number in 1..=20 {
        let copy = copies.join(number.to_string());
        fs::create_dir_all(&copy).unwrap();
        fs::write(copy.join(DATABASE), "from an earlier start").unwrap();
        note_what_it_holds(&copy, number, &[DATABASE]).unwrap();
    }
    // Nothing in the oldest may be removed. That one stays as it is, number and all.
    let first = copies.join("1");
    fs::set_permissions(&first, Permissions::from_mode(0o500)).unwrap();
    let whole = |number: u64| {
        let copy = copies.join(number.to_string());
        copy.join(DATABASE).exists() && is_only_ours(&copy, number)
    };
    let left = || {
        let left = fs::read_dir(&copies).unwrap();
        let mut left: Vec<_> = left
            .map(|one| one.unwrap().file_name().into_string().unwrap())
            .collect();
        left.sort();
        left
    };
    // Each start makes another one, because what is there has changed.
    let change = |text: &str| {
        let conn = beside_others(&home.database().unwrap()).unwrap();
        let new = "INSERT INTO settings(key, value) VALUES(?1, '')";
        conn.execute(new, [text]).unwrap();
    };
    look_and(&home, newest(), 0, &|_| ()).unwrap();
    assert!((1..=21).all(whole), "{:?}", left());

    fs::set_permissions(&first, Permissions::from_mode(0o700)).unwrap();
    fs::remove_dir_all(&first).unwrap();
    change("one");
    let stopped = catch_unwind(AssertUnwindSafe(|| {
        look_and(&home, newest(), 0, &|step| {
            assert!(step != Step::OldOneHasNoNumber, "stopped");
        })
    }));
    assert!(stopped.is_err());
    assert!((3..=22).all(whole), "{:?}", left());
    assert!(!copies.join("2").exists());
    assert_eq!(left().len(), 20 + 1 + 1, "and the text: {:?}", left());

    change("two");
    look_and(&home, newest(), 0, &|_| ()).unwrap();
    assert!((4..=23).all(whole), "{:?}", left());
    assert_eq!(left().len(), 20 + 1, "and the text: {:?}", left());
}

/// Somebody has locked a file in it, as the Finder can. Which one decides how far taking it away
/// gets, and nobody may find what is left of it under its number.
// Only a Mac lets an ordinary user lock individual files in a writable folder with chflags.
#[cfg(target_os = "macos")]
#[test]
fn a_copy_that_only_goes_in_part_keeps_no_number() {
    let (dir, home) = cut_off();
    let copies = dir.path().join("before-start");
    for number in 1..=22 {
        let copy = copies.join(number.to_string());
        fs::create_dir_all(&copy).unwrap();
        for name in [LOG, DATABASE] {
            fs::write(copy.join(name), "from an earlier start").unwrap();
        }
        note_what_it_holds(&copy, number, &[LOG, DATABASE]).unwrap();
    }
    let flags = |all: &[&str], of: &Path| {
        let mut change = Command::new("/usr/bin/chflags");
        assert!(change.args(all).arg(of).status().unwrap().success());
    };
    // The first is what goes first, so there is nothing missing yet.
    for (number, locked) in [("1", DATABASE), ("2", LOG), ("3", MADE_HERE)] {
        flags(&["uchg"], &copies.join(number).join(locked));
    }
    let numbers = || {
        let found = fs::read_dir(&copies).unwrap();
        let names = found.map(|one| one.unwrap().file_name().into_string().unwrap());
        let (mut numbers, mut without) = (Vec::new(), 0);
        for name in names.filter(|name| name != "READ ME.txt") {
            match name.parse::<u64>() {
                Ok(number) => numbers.push(number),
                Err(_) => without += 1,
            }
        }
        numbers.sort_unstable();
        for number in &numbers {
            let copy = copies.join(number.to_string());
            assert!(is_only_ours(&copy, *number), "{number}");
        }
        (numbers, without)
    };
    look_and(&home, newest(), 0, &|_| ()).unwrap();
    let left = numbers();
    flags(&["-R", "nouchg"], &copies);
    let stay = [1].into_iter().chain(4..=23).collect();
    assert_eq!(left, (stay, 2));

    // The next start that makes one clears what was left.
    let conn = beside_others(&home.database().unwrap()).unwrap();
    let new = "INSERT INTO settings(key, value) VALUES('one', '')";
    conn.execute(new, []).unwrap();
    drop(conn);
    look_and(&home, newest(), 0, &|_| ()).unwrap();
    assert_eq!(numbers(), ((5..=24).collect(), 0));
}

/// Files can't be given every time that they could have.
#[test]
fn a_copy_counts_as_newer_only_if_the_times_leave_no_doubt() {
    let at = |seconds| SystemTime::UNIX_EPOCH + Duration::from_secs(seconds);
    for (made, began, newer) in [
        (20, None, true),
        (20, Some(10), true),
        (20, Some(20), false),
        (20, Some(25), false),
        // The clock was set back since then.
        (40, None, false),
        (40, Some(10), false),
        (40, Some(35), false),
    ] {
        let found = is_newer(at(made), began.map(at), at(30));
        assert_eq!(found, newer, "{made}, {began:?}");
    }
    let created = at(10);
    let modified = at(20);
    assert_eq!(time_made(Ok(created), || Ok(modified)).unwrap(), created);
    let unsupported = std::io::Error::from(std::io::ErrorKind::Unsupported);
    assert_eq!(
        time_made(Err(unsupported), || Ok(modified)).unwrap(),
        modified
    );
    let denied = std::io::Error::from(std::io::ErrorKind::PermissionDenied);
    assert_eq!(
        time_made(Err(denied), || Ok(modified)).unwrap_err().kind(),
        std::io::ErrorKind::PermissionDenied
    );
}

/// Somebody may be writing there at the same moment.
#[test]
fn the_text_never_takes_the_place_of_a_file() {
    let (dir, home) = cut_off();
    let copies = dir.path().join("before-start");
    let text = copies.join("READ ME.txt");
    let found = look_and(&home, newest(), 0, &|step| {
        if step == Step::TextIsMissing {
            fs::write(&text, "mine").unwrap();
        }
    });
    assert_eq!(found.unwrap().no_text, None);
    assert_eq!(fs::read_to_string(&text).unwrap(), "mine");
    assert_eq!(fs::read_dir(&copies).unwrap().count(), 2);
}

/// As on a full disk.
#[test]
fn a_copy_that_fails_halfway_leaves_nothing() {
    let (dir, home) = cut_off();
    let database = dir.path().join(DATABASE);
    let may = |mode| fs::set_permissions(&database, Permissions::from_mode(mode)).unwrap();
    let found = look_and(&home, newest(), 0, &|step| {
        if step == Step::LogCopied {
            let half = fs::read_dir(dir.path().join("before-start")).unwrap();
            let half = half.map(|one| one.unwrap().path()).collect::<Vec<_>>();
            assert_eq!(half.len(), 1);
            assert!(half[0].join(LOG).exists());
            may(0o000);
        }
    });
    may(0o600);
    let found = found.unwrap();
    assert_eq!((found.cut_off, found.log), (true, LastLog::Whole));
    let why = found.copy.unwrap().unwrap_err();
    assert!(why.contains("Permission denied"), "{why}");
    let left = fs::read_dir(dir.path().join("before-start")).unwrap();
    assert_eq!(left.count(), 0);
}
