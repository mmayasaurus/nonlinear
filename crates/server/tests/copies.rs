//! Copies of attachments, which the owner opens or sees in the Finder: where they are, what
//! the Mac knows about them, and what becomes of them.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs::{self, File, Permissions};
#[cfg(target_os = "macos")]
use std::io::Write;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::process::Command;

use common::open::{LONG, Open, files_in, open, until};
use nonlinear_server::{Answers, AskedOfMac};
use nonlinear_wire::CopyKind;
use serde_json::{Value, json};

const PICTURE: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR";
const SCRIPT: &[u8] = b"#!/bin/sh\ntouch /tmp/gone\n";
const ARCHIVE: &[u8] = b"PK\x03\x04\x14\0\0\0\0\0a whole project";
const LETTERS: &[u8] = b"Some plain words.\n";

fn on_file(what: &str, id: i64) -> Value {
    json!({ what: { "id": id } })
}

/// Where the copy is that the Mac was asked for last.
fn last_path(s: &Open) -> PathBuf {
    match s.desk.asked().pop() {
        Some(AskedOfMac::OpenFile { path } | AskedOfMac::ShowInFinder { path }) => path,
        other => panic!("{other:?}"),
    }
}

/// Opens an attachment, and gives back where its copy is.
fn opened(s: &Open, id: i64) -> PathBuf {
    s.asks(&on_file("open_file", id)).ok();
    last_path(s)
}

fn shown(s: &Open, id: i64) -> PathBuf {
    s.asks(&on_file("show_in_finder", id)).ok();
    last_path(s)
}

/// A new file on an issue of its own.
fn attached(s: &Open, name: &str, bytes: &[u8]) -> i64 {
    s.attach(&s.issue("one"), name, bytes)
}

/// Writes other words into a copy, as an editor does that the owner told to.
fn write_into(copy: &Path, words: &[u8]) {
    fs::set_permissions(copy, Permissions::from_mode(0o600)).unwrap();
    fs::write(copy, words).unwrap();
}

/// Copies a folder with everything in it, and all about that as it is.
fn copy_all(from: &Path, to: &Path) {
    let copied = Command::new("/bin/cp").arg("-Rp").args([from, to]).status();
    assert!(copied.unwrap().success());
}

fn mode(path: &Path) -> u32 {
    fs::symlink_metadata(path).unwrap().permissions().mode() & 0o777
}

#[test]
fn what_is_opened_is_a_copy_that_can_only_be_read() {
    let s = open();
    let kinds: &[(&str, &[u8], &str)] = &[
        ("photo.png", PICTURE, "photo.png"),
        ("Photo.PNG", PICTURE, "Photo.png"),
        ("a.b.jpeg", b"\xff\xd8\xff\xe0", "a.b.jpg"),
        ("a.gif", b"GIF89a", "a.gif"),
        ("a.webp", b"RIFF\0\0\0\0WEBPVP8 ", "a.webp"),
        ("a.heic", b"\0\0\0\x18ftypheic\0", "a.heic"),
        ("a.tif", b"II*\0", "a.tif"),
        ("a.tiff", b"II*\0", "a.tiff"),
        ("a.pdf", b"%PDF-1.7\n", "a.pdf"),
        ("a.txt", "W\u{f6}rter\n".as_bytes(), "a.txt"),
        ("empty.txt", b"", "empty.txt"),
        ("a.log", LETTERS, "a.log"),
        ("a.mp3", b"ID3\x04", "a.mp3"),
        ("b.mp3", b"\xff\xfb\x90\x64", "b.mp3"),
        ("a.wav", b"RIFF\0\0\0\0WAVEfmt ", "a.wav"),
        ("a.aif", b"FORM\0\0\0\0AIFFCOMM", "a.aif"),
        ("a.m4a", b"\0\0\0\x18ftypM4A \0", "a.m4a"),
        ("a.mp4", b"\0\0\0\x18ftypisom\0", "a.mp4"),
        ("a.mov", b"\0\0\0\x14ftypqt  \0", "a.mov"),
        // What would mean something to the Mac or to a program.
        ("a:b.png", PICTURE, "a-b.png"),
        ("-rf.png", PICTURE, "-rf.png"),
        ("$(id) `id` \"';&|.png", PICTURE, "$(id) `id` \"';&|.png"),
        ("..png", PICTURE, "_.png"),
    ];
    let copies = s.store.dir().join("copies");
    // Nobody needs the folder before that.
    assert!(!copies.exists());
    for (name, bytes, called) in kinds {
        let path = opened(&s, attached(&s, name, bytes));
        assert_eq!(path.file_name().unwrap().to_str(), Some(*called), "{name}");
        assert_eq!(fs::read(&path).unwrap(), *bytes, "{name}");
        // In a folder of its own among the copies: not in the Mac's temporary folder, where
        // programs may write that may write nowhere else.
        assert_eq!(path.parent().unwrap().parent().unwrap(), copies);
        assert_eq!(mode(&path), 0o400, "{name}");
        assert_eq!(mode(path.parent().unwrap()), 0o700);
    }
    assert_eq!(mode(&copies), 0o700);
    assert_eq!(fs::read_dir(&copies).unwrap().count(), kinds.len());
}

