//! A request that has attached a file takes the note about it away in a change of its own. In
//! between, the file can have gone for good and come again.

use std::time::{Duration, SystemTime};

use rusqlite::Connection;

use super::{is_attached, is_named, is_named_from_now, set_time};
use crate::files::{FILE_TABLES, kept_at, written_at};
use crate::testing::{Bench, owner_ctx};

#[test]
fn a_note_stays_until_the_file_is_attached() {
    let b = Bench::quick();
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"A file"[..]).unwrap();
    let notes = || -> Result<i64, crate::CoreError> {
        let sql = "SELECT count(*) FROM sent_files";
        b.store.read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?))
    };
    b.store.without_history(|tx| is_attached(tx, &sha)).unwrap();
    assert_eq!(notes().unwrap(), 1);
    let id = b.issue("An issue");
    b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    assert_eq!(notes().unwrap(), 0);
}

#[test]
fn a_file_named_in_any_one_table_counts_as_attached() -> rusqlite::Result<()> {
    let conn = Connection::open_in_memory()?;
    for source in FILE_TABLES {
        let (table, _) = source.names();
        conn.execute(&format!("CREATE TABLE {table}(sha TEXT)"), [])?;
        conn.execute(&format!("INSERT INTO {table} VALUES (?1)"), [table])?;
    }
    let named = |sha: &str| is_named(&conn, sha);
    assert!(!named("unattached")?);
    for source in FILE_TABLES {
        let (table, _) = source.names();
        assert!(named(table)?, "{table}");
        // A second list would still pass today, until somebody added a table.
        assert!(
            !include_str!("sent.rs").contains(table),
            "{table} is listed twice"
        );
    }
    Ok(())
}

/// When the kept file was written, and what its note says about that.
fn times(b: &Bench, sha: &str) -> (Option<i64>, Option<i64>) {
    let sql = "SELECT max(written) FROM sent_files WHERE sha = ?1";
    let noted = b.store.read(|c| Ok(c.query_row(sql, [sha], |r| r.get(0))?));
    (written_at(b.dir.path(), sha), noted.unwrap())
}

/// A file is another one from the moment that something names it. It stays that one, however
/// many more do. And if nothing comes of the change, it is the one that was sent.
#[test]
fn a_file_gets_another_time_only_when_something_begins_to_name_it() {
    let b = Bench::quick();
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"A file"[..]).unwrap();
    let sent = times(&b, &sha);
    assert!(sent.0.is_some() && sent.0 == sent.1, "{sent:?}");
    let attach = |id: &str| b.store.attach(&owner_ctx(), id, "a.txt", &sha);
    // It gets as far as the file, and is refused then.
    let refused = b
        .store
        .write_naming(&owner_ctx(), "try", &(), &[&sha], |tx| {
            is_named_from_now(tx, b.dir.path(), &sha)?;
            assert!(written_at(b.dir.path(), &sha) > sent.0);
            Err::<(), _>(crate::CoreError::Invalid("No.".into()))
        });
    refused.unwrap_err();
    assert_eq!(times(&b, &sha), sent);

    let ids = [b.issue("One"), b.issue("Two")];
    attach(&ids[0]).unwrap();
    let (attached, noted) = times(&b, &sha);
    assert!(attached > sent.0);
    assert_eq!(noted, None);
    attach(&ids[1]).unwrap();
    attach(&ids[1]).unwrap();
    assert_eq!(times(&b, &sha), (attached, None));
}

/// Whoever sends a file that is there already puts a new copy in its place. That one is later
/// than the one before, also if the clock went back meanwhile or the disk keeps only every
/// other second. An older database can have a note about any time that the file had until now.
/// If such a note fitted a file that is attached, that database would take it away.
#[test]
fn a_file_that_is_sent_again_is_later_than_before() {
    let b = Bench::quick();
    let send = || b.store.save_blob(&owner_ctx(), &b"A file"[..]).unwrap().0;
    let sha = send();
    let id = b.issue("One");
    for attached in [false, true] {
        if attached {
            b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
        }
        // It was sent or attached while the clock was an hour ahead.
        let ahead = SystemTime::now() + Duration::from_secs(3600);
        set_time(&kept_at(b.dir.path(), &sha).unwrap(), ahead).unwrap();
        let before = written_at(b.dir.path(), &sha);
        let note = "UPDATE sent_files SET written = ?1";
        b.store
            .without_history(|tx| Ok(tx.conn.execute(note, [before])?))
            .unwrap();
        send();
        let (now, noted) = times(&b, &sha);
        assert!(now > before, "attached: {attached}, {now:?}, {before:?}");
        assert_eq!(noted, now, "attached: {attached}");
    }
}
