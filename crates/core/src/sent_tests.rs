//! A request that has attached a file takes the note about it away in a change of its own. In
//! between, the file can have gone for good and come again.

use super::is_attached;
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
