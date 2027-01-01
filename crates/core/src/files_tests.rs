//! What only the inside of `files.rs` can reach: a small limit in place of the
//! real one, and failures that can't be brought about from outside.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::{self, File, Permissions};
use std::io::{self, ErrorKind, Read};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::sync::Mutex;
use std::sync::mpsc::channel;
use std::thread;
use std::time::Duration;

use tempfile::TempDir;

use super::{
    UntilTrouble, copy_still, each_read_once, kept_at, opened_after_clearing, save, write_failed,
    written_at,
};
use crate::testing::{Bench, owner_ctx};
use crate::{CoreError, NewFile};

/// Endless, and counts what was taken from it.
struct Endless(u64);

impl Read for Endless {
    fn read(&mut self, piece: &mut [u8]) -> io::Result<usize> {
        piece.fill(b'x');
        self.0 += piece.len() as u64;
        Ok(piece.len())
    }
}

fn set_mode(path: &Path, mode: u32) {
    fs::set_permissions(path, Permissions::from_mode(mode)).unwrap();
}

fn entries(dir: &Path) -> usize {
    fs::read_dir(dir).unwrap().count()
}

#[test]
fn a_file_over_the_limit_is_refused_and_leaves_nothing_behind() {
    let dir = TempDir::new().unwrap();
    let mut endless = Endless(0);
    let message = save(dir.path(), &mut endless, 1599, &Mutex::default(), |_, _| {
        Ok(None)
    })
    .unwrap_err()
    .to_string();
    assert!(message.contains("too big"), "{message}");
    assert!(message.contains("1.5 KB"), "{message}");
    // It stops at the first byte over.
    assert_eq!(endless.0, 1600);
    let files = dir.path().join("files");
    assert_eq!(entries(&files.join("tmp")), 0);
    assert_eq!(entries(&files), 1, "only the folder for unfinished copies");
}

/// Interrupted, then gives a little, then fails.
struct Breaks(u8);

impl Read for Breaks {
    fn read(&mut self, piece: &mut [u8]) -> io::Result<usize> {
        self.0 += 1;
        match self.0 {
            1 => Err(ErrorKind::Interrupted.into()),
            2 => {
                piece[..3].copy_from_slice(b"abc");
                Ok(3)
            }
            _ => Err(io::Error::other("the disk")),
        }
    }
}

#[test]
fn reading_a_kept_file_ends_where_it_fails() {
    let mut read = Vec::new();
    UntilTrouble(Breaks(0)).read_to_end(&mut read).unwrap();
    assert_eq!(read, b"abc");
}

#[test]
fn a_file_of_exactly_the_limit_is_kept() {
    let dir = TempDir::new().unwrap();
    let (_, size) = save(
        dir.path(),
        &b"0123456789"[..],
        10,
        &Mutex::default(),
        |_, _| Ok(None),
    )
    .unwrap();
    assert_eq!(size, 10);
}

#[test]
#[ignore = "measures the wait before a download, with up to 2 GB in the temporary folder"]
fn time_before_a_file_can_be_sent() {
    for bytes in [100_000_000, 2_000_000_000] {
        let b = Bench::quick();
        // The larger file is over the limit for an upload.
        let (sha, size) = save(
            b.dir.path(),
            Endless(0).take(bytes),
            bytes,
            &b.store.naming,
            |_, _| Ok(None),
        )
        .unwrap();
        assert_eq!(size, bytes);
        for turn in 1..=3 {
            let start = std::time::Instant::now();
            b.store.blob_path(&sha).unwrap();
            eprintln!("{bytes} bytes, look {turn}: {:?}", start.elapsed());
        }
        fs::remove_file(super::kept_at(b.dir.path(), &sha).unwrap()).unwrap();
    }
}

#[test]
fn an_unchanged_file_is_read_once_until_it_is_in_doubt() {
    let b = Bench::quick();
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
    let path = b.store.blob_path(&sha).unwrap();
    // Its name and time can still be read. Opening it again would fail.
    set_mode(&path, 0o000);
    assert_eq!(b.store.blob_path(&sha).unwrap(), path);
    assert!(!super::is_whole(b.dir.path(), &sha));
    b.store.note_doubted(&sha);
    assert!(b.store.blob_path(&sha).is_err());
    set_mode(&path, 0o600);
}

