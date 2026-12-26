//! What counts as work: a file that git doesn't ignore, in this worktree and in no other
//! one inside it, that isn't Nonlinear's own.

use std::collections::{BTreeSet, HashMap};
use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::Read;
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use crate::git::{By, Git, NoAnswer};

/// About how many files that changed, and folders that they are in, git looks for at first
/// in all that it keeps. For each of them it goes through everything: 50 took it 0.3 s in
/// a repository of 500,000 files, and 5,000 took 25 s.
const FEW: usize = 50;
/// If it took less than this, it is asked about four times as many the next time.
const QUICK: Duration = Duration::from_millis(100);

/// How much is read of a file that says where a repository is. No path is that long.
const LONGEST: u64 = 5000;

/// Whether a file can be somebody's work, by its name alone. Neither what git keeps for
/// itself is, nor what macOS leaves in folders that somebody looked into, nor what
/// `non save` hasn't finished yet.
pub(crate) fn can_count(path: &Path) -> bool {
    path.components().all(|part| {
        let name = part.as_os_str().as_bytes();
        let starts = |with: &[u8]| name.starts_with(with);
        name != b".git" && name != b".DS_Store" && !starts(b"._") && !starts(b".non-save-")
    })
}

/// What came of looking at files that changed.
pub(crate) struct Found {
    pub real_work: bool,
    /// Folders in which nothing counts.
    pub apart: Vec<PathBuf>,
    /// Some of the files could be work too, and nobody looked.
    pub unclear: bool,
}

/// Whether there are submodules in a worktree. Each of them is a repository of its own,
/// so nothing in there counts.
pub(crate) fn has_submodules(root: &Path) -> bool {
    is_there(&root.join(".gitmodules"))
}

/// Whose a file or folder is.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Whose {
    /// This worktree's.
    Ours,
    /// A worktree or repository of its own.
    Another,
    /// A link, which git doesn't go through.
    Link,
}

/// Finds out whether there is real work among files that changed in a worktree. After
/// `limit` nobody goes on looking for those that git keeps although a rule ignores them.
pub(crate) fn judge(
    root: &Path,
    git: &Git,
    files: Vec<PathBuf>,
    limit: Duration,
) -> Result<Found, NoAnswer> {
    let mut apart = Vec::new();
    let mut seen = HashMap::new();
    let mut ours = Vec::new();
    let mut folders = BTreeSet::new();
    for file in files {
        let whose = whose(root, &file, &mut seen);
        if let Whose::Another = whose.0 {
            apart.push(whose.1.to_owned());
        }
        if let Whose::Ours = whose.0 {
            let above = file.ancestors().skip(1);
            let above = above.filter(|above| above.file_name().is_some());
            folders.extend(above.map(Path::to_owned));
            ours.push(file);
        }
    }
    let found = |real_work, apart, unclear| Found {
        real_work,
        apart,
        unclear,
    };
    if ours.is_empty() {
        return Ok(found(false, apart, false));
    }
    // One odd name spoils the answer for all of them. Nothing is known then, but the next
    // change is looked at again.
    let unknown = |error, apart| match error {
        NoAnswer::Refused if git.answers() => Ok(found(false, apart, false)),
        _ => Err(error),
    };
    let by_rules = match git.ignored(By::Rules, &ours, &folders) {
        Ok(ignored) => ignored,
        Err(error) => return unknown(error, apart),
    };
    if !ours.iter().all(|file| by_rules.files.contains(file)) {
        return Ok(found(true, apart, false));
    }
    // Every one of them is ignored by a rule, but git may keep it all the same. Once a
    // folder is known in which it keeps nothing, that settles all the files in there.
    let topmost = |file: &PathBuf| {
        let above = file.ancestors().skip(1);
        let ignored = above.filter(|above| by_rules.folders.contains(*above));
        ignored.last().map(Path::to_owned)
    };
    let (begun, mut at_once) = (Instant::now(), FEW);
    while !ours.is_empty() {
        let asked = Instant::now();
        let some: Vec<PathBuf> = ours.drain(..ours.len().min(at_once)).collect();
        let folders = some.iter().filter_map(topmost).collect();
        let ignored = match git.ignored(By::RulesAndIndex, &some, &folders) {
            Ok(ignored) => ignored,
            Err(error) => return unknown(error, apart),
        };
        let settled = |file: &PathBuf| {
            let mut above = file.ancestors().skip(1);
            above.any(|above| ignored.folders.contains(above))
        };
        ours.retain(|file| !settled(file));
        apart.extend(ignored.folders.iter().cloned());
        if !some.iter().all(|file| ignored.files.contains(file)) {
            return Ok(found(true, apart, false));
        }
        if asked.elapsed() < QUICK {
            at_once *= 4;
        }
        if begun.elapsed() >= limit {
            break;
        }
    }
    let unclear = !ours.is_empty();
    Ok(found(false, apart, unclear))
}

/// Whose a file is that changed, and at which folder or file that shows. What is above
/// it is looked at from the top down, once for all files of a batch.
fn whose<'a>(root: &Path, file: &'a Path, seen: &mut HashMap<PathBuf, Whose>) -> (Whose, &'a Path) {
    let mut way: Vec<&Path> = file.ancestors().collect();
    // Without the root itself.
    way.pop();
    for part in way.into_iter().rev() {
        let whose = *seen.entry(part.to_owned()).or_insert_with(|| {
            let path = root.join(part);
            if is_repository(&path) {
                Whose::Another
            } else if path.is_symlink() {
                Whose::Link
            } else {
                Whose::Ours
            }
        });
        // To make a link is work like any other. What is behind it is somewhere else.
        if whose == Whose::Another || (whose == Whose::Link && part != file) {
            return (whose, part);
        }
    }
    (Whose::Ours, file)
}

/// Whether a folder is the top of another repository or worktree. Git takes no notice of
/// anything else that is called `.git`, such as an empty folder, or a file that leads
/// nowhere.
fn is_repository(folder: &Path) -> bool {
    let git = folder.join(".git");
    let Ok(found) = fs::metadata(&git) else {
        return false;
    };
    if !found.is_file() {
        return is_there(&git.join("HEAD"));
    }
    // In a worktree or a submodule it is a file that says where the repository is.
    let mut said = Vec::new();
    let read = File::open(&git).and_then(|file| file.take(LONGEST).read_to_end(&mut said));
    let Some(mut place) = said.strip_prefix(b"gitdir: ") else {
        return false;
    };
    while let [rest @ .., b'\n' | b'\r'] = place {
        place = rest;
    }
    let place = folder.join(OsStr::from_bytes(place));
    read.is_ok() && is_there(&place.join("HEAD"))
}

fn is_there(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok()
}

#[cfg(test)]
#[path = "work_tests.rs"]
mod work_tests;
