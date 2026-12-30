//! What a backup lets go, it lets go with its files: the content of an attached file leaves a
//! backup folder once no copy of the database needs it any more, and never before.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeSet;
use std::fs::{self, File, Permissions};
use std::io::Write;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use common::bin::{attach, empty, open, these, trash};
use nonlinear_core::testing::{
    Bench, FILE_DRAFT, chat_with_file, draft_with_file, owner_ctx, put_draft_away, shown,
};
use nonlinear_core::{
    BackupFolder, CopyOf, Doubt, LetGo, LetGoStep, Meddle, Ms, Snapshot, TrashKind, restore_into,
};
use proptest::prelude::*;
use rusqlite::Connection;
use serde_json::json;
use sha2::{Digest, Sha256};
use tempfile::TempDir;

const MINUTE: Ms = 60_000;
const HOUR: Ms = 60 * MINUTE;
const DAY: Ms = 24 * HOUR;

// ---- Looking ----

fn backups(b: &Bench) -> PathBuf {
    b.dir.path().join("backups")
}

fn hash(content: &[u8]) -> String {
    let hash = Sha256::digest(content);
    hash.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Where a backup folder keeps the content with this hash.
fn kept(top: &Path, sha: &str) -> PathBuf {
    top.join("files").join(&sha[..2]).join(sha)
}

/// Where it is while it is set aside.
fn aside(top: &Path, sha: &str) -> PathBuf {
    kept(&top.join("set-aside"), sha)
}

/// Where the content with this hash is in a backup folder.
fn place(top: &Path, sha: &str) -> &'static str {
    let there = |path: PathBuf| fs::symlink_metadata(path).is_ok();
    match (there(kept(top, sha)), there(aside(top, sha))) {
        (true, false) => "kept",
        (false, true) => "aside",
        (true, true) => "both",
        (false, false) => "gone",
    }
}

/// Every path under a folder with what is in each file, so that two looks can be compared.
fn all_in(dir: &Path) -> Vec<(PathBuf, Option<Vec<u8>>)> {
    let mut found = Vec::new();
    let mut left = vec![dir.to_owned()];
    while let Some(next) = left.pop() {
        for entry in fs::read_dir(&next).unwrap() {
            let entry = entry.unwrap();
            if entry.file_type().unwrap().is_dir() {
                left.push(entry.path());
                found.push((entry.path(), None));
            } else {
                found.push((entry.path(), fs::read(entry.path()).ok()));
            }
        }
    }
    found.sort();
    found
}

/// What the last look at the files of this folder's backups came to.
fn went(all: &[LetGo], folder: BackupFolder) -> LetGo {
    let of_it: Vec<&LetGo> = all.iter().filter(|one| one.folder == folder).collect();
    assert_eq!(of_it.len(), 1, "{all:?}");
    of_it[0].clone()
}

fn doubt(all: &[LetGo], folder: BackupFolder) -> Option<Doubt> {
    went(all, folder).nothing_because
}

// ---- Doing ----

/// Attaches a file with this content to a new issue. Gives back the file's number and the hash
/// of what is in it.
fn attached(b: &Bench, content: &[u8]) -> (i64, String) {
    let issue = b.issue("With a file");
    let file = attach(b, &owner_ctx(), &issue, "notes.txt", content);
    (file, hash(content))
}

fn removed_for_good(b: &Bench, file: i64) {
    trash(b, TrashKind::File, file);
    empty(b, &[(TrashKind::File, &file)]);
}

fn back_up(b: &Bench) -> Snapshot {
    let made = b.store.back_up().unwrap();
    // Each test asks for what it wants to know.
    b.store.take_let_go();
    made
}

/// Backs up, and gives back what came of the files.
fn back_up_and_look(b: &Bench) -> Vec<LetGo> {
    b.store.take_let_go();
    b.store.back_up().unwrap();
    b.store.take_let_go()
}

/// A file that only the first backup needs: it is attached and backed up, then removed for good
/// and backed up again within the hour. So the first backup is the one that goes, two days on.
/// Gives back the hash and the first backup.
fn only_the_first_backup_needs(b: &Bench, content: &[u8]) -> (String, Snapshot) {
    let (file, sha) = attached(b, content);
    let first = back_up(b);
    b.clock.advance(MINUTE);
    removed_for_good(b, file);
    back_up(b);
    assert!(!kept(b.dir.path(), &sha).exists(), "the emptying took it");
    assert_eq!(place(&backups(b), &sha), "kept");
    (sha, first)
}

#[test]
fn a_chat_alone_can_need_a_file_in_the_backup_folder() {
    let b = Bench::quick();
    let content = b"only the open database names this";
    let (_, sha) = chat_with_file(&b.store, content);
    let top = backups(&b);
    plant(&kept(&top, &sha), content);
    assert_eq!(doubt(&b.store.let_go_now(), BackupFolder::First), None);
    assert_eq!(place(&top, &sha), "kept");
}

fn only_a_chat_in_the_first_backup(b: &Bench, content: &[u8]) -> (String, Snapshot) {
    let (chat, sha) = chat_with_file(&b.store, content);
    trash(b, TrashKind::Chat, chat);
    let first = back_up(b);
    let trash = b.store.trashed().unwrap();
    assert!(trash.in_backups_until.is_some());
    assert!(trash.files_may_stay_longer.is_empty(), "{trash:?}");
    b.clock.advance(MINUTE);
    empty(b, &[(TrashKind::Chat, &chat)]);
    back_up(b);
    assert!(!kept(b.dir.path(), &sha).exists());
    (sha, first)
}

#[test]
fn a_chat_in_the_trash_keeps_its_file_until_its_last_backup_goes() {
    let b = Bench::quick();
    let (sha, first) = only_a_chat_in_the_first_backup(&b, b"only a chat");
    let top = backups(&b);
    assert_eq!(place(&top, &sha), "kept");
    can_be_put_back_whole(&first.dir);
    the_first_backup_goes(&b, &first);
    assert_eq!(place(&top, &sha), "aside");
    b.clock.advance(DAY);
    back_up(&b);
    assert_eq!(place(&top, &sha), "gone");
}

#[test]
fn a_draft_alone_can_need_a_file_in_the_backup_folder() {
    let b = Bench::new();
    let content = b"only a draft of the open database names this";
    let sha = draft_with_file(&b.store, content);
    let top = backups(&b);
    plant(&kept(&top, &sha), content);
    assert_eq!(doubt(&b.store.let_go_now(), BackupFolder::First), None);
    assert_eq!(place(&top, &sha), "kept");
    // Once nobody writes at it any more, no copy of the database needs it.
    put_draft_away(&b.store);
    b.store.let_go_now();
    assert_eq!(place(&top, &sha), "aside");
}

/// Somebody puts a file on a new issue, and throws that away before it is filed.
fn only_a_draft_in_the_first_backup(b: &Bench, content: &[u8]) -> (String, Snapshot) {
    let sha = draft_with_file(&b.store, content);
    let first = back_up(b);
    b.clock.advance(MINUTE);
    put_draft_away(&b.store);
    back_up(b);
    (sha, first)
}

#[test]
fn a_file_in_a_draft_stays_until_the_last_backup_with_that_draft_goes() {
    let b = Bench::new();
    let (sha, first) = only_a_draft_in_the_first_backup(&b, b"only a draft");
    let top = backups(&b);
    assert_eq!(place(&top, &sha), "kept");
    can_be_put_back_whole(&first.dir);
    the_first_backup_goes(&b, &first);
    assert_eq!(place(&top, &sha), "aside");
    b.clock.advance(DAY);
    back_up(&b);
    assert_eq!(place(&top, &sha), "gone");
}

/// A draft can say anything. A checksum in capital letters that somebody has pasted is no reason
/// to doubt the whole copy, or nothing would ever go any more.
#[test]
fn what_somebody_pastes_into_a_draft_is_no_doubt() {
    let b = Bench::new();
    let content = b"named in capital letters";
    let text = format!(
        "It should be {}, not {}.",
        hash(content).to_uppercase(),
        "AB".repeat(40)
    );
    let draft = json!({ "from": "", "text": text });
    let key = "draft.TST-1.comment";
    b.store
        .set_draft(&owner_ctx(), key, None, draft, None)
        .unwrap();
    let top = backups(&b);
    plant(&kept(&top, &hash(content)), content);
    let nobodys = b"nobody names this";
    plant(&kept(&top, &hash(nobodys)), nobodys);
    let all = back_up_and_look(&b);
    assert_eq!(doubt(&all, BackupFolder::First), None);
    assert_eq!(place(&top, &hash(content)), "kept");
    assert_eq!(place(&top, &hash(nobodys)), "aside");
}

#[test]
fn cleanup_can_stop_between_files_and_continue_at_the_next_backup() {
    let b = Bench::quick();
    let top = backups(&b);
    let files = [b"one", b"two"].map(|content| {
        let sha = hash(content);
        plant(&kept(&top, &sha), content);
        sha
    });
    let count = |where_now| {
        files
            .iter()
            .filter(|sha| place(&top, sha) == where_now)
            .count()
    };
    b.store
        .back_up_with_cleanup(|| count("aside") == 0)
        .unwrap();
    assert_eq!(count("aside"), 1);
    assert_eq!(count("kept"), 1);
    back_up(&b);
    b.clock.advance(DAY);
    b.store.back_up_with_cleanup(|| count("gone") == 0).unwrap();
    assert_eq!(count("gone"), 1);
    assert_eq!(count("aside"), 1);
    back_up(&b);
    assert_eq!(count("gone"), 2);
}

#[test]
fn a_pause_while_reading_copies_never_uses_a_short_list_of_files() {
    let b = Bench::quick();
    let (sha, _) = only_the_first_backup_needs(&b, b"a file of the first backup");
    let top = backups(&b);
    let other = hash(b"a spare");
    plant(&kept(&top, &other), b"a spare");
    // Ask for fresh reads, even though the backups were just made.
    for folder in backups_in(&top) {
        set_time(&folder.join("nonlinear.db"), DAY);
    }
    let reads = std::cell::Cell::new(0);
    let before = |_, step| {
        if step == LetGoStep::CopyRead {
            reads.set(reads.get() + 1);
        }
    };
    b.store.let_go_with(&Meddle {
        keep_going: &|| reads.get() == 0,
        before: &before,
        ..Meddle::NOT
    });
    assert_eq!(reads.get(), 1);
    assert_eq!(place(&top, &sha), "kept");
    assert_eq!(place(&top, &other), "kept");
    back_up(&b);
    assert_eq!(place(&top, &sha), "kept");
    assert_eq!(place(&top, &other), "aside");
}

#[test]
fn stopping_while_listing_files_keeps_the_last_warning() {
    let b = Bench::quick();
    let top = backups(&b);
    plant(&kept(&top, &hash(b"unchanged")), b"changed");
    back_up(&b);
    let warning = b.store.files_may_stay_longer();
    assert!(!warning.is_empty());
    let listed = std::cell::Cell::new(0);
    let look = |path: &Path| {
        if is_at(path, &top.join("files")) {
            listed.set(listed.get() + 1);
        }
        false
    };
    b.store
        .back_up_meddled(&Meddle {
            only_by_name: &look,
            keep_going: &|| listed.get() < 2,
            ..Meddle::NOT
        })
        .unwrap();
    assert_eq!(listed.get(), 2);
    assert_eq!(b.store.files_may_stay_longer(), warning);
}

/// One more file that only a backup of that first hour needs.
fn one_more_that_goes_with_it(b: &Bench, content: &[u8]) -> String {
    let (file, sha) = attached(b, content);
    b.clock.advance(MINUTE);
    back_up(b);
    removed_for_good(b, file);
    b.clock.advance(MINUTE);
    back_up(b);
    sha
}

/// Whether two paths are the same place, whichever way they are written.
fn is_at(path: &Path, place: &Path) -> bool {
    fs::canonicalize(path).ok() == fs::canonicalize(place).ok()
}

/// With a backup in between. If there were none for longer than a day, what was before that
/// would stay: the clock could be the one that is wrong.
fn two_days_go_by(b: &Bench) {
    b.clock.advance(DAY);
    back_up(b);
    b.clock.advance(DAY);
}