#[test]
fn a_change_of_size_time_or_file_number_needs_another_read() {
    let b = Bench::quick();
    for change in ["size", "time", "number"] {
        let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
        let path = b.store.blob_path(&sha).unwrap();
        let time = path.metadata().unwrap().modified().unwrap();
        if change == "number" {
            fs::rename(&path, b.dir.path().join("old")).unwrap();
        }
        fs::write(&path, if change == "size" { "bad" } else { "wrong" }).unwrap();
        let now = if change == "time" {
            time + Duration::from_secs(10)
        } else {
            time
        };
        crate::sent::set_time(&path, now).unwrap();
        assert!(b.store.blob_path(&sha).is_err(), "{change}");
    }
}

#[test]
fn a_backup_reads_even_a_file_that_still_looks_the_same_and_forgets_the_check() {
    let b = Bench::quick();
    let id = b.issue("one");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
    b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    let path = b.store.blob_path(&sha).unwrap();
    let time = path.metadata().unwrap().modified().unwrap();
    fs::write(&path, "wrong").unwrap();
    crate::sent::set_time(&path, time).unwrap();
    b.store.back_up().unwrap();
    assert!(matches!(
        b.store.blob_for(crate::Actor::Owner, &sha, false),
        Err(CoreError::DamagedFile(_))
    ));
}

#[test]
fn a_full_disk_and_a_closed_folder_are_said_in_the_usual_words() {
    let dir = Path::new("/data");
    for kind in [ErrorKind::StorageFull, ErrorKind::QuotaExceeded] {
        let message = write_failed(dir, io::Error::from(kind)).to_string();
        assert_eq!(message, crate::error::DISK_FULL);
    }
    let message = write_failed(dir, io::Error::from(ErrorKind::PermissionDenied));
    assert_eq!(message.to_string(), crate::error::cant_write(dir));

    let top = TempDir::new().unwrap();
    let dir = top.path().join("is a link");
    fs::create_dir(&dir).unwrap();
    let files = dir.join("files");
    fs::write(&files, "").unwrap();
    let error = super::real_folder(&dir, &files, &files.metadata().unwrap()).unwrap_err();
    assert_eq!(
        super::PutBackWhy::from_core_error(&error),
        super::PutBackWhy::NotAFolder
    );
}

/// A data folder with an unfinished copy in it, which stands in for a full disk
/// when opening is made to fail while it is there.
fn with_a_leftover() -> (TempDir, std::path::PathBuf) {
    let dir = TempDir::new().unwrap();
    fs::create_dir_all(dir.path().join("files/tmp")).unwrap();
    let left = dir.path().join("files/tmp/save-one");
    fs::write(&left, "half").unwrap();
    (dir, left)
}

#[test]
fn a_store_that_cant_open_is_tried_again_without_the_leftovers() {
    let (dir, left) = with_a_leftover();
    let mut tries = 0;
    let opened = opened_after_clearing(dir.path(), || {
        tries += 1;
        if left.exists() {
            return Err(CoreError::Internal("full".into()));
        }
        Ok(tries)
    });
    assert_eq!(opened.unwrap(), 2);
}

#[test]
fn a_store_is_tried_twice_at_most() {
    let (dir, _) = with_a_leftover();
    let mut tries = 0;
    let opened: Result<(), _> = opened_after_clearing(dir.path(), || {
        tries += 1;
        Err(CoreError::Internal("full".into()))
    });
    assert!(opened.is_err());
    assert_eq!(tries, 2);
}

#[test]
fn a_store_is_not_tried_again_when_clearing_took_nothing_away() {
    // Nothing there to clear, and then a copy that is in a closed folder.
    for closed in [false, true] {
        let (dir, left) = with_a_leftover();
        let tmp = dir.path().join("files/tmp");
        if closed {
            set_mode(&tmp, 0o500);
        } else {
            fs::rename(&left, dir.path().join("elsewhere")).unwrap();
        }
        let mut tries = 0;
        let opened: Result<(), _> = opened_after_clearing(dir.path(), || {
            tries += 1;
            Err(CoreError::Internal(format!("try {tries}")))
        });
        set_mode(&tmp, 0o700);
        assert_eq!(tries, 1, "closed: {closed}");
        assert_eq!(opened.unwrap_err().to_string(), "try 1");
    }
}

#[test]
fn a_store_that_is_refused_is_not_tried_again_and_nothing_is_cleared() {
    let (dir, left) = with_a_leftover();
    let mut tries = 0;
    let opened: Result<(), _> = opened_after_clearing(dir.path(), || {
        tries += 1;
        Err(CoreError::Invalid("newer".into()))
    });
    assert!(opened.is_err());
    assert_eq!(tries, 1);
    assert!(left.exists());
}

