//! Only throwaway work folders and local repositories.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::os::unix::fs::{MetadataExt, PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime};

use nonlinear_core::{
    Clock, Home, Store, SystemClock, go_back,
    testing::{TestClock, stand_in},
    what_remains,
};
use nonlinear_server::states::{self, Kept, Look, Options, StateKept, StateLeftOut, Why};
use sha2::{Digest, Sha256};
use tempfile::TempDir;

#[test]
fn the_states_folder_says_there_was_a_database() {
    let data = TempDir::new().unwrap();
    fs::create_dir_all(data.path().join("states/files")).unwrap();
    assert!(what_remains(data.path()).is_something);
}

struct Folder {
    store: Arc<Store>,
    clock: Arc<TestClock>,
    path: PathBuf,
    top: TempDir,
}

impl Folder {
    fn new() -> Self {
        nonlinear_core::testing::nothing_waits_for_the_disk();
        Self::on_disk()
    }

    fn on_disk() -> Self {
        let top = TempDir::new().unwrap();
        let path = top.path().join("work");
        fs::create_dir(&path).unwrap();
        let clock = Arc::new(TestClock::new());
        // Files are normally older than the disk's last tick.
        clock.set(SystemClock.now() + 60_000);
        let store =
            Store::open(Home::open(&top.path().join("data")).unwrap(), clock.clone()).unwrap();
        store.start_worked().unwrap();
        Self {
            store: Arc::new(store),
            clock,
            path,
            top,
        }
    }

    fn write(&self, name: &str, bytes: &str) {
        fs::write(self.path.join(name), bytes).unwrap();
    }

    fn git(&self, args: &[&str]) {
        git(&self.path, args);
    }

    fn keep(&self) -> StateKept {
        states::keep(&self.store, &self.path, Why::First, Look::ByMarks).unwrap()
    }

    fn entry(&self, state: i64, path: &str) -> Kept {
        self.store.file_state(state).unwrap().list.paths[path]
            .kept
            .clone()
    }

    fn bytes(&self, state: i64, name: &str) -> Vec<u8> {
        let Kept::File { sha, size, .. } = self.entry(state, name) else {
            panic!("{name}")
        };
        let bytes = fs::read(self.store.state_path(&sha, Some(size)).unwrap()).unwrap();
        assert_eq!(bytes.len() as u64, size);
        assert_eq!(hash(&bytes), sha);
        bytes
    }
}

