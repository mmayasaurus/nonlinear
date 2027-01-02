use std::collections::{BTreeSet, HashMap};
use std::fs::{self, File};
use std::io::Read;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::time::Instant;

use nonlinear_core::{
    Store,
    file_states::{Entry, List, Marks, SaveLimit},
};
use rustix::fd::{AsFd, OwnedFd};
use rustix::fs::{
    AtFlags, Dir, FileType, Mode, OFlags, Stat, fstat, open, openat, readlinkat, statat,
};

use super::{CantKeep, Kept, Look, Options, StateKept, StateLeftOut, Why, name};
use crate::git::{By, Git};

pub fn keep(store: &Store, folder: &Path, why: Why, look: Look) -> Result<StateKept, CantKeep> {
    keep_with(store, folder, why, look, &Options::default())
}

fn read_flags() -> OFlags {
    // Never wait on a pipe that took a file's place.
    OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK
}

// Only names read from an open directory reach here. Reopen each component
// separately so a link that appeared after the first look can't lead us out.
fn below(root: &OwnedFd, path: &Path) -> rustix::io::Result<OwnedFd> {
    let flags = read_flags() | OFlags::DIRECTORY;
    let mut current = openat(root, ".", flags, Mode::empty())?;
    for part in path {
        current = openat(current, part, flags, Mode::empty())?;
    }
    Ok(current)
}

fn unreadable() -> Kept {
    Kept::LeftOut(StateLeftOut::CantBeRead(
        "Check that you can read it and try again.".into(),
    ))
}

pub(crate) fn cache(dir: &impl AsFd) -> bool {
    let Ok(info) = statat(dir, "CACHEDIR.TAG", AtFlags::SYMLINK_NOFOLLOW) else {
        return false;
    };
    cache_tag(dir, &info)
}

fn cache_tag(dir: &impl AsFd, info: &Stat) -> bool {
    const TAG: &[u8; 43] = b"Signature: 8a477f597d28d172789f06886806bc55";
    #[cfg(target_os = "macos")]
    if info.st_flags & 0x4000_0000 != 0 {
        return false;
    }
    if FileType::from_raw_mode(info.st_mode) != FileType::RegularFile {
        return false;
    }
    let Ok(file) = openat(dir, "CACHEDIR.TAG", read_flags(), Mode::empty()) else {
        return false;
    };
    let mut start = [0; TAG.len()];
    File::from(file).read_exact(&mut start).is_ok() && &start == TAG
}

fn identity(info: &Stat) -> (u64, u64) {
    (i128::from(info.st_dev) as u64, info.st_ino)
}

fn changed_at(info: &Stat) -> nonlinear_core::Ms {
    info.st_ctime * 1000 + i64::from(info.st_ctime_nsec as u32 / 1_000_000)
}

fn marks(info: &Stat, start: (i64, u32)) -> Option<Marks> {
    let marks = Marks {
        device: identity(info).0,
        number: info.st_ino,
        modified: (info.st_mtime, info.st_mtime_nsec as u32),
        changed: (info.st_ctime, info.st_ctime_nsec as u32),
    };
    // Even a nonzero fraction can be a coarse tick. Two edits in that
    // tick can have identical marks, and some disks count by two seconds.
    let earlier = |(sec, ns): (i64, u32)| (sec.saturating_add(2), ns) <= start;
    (earlier(marks.modified) && earlier(marks.changed)).then_some(marks)
}

fn put(list: &mut List, path: &Path, kept: Kept) -> Result<(), CantKeep> {
    list.paths
        .insert(name(path)?.to_owned(), Entry { kept, marks: None });
    Ok(())
}

fn cant_read(path: &Path) -> CantKeep {
    CantKeep::Invalid(format!(
        "Couldn't read “{}”. Check the folder and try again.",
        path.display()
    ))
}

// Look first. A large folder needs a question before we save any of it.
#[derive(Default)]
struct Found {
    list: List,
    files: Vec<(PathBuf, Stat)>,
    folders: BTreeSet<PathBuf>,
    recent: HashMap<String, nonlinear_core::Ms>,
}

