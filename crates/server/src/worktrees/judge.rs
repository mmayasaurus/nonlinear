//! One look at a worktree. A failed or incomplete question can only make it stay.
use std::collections::BTreeSet;
use std::fs;
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::time::Instant;

use nonlinear_core::WorkClone;
use nonlinear_core::code::{Fenced, folder_id, inside};
use nonlinear_wire::{Ms, Stay, Worktree, WorktreeVerdict, object_id, repository_at};
use rustix::fs::{AtFlags, Dir, FileType, statat};
use sha2::{Digest, Sha256};

use super::{UNKNOWN, changed, entries, git_at, root, same_origin, usable};
use crate::Watching;
use crate::git::{Git, Inspect};

const OLD: &str = "GitHub hasn’t confirmed all the pull requests in the last five minutes.";

fn unknown(copy: &WorkClone) -> Worktree {
    Worktree {
        folder: copy.folder.clone(),
        repo: copy.repo.clone(),
        branch: None,
        commit: String::new(),
        issue: None,
        pull: None,
        size: None,
        valid_until: None,
        verdict: WorktreeVerdict::Stays(vec![Stay::CantTell(UNKNOWN.into())]),
        seal: [0; 32],
    }
}

/// A fresh look means a complete answer for this repository within five minutes.
/// GitHub may have squashed the work or deleted the remote branch. What matters
/// is the head of the pull request itself at the time of the merge.
pub fn judge(how: &Watching, copy: &WorkClone, fresh: bool, now: Ms) -> Vec<Worktree> {
    let git = git_at(how, &copy.folder);
    let until = Instant::now() + how.patience;
    let Some(main) = root(how, &copy.folder) else {
        return vec![unknown(copy)];
    };
    if repository_at(main.path()) != Some(copy.folder.join(".git"))
        || usable(&git, until).is_none()
        || !same_origin(&git, &copy.repo, until)
    {
        return vec![unknown(copy)];
    }
    let Some(list) =
        entries(&git, until).filter(|all| all.first().is_some_and(|m| m.folder == copy.folder))
    else {
        return vec![unknown(copy)];
    };
    let stashes = git.inspect(Inspect::Stashes, until);
    let mut look = Look {
        how,
        copy,
        main,
        fresh,
        now,
        until,
        stashes: stashes.as_deref(),
    };
    let mut rows = Vec::new();
    for entry in &list {
        let mut row = Worktree {
            folder: entry.folder.clone(),
            branch: entry.branch.clone(),
            commit: entry.commit.clone(),
            ..unknown(copy)
        };
        let mut reasons = Vec::new();
        let mut seal = Sha256::new();
        if entry.folder == copy.folder {
            reasons.push(Stay::Main);
        } else {
            if entry.locked {
                reasons.push(Stay::Locked);
            }
            if entry
                .folder
                .to_str()
                .is_some_and(|path| copy.drafts.contains(&folder_id(path)))
            {
                reasons.push(Stay::Unfinished("an unsaved draft in the Code tab".into()));
            }
            if row.branch.is_none() {
                reasons.push(Stay::NoBranch);
            }
            for other in &list {
                if other.folder != entry.folder
                    && let Ok(nested) = other.folder.strip_prefix(&entry.folder)
                {
                    reasons.push(Stay::Nested(nested.into()));
                }
            }
            for (path, agent) in &copy.busy {
                if (path.starts_with(&entry.folder)
                    || path
                        .canonicalize()
                        .is_ok_and(|path| path.starts_with(&entry.folder)))
                    && !reasons.contains(&Stay::SomebodyIsThere(agent.clone()))
                {
                    reasons.push(Stay::SomebodyIsThere(agent.clone()));
                }
            }
            // A slow or large checkout mustn’t spend the next one’s time.
            look.until = Instant::now() + how.patience;
            if entry.missing || look.check(&mut row, &mut reasons, &mut seal).is_none() {
                reasons.push(Stay::CantTell(UNKNOWN.into()));
            }
        }
        row.verdict = if reasons.is_empty() {
            WorktreeVerdict::CanGo
        } else {
            WorktreeVerdict::Stays(reasons)
        };
        if let Ok(bytes) =
            serde_json::to_vec(&(&row, copy.github_id, copy.quiet_hours, &copy.extra, fresh))
        {
            seal.update(bytes);
            row.seal = seal.finalize().into();
        } else {
            row.verdict = WorktreeVerdict::Stays(vec![Stay::CantTell(UNKNOWN.into())]);
        }
        rows.push(row);
    }
    // A checkout, lock or new stash during the scan invalidates the look.
    let until = Instant::now() + how.patience;
    if rows.iter().any(|r| r.verdict == WorktreeVerdict::CanGo)
        && (entries(&git, until).as_ref() != Some(&list)
            || git.inspect(Inspect::Stashes, until) != stashes
            || !same_origin(&git, &copy.repo, until)
            || look.main.check().is_err())
    {
        changed(&mut rows);
    }
    rows
}

