//! A name that stands in the file of a folder counts there only once the owner has said so.
//! Such a file can come along with somebody else's repository. So before anything is done under
//! that name, the server is asked about it, with the key that only looks. The server knows what
//! the owner has said. If they haven't said anything yet, it asks them, or lets the name count if
//! they have turned that off.
//!
//! A name that was said in any other way isn't asked about.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use nonlinear_wire::{NameCounts, Op, Place, repository_at};
use serde::{Deserialize, Serialize};

use crate::client::{Client, ClientError, shaped};
use crate::hook::{longest, within};
use crate::identity::{FILE, Named, Source};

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

#[cfg(test)]
#[path = "new_folder_tests.rs"]
mod new_folder_tests;
