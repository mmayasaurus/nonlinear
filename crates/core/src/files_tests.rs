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
    UntilTrouble, copy_still, each_read_once, kept_at, opened_after_clearing, plain_size, save,
    write_failed, written_at,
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
    let message = save(dir.path(), &mut endless, 10, &Mutex::default(), |_, _| {
        Ok(None)
    })
    .unwrap_err()
    .to_string();
    assert!(message.contains("too big"), "{message}");
    assert!(message.contains("10 bytes"), "{message}");
    // It stops at the first byte over.
    assert_eq!(endless.0, 11);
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
fn a_full_disk_and_a_closed_folder_are_said_in_the_usual_words() {
    let dir = Path::new("/data");
    for kind in [ErrorKind::StorageFull, ErrorKind::QuotaExceeded] {
        let message = write_failed(dir, io::Error::from(kind)).to_string();
        assert_eq!(message, crate::error::DISK_FULL);
    }
    let message = write_failed(dir, io::Error::from(ErrorKind::PermissionDenied));
    assert_eq!(message.to_string(), crate::error::cant_write(dir));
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

#[test]
fn sizes_are_said_in_plain_words() {
    for (bytes, words) in [
        (0, "0 bytes"),
        (1, "1 byte"),
        (1023, "1023 bytes"),
        (1024, "1 KB"),
        (1536, "1.5 KB"),
        (1_048_575, "1 MB"),
        (5 * 1024 * 1024, "5 MB"),
        (super::MAX_FILE, "500 MB"),
        (3 * 1024 * 1024 * 1024, "3 GB"),
    ] {
        assert_eq!(plain_size(bytes), words, "{bytes}");
    }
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
            let _ = second_is_done.recv_timeout(Duration::from_secs(1));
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
        &Bench::quick().store,
        dir.path(),
        &mut File::open(&file).unwrap(),
        3,
        Some(3),
        None,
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
        &Bench::quick().store,
        dir.path(),
        &mut File::open(&file).unwrap(),
        1,
        Some(3),
        None,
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
        &Bench::quick().store,
        dir.path(),
        &mut File::open(&file).unwrap(),
        1,
        Some(3),
        None,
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
        &Bench::quick().store,
        dir.path(),
        &mut File::open(&file).unwrap(),
        1,
        Some(1),
        None,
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
    let mut tries = 0;
    opened_after_clearing(dir.path(), || {
        tries += 1;
        if state.exists() {
            Err(CoreError::Internal("full".into()))
        } else {
            Ok(())
        }
    })
    .unwrap();
    assert_eq!(tries, 2);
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
                        .remember_state("work", Why::First, None, &Default::default(), None)
                        .map(drop)
                } else {
                    store
                        .keep_state_file(&mut File::open(path).unwrap(), 20, Some(3), None)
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
        &Bench::quick().store,
        dir.path(),
        &mut File::open(path).unwrap(),
        100,
        Some(3),
        None,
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
    let end = std::time::Instant::now() + Duration::from_millis(100);
    let result = copy_still(
        &bench.store,
        dir.path(),
        &mut File::open(path).unwrap(),
        100,
        Some(3),
        Some(end),
        || thread::sleep(Duration::from_millis(110)),
    );
    assert!(result.is_err(), "{result:?}");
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
            None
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
    let (copy, sha, size) = super::unfinished(dir.path(), &b"a"[..], 2, None).unwrap();
    super::finish(dir.path(), copy, &sha).unwrap();
    let files = [(sha.as_str(), size)];
    assert!(super::all_kept(dir.path(), files.into_iter(), None));
    assert!(!super::all_kept(
        dir.path(),
        files.into_iter(),
        Some(std::time::Instant::now())
    ));
}