fn hash(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn git(folder: &Path, args: &[&str]) {
    let done = Command::new("git")
        .arg("-C")
        .arg(folder)
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_SYSTEM", "/dev/null")
        .env("GIT_ALLOW_PROTOCOL", "file")
        .env("GIT_TERMINAL_PROMPT", "0")
        .args([
            "-c",
            "user.name=test",
            "-c",
            "user.email=test@localhost",
            "-c",
            "core.hooksPath=/dev/null",
        ])
        .args(args)
        .output()
        .unwrap();
    assert!(done.status.success(), "{args:?}: {done:?}");
}

#[test]
fn a_file_over_the_limit_is_named_as_left_out_and_has_no_older_bytes() {
    let f = Folder::new();
    f.git(&["init", "-q"]);
    f.write("one", "first");
    f.git(&["add", "one"]);
    let old = f.keep();
    let bytes = 50 * 1024 * 1024 + 1;
    fs::File::create(f.path.join("one"))
        .unwrap()
        .set_len(bytes)
        .unwrap();
    let new = f.keep();
    let why = StateLeftOut::TooBig { bytes };
    assert!(new.left_out.contains(&("one".into(), why.clone())));
    assert_eq!(f.entry(new.state, "one"), Kept::LeftOut(why));
    assert_eq!(f.bytes(old.state, "one"), b"first");
}

#[test]
fn no_filter_and_no_program_of_the_repository_runs() {
    let f = Folder::new();
    f.git(&["init", "-q"]);
    let ran = f.top.path().join("ran");
    let script = f.path.join("program");
    stand_in(&script, &format!("echo ran > '{}'", ran.display()));
    f.write(".gitattributes", "one filter=change\n");
    f.write("one", "text");
    for key in [
        "filter.change.clean",
        "filter.change.smudge",
        "core.fsmonitor",
    ] {
        f.git(&["config", key, script.to_str().unwrap()]);
    }
    stand_in(
        &f.path.join(".git/hooks/post-index-change"),
        &format!("echo ran > '{}'", ran.display()),
    );
    let saved = f.keep();
    assert!(!saved.git_unanswered);
    assert!(!ran.exists());
    assert_eq!(f.bytes(saved.state, "one"), b"text");
}

#[test]
fn a_file_behind_a_filter_is_kept_as_it_lies_there() {
    let f = Folder::new();
    f.git(&["init", "-q"]);
    f.git(&["config", "filter.change.clean", "tr a-z A-Z"]);
    f.write(".gitattributes", "one filter=change\n");
    f.write("one", "lower");
    f.git(&["add", "one"]);
    assert_eq!(f.bytes(f.keep().state, "one"), b"lower");
}

#[test]
fn crlf_in_the_folder_over_lf_in_git_stays_crlf() {
    let f = Folder::new();
    f.git(&["init", "-q"]);
    f.write(".gitattributes", "one text\n");
    f.write("one", "a\r\nb\r\n");
    f.git(&["add", "one"]);
    assert_eq!(f.bytes(f.keep().state, "one"), b"a\r\nb\r\n");
}

#[test]
fn a_file_that_git_was_told_not_to_look_at_is_kept() {
    for mark in ["--skip-worktree", "--assume-unchanged"] {
        let f = Folder::new();
        f.git(&["init", "-q"]);
        f.write("one", "old");
        f.git(&["add", "one"]);
        f.git(&["update-index", mark, "one"]);
        f.write("one", "new");
        let index = f.path.join(".git/index");
        let before = fs::read(&index).unwrap();
        assert_eq!(f.bytes(f.keep().state, "one"), b"new");
        assert_eq!(fs::read(index).unwrap(), before);
    }
}

fn submodule() -> Folder {
    let f = Folder::new();
    let repo = f.top.path().join("other");
    fs::create_dir(&repo).unwrap();
    git(&repo, &["init", "-q"]);
    fs::write(repo.join("one"), "nested").unwrap();
    git(&repo, &["add", "one"]);
    git(&repo, &["commit", "-qm", "one"]);
    f.git(&["init", "-q"]);
    f.git(&["submodule", "add", "-q", repo.to_str().unwrap(), "inside"]);
    f
}

#[test]
fn a_submodules_states_outlive_the_worktree() {
    let f = submodule();
    let saved = f.keep();
    fs::rename(&f.path, f.top.path().join("away")).unwrap();
    assert_eq!(f.bytes(saved.state, "inside/one"), b"nested");
    assert_eq!(
        f.entry(saved.state, "inside/.git"),
        Kept::LeftOut(StateLeftOut::GitsOwn)
    );
}

#[test]
fn a_submodule_doesnt_silence_git() {
    let f = submodule();
    f.write(".gitignore", "/lots/\nsmall\n");
    fs::create_dir(f.path.join("lots")).unwrap();
    f.write("small", "ignored");
    for i in 0..1001 {
        f.write(&format!("lots/{i}"), "");
    }
    let saved = f.keep();
    assert!(!saved.git_unanswered);
    assert_eq!(f.bytes(saved.state, "small"), b"ignored");
    assert_eq!(
        f.entry(saved.state, "lots"),
        Kept::LeftOut(StateLeftOut::ManyIgnored { files: 1001 })
    );
    fs::rename(f.path.join(".git"), f.top.path().join("elsewhere")).unwrap();
    f.write(".git", "invalid");
    let all = f.keep();
    assert!(all.git_unanswered);
    assert!(f.store.file_state(all.state).unwrap().list.git_unanswered);
    assert_eq!(f.bytes(all.state, "lots/1000"), b"");
}

#[test]
fn a_file_put_there_with_an_old_time_is_read() {
    let f = Folder::new();
    f.write("one", "old");
    let old = SystemTime::now() - Duration::from_secs(3600);
    let set = || {
        fs::File::options()
            .write(true)
            .open(f.path.join("one"))
            .unwrap()
            .set_modified(old)
            .unwrap()
    };
    set();
    let before = f.keep();
    f.write("next", "new");
    fs::rename(f.path.join("next"), f.path.join("one")).unwrap();
    set();
    let after = f.keep();
    assert_ne!(before.state, after.state);
    assert_eq!(f.bytes(after.state, "one"), b"new");
}

#[test]
fn nothing_in_the_folder_is_written_and_no_time_changes() {
    let f = Folder::new();
    f.git(&["init", "-q"]);
    f.write("one", "unchanged");
    f.git(&["add", "one"]);
    fs::set_permissions(f.path.join("one"), fs::Permissions::from_mode(0o400)).unwrap();
    let marks = || {
        ["", "one", ".git", ".git/index"].map(|p| {
            let m = fs::symlink_metadata(f.path.join(p)).unwrap();
            (
                m.ino(),
                m.mode(),
                m.len(),
                m.mtime(),
                m.mtime_nsec(),
                m.ctime(),
                m.ctime_nsec(),
            )
        })
    };
    let before = marks();
    let saved = f.keep();
    assert_eq!(marks(), before);
    assert_eq!(f.bytes(saved.state, "one"), b"unchanged");
}

#[test]
fn the_folder_of_states_and_every_copy_are_for_the_owner_alone() {
    let f = Folder::new();
    f.write(".env", "private");
    fs::set_permissions(f.path.join(".env"), fs::Permissions::from_mode(0o600)).unwrap();
    f.write("open", "public");
    fs::set_permissions(f.path.join("open"), fs::Permissions::from_mode(0o755)).unwrap();
    let saved = f.keep();
    assert_eq!(f.bytes(saved.state, ".env"), b"private");
    let mut dirs = vec![f.store.dir().join("states")];
    while let Some(dir) = dirs.pop() {
        assert_eq!(fs::metadata(&dir).unwrap().mode() & 0o777, 0o700);
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                dirs.push(path)
            } else {
                assert_eq!(fs::metadata(path).unwrap().mode() & 0o777, 0o600);
            }
        }
    }
}

#[test]
fn two_files_with_the_same_bytes_and_other_rights_each_come_back_with_their_own() {
    let f = Folder::new();
    for (name, mode) in [("one", 0o600), ("two", 0o755)] {
        f.write(name, "shared");
        fs::set_permissions(f.path.join(name), fs::Permissions::from_mode(mode)).unwrap();
    }
    let saved = f.keep();
    for (name, mode) in [("one", 0o600), ("two", 0o755)] {
        assert_eq!(
            f.entry(saved.state, name),
            Kept::File {
                mode,
                size: 6,
                sha: hash(b"shared")
            }
        );
    }
    let room = states::room(&f.store, &f.path).unwrap();
    assert_eq!((room.states, room.bytes), (1, 6));
    let file = f.store.state_path(&hash(b"shared"), Some(6)).unwrap();
    fs::write(file, "short").unwrap();
    assert_eq!(states::room(&f.store, &f.path).unwrap().bytes, 0);
}

#[test]
fn an_agent_has_no_call_for_a_state() {
    let f = Folder::new();
    f.write("one", "only here");
    let saved = f.keep();
    for sha in [
        hash(b"only here"),
        f.store.file_state(saved.state).unwrap().list_sha,
    ] {
        assert!(f.store.blob_path(&sha).is_err());
    }
    for op in ["state", "states", "keep", "file_state", "turn_changed"] {
        assert!(
            serde_json::from_value::<nonlinear_wire::Op>(serde_json::json!({(op):{}})).is_err()
        );
    }
}

#[test]
fn an_empty_folder_and_a_link_are_in_it() {
    let f = Folder::new();
    fs::create_dir(f.path.join("empty")).unwrap();
    symlink("../outside", f.path.join("link")).unwrap();
    let saved = f.keep();
    assert_eq!(f.entry(saved.state, "empty"), Kept::EmptyFolder);
    assert_eq!(
        f.entry(saved.state, "link"),
        Kept::Link("../outside".into())
    );
}