/// Two days on, the next backup lets the first one go.
fn the_first_backup_goes(b: &Bench, first: &Snapshot) -> Vec<LetGo> {
    two_days_go_by(b);
    let went = back_up_and_look(b);
    assert!(!first.dir.exists(), "the first backup is still there");
    went
}

/// A second folder for the backups of this bench.
fn second_folder(b: &Bench) -> (TempDir, PathBuf) {
    let place = TempDir::new().unwrap();
    b.store
        .set_second_backup_folder(&owner_ctx(), Some(place.path()), None)
        .unwrap();
    let own = fs::read_dir(place.path()).unwrap().next().unwrap().unwrap();
    (place, own.path())
}

/// Sets when a file was last changed, as the store's clock counts.
fn set_time(path: &Path, at: Ms) {
    let at = SystemTime::UNIX_EPOCH + Duration::from_millis(u64::try_from(at).unwrap());
    let file = File::options().write(true).open(path).unwrap();
    file.set_modified(at).unwrap();
}

/// Puts a file with this content where a backup folder would keep one with this hash.
fn plant(place: &Path, content: &[u8]) {
    fs::create_dir_all(place.parent().unwrap()).unwrap();
    fs::write(place, content).unwrap();
}

/// The hashes that a database names.
fn named_in(db: &Path) -> BTreeSet<String> {
    let conn = Connection::open(db).unwrap();
    let mut all = conn
        .prepare(
            "SELECT sha FROM attachment_versions WHERE sha <> ''
                  UNION SELECT sha FROM chat_files
                  UNION SELECT substr(value, instr(value, 'file ') + 5, 64) FROM prefs
                      WHERE +key = ?1",
        )
        .unwrap();
    all.query_map([FILE_DRAFT], |row| row.get(0))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

/// Puts a backup back into a new folder, and looks whether every file that it names came with
/// it, whole.
fn can_be_put_back_whole(snapshot: &Path) {
    let into = TempDir::new().unwrap();
    let new = into.path().join("put back");
    let restored = restore_into(snapshot, &new).unwrap();
    assert_eq!(restored.missing, Vec::<String>::new(), "{snapshot:?}");
    for sha in named_in(&new.join("nonlinear.db")) {
        let content = fs::read(kept(&new, &sha));
        let content = content.unwrap_or_else(|_| panic!("{sha} of {snapshot:?} is gone"));
        assert_eq!(hash(&content), sha);
    }
}

/// The folder of every backup in a backup folder.
fn backups_in(top: &Path) -> Vec<PathBuf> {
    let entries = fs::read_dir(top).into_iter().flatten().flatten();
    let folders = entries.map(|entry| entry.path());
    folders
        .filter(|folder| folder.join("nonlinear.db").is_file())
        .collect()
}

// ---- What goes, and when ----

#[test]
fn what_no_backup_needs_is_set_aside_and_goes_a_day_later() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"only the first backup has this");
    let top = backups(&b);

    // As long as the first backup is there, it stays.
    b.clock.advance(DAY);
    let nothing = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!((nothing.set_aside, nothing.gone), (0, 0));
    assert_eq!(place(&top, &sha), "kept");

    b.clock.advance(-DAY);
    let moved = went(&the_first_backup_goes(&b, &first), BackupFolder::First);
    assert_eq!(moved.nothing_because, None);
    assert_eq!((moved.set_aside, moved.gone), (1, 0));
    assert_eq!(place(&top, &sha), "aside");
    assert_eq!(
        hash(&fs::read(aside(&top, &sha)).unwrap()),
        sha,
        "it is whole there"
    );

    // Not within the day.
    b.clock.advance(DAY - MINUTE);
    let waits = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!((waits.gone, waits.waiting), (0, 1));
    assert_eq!(place(&top, &sha), "aside");

    b.clock.advance(MINUTE);
    let gone = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!((gone.gone, gone.waiting, gone.set_aside), (1, 0, 0));
    assert_eq!(place(&top, &sha), "gone");
    // And what the other backups need is all there.
    for snapshot in backups_in(&top) {
        can_be_put_back_whole(&snapshot);
    }
}

#[test]
fn what_another_backup_or_the_trash_still_needs_stays() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"the first backup has this");
    // A file that every backup has, and one that is only in the trash.
    let (_, stays) = attached(&b, b"everybody needs this");
    let (binned, in_trash) = attached(&b, b"this is in the trash");
    trash(&b, TrashKind::File, binned);
    back_up(&b);
    the_first_backup_goes(&b, &first);
    b.clock.advance(DAY);
    back_up(&b);
    let top = backups(&b);
    assert_eq!(place(&top, &sha), "gone");
    assert_eq!(place(&top, &stays), "kept");
    assert_eq!(place(&top, &in_trash), "kept");
}

#[test]
fn each_backup_folder_goes_by_its_own_backups() {
    let b = Bench::quick();
    let (_keep, second) = second_folder(&b);
    let (sha, first) = only_the_first_backup_needs(&b, b"in both folders");
    assert_eq!(place(&second, &sha), "kept");
    // Somebody keeps the first backup in the second folder, under a name of their own.
    let theirs = second.join("kept by hand");
    fs::create_dir(&theirs).unwrap();
    let name = first.dir.file_name().unwrap();
    fs::copy(
        second.join(name).join("nonlinear.db"),
        theirs.join("nonlinear.db"),
    )
    .unwrap();

    let all = the_first_backup_goes(&b, &first);
    assert_eq!(went(&all, BackupFolder::First).set_aside, 1);
    assert_eq!(went(&all, BackupFolder::Second).set_aside, 0);
    assert_eq!(doubt(&all, BackupFolder::Second), None);
    assert_eq!(place(&backups(&b), &sha), "aside");
    assert_eq!(place(&second, &sha), "kept");
    can_be_put_back_whole(&theirs);

    // Once that one is gone too, it goes there as well.
    fs::remove_file(theirs.join("nonlinear.db")).unwrap();
    fs::remove_dir(&theirs).unwrap();
    b.clock.advance(DAY);
    let all = back_up_and_look(&b);
    assert_eq!(went(&all, BackupFolder::First).gone, 1);
    assert_eq!(went(&all, BackupFolder::Second).set_aside, 1);
    b.clock.advance(DAY);
    back_up(&b);
    assert_eq!(place(&backups(&b), &sha), "gone");
    assert_eq!(place(&second, &sha), "gone");
}

#[test]
fn writing_the_steps_in_the_second_folder_never_clears_a_backup() {
    let b = Bench::quick();
    let (_keep, second) = second_folder(&b);
    let (sha, first) = only_the_first_backup_needs(&b, b"kept by hand");
    // Only the text, never a folder, can be left unfinished under such a name here.
    let theirs = second.join(".nonlinear-unfinished-0123456789abcdefghijklmnopqrstuv");
    fs::rename(second.join(first.dir.file_name().unwrap()), &theirs).unwrap();
    fs::remove_file(second.join("READ ME.txt")).unwrap();
    let left = second.join(".nonlinear-unfinished-vutsrqponmlkjihgfedcba9876543210");
    fs::write(&left, b"unfinished steps").unwrap();

    let all = the_first_backup_goes(&b, &first);
    assert!(theirs.join("nonlinear.db").is_file());
    assert!(!left.exists());
    assert!(second.join("READ ME.txt").is_file());
    assert_eq!(doubt(&all, BackupFolder::Second), None);
    assert_eq!(place(&second, &sha), "kept");
    can_be_put_back_whole(&theirs);
}

#[test]
fn what_only_the_database_itself_needs_stays() {
    let b = Bench::quick();
    let content = b"attached again since the last backup";
    let (sha, first) = only_the_first_backup_needs(&b, content);
    the_first_backup_goes_without_a_look(&b, &first);
    // No backup has it yet.
    attached(&b, content);
    let all = b.store.let_go_now();
    assert_eq!(went(&all, BackupFolder::First).set_aside, 0, "{all:?}");
    assert_eq!(place(&backups(&b), &sha), "kept");
}

// ---- Whoever else needs it ----

/// A database that needs the file with this content, as a backup made it.
fn database_that_needs(first: &Snapshot) -> Vec<u8> {
    fs::read(first.dir.join("nonlinear.db")).unwrap()
}

#[test]
fn copies_of_the_database_from_before_an_upgrade_or_a_start_need_their_files() {
    for name in [
        "before-upgrade-1.db",
        "before-upgrade-1-2.db",
        "before-start/7/nonlinear.db",
        "before-start/.nonlinear-unfinished-abc/nonlinear.db",
    ] {
        let b = Bench::quick();
        let (sha, first) = only_the_first_backup_needs(&b, b"an older database has this");
        let copy = b.dir.path().join(name);
        fs::create_dir_all(copy.parent().unwrap()).unwrap();
        fs::write(&copy, database_that_needs(&first)).unwrap();
        let before = all_in(copy.parent().unwrap());

        let all = the_first_backup_goes(&b, &first);
        assert_eq!(doubt(&all, BackupFolder::First), None, "{name}");
        assert_eq!(place(&backups(&b), &sha), "kept", "{name}");
        b.clock.advance(3 * DAY);
        back_up(&b);
        assert_eq!(place(&backups(&b), &sha), "kept", "{name}");
        if name.starts_with("before-start") {
            assert_eq!(
                all_in(copy.parent().unwrap()),
                before,
                "the copy was changed"
            );
        }

        // Without that copy nobody needs it.
        fs::remove_file(&copy).unwrap();
        let all = back_up_and_look(&b);
        assert_eq!(went(&all, BackupFolder::First).set_aside, 1, "{name}");
    }
}

/// A copy from before a start as a hard stop leaves it: a database, and beside it a log with
/// the newest work. Only the log says that the file is needed.
fn copy_with_a_log(b: &Bench, first: &Snapshot, sha: &str) -> PathBuf {
    let work = TempDir::new().unwrap();
    let db = work.path().join("nonlinear.db");
    fs::copy(first.dir.join("nonlinear.db"), &db).unwrap();
    let conn = Connection::open(&db).unwrap();
    conn.pragma_update(None, "journal_mode", "WAL").unwrap();
    conn.pragma_update(None, "wal_autocheckpoint", 0).unwrap();
    conn.execute("UPDATE attachment_versions SET sha = ''", [])
        .unwrap();
    let folded: i64 = conn
        .query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |row| row.get(0))
        .unwrap();
    assert_eq!(folded, 0);
    conn.execute("UPDATE attachment_versions SET sha = ?1", [sha])
        .unwrap();
    let copy = b.dir.path().join("before-start/3");
    fs::create_dir_all(&copy).unwrap();
    fs::copy(&db, copy.join("nonlinear.db")).unwrap();
    fs::copy(
        work.path().join("nonlinear.db-wal"),
        copy.join("nonlinear.db-wal"),
    )
    .unwrap();
    drop(conn);
    assert!(named_in_as_it_is(&copy.join("nonlinear.db")).is_empty());
    copy
}

/// What a database names without its log.
fn named_in_as_it_is(db: &Path) -> BTreeSet<String> {
    let alone = TempDir::new().unwrap();
    let copy = alone.path().join("nonlinear.db");
    fs::copy(db, &copy).unwrap();
    named_in(&copy)
}

#[test]
fn a_copy_from_before_a_start_is_read_with_its_log_and_stays_as_it_was() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"only the log names this");
    let copy = copy_with_a_log(&b, &first, &sha);
    let before = all_in(&b.dir.path().join("before-start"));

    let all = the_first_backup_goes(&b, &first);
    assert_eq!(doubt(&all, BackupFolder::First), None);
    assert_eq!(place(&backups(&b), &sha), "kept");
    assert_eq!(
        all_in(&b.dir.path().join("before-start")),
        before,
        "the copy was changed, or something was left beside it"
    );

    // A copy with a log that can't be read is one that may need everything.
    fs::write(copy.join("nonlinear.db-wal"), b"not a log").unwrap();
    fs::write(copy.join("nonlinear.db"), b"not a database").unwrap();
    let all = back_up_and_look(&b);
    assert_eq!(
        doubt(&all, BackupFolder::First),
        Some(Doubt::CantRead(CopyOf::BeforeAStart))
    );
    assert_eq!(place(&backups(&b), &sha), "kept");
}

