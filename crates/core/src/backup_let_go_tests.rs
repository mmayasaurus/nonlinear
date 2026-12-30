//! What only the inside of the crate can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::os::unix::fs::symlink;

use tempfile::TempDir;

use super::{ASIDE_FOR, Meddle, Moved, move_to};
use crate::Ms;
use crate::backup_keep::all_gone_by;
use crate::backup_needs::hash_named;
use crate::testing::Bench;

const HOUR: Ms = 60 * 60_000;

#[test]
fn a_folder_only_in_the_cloud_can_hide_files_set_aside() {
    let aside = TempDir::new().unwrap();
    let part = aside.path().join("files/aa");
    fs::create_dir_all(&part).unwrap();
    fs::write(aside.path().join("files/.DS_Store"), b"other").unwrap();
    let cloud = Meddle {
        only_by_name: &|path| path == part,
        ..Meddle::NOT
    };
    assert!(
        super::listed(aside.path(), &cloud, true)
            .unwrap()
            .skipped_part
    );
    assert!(
        !super::listed(aside.path(), &Meddle::NOT, true)
            .unwrap()
            .skipped_part
    );
}

/// The owner is told a day until when the backups still have what is removed for good today.
/// A file is set aside for a day after its last backup went, and the backup of the hour after
/// that takes it away. So that day can't be the one on which the last backup goes.
#[test]
fn the_trash_counts_the_day_for_which_a_file_is_set_aside() {
    let b = Bench::quick();
    let made = b.store.back_up().unwrap();
    let last = all_gone_by(&[made.at], b.store.now()).unwrap();
    let until = b.store.trashed().unwrap().in_backups_until.unwrap();
    assert_eq!(until, last + ASIDE_FOR + HOUR);
    assert_eq!(ASIDE_FOR, 24 * HOUR);
}

#[test]
fn a_hash_is_only_what_is_written_the_one_way() {
    let hash = "0123456789abcdef".repeat(4);
    assert!(hash_named(&hash).is_some());
    assert_eq!(hash_named(&hash).unwrap()[..2], [0x01, 0x23]);
    for other in [
        hash.to_uppercase(),
        hash[1..].to_owned(),
        format!("{hash}0"),
        format!("{}g", &hash[1..]),
        format!(" {}", &hash[1..]),
        format!("{}\u{e9}", &hash[2..]),
        String::new(),
    ] {
        assert_eq!(hash_named(&other), None, "{other:?}");
    }
}

/// On a disk that can't move a file and refuse to write over another in one step, a look
/// comes first. Whatever has the name stays as it is: a file, a folder, a link that leads
/// nowhere.
#[test]
fn where_the_disk_cant_promise_it_a_look_comes_before_the_move() {
    let other_disk = Meddle {
        as_on_another_disk: true,
        ..Meddle::NOT
    };
    for meddle in [&Meddle::NOT, &other_disk] {
        let dir = TempDir::new().unwrap();
        let (from, to) = (dir.path().join("from"), dir.path().join("to"));
        fs::write(&from, "what moves").unwrap();
        assert!(matches!(move_to(&from, &to, meddle, &|| true), Moved::Done));
        assert_eq!(fs::read(&to).unwrap(), b"what moves");
        assert!(!from.exists());

        fs::write(&from, "another").unwrap();
        assert!(matches!(
            move_to(&from, &to, meddle, &|| true),
            Moved::Taken
        ));
        assert_eq!(fs::read(&to).unwrap(), b"what moves");
        assert_eq!(fs::read(&from).unwrap(), b"another");

        let nowhere = dir.path().join("a link");
        symlink(dir.path().join("nothing"), &nowhere).unwrap();
        assert!(matches!(
            move_to(&from, &nowhere, meddle, &|| true),
            Moved::Taken
        ));
        assert!(nowhere.is_symlink());
        let folder = dir.path().join("a folder");
        fs::create_dir(&folder).unwrap();
        assert!(matches!(
            move_to(&from, &folder, meddle, &|| true),
            Moved::Taken
        ));
        assert_eq!(fs::read(&from).unwrap(), b"another");

        assert!(matches!(
            move_to(
                &dir.path().join("not there"),
                &dir.path().join("new"),
                meddle,
                &|| true
            ),
            Moved::Failed
        ));
    }
}

#[test]
fn a_folder_that_disappears_during_sync_is_not_a_failed_file() {
    let top = TempDir::new().unwrap();
    let here = std::cell::Cell::new(true);
    let round = super::Round {
        top: top.path(),
        aside: top.path().join(super::ASIDE),
        now: 0,
        needed: Default::default(),
        known: &super::Known::default(),
        meddle: &Meddle::NOT,
        in_place: &|| here.replace(false),
        touched: [top.path().join("gone")].into(),
        out: super::LetGo::of(super::BackupFolder::Second),
    };
    let out = round.finish();
    assert_eq!(out.nothing_because, Some(super::Doubt::Moved));
    assert_eq!(out.failed, 0);
}