/// Two people send the same file at the same moment. If the note were about the one that isn't
/// there, nobody would ever take the other one away.
#[test]
fn if_two_send_the_same_file_the_note_is_about_the_one_that_is_there() {
    let b = Bench::quick();
    let (store, ctx) = (&b.store, &owner_ctx());
    let send = |then: &dyn Fn()| {
        let note = |sha: &str, written| {
            let theirs = store.note_sent(ctx, sha, written, false)?;
            then();
            Ok(theirs)
        };
        save(store.dir(), &b"The same"[..], 100, &store.naming, note).unwrap()
    };
    let (between, first_is_between) = channel();
    let (done, second_is_done) = channel();
    let (sha, _) = thread::scope(|s| {
        s.spawn(|| {
            let first_is_between = first_is_between;
            first_is_between
                .recv_timeout(Duration::from_secs(60))
                .unwrap();
            send(&|| ());
            done.send(()).unwrap();
        });
        // Its note is there, and its file has no name yet.
        send(&|| {
            between.send(()).unwrap();
            // Long enough for the second one, if it doesn't have to wait.
            let _ = second_is_done.recv_timeout(Duration::from_millis(100));
            // Whoever takes files away can go on in any case.
            store.while_nobody_writes(|_| Ok(())).unwrap();
        })
    });
    let sql = "SELECT written FROM sent_files WHERE sha = ?1";
    let noted = store.read(|conn| Ok(conn.query_row(sql, [&sha], |r| r.get(0))?));
    assert_eq!(written_at(store.dir(), &sha), Some(noted.unwrap()));
    // So it goes after a day, as every other one that nobody attaches.
    b.clock.advance(24 * 60 * 60_000);
    store.forget_unattached().unwrap();
    assert_eq!(written_at(store.dir(), &sha), None);
}

#[test]
fn the_pause_waits_for_an_upload_to_get_its_name() {
    let b = Bench::new();
    let store = &b.store;
    let (tell, done) = channel();
    thread::scope(|threads| {
        let note = |sha: &str, written| {
            let theirs = store.note_sent(&owner_ctx(), sha, written, false)?;
            threads.spawn(move || {
                let (paused, _) = store.take_no_changes().unwrap();
                assert!(tell.send(paused).is_ok());
            });
            let since = std::time::Instant::now();
            while !store.is_going_back() {
                assert!(since.elapsed() < Duration::from_secs(10));
                thread::yield_now();
            }
            assert!(matches!(
                done.recv_timeout(Duration::from_millis(100)),
                Err(std::sync::mpsc::RecvTimeoutError::Timeout)
            ));
            Ok(theirs)
        };
        let (sha, _) = save(store.dir(), &b"sent"[..], 10, &store.naming, note).unwrap();
        done.recv_timeout(Duration::from_secs(10)).unwrap();
        assert_eq!(fs::read(store.blob_path(&sha).unwrap()).unwrap(), b"sent");
    });
}

/// A file that a new issue has under several names is read once. Reading it is what takes
/// time, and the change that files the issue waits for it.
#[test]
fn a_file_under_several_names_is_read_once() {
    let file = |name: &str, sha: &str| NewFile {
        name: name.into(),
        sha: sha.into(),
    };
    let files = [
        file("a", "one"),
        file("b", "two"),
        file("c", "one"),
        file("d", "bad"),
        file("e", "bad"),
        file("f", "two"),
    ];
    let mut asked = Vec::new();
    let read = each_read_once(&files, |sha| {
        asked.push(sha.to_owned());
        match sha {
            "one" => Ok(Some(1)),
            "two" => Ok(None),
            _ => Err("It can't be read."),
        }
    });
    assert_eq!(asked, ["one", "two", "bad"]);
    // Each has what reading it gave. After one that failed nothing is filed, so the next
    // one with that hash only has to say nothing.
    let expected = [
        Ok(Some(1)),
        Ok(None),
        Ok(Some(1)),
        Err("It can't be read."),
        Ok(None),
        Ok(None),
    ];
    assert_eq!(read, expected);
}