/// A look copies a copy that has a log into a folder of its own beside the copies, to read it
/// there. Whoever quits in that moment leaves the folder, with half a database in it.
#[test]
fn what_a_look_left_behind_is_no_copy_and_goes_at_the_next_start() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"a look was cut off before");
    let copies = b.dir.path().join("before-start");
    let left = copies.join(".nonlinear-unfinished-0123456789abcdefghijklmnopqrstuv");
    // And one that somebody has put something into since. That one is theirs.
    let theirs = copies.join(".nonlinear-unfinished-vutsrqponmlkjihgfedcba9876543210");
    for folder in [&left, &theirs] {
        fs::create_dir_all(folder).unwrap();
        fs::write(folder.join("nonlinear.db"), b"half a database").unwrap();
        fs::write(folder.join("nonlinear.db-wal"), b"half a log").unwrap();
    }
    fs::write(theirs.join("notes.txt"), b"somebody's").unwrap();

    let all = the_first_backup_goes(&b, &first);
    assert_eq!(doubt(&all, BackupFolder::First), None);
    assert_eq!(place(&backups(&b), &sha), "aside");

    // Every start clears it, also one after an ordinary quit.
    let Bench { store, dir, .. } = b;
    drop(store);
    let store = open(dir.path());
    assert!(!left.exists(), "it is still there after a start");
    assert_eq!(fs::read(theirs.join("notes.txt")).unwrap(), b"somebody's");
    assert!(theirs.join("nonlinear.db").exists());
    drop(store);
}

// ---- In doubt, nothing goes ----

/// Something that stands in the way of knowing what is needed. Each puts it there and gives
/// back how it is taken away again.
type Obstacle = (
    &'static str,
    Doubt,
    fn(&Bench, &Snapshot) -> Box<dyn FnOnce()>,
);

fn garbage(path: PathBuf) -> Box<dyn FnOnce()> {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(&path, b"this is no database").unwrap();
    Box::new(move || fs::remove_file(path).unwrap())
}

/// A backup folder with a database that says this about itself.
fn changed_backup(b: &Bench, first: &Snapshot, name: &str, sql: &str) -> Box<dyn FnOnce()> {
    let dir = backups(b).join(name);
    fs::create_dir(&dir).unwrap();
    let db = dir.join("nonlinear.db");
    fs::copy(first.dir.join("nonlinear.db"), &db).unwrap();
    let conn = Connection::open(&db).unwrap();
    conn.execute_batch(sql).unwrap();
    drop(conn);
    Box::new(move || {
        fs::remove_file(db).unwrap();
        fs::remove_dir(dir).unwrap();
    })
}

/// The database of the newest backup. It doesn't name the file that only the first one needs.
fn newest_database(b: &Bench) -> Vec<u8> {
    let newest = backups_in(&backups(b)).into_iter().max().unwrap();
    fs::read(newest.join("nonlinear.db")).unwrap()
}

/// A copy of the database in the data folder that doesn't name the file, and beside it
/// something that says that the copy isn't all there is: a log, or half a change.
fn with_beside(b: &Bench, copy: &str, beside: &str) -> Box<dyn FnOnce()> {
    let (copy, beside) = (b.dir.path().join(copy), b.dir.path().join(beside));
    fs::write(&copy, newest_database(b)).unwrap();
    fs::write(&beside, b"what never made it in").unwrap();
    Box::new(move || {
        fs::remove_file(beside).unwrap();
        fs::remove_file(copy).unwrap();
    })
}

fn obstacles() -> Vec<Obstacle> {
    vec![
        (
            "a backup that can't be read",
            Doubt::CantRead(CopyOf::Backup),
            |b, _| {
                let dir = backups(b).join("2020-01-01T00-00-00Z");
                let gone = garbage(dir.join("nonlinear.db"));
                Box::new(move || {
                    gone();
                    fs::remove_dir(dir).unwrap();
                })
            },
        ),
        (
            "a backup of a newer version",
            Doubt::Newer(CopyOf::Backup),
            |b, first| changed_backup(b, first, "2020-01-01T00-00-00Z", "PRAGMA user_version = 99"),
        ),
        (
            "a database that isn't Nonlinear's",
            Doubt::CantRead(CopyOf::Backup),
            |b, first| changed_backup(b, first, "2020-01-01T00-00-00Z", "PRAGMA user_version = 0"),
        ),
        (
            "a hash that isn't one",
            Doubt::CantRead(CopyOf::Backup),
            |b, first| {
                let sql = "UPDATE attachment_versions SET sha = upper(sha)";
                changed_backup(b, first, "2020-01-01T00-00-00Z", sql)
            },
        ),
        ("a backup that is being made", Doubt::BeingMade, |b, _| {
            let dir = backups(b).join("2020-01-01T00-00-00Z.partial");
            fs::create_dir(&dir).unwrap();
            fs::write(dir.join("somebody's"), b"so it isn't cleared").unwrap();
            Box::new(move || {
                fs::remove_file(dir.join("somebody's")).unwrap();
                fs::remove_dir(dir).unwrap();
            })
        }),
        ("a folder that nobody knows", Doubt::NotABackup, |b, _| {
            let dir = backups(b).join("older backups");
            fs::create_dir(&dir).unwrap();
            fs::write(dir.join("something"), b"whatever").unwrap();
            Box::new(move || {
                fs::remove_file(dir.join("something")).unwrap();
                fs::remove_dir(dir).unwrap();
            })
        }),
        ("a file that nobody knows", Doubt::NotABackup, |b, _| {
            garbage(backups(b).join("nonlinear copy.db"))
        }),
        ("a link among the backups", Doubt::NotABackup, |b, first| {
            let link = backups(b).join("2020-01-01T00-00-00Z");
            symlink(first.dir.parent().unwrap(), &link).unwrap();
            Box::new(move || fs::remove_file(link).unwrap())
        }),
        (
            "a backup with a log beside it",
            Doubt::NotABackup,
            |b, first| {
                let dir = backups(b).join("2020-01-01T00-00-00Z");
                fs::create_dir(&dir).unwrap();
                fs::copy(first.dir.join("nonlinear.db"), dir.join("nonlinear.db")).unwrap();
                fs::write(dir.join("nonlinear.db-wal"), b"newer work").unwrap();
                Box::new(move || {
                    fs::remove_file(dir.join("nonlinear.db-wal")).unwrap();
                    fs::remove_file(dir.join("nonlinear.db")).unwrap();
                    fs::remove_dir(dir).unwrap();
                })
            },
        ),
        (
            "a backup that nobody may look into",
            Doubt::CantLook,
            |b, _| {
                let dir = backups(b).join("2020-01-01T00-00-00Z");
                fs::create_dir(&dir).unwrap();
                fs::set_permissions(&dir, Permissions::from_mode(0o000)).unwrap();
                Box::new(move || {
                    fs::set_permissions(&dir, Permissions::from_mode(0o700)).unwrap();
                    fs::remove_dir(dir).unwrap();
                })
            },
        ),
        (
            "a backup that is cut off in the middle",
            Doubt::CantRead(CopyOf::Backup),
            |b, first| {
                let dir = backups(b).join("2020-01-01T00-00-00Z");
                fs::create_dir(&dir).unwrap();
                let all = database_that_needs(first);
                fs::write(dir.join("nonlinear.db"), &all[..all.len() / 2]).unwrap();
                Box::new(move || {
                    fs::remove_file(dir.join("nonlinear.db")).unwrap();
                    fs::remove_dir(dir).unwrap();
                })
            },
        ),
        (
            "a link where a copy from before an upgrade is",
            Doubt::CantRead(CopyOf::BeforeAnUpgrade),
            |b, _| {
                let real = b.dir.path().join("elsewhere.db");
                fs::write(&real, newest_database(b)).unwrap();
                let link = b.dir.path().join("before-upgrade-1.db");
                symlink(&real, &link).unwrap();
                Box::new(move || {
                    fs::remove_file(link).unwrap();
                    fs::remove_file(real).unwrap();
                })
            },
        ),
        (
            "a folder with the name of a copy from before an upgrade",
            Doubt::CantRead(CopyOf::BeforeAnUpgrade),
            |b, _| {
                let folder = b.dir.path().join("before-upgrade-1.db");
                fs::create_dir(&folder).unwrap();
                Box::new(move || fs::remove_dir(folder).unwrap())
            },
        ),
        (
            "a copy from before an upgrade with a log beside it",
            Doubt::CantRead(CopyOf::BeforeAnUpgrade),
            |b, _| with_beside(b, "before-upgrade-1.db", "before-upgrade-1.db-wal"),
        ),
        (
            "a copy from before an upgrade with a journal beside it",
            Doubt::CantRead(CopyOf::BeforeAnUpgrade),
            |b, _| with_beside(b, "before-upgrade-1.db", "before-upgrade-1.db-journal"),
        ),
        (
            "a copy from before a start with a journal beside it",
            Doubt::CantRead(CopyOf::BeforeAStart),
            |b, _| {
                fs::create_dir_all(b.dir.path().join("before-start/7")).unwrap();
                let name = "before-start/7/nonlinear.db";
                with_beside(b, name, "before-start/7/nonlinear.db-journal")
            },
        ),
        (
            "a copy from before an upgrade that can't be read",
            Doubt::CantRead(CopyOf::BeforeAnUpgrade),
            |b, _| garbage(b.dir.path().join("before-upgrade-1.db")),
        ),
        (
            "a copy from before a start that can't be read",
            Doubt::CantRead(CopyOf::BeforeAStart),
            |b, _| garbage(b.dir.path().join("before-start/4/nonlinear.db")),
        ),
        (
            "a link among the copies from before a start",
            Doubt::NotABackup,
            |b, first| {
                let copies = b.dir.path().join("before-start");
                fs::create_dir_all(&copies).unwrap();
                let link = copies.join("5");
                symlink(&first.dir, &link).unwrap();
                Box::new(move || fs::remove_file(link).unwrap())
            },
        ),
    ]
}

#[test]
fn in_doubt_nothing_goes_and_nothing_that_is_aside_is_touched() {
    for (what, why, put) in obstacles() {
        let b = Bench::quick();
        let (sha, first) = only_the_first_backup_needs(&b, b"it may be needed");
        // One that is set aside already, and whose day is over.
        let top = backups(&b);
        let waiting = hash(b"this was set aside before");
        plant(&aside(&top, &waiting), b"this was set aside before");
        set_time(&aside(&top, &waiting), 0);

        let take_away = put(&b, &first);
        let all = the_first_backup_goes(&b, &first);
        assert_eq!(doubt(&all, BackupFolder::First), Some(why), "{what}");
        let nothing = went(&all, BackupFolder::First);
        assert_eq!(
            (nothing.set_aside, nothing.gone, nothing.brought_back),
            (0, 0, 0),
            "{what}"
        );
        assert_eq!(place(&top, &sha), "kept", "{what}");
        assert_eq!(place(&top, &waiting), "aside", "{what}");

        // Without it, both go their way.
        take_away();
        let all = back_up_and_look(&b);
        assert_eq!(doubt(&all, BackupFolder::First), None, "{what}");
        assert_eq!(place(&top, &sha), "aside", "{what}");
        assert_eq!(place(&top, &waiting), "gone", "{what}");
    }
}

/// A database names each file in its table and in the index of that table. A copy in which
/// one digit of a hash is another one in either place is damaged, and says nothing: by the
/// table alone, the file that it really needs would go.
#[test]
fn a_copy_whose_table_and_index_name_other_files_is_no_witness() {
    damaged_names(only_the_first_backup_needs, None);
}

#[test]
fn a_chat_file_must_agree_with_its_index_too() {
    damaged_names(only_a_chat_in_the_first_backup, None);
}

/// What a draft says stands in one place only. But whether there is such a draft stands in the
/// table and in its index.
#[test]
fn a_draft_must_be_in_the_index_too() {
    damaged_names(only_a_draft_in_the_first_backup, Some(FILE_DRAFT));
}

