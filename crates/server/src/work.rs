//! What counts as work: a file that git doesn't ignore, in this worktree and in no other
//! one inside it, that isn't Nonlinear's own.

use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};

use crate::git::{By, Git, NoAnswer};

/// About how many files that changed, and folders that they are in, git looks for in all
/// that it keeps.
const FEW: usize = 50;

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
}

/// Whether there are submodules in a worktree. Each of them is a repository of its own,
/// so nothing in there counts.
pub(crate) fn has_submodules(root: &Path) -> bool {
    fs::symlink_metadata(root.join(".gitmodules")).is_ok()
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

/// Finds out whether there is real work among files that changed in a worktree.
pub(crate) fn judge(root: &Path, git: &Git, files: Vec<PathBuf>) -> Result<Found, NoAnswer> {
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
    if ours.is_empty() {
        let real_work = false;
        return Ok(Found { real_work, apart });
    }
    // One odd name spoils the answer for all of them. Nothing is known then, but the next
    // change is looked at again.
    let unknown = |error, apart| match error {
        NoAnswer::Refused if git.answers() => Ok(Found {
            real_work: false,
            apart,
        }),
        _ => Err(error),
    };
    let by_rules = match git.ignored(By::Rules, &ours, &folders) {
        Ok(ignored) => ignored,
        Err(error) => return unknown(error, apart),
    };
    if !ours.iter().all(|file| by_rules.files.contains(file)) {
        let real_work = true;
        return Ok(Found { real_work, apart });
    }
    // Every one of them is ignored by a rule, but git may keep it all the same. A few
    // are enough to find out: once a folder is known in which nothing counts, no more
    // comes from there.
    let topmost = ours.iter().filter_map(|file| {
        let above = file.ancestors().skip(1);
        above
            .filter(|above| by_rules.folders.contains(*above))
            .last()
    });
    let topmost: BTreeSet<PathBuf> = topmost.map(Path::to_owned).collect();
    let folders = topmost.into_iter().take(FEW).collect();
    let few = &ours[..ours.len().min(FEW)];
    match git.ignored(By::RulesAndIndex, few, &folders) {
        Ok(ignored) => {
            apart.extend(ignored.folders);
            Ok(Found {
                real_work: !few.iter().all(|file| ignored.files.contains(file)),
                apart,
            })
        }
        Err(error) => unknown(error, apart),
    }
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
            if fs::symlink_metadata(path.join(".git")).is_ok() {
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

#[cfg(test)]
#[path = "work_tests.rs"]
mod work_tests;