impl Found {
    fn scan(
        &mut self,
        root: &OwnedFd,
        folder: &Path,
        data: (u64, u64),
        check: &dyn Fn() -> Result<(), CantKeep>,
        limit: SaveLimit<'_>,
    ) -> Result<(), CantKeep> {
        let mut todo = vec![PathBuf::new()];
        while let Some(parent) = todo.pop() {
            check()?;
            let Ok(dir) = below(root, &parent) else {
                if parent.as_os_str().is_empty() {
                    return Err(cant_read(folder));
                }
                put(&mut self.list, &parent, unreadable())?;
                continue;
            };
            if identity(&fstat(&dir).map_err(|_| cant_read(&folder.join(&parent)))?) == data {
                return Err(separate());
            }
            if !parent.as_os_str().is_empty() && cache(&dir) {
                put(
                    &mut self.list,
                    &parent,
                    Kept::LeftOut(StateLeftOut::MadeAgain),
                )?;
                continue;
            }
            let mut empty = true;
            let names = Dir::read_from(&dir).map_err(|_| cant_read(&folder.join(&parent)))?;
            for (n, child) in names.enumerate() {
                limit.check()?;
                // Checking that we still own the data folder reads the disk.
                if n % 256 == 255 {
                    check()?;
                }
                let child = child.map_err(|_| cant_read(&folder.join(&parent)))?;
                let file = child.file_name();
                if matches!(file.to_bytes(), b"." | b"..") {
                    continue;
                }
                empty = false;
                let path = parent.join(std::ffi::OsStr::from_bytes(file.to_bytes()));
                let base = name(&path)?;
                let Ok(info) = statat(&dir, file, AtFlags::SYMLINK_NOFOLLOW) else {
                    put(&mut self.list, &path, unreadable())?;
                    continue;
                };
                let kind = FileType::from_raw_mode(info.st_mode);
                let kept = if file.to_bytes().eq_ignore_ascii_case(b".git") {
                    Kept::LeftOut(StateLeftOut::GitsOwn)
                } else if file.to_bytes() == b".DS_Store"
                    || (kind == FileType::Directory && file.to_bytes() == b"node_modules")
                {
                    Kept::LeftOut(StateLeftOut::MadeAgain)
                } else {
                    #[cfg(target_os = "macos")]
                    if info.st_flags & 0x4000_0000 != 0 {
                        // Opening a placeholder would fetch it into the owner's folder.
                        put(
                            &mut self.list,
                            &path,
                            Kept::LeftOut(StateLeftOut::CantBeRead(
                                "Download this file first, then try again.".into(),
                            )),
                        )?;
                        continue;
                    }
                    match kind {
                        FileType::Directory => {
                            self.folders.insert(path.clone());
                            todo.push(path);
                            continue;
                        }
                        FileType::RegularFile => {
                            self.files.push((path, info));
                            continue;
                        }
                        FileType::Symlink => readlinkat(&dir, file, Vec::new())
                            .ok()
                            .and_then(|to| to.into_string().ok())
                            .map(Kept::Link)
                            .unwrap_or_else(unreadable),
                        _ => Kept::LeftOut(StateLeftOut::CantBeRead(
                            "This isn't a regular file. Keep a copy of its contents separately."
                                .into(),
                        )),
                    }
                };
                if matches!(kept, Kept::Link(_)) {
                    self.recent.insert(base.to_owned(), changed_at(&info));
                }
                self.list
                    .paths
                    .insert(base.to_owned(), Entry { kept, marks: None });
            }
            if empty && !parent.as_os_str().is_empty() {
                put(&mut self.list, &parent, Kept::EmptyFolder)?;
            }
        }
        Ok(())
    }

