use std::cell::{Cell, RefCell};
use std::fs::{self, Permissions};
use std::io;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};

use rustix::io::Errno;
use tempfile::TempDir;

use super::{MOST, NotWritten, Unread, read, swap};

struct Bench {
    dir: TempDir,
    file: PathBuf,
}

fn bench(text: &str) -> Bench {
    let dir = TempDir::new().unwrap();
    let file = dir.path().canonicalize().unwrap().join("settings.json");
    fs::write(&file, text).unwrap();
    Bench { dir, file }
}

impl Bench {
    fn text(&self) -> String {
        fs::read_to_string(&self.file).unwrap()
    }

    /// What is in all the other files beside it.
    fn others(&self) -> Vec<String> {
        let all = fs::read_dir(self.dir.path()).unwrap();
        let all = all.map(|entry| entry.unwrap().path());
        let others = all.filter(|path| path.file_name() != self.file.file_name());
        others
            .map(|path| fs::read_to_string(path).unwrap())
            .collect()
    }
}

/// As a program writes its settings: a new file beside it, which takes its place.
fn writes(file: &Path, text: &str) {
    let new = file.with_extension("new");
    fs::write(&new, text).unwrap();
    fs::rename(new, file).unwrap();
}

/// One step after the other: what somebody writes right before each time that two files are to
/// change places.
fn after(texts: &[&str]) -> impl Fn(&Path, &Path) -> io::Result<()> {
    let texts: Vec<String> = texts.iter().map(|&text| text.into()).collect();
    let times = Cell::new(0);
    move |new, file| {
        if let Some(text) = texts.get(times.replace(times.get() + 1)) {
            writes(file, text);
        }
        swap(new, file)
    }
}

fn no_swap(_: &Path, _: &Path) -> io::Result<()> {
    Err(Errno::NOTSUP.into())
}

/// The same disk, and somebody writes after the first look.
fn no_swap_after(text: &str) -> impl Fn(&Path, &Path) -> io::Result<()> {
    move |_, file| {
        writes(file, text);
        no_swap(file, file)
    }
}

#[test]
fn what_came_out_is_the_copy() {
    for can_swap in [true, false] {
        let b = bench("old");
        fs::set_permissions(&b.file, Permissions::from_mode(0o640)).unwrap();
        let seen = read(&b.file).unwrap();
        match can_swap {
            true => seen.replace("new").unwrap(),
            false => seen.replace_with("new", &no_swap).unwrap(),
        }
        assert_eq!((b.text().as_str(), b.others()), ("new", vec!["old".into()]));
        for entry in fs::read_dir(b.dir.path()).unwrap() {
            let mode = entry.unwrap().metadata().unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o640);
        }
    }
}

/// Nothing is even swapped then: its program could read our text for a moment.
#[test]
fn a_file_that_has_changed_since_stays_and_leaves_no_copy() {
    let never = |_: &Path, _: &Path| -> io::Result<()> { panic!("swapped") };
    let b = bench("old");
    let seen = read(&b.file).unwrap();
    writes(&b.file, "theirs");
    let done = seen.replace_with("new", &never);
    assert!(matches!(done, Err(NotWritten::Changed)), "{done:?}");
    assert_eq!((b.text().as_str(), b.others()), ("theirs", vec![]));
    // Where nothing can be swapped there is another look, after the copy was made.
    let seen = read(&b.file).unwrap();
    let done = seen.replace_with("new", &no_swap_after("theirs again"));
    assert!(matches!(done, Err(NotWritten::Changed)), "{done:?}");
    assert_eq!((b.text().as_str(), b.others()), ("theirs again", vec![]));
    // Gone altogether is another one too.
    let seen = read(&b.file).unwrap();
    fs::rename(&b.file, b.dir.path().join("away")).unwrap();
    let done = seen.replace("new");
    assert!(matches!(done, Err(NotWritten::Changed)), "{done:?}");
    assert!(!b.file.exists());
}

/// The copies that the answer names, by what is in them.
fn copies(done: Result<(), NotWritten>) -> Vec<String> {
    let Err(NotWritten::BothWrote(kept)) = done else {
        panic!("{done:?}");
    };
    assert!(kept.no_copy.is_empty(), "{kept:?}");
    let read = kept
        .copies
        .iter()
        .map(|copy| fs::read_to_string(copy).unwrap());
    read.collect()
}