/// `named`: what the copy calls it, if that isn't the hash.
fn damaged_names(
    first_backup: fn(&Bench, &[u8]) -> (String, Snapshot),
    named: Option<&'static str>,
) {
    let mut doubts = 0;
    let mut at = 0;
    loop {
        let b = Bench::quick();
        let (sha, first) = first_backup(&b, b"named twice in each copy");
        // Somebody keeps the first backup under a name of their own, and it gets damaged.
        let theirs = backups(&b).join("kept by hand");
        fs::create_dir(&theirs).unwrap();
        let mut all = database_that_needs(&first);
        let name = named.unwrap_or(&sha);
        let places: Vec<usize> = all
            .windows(name.len())
            .enumerate()
            .filter(|(_, window)| *window == name.as_bytes())
            .map(|(place, _)| place)
            .collect();
        assert!(places.len() >= 2, "{places:?}");
        // Still a digit of a hash.
        let digit = places[at] + 5;
        all[digit] = if all[digit] == b'0' { b'1' } else { b'0' };
        fs::write(theirs.join("nonlinear.db"), all).unwrap();

        let went = the_first_backup_goes(&b, &first);
        b.clock.advance(DAY);
        back_up(&b);
        assert_eq!(
            place(&backups(&b), &sha),
            "kept",
            "place {at} of {places:?}"
        );
        match doubt(&went, BackupFolder::First) {
            Some(why) => {
                assert_eq!(why, Doubt::CantRead(CopyOf::Backup));
                doubts += 1;
            }
            // The hash also stands in the history, which nobody asks for it.
            None => assert!(named_in_as_it_is(&theirs.join("nonlinear.db")).contains(&sha)),
        }
        at += 1;
        if at == places.len() {
            break;
        }
    }
    assert!(doubts >= 2, "the table and the index: {doubts}");
}

/// A folder that is there only by name is never listed: that would fetch it.
#[test]
fn a_folder_that_is_there_only_by_name_is_never_looked_into() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"in a folder that is somewhere else");
    let other = one_more_that_goes_with_it(&b, b"this one is here, in another folder");
    assert_ne!(sha[..2], other[..2]);
    the_first_backup_goes_without_a_look(&b, &first);
    let top = backups(&b);

    // The backup folder itself.
    let asked = std::cell::RefCell::new(Vec::new());
    let by_name = |path: &Path| {
        asked.borrow_mut().push(path.to_owned());
        is_at(path, &top)
    };
    let all = b.store.let_go_with(&Meddle {
        only_by_name: &by_name,
        ..Meddle::NOT
    });
    assert_eq!(
        doubt(&all, BackupFolder::First),
        Some(Doubt::OnlyByName(CopyOf::Backup))
    );
    let inside = |path: &PathBuf| is_at(path.parent().unwrap(), &top);
    assert_eq!(asked.borrow().iter().filter(|path| inside(path)).count(), 0);
    assert_eq!(place(&top, &sha), "kept");

    // The folder for one beginning of the hashes.
    let part = kept(&top, &sha).parent().unwrap().to_owned();
    asked.borrow_mut().clear();
    let by_name = |path: &Path| {
        asked.borrow_mut().push(path.to_owned());
        is_at(path, &part)
    };
    let all = b.store.let_go_with(&Meddle {
        only_by_name: &by_name,
        ..Meddle::NOT
    });
    let moved = went(&all, BackupFolder::First);
    assert_eq!(moved.nothing_because, None);
    assert_eq!(moved.set_aside, 1, "{moved:?}");
    assert_eq!(place(&top, &sha), "kept");
    assert_eq!(place(&top, &other), "aside");
    let inside = |path: &PathBuf| is_at(path.parent().unwrap(), &part);
    assert_eq!(asked.borrow().iter().filter(|path| inside(path)).count(), 0);
}

/// An empty folder among the backups is what is left of one that was let go, or nothing at
/// all. It stands in nobody's way, whatever it is called.
#[test]
fn an_empty_folder_among_the_backups_is_no_doubt() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"beside an empty folder");
    fs::create_dir(backups(&b).join("old things")).unwrap();
    fs::create_dir(backups(&b).join("2999-01-01T00-00-00Z")).unwrap();
    let all = the_first_backup_goes(&b, &first);
    assert_eq!(doubt(&all, BackupFolder::First), None);
    assert_eq!(place(&backups(&b), &sha), "aside");
}

#[test]
fn a_file_that_is_there_only_by_name_is_never_read_and_never_goes() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"its content is somewhere else");
    let other = one_more_that_goes_with_it(&b, b"this one is here");
    the_first_backup_goes_without_a_look(&b, &first);
    let top = backups(&b);

    // A backup that is there only by name says nothing about what it needs.
    let newest = backups_in(&top).into_iter().max().unwrap();
    let database = newest.join("nonlinear.db");
    let by_name = |path: &Path| is_at(path, &database);
    let all = b.store.let_go_with(&Meddle {
        only_by_name: &by_name,
        ..Meddle::NOT
    });
    assert_eq!(
        doubt(&all, BackupFolder::First),
        Some(Doubt::OnlyByName(CopyOf::Backup))
    );
    assert_eq!(place(&top, &sha), "kept");

    // A content that is there only by name stays where it is, and the others go.
    let content = kept(&top, &sha);
    let by_name = |path: &Path| is_at(path, &content);
    let all = b.store.let_go_with(&Meddle {
        only_by_name: &by_name,
        ..Meddle::NOT
    });
    let moved = went(&all, BackupFolder::First);
    assert_eq!((moved.set_aside, moved.left_alone), (1, 1), "{moved:?}");
    assert_eq!(place(&top, &sha), "kept");
    assert_eq!(place(&top, &other), "aside");

    // And so does one that is set aside: nobody can tell whether it is what its name says.
    b.clock.advance(2 * DAY);
    let content = aside(&top, &other);
    let by_name = |path: &Path| is_at(path, &content);
    let all = b.store.let_go_with(&Meddle {
        only_by_name: &by_name,
        ..Meddle::NOT
    });
    assert_eq!(went(&all, BackupFolder::First).gone, 0);
    assert_eq!(place(&top, &other), "aside");
}

/// The same as `the_first_backup_goes`, but the look at the files is left to the test.
fn the_first_backup_goes_without_a_look(b: &Bench, first: &Snapshot) {
    two_days_go_by(b);
    // A backup that is there only by name for this round.
    let all = |_: &Path| true;
    b.store
        .back_up_meddled(&Meddle {
            only_by_name: &all,
            ..Meddle::NOT
        })
        .unwrap();
    b.store.take_let_go();
    assert!(!first.dir.exists());
}

// ---- Never more than what is named by its own content ----

#[test]
fn only_a_plain_file_that_is_named_by_its_own_content_ever_moves() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"this one is in order");
    let top = backups(&b);
    let outside = TempDir::new().unwrap();
    let target = outside.path().join("the owner's");
    fs::write(&target, b"somebody's work").unwrap();
    let whole = b"what its name says";
    let named = hash(whole);

    for (places, old) in [(top.clone(), false), (top.join("set-aside"), true)] {
        let files = places.join("files");
        let folder = files.join(&named[..2]);
        fs::create_dir_all(&folder).unwrap();
        // Another content under the name of a hash.
        let wrong = hash(b"what is in it is something else");
        plant(&kept(&places, &wrong), b"damaged, or the owner's");
        // A name that is no hash, also beside a real one.
        plant(&folder.join("notes.txt"), b"the owner's");
        plant(&folder.join(format!("{named}.txt")), whole);
        plant(&folder.join(format!("._{named}")), b"the Mac's");
        plant(&folder.join(named.to_uppercase().replace('.', "")), whole);
        // The right name in the wrong folder.
        let elsewhere = if &named[..2] == "00" { "01" } else { "00" };
        plant(&files.join(elsewhere).join(&named), whole);
        // A link with the name of what it leads to, and a folder with such a name.
        let linked = hash(b"somebody's work");
        fs::create_dir_all(files.join(&linked[..2])).unwrap();
        symlink(&target, kept(&places, &linked)).unwrap();
        let folder_named = hash(b"a folder");
        fs::create_dir_all(kept(&places, &folder_named)).unwrap();
        fs::write(kept(&places, &folder_named).join("inside"), b"stays").unwrap();
        if old {
            // Their day is long over.
            for (path, content) in all_in(&files) {
                if content.is_some() && !path.is_symlink() {
                    set_time(&path, 0);
                }
            }
        }
    }
    let before_in_files = all_in(&top.join("files"));
    let before_aside = all_in(&top.join("set-aside"));

    let all = the_first_backup_goes(&b, &first);
    let moved = went(&all, BackupFolder::First);
    assert_eq!(moved.nothing_because, None);
    assert_eq!((moved.set_aside, moved.gone), (1, 0), "{moved:?}");
    assert!(moved.left_alone >= 2, "{moved:?}");
    assert_eq!(place(&top, &sha), "aside");
    // All the rest is where it was, and as it was.
    let without = |all: Vec<(PathBuf, Option<Vec<u8>>)>, path: PathBuf| -> Vec<_> {
        all.into_iter().filter(|(one, _)| *one != path).collect()
    };
    assert_eq!(
        all_in(&top.join("files")),
        without(before_in_files, kept(&top, &sha))
    );
    let now_aside = without(all_in(&top.join("set-aside")), aside(&top, &sha));
    let now_aside = without(now_aside, aside(&top, &sha).parent().unwrap().to_owned());
    let before_aside = without(before_aside, aside(&top, &sha).parent().unwrap().to_owned());
    assert_eq!(now_aside, before_aside);
    assert_eq!(fs::read(&target).unwrap(), b"somebody's work");

    // And a day later only the one that was set aside goes.
    b.clock.advance(DAY);
    let gone = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!((gone.set_aside, gone.gone), (0, 1), "{gone:?}");
    let now_aside = without(
        all_in(&top.join("set-aside")),
        aside(&top, &sha).parent().unwrap().to_owned(),
    );
    assert_eq!(now_aside, before_aside);
    assert_eq!(fs::read(&target).unwrap(), b"somebody's work");
}

#[test]
fn no_link_is_followed_on_the_way_to_a_file() {
    // The folder of the files, the folder for one beginning, and the one for what is set aside.
    for linked in ["files", "part", "set-aside", "set-aside/files"] {
        let b = Bench::quick();
        let (sha, first) = only_the_first_backup_needs(&b, b"behind a link");
        let top = backups(&b);
        let outside = TempDir::new().unwrap();
        let elsewhere = outside.path().join("elsewhere");
        let at = match linked {
            "files" => top.join("files"),
            "part" => top.join("files").join(&sha[..2]),
            other => top.join(other),
        };
        if at.exists() {
            fs::rename(&at, &elsewhere).unwrap();
        } else {
            fs::create_dir_all(at.parent().unwrap()).unwrap();
            fs::create_dir(&elsewhere).unwrap();
        }
        symlink(&elsewhere, &at).unwrap();
        let before = all_in(&elsewhere);

        // The backup itself says that it can't keep files behind a link. That is its own
        // affair.
        for _ in 0..2 {
            b.clock.advance(DAY);
            let _ = b.store.back_up();
        }
        assert!(!first.dir.exists());
        b.clock.advance(2 * DAY);
        let _ = b.store.back_up();
        assert_eq!(all_in(&elsewhere), before, "{linked}");
        assert!(at.is_symlink(), "{linked}");
    }
}

// ---- A disk that can't move a file without the risk of writing over another ----

/// As on an outside disk with exFAT, which is what such disks come with.
const OTHER_DISK: Meddle = Meddle {
    as_on_another_disk: true,
    ..Meddle::NOT
};

