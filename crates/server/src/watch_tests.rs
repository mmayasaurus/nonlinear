//! What a watch makes of what the system tells it, without waiting for the system.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::Permissions;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::sync::mpsc;

use notify::event::{DataChange, Flag, ModifyKind};
use tempfile::TempDir;

use super::*;

const ROOT: &str = "/a/tree";

fn changed(name: &str) -> Event {
    let kind = EventKind::Modify(ModifyKind::Data(DataChange::Content));
    Event::new(kind).add_path(Path::new(ROOT).join(name))
}

fn quick() -> Watching {
    Watching {
        look: Duration::from_millis(20),
        ..Watching::default()
    }
}

/// The files that git would be asked about after a watch was told of these.
fn left(shared: &Shared, events: &[Event]) -> Vec<String> {
    for event in events {
        shared.note(Path::new(ROOT), event);
    }
    let files = shared.state().take();
    let names = files.into_iter().map(|file| file.to_str().unwrap().into());
    names.collect()
}

#[test]
fn only_files_that_can_count_are_kept() {
    let shared = Shared::default();
    shared.leave_out(&["/a/tree/data".into()]);
    shared.state().apart.insert("target".into());
    shared.state().apart.insert("packages/one/dist".into());
    let mut kept = [
        "src/main.rs",
        "git",
        ".gitignore",
        ".github/ci.yml",
        "targets/x",
        "packages/one/src/x",
        "database",
    ];
    let others = [
        ".git/index",
        ".git",
        "vendor/lib/.git/HEAD",
        ".DS_Store",
        "src/.DS_Store",
        "src/._main.rs",
        "src/.non-save-abc123",
        "target/debug/x",
        "target",
        "packages/one/dist/a/b/c",
        "data/nonlinear.db-wal",
        "data",
        // A second time is no other file.
        "src/main.rs",
    ];
    let all: Vec<Event> = kept
        .iter()
        .chain(&others)
        .map(|name| changed(name))
        .collect();
    let mut found = left(&shared, &all);
    found.sort_unstable();
    kept.sort_unstable();
    assert_eq!(found, kept);

    // Folders by themselves, somewhere else, and word that some were left out.
    let of = |kind| Event::new(kind).add_path(Path::new(ROOT).join("src/x"));
    let nothing = [
        of(EventKind::Create(CreateKind::Folder)),
        of(EventKind::Remove(RemoveKind::Folder)),
        of(EventKind::Other).set_flag(Flag::Rescan),
        Event::new(EventKind::Any).add_path("/a/tree-2/x".into()),
    ];
    assert_eq!(left(&shared, &nothing), [] as [&str; 0]);
    assert!(!shared.state().look);
}

#[test]
fn a_flood_is_kept_within_bounds_and_hides_no_other_folder() {
    let shared = Shared::default();
    for number in 0..10_000 {
        shared.note(Path::new(ROOT), &changed(&format!("build/{number}.o")));
    }
    let kept = left(&shared, &[changed("src/main.rs")]);
    assert_eq!(kept.len(), IN_ONE_FOLDER + 1);
    assert!(kept.contains(&"src/main.rs".to_owned()));
    for number in 0..10_000 {
        shared.note(Path::new(ROOT), &changed(&format!("build/{number}/x.o")));
    }
    assert_eq!(left(&shared, &[]).len(), IN_ALL);
    // Once there is a sign to pass on, nothing more has to be known.
    shared.state().sign = true;
    assert_eq!(left(&shared, &[changed("src/main.rs")]), [] as [&str; 0]);
    shared.state().sign = false;
    assert_eq!(left(&shared, &[changed("src/main.rs")]), ["src/main.rs"]);
}

#[test]
fn a_watch_waits_for_more_and_no_longer_than_it_has_to() {
    let shared = Shared::default();
    let how = quick();
    // With nothing to do it only looks whether all is well.
    let now = Instant::now();
    assert_eq!(shared.wait(&how, now), Some(Vec::new()));
    // Not right after a question, though it still looks in between.
    shared.note(Path::new(ROOT), &changed("a"));
    let not_before = Instant::now() + 2 * GATHERING;
    let mut looks = 0;
    let files = loop {
        match shared.wait(&how, not_before) {
            Some(files) if files.is_empty() => looks += 1,
            files => break files,
        }
    };
    assert!(Instant::now() >= not_before && looks > 0);
    assert_eq!(files, Some(vec!["a".into()]));
    // What happens to the worktree itself is looked at at once.
    let slow = Watching {
        look: Duration::from_secs(1000),
        ..quick()
    };
    let itself = Event::new(EventKind::Remove(RemoveKind::Any)).add_path(ROOT.into());
    shared.note(Path::new(ROOT), &itself);
    assert_eq!(shared.wait(&slow, now), Some(Vec::new()));
    // And it stops when it is told to, also while it waits.
    thread::scope(|both| {
        let waits = both.spawn(|| shared.wait(&slow, now));
        shared.state().stop = true;
        shared.woken.notify_all();
        assert_eq!(waits.join().unwrap(), None);
    });
}

/// A watch as the rounds see it. Its thread ends when the sender goes.
fn watch_that(ends: Result<(), Why>) -> (Watch, mpsc::Sender<()>) {
    let (go_on, wait) = mpsc::channel::<()>();
    let thread = thread::spawn(move || {
        let _ = wait.recv();
        ends
    });
    let watch = Watch {
        shared: Arc::default(),
        thread: Some(thread),
        begun: Instant::now(),
        ended: None,
        said: None,
        passed_on: None,
    };
    (watch, go_on)
}