#[test]
fn a_damaged_file_is_set_aside_by_renaming_when_hard_links_are_unsupported() {
    let dir = TempDir::new().unwrap();
    let files = dir.path().join("files");
    let part = files.join("ab");
    let aside = files.join("damaged");
    fs::create_dir_all(&part).unwrap();
    fs::create_dir_all(&aside).unwrap();
    let live = part.join("ab00");
    let dest = aside.join("ab00-12345678");
    fs::write(&live, b"damaged bytes").unwrap();

    let result = super::set_aside_with(
        dir.path(),
        &live,
        &aside,
        &dest,
        &super::sync_folder,
        |_, _| Err(io::Error::from(ErrorKind::Unsupported)),
    );
    assert!(result.is_ok(), "failed without hard links: {result:?}");
    assert_eq!(fs::read(&dest).unwrap(), b"damaged bytes");
    assert!(!live.exists());
}

#[test]
fn a_failed_last_sync_takes_back_both_ways_of_setting_a_file_aside() {
    for rename in [false, true] {
        let dir = TempDir::new().unwrap();
        let files = dir.path().join("files");
        let part = files.join("ab");
        let aside = files.join("damaged");
        fs::create_dir_all(&part).unwrap();
        fs::create_dir(&aside).unwrap();
        let live = part.join("ab00");
        let dest = aside.join("ab00-12345678");
        fs::write(&live, b"damaged bytes").unwrap();
        // Names below it still work, but the last folder can't be opened to sync it.
        set_mode(&files, 0o300);
        let result = super::set_aside_with(
            dir.path(),
            &live,
            &aside,
            &dest,
            &super::sync_folder,
            |from, to| {
                if rename {
                    Err(ErrorKind::Unsupported.into())
                } else {
                    fs::hard_link(from, to)
                }
            },
        );
        set_mode(&files, 0o700);
        assert!(result.is_err());
        assert_eq!(fs::read(&live).unwrap(), b"damaged bytes");
        assert!(!dest.exists());
    }
}

#[test]
fn a_file_attached_again_after_the_check_is_not_set_aside() {
    let b = Bench::quick();
    let id = b.issue("one");
    let send = || b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap().0;
    let sha = send();
    b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    let live = b.store.blob_path(&sha).unwrap();
    let copy = super::checked_copy(b.dir.path(), b.dir.path(), &sha, &|| Ok(()))
        .unwrap()
        .unwrap();
    fs::write(&live, "wrong").unwrap();
    let seen = super::check_kept(b.dir.path(), &sha).unwrap_err();
    // The owner sends the original while the backup waits to give its copy a name.
    b.store.attach(&owner_ctx(), &id, "a.txt", &send()).unwrap();
    let before = crate::home::identity(&live);
    let outcome = b.store.put_file_back(copy, &sha, seen).unwrap();
    assert_eq!(outcome, super::PutBack::Whole);
    assert_eq!(crate::home::identity(&live), before);
    assert!(super::damaged_copies(b.dir.path()).unwrap().is_empty());
}

#[test]
fn a_hash_in_large_letters_puts_the_file_back_under_its_usual_name() {
    let b = Bench::new();
    let id = b.issue("one");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
    b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    let live = b.store.blob_path(&sha).unwrap();
    let upper = sha.to_ascii_uppercase();
    let copy = super::checked_copy(b.dir.path(), b.dir.path(), &upper, &|| Ok(()))
        .unwrap()
        .unwrap();
    fs::write(&live, b"bad").unwrap();
    assert_eq!(
        b.store.put_file_back(copy, &upper, None),
        Ok(super::PutBack::Replaced)
    );
    assert_eq!(fs::read(live).unwrap(), b"right");
    assert!(super::damaged_copies(b.dir.path()).unwrap().contains(&sha));
}

#[test]
fn only_the_macs_file_beside_the_removed_copy_goes_with_it() {
    let b = Bench::quick();
    let aside = b.dir.path().join("files/damaged");
    fs::create_dir_all(&aside).unwrap();
    let sha = "a".repeat(64);
    let old = aside.join(format!("{sha}-12345678"));
    let own = aside.join(format!("._{sha}-12345678"));
    let other = aside.join(format!("._{sha}-87654321"));
    for path in [&old, &own, &other] {
        fs::write(path, b"kept").unwrap();
    }
    super::take_away_damaged(
        &b.store,
        [sha.as_str()].into_iter(),
        &b.store.before_pause(),
    )
    .unwrap();
    assert!(!old.exists());
    assert!(!own.exists());
    assert!(other.exists());
}

