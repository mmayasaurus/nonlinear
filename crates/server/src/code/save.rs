//! Only linked worktrees. Never truncate a working file. A private copy
//! stays while another program could still be writing through its handle.
#[cfg(target_os = "macos")]
use std::ffi::OsStr;
use std::fs::{File, Permissions};
use std::io::{self, Write};
#[cfg(target_os = "macos")]
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{MetadataExt, PermissionsExt};

use nonlinear_core::code::{CodeSave, join_code};
use nonlinear_wire::{CodeBuffer, CodeDraft, CodeEdit, CodeLate, hex, repository_at};
use rustix::fs::{Access, AtFlags, Mode, OFlags, RenameFlags, open, openat, renameat_with, statat};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use super::*;

pub(crate) const EXCHANGE: &str = "code exchange";

const READ: OFlags = OFlags::RDONLY
    .union(OFlags::CLOEXEC)
    .union(OFlags::NONBLOCK)
    .union(OFlags::NOFOLLOW);

pub(crate) fn declined() -> Refusal {
    Refusal::invalid(
        "The file wasn’t saved. Copy your changes or reopen Nonlinear to decide again.",
    )
}

fn moved() -> Refusal {
    Refusal::invalid(
        "The branch or work folder changed. Switch back to save here, or copy your changes.",
    )
}

fn cannot_save(_: impl std::fmt::Display) -> Refusal {
    Refusal::invalid("Couldn’t save the file. Check free space and write access, then try again.")
}

fn protected() -> Refusal {
    Refusal::forbidden("This file may hold passwords. Open it in the list of changes to read it.")
}

fn asks(path: &str) -> bool {
    let mut parts = path.split('/').map(nonlinear_wire::name_key);
    let name = parts.next_back().unwrap_or_default();
    let parent = parts.next_back().unwrap_or_default();
    let hook = name.strip_prefix('.').unwrap_or(&name);
    let config = hook
        .strip_suffix(".YAML")
        .or_else(|| hook.strip_suffix(".YML"))
        .or_else(|| hook.strip_suffix(".TOML"))
        .or_else(|| hook.strip_suffix(".JSON"));
    matches!(
        name.as_str(),
        ".ENVRC"
            | ".VIMRC"
            | ".NVIM.LUA"
            | ".NVIMRC"
            | ".EXRC"
            | ".DIR-LOCALS.EL"
            | ".PROFILE"
            | ".BASHRC"
            | ".BASH_PROFILE"
            | ".BASH_LOGIN"
            | ".BASH_LOGOUT"
            | ".ZSHENV"
            | ".ZPROFILE"
            | ".ZSHRC"
            | ".ZLOGIN"
            | ".ZLOGOUT"
            | ".KSHRC"
            | ".CSHRC"
            | ".TCSHRC"
            | ".LOGIN"
            | ".LOGOUT"
            | "CONFIG.FISH"
    ) || matches!(hook, "PRE-COMMIT" | "LEFTHOOK")
        || matches!(
            config,
            Some(
                "LEFTHOOK"
                    | "LEFTHOOK-LOCAL"
                    | "LEFTHOOK.LOCAL"
                    | "PRE-COMMIT"
                    | "PRE-COMMIT-CONFIG"
                    | "PRE-COMMIT-HOOKS"
            )
        )
        || crate::programs::project_settings(path)
        || (parent == ".VSCODE" && name == "TASKS.JSON")
        || parts.chain([parent]).any(|part| {
            matches!(
                part.as_str(),
                ".GIT" | ".GITHOOKS" | ".HUSKY" | ".LEFTHOOK" | "LEFTHOOK"
            )
        })
}

fn fits(app: &App, text: &str) -> bool {
    // A draft sends both versions, JSON-escaped, in the same call.
    let room = app.window_call_size().saturating_sub(4096) / 2;
    text.len() < room && serde_json::to_vec(text).is_ok_and(|bytes| bytes.len() < room)
}

fn text(file: &File, path: &str) -> Result<String, Refusal> {
    let mut text = String::new();
    file.take(LIST + 1)
        .read_to_string(&mut text)
        .map_err(|why| {
            if why.kind() == ErrorKind::InvalidData {
                Refusal::invalid("This file isn’t UTF-8 text. Open it in another app.")
            } else {
                missing()
            }
        })?;
    if text.contains('\0') || text.len() as u64 > LIST {
        return Err(Refusal::invalid(
            "Can’t open this as text. Choose another file or open it in another app.",
        ));
    }
    if holds_passwords(path, text.as_bytes()) {
        return Err(protected());
    }
    Ok(text)
}