struct Look<'a> {
    how: &'a Watching,
    copy: &'a WorkClone,
    main: Fenced,
    fresh: bool,
    now: Ms,
    until: Instant,
    stashes: Option<&'a [u8]>,
}

impl Look<'_> {
    fn check(&self, row: &mut Worktree, reasons: &mut Vec<Stay>, seal: &mut Sha256) -> Option<()> {
        let here = root(self.how, &row.folder)?;
        let common = self.main.path().join(".git");
        if repository_at(&row.folder)? != common
            || !row.folder.join(".git").symlink_metadata().ok()?.is_file()
        {
            return None;
        }
        let git = git_at(self.how, &row.folder);
        let answer = git.inspect(Inspect::GitDir, self.until)?;
        let private = Path::new(str::from_utf8(&answer).ok()?.strip_suffix('\n')?);
        if private.parent()? != common.join("worktrees")
            || private.canonicalize().ok()? != private
            || !private.join("index").symlink_metadata().ok()?.is_file()
            || !same_origin(&git, &self.copy.repo, self.until)
        {
            return None;
        }
        // Local grafts can invent ancestors. Replacement objects are
        // already disabled for all inspections.
        if common.join("info/grafts").try_exists().ok()? {
            reasons.push(Stay::CantTell(
                "Git’s local history has grafts. Check the original commit history.".into(),
            ));
        }
        unfinished(private, reasons)?;
        if let Some(branch) = row.branch.as_deref() {
            let matches = || self.copy.pulls.iter().filter(|pull| pull.branch == branch);
            let pull = matches()
                .find(|pull| pull.open)
                .or_else(|| matches().find(|pull| pull.commit == row.commit))
                .or_else(|| matches().next());
            if let Some(pull) = pull {
                row.pull = Some(pull.url.clone());
                row.issue.clone_from(&pull.issue);
                seal.update(pull.commit.as_bytes());
                for oid in [&pull.in_default, &pull.squash].into_iter().flatten() {
                    seal.update(oid.as_bytes());
                }
            }
            if !self.fresh {
                reasons.push(Stay::CantTell(OLD.into()));
            } else if let Some(pull) = pull.filter(|pull| !pull.open) {
                merged(&git, self.until, &row.commit, pull, reasons);
            } else {
                reasons.push(Stay::NotMerged);
            }
        }
        if let Some(stashes) = self.stashes {
            seal.update(Sha256::digest(stashes));
            if has_stash(stashes, row.branch.as_deref()) {
                reasons.push(Stay::Unfinished("a stash".into()));
            }
        } else {
            reasons.push(Stay::CantTell("Git couldn’t check the stashes.".into()));
        }
        let index = git.inspect(Inspect::Index, self.until)?;
        seal.update(Sha256::digest(&index));
        let mut known = tracked(&index, &row.folder, reasons)?;
        // Never ask Git to enter a submodule. It has settings of its own.
        if reasons.contains(&Stay::Submodules) {
            return Some(());
        }
        let status_query = || {
            git.inspect(
                Inspect::Status {
                    common: &common,
                    private,
                    head: &row.commit,
                },
                self.until,
            )
        };
        let status = status_query()?;
        seal.update(Sha256::digest(&status));
        let ignored = status_paths(&status, reasons, &mut known)?;
        let files = Files {
            here: &here,
            known,
            ignored,
        };
        row.size = Some(self.walk(&files, reasons, seal)?);
        here.check().ok()?;
        if repository_at(&row.folder)? != common
            || (reasons.is_empty()
                && (git.inspect(Inspect::Index, self.until)? != index || status_query()? != status))
        {
            return None;
        }
        if reasons.is_empty() {
            unfinished(private, reasons)?;
        }
        Some(())
    }
}

fn merged(
    git: &Git<'_>,
    until: Instant,
    here: &str,
    pull: &nonlinear_core::WorkPull,
    reasons: &mut Vec<Stay>,
) {
    let merged = pull.commit.as_str();
    let ancestor = |here: &str, merged: &str| {
        here == merged
            || git
                .inspect(Inspect::Ancestor { here, merged }, until)
                .is_some()
    };
    if ancestor(here, merged) {
        // Let Git prove the entire chain by object identity. Squashing
        // an outer PR cannot vouch for any head that went into it.
        if !pull.in_default.as_deref().is_some_and(|tip| {
            ancestor(here, tip)
                || (here == merged
                    && pull
                        .squash
                        .as_deref()
                        .is_some_and(|result| ancestor(result, tip)))
        }) {
            reasons.push(Stay::CantTell("Git couldn’t confirm this commit on the default branch. Fetch the latest changes and check again.".into()));
        }
        return;
    }
    // A refused merge-base isn't proof of a new commit. The merged head may
    // simply be absent from this clone.
    let count = git
        .inspect(Inspect::Ahead { here, merged }, until)
        .and_then(|n| str::from_utf8(&n).ok()?.trim().parse::<u32>().ok());
    reasons.push(match count {
        Some(n) if n > 0 => Stay::NewerThanTheMerge(n),
        _ => Stay::CantTell("Git couldn’t compare this branch with the merged commit.".into()),
    });
}