#[test]
fn on_a_disk_that_cant_promise_it_files_go_all_the_same_and_nothing_is_written_over() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"on a disk of another kind");
    let older = database_that_needs(&first);
    the_first_backup_goes_without_a_look(&b, &first);
    let top = backups(&b);

    let all = b.store.let_go_with(&OTHER_DISK);
    let moved = went(&all, BackupFolder::First);
    assert_eq!(moved.nothing_because, None);
    assert_eq!((moved.set_aside, moved.failed), (1, 0), "{moved:?}");
    assert_eq!(place(&top, &sha), "aside");

    // Needed again, and something has its place: it stays, and the other isn't written over.
    plant(&kept(&top, &sha), b"another one");
    let needs_it = b.dir.path().join("before-upgrade-1.db");
    fs::write(&needs_it, older).unwrap();
    let stays = went(&b.store.let_go_with(&OTHER_DISK), BackupFolder::First);
    assert_eq!((stays.brought_back, stays.waiting), (0, 1), "{stays:?}");
    assert_eq!(fs::read(kept(&top, &sha)).unwrap(), b"another one");
    assert_eq!(hash(&fs::read(aside(&top, &sha)).unwrap()), sha);

    // With its place free it comes back.
    fs::remove_file(kept(&top, &sha)).unwrap();
    let back = went(&b.store.let_go_with(&OTHER_DISK), BackupFolder::First);
    assert_eq!(back.brought_back, 1, "{back:?}");
    assert_eq!(place(&top, &sha), "kept");

    // And when nobody needs it any more, it goes after its day.
    fs::remove_file(&needs_it).unwrap();
    b.store.let_go_with(&OTHER_DISK);
    assert_eq!(place(&top, &sha), "aside");
    b.clock.advance(DAY);
    let gone = went(&b.store.let_go_with(&OTHER_DISK), BackupFolder::First);
    assert_eq!(gone.gone, 1, "{gone:?}");
    assert_eq!(place(&top, &sha), "gone");
}

/// The same on a real disk of another kind, for whoever has one. Make a small disk with exFAT
/// in Disk Utility, and give a folder on it:
/// `LETGO_OTHER_DISK=/Volumes/NAME/folder cargo test -p nonlinear-core --test let_go other_disk -- --ignored`
#[test]
#[ignore = "needs a folder on a disk with exFAT, see above the test"]
fn on_a_real_other_disk_files_of_the_second_folder_go() {
    let place = PathBuf::from(std::env::var("LETGO_OTHER_DISK").unwrap());
    let b = Bench::quick();
    b.store
        .set_second_backup_folder(&owner_ctx(), Some(&place), None)
        .unwrap();
    let own = fs::read_dir(&place).unwrap().flatten();
    let is_own = |path: &PathBuf| {
        let name = path.file_name().unwrap().to_string_lossy().into_owned();
        name.starts_with("nonlinear-backup-")
    };
    let second = own.map(|entry| entry.path()).filter(is_own).max().unwrap();
    let (sha, first) = only_the_first_backup_needs(&b, b"on a real disk of another kind");
    assert_eq!(place_of(&second, &sha), "kept");
    let all = the_first_backup_goes(&b, &first);
    let moved = went(&all, BackupFolder::Second);
    assert_eq!(moved.nothing_because, None, "{moved}");
    assert_eq!((moved.set_aside, moved.left_alone), (1, 0), "{moved}");
    assert_eq!(place_of(&second, &sha), "aside");
    b.clock.advance(DAY);
    let gone = went(&back_up_and_look(&b), BackupFolder::Second);
    assert_eq!((gone.gone, gone.left_alone), (1, 0), "{gone}");
    assert_eq!(place_of(&second, &sha), "gone");
    // Nothing of it is left, not what the Mac itself puts beside a file on such a disk.
    for folder in [kept(&second, &sha), aside(&second, &sha)] {
        let left: Vec<_> = fs::read_dir(folder.parent().unwrap())
            .into_iter()
            .flatten()
            .flatten()
            .map(|entry| entry.file_name())
            .collect();
        assert_eq!(left, Vec::<std::ffi::OsString>::new());
    }
    for snapshot in backups_in(&second) {
        can_be_put_back_whole(&snapshot);
    }
}

fn place_of(top: &Path, sha: &str) -> &'static str {
    place(top, sha)
}

/// On some disks the Mac puts a file beside each file, for what the disk can't keep in the
/// file itself. Its name begins with `._`. It is nobody's work, and goes with its file.
#[test]
fn what_the_mac_puts_beside_a_file_goes_with_it_and_counts_nowhere() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"with a file of the Mac's beside it");
    let top = backups(&b);
    let beside = |path: PathBuf| path.with_file_name(format!("._{sha}"));
    plant(&beside(kept(&top, &sha)), b"the Mac's");
    // And beside a folder, and beside a file that stays.
    plant(
        &top.join("files").join(format!("._{}", &sha[..2])),
        b"the Mac's",
    );
    let (_, stays) = attached(&b, b"everybody needs this");
    back_up(&b);
    let of_one_that_stays = kept(&top, &stays).with_file_name(format!("._{stays}"));
    plant(&of_one_that_stays, b"the Mac's");

    let moved = went(&the_first_backup_goes(&b, &first), BackupFolder::First);
    assert_eq!((moved.set_aside, moved.left_alone), (1, 0), "{moved:?}");
    assert!(!beside(kept(&top, &sha)).exists(), "it stayed behind");
    assert!(of_one_that_stays.exists());

    // The Mac makes a new one where the file is now.
    plant(&beside(aside(&top, &sha)), b"the Mac's");
    b.clock.advance(DAY);
    let gone = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!((gone.gone, gone.left_alone), (1, 0), "{gone:?}");
    assert!(!beside(aside(&top, &sha)).exists(), "it stayed behind");
    assert!(of_one_that_stays.exists());
}

/// What comes back is read first. On a disk that can't promise that nothing is written over,
/// that is all that tells what is being moved.
#[test]
fn what_is_set_aside_and_damaged_does_not_come_back() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"damaged while it was set aside");
    let older = database_that_needs(&first);
    the_first_backup_goes(&b, &first);
    let top = backups(&b);
    fs::write(aside(&top, &sha), b"something else by now").unwrap();
    fs::write(b.dir.path().join("before-upgrade-1.db"), older).unwrap();
    b.clock.advance(HOUR);
    let all = b.store.let_go_now();
    let stays = went(&all, BackupFolder::First);
    assert_eq!((stays.brought_back, stays.left_alone), (0, 1), "{stays:?}");
    assert_eq!(place(&top, &sha), "aside");
}

// ---- It comes back by itself ----

#[test]
fn what_somebody_needs_again_comes_back() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"needed again later");
    let older = database_that_needs(&first);
    the_first_backup_goes(&b, &first);
    let top = backups(&b);
    assert_eq!(place(&top, &sha), "aside");

    // An older database is back in the data folder.
    fs::write(b.dir.path().join("before-upgrade-1.db"), older).unwrap();
    b.clock.advance(3 * DAY);
    let back = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!((back.brought_back, back.gone), (1, 0), "{back:?}");
    assert_eq!(place(&top, &sha), "kept");
    assert_eq!(hash(&fs::read(kept(&top, &sha)).unwrap()), sha);
}

#[test]
fn nothing_is_ever_written_over_and_what_is_needed_begins_its_day_anew() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"in both places");
    let older = database_that_needs(&first);
    the_first_backup_goes(&b, &first);
    let top = backups(&b);
    // Something has the place where it was, and it isn't the same.
    plant(&kept(&top, &sha), b"another one");
    let needs_it = b.dir.path().join("before-upgrade-1.db");
    fs::write(&needs_it, older).unwrap();

    b.clock.advance(3 * DAY);
    let stays = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!((stays.brought_back, stays.gone, stays.waiting), (0, 0, 1));
    assert_eq!(fs::read(kept(&top, &sha)).unwrap(), b"another one");
    assert_eq!(hash(&fs::read(aside(&top, &sha)).unwrap()), sha);

    // Nobody needs it any more. It was needed until now, so its day begins now.
    fs::remove_file(&needs_it).unwrap();
    b.clock.advance(HOUR);
    let waits = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!((waits.gone, waits.waiting), (0, 1), "{waits:?}");
    assert_eq!(place(&top, &sha), "both");
    b.clock.advance(DAY);
    let gone = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!(gone.gone, 1);
    // The other one isn't what its name says, so it stays where it is.
    assert_eq!(fs::read(kept(&top, &sha)).unwrap(), b"another one");
}

#[test]
fn a_backup_takes_back_what_it_needs_and_can_get_nowhere_else() {
    let b = Bench::quick();
    let content = b"attached again, and lost in the data folder";
    let (sha, first) = only_the_first_backup_needs(&b, content);
    the_first_backup_goes(&b, &first);
    let top = backups(&b);
    assert_eq!(place(&top, &sha), "aside");

    attached(&b, content);
    fs::remove_file(kept(b.dir.path(), &sha)).unwrap();
    b.clock.advance(HOUR);
    let made = back_up(&b);
    assert_eq!(place(&top, &sha), "kept");
    let asks = b.store.open_asks().unwrap();
    assert!(
        asks.iter()
            .all(|ask| !ask.question.contains("couldn't be copied")),
        "{asks:?}"
    );
    can_be_put_back_whole(&made.dir);
}

/// A backup takes back what is set aside only if it is still what its name says. Else the
/// owner is told that the file couldn't be copied, as for any other that is missing.
#[test]
fn a_backup_does_not_take_back_what_is_damaged() {
    let b = Bench::quick();
    let content = b"attached again, lost in the data folder, damaged where it was set aside";
    let (sha, first) = only_the_first_backup_needs(&b, content);
    the_first_backup_goes(&b, &first);
    let top = backups(&b);
    fs::write(aside(&top, &sha), b"something else by now").unwrap();

    attached(&b, content);
    fs::remove_file(kept(b.dir.path(), &sha)).unwrap();
    b.clock.advance(HOUR);
    back_up(&b);
    assert_eq!(place(&top, &sha), "aside");
    let asks = b.store.open_asks().unwrap();
    assert!(
        asks.iter()
            .any(|ask| ask.question.contains("couldn't be copied")),
        "{asks:?}"
    );
}

/// A content that is attached again while it is set aside is taken back from there. It
/// isn't copied anew beside the one that is set aside: that one would find its place taken
/// at every look, for as long as anybody needs the content, and a day longer.
#[test]
fn what_is_attached_again_while_it_is_set_aside_is_kept_once() {
    let b = Bench::quick();
    let (_keep, second) = second_folder(&b);
    let content = b"attached again while it was set aside";
    let (sha, first) = only_the_first_backup_needs(&b, content);
    the_first_backup_goes(&b, &first);
    for top in [backups(&b), second.clone()] {
        assert_eq!(place(&top, &sha), "aside");
    }
    attached(&b, content);
    b.clock.advance(HOUR);
    let made = back_up(&b);
    for top in [backups(&b), second.clone()] {
        assert_eq!(place(&top, &sha), "kept", "{top:?}");
        assert_eq!(hash(&fs::read(kept(&top, &sha)).unwrap()), sha);
    }
    can_be_put_back_whole(&made.dir);
}

#[test]
fn putting_a_backup_back_finds_what_is_set_aside() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"set aside, and then asked for");
    let kept_elsewhere = TempDir::new().unwrap();
    let older = database_that_needs(&first);
    the_first_backup_goes(&b, &first);
    assert_eq!(place(&backups(&b), &sha), "aside");
    // Somebody puts that backup back among the others.
    fs::create_dir(&first.dir).unwrap();
    fs::write(first.dir.join("nonlinear.db"), older).unwrap();
    can_be_put_back_whole(&first.dir);
    drop(kept_elsewhere);
}

// ---- Time ----

#[test]
fn a_clock_that_went_back_lets_nothing_go() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"set aside in the future");
    the_first_backup_goes(&b, &first);
    let top = backups(&b);
    // The clock was wrong when it was set aside, by a week.
    b.clock.advance(-7 * DAY);
    let all = b.store.let_go_now();
    assert_eq!(went(&all, BackupFolder::First).gone, 0);
    assert_eq!(place(&top, &sha), "aside");
    // It goes a day after the time at which it was set aside, not before.
    b.clock.advance(8 * DAY - MINUTE);
    b.store.let_go_now();
    assert_eq!(place(&top, &sha), "aside");
    b.clock.advance(MINUTE);
    let all = b.store.let_go_now();
    assert_eq!(went(&all, BackupFolder::First).gone, 1);
    assert_eq!(place(&top, &sha), "gone");
}