/// Minor 7 check 3: `put_file_back` itself refuses a paused or swapped data folder.
#[test]
fn put_file_back_refuses_a_swapped_or_paused_folder() {
    let b = Bench::new();
    let id = b.issue("one");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
    b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    let live = b.store.blob_path(&sha).unwrap();
    // Keep a good copy outside the data folder.
    let good = TempDir::new().unwrap();
    let good_folder = good.path().join("files").join(&sha[..2]);
    fs::create_dir_all(&good_folder).unwrap();
    fs::write(good_folder.join(&sha), b"right").unwrap();
    fs::write(&live, b"bad").unwrap();

    // Paused for going back.
    let copy = super::checked_copy(good.path(), b.dir.path(), &sha, &|| Ok(()))
        .unwrap()
        .unwrap();
    let (paused, _) = b.store.take_no_changes().unwrap();
    let outcome = b.store.put_file_back(copy, &sha, None);
    assert_eq!(outcome, Err(super::PutBackWhy::Stopped));
    assert_eq!(fs::read(&live).unwrap(), b"bad");
    drop(paused);

    // Swapped folder.
    let copy = super::checked_copy(good.path(), b.dir.path(), &sha, &|| Ok(()))
        .unwrap()
        .unwrap();
    let aside = TempDir::new().unwrap();
    let other = aside.path().join("other");
    fs::create_dir(&other).unwrap();
    fs::rename(b.dir.path(), aside.path().join("own")).unwrap();
    fs::rename(&other, b.dir.path()).unwrap();
    let outcome = b.store.put_file_back(copy, &sha, None);
    assert_eq!(outcome, Err(super::PutBackWhy::Stopped));
    let result = b.store.start_state(None).keep_file(
        &mut File::open(good_folder.join(&sha)).unwrap(),
        10,
        Some(1),
    );
    assert!(matches!(result, Err(CoreError::Stopping)), "{result:?}");
    assert_eq!(fs::read_dir(b.dir.path()).unwrap().count(), 0);
    fs::rename(b.dir.path(), aside.path().join("other")).unwrap();
    fs::rename(aside.path().join("own"), b.dir.path()).unwrap();
}

/// What becomes of the old damaged copy if giving the good one its name fails: before that, or
/// only after it.
#[test]
fn a_damaged_copy_goes_back_only_if_the_good_one_has_no_name() {
    let dir = TempDir::new().unwrap();
    let (path, dest) = (dir.path().join("live"), dir.path().join("old"));
    let read = |path: &Path| fs::read_to_string(path).ok();
    // The good one has the name. What was set aside is the last of the old one.
    fs::write(&path, "good").unwrap();
    fs::write(&dest, "bad").unwrap();
    super::back_from_aside(&path, &dest);
    assert_eq!(read(&path).as_deref(), Some("good"));
    assert_eq!(read(&dest).as_deref(), Some("bad"));
    // Nothing has it, as on a disk where the old one was renamed.
    fs::remove_file(&path).unwrap();
    super::back_from_aside(&path, &dest);
    assert_eq!(read(&path).as_deref(), Some("bad"));
    assert_eq!(read(&dest), None);
    // The old one has it, with a second name beside it.
    fs::hard_link(&path, &dest).unwrap();
    super::back_from_aside(&path, &dest);
    assert_eq!(read(&path).as_deref(), Some("bad"));
    assert_eq!(read(&dest), None);
}

#[test]
fn a_pause_also_stops_the_removal_of_damaged_copies() {
    let b = Bench::quick();
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"one"[..]).unwrap();
    let aside = b.dir.path().join("files/damaged");
    fs::create_dir(&aside).unwrap();
    let old = aside.join(format!("{sha}-12345678"));
    fs::write(&old, b"damaged").unwrap();
    let files = std::iter::once_with(|| {
        b.store.pause_removals(false);
        b.store.allow_removals();
        sha.as_str()
    });
    let result = super::take_away_damaged(&b.store, files, &b.store.before_pause());
    assert!(old.exists());
    assert!(matches!(result, Err(CoreError::GoingBack)), "{result:?}");
}

