//! A request that has attached a file takes the note about it away in a change of its own. In
//! between, the file can have gone for good and come again.

use rusqlite::Connection;

use super::{is_attached, is_named};
use crate::files::FILE_TABLES;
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
    let sql = format!("SELECT {}", is_named());
    let named = |sha: &str| conn.query_row(&sql, [sha], |row| row.get::<_, bool>(0));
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