fn number(file: &File) -> io::Result<(u64, u64)> {
    let info = file.metadata()?;
    Ok((info.dev(), info.ino()))
}

/// Open the worktree's own git directory, only after the fence has
/// checked the reverse link. Its parent must be this repository's worktrees.
struct Place {
    git: File,
    git_path: PathBuf,
    branch: String,
    stamp: String,
    main: bool,
}

impl Place {
    fn at(folder: &Folder<'_>, path: &str) -> Result<Self, Refusal> {
        let root = folder.root;
        let repo = repository_at(root.path()).ok_or_else(unavailable)?;
        let main = repo == root.path().join(".git");
        let dir = folder
            .index
            .parent()
            .ok_or_else(unavailable)?
            .canonicalize()
            .map_err(|_| unavailable())?;
        if (main && dir != repo)
            || (!main && dir.parent() != Some(repo.join("worktrees").as_path()))
        {
            return Err(unavailable());
        }
        let git = File::from(
            open(&dir, READ | OFlags::DIRECTORY, Mode::empty()).map_err(|_| unavailable())?,
        );
        let branch = folder.branch.clone().unwrap_or_default();
        let identity =
            number(&root.directory("").map_err(|_| unavailable())?).map_err(|_| unavailable())?;
        let stamp = hex(&Sha256::digest(format!(
            "{identity:?} {:?} {branch}\0{path}",
            number(&git).map_err(|_| unavailable())?
        )));
        Ok(Self {
            git,
            git_path: dir,
            branch,
            stamp,
            main,
        })
    }

    fn check(&self) -> Result<(), Refusal> {
        let mut head = String::new();
        File::from(openat(&self.git, "HEAD", READ, Mode::empty()).map_err(|_| moved())?)
            .take(8192)
            .read_to_string(&mut head)
            .map_err(|_| moved())?;
        if !self.branch.starts_with("refs/heads/")
            || head.trim_end().strip_prefix("ref: ") != Some(&self.branch)
        {
            return Err(moved());
        }
        Ok(())
    }

    // Git can still take the lock after this check. It isn't a branch
    // change, and once we exchange the names we must never swap back.
    fn locked(&self) -> bool {
        statat(&self.git, "index.lock", AtFlags::SYMLINK_NOFOLLOW).err()
            != Some(rustix::io::Errno::NOENT)
    }

    fn wait_for_git(&self, until: Instant) -> Result<(), Refusal> {
        while self.locked() {
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Err(Refusal::invalid("Git is busy in this folder. Try again."));
            }
            std::thread::sleep(left.min(Duration::from_millis(20)));
        }
        Ok(())
    }
}

pub(crate) fn stamp(app: &App, root: &Fenced, path: &str) -> Result<String, Refusal> {
    Ok(Place::at(&Folder::at(app, root)?, path)?.stamp)
}

fn writable(info: &std::fs::Metadata) -> bool {
    info.uid() == rustix::process::geteuid().as_raw()
        && info.mode() & 0o200 != 0
        && info.mode() & 0o7000 == 0
}

fn copy_attributes(old: &File, next: &File) -> Result<(), Refusal> {
    let info = old.metadata().map_err(cannot_save)?;
    let made = next.metadata().map_err(cannot_save)?;
    if !writable(&info) || made.uid() != info.uid() {
        return Err(cannot_save(io::ErrorKind::PermissionDenied));
    }
    if made.gid() != info.gid()
        && (rustix::fs::fchown(next, None, Some(rustix::fs::Gid::from_raw(info.gid()))).is_err()
            || next.metadata().map_err(cannot_save)?.gid() != info.gid())
    {
        return Err(Refusal::invalid(
            "Couldn’t keep the file’s group. Check its permissions or save it in another app.",
        ));
    }
    nonlinear_core::file_attributes::copy(old, next).map_err(cannot_save)?;
    next.set_permissions(Permissions::from_mode(info.mode() & 0o777))
        .map_err(cannot_save)
}