/// A file in a backup folder is as old as the backup that brought it there, which can be a
/// year. Its day begins when it is set aside, whatever time it has before that. A round that
/// was cut off can also leave one with a time and still in its place.
#[test]
fn the_day_counts_from_when_a_file_is_set_aside_and_not_from_how_old_it_is() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"copied there long ago");
    let top = backups(&b);
    set_time(&kept(&top, &sha), 0);
    the_first_backup_goes(&b, &first);
    assert_eq!(place(&top, &sha), "aside");
    b.clock.advance(HOUR);
    let waits = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!((waits.gone, waits.waiting), (0, 1), "{waits:?}");
    assert_eq!(place(&top, &sha), "aside");
    b.clock.advance(DAY - HOUR);
    back_up(&b);
    assert_eq!(place(&top, &sha), "gone");
}

// ---- A folder that comes and goes ----

#[test]
fn a_second_folder_that_is_away_is_left_alone_and_tried_again() {
    let b = Bench::quick();
    let (_keep, second) = second_folder(&b);
    let (sha, first) = only_the_first_backup_needs(&b, b"on a disk that comes and goes");
    let away = second.with_file_name("the disk is away");
    fs::rename(&second, &away).unwrap();

    two_days_go_by(&b);
    b.store.take_let_go();
    // It can't be reached, and the owner is told so. The backup itself counts.
    b.store.back_up().unwrap();
    let all = b.store.take_let_go();
    assert!(all.iter().all(|one| one.folder == BackupFolder::First));
    assert!(!first.dir.exists());
    assert_eq!(place(&away, &sha), "kept");
    assert!(!second.exists(), "it was made anew");

    fs::rename(&away, &second).unwrap();
    // Its own first backup is still there, because nothing was cleared while it was away. And it
    // has had no new one for two days, so the first one goes after two more.
    let mut moved = 0;
    for _ in 0..3 {
        b.clock.advance(DAY);
        moved += went(&back_up_and_look(&b), BackupFolder::Second).set_aside;
    }
    assert_eq!(moved, 1);
    assert_eq!(place(&second, &sha), "aside");
}

#[test]
fn a_disk_that_answers_after_the_store_let_go_loses_no_file() {
    let b = Bench::new();
    let (_keep, second) = second_folder(&b);
    let content = b"no longer needed";
    let path = kept(&second, &hash(content));
    plant(&path, content);
    let before = all_in(&second);
    let stopped = std::cell::Cell::new(false);
    b.store.let_go_with(&Meddle {
        before: &|folder, step| {
            if folder == BackupFolder::Second && step == LetGoStep::Read {
                stopped.set(b.store.end_without_waiting());
            }
        },
        ..Meddle::NOT
    });
    assert!(stopped.get());
    assert_eq!(all_in(&second), before);
}

#[test]
fn a_folder_that_is_swapped_in_the_middle_stops_it() {
    for which in [BackupFolder::First, BackupFolder::Second] {
        let b = Bench::quick();
        let (_keep, second) = second_folder(&b);
        let (one, first) = only_the_first_backup_needs(&b, b"one of two");
        let other = one_more_that_goes_with_it(&b, b"the other of two");
        the_first_backup_goes_without_a_look(&b, &first);
        let top = match which {
            BackupFolder::First => backups(&b),
            BackupFolder::Second => second.clone(),
        };
        let away = top.with_file_name("swapped away");
        let steps = std::cell::Cell::new(0);
        let swap = |folder: BackupFolder, step: LetGoStep| {
            if folder == which && step == LetGoStep::Moving {
                steps.set(steps.get() + 1);
                // After the first of them has moved.
                if steps.get() == 2 {
                    fs::rename(&top, &away).unwrap();
                    fs::create_dir(&top).unwrap();
                    plant(&kept(&top, &one), b"one of two");
                    plant(&kept(&top, &other), b"the other of two");
                }
            }
        };
        let all = b.store.let_go_with(&Meddle {
            before: &swap,
            ..Meddle::NOT
        });
        assert_eq!(doubt(&all, which), Some(Doubt::Moved), "{all:?}");
        assert_eq!(went(&all, which).set_aside, 1, "{which:?}");
        // What is in the new folder is somebody else's.
        assert_eq!(place(&top, &one), "kept", "{which:?}");
        assert_eq!(place(&top, &other), "kept", "{which:?}");
        let moved = [&one, &other].map(|sha| place(&away, sha));
        assert!(
            moved == ["aside", "kept"] || moved == ["kept", "aside"],
            "{which:?}: {moved:?}"
        );
    }
}

// ---- A file that is another one in the very moment ----

/// Puts another file with the same content in the place of one.
fn swap(path: &Path) {
    let content = fs::read(path).unwrap();
    let new = path.with_file_name("the new one");
    fs::write(&new, content).unwrap();
    fs::rename(&new, path).unwrap();
}

/// Between the look at a file and the moment it is moved or removed, another one can come
/// into its place. Only the file that was read ever moves or goes.
#[test]
fn a_file_that_is_swapped_in_the_very_moment_stays() {
    for (step, set_aside_already) in [
        (LetGoStep::Opening, false),
        (LetGoStep::Read, false),
        (LetGoStep::Opening, true),
        (LetGoStep::Read, true),
    ] {
        let b = Bench::quick();
        let (sha, first) = only_the_first_backup_needs(&b, b"another one in the very moment");
        let top = backups(&b);
        let path = if set_aside_already {
            the_first_backup_goes(&b, &first);
            b.clock.advance(DAY);
            aside(&top, &sha)
        } else {
            the_first_backup_goes_without_a_look(&b, &first);
            kept(&top, &sha)
        };
        let swapped = std::cell::Cell::new(0);
        let swap_it = |_: BackupFolder, at: LetGoStep| {
            if at == step {
                swap(&path);
                swapped.set(swapped.get() + 1);
            }
        };
        let all = b.store.let_go_with(&Meddle {
            before: &swap_it,
            ..Meddle::NOT
        });
        let stays = went(&all, BackupFolder::First);
        assert_eq!(swapped.get(), 1, "{step:?}");
        assert_eq!(
            (stays.set_aside, stays.gone, stays.failed),
            (0, 0, 1),
            "{step:?}, set aside already: {set_aside_already}: {stays:?}"
        );
        assert!(path.exists(), "{step:?}");
    }
}

/// Writes something else into a file, as long as what was there, and gives it back its time.
fn write_over(path: &Path) {
    let (length, time) = {
        let found = fs::metadata(path).unwrap();
        (found.len(), found.modified().unwrap())
    };
    let mut file = File::options().write(true).open(path).unwrap();
    let new = vec![b'!'; usize::try_from(length).unwrap()];
    file.write_all(&new).unwrap();
    file.set_modified(time).unwrap();
}

/// The same file can get another content after it was read. Its length and its time say
/// nothing about that.
#[test]
fn a_file_that_is_written_in_the_very_moment_stays() {
    for set_aside_already in [false, true] {
        let b = Bench::quick();
        let (sha, first) = only_the_first_backup_needs(&b, b"written over in the very moment");
        let top = backups(&b);
        let path = if set_aside_already {
            the_first_backup_goes(&b, &first);
            b.clock.advance(DAY);
            aside(&top, &sha)
        } else {
            the_first_backup_goes_without_a_look(&b, &first);
            kept(&top, &sha)
        };
        let write_it = |_: BackupFolder, at: LetGoStep| {
            if at == LetGoStep::Read {
                write_over(&path);
            }
        };
        let all = b.store.let_go_with(&Meddle {
            before: &write_it,
            ..Meddle::NOT
        });
        let stays = went(&all, BackupFolder::First);
        assert_eq!(
            (stays.set_aside, stays.gone, stays.failed),
            (0, 0, 1),
            "set aside already: {set_aside_already}: {stays:?}"
        );
        let there = fs::read(&path).unwrap();
        assert!(there.iter().all(|byte| *byte == b'!'), "{there:?}");
    }
}

/// And a copy of the database that is another one by the time it was read says nothing.
#[test]
fn a_copy_that_changes_while_it_is_read_is_no_witness() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"while a copy was read");
    the_first_backup_goes_without_a_look(&b, &first);
    let newest = backups_in(&backups(&b)).into_iter().max().unwrap();
    let database = newest.join("nonlinear.db");
    let times = std::cell::Cell::new(1);
    let touch = |_: BackupFolder, at: LetGoStep| {
        if at == LetGoStep::CopyRead {
            times.set(times.get() + 1);
            set_time(&database, 1_000 * times.get());
        }
    };
    let all = b.store.let_go_with(&Meddle {
        before: &touch,
        ..Meddle::NOT
    });
    assert_eq!(
        doubt(&all, BackupFolder::First),
        Some(Doubt::CantRead(CopyOf::Backup))
    );
    assert_eq!(place(&backups(&b), &sha), "kept");
}

// ---- One at a time ----

#[test]
fn nothing_goes_while_a_backup_is_being_made() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"while a backup is written");
    the_first_backup_goes_without_a_look(&b, &first);
    let top = backups(&b);
    b.clock.advance(HOUR);
    let looked = std::cell::RefCell::new(Vec::new());
    b.store
        .back_up_with(|_| looked.borrow_mut().push(b.store.let_go_now()))
        .unwrap_or_else(|error| panic!("{error}"));
    let looked = looked.into_inner();
    assert!(!looked.is_empty());
    for all in &looked {
        assert!(
            all.iter().all(|one| one.folder != BackupFolder::First),
            "{all:?}"
        );
    }
    // The backup itself looked afterwards.
    assert_eq!(place(&top, &sha), "aside");
}

/// Reading every copy of the database takes minutes the first time after a start. Nobody who
/// wants a backup then may be told that one is running.
#[test]
fn the_copies_are_read_before_anybody_has_to_wait() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"read ahead");
    the_first_backup_goes_without_a_look(&b, &first);
    let asked = std::cell::Cell::new(false);
    let was_free = std::cell::Cell::new(false);
    // The first time that something is asked of the disk for a copy.
    let meanwhile = |_: &Path| {
        if !asked.replace(true) {
            let all = b.store.let_go_now();
            was_free.set(all.iter().any(|one| one.folder == BackupFolder::First));
        }
        false
    };
    b.store.let_go_with(&Meddle {
        only_by_name: &meanwhile,
        ..Meddle::NOT
    });
    assert!(asked.get());
    assert!(
        was_free.get(),
        "somebody had to wait while the copies were read"
    );
    assert_eq!(place(&backups(&b), &sha), "aside");
}

/// The same for the second folder: while its copies are read, another backup can still make
/// its second copy there.
#[test]
fn the_second_folder_is_free_while_its_copies_are_read() {
    let b = Bench::quick();
    let (_keep, second) = second_folder(&b);
    let (sha, first) = only_the_first_backup_needs(&b, b"read ahead in the second folder");
    the_first_backup_goes_without_a_look(&b, &first);
    let asked = std::cell::Cell::new(false);
    let was_free = std::cell::Cell::new(false);
    // The first time that something is asked of that disk.
    let meanwhile = |path: &Path| {
        let there = fs::canonicalize(path)
            .is_ok_and(|path| path.starts_with(fs::canonicalize(&second).unwrap()));
        if there && !asked.replace(true) {
            let all = b.store.let_go_now();
            was_free.set(all.iter().any(|one| one.folder == BackupFolder::Second));
        }
        false
    };
    b.store.let_go_with(&Meddle {
        only_by_name: &meanwhile,
        ..Meddle::NOT
    });
    assert!(asked.get());
    assert!(
        was_free.get(),
        "the second folder was taken while its copies were read"
    );
    assert_eq!(place(&second, &sha), "aside");
}

