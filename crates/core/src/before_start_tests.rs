//! What only the inside of `before_start.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::Path;
use std::process::Command;

use rusqlite::Connection;
use tempfile::TempDir;

use super::{Counted, counted};
use crate::testing::{Bench, owner_ctx};

const INDEX: &str = "nonlinear.db-shm";

/// Copies with another program. If this one opened a file of the database and closed
/// it again, it would let go of the locks that its own connections have there.
fn copy(from: &Path, to: &Path) {
    let mut copy = Command::new("/bin/cp");
    assert!(copy.arg("-R").args([from, to]).status().unwrap().success());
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
    let mut other = Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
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
    for name in ["nonlinear.db", "nonlinear.db-wal"] {
        copy(&b.dir.path().join(name), &left.join(name));
    }
    let first = Connection::open(left.join("nonlinear.db")).unwrap();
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