fn sync_exchange(dir: &File, parent: Option<&File>) -> Result<(), Refusal> {
    let failed = |_| {
        Refusal::invalid(
            "The file changed, but the disk couldn’t confirm the save. Check the file and the recovery draft.",
        )
    };
    let sync = |folder: &File| nonlinear_core::wait_for_the_disk(folder).map_err(failed);
    sync(dir)?;
    if let Some(parent) = parent
        && !std::ptr::eq(parent, dir)
    {
        sync(parent)?;
    }
    Ok(())
}

// Only a recorded private name and identity can be used after a stop.
// An inaccessible directory or a replacement at that name proves nothing.
enum CopyAt {
    Missing,
    Original(File, File),
    Staged(File, File),
}

struct Copies<'a> {
    stamp: &'a str,
    git: Option<&'a File>,
    parent: Option<&'a File>,
}

fn private_copy<'a>(at: &Copies<'_>, kept: &'a str) -> Option<(&'a str, CopyAt)> {
    // New records also bind the directory by device and inode. Its path
    // can contain colons. Old records require the original worktree fence.
    let mut parts = kept.splitn(8, ':');
    let here = match parts.next()? {
        "git" => at.git,
        "beside" => at.parent,
        _ => return None,
    };
    let name = parts.next()?;
    Uuid::parse_str(name.strip_prefix(".non-save-")?).ok()?;
    let original = parts.next()?.parse::<u64>().ok()?;
    let mut device = parts.next().map(str::parse::<u64>).transpose().ok()?;
    let staged = parts.next().map(str::parse::<u64>).transpose().ok()?;
    // The old size field was numeric. A volume UUID survives a remount.
    let volume = parts.next().and_then(|field| field.strip_prefix("v="));
    let dir = if let Some(ino) = parts.next() {
        let identity = (device?, ino.parse().ok()?);
        if let Some(dir) = here.filter(|dir| volume.is_none() && number(dir).ok() == Some(identity))
        {
            dir.try_clone().ok()?
        } else {
            let path = PathBuf::from(parts.next()?);
            let volume = volume.map(str::to_owned);
            let Some(dir) = nonlinear_core::ask_disk(&path.clone(), move || {
                Fenced::recorded_directory(&path, identity, volume.as_deref())
            })?
            .ok()?
            else {
                return Some((name, CopyAt::Missing));
            };
            device = Some(number(&dir).ok()?.0);
            dir
        }
    } else {
        here?.try_clone().ok()?
    };
    let file = match openat(&dir, name, READ, Mode::empty()) {
        Err(rustix::io::Errno::NOENT) => return Some((name, CopyAt::Missing)),
        result => File::from(result.ok()?),
    };
    let info = file.metadata().ok()?;
    if !info.is_file() || info.nlink() != 1 || device.is_some_and(|dev| dev != info.dev()) {
        return None;
    }
    let copy = if info.ino() == original {
        CopyAt::Original(dir, file)
    } else if staged == Some(info.ino()) {
        CopyAt::Staged(dir, file)
    } else {
        return None;
    };
    Some((name, copy))
}

// Keep the file open while checking that its private name still points to it.
fn discard(dir: &File, name: &str, made: &File) -> Result<(), Refusal> {
    match statat(dir, name, AtFlags::SYMLINK_NOFOLLOW) {
        Ok(stat)
            if (i128::from(stat.st_dev) as u64, stat.st_ino)
                == number(made).map_err(cannot_save)? =>
        {
            rustix::fs::unlinkat(dir, name, AtFlags::empty()).map_err(cannot_save)?;
        }
        Ok(_) | Err(rustix::io::Errno::NOENT) => {}
        Err(why) => return Err(cannot_save(why)),
    }
    Ok(())
}

/// Only release an unchanged duplicate of an intact version. We keep our
/// handle across the check and read it again when the private name is gone.
/// If the Mac can't tell us, keep the name and try on a later look.
#[cfg(target_os = "macos")]
fn finish_copy(
    program: &Path,
    dir: &File,
    name: &str,
    mut old: &File,
    before: &str,
) -> Option<String> {
    use std::io::Seek;
    let path = rustix::fs::getpath(old).ok()?;
    let path = Path::new(OsStr::from_bytes(path.as_bytes()));
    if !crate::talk::who::only_our_handle(program, path) {
        return None;
    }
    let check = File::from(openat(dir, name, READ, Mode::empty()).ok()?);
    if number(&check).ok()? != number(old).ok()? || text(&check, name).ok()? != before {
        return None;
    }
    rustix::fs::unlinkat(dir, name, AtFlags::empty()).ok()?;
    old.rewind().ok()?;
    text(old, name).ok()
}