    fn ignored(
        &mut self,
        folder: &Path,
        options: &Options,
        until: Option<Instant>,
    ) -> Result<(), CantKeep> {
        let Some(limit) = options.ignored_files else {
            return Ok(());
        };
        // Git won't search above the worktree we give it. Use the nearest
        // marker, even if it's broken, so an outer repository can't answer.
        let Some(worktree) = folder
            .ancestors()
            .find(|p| fs::symlink_metadata(p.join(".git")).is_ok())
        else {
            return Ok(());
        };
        let prefix = folder
            .strip_prefix(worktree)
            .map_err(|_| cant_read(folder))?;
        let ask = |by, files: &[PathBuf], folders: &BTreeSet<PathBuf>| {
            let mut patience = options.watching.patience;
            if let Some(end) = until {
                patience = patience.min(end.saturating_duration_since(Instant::now()));
            }
            Git {
                program: &options.watching.git,
                patience,
                worktree,
            }
            .ignored_while(by, files, folders, options.stop)
        };
        // Asking by the rules first lets git answer even for worktrees
        // with submodules. Only a folder can go over the limit.
        let folders = self.folders.iter().map(|p| prefix.join(p)).collect();
        let Ok(ignored) = ask(By::Rules, &[], &folders) else {
            self.list.git_unanswered = true;
            return Ok(());
        };
        if ignored.folders.is_empty() {
            return Ok(());
        }
        let mut large: HashMap<&Path, u32> = ignored
            .folders
            .iter()
            .filter_map(|p| p.strip_prefix(prefix).ok().map(|dir| (dir, 0)))
            .collect();
        for (path, _) in &self.files {
            for dir in path.ancestors().skip(1) {
                if let Some(files) = large.get_mut(dir) {
                    *files = files.saturating_add(1);
                }
            }
        }
        large.retain(|_, n| *n > limit);
        if large.is_empty() {
            return Ok(());
        }
        // Git can track a file despite a rule for its entire folder.
        // Ask about just the names we'd otherwise leave out.
        let inside = |path: &Path| path.ancestors().skip(1).any(|p| large.contains_key(p));
        let links =
            self.list.paths.iter().filter_map(|(p, entry)| {
                matches!(entry.kept, Kept::Link(_)).then_some(Path::new(p))
            });
        let candidates: Vec<_> = self
            .files
            .iter()
            .map(|(p, _)| p.as_path())
            .chain(links)
            .filter(|p| inside(p))
            .map(|p| prefix.join(p))
            .collect();
        let Ok(answer) = ask(By::RulesAndIndex, &candidates, &BTreeSet::new()) else {
            self.list.git_unanswered = true;
            return Ok(());
        };
        let tracked: BTreeSet<_> = candidates
            .iter()
            .filter(|p| !answer.files.contains(*p))
            .filter_map(|p| p.strip_prefix(prefix).ok())
            .collect();
        for path in &tracked {
            if !self.list.paths.contains_key(name(path)?) {
                for dir in path.ancestors().skip(1) {
                    if let Some(files) = large.get_mut(dir) {
                        *files -= 1;
                    }
                }
            }
        }
        large.retain(|_, n| *n > limit);
        let omit = |path: &Path| {
            !tracked.contains(path) && path.ancestors().skip(1).any(|p| large.contains_key(p))
        };
        self.files.retain(|(path, _)| !omit(path));
        self.list.paths.retain(|path, _| !omit(Path::new(path)));
        for (dir, &files) in &large {
            if !omit(dir) {
                put(
                    &mut self.list,
                    dir,
                    Kept::LeftOut(StateLeftOut::ManyIgnored { files }),
                )?;
            }
        }
        Ok(())
    }
}

fn separate() -> CantKeep {
    CantKeep::Invalid("Choose a work folder separate from Nonlinear’s data folder.".into())
}

fn contains(parent: (u64, u64), child: &Path) -> Result<bool, CantKeep> {
    for path in child.ancestors() {
        let info = fs::metadata(path).map_err(|_| cant_read(path))?;
        if (info.dev(), info.ino()) == parent {
            return Ok(true);
        }
    }
    Ok(false)
}

