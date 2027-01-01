#![allow(clippy::unwrap_used)]

use std::net::{TcpListener, TcpStream};
use std::os::unix::fs::symlink;
use std::time::Instant;

use super::*;

#[cfg(target_os = "macos")]
#[test]
fn lsof_finds_our_open_file() {
    let file = tempfile::NamedTempFile::new().unwrap();
    assert!(only_our_handle(Path::new("/usr/sbin/lsof"), file.path()));
}

#[test]
fn our_own_open_note_never_counts() {
    let note = tempfile::NamedTempFile::new().unwrap();
    assert_eq!(
        group_has_note(getpgid(None).unwrap(), note.path()),
        Some(false)
    );
}

#[test]
fn on_linux_a_name_without_a_process_number_is_skipped() {
    let proc = tempfile::TempDir::new().unwrap();
    let note = proc.path().join("note");
    fs::write(&note, "").unwrap();
    let files = proc.path().join("self/fd");
    fs::create_dir_all(&files).unwrap();
    symlink(&note, files.join("0")).unwrap();
    // Even a look that finds the note and discards it would read this folder.
    let folder = fs::File::open(&files).unwrap();
    folder
        .set_times(fs::FileTimes::new().set_accessed(std::time::UNIX_EPOCH))
        .unwrap();
    let before = folder.metadata().unwrap().accessed().unwrap();
    let group = getpgid(None).unwrap();
    assert!(!group_has_note_in(proc.path(), group, &note));
    assert_eq!(folder.metadata().unwrap().accessed().unwrap(), before);
}

#[test]
fn on_linux_a_child_can_move_the_note_off_standard_input() {
    use std::os::unix::process::CommandExt;
    let proc = tempfile::TempDir::new().unwrap();
    let note = proc.path().join("note");
    fs::write(&note, "").unwrap();
    let mut child = Command::new("/bin/sleep")
        .arg("30")
        .process_group(0)
        .spawn()
        .unwrap();
    let group = Pid::from_child(&child);
    let files = proc.path().join(child.id().to_string()).join("fd");
    fs::create_dir_all(&files).unwrap();
    symlink("/dev/null", files.join("0")).unwrap();
    symlink(&note, files.join("4")).unwrap();
    let found = group_has_note_in(proc.path(), group, &note);
    child.kill().unwrap();
    child.wait().unwrap();
    assert!(found);
}

#[test]
fn a_connection_is_its_owners_once_it_was_taken() {
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let ours = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    let ends = (ours.local_addr().unwrap(), ours.peer_addr().unwrap());
    // Whoever listens doesn't have it yet, and our own end doesn't count.
    assert_eq!(has_the_other_end(ends.0, ends.1), Some(Vec::new()));
    let taken = listener.accept().unwrap();
    // It is that connection's, also when nobody listens any more.
    drop(listener);
    let until = Instant::now() + PATIENCE;
    let has = loop {
        let has = has_the_other_end(ends.0, ends.1).unwrap_or_default();
        if !has.is_empty() || Instant::now() > until {
            break has;
        }
    };
    let parent = std::os::unix::process::parent_id().cast_signed();
    let pid = std::process::id().cast_signed();
    assert_eq!(has, [Has { pid, parent }]);
    drop(taken);
}

#[test]
fn a_mac_names_each_process_with_its_connections() {
    let (ours, theirs) = (
        "127.0.0.1:50".parse().unwrap(),
        "127.0.0.1:80".parse().unwrap(),
    );
    let said = "p7\nR7\nf3\nn127.0.0.1:50->127.0.0.1:80\nf4\nn127.0.0.1:80\n\
                p8\nR6\nf5\nn127.0.0.1:80->127.0.0.1:50\nf6\nn127.0.0.1:80->127.0.0.1:501\n";
    assert_eq!(in_lsof(said, ours, theirs), [Has { pid: 8, parent: 6 }]);
    let (ours, theirs) = ("[::1]:50".parse().unwrap(), "[::1]:80".parse().unwrap());
    let said = "p8\nR6\nf5\nn[::1]:80->[::1]:50\n";
    assert_eq!(in_lsof(said, ours, theirs), [Has { pid: 8, parent: 6 }]);
    assert_eq!(in_lsof("", ours, theirs), []);
}

#[test]
fn linux_has_a_table_and_the_open_files_of_each_process() {
    let proc = tempfile::TempDir::new().unwrap();
    let at = |name: &str| proc.path().join(name);
    let (ours, theirs) = (
        "127.0.0.1:50000".parse().unwrap(),
        "127.0.0.1:8080".parse().unwrap(),
    );
    let row = |from, to, number: u32| {
        let (from, to) = (in_hex(from), in_hex(to));
        format!(" 0: {from} {to} 01 00000000:00000000 00:00000000 00000000 501 0 {number} 1 0\n")
    };
    fs::create_dir_all(at("net")).unwrap();
    for (pid, about, link) in [
        (7, "7 (a ) b) S 7 1 7 0", "socket:[11]"),
        (8, "8 (c) S 6 1 7 0", "socket:[12]"),
    ] {
        fs::create_dir_all(at(&format!("{pid}/fd"))).unwrap();
        fs::write(at(&format!("{pid}/stat")), about).unwrap();
        symlink(link, at(&format!("{pid}/fd/3"))).unwrap();
    }
    let table = |theirs_has: &str| {
        let rows = row(ours, theirs, 11) + theirs_has;
        fs::write(at("net/tcp"), format!("  sl  local_address\n{rows}")).unwrap();
        in_proc(proc.path(), ours, theirs)
    };
    let open = row(theirs, ours, 12);
    let old = row(theirs, ours, 0).replace(" 01 ", " 06 ");
    for rows in [format!("{old}{open}"), format!("{open}{old}"), open] {
        assert_eq!(table(&rows), Some(vec![Has { pid: 8, parent: 6 }]));
    }
    // Nobody has taken it yet.
    assert_eq!(table(&row(theirs, ours, 0)), Some(vec![]));
    assert_eq!(in_proc(&at("nowhere"), ours, theirs), None);
    if cfg!(target_endian = "little") {
        assert_eq!(in_hex(theirs), "0100007F:1F90");
    }
}

#[test]
fn a_listener_has_to_be_alone_and_belong_to_this_user() {
    let at = "127.0.0.1:1234".parse().unwrap();
    let one = "p456\ncserver\nu501\nn127.0.0.1:1234\n";
    assert_eq!(
        unique_listener(one, at, 501),
        Some((456, "server".into(), false))
    );
    assert!(unique_listener(one, at, 502).is_none());
    assert!(unique_listener(&format!("{one}p457\ncu\nu501\nn*:1234"), at, 501).is_none());
    assert!(
        unique_listener(&one.replace("127.0.0.1", "*"), at, 501)
            .unwrap()
            .2
    );
}
