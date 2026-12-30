//! A name that stands in the file of a folder counts there only once the owner has said so.
//! Such a file can come along with somebody else's repository. So before anything is done under
//! that name, the server is asked about it, with the key that only looks. The server knows what
//! the owner has said. If they haven't said anything yet, it asks them, or lets the name count if
//! they haven't turned that on.
//!
//! A name that was said in any other way isn't asked about.

use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use nonlinear_wire::{NameCounts, Op, Place};
use serde::{Deserialize, Serialize};

use crate::client::{Client, ClientError, shaped};
use crate::hook::{longest, within};
use crate::identity::{FILE, Named, Source};

/// How much is read of a file in which git says where something is.
const LOOKED_AT: u64 = 8 * 1024;

/// A hook needs time to ask about the folder too. Elsewhere give a slow disk longer
/// so that another worktree can use the answer the owner already gave.
fn look_for(in_a_hook: bool) -> Duration {
    let usual = Duration::from_millis(if in_a_hook { 250 } else { 1500 });
    usual.max(longest(usual, "NON_TEST_LONGEST"))
}

/// A name in the file of a folder, and all that the owner's answer goes by.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct InFile {
    pub name: String,
    pub folder: PathBuf,
    repo: Option<PathBuf>,
    #[serde(default)]
    repo_unknown: bool,
}

impl InFile {
    /// Nothing if the name was said in another way.
    pub(crate) fn of(named: &Named) -> Option<InFile> {
        Self::from_file(named, look_for(false), repository_at)
    }

    pub(crate) fn of_a_hook(named: &Named) -> Option<InFile> {
        Self::from_file(named, look_for(true), repository_at)
    }

    fn from_file(
        named: &Named,
        most: Duration,
        lookup: impl FnOnce(&Path) -> Option<PathBuf> + Send + 'static,
    ) -> Option<InFile> {
        let Source::File(file) = &named.source else {
            return None;
        };
        let folder = file.parent()?;
        static LOOKING: Mutex<Vec<Arc<PathBuf>>> = Mutex::new(Vec::new());
        let found = begin(folder, &LOOKING).and_then(|top| within(most, move || lookup(&top)));
        Some(InFile {
            name: named.name.clone(),
            folder: folder.into(),
            repo_unknown: found.is_none(),
            repo: found.flatten(),
        })
    }

    /// The file itself.
    pub(crate) fn path(&self) -> PathBuf {
        self.folder.join(FILE)
    }

    /// Asks whether it counts, for the run in this place. The client has to be signed in as
    /// somebody who only looks.
    pub(crate) fn counts(
        &self,
        client: &mut Client,
        place: &Place,
    ) -> Result<NameCounts, ClientError> {
        let op = Op::NameInFolder {
            name: self.name.clone(),
            folder: self.folder.clone(),
            repo: self.repo.clone(),
            repo_unknown: self.repo_unknown,
        };
        let reply = client.call_with_notice(place, op, Duration::ZERO, false)?;
        // Whatever this doesn't know is no yes.
        Ok(shaped(&reply.ok).unwrap_or(NameCounts::NotNow))
    }
}

/// `non mcp` can run for days. One disk that's away mustn't leave a thread behind for
/// every call. Only the thread and this list hold the folder, even after a timeout.
fn begin(folder: &Path, looking: &Mutex<Vec<Arc<PathBuf>>>) -> Option<Arc<PathBuf>> {
    let mut looking = looking.lock().unwrap_or_else(PoisonError::into_inner);
    looking.retain(|top| Arc::strong_count(top) > 1);
    if looking.len() >= 4 || looking.iter().any(|top| top.as_path() == folder) {
        return None;
    }
    let top = Arc::new(folder.to_owned());
    looking.push(Arc::clone(&top));
    Some(top)
}

/// The folder that git keeps for the whole repository, if this one is the top of a worktree of
/// it. So the owner isn't asked again for each worktree of a repository. Git itself isn't asked,
/// for the same reason as in `place.rs`.
///
/// In the first worktree that is the folder `.git`. In every other one `.git` is a file that says
/// where git keeps what belongs to it, and a file in there says where the worktree is
/// (git-scm.com/docs/gitrepository-layout, "worktrees/<id>/gitdir" and "commondir"). Both have
/// to say the same. Somebody else's files can say that they belong to any repository, but that
/// one doesn't say it of them.
fn repository_at(top: &Path) -> Option<PathBuf> {
    let git = top.join(".git");
    // A link could lead to any repository.
    if git.symlink_metadata().ok()?.is_dir() {
        line_in(&git.join("HEAD"))?;
        return git.canonicalize().ok();
    }
    let its = top.join(line_in(&git)?.strip_prefix("gitdir: ")?);
    let its = its.canonicalize().ok()?;
    let says = |name: &str| its.join(line_in(&its.join(name))?).canonicalize().ok();
    let repo = says("commondir")?;
    let is_one_of_its = its.parent()? == repo.join("worktrees");
    (is_one_of_its && says("gitdir")? == git.canonicalize().ok()?).then_some(repo)
}

/// What stands in a file of one line. Nothing if it isn't an ordinary file.
fn line_in(path: &Path) -> Option<String> {
    path.symlink_metadata()
        .ok()
        .filter(|found| found.is_file())?;
    let mut said = String::new();
    let file = File::open(path).ok()?;
    file.take(LOOKED_AT).read_to_string(&mut said).ok()?;
    Some(said.trim_end_matches(['\n', '\r']).to_owned())
}

#[cfg(test)]
#[path = "new_folder_tests.rs"]
mod new_folder_tests;
