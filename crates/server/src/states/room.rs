//! Count each distinct file once across all the lists for this folder.
use super::{CantKeep, Kept};
use nonlinear_core::Store;
use std::collections::HashSet;
use std::path::Path;

pub struct StateRoom {
    pub bytes: u64,
    pub states: u32,
}

pub fn room(store: &Store, folder: &Path) -> Result<StateRoom, CantKeep> {
    // A removed worktree still has its history.
    let path = folder.canonicalize().unwrap_or_else(|_| folder.to_owned());
    let numbers = store.state_numbers(super::name(&path)?)?;
    let mut seen = HashSet::new();
    let mut bytes = 0u64;
    for &id in &numbers {
        for entry in store.file_state(id)?.list.paths.into_values() {
            if let Kept::File { sha, size, .. } = entry.kept
                && seen.insert(sha.clone())
                && store.state_path(&sha).is_ok()
            {
                bytes = bytes.saturating_add(size);
            }
        }
    }
    Ok(StateRoom {
        states: u32::try_from(numbers.len()).unwrap_or(u32::MAX),
        bytes,
    })
}
