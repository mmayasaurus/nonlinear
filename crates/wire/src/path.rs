//! When two paths are the same one.

use std::fs::File;
use std::io::Read;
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

/// How much is read of a file in which git says where something is.
const LOOKED_AT: u64 = 8 * 1024;

/// The folder that git keeps for the whole repository, if this one is the top of a worktree of
/// it. Git itself isn’t asked, so this also works in a hook.
///
/// In the first worktree that is the folder `.git`. In every other one `.git` is a file that says
/// where git keeps what belongs to it, and a file in there says where the worktree is
/// (git-scm.com/docs/gitrepository-layout, "worktrees/<id>/gitdir" and "commondir"). Both have
/// to say the same. Somebody else's files can say that they belong to any repository, but that
/// one doesn't say it of them.
pub fn repository_at(top: &Path) -> Option<PathBuf> {
    git_dirs(top).map(|(common, _)| common)
}

/// Read the HEAD belonging to this checkout after checking the gitdir backlink.
pub fn branch_at(top: &Path) -> Option<String> {
    let (_, git) = git_dirs(top)?;
    let head = line_in(&git.join("HEAD"))?;
    if let Some(name) = head.strip_prefix("ref: refs/heads/") {
        return (!name.is_empty()
            && !name
                .chars()
                .any(|c| c.is_control() || c.is_whitespace() || c == '·'))
        .then(|| name.to_owned());
    }
    (matches!(head.len(), 40 | 64) && head.bytes().all(|b| b.is_ascii_hexdigit()))
        .then(|| head[..8].to_owned())
}

fn git_dirs(top: &Path) -> Option<(PathBuf, PathBuf)> {
    let git = top.join(".git");
    // A link could lead to any repository.
    if git.symlink_metadata().ok()?.is_dir() {
        line_in(&git.join("HEAD"))?;
        let path = git.canonicalize().ok()?;
        return Some((path.clone(), path));
    }
    let its = top.join(line_in(&git)?.strip_prefix("gitdir: ")?);
    let its = its.canonicalize().ok()?;
    let says = |name: &str| its.join(line_in(&its.join(name))?).canonicalize().ok();
    let repo = says("commondir")?;
    let is_one_of_its = its.parent()? == repo.join("worktrees");
    (is_one_of_its && says("gitdir")? == git.canonicalize().ok()?).then_some((repo, its))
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