#[test]
fn a_pause_still_syncs_the_folder_of_a_file_already_taken_away() {
    for moved in [false, true] {
        let b = Bench::quick();
        let store = &b.store;
        let save = |words: &[u8]| store.save_blob(&owner_ctx(), words).unwrap().0;
        let (one, two) = (save(b"one"), save(b"two"));
        let first = store.blob_path(&one).unwrap();
        let second = store.blob_path(&two).unwrap();
        assert_ne!(first.parent(), second.parent());
        let files = [one.as_str(), two.as_str()].into_iter().map(|sha| {
            if sha == two {
                assert!(!first.exists());
                // Moving the first folder makes its sync observable as a disk error.
                if moved {
                    fs::rename(first.parent().unwrap(), b.dir.path().join("away")).unwrap();
                }
                store.pause_removals(false);
            }
            (sha, written_at(store.dir(), sha).unwrap())
        });
        let result = super::take_away(store, files, &store.before_pause());
        assert!(second.exists());
        if moved {
            assert!(matches!(result, Err(CoreError::Internal(_))), "{result:?}");
        } else {
            assert!(matches!(result, Err(CoreError::GoingBack)), "{result:?}");
        }
    }
}

#[test]
fn a_file_that_changed_while_it_was_copied_is_saved_again() {
    let dir = TempDir::new().unwrap();
    let file = dir.path().join("source");
    fs::write(&file, b"old").unwrap();
    let mut times = 0;
    let kept = copy_still(
        &mut Bench::quick().store.start_state(None),
        dir.path(),
        &mut File::open(&file).unwrap(),
        3,
        Some(3),
        || {
            times += 1;
            if times == 1 {
                fs::write(&file, b"new").unwrap();
            }
        },
    )
    .unwrap();
    assert_eq!(times, 2);
    let crate::file_states::Kept::File { sha, .. } = kept else {
        panic!()
    };
    assert_eq!(
        fs::read(kept_at(dir.path(), &sha).unwrap()).unwrap(),
        b"new"
    );
}

#[test]
fn a_file_that_never_holds_still_is_named_after_three_copies_and_the_rest_is_kept() {
    let dir = TempDir::new().unwrap();
    let file = dir.path().join("source");
    fs::write(&file, [0]).unwrap();
    let mut times = 0;
    let kept = copy_still(
        &mut Bench::quick().store.start_state(None),
        dir.path(),
        &mut File::open(&file).unwrap(),
        1,
        Some(3),
        || {
            times += 1;
            fs::write(&file, [times]).unwrap();
        },
    )
    .unwrap();
    assert_eq!(times, 3);
    assert_eq!(
        kept,
        crate::file_states::Kept::LeftOut(crate::file_states::StateLeftOut::BeingWritten)
    );
    let rest = copy_still(
        &mut Bench::quick().store.start_state(None),
        dir.path(),
        &mut File::open(&file).unwrap(),
        1,
        Some(3),
        || {},
    )
    .unwrap();
    assert!(matches!(
        rest,
        crate::file_states::Kept::File { size: 1, .. }
    ));
}

#[test]
fn a_file_that_grows_over_the_limit_during_the_last_copy_is_named_by_size() {
    let dir = TempDir::new().unwrap();
    let file = dir.path().join("source");
    fs::write(&file, b"a").unwrap();
    let kept = copy_still(
        &mut Bench::quick().store.start_state(None),
        dir.path(),
        &mut File::open(&file).unwrap(),
        1,
        Some(1),
        || fs::write(&file, b"ab").unwrap(),
    )
    .unwrap();
    assert_eq!(
        kept,
        crate::file_states::Kept::LeftOut(crate::file_states::StateLeftOut::TooBig { bytes: 2 })
    );
}

#[test]
fn a_start_clears_unfinished_state_files_without_following_links() {
    use std::os::unix::fs::symlink;
    let (dir, upload) = with_a_leftover();
    let tmp = dir.path().join("states/files/tmp");
    fs::create_dir_all(&tmp).unwrap();
    let state = tmp.join("save-half");
    fs::write(&state, "unfinished").unwrap();
    fs::write(tmp.join("mine"), "other").unwrap();
    let external = dir.path().join("elsewhere");
    fs::write(&external, "mine").unwrap();
    symlink(&external, tmp.join("save-link")).unwrap();
    opened_after_clearing(dir.path(), || Ok(())).unwrap();
    assert!(!upload.exists() && !state.exists());
    assert!(tmp.join("mine").exists() && tmp.join("save-link").is_symlink());
    let other = TempDir::new().unwrap();
    symlink(dir.path().join("states"), other.path().join("states")).unwrap();
    fs::write(&state, "other").unwrap();
    opened_after_clearing(other.path(), || Ok(())).unwrap();
    assert!(state.exists());
    fs::write(&upload, "upload").unwrap();
    let upgrade = crate::before_start::unfinished(dir.path(), b"upgrade").unwrap();
    let mut tries = 0;
    opened_after_clearing(dir.path(), || {
        tries += 1;
        if state.exists() || upload.exists() || upgrade.path().exists() {
            Err(crate::CantUse::UpgradeSpace {
                needed: "1 MB".into(),
                missing_log: false,
            }
            .because("full".into()))
        } else {
            Ok(())
        }
    })
    .unwrap();
    assert_eq!(tries, 2);
}