fn wait_for_the_end(watch: &Watch) {
    while !watch.is_over() {
        thread::yield_now();
    }
}

#[test]
fn a_disk_that_does_not_answer_is_no_watch() {
    let how = Watching {
        patience: Duration::from_secs(1),
        ..quick()
    };
    let (mut watch, _go_on) = watch_that(Ok(()));
    assert!(!watch.runs(&how), "it hasn't begun");
    watch.shared.state().in_order = Some(Instant::now());
    watch.shared.state().sign = true;
    assert!(watch.runs(&how) && watch.has_a_sign(&how));
    assert_eq!(watch.is_silent(&how), None);
    // Since then its thread waits for the disk.
    let long_ago = Instant::now().checked_sub(how.late());
    watch.shared.state().in_order = Some(long_ago.unwrap());
    assert!(!watch.runs(&how) && !watch.has_a_sign(&how));
    assert_eq!(watch.is_silent(&how), Some(Why::Silent));
    assert_eq!(watch.is_silent(&how), None, "it is said once");
    // Nor is a second one started, which would only wait too.
    watch.stop();
    assert!(!watch.is_over() && !watch.can_begin_again(&how));
}

#[test]
fn why_a_watch_ended_is_said_once_and_decides_when_it_is_tried_again() {
    // Neither pause is over while this runs, or both are.
    let how = Watching {
        look: Duration::from_secs(1000),
        ..quick()
    };
    let soon = Watching {
        look: Duration::ZERO,
        ..quick()
    };
    let at_last = Watching {
        between: Duration::ZERO,
        ..soon.clone()
    };
    for (ends, says, soon_enough) in [
        (Ok(()), None, true),
        (Err(Why::Gone), Some(Why::Gone), true),
        (Err(Why::Git), Some(Why::Git), false),
        (Err(Why::Closed), Some(Why::Closed), false),
    ] {
        let (mut watch, go_on) = watch_that(ends);
        watch.shared.state().in_order = Some(Instant::now());
        assert_eq!(watch.has_ended(), None);
        drop(go_on);
        wait_for_the_end(&watch);
        assert!(!watch.runs(&how));
        assert_eq!(watch.has_ended(), says);
        assert_eq!(watch.has_ended(), None);
        // One that was told to stop has nothing to wait for.
        assert_eq!(watch.can_begin_again(&how), says.is_none(), "{ends:?}");
        assert_eq!(watch.can_begin_again(&soon), soon_enough, "{ends:?}");
        assert!(watch.can_begin_again(&at_last));
        // The same again is nothing new.
        let (mut again, go_on) = watch_that(ends);
        again.said = watch.said;
        drop(go_on);
        wait_for_the_end(&again);
        assert_eq!(again.has_ended(), None);
    }
}

#[test]
fn a_folder_is_only_watched_if_all_of_it_can_be_seen() {
    let dir = TempDir::new().unwrap();
    let top = dir.path().canonicalize().unwrap();
    let home = top.join("home");
    let tree = home.join("tree");
    for folder in [&top, &home, &tree] {
        fs::create_dir_all(folder.join(".git")).unwrap();
    }
    let look_up = |root: &Path| Placed::look_up(root, Some(&home)).map(|placed| placed.number);
    let found = look_up(&tree).unwrap();
    for never in [home.as_path(), &top, Path::new("/")] {
        assert_eq!(look_up(never), Err(Why::Home), "{never:?}");
    }
    assert_eq!(look_up(&top.join("nowhere")), Err(Why::Gone));
    assert_eq!(look_up(&tree.join(".git")), Err(Why::Gone));
    // A link isn't the folder that it leads to.
    let link = home.join("link");
    symlink(&tree, &link).unwrap();
    assert_eq!(look_up(&link), Err(Why::Gone));
    // As macOS does it with a folder that a program may not look into.
    let mode = |mode| fs::set_permissions(&tree, Permissions::from_mode(mode)).unwrap();
    mode(0o100);
    let closed = look_up(&tree);
    mode(0o700);
    assert_eq!(closed, Err(Why::Closed));
    assert_eq!(look_up(&tree), Ok(found));
}

/// What was a folder can be a link by the time that git is asked, and it refuses to look
/// behind one. That must not take the other files with it.
#[test]
fn a_file_behind_a_link_spoils_nothing() {
    let dir = TempDir::new().unwrap();
    let root = dir.path().join("tree");
    let git = |args: &[&str]| {
        let mut command = std::process::Command::new("git");
        command.args(args).arg(&root);
        command.env("GIT_CONFIG_GLOBAL", "/dev/null");
        assert!(command.output().unwrap().status.success());
    };
    git(&["init", "-q"]);
    symlink(dir.path(), root.join("link")).unwrap();
    let git = Git {
        program: Path::new("git"),
        patience: Duration::from_secs(60),
        worktree: &root,
    };
    let counts = |files: &[&str]| {
        let files = files.iter().map(Into::into).collect();
        judge(&root, &git, files).unwrap().real_work
    };
    assert!(!counts(&["link/x"]));
    assert!(counts(&["link/x", "src/main.rs"]));
    // The link itself is somebody's work.
    assert!(counts(&["link"]));
}

#[test]
fn whatever_is_said_about_a_worktree_has_no_path_in_it() {
    for why in [
        Why::Gone,
        Why::Home,
        Why::Closed,
        Why::Elsewhere,
        Why::Git,
        Why::Silent,
        Why::System,
        Why::Crash,
    ] {
        let said = why.to_string();
        assert!(!said.contains('/') && !said.ends_with('.'), "{said}");
    }
}