#[test]
fn a_file_with_the_longest_name_can_be_opened_and_shown() {
    let s = open();
    for (ending, bytes) in [
        ("tif", &b"II*\0"[..]),
        ("aif", b"FORM\0\0\0\0AIFFCOMM"),
        ("png", PICTURE),
        ("jpeg", b"\xff\xd8\xff\xe0"),
        ("heif", b"\0\0\0\x18ftypheic\0"),
    ] {
        let name = format!("{}.{ending}", "a".repeat(254 - ending.len()));
        assert_eq!(name.len(), 255);
        let id = attached(&s, &name, bytes);
        assert_eq!(fs::read(opened(&s, id)).unwrap(), bytes, "{ending}");
        assert_eq!(fs::read(shown(&s, id)).unwrap(), bytes, "{ending}");
    }
}

#[test]
fn opening_one_file_again_and_again_makes_no_more_copies() {
    let mut s = open();
    let issue = s.issue("one");
    let id = s.attach(&issue, "a.txt", LETTERS);
    let first = opened(&s, id);
    assert_eq!(opened(&s, id), first);
    assert_eq!(shown(&s, id), first);
    // Looked at more closely, because the Mac may have noted something about it.
    fs::set_permissions(&first, Permissions::from_mode(0o600)).unwrap();
    fs::set_permissions(&first, Permissions::from_mode(0o400)).unwrap();
    assert_eq!(opened(&s, id), first);

    // Somebody has written into it. That is theirs now, and the next copy is another one.
    write_into(&first, b"My own words now.\n");
    let second = opened(&s, id);
    assert_ne!(second, first);
    assert_eq!(fs::read(&second).unwrap(), LETTERS);

    // Nothing else tells it either: as many letters, and all about it as it was.
    let before = fs::metadata(&second).unwrap().modified().unwrap();
    write_into(&second, b"Some other words.\n");
    let file = File::options().write(true).open(&second).unwrap();
    file.set_modified(before).unwrap();
    fs::set_permissions(&second, Permissions::from_mode(0o400)).unwrap();
    let third = opened(&s, id);
    assert!(third != first && third != second);
    assert_eq!(fs::read(&third).unwrap(), LETTERS);

    // One that is gone is made again.
    fs::remove_file(&third).unwrap();
    assert_eq!(fs::read(opened(&s, id)).unwrap(), LETTERS);
    fs::rename(s.store.dir().join("copies"), s.dir.path().join("moved")).unwrap();
    assert_eq!(fs::read(opened(&s, id)).unwrap(), LETTERS);

    // An older version is another file.
    s.attach(&issue, "a.txt", b"Other words.\n");
    s.asks(&json!({ "open_file": { "id": id, "version": 1 } }))
        .ok();
    assert_eq!(fs::read(last_path(&s)).unwrap(), LETTERS);
    let last = opened(&s, id);
    assert_eq!(fs::read(&last).unwrap(), b"Other words.\n");
    // They go when the server does, and so does the folder.
    s.stop();
    assert!(!last.exists());
    assert!(!s.store.dir().join("copies").exists());
}