fn unfinished(private: &Path, reasons: &mut Vec<Stay>) -> Option<()> {
    for (name, what) in [
        ("rebase-apply", "a rebase"),
        ("rebase-merge", "a rebase"),
        ("REBASE_HEAD", "a rebase"),
        ("MERGE_HEAD", "a merge"),
        ("MERGE_AUTOSTASH", "a merge"),
        ("CHERRY_PICK_HEAD", "a cherry-pick"),
        ("REVERT_HEAD", "a revert"),
        ("BISECT_START", "a bisect"),
        ("BISECT_LOG", "a bisect"),
        ("sequencer", "a sequence of commits"),
        ("index.lock", "a change to the index"),
    ] {
        match fs::symlink_metadata(private.join(name)) {
            Ok(_) => {
                let reason = Stay::Unfinished(what.into());
                if !reasons.contains(&reason) {
                    reasons.push(reason);
                }
            }
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(_) => return None,
        }
    }
    Some(())
}

/// Stashes are shared by all worktrees. Only set aside one that Git clearly
/// attributes to another branch. An unfamiliar or detached name counts here.
fn has_stash(stashes: &[u8], branch: Option<&str>) -> bool {
    let Ok(text) = str::from_utf8(stashes) else {
        return true;
    };
    text.split_terminator('\0').any(|line| {
        let Some((_, subject)) = line.split_once(' ') else {
            return true;
        };
        let name = subject
            .strip_prefix("WIP on ")
            .or_else(|| subject.strip_prefix("On "))
            .and_then(|words| words.split_once(':'))
            .map(|(name, _)| name);
        name.is_none_or(|name| {
            name.is_empty()
                || name == "(no branch)"
                || name == "HEAD"
                || branch.is_none_or(|branch| branch == name)
        })
    })
}

fn records(bytes: &[u8]) -> Option<impl Iterator<Item = &str>> {
    let text = str::from_utf8(bytes).ok()?;
    (text.is_empty() || text.ends_with('\0')).then(|| text.split_terminator('\0'))
}

fn tracked(index: &[u8], folder: &Path, reasons: &mut Vec<Stay>) -> Option<BTreeSet<PathBuf>> {
    let mut paths = BTreeSet::new();
    let mut hidden = Vec::new();
    let mut modules = crate::work::has_submodules(folder);
    for entry in records(index)? {
        let (metadata, name) = entry.split_once('\t')?;
        let mut words = metadata.split(' ');
        let tag = words.next()?;
        modules |= words.next()? == "160000";
        object_id(words.next()?.as_bytes())?;
        if !inside(name) || words.next().is_none() {
            return None;
        }
        if tag == "S" || tag.as_bytes().first()?.is_ascii_lowercase() {
            hidden.push(name.into());
        }
        paths.insert(name.into());
    }
    if modules {
        reasons.push(Stay::Submodules);
    }
    if !hidden.is_empty() {
        reasons.push(Stay::Hidden(hidden));
    }
    Some(paths)
}

/// Renames are requested as separate additions and deletions. A space or
/// newline in a name stays part of that name.
fn status_paths(
    status: &[u8],
    reasons: &mut Vec<Stay>,
    known: &mut BTreeSet<PathBuf>,
) -> Option<BTreeSet<PathBuf>> {
    let mut dirty = Vec::new();
    let mut ignored = BTreeSet::new();
    for line in records(status)? {
        let name = match line.as_bytes().first()? {
            b'1' => line.splitn(9, ' ').nth(8)?,
            b'u' => line.splitn(11, ' ').nth(10)?,
            b'?' | b'!' => line.split_once(' ')?.1,
            _ => return None,
        };
        let name = name.strip_suffix('/').unwrap_or(name);
        if !inside(name) {
            return None;
        }
        if line.starts_with('!') {
            ignored.insert(name.into());
        } else {
            known.insert(name.into());
            dirty.push(name.into());
        }
    }
    if !dirty.is_empty() {
        reasons.push(Stay::Uncommitted(dirty));
    }
    Some(ignored)
}

struct Files<'a> {
    here: &'a Fenced,
    known: BTreeSet<PathBuf>,
    ignored: BTreeSet<PathBuf>,
}