#[test]
fn a_folder_that_gets_a_git_later_keeps_its_states() {
    let f = Folder::new();
    f.write("one", "first");
    let one = f.keep();
    f.git(&["init", "-q"]);
    let two = f.keep();
    assert_eq!(f.bytes(one.state, "one"), b"first");
    assert_eq!(f.store.file_state(two.state).unwrap().number, 2);
}

#[test]
fn nothing_changed_makes_no_new_state() {
    let f = Folder::new();
    f.write("one", "first");
    let one = f.keep();
    let two = f.keep();
    assert!(one.new && !two.new);
    assert_eq!(one.state, two.state);
    assert_eq!(states::room(&f.store, &f.path).unwrap().states, 1);
}

#[test]
fn the_home_folder_and_a_whole_disk_ask_first() {
    let f = Folder::new();
    let mut options = Options::default();
    options.watching.user = Some(f.path.clone());
    for folder in [f.path.as_path(), Path::new("/")] {
        let error =
            states::keep_with(&f.store, folder, Why::First, Look::ByMarks, &options).unwrap_err();
        assert!(error.to_string().contains("first"), "{error}");
    }
    assert!(!f.store.dir().join("states").exists());
}

#[test]
fn what_can_be_made_again_and_what_cant_be_read_are_named() {
    let f = Folder::new();
    f.write(".DS_Store", "marks");
    for dir in ["node_modules", "cache", "ordinary"] {
        fs::create_dir(f.path.join(dir)).unwrap();
    }
    f.write(
        "cache/CACHEDIR.TAG",
        "Signature: 8a477f597d28d172789f06886806bc55\n",
    );
    f.write("ordinary/CACHEDIR.TAG", "words");
    let _socket = std::os::unix::net::UnixListener::bind(f.path.join("socket")).unwrap();
    let saved = f.keep();
    for name in ["node_modules", "cache", ".DS_Store"] {
        assert_eq!(
            f.entry(saved.state, name),
            Kept::LeftOut(StateLeftOut::MadeAgain)
        );
    }
    assert_eq!(f.bytes(saved.state, "ordinary/CACHEDIR.TAG"), b"words");
    assert!(matches!(
        f.entry(saved.state, "socket"),
        Kept::LeftOut(StateLeftOut::CantBeRead(_))
    ));
}

#[test]
fn a_large_folder_asks_before_it_keeps_any_file() {
    let f = Folder::new();
    f.write("one", "12");
    f.write("two", "34");
    for options in [
        Options {
            files: Some(1),
            ..Options::default()
        },
        Options {
            bytes: Some(3),
            ..Options::default()
        },
    ] {
        assert!(states::keep_with(&f.store, &f.path, Why::First, Look::ByMarks, &options).is_err());
        assert!(!f.store.dir().join("states").exists());
    }
}

#[test]
fn a_state_that_came_too_late_has_no_name() {
    let f = Folder::new();
    f.write("one", "one");
    let options = Options {
        wait: Some(Duration::ZERO),
        ..Options::default()
    };
    let why =
        states::keep_with(&f.store, &f.path, Why::Before, Look::ByMarks, &options).unwrap_err();
    assert!(why.to_string().contains("too long"));
    assert_eq!(states::room(&f.store, &f.path).unwrap().states, 0);
}

#[test]
fn a_failed_save_leaves_no_half_state() {
    let f = Folder::new();
    f.write("one", "old");
    let old = f.keep();
    f.write("one", "new");
    let files = f.store.dir().join("states/files");
    let part = files.join(&hash(b"new")[..2]);
    fs::write(&part, "in the way").unwrap();
    assert!(states::keep(&f.store, &f.path, Why::First, Look::EveryFile).is_err());
    assert_eq!(f.bytes(old.state, "one"), b"old");
    assert_eq!(states::room(&f.store, &f.path).unwrap().states, 1);
    assert_eq!(fs::read(&part).unwrap(), b"in the way");
}

#[test]
fn two_keepers_in_the_same_second_cannot_claim_the_same_number() {
    let f = Folder::new();
    f.write("one", "same");
    std::thread::scope(|scope| {
        let another = scope.spawn(|| f.keep());
        let first = f.keep();
        let second = another.join().unwrap();
        assert_eq!(first.state, second.state);
        assert_ne!(first.new, second.new);
    });
    f.write("one", "different");
    let next = f.keep();
    assert_eq!(f.store.file_state(next.state).unwrap().number, 2);
}

