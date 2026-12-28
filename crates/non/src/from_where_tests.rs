#![allow(clippy::unwrap_used)]

use std::fs;
use std::io::Read;
use std::os::unix::fs::symlink;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use tempfile::TempDir;

use super::{Attachable, look, opened};

/// A folder where somebody works, with a harmless file in `d`, and a data folder beside it.
struct Folders {
    _dir: TempDir,
    works: PathBuf,
    home: PathBuf,
    given: PathBuf,
}

impl Folders {
    fn new() -> Folders {
        let dir = TempDir::new().unwrap();
        let top = dir.path().canonicalize().unwrap();
        let (works, home) = (top.join("work"), top.join("data"));
        for (folder, words) in [(works.join("d"), "harmless"), (home.clone(), "the keys")] {
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join("keys.json"), words).unwrap();
        }
        symlink(&home, works.join("link")).unwrap();
        Folders {
            _dir: dir,
            given: works.join("d/keys.json"),
            works,
            home,
        }
    }

    fn look(&self) -> Result<Attachable, String> {
        look(&self.given, &self.works, &self.home, true, String::new)
    }

    /// Puts a link to the data folder in the place of `d`, or takes it away again.
    fn swap(&self, away: bool) {
        let [d, aside, link] = ["d", "aside", "link"].map(|name| self.works.join(name));
        let (first, then) = match away {
            true => ((&d, &aside), (&link, &d)),
            false => ((&d, &link), (&aside, &d)),
        };
        for (from, to) in [first, then] {
            fs::rename(from, to).unwrap();
        }
    }
}

fn words(mut file: &fs::File) -> String {
    let mut words = String::new();
    file.read_to_string(&mut words).unwrap();
    words
}

/// Whatever gets that name meanwhile. The file that goes is the one that was judged.
#[test]
fn a_folder_that_is_swapped_after_the_look_changes_nothing() {
    let folders = Folders::new();
    let file = folders.look().unwrap();
    folders.swap(true);
    assert_eq!(fs::read(&folders.given).unwrap(), b"the keys");
    assert_eq!(words(file.file()), "harmless");
    assert_eq!(file.from, None);
    assert!(folders.look().is_err());
}

#[test]
fn a_folder_that_is_swapped_all_the_time_never_lets_the_keys_out() {
    let folders = Folders::new();
    let over = AtomicBool::new(false);
    thread::scope(|threads| {
        threads.spawn(|| {
            while !over.load(Ordering::Relaxed) {
                folders.swap(true);
                folders.swap(false);
            }
        });
        let looks: Vec<String> = (0..60_000)
            .filter_map(|_| folders.look().ok())
            .map(|file| words(file.file()))
            .collect();
        over.store(true, Ordering::Relaxed);
        assert!(!looks.is_empty());
        assert!(looks.iter().all(|words| words == "harmless"));
    });
}

#[test]
fn what_isnt_a_file_is_refused_with_its_path() {
    let folders = Folders::new();
    let nothing = folders.works.join("nothing");
    for path in [&nothing, &folders.works] {
        let refused = look(path, &folders.works, &folders.home, true, String::new);
        let why = refused.err().unwrap();
        let last = why.lines().last().unwrap();
        assert_eq!(last, format!("> {}", path.display()));
    }
}

/// It can get the name of the file after the look at it, and before it is opened.
#[test]
fn what_isnt_a_file_by_the_time_it_is_opened_is_refused_and_keeps_nobody_waiting() {
    let folders = Folders::new();
    let pipe = folders.works.join("pipe");
    let made = Command::new("mkfifo").arg(&pipe).status().unwrap();
    assert!(made.success());
    for instead in [pipe, folders.works.join("d")] {
        let (says, hears) = mpsc::channel();
        let path = instead.clone();
        thread::spawn(move || says.send(opened(&path).is_err()));
        let refused = hears.recv_timeout(Duration::from_secs(20));
        assert_eq!(refused, Ok(true), "{}", instead.display());
    }
    assert!(opened(&folders.given).is_ok());
}