/// A file that nobody needs and that isn't what its name says is left where it is. It is
/// read once to find that out, and not again each hour for as long as it is there.
#[test]
fn what_was_read_and_left_alone_is_not_read_again() {
    let b = Bench::quick();
    let (_, first) = only_the_first_backup_needs(&b, b"so that there is a look");
    let top = backups(&b);
    let wrong = hash(b"what its name says");
    plant(&kept(&top, &wrong), b"something else");
    plant(&aside(&top, &wrong), b"something else again");
    set_time(&aside(&top, &wrong), 0);
    the_first_backup_goes(&b, &first);

    let opened = std::cell::Cell::new(0);
    let count = |_: BackupFolder, step: LetGoStep| {
        if step == LetGoStep::Opening {
            opened.set(opened.get() + 1);
        }
    };
    let look = || {
        opened.set(0);
        let all = b.store.let_go_with(&Meddle {
            before: &count,
            ..Meddle::NOT
        });
        (went(&all, BackupFolder::First).left_alone, opened.get())
    };
    assert_eq!(
        look(),
        (2, 0),
        "both were read by the backup's own look before"
    );
    // One that is another file by now is read once more.
    fs::write(kept(&top, &wrong), b"changed since").unwrap();
    assert_eq!(look(), (2, 1));
    assert_eq!(look(), (2, 0));
    // And one that is what its name says by now is no longer left alone. It would be set
    // aside, but something has its place there.
    fs::write(kept(&top, &wrong), b"what its name says").unwrap();
    let now = went(&b.store.let_go_now(), BackupFolder::First);
    // The other one that waits is the file of the first backup, in its day.
    assert_eq!((now.left_alone, now.waiting), (1, 2), "{now:?}");
}

// ---- What is said ----

#[test]
fn what_is_said_of_it_names_no_folder_and_no_file() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"told in the log");
    let all = the_first_backup_goes(&b, &first);
    let said = went(&all, BackupFolder::First).to_string();
    assert_eq!(
        said,
        "files of the backups on this Mac: 1 set aside, 0 back in their place, 0 gone for good, \
         0 waiting for their day, 0 left alone"
    );
    let _stays = garbage(backups(&b).join("in the way"));
    let all = back_up_and_look(&b);
    let said = went(&all, BackupFolder::First).to_string();
    assert_eq!(
        said,
        "files of the backups on this Mac: nothing was let go, because there is something in \
         the backup folder that Nonlinear didn't put there. The list of the trash says what to do"
    );
    let folder = b.dir.path().to_string_lossy().into_owned();
    for doubt in [
        Doubt::CantRead(CopyOf::Backup),
        Doubt::CantRead(CopyOf::BeforeAStart),
        Doubt::CantRead(CopyOf::BeforeAnUpgrade),
        Doubt::CantRead(CopyOf::TheDatabase),
        Doubt::Newer(CopyOf::Backup),
        Doubt::OnlyByName(CopyOf::Backup),
        Doubt::BeingMade,
        Doubt::NotABackup,
        Doubt::CantLook,
        Doubt::Moved,
    ] {
        let said = doubt.to_string();
        assert!(!said.contains(&folder) && !said.contains(&sha) && !said.contains('/'));
        assert!(!said.is_empty());
    }
}

/// The trash names a day until which the backups have what is removed for good. While
/// something stands in the way of the look, files stay past that day. Then the trash says so,
/// with the name of the thing and what to do about it, and never with a path.
#[test]
fn the_trash_says_when_files_may_stay_longer_and_what_to_do() {
    let b = Bench::quick();
    let (_keep, second) = second_folder(&b);
    let may_stay = |b: &Bench| b.store.trashed().unwrap().files_may_stay_longer;
    let (sha, first) = only_the_first_backup_needs(&b, b"stays while something is in the way");
    assert_eq!(may_stay(&b), Vec::<String>::new());
    b.clock.advance(DAY);
    back_up(&b);
    let note = backups(&b).join("notes of mine.txt");
    fs::write(&note, b"the owner's").unwrap();
    let unfinished = second.join("2020-01-01T00-00-00Z.partial");
    fs::create_dir(&unfinished).unwrap();
    fs::write(unfinished.join("somebody's"), b"so it isn't cleared").unwrap();

    b.clock.advance(DAY);
    let all = back_up_and_look(&b);
    assert!(!first.dir.exists());
    assert_eq!(doubt(&all, BackupFolder::First), Some(Doubt::NotABackup));
    assert_eq!(
        may_stay(&b),
        [
            "there is something in the backup folder that Nonlinear didn't put there: notes of \
             mine.txt. Take it out, and they go.",
            "a backup in the second backup folder was left unfinished, or is being made: \
             2020-01-01T00-00-00Z.partial. If no backup is running, take it out, and they go.",
        ]
    );
    let folder = b.dir.path().to_string_lossy().into_owned();
    for said in may_stay(&b) {
        assert!(!said.contains(&folder) && !said.contains('/'), "{said}");
    }
    // The log has it once, and without the name: that can be the owner's words.
    let first_time = went(&all, BackupFolder::First);
    assert!(first_time.says_something());
    assert!(!first_time.to_string().contains("notes"), "{first_time}");
    b.clock.advance(HOUR);
    let again = went(&back_up_and_look(&b), BackupFolder::First);
    assert_eq!(again.nothing_because, Some(Doubt::NotABackup));
    assert!(!again.says_something(), "the same line each hour");
    assert_eq!(may_stay(&b).len(), 2);

    // With both out of the way it is over.
    fs::remove_file(&note).unwrap();
    fs::remove_file(unfinished.join("somebody's")).unwrap();
    fs::remove_dir(&unfinished).unwrap();
    b.clock.advance(HOUR);
    let all = back_up_and_look(&b);
    assert!(went(&all, BackupFolder::First).says_something());
    assert_eq!(may_stay(&b), Vec::<String>::new());
    assert_eq!(place(&backups(&b), &sha), "aside");
}

/// Nothing stands in the way of the look, and files that nobody needs stay all the same: one
/// that is on the Mac only by name, one that isn't what its name says, one that is locked.
/// The trash's day isn't true for those either, so it says so.
#[test]
fn the_trash_says_when_files_stay_although_nothing_is_in_the_way() {
    let may_stay = |b: &Bench| b.store.trashed().unwrap().files_may_stay_longer;

    // Only by name.
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"its content is somewhere else");
    let content = kept(&backups(&b), &sha);
    let by_name = |path: &Path| is_at(path, &content);
    two_days_go_by(&b);
    b.store
        .back_up_meddled(&Meddle {
            only_by_name: &by_name,
            ..Meddle::NOT
        })
        .unwrap();
    assert!(!first.dir.exists());
    let look = went(&b.store.take_let_go(), BackupFolder::First);
    assert_eq!((look.only_by_name, look.nothing_because), (1, None));
    assert_eq!(
        may_stay(&b),
        [
            "some that no backup needs any more are in the backup folder only by name (1), and \
          what is in them is somewhere else, as in iCloud Drive. Let the Mac download the \
          folders files and set-aside there, and they go."
        ]
    );
    // With it here, it goes its way, and nothing is said any more.
    b.clock.advance(HOUR);
    back_up(&b);
    assert_eq!(place(&backups(&b), &sha), "aside");
    assert_eq!(may_stay(&b), Vec::<String>::new());

    // Not what its name says.
    let b = Bench::quick();
    let (_, first) = only_the_first_backup_needs(&b, b"so that there is a look");
    let wrong = hash(b"what its name says");
    plant(&kept(&backups(&b), &wrong), b"something else");
    let look = went(&the_first_backup_goes(&b, &first), BackupFolder::First);
    assert_eq!(look.not_themselves, 1, "{look:?}");
    assert_eq!(
        may_stay(&b),
        [
            "some in the backup folder that no backup needs any more aren't what their names say \
          (1), so Nonlinear leaves them where they are, in the folders files and set-aside \
          there. Take them out if you don't need them."
        ]
    );

    #[cfg(target_os = "macos")]
    one_that_is_locked_stays_and_that_is_said();
}

/// Locked in the Finder, which only the Mac knows.
#[cfg(target_os = "macos")]
fn one_that_is_locked_stays_and_that_is_said() {
    let chflags = |flag: &str, path: &Path| {
        let done = std::process::Command::new("/usr/bin/chflags")
            .arg(flag)
            .arg(path)
            .status();
        assert!(done.unwrap().success());
    };
    let may_stay = |b: &Bench| b.store.trashed().unwrap().files_may_stay_longer;
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"locked in the Finder");
    let locked = kept(&backups(&b), &sha);
    chflags("uchg", &locked);
    let look = went(&the_first_backup_goes(&b, &first), BackupFolder::First);
    let said = may_stay(&b);
    chflags("nouchg", &locked);
    assert_eq!((look.failed, look.set_aside), (1, 0), "{look:?}");
    assert_eq!(
        said,
        [
            "Nonlinear couldn't move or remove some that no backup needs any more in the backup \
          folder (1). It tries again with the next backup. If this stays, look whether they \
          are locked."
        ]
    );
}

/// Each thing that can stand in the way has a sentence that says what to do.
#[test]
fn each_copy_that_stands_in_the_way_is_named_with_what_to_do() {
    let cases: [(&str, &str, &str); 3] = [
        (
            "backups/2020-01-01T00-00-00Z/nonlinear.db",
            "",
            "a backup in the backup folder can't be read: 2020-01-01T00-00-00Z. Take it out if \
             you don't need it, and they go. Else they stay until that backup goes by itself.",
        ),
        (
            "before-upgrade-1.db",
            "",
            "a copy of the database from before an upgrade can't be read: before-upgrade-1.db \
             in the data folder. Take it out if you don't need it, and they go.",
        ),
        (
            "before-start/4/nonlinear.db",
            "",
            "a copy of the database from before a start can't be read: the folder 4 in the \
             folder before-start of the data folder. Take it out if you don't need it, and \
             they go.",
        ),
    ];
    for (file, _, says) in cases {
        let b = Bench::quick();
        let (_, first) = only_the_first_backup_needs(&b, b"something is in the way");
        let _stays = garbage(b.dir.path().join(file));
        the_first_backup_goes(&b, &first);
        assert_eq!(b.store.trashed().unwrap().files_may_stay_longer, [says]);
    }
}

#[test]
fn a_backup_that_was_changed_since_the_last_look_is_read_again() {
    let b = Bench::quick();
    let (sha, first) = only_the_first_backup_needs(&b, b"needed by a backup that changed");
    let older = database_that_needs(&first);
    // A round that reads every backup.
    b.clock.advance(HOUR);
    let made = back_up(&b);
    b.store.let_go_now();
    // Another database is in the place of one of them.
    fs::write(made.dir.join("nonlinear.db"), older).unwrap();
    b.clock.advance(-HOUR);
    let all = the_first_backup_goes(&b, &first);
    assert_eq!(went(&all, BackupFolder::First).set_aside, 0, "{all:?}");
    assert_eq!(place(&backups(&b), &sha), "kept");
}

// ---- Whatever happens, every backup can be put back ----

#[derive(Debug, Clone)]
enum Step {
    Attach(u8),
    /// A draft names it, or none does any more.
    Draft(Option<u8>),
    Remove(usize),
    Trash(usize),
    BackUp,
    Wait(Ms),
}

fn step() -> impl Strategy<Value = Step> {
    prop_oneof![
        3 => (0..6u8).prop_map(Step::Attach),
        2 => prop::option::of(0..8u8).prop_map(Step::Draft),
        3 => (0..8usize).prop_map(Step::Remove),
        1 => (0..8usize).prop_map(Step::Trash),
        6 => Just(Step::BackUp),
        6 => prop_oneof![
            Just(MINUTE),
            Just(HOUR),
            Just(5 * HOUR),
            Just(DAY),
            Just(2 * DAY + MINUTE),
            Just(40 * DAY)
        ]
        .prop_map(Step::Wait),
    ]
}

/// What the copies of the database need in a backup folder: its backups, and the database
/// that is open.
fn needed_in(b: &Bench, top: &Path) -> BTreeSet<String> {
    let mut needed = named_in(&b.dir.path().join("nonlinear.db"));
    for snapshot in backups_in(top) {
        needed.extend(named_in_as_it_is(&snapshot.join("nonlinear.db")));
    }
    needed
}