/// Its program writes at the worst moments: whatever is the newest is what stays, and each
/// text that came out is beside it.
#[test]
fn nothing_that_its_program_writes_meanwhile_is_lost() {
    for texts in [
        &["one"][..],
        &["one", "two"],
        &["one", "two", "three", "four"],
    ] {
        let b = bench("old");
        fs::set_permissions(&b.file, Permissions::from_mode(0o640)).unwrap();
        let seen = read(&b.file).unwrap();
        let writes_all = after(texts);
        let and_rights = |new: &Path, file: &Path| {
            let done = writes_all(new, file);
            // What its program writes has the rights that it gives.
            fs::set_permissions(new, Permissions::from_mode(0o640)).unwrap();
            done
        };
        let done = seen.replace_with("new", &and_rights);
        assert_eq!(copies(done), texts);
        assert_eq!(&b.text(), texts.last().unwrap());
        let mut others = b.others();
        others.sort_by_key(|text| texts.iter().position(|one| one == text));
        assert_eq!(others, texts);
        for entry in fs::read_dir(b.dir.path()).unwrap() {
            let entry = entry.unwrap();
            if entry.path() != b.file {
                let mode = entry.metadata().unwrap().permissions().mode() & 0o777;
                assert_eq!(mode, 0o640, "{}", entry.path().display());
            }
        }
    }
    // It reads ours while that is in there for a moment, adds its next change, and writes all of
    // it once its last one is back. That one is in the settings no more, but beside them.
    let b = bench("old");
    let seen = read(&b.file).unwrap();
    let times = Cell::new(0);
    let read_by_it = RefCell::new(String::new());
    let adds = |new: &Path, file: &Path| {
        times.set(times.get() + 1);
        match times.get() {
            1 => writes(file, "old+one"),
            2 => *read_by_it.borrow_mut() = fs::read_to_string(file).unwrap(),
            _ => {}
        }
        swap(new, file)?;
        if times.get() == 2 {
            writes(file, &format!("{}+two", read_by_it.borrow()));
        }
        Ok(())
    };
    assert_eq!(copies(seen.replace_with("new", &adds)), ["old+one"]);
    assert_eq!(b.text(), "new+two");
    // One that never stops is given up on, and everything that came out is still beside it.
    let b = bench("old");
    let seen = read(&b.file).unwrap();
    let times = Cell::new(0);
    let always = |new: &Path, file: &Path| {
        times.set(times.get() + 1);
        writes(file, &times.get().to_string());
        swap(new, file)
    };
    let copies = copies(seen.replace_with("new", &always));
    let all: Vec<String> = (1..=times.get()).map(|nth| nth.to_string()).collect();
    assert_eq!(copies, all);
    // Each text went in the next time but the last one, which is only beside it.
    assert_eq!(b.text(), all[all.len() - 2]);
}

/// The way back is barred too. Then what came out is kept, and never goes with the new file.
#[test]
fn what_cant_go_back_stays_beside_it() {
    let b = bench("old");
    let seen = read(&b.file).unwrap();
    let times = Cell::new(0);
    let once = |new: &Path, file: &Path| {
        times.set(times.get() + 1);
        if times.get() == 1 {
            writes(file, "theirs");
            return swap(new, file);
        }
        Err(Errno::IO.into())
    };
    assert_eq!(copies(seen.replace_with("new", &once)), ["theirs"]);
    assert_eq!(b.others(), ["theirs"]);
}