/// What the owner can do with a copy or beside it, and whether each is still there.
struct Work(Vec<(PathBuf, &'static [u8])>);

impl Work {
    fn on(s: &Open) -> Work {
        // Unpacked beside its archive, as the Finder does it.
        let archive = shown(s, attached(s, "project.zip", ARCHIVE));
        let project = archive.with_extension("");
        fs::create_dir(&project).unwrap();
        // Written into, to the same length.
        let changed = opened(s, attached(s, "changed.txt", LETTERS));
        // Given another name.
        let old = opened(s, attached(s, "photo.png", PICTURE));
        let named = old.with_file_name("holiday.png");
        fs::rename(old, &named).unwrap();
        // One that can be written into may be open in an editor.
        let unlocked = opened(s, attached(s, "unlocked.txt", LETTERS));
        fs::set_permissions(&unlocked, Permissions::from_mode(0o600)).unwrap();
        // Its folder was moved somewhere else, and a link to that was left.
        let moved = shown(s, attached(s, "moved.txt", LETTERS));
        let elsewhere = tempfile::Builder::new().tempdir_in(s.dir.path());
        let elsewhere = elsewhere.unwrap().keep().join("moved");
        fs::rename(moved.parent().unwrap(), &elsewhere).unwrap();
        symlink(&elsewhere, moved.parent().unwrap()).unwrap();
        // Something that was only put there.
        let top = s.store.dir().join("copies");
        fs::create_dir(top.join("mine")).unwrap();
        fs::create_dir(top.join("empty")).unwrap();
        let work: Vec<(PathBuf, &[u8])> = vec![
            (project.join("chapter.txt"), b"A whole afternoon.\n"),
            (changed.clone(), b"My own words now.\n"),
            (named, PICTURE),
            (unlocked, LETTERS),
            (moved, LETTERS),
            (top.join("mine/notes.txt"), LETTERS),
            (top.join("loose.txt"), LETTERS),
        ];
        write_into(&changed, b"My own words now.\n");
        for (path, words) in &work {
            if !path.exists() {
                fs::write(path, words).unwrap();
            }
        }
        Work(work)
    }

    /// All of it is there, and nothing else.
    fn is_there(&self, s: &Open) {
        let mut there = files_in(&s.store.dir().join("copies"));
        let mut work: Vec<_> = self
            .0
            .iter()
            .map(|(path, words)| (path.clone(), words.to_vec()))
            .collect();
        there.sort();
        work.sort();
        assert_eq!(there, work);
        assert!(s.store.dir().join("copies/empty").is_dir());
    }
}

#[test]
fn only_a_copy_that_nobody_touched_goes_when_the_server_does() {
    let mut s = open();
    let work = Work::on(&s);
    let untouched = [
        opened(&s, attached(&s, "a.txt", LETTERS)),
        shown(&s, attached(&s, "run.command", SCRIPT)),
    ];
    s.stop();
    work.is_there(&s);
    for copy in &untouched {
        assert!(!copy.parent().unwrap().exists());
    }
    // The log says how many there are, and not which.
    let said = "8 things stay in the folder \"copies\"";
    let log = s.lines.all().join("\n");
    assert!(log.contains(said), "{log}");
    for name in ["project", "changed", "holiday", "chapter", "mine", "empty"] {
        assert!(!log.contains(name), "{log}");
    }

    // Neither the next start nor the stop after it changes anything about that.
    let mut s = Open::on(s.leave(), CopyKind::Test, |_| ());
    work.is_there(&s);
    let again = opened(&s, attached(&s, "changed.txt", LETTERS));
    assert_eq!(fs::read(&again).unwrap(), LETTERS);
    s.stop();
    work.is_there(&s);
    assert!(s.lines.all().join("\n").contains(said));
}

#[test]
fn a_folder_of_the_owners_stays_whatever_it_is_called() {
    let mut s = open();
    let copies = s.store.dir().join("copies");
    let untouched = shown(&s, attached(&s, "a.txt", LETTERS));
    let hash = "0123456789abcdef0123456789abcdef";
    let mut work = Vec::new();
    for name in [
        "unfinished-novels",
        "unfinished-aB3x9Z",
        "unfinished-",
        "unfinished",
        ".unfinished-",
        ".unfinished-novels",
        &format!(".unfinished-{}", &hash[1..]),
        &format!(".unfinished-{hash}0"),
        &format!(".unfinished-{hash}-2"),
        &format!(".unfinished-{}", hash.replace('a', "A")),
        &format!(".unfinished-{}", hash.replace('a', "g")),
        &format!("unfinished-{hash}"),
        hash,
    ] {
        let folder = copies.join(name);
        fs::create_dir(&folder).unwrap();
        fs::write(folder.join("chapter 1.txt"), "three weeks of work").unwrap();
        work.push(folder.join("chapter 1.txt"));
    }
    // A copy that nobody touched, but its folder has another name now.
    for (n, more) in ["-old", "-1", "-02", "-", "-2-2", " copy"]
        .into_iter()
        .enumerate()
    {
        let id = attached(&s, "b.txt", format!("Number {n}.\n").as_bytes());
        let copy = shown(&s, id);
        let folder = copy.parent().unwrap().to_str().unwrap();
        fs::rename(folder, format!("{folder}{more}")).unwrap();
        work.push(PathBuf::from(format!("{folder}{more}/b.txt")));
    }
    let gone = || work.iter().find(|file| !file.exists());
    s.stop();
    assert_eq!(gone(), None);
    assert!(!untouched.exists());
    let mut s = Open::on(s.leave(), CopyKind::Test, |_| ());
    s.stop();
    assert_eq!(gone(), None);
}

#[test]
fn a_finder_name_is_not_proof_that_a_file_can_go() {
    const VIEW: &str = ".DS_Store";
    let mut s = open();
    let copies = s.store.dir().join("copies");
    let untouched = shown(&s, attached(&s, "a.zip", ARCHIVE));
    fs::write(untouched.with_file_name(VIEW), "how it is shown").unwrap();
    fs::write(copies.join(VIEW), "how it is shown").unwrap();
    s.stop();
    assert!(!untouched.exists());
    assert!(untouched.with_file_name(VIEW).exists());
    assert!(copies.join(VIEW).exists());

    let mut s = Open::on(s.leave(), CopyKind::Test, |_| ());
    let untouched = shown(&s, attached(&s, "b.zip", b"PK\x03\x04 another one"));
    let unpacked = shown(&s, attached(&s, "project.zip", ARCHIVE));
    let chapter = unpacked.with_file_name("chapter.txt");
    fs::write(&chapter, LETTERS).unwrap();
    // Only the name is the same.
    let named = shown(&s, attached(&s, "c.zip", b"PK\x03\x04 a third one"));
    let named = named.with_file_name(VIEW);
    fs::create_dir(&named).unwrap();
    let views = [
        untouched.with_file_name(VIEW),
        chapter.with_file_name(VIEW),
        copies.join(VIEW),
    ];
    for view in &views {
        fs::write(view, "how it is shown").unwrap();
    }
    s.stop();
    assert!(!untouched.exists());
    assert!(chapter.exists() && named.is_dir());
    assert_eq!(views.map(|view| view.exists()), [true, true, true]);
    // Four folders still hold files.
    let log = s.lines.all().join("\n");
    assert!(
        log.contains("4 things stay in the folder \"copies\""),
        "{log}"
    );
}

#[test]
fn the_next_start_takes_away_what_a_hard_end_has_left() {
    let mut s = open();
    let mut work = Work::on(&s);
    let (one, two) = (attached(&s, "a.txt", LETTERS), attached(&s, "b", SCRIPT));
    let copies = s.store.dir().join("copies");
    let untouched = [opened(&s, one), shown(&s, two)];
    // As it looks when the server had no time for anything.
    let left = s.dir.path().join("left");
    copy_all(&copies, &left);
    s.stop();
    fs::rename(&copies, s.dir.path().join("stopped")).unwrap();
    fs::rename(&left, &copies).unwrap();
    // A name alone cannot tell who put this here.
    let hash = untouched[0].parent().unwrap().file_name().unwrap();
    let unfinished = copies.join(format!(".unfinished-{}", hash.to_str().unwrap()));
    fs::create_dir(&unfinished).unwrap();
    fs::write(unfinished.join("half.txt"), "Some pla").unwrap();
    work.0.push((unfinished.join("half.txt"), b"Some pla"));
    for copy in &untouched {
        assert!(copy.exists());
    }
    let scratch = s.store.dir().join("scratch");
    let left = || fs::read_dir(&scratch).unwrap().count();
    // As after a hard stop: nobody was left to take it away.
    std::mem::forget(nonlinear_core::scratch_folder(s.store.dir()).unwrap());
    fs::write(scratch.join("once-mine"), "mine").unwrap();

    // Looking into a backup changes nothing in it.
    let copy = CopyKind::Backup { of: 1 };
    let s = Open::on(s.leave(), copy, |_| ());
    assert_eq!(left(), 2);
    let s = Open::on(s.leave(), CopyKind::Test, |_| ());
    assert_eq!(left(), 1);
    // It does that beside everything else.
    until("the start to be tidied up", || {
        s.lines.all().join("\n").contains("things stay")
    });
    work.is_there(&s);
}

/// It can lie there after a hard end, and somebody can ask for the same file before the start
/// is tidied up.
#[test]
fn half_a_copy_that_is_still_there_holds_up_nobody_who_asks_for_the_file() {
    let s = open();
    let id = attached(&s, "a.txt", LETTERS);
    let copy = opened(&s, id);
    let folder = copy.parent().unwrap();
    let hash = folder.file_name().unwrap().to_str().unwrap();
    let unfinished = folder.with_file_name(format!(".unfinished-{hash}"));
    fs::rename(folder, s.dir.path().join("aside")).unwrap();
    fs::create_dir(&unfinished).unwrap();
    for name in ["a.txt", "half.txt"] {
        fs::write(unfinished.join(name), "Some pla").unwrap();
    }
    assert_eq!(opened(&s, id), copy);
    assert_eq!(fs::read(copy).unwrap(), LETTERS);
    for name in ["a.txt", "half.txt"] {
        assert_eq!(fs::read(unfinished.join(name)).unwrap(), b"Some pla");
    }
}

#[test]
fn an_accent_that_the_disk_writes_in_two_parts_is_still_the_same_name() {
    let mut s = open();
    let copy = shown(&s, attached(&s, "B\u{fc}cher.txt", LETTERS));
    assert!(copy.to_str().unwrap().ends_with("B\u{fc}cher.txt"));
    // As the Mac's older disks give the name back.
    let apart = copy.with_file_name("Bu\u{308}cher.txt");
    fs::rename(&copy, &apart).unwrap();
    let names = || fs::read_dir(copy.parent().unwrap()).unwrap();
    let name = names().next().unwrap().unwrap().file_name();
    assert_eq!(name, "Bu\u{308}cher.txt");
    s.stop();
    assert!(!copy.exists() && !apart.exists());
    assert!(!s.lines.all().join("\n").contains("stays in the folder"));
}

#[test]
fn a_huge_file_among_the_copies_holds_up_neither_the_start_nor_the_stop() {
    let mut s = open();
    // A film of the owner's beside a copy, which takes minutes to read. It is all empty, so
    // it takes no room.
    let film = shown(&s, attached(&s, "a.txt", LETTERS)).with_file_name("film.mov");
    let file = File::create(&film).unwrap();
    file.set_len(100 << 30).unwrap();
    fs::set_permissions(&film, Permissions::from_mode(0o400)).unwrap();
    let copies = s.store.dir().join("copies");
    for _ in 0..3 {
        for n in 0..10 {
            shown(&s, attached(&s, &format!("{n}.txt"), LETTERS));
        }
        let took = s.stop();
        assert!(took < LONG / 3, "{took:?}");
        assert!(film.exists());
        // Nor does it keep the small ones from going.
        assert_eq!(fs::read_dir(&copies).unwrap().count(), 1);
        // And nothing of it holds on to the folder. This comes back when it listens.
        s = Open::on(s.leave(), CopyKind::Test, |_| ());
        s.asks(&json!("basics")).ok();
    }
}

#[test]
fn a_link_in_the_place_of_the_copies_leads_nowhere() {
    let mut s = open();
    let other = s.dir.path().join("somewhere else");
    fs::create_dir(&other).unwrap();
    // It even looks like a folder with copies in it.
    let copy = opened(&s, attached(&s, "a.txt", LETTERS));
    let copies = s.store.dir().join("copies");
    let folder = copy.parent().unwrap().strip_prefix(&copies).unwrap();
    fs::rename(copies.join(folder), other.join(folder)).unwrap();
    fs::remove_dir(&copies).unwrap();
    symlink(&other, &copies).unwrap();
    let before = files_in(&other);
    assert_eq!(before.len(), 1);

    let id = attached(&s, "agent.plist", b"chosen by an agent");
    let why = s.asks(&on_file("show_in_finder", id)).refused(500);
    assert!(why.contains("\"copies\""), "{why}");
    let asked = s.desk.asked().len();
    assert_eq!(asked, 1);
    s.stop();
    let s = Open::on(s.leave(), CopyKind::Test, |_| ());
    assert_eq!(files_in(&other), before);
    assert!(fs::symlink_metadata(&copies).is_ok_and(|there| there.is_symlink()));
    drop(s);
}

#[test]
fn in_a_folder_that_was_put_in_the_place_of_this_one_nothing_goes() {
    // Without a round of its own, in which it would notice before it is asked.
    let mut s = Open::with(|settings| settings.every = 1000 * LONG);
    let copy = opened(&s, attached(&s, "a.txt", LETTERS));
    let (data, moved) = (s.store.dir().to_owned(), s.dir.path().join("moved"));
    fs::rename(&data, &moved).unwrap();
    // Somebody else's, as far as this server knows.
    copy_all(&moved, &data);
    // It notices, and stops.
    s.asks(&json!("basics")).refused(503);
    s.ended().unwrap_err();
    assert!(copy.exists());
    let was = copy.strip_prefix(&data).unwrap();
    assert!(moved.join(was).exists());
}

#[test]
fn a_backup_takes_no_copies_along() {
    let s = open();
    let copy = shown(&s, attached(&s, "project.zip", ARCHIVE));
    s.clock.advance(61_000);
    let backup = s.store.back_up().unwrap().dir;
    let top = backup.parent().unwrap();
    let name = copy.file_name().unwrap();
    let there = files_in(top);
    assert!(!there.is_empty());
    assert!(there.iter().all(|(path, _)| path.file_name() != Some(name)));
    assert!(!top.join("copies").exists() && !backup.join("copies").exists());
    assert!(copy.exists());
}

// ---- What the system knows ----

/// Whether the Mac itself says that a file was downloaded, and by which program.
#[cfg(target_os = "macos")]
fn downloaded_by(path: &Path) -> Value {
    const ASK: &str = "function run(paths) {
        ObjC.import('Foundation');
        const found = Ref();
        $.NSURL.fileURLWithPath(paths[0]).getResourceValueForKeyError(
            found, 'NSURLQuarantinePropertiesKey', null);
        return JSON.stringify(ObjC.deepUnwrap(found[0]) ?? null);
    }";
    let said = Command::new("/usr/bin/osascript")
        .args(["-l", "JavaScript", "-e", ASK])
        .arg(path)
        .output()
        .unwrap();
    let said: Value = serde_json::from_slice(&said.stdout).expect("what the Mac says");
    said["LSQuarantineAgentName"].clone()
}

// Only a Mac has Launch Services quarantine (`NSURLQuarantinePropertiesKey` via osascript).
#[cfg(target_os = "macos")]
#[test]
fn the_mac_knows_that_a_copy_comes_from_elsewhere() {
    let s = open();
    let plain = s.dir.path().join("plain.txt");
    fs::write(&plain, LETTERS).unwrap();
    assert_eq!(downloaded_by(&plain), Value::Null);

    let id = attached(&s, "run.command", SCRIPT);
    let picture = attached(&s, "photo.png", PICTURE);
    assert_eq!(downloaded_by(&opened(&s, picture)), "Nonlinear");
    assert_eq!(downloaded_by(&shown(&s, id)), "Nonlinear");

    s.desk.prepare(Answers {
        folder: Some(s.dir.path().to_owned()),
        ..Answers::default()
    });
    s.asks(&on_file("save_as", id)).ok();
    let saved = s.dir.path().join("run.command");
    assert_eq!(fs::read(&saved).unwrap(), SCRIPT);
    assert_eq!(downloaded_by(&saved), "Nonlinear");
}

#[test]
fn each_copy_gets_the_download_mark() {
    let mark = if cfg!(target_os = "macos") {
        "com.apple.quarantine"
    } else {
        "user.nonlinear.downloaded"
    };
    let read_mark = |path: &Path| {
        let mut buf = vec![0u8; 128];
        rustix::fs::getxattr(path, mark, &mut buf)
            .ok()
            .map(|n| String::from_utf8(buf[..n].to_vec()).unwrap())
    };
    let s = open();
    let plain = s.dir.path().join("plain.txt");
    fs::write(&plain, LETTERS).unwrap();
    assert_eq!(read_mark(&plain), None);

    let id = attached(&s, "run.command", SCRIPT);
    let picture = attached(&s, "photo.png", PICTURE);
    for path in [opened(&s, picture), shown(&s, id)] {
        let value = read_mark(&path).expect("download mark");
        assert!(
            value.starts_with("0081;") && value.ends_with(";Nonlinear;"),
            "{value}"
        );
    }

    s.desk.prepare(Answers {
        folder: Some(s.dir.path().to_owned()),
        ..Answers::default()
    });
    s.asks(&on_file("save_as", id)).ok();
    let saved = s.dir.path().join("run.command");
    assert_eq!(fs::read(&saved).unwrap(), SCRIPT);
    let value = read_mark(&saved).expect("download mark");
    assert!(
        value.starts_with("0081;") && value.ends_with(";Nonlinear;"),
        "{value}"
    );
}

// Only a Mac has ACLs that deny extended attributes on new files (`chmod +a`).
#[cfg(target_os = "macos")]
#[test]
fn a_copy_that_the_mac_cannot_mark_is_given_to_nobody() {
    let mut s = open();
    let first = shown(&s, attached(&s, "a.zip", ARCHIVE));
    let copies = s.store.dir().join("copies");
    // From now on nobody may note anything about a new file in there.
    let rule = "everyone deny writeextattr,file_inherit,directory_inherit";
    let ruled = Command::new("/bin/chmod")
        .args(["+a", rule])
        .arg(&copies)
        .status();
    assert!(ruled.unwrap().success());
    let mut probe = File::create(copies.join("probe")).unwrap();
    probe.write_all(b"x").unwrap();
    assert!(nonlinear_server::mark_as_downloaded(&probe).is_err());
    fs::remove_file(copies.join("probe")).unwrap();

    let id = attached(&s, "b.zip", b"PK\x03\x04 another one");
    for what in ["show_in_finder", "open_file"] {
        let picture = attached(&s, "photo.png", PICTURE);
        let id = if what == "open_file" { picture } else { id };
        s.asks(&on_file(what, id)).refused(500);
    }
    assert_eq!(s.desk.asked().len(), 1);
    // And nothing of it stays.
    assert_eq!(files_in(&copies), [(first, ARCHIVE.to_vec())]);
    s.stop();
}
