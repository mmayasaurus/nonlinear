//! What only the inside of `backup_needs.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use super::{from_index, from_table, hashes, named_by};
use crate::files::FILE_TABLES;
use crate::store::newest_version;
use crate::testing::Bench;

/// A copy is asked for its names twice, and the two answers only say something if they come
/// from two places. SQLite decides by itself how it answers, so this looks at how.
#[test]
fn the_table_and_its_index_are_really_asked_apart() {
    let b = Bench::new();
    let plan = |sql: &str| -> String {
        b.store
            .read(|conn| {
                let mut plan = conn.prepare(&format!("EXPLAIN QUERY PLAN {sql}"))?;
                let steps = plan.query_map([], |row| row.get::<_, String>(3))?;
                Ok(steps.collect::<Result<Vec<_>, _>>()?.join("; "))
            })
            .unwrap()
    };
    for &source in FILE_TABLES {
        let (name, by_sha) = source.names();
        let table = plan(&from_table(source));
        assert!(table.starts_with(&format!("SCAN {name}")), "{table}");
        assert!(!table.contains("INDEX"), "{table}");
        let index = plan(&from_index(source));
        assert_eq!(index, format!("SCAN {name} USING COVERING INDEX {by_sha}"));
    }
}

/// Nobody knows here where a database of a version to come names its files.
#[test]
fn a_version_that_nobody_wrote_down_names_nothing_that_can_be_believed() {
    let b = Bench::new();
    let named = |version| b.store.read(|conn| Ok(named_by(conn, version)?)).unwrap();
    assert_eq!(named(1), Some(Vec::new()));
    assert_eq!(named(newest_version() + 1), None);
    assert_eq!(named(0), None);
}

#[test]
fn a_name_that_is_no_hash_spoils_all_of_them() {
    let hash = "0123456789abcdef".repeat(4);
    let both = hashes([hash.clone(), String::new(), hash.clone()]).unwrap();
    assert_eq!(both.len(), 1);
    assert_eq!(hashes([hash.clone(), hash.to_uppercase()]), None);
    assert_eq!(hashes([hash, "notes.txt".into()]), None);
}

/// Whoever adds a version of the database has to say where a database of it names its files.
/// Until then every backup of that version is a doubt, nothing goes any more, and the owner
/// is told that a backup can't be read. This fails as soon as the version is there.
#[test]
fn every_version_that_a_backup_can_have_is_written_down() {
    let b = Bench::new();
    for version in 1..=newest_version() {
        let named = b.store.read(|conn| Ok(named_by(conn, version)?));
        // A database of the newest version has what every arm asks for only if the arms of
        // older versions still fit it. If one doesn't, give that arm a database of its own.
        assert!(
            named.is_ok_and(|named| named.is_some()),
            "version {version}"
        );
    }
}

#[test]
fn every_column_that_can_name_a_file_is_known() {
    let b = Bench::new();
    let columns = b
        .store
        .read(|conn| {
            let mut sql = conn.prepare(
                "SELECT t.name || '.' || c.name FROM sqlite_schema t, pragma_table_info(t.name) c
                 WHERE t.type = 'table' AND (c.name LIKE '%sha%' OR c.name LIKE '%hash%'
                 OR c.name LIKE '%digest%' OR c.name LIKE '%file%' OR c.name LIKE '%blob%'
                 OR c.name LIKE '%checksum%') ORDER BY 1",
            )?;
            Ok(sql
                .query_map([], |row| row.get::<_, String>(0))?
                .collect::<Result<Vec<_>, _>>()?)
        })
        .unwrap();
    for column in columns {
        match column.as_str() {
            "crew_keys.hash" | "requests.input_hash" => (),
            // An upload alone, and who sent it, is kept only in the live folder.
            "sent_files.sha" | "file_senders.sha" => (),
            // The list itself is in the database and in states/, never in files/.
            "file_states.list_sha" => (),
            // A path in the work folder and how it changed. No attachment.
            "chat_turn_files.file" => (),
            // These identify a version of a source record, not a file.
            "imported_ids.hash" | "import_waiting.relation_hash" => (),
            // Page versions point to Markdown stored in the database itself.
            "page_texts.sha" | "page_versions.sha" => (),
            // Where a reading of usage left off in another program's file.
            "token_files.file" => (),
            // One of the owner's own models. It is theirs, outside of the data folder.
            "mac_models.file" => (),
            // Paths in GitHub repositories and names to ignore for overlaps.
            // Neither names an attachment in the data folder.
            "repos.lock_files" | "pull_requests.changed_files" => (),
            _ => assert!(
                column.strip_suffix(".sha").is_some_and(|table| FILE_TABLES
                    .iter()
                    .any(|source| source.names().0 == table)),
                "{column}"
            ),
        }
    }
}

#[test]
fn a_stopped_list_does_not_open_the_backup_folder() {
    let disk = tempfile::TempDir::new().unwrap();
    let stopped = super::Meddle {
        keep_going: &|| false,
        ..super::Meddle::NOT
    };
    assert_eq!(
        super::backups_in(
            super::BackupFolder::Second,
            &disk.path().join("gone"),
            &stopped
        ),
        Ok(None)
    );
}

#[test]
fn stopping_at_a_snapshot_skips_its_contents() {
    let disk = tempfile::TempDir::new().unwrap();
    let copy = disk.path().join("copy");
    std::fs::create_dir(&copy).unwrap();
    std::fs::write(copy.join(".DS_Store"), "").unwrap();
    for allowed in [0, 1] {
        let left = std::cell::Cell::new(usize::MAX);
        let meddle = super::Meddle {
            keep_going: &|| left.replace(left.get().saturating_sub(1)) > 0,
            only_by_name: &|_| {
                left.set(allowed);
                false
            },
            ..super::Meddle::NOT
        };
        let listed = super::backups_in(super::BackupFolder::Second, disk.path(), &meddle);
        assert_eq!(left.get(), 0);
        assert_eq!(listed, Ok(None));
    }
}

#[test]
fn a_pause_at_the_database_stops_before_reading_it() {
    let b = Bench::quick();
    let first = b.store.backup_of_now().unwrap();
    let db = first.snapshot.dir.join(super::DATABASE);
    let paused = std::cell::Cell::new(false);
    let meddle = super::Meddle {
        keep_going: &|| !paused.get(),
        only_by_name: &|path| {
            paused.set(path == db);
            false
        },
        before: &|_, step| assert_ne!(step, crate::LetGoStep::CopyRead),
        ..super::Meddle::NOT
    };
    let needed = b.store.needed_in(
        super::BackupFolder::First,
        &b.store.backups(),
        &super::Known::default(),
        &meddle,
    );
    assert!(paused.get());
    assert_eq!(needed, Ok(None));
}