/// The server's existing startup cleanup runs after it begins taking calls.
/// A missing disk, changed branch or busy store leaves the recovery
/// information intact. Opening that file will make the same checks again.
pub(crate) fn resume(app: &App) {
    if !app
        .settings
        .window
        .as_ref()
        .is_some_and(|w| w.copy == nonlinear_wire::CopyKind::Everyday)
    {
        return;
    }
    let Ok(pending) = app.store.pending_code() else {
        return;
    };
    for item in pending {
        if app.live.is_over() || app.in_place().is_err() {
            break;
        }
        let work = Work {
            app,
            id: &item.id,
            n: &item.folder,
            path: &item.path,
        };
        let _ = work.resume(&item.stamp);
    }
}

fn late(work: &Work<'_>, at: &Copies<'_>, buffer: &mut CodeBuffer, startup: bool) {
    let Work { app, path, .. } = *work;
    #[cfg(target_os = "macos")]
    let mut check = app
        .settings
        .window
        .as_ref()
        .is_some_and(|w| w.copy == nonlinear_wire::CopyKind::Everyday);
    for version in &buffer.versions {
        let Some((name, copy)) = private_copy(at, &version.kept) else {
            continue;
        };
        let (dir, old) = match copy {
            CopyAt::Original(dir, file) => (dir, file),
            CopyAt::Missing => {
                let _ = app.store.released_code_copy(&version.kept);
                continue;
            }
            CopyAt::Staged(..) => continue,
        };
        #[cfg(not(target_os = "macos"))]
        let _ = (dir, name);
        let Ok(words) = text(&old, path) else {
            continue;
        };
        let unchanged = hex(&Sha256::digest(words.as_bytes())) == version.before;
        #[cfg(target_os = "macos")]
        if unchanged
            && check
            && app.store.blob_path(&version.before).is_ok()
            && app.store.blob_path(&version.after).is_ok()
        {
            // One check per interactive look. Startup visits every copy.
            check = startup;
            if let Some(last) = finish_copy(Path::new("/usr/sbin/lsof"), &dir, name, &old, &words) {
                if last == words {
                    // Failure to clear the marker can only cause an extra check.
                    let _ = app.store.released_code_copy(&version.kept);
                    continue;
                }
                let draft = CodeDraft {
                    key: Uuid::new_v4(),
                    revision: Uuid::new_v4(),
                    folder: work.n.into(),
                    path: path.into(),
                    interrupted: false,
                    place: 0,
                    edit: CodeEdit {
                        stamp: at.stamp.to_owned(),
                        from: words.clone(),
                        to: last.clone(),
                    },
                };
                // Still return the words to the window if even a draft no longer fits.
                let ctx = Ctx {
                    actor: Actor::Owner,
                    session: None,
                    request_id: None,
                };
                if app
                    .store
                    .code_draft(&ctx, work.id, draft.key, None, Some(&draft), None)
                    .is_ok()
                {
                    let _ = app.store.released_code_copy(&version.kept);
                }
                buffer.late.push(CodeLate {
                    before: version.before.clone(),
                    text: last,
                });
            }
        }
        if !startup && !unchanged && words != buffer.text {
            // The owner may already have taken the later lines together with
            // other edits. Don't keep offering the same change on every look.
            if let Ok(before) = app.store.blob_path(&version.before)
                && let Ok(from) = std::fs::read_to_string(before)
            {
                let mut joined = CodeBuffer {
                    text: buffer.text.clone(),
                    ..CodeBuffer::default()
                };
                join_code(&mut joined, &from, &words);
                if joined.places.is_empty() && joined.tail == buffer.text {
                    continue;
                }
            }
            buffer.late.push(CodeLate {
                before: version.before.clone(),
                text: words,
            });
        }
    }
}

fn listed(here: &Folder<'_>, path: &str) -> Result<(), Refusal> {
    let names = here.names(&["--cached", "--others", "--", path])?;
    if !paths(&names).any(|name| name == path) {
        return Err(missing());
    }
    let base = here.base(Against::Start)?.0;
    let mut said = Said::default();
    if here
        .changes(&base, &[path], &mut said)?
        .hidden
        .contains(path)
    {
        return Err(protected());
    }
    Ok(())
}

