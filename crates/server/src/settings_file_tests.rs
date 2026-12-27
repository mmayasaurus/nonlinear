use std::cell::Cell;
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

/// Its program writes at the worst moments: whatever is the newest is what stays.
#[test]
fn nothing_that_its_program_writes_meanwhile_is_lost() {
    for texts in [
        &["one"][..],
        &["one", "two"],
        &["one", "two", "three", "four"],
    ] {
        let b = bench("old");
        let seen = read(&b.file).unwrap();
        let done = seen.replace_with("new", &after(texts));
        assert!(matches!(done, Err(NotWritten::Changed)), "{done:?}");
        assert_eq!(&b.text(), texts.last().unwrap());
        assert_eq!(b.others(), Vec::<String>::new(), "{texts:?}");
    }
    // One that never stops is given up on, and what came out last is still beside it.
    let b = bench("old");
    let seen = read(&b.file).unwrap();
    let times = Cell::new(0);
    let always = |new: &Path, file: &Path| {
        times.set(times.get() + 1);
        writes(file, &times.get().to_string());
        swap(new, file)
    };
    let done = seen.replace_with("new", &always);
    assert!(matches!(done, Err(NotWritten::KeptBeside)), "{done:?}");
    let mut left = b.others();
    left.push(b.text());
    left.sort();
    let last = times.get();
    let mut expected = vec![(last - 1).to_string(), last.to_string()];
    expected.sort();
    assert_eq!(left, expected);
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
    let done = seen.replace_with("new", &once);
    assert!(matches!(done, Err(NotWritten::KeptBeside)), "{done:?}");
    assert_eq!(b.others(), ["theirs"]);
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