/// Every backup in both folders still has all its files where a backup is put back from,
/// whole, and nothing is kept there that nobody needs. And the oldest backup of each folder
/// is really put back: that one has the files that the others need least. With `all`, every
/// one of them is.
///
/// Putting one back waits for the disk many times, so doing it for each of them after each
/// step would take minutes.
fn all_is_there(b: &Bench, second: &Path, ever: &BTreeSet<String>, all: bool) {
    for top in [backups(b), second.to_owned()] {
        let mut snapshots = backups_in(&top);
        snapshots.sort();
        for snapshot in &snapshots {
            for sha in named_in_as_it_is(&snapshot.join("nonlinear.db")) {
                assert_eq!(place(&top, &sha), "kept", "{sha} of {snapshot:?}");
                assert_eq!(hash(&fs::read(kept(&top, &sha)).unwrap()), sha);
            }
        }
        let needed = needed_in(b, &top);
        for sha in ever.difference(&needed) {
            // Both, if it was attached again while it was set aside: then the one that is set
            // aside goes first.
            assert_ne!(place(&top, sha), "kept", "nobody needs {sha} in {top:?}");
        }
        let many = if all { snapshots.len() } else { 1 };
        for snapshot in snapshots.iter().take(many) {
            can_be_put_back_whole(snapshot);
        }
    }
}

proptest! {
    #![proptest_config(ProptestConfig {
        max_shrink_iters: 8,
        ..common::proptest_cases(3)
    })]

    #[test]
    fn a_backup_from_before_can_be_put_back_with_all_its_files_after_every_step(
        steps in prop::collection::vec(step(), 1..22)
    ) {
        let b = Bench::quick();
        let (_keep, second) = second_folder(&b);
        let issue = b.issue("With files");
        let mut files: Vec<i64> = Vec::new();
        let mut ever = BTreeSet::new();
        let mut attached = 0;
        for step in steps {
            match step {
                Step::Attach(content) => {
                    // The same content comes again under other names, and every second one is
                    // a new version of the file before it, if that is still there.
                    let name = format!("file-{}.txt", attached / 2);
                    attached += 1;
                    let content = format!("content number {content}");
                    let file = attach(&b, &owner_ctx(), &issue, &name, content.as_bytes());
                    if !files.contains(&file) {
                        files.push(file);
                    }
                    ever.insert(hash(content.as_bytes()));
                }
                Step::Draft(Some(content)) => {
                    let content = format!("content number {content}");
                    ever.insert(draft_with_file(&b.store, content.as_bytes()));
                }
                Step::Draft(None) => put_draft_away(&b.store),
                Step::Trash(which) if !files.is_empty() => {
                    let file = files[which % files.len()];
                    let _ = b.store.trash(&owner_ctx(), TrashKind::File, &file.to_string());
                }
                Step::Remove(which) if !files.is_empty() => {
                    let file = files.remove(which % files.len());
                    let _ = b.store.trash(&owner_ctx(), TrashKind::File, &file.to_string());
                    // A draft can still name the same contents. Then they stay, and it isn't
                    // finished before the draft is gone.
                    let these = shown(&b.store, &these(&[(TrashKind::File, &file)]));
                    let emptied = b.store.empty_trash(&owner_ctx(), &these).unwrap();
                    prop_assert_eq!(emptied.removed, 1);
                }
                Step::Trash(_) | Step::Remove(_) => {}
                Step::BackUp => {
                    b.store.back_up().unwrap();
                    for one in b.store.take_let_go() {
                        prop_assert_eq!(one.nothing_because, None);
                        prop_assert_eq!(one.failed, 0);
                    }
                    // Nothing else changes anything in a backup folder.
                    all_is_there(&b, &second, &ever, false);
                }
                Step::Wait(ms) => b.clock.advance(ms),
            }
        }
        // In the end nothing is left of what nobody needs. Whatever no copy needs from now
        // on is gone two days later: one day set aside, and one more if it was in both places.
        put_draft_away(&b.store);
        for file in files {
            let _ = b.store.trash(&owner_ctx(), TrashKind::File, &file.to_string());
            // As above: what was sent for a draft is kept for a while after the draft is gone.
            let these = shown(&b.store, &these(&[(TrashKind::File, &file)]));
            let emptied = b.store.empty_trash(&owner_ctx(), &these).unwrap();
            prop_assert_eq!(emptied.removed, 1);
        }
        b.store.back_up().unwrap();
        all_is_there(&b, &second, &ever, true);
        let unneeded = [backups(&b), second.clone()].map(|top| {
            let needed = needed_in(&b, &top);
            let unneeded: BTreeSet<String> = ever.difference(&needed).cloned().collect();
            (top, unneeded)
        });
        for _ in 0..2 {
            b.clock.advance(DAY + MINUTE);
            b.store.back_up().unwrap();
            all_is_there(&b, &second, &ever, false);
        }
        for (top, unneeded) in unneeded {
            for sha in unneeded {
                prop_assert_eq!(place(&top, &sha), "gone", "{} in {:?}", sha, top);
            }
        }
    }
}

#[test]
fn a_pause_reports_what_moved_and_keeps_the_warning() {
    let b = Bench::quick();
    let top = backups(&b);
    plant(&kept(&top, &hash(b"unchanged")), b"changed");
    back_up(&b);
    let warning = b.store.files_may_stay_longer();
    assert!(!warning.is_empty());
    fs::remove_file(kept(&top, &hash(b"unchanged"))).unwrap();
    let sha = hash(b"one");
    plant(&kept(&top, &sha), b"one");
    b.store
        .back_up_with_cleanup(|| place(&top, &sha) == "kept")
        .unwrap();
    let moved = went(&b.store.take_let_go(), BackupFolder::First);
    assert_eq!(moved.set_aside, 1);
    assert!(moved.says_something());
    assert_eq!(b.store.files_may_stay_longer(), warning);
}

#[test]
fn the_warning_goes_with_the_second_folder() {
    for replace in [false, true] {
        let b = Bench::quick();
        let (_disk, top) = second_folder(&b);
        plant(&kept(&top, &hash(b"unchanged")), b"changed");
        back_up(&b);
        assert_eq!(b.store.files_may_stay_longer().len(), 1);
        let other = TempDir::new().unwrap();
        let from = b.store.second_folder().unwrap().unwrap().chosen;
        b.store
            .set_second_backup_folder(&owner_ctx(), replace.then_some(other.path()), Some(&from))
            .unwrap();
        assert!(b.store.files_may_stay_longer().is_empty());
    }
}

#[test]
fn a_folder_in_the_cloud_needs_downloading() {
    let b = Bench::quick();
    let top = backups(&b);
    for name in ["files", "set-aside", "set-aside/files"] {
        let folder = top.join(name);
        fs::create_dir_all(&folder).unwrap();
        let all = b.store.let_go_with(&Meddle {
            only_by_name: &|path| is_at(path, &folder),
            ..Meddle::NOT
        });
        let look = went(&all, BackupFolder::First);
        assert_eq!(
            look.nothing_because,
            Some(Doubt::OnlyByName(CopyOf::Backup))
        );
        assert!(look.for_the_owner.unwrap().contains("download"));
    }
}

#[test]
fn a_slow_second_copy_keeps_its_source_and_files() {
    let b = Bench::quick();
    let (_disk, second) = second_folder(&b);
    let (file, sha) = attached(&b, b"still being copied");
    let saw_second = std::cell::Cell::new(false);
    let first = b
        .store
        .back_up_with(|copy| {
            if is_at(copy.parent().unwrap(), &second) {
                saw_second.set(true);
                b.clock.advance(MINUTE);
                removed_for_good(&b, file);
                back_up(&b);
                two_days_go_by(&b);
                back_up(&b);
                assert_eq!(place(&backups(&b), &sha), "kept");
            }
        })
        .unwrap();
    assert!(saw_second.get());
    assert!(first.dir.exists());
    assert_eq!(place(&second, &sha), "kept");
    can_be_put_back_whole(&second.join(first.dir.file_name().unwrap()));
}

#[test]
fn neither_a_backup_nor_a_restore_takes_a_file_through_a_link_to_set_aside() {
    let b = Bench::quick();
    let (_, sha) = attached(&b, b"somebody else's copy");
    let outside = TempDir::new().unwrap();
    let other = kept(outside.path(), &sha);
    plant(&other, b"somebody else's copy");
    let top = backups(&b);
    fs::create_dir_all(&top).unwrap();
    symlink(outside.path(), top.join("set-aside")).unwrap();
    let copy = back_up(&b);
    let untouched = other.exists();
    fs::remove_file(kept(&top, &sha)).unwrap();
    plant(&other, b"somebody else's copy");
    let restored = restore_into(&copy.dir, &outside.path().join("restored")).unwrap();
    assert_eq!((untouched, restored.missing.len()), (true, 1));
}

#[test]
fn a_late_look_at_the_old_folder_cannot_bring_its_warning_back() {
    let b = Bench::quick();
    let (_disk, top) = second_folder(&b);
    let from = b.store.second_folder().unwrap().unwrap().chosen;
    plant(&kept(&top, &hash(b"unchanged")), b"changed");
    b.store
        .back_up_meddled(&Meddle {
            before: &|folder, step| {
                if folder == BackupFolder::Second && step == LetGoStep::Known {
                    b.store
                        .set_second_backup_folder(&owner_ctx(), None, Some(&from))
                        .unwrap();
                }
            },
            ..Meddle::NOT
        })
        .unwrap();
    assert!(b.store.second_folder().unwrap().is_none());
    assert!(b.store.files_may_stay_longer().is_empty());
}

#[test]
fn unfinished_steps_go_even_when_the_second_folder_has_its_instructions() {
    let b = Bench::new();
    let (_keep, second) = second_folder(&b);
    back_up(&b);
    let text = second.join("READ ME.txt");
    fs::write(&text, b"kept by hand").unwrap();
    let left = second.join(".nonlinear-unfinished-0123456789abcdefghijklmnopqrstuv");
    fs::write(&left, b"unfinished").unwrap();
    back_up(&b);
    assert!(!left.exists());
    assert_eq!(fs::read(text).unwrap(), b"kept by hand");
}

#[test]
fn reading_the_second_folder_cannot_start_a_scratch_copy_after_release() {
    let b = Bench::new();
    let (_keep, second) = second_folder(&b);
    let (sha, first) = only_the_first_backup_needs(&b, b"in the log");
    let copy = copy_with_a_log(&b, &first, &sha);
    let copies = File::open(b.dir.path().join("before-start")).unwrap();
    for folder in backups_in(&second) {
        set_time(&folder.join("nonlinear.db"), DAY);
    }
    let stopped = std::cell::Cell::new(false);
    b.store.let_go_with(&Meddle {
        before: &|folder, step| {
            if folder == BackupFolder::Second && step == LetGoStep::CopyRead && !stopped.get() {
                // It will have to read the log again. Even making and removing a scratch
                // folder would change the time on its parent.
                set_time(&copy.join("nonlinear.db"), DAY);
                copies.set_modified(SystemTime::UNIX_EPOCH).unwrap();
                stopped.set(b.store.end_without_waiting());
            }
        },
        ..Meddle::NOT
    });
    assert!(stopped.get());
    assert_eq!(
        copies.metadata().unwrap().modified().unwrap(),
        SystemTime::UNIX_EPOCH
    );
}

#[test]
fn moving_the_folder_on_the_last_read_is_not_a_locked_file() {
    let b = Bench::new();
    let (_keep, top) = second_folder(&b);
    plant(&kept(&top, &hash(b"one")), b"one");
    let all = b.store.let_go_with(&Meddle {
        before: &|folder, step| {
            if folder == BackupFolder::Second && step == LetGoStep::Read {
                fs::rename(&top, top.with_file_name("away")).unwrap();
                fs::create_dir(&top).unwrap();
            }
        },
        ..Meddle::NOT
    });
    assert_eq!(doubt(&all, BackupFolder::Second), Some(Doubt::Moved));
    assert_eq!(went(&all, BackupFolder::Second).failed, 0);
}