impl Look<'_> {
    /// Git reports an ignored directory just once. Go all the way down, even
    /// in a cache, without following links. Check every file against the index
    /// as well, in case Git's status didn't mention a new file.
    fn walk(&self, files: &Files<'_>, reasons: &mut Vec<Stay>, seal: &mut Sha256) -> Option<u64> {
        let mut bytes = 0_u64;
        let mut latest = Ms::MIN;
        let mut left_out = Vec::new();
        let mut missing = Vec::new();
        let mut todo = vec![(PathBuf::new(), false, false)];
        while let Some((parent, ignored, disposable)) = todo.pop() {
            if Instant::now() >= self.until {
                return None;
            }
            let dir = files.here.directory(parent.to_str()?).ok()?;
            let disposable =
                disposable || (!parent.as_os_str().is_empty() && crate::states::cache(&dir));
            let mut names = Dir::read_from(&dir)
                .ok()?
                .map(|entry| Some(entry.ok()?.file_name().to_str().ok()?.to_owned()))
                .collect::<Option<Vec<_>>>()?;
            names.sort_unstable();
            for name in names {
                if matches!(name.as_str(), "." | "..") {
                    continue;
                }
                let path = parent.join(&name);
                let info = statat(&dir, name.as_str(), AtFlags::SYMLINK_NOFOLLOW).ok()?;
                #[cfg(target_os = "macos")]
                if nonlinear_core::code::dataless(info.st_flags) {
                    return None;
                }
                let kind = FileType::from_raw_mode(info.st_mode);
                let when = info
                    .st_mtime
                    .saturating_mul(1000)
                    .saturating_add(i64::from(info.st_mtime_nsec as u32) / 1_000_000);
                latest = latest.max(when);
                seal.update(path.as_os_str().as_encoded_bytes());
                seal.update([0]);
                seal.update(info.st_ino.to_le_bytes());
                seal.update(info.st_mode.to_le_bytes());
                seal.update(info.st_size.to_le_bytes());
                seal.update(info.st_mtime.to_le_bytes());
                seal.update(info.st_mtime_nsec.to_le_bytes());
                seal.update(info.st_ctime.to_le_bytes());
                seal.update(info.st_ctime_nsec.to_le_bytes());

                if name.eq_ignore_ascii_case(".git") {
                    if parent.as_os_str().is_empty()
                        && name == ".git"
                        && kind == FileType::RegularFile
                    {
                        continue;
                    }
                    let reason = Stay::Nested(if parent.as_os_str().is_empty() {
                        path
                    } else {
                        parent.clone()
                    });
                    if !reasons.contains(&reason) {
                        reasons.push(reason);
                    }
                    continue;
                }
                if kind == FileType::RegularFile {
                    bytes = bytes.checked_add(u64::try_from(info.st_size).ok()?)?;
                }
                let ignored = ignored || files.ignored.contains(&path);
                let disposable = disposable || self.copy.extra.contains(&name);
                if kind == FileType::Directory {
                    todo.push((path, ignored, disposable || name == "node_modules"));
                } else if !files.known.contains(&path) {
                    if !ignored {
                        missing.push(path);
                    } else if !(disposable
                        || (name == ".DS_Store" && kind == FileType::RegularFile)
                        || (kind == FileType::RegularFile
                            && same_file(files.here, &self.main, path.to_str()?, self.until, seal)
                                == Some(true)))
                    {
                        left_out.push(path);
                    }
                }
            }
        }
        if !missing.is_empty() {
            reasons.push(Stay::Uncommitted(missing));
        }
        if !left_out.is_empty() {
            reasons.push(Stay::LeftOut(left_out));
        }
        if let Some(hours) = self.copy.quiet_hours
            && latest > self.now.saturating_sub(i64::from(hours) * 3_600_000)
        {
            reasons.push(Stay::TouchedToday(latest));
        }
        Some(bytes)
    }
}

fn same_file(
    here: &Fenced,
    main: &Fenced,
    name: &str,
    until: Instant,
    seal: &mut Sha256,
) -> Option<bool> {
    let mut a = here.file(name).ok()?;
    let mut b = main.file(name).ok()?;
    let mut left = a.metadata().ok()?.len();
    if b.metadata().ok()?.len() != left {
        return Some(false);
    }
    let (mut first, mut second) = ([0; 8192], [0; 8192]);
    let mut hash = Sha256::new();
    while left > 0 {
        if Instant::now() >= until {
            return None;
        }
        let n = left.min(first.len() as u64) as usize;
        a.read_exact(&mut first[..n]).ok()?;
        b.read_exact(&mut second[..n]).ok()?;
        if first[..n] != second[..n] {
            return Some(false);
        }
        hash.update(&first[..n]);
        left -= n as u64;
    }
    seal.update(hash.finalize());
    Some(a.read(&mut first).ok()? == 0 && b.read(&mut second).ok()? == 0)
}