pub(crate) fn for_tool(app: &App, root: &Fenced, path: &str) -> Result<File, Refusal> {
    if !inside(path) || !can_count(Path::new(path)) || holds_passwords(path, &[]) {
        return Err(protected());
    }
    listed(&Folder::at(app, root)?, path)?;
    let file = root.file_for_app(path).map_err(|_| missing())?;
    if file.metadata().map_err(|_| missing())?.nlink() == 1 {
        text(&file, path)?;
    }
    Ok(file)
}

// Bind a decision to the displayed absolute name and the actual folder
// containing it. A save itself changes the file's inode.
pub(crate) type Target = (PathBuf, (u64, u64));

pub(crate) struct Work<'a> {
    pub app: &'a App,
    pub id: &'a str,
    pub n: &'a str,
    pub path: &'a str,
}

impl Work<'_> {
    pub(crate) fn save(
        &self,
        edit: &CodeEdit,
        ctx: &Ctx,
    ) -> Result<(CodeBuffer, Option<Target>), Refusal> {
        for _ in 0..5 {
            match self.buffer(Some(edit), Some(ctx)) {
                Err(e) if e.status == axum::http::StatusCode::CONFLICT => continue,
                result => return result,
            }
        }
        // On a busy file, show both edits without making a sixth write.
        let (answer, _) = self.buffer(Some(edit), None)?;
        if !answer.places.is_empty() {
            Ok((answer, None))
        } else {
            Err(changed())
        }
    }

    // Startup is already off the serving thread. No file listing or
    // working text is needed, even if the branch or repository has gone.
    fn resume(&self, stamp: &str) -> Result<(), Refusal> {
        let Self { app, id, n, path } = *self;
        let folders = app.store.code_folders(id)?;
        let root_name = folders
            .iter()
            .find(|f| f.n == n)
            .map_or("", |f| f.path.as_str());
        let (_, mut versions) = app.store.code_versions(id, n, path, stamp, None)?;
        let drafts = app.store.interrupted_code(id, stamp)?;
        let recovering = !drafts.is_empty();
        // Only older copies need a live repository to locate their directory.
        let legacy = versions
            .iter()
            .map(|v| &v.kept)
            .chain(drafts.iter().map(|(_, k)| k))
            .any(|k| !k.is_empty() && k.splitn(8, ':').count() < 8);
        drop(drafts);
        let root = (legacy || recovering)
            .then(|| folder(app, id, n).ok())
            .flatten();
        let place = root
            .as_ref()
            .filter(|_| legacy)
            .and_then(|r| Place::at(&Folder::at(app, r).ok()?, path).ok())
            .filter(|p| p.stamp == stamp);
        let parent = root
            .as_ref()
            .filter(|_| !legacy || place.is_some())
            .and_then(|r| {
                r.directory(path.rsplit_once('/').map_or("", |(above, _)| above))
                    .ok()
            });
        let at = Copies {
            stamp,
            git: place.as_ref().map(|p| &p.git),
            parent: parent.as_ref(),
        };
        if recovering && let Ok(_turn) = app.busy.with("code save") {
            self.recover(root_name, &at)?;
            versions = app.store.code_versions(id, n, path, stamp, None)?.1;
        }
        let mut buffer = CodeBuffer {
            versions,
            ..Default::default()
        };
        late(self, &at, &mut buffer, true);
        Ok(())
    }

    // An exchange puts the original at the private name. A stop before
    // that leaves our own, possibly partial write. Equal text is not proof.
    fn recover(&self, root: &str, at: &Copies<'_>) -> Result<(), Refusal> {
        let Self { app, id, n, path } = *self;
        // Read again under the save guard. A live save can finish between
        // the startup inventory and this check.
        for (mut draft, kept) in app.store.interrupted_code(id, at.stamp)? {
            if draft.folder != n || draft.path != path {
                continue;
            }
            let Some((name, copy)) = private_copy(at, &kept) else {
                continue;
            };
            if name != format!(".non-save-{}", draft.key) {
                continue;
            }
            let ctx = Ctx {
                actor: Actor::Owner,
                session: None,
                request_id: Some(draft.key),
            };
            if !matches!(copy, CopyAt::Original(..)) {
                if let CopyAt::Staged(dir, made) = copy {
                    // A disk can fill up partway through a character.
                    let expected = draft.edit.to.as_bytes();
                    let mut bytes = Vec::new();
                    if (&made)
                        .take(expected.len() as u64 + 1)
                        .read_to_end(&mut bytes)
                        .is_err()
                        || !expected.starts_with(&bytes)
                    {
                        continue;
                    }
                    discard(&dir, name, &made)?;
                }
                // Even a verified partial write needn't have another durable
                // draft. Never infer that both texts made it into history.
                let seen = draft.revision;
                draft.revision = Uuid::new_v4();
                draft.interrupted = true;
                app.store
                    .code_draft(&ctx, id, draft.key, Some(seen), Some(&draft), Some(&kept))?;
                continue;
            }
            if let CopyAt::Original(dir, _) = &copy {
                sync_exchange(dir, at.parent)?;
            }
            let save = CodeSave {
                id,
                folder: n,
                root,
                path,
                stamp: at.stamp,
                kept: &kept,
                before: &draft.edit.from,
                after: &draft.edit.to,
                recovery: draft.key,
            };
            let hashes = app.store.keep_code(&ctx, save.before, save.after)?;
            app.store.saved_code(&ctx, save, &hashes)?;
        }
        Ok(())
    }

    pub(crate) fn buffer(
        &self,
        edit: Option<&CodeEdit>,
        saving: Option<&Ctx>,
    ) -> Result<(CodeBuffer, Option<Target>), Refusal> {
        let Self { app, id, n, path } = *self;
        if !inside(path) || !can_count(Path::new(path)) || holds_passwords(path, &[]) {
            return Err(protected());
        }
        let root = folder(app, id, n)?;
        let here = Folder::at(app, &root)?;
        let place = Place::at(&here, path)?;
        let (above, name) = path.rsplit_once('/').unwrap_or(("", path));
        let parent = root.directory(above).ok();
        let at = Copies {
            stamp: &place.stamp,
            git: Some(&place.git),
            parent: parent.as_ref(),
        };
        let turn = saving
            .is_none()
            .then(|| app.busy.with("code save").ok())
            .flatten();
        if saving.is_some() || turn.is_some() {
            self.recover(root.path().to_str().ok_or_else(unavailable)?, &at)?;
        }
        drop(turn);
        let parent = parent.as_ref().ok_or_else(missing)?;
        listed(&here, path)?;
        let old = match root.file(path) {
            Ok(file) => file,
            Err(e) if e.kind() == ErrorKind::TooManyLinks => {
                if saving.is_some() {
                    return Err(Refusal::forbidden(LINKED));
                }
                return Ok((
                    CodeBuffer {
                        stamp: place.stamp,
                        read_only: Some(LINKED.into()),
                        ..Default::default()
                    },
                    None,
                ));
            }
            Err(_) => return Err(missing()),
        };
        let disk = text(&old, path)?;
        let (version_count, versions) = app.store.code_versions(id, n, path, &place.stamp, None)?;
        let mut buffer = CodeBuffer {
            text: disk,
            stamp: place.stamp.clone(),
            versions,
            version_count,
            ..CodeBuffer::default()
        };
        let info = old.metadata().map_err(cannot_save)?;
        let why = if place.main {
            Some("This is the main copy. Choose an issue’s worktree to make changes.")
        } else if !place.branch.starts_with("refs/heads/") {
            Some("No branch is checked out. Choose a branch before editing.")
        } else if !fits(app, &buffer.text) {
            Some(
                "This file is too large to send with a draft. Open it in another editor to make changes.",
            )
        } else if !writable(&info)
            || rustix::fs::accessat(
                parent,
                ".",
                Access::WRITE_OK | Access::EXEC_OK,
                AtFlags::empty(),
            )
            .is_err()
        {
            Some("This file is read-only. Check its permissions before editing.")
        } else {
            None
        };
        buffer.read_only = why.map(str::to_owned);
        if let Some(edit) = edit {
            if edit.stamp != place.stamp {
                return Err(moved());
            }
            if holds_passwords(path, edit.from.as_bytes())
                || holds_passwords(path, edit.to.as_bytes())
            {
                return Err(protected());
            }
            if edit.to.contains('\0') {
                return Err(missing());
            }
            join_code(&mut buffer, &edit.from, &edit.to);
        }
        if let Some(ctx) = saving {
            if let Some(why) = why {
                return Err(Refusal::forbidden(why));
            }
            if buffer.places.is_empty() && buffer.text != buffer.tail {
                if let Some(request) = ctx.request_id
                    && !app.store.nothing_saved_by(ctx.actor, request)?
                {
                    return Err(Refusal::invalid(
                        "This request was already used. Check the file before saving again.",
                    ));
                }
                place.check()?;
                let target = (root.path().join(path), number(parent).map_err(cannot_save)?);
                if asks(path)
                    || here
                        .git
                        .in_hooks(&target.0, here.until)
                        .ok_or_else(|| here.no_answer())?
                {
                    app.store.takes_changes()?;
                    match app
                        .code_answers
                        .lock()
                        .map_err(|_| Refusal::crashed())?
                        .get(&target)
                    {
                        Some(true) => {}
                        Some(false) => return Err(declined()),
                        None => return Ok((buffer, Some(target))),
                    }
                }
                let hashes = app.store.keep_code(ctx, &buffer.text, &buffer.tail)?;
                let key = Uuid::new_v4();
                let draft = CodeDraft {
                    key,
                    revision: Uuid::new_v4(),
                    folder: n.into(),
                    path: path.into(),
                    interrupted: true,
                    place: 0,
                    edit: CodeEdit {
                        stamp: buffer.stamp.clone(),
                        from: buffer.text.clone(),
                        to: buffer.tail.clone(),
                    },
                };
                let in_git = number(&place.git).map_err(cannot_save)?.0 == info.dev();
                let dir = if in_git { &place.git } else { parent };
                let directory = if in_git {
                    place.git_path.clone()
                } else {
                    root.path()
                        .join(above)
                        .canonicalize()
                        .map_err(cannot_save)?
                };
                let identity = number(dir).map_err(cannot_save)?;
                let volume = nonlinear_core::code::volume(&directory);
                let info_at = directory.symlink_metadata().map_err(cannot_save)?;
                if (info_at.dev(), info_at.ino()) != identity {
                    return Err(changed());
                }
                let disk = volume.map_or_else(|| "0".to_owned(), |id| format!("v={id}"));
                let scratch = format!(".non-save-{key}");
                let mut next = File::from(
                    openat(
                        dir,
                        scratch.as_str(),
                        OFlags::WRONLY
                            | OFlags::CREATE
                            | OFlags::EXCL
                            | OFlags::CLOEXEC
                            | OFlags::NOFOLLOW,
                        Mode::RUSR | Mode::WUSR,
                    )
                    .map_err(cannot_save)?,
                );
                let same = || -> Result<bool, Refusal> {
                    Ok(number(&root.directory(above).map_err(|_| missing())?)
                        .map_err(cannot_save)?
                        == number(parent).map_err(cannot_save)?)
                };
                let swap = || {
                    renameat_with(dir, scratch.as_str(), parent, name, RenameFlags::EXCHANGE)
                        .map_err(cannot_save)
                };
                // Name the empty file durably before its first byte. A stop
                // anywhere in preparation can then account for a short write.
                let record = || -> Result<_, Refusal> {
                    let made = next.metadata().map_err(cannot_save)?;
                    let where_at = if in_git { "git" } else { "beside" };
                    let kept = format!(
                        "{where_at}:{scratch}:{}:{}:{}:{disk}:{}:{}",
                        info.ino(),
                        made.dev(),
                        made.ino(),
                        identity.1,
                        directory.display()
                    );
                    app.store
                        .code_draft(ctx, id, key, None, Some(&draft), Some(&kept))?;
                    Ok(kept)
                };
                let kept = match record() {
                    Ok(kept) => kept,
                    Err(why) => {
                        discard(dir, &scratch, &next)?;
                        return Err(why);
                    }
                };
                let undo = |made: &File| -> Result<(), Refusal> {
                    discard(dir, &scratch, made)?;
                    app.store
                        .code_draft(ctx, id, key, Some(draft.revision), None, Some(&kept))?;
                    Ok(())
                };
                let mut prepare = || -> Result<_, Refusal> {
                    next.write_all(buffer.tail.as_bytes())
                        .map_err(cannot_save)?;
                    copy_attributes(&old, &next)?;
                    next.sync_all().map_err(cannot_save)?;
                    let until = Instant::now() + Duration::from_millis(500);
                    loop {
                        place.wait_for_git(until)?;
                        let check = root.file(path).map_err(|_| missing())?;
                        let latest = check.metadata().map_err(cannot_save)?;
                        let staged = File::from(
                            openat(dir, scratch.as_str(), READ, Mode::empty())
                                .map_err(cannot_save)?,
                        );
                        if latest.nlink() != 1
                            || !same()?
                            || number(&check).map_err(cannot_save)?
                                != number(&old).map_err(cannot_save)?
                            || (latest.ctime(), latest.ctime_nsec())
                                != (info.ctime(), info.ctime_nsec())
                            || text(&check, path)? != buffer.text
                            || number(&staged).map_err(cannot_save)?
                                != number(&next).map_err(cannot_save)?
                            || staged.metadata().map_err(cannot_save)?.nlink() != 1
                            || text(&staged, path)? != buffer.tail
                        {
                            return Err(changed());
                        }

                        place.check()?;
                        if !place.locked() {
                            break;
                        }
                        // If we wait, recheck both files before exchanging them.
                    }
                    let exchange = app.busy.with(EXCHANGE)?;
                    app.store.takes_changes()?;
                    swap()?;
                    Ok(exchange)
                };
                let _exchange = match prepare() {
                    Ok(exchange) => exchange,
                    Err(why) => {
                        undo(&next)?;
                        return Err(why);
                    }
                };
                let synced = sync_exchange(dir, Some(parent));
                let found = || -> Result<bool, Refusal> {
                    let out = File::from(
                        openat(dir, scratch.as_str(), READ, Mode::empty()).map_err(cannot_save)?,
                    );
                    Ok(
                        number(&out).map_err(cannot_save)? == number(&old).map_err(cannot_save)?
                            && text(&out, path)? == buffer.text,
                    )
                };
                if !matches!(found(), Ok(true))
                    || place.check().is_err()
                    || !matches!(same(), Ok(true))
                {
                    // Never swap back. Another writer can replace or change the
                    // new file between any check and a second exchange.
                    return Err(Refusal::invalid(format!(
                        "The file changed during the save. Check the recovery draft and look for the other file here.\n{}",
                        directory.join(&scratch).display()
                    )));
                }
                synced?;
                let save = CodeSave {
                    id,
                    folder: n,
                    root: root.path().to_str().ok_or_else(unavailable)?,
                    path,
                    stamp: &place.stamp,
                    kept: &kept,
                    before: &buffer.text,
                    after: &buffer.tail,
                    recovery: key,
                };
                app.store.saved_code(ctx, save, &hashes).map_err(|_| {
                    Refusal::invalid("The file was written, but its history couldn’t be saved. Check the file and the recovery draft.")
                })?;
                buffer.text.clone_from(&buffer.tail);
                buffer.saved = true;
                (buffer.version_count, buffer.versions) =
                    app.store.code_versions(id, n, path, &place.stamp, None)?;
            }
        }
        late(self, &at, &mut buffer, false);
        buffer.versions.truncate(15);
        Ok((buffer, None))
    }
}

fn changed() -> Refusal {
    Refusal::new(
        axum::http::StatusCode::CONFLICT,
        "The file changed during the save. Check both texts and try again.",
    )
}

#[cfg(all(test, target_os = "macos"))]
#[test]
fn only_an_unchanged_private_copy_with_no_other_writer_can_go() -> io::Result<()> {
    use nonlinear_core::testing::stand_in;
    let temp = tempfile::tempdir()?;
    let dir = File::open(temp.path())?;
    let name = ".non-save-copy";
    let file = temp.path().join(name);
    let program = temp.path().join("readers");
    std::fs::write(&file, "first")?;
    let held = File::open(&file)?;
    for answer in [
        "exit 1",
        "echo p$PPID; echo p1",
        "printf more >> \"$5\"; echo p$PPID",
    ] {
        stand_in(&program, answer);
        assert!(finish_copy(&program, &dir, name, &held, "first").is_none());
        assert!(file.exists());
    }
    assert_eq!(std::fs::read_to_string(&file)?, "firstmore");
    stand_in(&program, "echo p$PPID");
    assert_eq!(
        finish_copy(&program, &dir, name, &held, "firstmore").as_deref(),
        Some("firstmore")
    );
    assert!(!file.exists());
    Ok(())
}