/// No room for a copy, say. What came out goes back all the same, and nobody hears that nothing
/// happened. What can still be kept without room is kept.
#[test]
fn what_no_copy_can_be_made_of_goes_back_and_is_named() {
    // How often its program writes, and what is kept: of the last text but one there is a file.
    for (texts, there, copies) in [
        (&["one"][..], "one", &[][..]),
        (&["one", "two"], "two", &["one"]),
        (&["one", "two", "three"], "three", &["two"]),
    ] {
        let b = bench("old");
        // Copies lie beside the link, and nothing can be put there from the first change on.
        let link = b.dir.path().join("elsewhere/link.json");
        let folder = link.parent().unwrap();
        fs::create_dir(folder).unwrap();
        symlink(&b.file, &link).unwrap();
        let mode = |mode| fs::set_permissions(folder, Permissions::from_mode(mode)).unwrap();
        let seen = read(&link).unwrap();
        let writes_all = after(texts);
        let and_closed = |new: &Path, file: &Path| {
            mode(0o555);
            writes_all(new, file)
        };
        let done = seen.replace_with("new", &and_closed);
        mode(0o755);
        let Err(NotWritten::BothWrote(kept)) = done else {
            panic!("{texts:?}: {done:?}");
        };
        assert_eq!(b.text(), there);
        let read = kept.copies.iter().map(|it| fs::read_to_string(it).unwrap());
        assert_eq!(read.collect::<Vec<_>>(), copies);
        assert_eq!(kept.no_copy.len(), texts.len() - copies.len(), "{kept:?}");
        for none in &kept.no_copy {
            assert_eq!(none.why, io::ErrorKind::PermissionDenied);
        }
        assert!(kept.no_copy.is_sorted_by_key(|none| none.at));
        // There is nothing else beside it, and no half copy.
        let files = fs::read_dir(b.dir.path()).unwrap().count();
        assert_eq!(files, 2 + copies.len());
        assert_eq!(fs::read_dir(folder).unwrap().count(), 1);
    }
}

#[test]
fn one_that_somebody_has_made_just_now_is_never_written_over() {
    let b = bench("");
    fs::rename(&b.file, b.dir.path().join("away")).unwrap();
    let seen = read(&b.file).unwrap();
    assert_eq!(seen.text, None);
    fs::write(&b.file, "theirs").unwrap();
    let done = seen.replace("new");
    assert!(matches!(done, Err(NotWritten::Changed)), "{done:?}");
    assert_eq!(b.text(), "theirs");
}

/// A folder of such files often goes to other people, and the copy can have a key in it.
#[test]
fn the_copy_of_a_link_lies_beside_the_link() {
    let b = bench("old");
    let link = b.dir.path().join("elsewhere/link.json");
    fs::create_dir(link.parent().unwrap()).unwrap();
    symlink(&b.file, &link).unwrap();
    read(&link).unwrap().replace("new").unwrap();
    assert_eq!(b.text(), "new");
    assert!(link.symlink_metadata().unwrap().is_symlink());
    let names = |folder: &Path| -> Vec<String> {
        let all = fs::read_dir(folder).unwrap();
        let mut all: Vec<_> = all
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        all.sort();
        all
    };
    assert_eq!(names(b.dir.path()), ["elsewhere", "settings.json"]);
    let beside = names(link.parent().unwrap());
    assert_eq!(beside.len(), 2, "{beside:?}");
    assert!(beside[1].starts_with("link.json.before-nonlinear-"));
}

#[test]
fn a_file_that_may_not_be_changed_is_known_before() {
    let b = bench("old");
    let may = || read(&b.file).unwrap().may_change();
    let mode = |path: &Path, mode| fs::set_permissions(path, Permissions::from_mode(mode)).unwrap();
    assert!(may());
    mode(&b.file, 0o444);
    assert!(!may());
    mode(&b.file, 0o644);
    mode(b.dir.path(), 0o555);
    assert!(!may());
    mode(b.dir.path(), 0o755);
    assert!(may());
    // Locked in the Finder.
    let lock = |word| {
        let done = std::process::Command::new("/usr/bin/chflags")
            .arg(word)
            .arg(&b.file)
            .status();
        assert!(done.unwrap().success());
    };
    lock("uchg");
    let locked = may();
    lock("nouchg");
    assert!(!locked);
}

#[test]
fn a_file_that_is_too_large_isnt_looked_into() {
    let most = usize::try_from(MOST).unwrap();
    let b = bench(&" ".repeat(most));
    assert_eq!(read(&b.file).unwrap().text.unwrap().len(), most);
    fs::write(&b.file, " ".repeat(most + 1)).unwrap();
    assert_eq!(read(&b.file).err(), Some(Unread::TooLarge));
}