#[test]
fn a_stop_or_a_missing_folder_after_the_last_file_leaves_no_state() {
    use crate::file_states::{Entry, Kept, List, Why};
    for stopped in [true, false] {
        let b = Bench::quick();
        let store = &b.store;
        let path = b.dir.path().join("source");
        fs::write(&path, "data").unwrap();
        let mut save = store.start_state(None);
        let kept = save
            .keep_file(&mut File::open(&path).unwrap(), 20, Some(3))
            .unwrap();
        let Kept::File { ref sha, .. } = kept else {
            panic!()
        };
        let copy = store.state_path(sha, Some(4)).unwrap();
        let mut list = List::default();
        list.paths.insert("one".into(), Entry { kept, marks: None });
        if stopped {
            store.pause_removals(false);
            store.allow_removals();
        } else {
            fs::rename(copy.parent().unwrap(), b.dir.path().join("away")).unwrap();
        }
        let saved = save.remember("work", Why::First, None, &list);
        assert!(saved.is_err(), "{saved:?}");
        assert!(store.state_numbers("work").unwrap().is_empty());
    }
}

#[test]
fn a_pause_stops_a_waiting_state_copy_and_its_list() {
    use crate::file_states::Why;
    let b = Bench::quick();
    let store = &b.store;
    let path = b.dir.path().join("source");
    fs::write(&path, "data").unwrap();
    for list in [false, true] {
        let gate = store.naming.lock().unwrap();
        thread::scope(|s| {
            let (tx, rx) = channel();
            let path = &path;
            s.spawn(move || {
                let result = if list {
                    store
                        .start_state(None)
                        .remember("work", Why::First, None, &Default::default())
                        .map(drop)
                } else {
                    store
                        .start_state(None)
                        .keep_file(&mut File::open(path).unwrap(), 20, Some(3))
                        .map(drop)
                };
                tx.send(result).unwrap();
            });
            let early = rx.recv_timeout(Duration::from_millis(300));
            let restore = s.spawn(|| store.take_no_changes().unwrap().0);
            while !store.is_going_back() {
                thread::yield_now();
            }
            drop(gate);
            let _paused = restore.join().unwrap();
            assert!(early.is_err(), "a file was named while saving was paused");
            assert!(matches!(
                rx.recv_timeout(Duration::from_secs(5)),
                Ok(Err(CoreError::GoingBack))
            ));
        });
    }
}

#[test]
fn a_link_in_the_store_is_never_a_source_read_error() {
    let dir = TempDir::new().unwrap();
    let other = TempDir::new().unwrap();
    let path = dir.path().join("one");
    fs::write(&path, "one").unwrap();
    std::os::unix::fs::symlink(other.path(), dir.path().join("files")).unwrap();
    let saved = copy_still(
        &mut Bench::quick().store.start_state(None),
        dir.path(),
        &mut File::open(path).unwrap(),
        100,
        Some(3),
        || {},
    );
    assert!(saved.is_err(), "{saved:?}");
}

#[test]
fn the_deadline_also_holds_during_the_check_of_a_copy() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("one");
    fs::write(&path, "one").unwrap();
    let bench = Bench::quick();
    let expired = std::cell::Cell::new(false);
    let mut save = bench.store.start_state(None);
    save.check =
        Box::new(|| crate::file_states::in_time(expired.get().then(std::time::Instant::now)));
    let result = copy_still(
        &mut save,
        dir.path(),
        &mut File::open(path).unwrap(),
        100,
        Some(3),
        || expired.set(true),
    );
    assert!(expired.get() && result.is_err(), "{result:?}");
}

#[test]
fn a_file_that_shrank_after_passing_the_limit_is_tried_again() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("one");
    fs::write(&path, "ab").unwrap();
    let mut file = File::open(&path).unwrap();
    assert!(
        super::copy_and_hash(
            dir.path(),
            (&mut file).take(2),
            &mut io::sink(),
            u64::MAX,
            &|| Ok(())
        )
        .unwrap()
        .1 > 1
    );
    fs::write(path, "a").unwrap();
    assert_eq!(super::after_limit(&file, 1), None);
}