#[test]
fn going_back_to_a_backup_keeps_every_state() {
    let mut f = Folder::new();
    f.write("one", "before");
    let old = f.keep();
    let snapshot = f.store.back_up().unwrap();
    let backup = rusqlite::Connection::open_with_flags(
        snapshot.dir.join("nonlinear.db"),
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .unwrap();
    let list: Vec<u8> = backup
        .query_row("SELECT list FROM file_states", [], |r| r.get(0))
        .unwrap();
    assert_eq!(hash(&list), f.store.file_state(old.state).unwrap().list_sha);
    assert!(!snapshot.dir.join("states").exists());
    drop(backup);
    f.clock.advance(61_000);
    f.write("one", "after");
    let new = f.keep();
    let data = f.store.dir().to_owned();
    let prepared = f.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    drop(f.store);
    let went = go_back(prepared, Home::open(&data).unwrap()).unwrap();
    f.store = Arc::new(Store::open(Home::open(&data).unwrap(), f.clock.clone()).unwrap());
    f.store.after_going_back().unwrap();
    assert_eq!(f.bytes(old.state, "one"), b"before");
    assert_eq!(f.bytes(new.state, "one"), b"after");
    for id in [old.state, new.state] {
        let saved = f.store.file_state(id).unwrap();
        let path = f.store.state_path(&saved.list_sha, None).unwrap();
        assert!(
            went.kept_as
                .join(path.strip_prefix(&data).unwrap())
                .is_file()
        );
        assert_eq!(hash(&fs::read(path).unwrap()), saved.list_sha);
    }
}

#[test]
fn a_list_without_its_bytes_says_so() {
    let f = Folder::new();
    f.write("one", "first");
    let old = f.keep();
    fs::rename(f.store.dir().join("states"), f.top.path().join("away")).unwrap();
    assert!(!f.store.file_state(old.state).unwrap().whole);
    let new = f.keep();
    assert_eq!(f.bytes(new.state, "one"), b"first");
}

#[test]
#[ignore = "50,000 files on a quiet Mac"]
fn a_turn_with_nothing_changed_adds_under_a_second() {
    for count in [2000, 50000] {
        eprintln!("{count} files");
        let f = Folder::on_disk();
        f.git(&["init", "-q"]);
        for i in 0..count {
            if i % 500 == 0 {
                fs::create_dir(f.path.join((i / 500).to_string())).unwrap();
            }
            f.write(&format!("{}/{i}", i / 500), &format!("file {i}"));
        }
        let options = Options {
            files: None,
            wait: None,
            ..Options::default()
        };
        // Measure an unchanged folder after all its files have stable times.
        f.clock.set(SystemClock.now() + 3_000);
        let measure = |look| {
            let start = Instant::now();
            let saved = states::keep_with(&f.store, &f.path, Why::Before, look, &options).unwrap();
            let took = start.elapsed();
            eprintln!("{look:?}, new {}, took {took:?}", saved.new);
            (saved, took)
        };
        let (first, made) = measure(Look::ByMarks);
        let (second, took) = measure(Look::ByMarks);
        assert_eq!(first.state, second.state);
        for i in 0..50 {
            f.write(&format!("0/{i}"), "changed");
        }
        assert!(measure(Look::ByMarks).0.new);
        assert!(!measure(Look::EveryFile).0.new);
        // Allow one turn's wait per 2,000 files on a busy disk.
        let first_limit = Duration::from_secs(20) * (count / 2_000);
        assert!(made < first_limit, "{count}: {made:?}");
        assert!(took < Duration::from_secs(1), "{count}: {took:?}");
    }
}

#[test]
fn even_an_empty_folder_has_a_list_and_one_event() {
    let f = Folder::new();
    let at = f.store.newest().unwrap().event;
    let saved = f.keep();
    let state = f.store.file_state(saved.state).unwrap();
    assert!(state.list.paths.is_empty());
    assert!(state.whole);
    assert!(f.store.state_path(&state.list_sha, None).unwrap().exists());
    let n: i64 = f
        .store
        .read(|db| {
            Ok(db.query_row(
                "SELECT count(*) FROM events WHERE op='keep_state'",
                [],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert_eq!(n, 1);
    let changes = f.store.changes_since(at).unwrap();
    assert!(!changes.too_many);
    assert!(changes.parts.is_empty() && changes.issues.is_empty());
    assert!(changes.at > at);
}

#[test]
#[ignore = "needs Git LFS"]
fn a_large_file_is_kept_in_place_of_its_pointer() {
    let f = Folder::new();
    f.git(&["init", "-q"]);
    f.git(&["lfs", "install", "--local", "--skip-repo"]);
    f.write(
        ".gitattributes",
        "one filter=lfs diff=lfs merge=lfs -text\n",
    );
    f.write("one", "actual bytes");
    f.git(&["add", "one"]);
    let object = Command::new("git")
        .arg("-C")
        .arg(&f.path)
        .args(["show", ":one"])
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_SYSTEM", "/dev/null")
        .output()
        .unwrap();
    assert!(object.status.success() && object.stdout.starts_with(b"version "));
    assert_eq!(f.bytes(f.keep().state, "one"), b"actual bytes");
}

#[test]
fn a_folder_that_became_a_file_and_a_change_of_capitals_stay_distinct() {
    let f = Folder::new();
    fs::create_dir(f.path.join("folder")).unwrap();
    f.write("folder/text", "older");
    f.write("name", "name");
    let old = f.keep();
    fs::rename(f.path.join("folder"), f.top.path().join("moved")).unwrap();
    fs::rename(f.path.join("name"), f.path.join("NAME")).unwrap();
    f.write("folder", "now");
    let new = f.keep();
    assert_eq!(f.bytes(old.state, "folder/text"), b"older");
    assert_eq!(f.bytes(new.state, "folder"), b"now");
    assert_eq!(f.bytes(old.state, "name"), b"name");
    assert_eq!(f.bytes(new.state, "NAME"), b"name");
    assert!(
        !f.store
            .file_state(new.state)
            .unwrap()
            .list
            .paths
            .contains_key("name")
    );
}

#[test]
fn a_files_marks_are_read_before_its_copy() {
    let f = Folder::new();
    f.git(&["init", "-q"]);
    f.write("one", "old");
    fs::File::options()
        .write(true)
        .open(f.path.join("one"))
        .unwrap()
        .set_modified(SystemTime::now() - Duration::from_secs(60))
        .unwrap();
    let before = fs::metadata(f.path.join("one")).unwrap();
    f.clock.set((before.ctime() + 3) * 1000);
    let mut opts = Options::default();
    opts.watching.git = f.top.path().join("git");
    // The question comes between reading the names and copying their bytes.
    stand_in(
        &opts.watching.git,
        &format!(
            "cat >/dev/null\nprintf new > '{}'",
            f.path.join("one").display()
        ),
    );
    let saved = states::keep_with(&f.store, &f.path, Why::First, Look::ByMarks, &opts).unwrap();
    let state = f.store.file_state(saved.state).unwrap();
    assert_eq!(
        state.list.paths["one"].marks.as_ref().unwrap().modified,
        (before.mtime(), before.mtime_nsec() as u32)
    );
    assert_eq!(f.bytes(saved.state, "one"), b"new");
}

#[test]
fn a_link_put_in_a_folders_place_is_not_followed() {
    let f = Folder::new();
    f.git(&["init", "-q"]);
    let inside = f.path.join("inside");
    fs::create_dir(&inside).unwrap();
    f.write("inside/text", "inside");
    let outside = f.top.path().join("elsewhere");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("text"), "outside").unwrap();
    let mut opts = Options::default();
    opts.watching.git = f.top.path().join("git");
    stand_in(
        &opts.watching.git,
        &format!(
            "cat >/dev/null\nmv '{0}' '{0}.old' && ln -s '{1}' '{0}'",
            inside.display(),
            outside.display()
        ),
    );
    let saved = states::keep_with(&f.store, &f.path, Why::First, Look::ByMarks, &opts).unwrap();
    assert!(matches!(
        f.entry(saved.state, "inside/text"),
        Kept::LeftOut(_)
    ));
    assert!(f.store.state_path(&hash(b"outside"), Some(7)).is_err());
}

#[test]
fn the_folder_and_the_data_folder_cannot_contain_one_another() {
    let f = Folder::new();
    for folder in [f.top.path(), f.store.dir()] {
        assert!(states::keep(&f.store, folder, Why::First, Look::ByMarks).is_err());
    }
}

#[test]
fn states_that_cant_come_along_stay_in_the_named_folder() {
    let mut f = Folder::new();
    let snapshot = f.store.back_up().unwrap();
    f.clock.advance(61_000);
    f.write("one", "old");
    let old = f.keep();
    let copy = f.store.state_path(&hash(b"old"), Some(3)).unwrap();
    let data = f.store.dir().to_owned();
    fs::set_permissions(&copy, fs::Permissions::from_mode(0o000)).unwrap();
    let prepared = f.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    drop(f.store);
    let went = go_back(prepared, Home::open(&data).unwrap()).unwrap();
    let kept = went.kept_as.join(copy.strip_prefix(&data).unwrap());
    fs::set_permissions(&kept, fs::Permissions::from_mode(0o600)).unwrap();
    assert_eq!(fs::read(kept).unwrap(), b"old");
    f.store = Arc::new(Store::open(Home::open(&data).unwrap(), f.clock.clone()).unwrap());
    f.store.after_going_back().unwrap();
    assert!(f.store.file_state(old.state).unwrap().whole);
    assert_eq!(f.bytes(old.state, "one"), b"old");
    assert!(!data.join("states").exists());
    assert!(!data.join("states-not-whole").exists());
    let notices = f.store.open_asks().unwrap();
    assert!(
        notices
            .iter()
            .any(|ask| ask.question.contains("saved files")
                && ask.question.contains("Nonlinear before "))
    );
}

#[test]
fn a_link_in_place_of_a_saved_file_is_never_brought_or_reported_as_a_copy() {
    let mut f = Folder::new();
    f.write("one", "old");
    let old = f.keep();
    let snapshot = f.store.back_up().unwrap();
    f.clock.advance(61_000);
    let copy = f.store.state_path(&hash(b"old"), Some(3)).unwrap();
    let moved = f.top.path().join("elsewhere");
    fs::rename(&copy, &moved).unwrap();
    symlink(&moved, &copy).unwrap();
    let data = f.store.dir().to_owned();
    let prepared = f.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    drop(f.store);
    let went = go_back(prepared, Home::open(&data).unwrap()).unwrap();
    assert!(
        went.kept_as
            .join(copy.strip_prefix(&data).unwrap())
            .is_symlink()
    );
    f.store = Arc::new(Store::open(Home::open(&data).unwrap(), f.clock.clone()).unwrap());
    f.store.after_going_back().unwrap();
    assert!(!f.store.file_state(old.state).unwrap().whole);
    assert!(!data.join("states").exists());
    assert!(
        f.store
            .open_asks()
            .unwrap()
            .iter()
            .any(|ask| { ask.question.contains("couldn't bring the saved files") })
    );
}

#[test]
fn giving_up_a_restore_leaves_the_original_states_alone() {
    let f = Folder::new();
    f.write("one", "old");
    let old = f.keep();
    let snapshot = f.store.back_up().unwrap();
    f.clock.advance(61_000);
    let prepared = f.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let waiting = fs::read_dir(f.top.path())
        .unwrap()
        .flatten()
        .find(|e| e.file_name().to_string_lossy().starts_with(".restoring-"))
        .unwrap()
        .path();
    assert!(waiting.join("states/files").is_dir());
    prepared.give_up();
    assert!(!waiting.exists());
    assert_eq!(f.bytes(old.state, "one"), b"old");
}

#[test]
fn a_full_database_leaves_the_last_list_and_its_files_whole() {
    let f = Folder::new();
    f.write("one", "old");
    let first = f.keep();
    f.store
        .with_writer(|db| {
            let pages: i64 = db.query_row("PRAGMA page_count", [], |row| row.get(0))?;
            db.pragma_update(None, "max_page_count", pages)?;
            Ok(())
        })
        .unwrap();
    for i in 0..500 {
        f.write(&format!("new-{i}"), "new");
    }
    let why = states::keep(&f.store, &f.path, Why::First, Look::ByMarks)
        .unwrap_err()
        .to_string();
    assert!(why.contains("space") || why.contains("full"), "{why}");
    assert_eq!(states::room(&f.store, &f.path).unwrap().states, 1);
    assert_eq!(f.bytes(first.state, "one"), b"old");
}

#[test]
fn now_reads_the_file_even_if_all_the_marks_match() {
    let f = Folder::new();
    f.write("one", "bytes");
    let saved = f.keep();
    let path = f.store.state_path(&hash(b"bytes"), Some(5)).unwrap();
    fs::write(&path, "other").unwrap();
    // Only a fresh copy can mend damaged bytes of the very same length.
    states::keep(&f.store, &f.path, Why::Now, Look::ByMarks).unwrap();
    assert_eq!(f.bytes(saved.state, "one"), b"bytes");
    let whole = fs::metadata(&path).unwrap().ino();
    states::keep(&f.store, &f.path, Why::Now, Look::ByMarks).unwrap();
    assert_eq!(fs::metadata(&path).unwrap().ino(), whole);
    fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
    states::keep(&f.store, &f.path, Why::Now, Look::ByMarks).unwrap();
    assert_eq!(fs::metadata(&path).unwrap().mode() & 0o777, 0o600);
    let mut damaged = fs::read_dir(f.store.dir().join("states/files/damaged")).unwrap();
    assert_eq!(
        fs::read(damaged.next().unwrap().unwrap().path()).unwrap(),
        b"other"
    );
    assert!(damaged.next().is_none());
}

#[test]
fn a_changed_time_alone_is_not_a_change_of_contents() {
    let f = Folder::new();
    f.write("one", "same");
    let saved = f.keep();
    fs::File::options()
        .write(true)
        .open(f.path.join("one"))
        .unwrap()
        .set_modified(SystemTime::now() - Duration::from_secs(60))
        .unwrap();
    let next = f.keep();
    assert!(!next.new);
    assert_eq!(saved.state, next.state);
}

#[test]
fn the_last_file_of_an_ignored_folder_counts_too() {
    let mut f = Folder::new();
    f.git(&["init", "-q"]);
    f.write(".gitignore", "/work/some/\n");
    let root = f.path.clone();
    f.path.push("work");
    fs::create_dir_all(f.path.join("some/inside")).unwrap();
    f.write("some/one", "contents");
    let options = Options {
        ignored_files: Some(1),
        ..Options::default()
    };
    let keep =
        || states::keep_with(&f.store, &f.path, Why::First, Look::ByMarks, &options).unwrap();
    assert_eq!(f.bytes(keep().state, "some/one"), b"contents");
    f.write("some/tracked", "keep");
    f.git(&["add", "-f", "some/tracked"]);
    assert_eq!(f.bytes(keep().state, "some/one"), b"contents");
    f.write("some/inside/two", "more");
    fs::rename(root.join(".git"), root.join("moving")).unwrap();
    fs::rename(root.join("moving"), root.join(".GIT")).unwrap();
    if !root.join(".git").is_dir() {
        fs::rename(root.join(".GIT"), root.join(".git")).unwrap();
    }
    let saved = keep();
    assert!(!saved.git_unanswered);
    assert_eq!(f.bytes(saved.state, "some/tracked"), b"keep");
    assert_eq!(
        f.entry(saved.state, "some"),
        Kept::LeftOut(StateLeftOut::ManyIgnored { files: 2 })
    );
    assert!(
        !f.store
            .file_state(saved.state)
            .unwrap()
            .list
            .paths
            .contains_key("some/one")
    );
}

#[test]
fn the_files_and_their_lists_do_not_expire() {
    let f = Folder::new();
    f.write("one", "old");
    let first = f.keep();
    f.clock.advance(365 * 86_400_000);
    f.write("one", "new");
    let next = f.keep();
    assert_eq!(f.bytes(first.state, "one"), b"old");
    assert_eq!(f.bytes(next.state, "one"), b"new");
    assert_eq!(states::room(&f.store, &f.path).unwrap().states, 2);
}

#[test]
#[ignore = "try with the worktree and temporary folder on different disks"]
fn a_copy_across_disks_is_checked_without_a_clone() {
    let mut f = Folder::on_disk();
    let other = TempDir::new_in(env!("CARGO_MANIFEST_DIR")).unwrap();
    f.path = other.path().to_owned();
    assert_ne!(
        fs::metadata(&f.path).unwrap().dev(),
        fs::metadata(f.store.dir()).unwrap().dev()
    );
    f.write("Mixed", "a file");
    let saved = f.keep();
    assert_eq!(f.bytes(saved.state, "Mixed"), b"a file");
    eprintln!(
        "Different disks, {} ms. Case sensitive: work {}, data {}",
        saved.took_ms,
        !f.path.join("mixed").exists(),
        !f.store.dir().join("STATES").exists()
    );
}

fn forked_history() -> (Folder, PathBuf) {
    let mut f = Folder::new();
    f.write("one", "common");
    f.keep();
    let old = f.store.back_up().unwrap();
    f.clock.advance(61_000);
    f.write("one", "in the backup");
    f.keep();
    let newer = f.store.back_up().unwrap();
    // As when a database has been put back by hand, with the newer
    // backup and the private copies still beside it.
    let dir = f.top.path().join("other");
    let backup = dir.join("backups").join(newer.dir.file_name().unwrap());
    fs::create_dir_all(&backup).unwrap();
    fs::copy(old.dir.join("nonlinear.db"), dir.join("nonlinear.db")).unwrap();
    fs::copy(newer.dir.join("nonlinear.db"), backup.join("nonlinear.db")).unwrap();
    fs::rename(f.store.dir().join("states"), dir.join("states")).unwrap();
    f.store = Arc::new(Store::open(Home::open(&dir).unwrap(), f.clock.clone()).unwrap());
    f.store.start_worked().unwrap();
    f.store.after_going_back().unwrap();
    f.clock.advance(61_000);
    f.write("one", "since then");
    // As the store calls its folder.
    let backup = f.store.dir().join(backup.strip_prefix(&dir).unwrap());
    (f, backup)
}

#[test]
fn a_database_put_back_by_hand_skips_state_ids_in_newer_backups() {
    let (f, _) = forked_history();
    assert_eq!(f.keep().state, 3);
}

fn both_histories_survive(id: i64) {
    let (mut f, backup) = forked_history();
    if id == 2 {
        f.path = f.top.path().join("separate");
        fs::create_dir(&f.path).unwrap();
        f.write("one", "since then");
    }
    let saved = f.keep();
    f.write("one", "latest");
    f.keep();
    // Both collisions can already exist in data made before the fix.
    f.store
        .write(&nonlinear_core::testing::owner_ctx(), "seed", &(), |tx| {
            tx.conn.execute(
                "UPDATE file_states SET id=?1 WHERE id=?2",
                [id, saved.state],
            )?;
            tx.event(
                "note",
                None,
                serde_json::Value::Null,
                serde_json::Value::Null,
            )
        })
        .unwrap();
    let data = f.store.dir().to_owned();
    let ready = f.store.get_ready_to_go_back(&backup).unwrap();
    drop(f.store);
    go_back(ready, Home::open(&data).unwrap()).unwrap();
    f.store = Arc::new(Store::open(Home::open(&data).unwrap(), f.clock.clone()).unwrap());
    f.store.after_going_back().unwrap();
    let ids = f
        .store
        .state_numbers(f.path.canonicalize().unwrap().to_str().unwrap())
        .unwrap();
    let all = ["common", "in the backup", "since then", "latest"];
    let expected = if id == 2 { &all[2..] } else { &all[..] };
    assert_eq!(ids.len(), expected.len());
    for (n, text) in expected.iter().enumerate() {
        assert_eq!(f.store.file_state(ids[n]).unwrap().number, n as i64 + 1);
        assert_eq!(f.bytes(ids[n], "one"), text.as_bytes());
    }
    assert!(ids[ids.len() - 2] > id);
    assert_eq!(f.keep().state, *ids.last().unwrap());
    assert!(f.store.open_asks().unwrap().iter().any(|q| {
        q.question.contains("lists of saved work folders")
            && q.question.contains("new number") == (id != 2)
            && !q.question.contains("Work since the backup is only")
    }));
}

#[test]
fn both_states_survive_a_reused_id() {
    both_histories_survive(2);
}

#[test]
fn both_states_survive_a_reused_place_in_the_folder() {
    both_histories_survive(3);
}

#[test]
fn another_spelling_of_the_data_folder_is_never_kept() {
    let f = Folder::new();
    let top = f.top.path();
    let data = top.join("WorkArea/Data");
    fs::create_dir_all(data.join("inside")).unwrap();
    let other = top.join("workarea/data");
    if !other.exists() {
        return;
    } // Only a disk that ignores case.
    let store = Store::open(Home::open(&other).unwrap(), f.clock.clone()).unwrap();
    store.start_worked().unwrap();
    let link = top.join("link");
    symlink(&data, &link).unwrap();
    for path in [&data, &link, &link.join("inside"), &top.join("WorkArea")] {
        assert!(
            states::keep(&store, path, Why::First, Look::ByMarks).is_err(),
            "{path:?}"
        );
        assert!(!store.dir().join("states").exists());
    }
}

#[test]
fn a_saved_list_never_appears_in_history() {
    let f = Folder::new();
    let before = f.store.history(None, None, 100).unwrap();
    f.keep();
    assert_eq!(
        f.store.history(None, None, 100).unwrap().len(),
        before.len()
    );
}

#[test]
fn a_removed_folder_under_a_link_still_has_a_size() {
    let mut f = Folder::new();
    let link = f.top.path().join("link");
    symlink(&f.path, &link).unwrap();
    f.path = link.join("parent/work");
    fs::create_dir_all(&f.path).unwrap();
    f.write("one", "kept");
    f.keep();
    fs::rename(link.join("parent"), link.join("away")).unwrap();
    let room = states::room(&f.store, &f.path).unwrap();
    assert_eq!((room.states, room.bytes), (1, 4));
}

#[test]
fn a_file_too_large_to_keep_never_counts_toward_either_question() {
    let f = Folder::new();
    f.write("one", "a");
    f.write("two", "too big");
    let opts = Options {
        files: Some(1),
        bytes: Some(1),
        file_bytes: Some(1),
        ..Options::default()
    };
    let saved = states::keep_with(&f.store, &f.path, Why::First, Look::ByMarks, &opts).unwrap();
    assert_eq!(
        saved.left_out,
        [("two".into(), StateLeftOut::TooBig { bytes: 7 })]
    );
}

#[test]
fn the_question_about_room_uses_familiar_units() {
    let f = Folder::new();
    f.write("one", &"a".repeat(4000));
    let opts = Options {
        bytes: Some(1),
        ..Options::default()
    };
    let error = states::keep_with(&f.store, &f.path, Why::First, Look::ByMarks, &opts).unwrap_err();
    assert!(error.to_string().contains("4 KB"), "{error}");
}

#[test]
fn a_touch_is_read_again_only_once() {
    let f = Folder::new();
    f.write("one", "earlier");
    let earlier = f.store.file_state(f.keep().state).unwrap();
    f.write("one", "same");
    let first = f.keep();
    fs::File::options()
        .write(true)
        .open(f.path.join("one"))
        .unwrap()
        .set_modified(SystemTime::now() - Duration::from_secs(60))
        .unwrap();
    f.clock
        .set((fs::metadata(f.path.join("one")).unwrap().ctime() + 3) * 1000);
    assert_eq!(f.keep().state, first.state);
    // Another scan that started earlier finishes last.
    f.store.refresh_marks(&earlier, &earlier.list);
    let path = f.store.state_path(&hash(b"same"), Some(4)).unwrap();
    fs::write(&path, "test").unwrap();
    assert_eq!(f.keep().state, first.state);
    assert_eq!(fs::read(path).unwrap(), b"test");
}

#[test]
fn an_atomic_save_during_the_scan_is_kept() {
    let f = Folder::new();
    f.git(&["init", "-q"]);
    f.write("one", "old");
    let replacement = f.top.path().join("replacement");
    fs::write(&replacement, "new words").unwrap();
    let mut opts = Options::default();
    opts.watching.git = f.top.path().join("git");
    stand_in(
        &opts.watching.git,
        &format!(
            "cat >/dev/null\nmv '{}' '{}'",
            replacement.display(),
            f.path.join("one").display()
        ),
    );
    let saved = states::keep_with(&f.store, &f.path, Why::First, Look::ByMarks, &opts).unwrap();
    assert_eq!(f.bytes(saved.state, "one"), b"new words");
}

#[test]
fn a_file_with_a_time_in_the_scan_tick_is_read_again() {
    let f = Folder::new();
    f.write("one", "old");
    let info = fs::metadata(f.path.join("one")).unwrap();
    let time = (info.ctime(), info.ctime_nsec()).max((info.mtime(), info.mtime_nsec()));
    f.clock.set(time.0 * 1000 + time.1 / 1_000_000 + 1);
    let state = f.keep();
    assert!(
        f.store.file_state(state.state).unwrap().list.paths["one"]
            .marks
            .is_none()
    );
    let path = f.store.state_path(&hash(b"old"), Some(3)).unwrap();
    // Damage of the same length distinguishes a fresh read from reuse.
    fs::write(&path, "bad").unwrap();
    f.clock.advance(2000);
    assert_eq!(f.keep().state, state.state);
    assert_eq!(fs::read(&path).unwrap(), b"old");
    fs::write(&path, "bad").unwrap();
    assert_eq!(f.keep().state, state.state);
    assert_eq!(fs::read(path).unwrap(), b"bad");
}

#[cfg(target_os = "macos")]
#[test]
#[ignore = "sets a Finder lock on a throwaway file"]
fn a_finder_locked_file_keeps_its_lock_and_its_copy_is_private() {
    use std::os::macos::fs::MetadataExt as _;
    for (lock, unlock) in [("uchg", "nouchg"), ("uappnd", "nouappnd")] {
        let f = Folder::new();
        f.write("one", "locked");
        let path = f.path.join("one");
        let set = |flags: &str, file: &Path| {
            Command::new("/usr/bin/chflags")
                .args([flags])
                .arg(file)
                .status()
                .unwrap()
                .success()
        };
        assert!(set(lock, &path));
        let before = fs::metadata(&path).unwrap().st_flags();
        let result = states::keep(&f.store, &f.path, Why::First, Look::EveryFile);
        let after = fs::metadata(&path).unwrap().st_flags();
        assert!(set(unlock, &path));
        let tmp = f.store.dir().join("states/files/tmp");
        let leftovers = fs::read_dir(tmp)
            .unwrap()
            .map(|e| e.unwrap().path())
            .collect::<Vec<_>>();
        for file in &leftovers {
            assert!(set(unlock, file));
        }
        assert_eq!(before, after);
        let state = result.unwrap();
        assert_eq!(f.bytes(state.state, "one"), b"locked");
        assert!(leftovers.is_empty());
        assert_eq!(
            fs::metadata(f.store.state_path(&hash(b"locked"), Some(6)).unwrap())
                .unwrap()
                .mode()
                & 0o777,
            0o600
        );
    }
}

#[test]
fn a_restore_during_an_unchanged_scan_stops_the_keeper() {
    let f = Folder::new();
    f.git(&["init", "-q"]);
    f.keep();
    let backup = f.store.back_up().unwrap();
    f.clock.advance(61_000);
    let mut options = Options::default();
    options.watching.git = f.top.path().join("git");
    options.watching.patience = Duration::from_secs(30);
    let asked = f.top.path().join("asked");
    let answer = f.top.path().join("answer");
    stand_in(
        &options.watching.git,
        &format!(
            "cat >/dev/null\n: > '{}'\nwhile [ ! -f '{}' ]; do sleep 0.01; done",
            asked.display(),
            answer.display()
        ),
    );
    std::thread::scope(|scope| {
        let keeping = scope
            .spawn(|| states::keep_with(&f.store, &f.path, Why::Before, Look::ByMarks, &options));
        let start = Instant::now();
        while !asked.exists() {
            assert!(start.elapsed() < Duration::from_secs(10));
            std::thread::sleep(Duration::from_millis(10));
        }
        f.store.pause_removals(false);
        let ready = f.store.get_ready_to_go_back(&backup.dir).unwrap();
        ready.give_up();
        f.store.allow_removals();
        fs::write(answer, "").unwrap();
        let result = keeping.join().unwrap();
        assert!(
            matches!(result, Err(nonlinear_core::CoreError::GoingBack)),
            "{result:?}"
        );
    });
}

#[test]
fn a_removed_relative_folder_still_has_a_size() {
    let mut f = Folder::new();
    let dir = TempDir::new_in(".").unwrap();
    f.path = PathBuf::from(dir.path().file_name().unwrap());
    f.write("one", "kept");
    f.keep();
    drop(dir);
    let room = states::room(&f.store, &f.path).unwrap();
    assert_eq!((room.states, room.bytes), (1, 4));
}

#[test]
fn stopping_refuses_both_an_unchanged_scan_and_a_new_copy() {
    let f = Folder::new();
    f.write("one", "one");
    let original = f.keep();
    // A chat can stop a confirmed copy even while Git has yet to answer.
    f.write("one", "changed");
    f.write(".git", "");
    let stop = std::sync::atomic::AtomicBool::new(false);
    let mut options = Options {
        stop: Some(&stop),
        confirmed: true,
        wait: None,
        ..Options::default()
    };
    options.watching.git = f.top.path().join("git");
    let asked = f.top.path().join("asked");
    stand_in(
        &options.watching.git,
        &format!(": > '{}'\nexec sleep 30", asked.display()),
    );
    std::thread::scope(|scope| {
        let keeping = scope
            .spawn(|| states::keep_with(&f.store, &f.path, Why::Before, Look::ByMarks, &options));
        let start = Instant::now();
        while !asked.exists() {
            assert!(start.elapsed() < Duration::from_secs(10));
            std::thread::sleep(Duration::from_millis(10));
        }
        stop.store(true, std::sync::atomic::Ordering::SeqCst);
        assert!(matches!(
            keeping.join().unwrap(),
            Err(nonlinear_core::CoreError::Stopping)
        ));
    });
    assert_eq!(states::room(&f.store, &f.path).unwrap().states, 1);
    assert_eq!(f.bytes(original.state, "one"), b"one");
    f.store.stop_saving().unwrap();
    let skipped = states::keep(&f.store, &f.path, Why::Before, Look::ByMarks);
    let copied = f.store.start_state(None).keep_file(
        &mut fs::File::open(f.path.join("one")).unwrap(),
        10,
        Some(1),
    );
    assert!(
        matches!(skipped, Err(nonlinear_core::CoreError::Stopping))
            && matches!(copied, Err(nonlinear_core::CoreError::Stopping)),
        "{skipped:?} {copied:?}"
    );
}

#[test]
fn what_cant_be_counted_of_a_reply_is_said() {
    let f = Folder::new();
    for name in ["known", "lost"] {
        f.write(name, name);
    }
    let before = f.keep().state;
    for name in ["known", "lost"] {
        f.write(name, "after");
    }
    let after = f.keep().state;
    let counted = |before, after, names: &[String]| {
        let steps = nonlinear_core::TurnSteps {
            named: names.iter().cloned().collect(),
            ..Default::default()
        };
        let all =
            f.store
                .turn_changes(before, after, &steps, &mut Default::default(), |_, _, _| {});
        all.unwrap().unwrap()
    };
    let two = ["known".to_owned(), "lost".to_owned()];
    assert!(!counted(before, after, &two).at_least);
    fs::remove_file(f.store.state_path(&hash(b"lost"), Some(4)).unwrap()).unwrap();
    let changed = counted(before, after, &two);
    let lines: Vec<_> = changed.files.iter().map(|file| file.lines).collect();
    assert_eq!(lines, [Some((1, 1)), None]);
    assert!(changed.at_least);

    // The list ends at 300, but the totals include every file that fits.
    let many: Vec<_> = (0..301).map(|i| format!("many-{i:03}")).collect();
    for name in &many {
        f.write(name, "new");
    }
    let changed = counted(after, f.keep().state, &many);
    assert_eq!(
        (changed.count, changed.files.len(), changed.added),
        (301, 300, 301)
    );
    assert!(!changed.at_least);
}