pub fn keep_with(
    store: &Store,
    folder: &Path,
    why: Why,
    look: Look,
    options: &Options,
) -> Result<StateKept, CantKeep> {
    let start = Instant::now();
    let until = if why == Why::Before {
        options.wait.and_then(|wait| start.checked_add(wait))
    } else {
        None
    };
    let deadline = SaveLimit {
        until,
        stop: options.stop,
    };
    let mut save = store.start_state_with(deadline);
    save.check()?;
    let folder = folder.canonicalize().map_err(|_| cant_read(folder))?;
    let user = options
        .watching
        .user
        .as_ref()
        .map(|p| p.canonicalize().unwrap_or_else(|_| p.clone()));
    let data = store.dir().canonicalize().map_err(|_| separate())?;
    let root = open(&folder, read_flags() | OFlags::DIRECTORY, Mode::empty())
        .map_err(|_| cant_read(&folder))?;
    let number = fstat(&root).map_err(|_| cant_read(&folder))?;
    let disk = folder
        .parent()
        .is_none_or(|above| !fs::metadata(above).is_ok_and(|m| m.dev() == identity(&number).0));
    if !options.confirmed && (disk || user.is_some_and(|home| home.starts_with(&folder))) {
        return Err(CantKeep::Invalid("Ask first before keeping a home folder or a whole disk. Choose a smaller folder or confirm this one.".into()));
    }
    let meta = fs::metadata(&data).map_err(|_| separate())?;
    let data_id = (meta.dev(), meta.ino());
    if contains(identity(&number), &data)? || contains(data_id, &folder)? {
        return Err(separate());
    }
    let now = store.now();
    let scan_at = (
        now.div_euclid(1000),
        now.rem_euclid(1000) as u32 * 1_000_000,
    );
    let mut found = Found::default();
    // The work folder and the saved copies can each take most of a
    // second to check. Neither needs to wait for the other.
    let last = store.state_numbers(name(&folder)?)?.last().copied();
    let previous = std::thread::scope(|scope| {
        let reading = last.and_then(|id| {
            std::thread::Builder::new()
                .spawn_scoped(scope, move || store.state_for_keep(id, deadline))
                .ok()
        });
        found.scan(&root, &folder, data_id, &|| save.check(), deadline)?;
        save.check()?;
        found.ignored(&folder, options, until)?;
        save.check()?;
        match reading.and_then(|thread| thread.join().ok()) {
            Some(result) => result.map(Some),
            None => last
                .map(|id| store.state_for_keep(id, deadline))
                .transpose(),
        }
    })?;
    save.check()?;
    let limit = options.file_bytes.unwrap_or(u64::MAX);
    let (count, total) = found
        .files
        .iter()
        .filter(|(_, s)| s.st_size as u64 <= limit)
        .fold((0u64, 0u64), |(n, bytes), (_, s)| {
            (n + 1, bytes.saturating_add(s.st_size as u64))
        });
    if !options.confirmed
        && (options.files.is_some_and(|n| count > n) || options.bytes.is_some_and(|n| total > n))
    {
        let what = if count == 1 { "file" } else { "files" };
        return Err(CantKeep::Invalid(format!(
            "Ask first before keeping {count} {what} ({}). Choose a smaller folder or confirm this one.",
            nonlinear_wire::size(total)
        )));
    }
    let folder = name(&folder)?;
    let last = previous
        .as_ref()
        .filter(|s| s.whole && look == Look::ByMarks && why != Why::Now);
    let mut list = found.list;
    for (path, info) in found.files {
        deadline.check()?;
        let key = name(&path)?;
        let size = info.st_size as u64;
        let mode = u64::from(info.st_mode) as u32 & 0o7777;
        let mut before = marks(&info, scan_at);
        let same = last.and_then(|s| s.list.paths.get(key)).filter(|entry| {
            matches!(entry.kept,Kept::File {size:n,mode:m,..} if n==size && m==mode)
                && before.is_some()
                && entry.marks == before
        });
        let kept = if size > limit {
            Kept::LeftOut(StateLeftOut::TooBig { bytes: size })
        } else if let Some(entry) = same {
            // Marks come only from a whole state whose row was saved
            // after the flush. An interrupted save can't supply them.
            entry.kept.clone()
        } else {
            let opened = below(&root, path.parent().unwrap_or(Path::new(""))).and_then(|parent| {
                openat(
                    parent,
                    path.file_name().unwrap_or_default(),
                    read_flags(),
                    Mode::empty(),
                )
            });
            match opened.and_then(|fd| fstat(&fd).map(|now| (fd, now))) {
                Ok((fd, now)) if FileType::from_raw_mode(now.st_mode) == FileType::RegularFile => {
                    if identity(&now) != identity(&info) {
                        // An editor may have replaced the file since the scan.
                        before = marks(&now, scan_at);
                    }
                    // Counting starts after the reply. Never read a later turn's time
                    // from the live folder, or use a recent time to skip a future copy.
                    if why == Why::After && before.is_none() {
                        found.recent.insert(key.to_owned(), changed_at(&now));
                    }
                    if now.st_size as u64 > limit {
                        Kept::LeftOut(StateLeftOut::TooBig {
                            bytes: now.st_size as u64,
                        })
                    } else {
                        save.keep_file(&mut File::from(fd), limit, options.copies)?
                    }
                }
                _ => unreadable(),
            }
        };
        // Reading marks again after copying could bless a later edit as already kept.
        let marks = if matches!(kept, Kept::File { .. }) {
            before
        } else {
            None
        };
        list.paths.insert(key.to_owned(), Entry { kept, marks });
    }
    deadline.check()?;
    // Times and file numbers tell us when to read again. Only a change
    // of contents, rights, names or omissions needs another state.
    let same = |before: &List| {
        before.git_unanswered == list.git_unanswered
            && before
                .paths
                .iter()
                .map(|(p, e)| (p, &e.kept))
                .eq(list.paths.iter().map(|(p, e)| (p, &e.kept)))
    };
    let (state, new) = match previous {
        Some(last) if last.whole && same(&last.list) => {
            save.flush()?;
            if last.list != list {
                store.refresh_marks(&last, &list);
            }
            (last.id, false)
        }
        _ => save.remember(folder, why, options.turn, &list)?,
    };
    let left_out = list
        .paths
        .into_iter()
        .filter_map(|(path, entry)| match entry.kept {
            Kept::LeftOut(reason) => Some((path, reason)),
            _ => None,
        })
        .collect();
    Ok(StateKept {
        state,
        recent: found.recent,
        new,
        left_out,
        git_unanswered: list.git_unanswered,
        took_ms: u32::try_from(start.elapsed().as_millis()).unwrap_or(u32::MAX),
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn marks_within_a_coarse_tick_cannot_rule_out_an_edit() {
        let file = tempfile::tempfile().unwrap();
        let mut info = fstat(&file).unwrap();
        info.st_ctime = 100;
        info.st_mtime = 100;
        info.st_ctime_nsec = 4_000_000;
        info.st_mtime_nsec = 4_000_000;
        assert!(marks(&info, (100, 5_000_000)).is_none());
        info.st_ctime_nsec = 0;
        info.st_mtime_nsec = 0;
        assert!(marks(&info, (101, 1)).is_none());
        assert!(marks(&info, (102, 1)).is_some());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_cache_tag_that_is_only_in_the_cloud_is_never_opened() {
        let folder = tempfile::TempDir::new().unwrap();
        fs::write(
            folder.path().join("CACHEDIR.TAG"),
            "Signature: 8a477f597d28d172789f06886806bc55",
        )
        .unwrap();
        let dir = open(
            folder.path(),
            read_flags() | OFlags::DIRECTORY,
            Mode::empty(),
        )
        .unwrap();
        let mut info = statat(&dir, "CACHEDIR.TAG", AtFlags::SYMLINK_NOFOLLOW).unwrap();
        info.st_flags |= 0x4000_0000;
        assert!(!cache_tag(&dir, &info));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn another_users_readable_folders_and_files_can_be_opened() {
        let root = open("/", read_flags() | OFlags::DIRECTORY, Mode::empty()).unwrap();
        let etc = below(&root, Path::new("etc")).unwrap();
        openat(etc, "passwd", read_flags(), Mode::empty()).unwrap();
    }
}