#[test]
fn checking_old_copies_stops_at_the_deadline() {
    let dir = TempDir::new().unwrap();
    let (copy, sha, size) = super::unfinished(dir.path(), &b"a"[..], 2, &|| Ok(())).unwrap();
    super::finish(dir.path(), copy, &sha, &|| Ok(())).unwrap();
    let files = [(sha.as_str(), size)];
    let mut bytes = 0;
    assert!(
        super::missing_from(
            dir.path(),
            files.into_iter(),
            &mut bytes,
            Default::default()
        )
        .unwrap()
        .is_empty()
    );
    assert_eq!(bytes, size);
    assert!(
        super::missing_from(
            dir.path(),
            files.into_iter(),
            &mut bytes,
            crate::file_states::SaveLimit {
                until: Some(std::time::Instant::now()),
                stop: None
            }
        )
        .is_err()
    );
}

#[test]
fn finishing_a_copy_after_release_leaves_both_paths_alone() {
    let dir = TempDir::new().unwrap();
    let files = dir.path().join("files");
    fs::create_dir(&files).unwrap();
    let copy = tempfile::NamedTempFile::new_in(&files).unwrap();
    let path = copy.path().to_owned();
    let stopped = || Err(CoreError::Stopping);
    assert!(super::finish(dir.path(), copy, &"a".repeat(64), &stopped).is_err());
    assert!(path.exists());
    assert!(!files.join("aa").exists());
}

#[test]
fn a_replacement_waiting_at_release_does_not_remove_the_next_runs_file() {
    let b = Bench::new();
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
    let copy = super::checked_copy(b.dir.path(), b.dir.path(), &sha, &|| Ok(()))
        .unwrap()
        .unwrap();
    let path = copy.path().to_owned();
    assert!(b.store.end_without_waiting());
    fs::write(&path, b"another run").unwrap();
    assert!(b.store.put_file_back(copy, &sha, None).is_err());
    assert_eq!(fs::read(path).unwrap(), b"another run");
}

#[test]
fn a_failed_rename_rechecks_who_owns_the_temporary_file() {
    let dir = TempDir::new().unwrap();
    let files = dir.path().join("files");
    fs::create_dir(&files).unwrap();
    let copy = tempfile::NamedTempFile::new_in(&files).unwrap();
    let path = copy.path().to_owned();
    let sha = "a".repeat(64);
    let folder = files.join("aa");
    let check = || {
        // The name is taken just before the rename. By the time that fails,
        // the temporary name belongs to another run.
        if folder.exists() && fs::create_dir(folder.join(&sha)).is_err() {
            return Err(CoreError::Stopping);
        }
        Ok(())
    };
    assert!(super::finish(dir.path(), copy, &sha, &check).is_err());
    assert!(path.exists());
}

#[test]
fn a_state_copy_never_removes_the_next_runs_temporary_file() {
    let b = Bench::quick();
    let dir = b.dir.path().join("states");
    fs::create_dir(&dir).unwrap();
    let path = b.dir.path().join("one");
    fs::write(&path, "one").unwrap();
    let mut other = None;
    let result = copy_still(
        &mut b.store.start_state(None),
        &dir,
        &mut File::open(path).unwrap(),
        100,
        Some(1),
        || {
            let tmp = fs::read_dir(dir.join("files/tmp"))
                .unwrap()
                .next()
                .unwrap()
                .unwrap()
                .path();
            assert!(b.store.end_without_waiting());
            fs::rename(&tmp, dir.join("old")).unwrap();
            fs::write(&tmp, "another run").unwrap();
            other = Some(tmp);
        },
    );
    assert!(matches!(result, Err(CoreError::Stopping)), "{result:?}");
    assert_eq!(fs::read(other.unwrap()).unwrap(), b"another run");
}

#[test]
fn an_import_numbers_the_file_inside_its_folder() {
    use crate::FileIn;
    for path in ["dir.v1/file", r"dir.v1\file"] {
        assert_eq!(FileIn::numbered_name(path, 2), "file-2");
    }
    for path in ["", ".", ".."] {
        assert_eq!(FileIn::numbered_name(path, 2), "File-2");
    }
    let name = FileIn::numbered_name(&format!("日.{}", "b".repeat(250)), 2);
    assert!(name.starts_with('日') && name.ends_with("-2") && name.len() <= 255);
}
