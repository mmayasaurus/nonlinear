//! When two paths are the same one.

use std::path::{Component, Path, PathBuf};

/// A path as its text reads it, without asking the disk: it belongs to an
/// agent's worktree, not to the folder this program is in. `..` takes away the
/// ordinary part before it and otherwise stays, but right after the root it
/// means the root.
pub fn plain(path: &Path) -> PathBuf {
    let mut parts = Vec::new();
    // Comparing by parts leaves a slash at the end out of it.
    for part in path.components() {
        match (part, parts.last()) {
            (Component::CurDir, _) | (Component::ParentDir, Some(Component::RootDir)) => {}
            (Component::ParentDir, Some(Component::Normal(_))) => {
                parts.pop();
            }
            _ => parts.push(part),
        }
    }
    parts.iter().collect()
}
