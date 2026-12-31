//! Only linked worktrees. Never truncate a working file. A private copy
//! stays while another program could still be writing through its handle.
use std::ffi::OsStr;
use std::fs::{File, Permissions};
use std::io::{self, Write};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{MetadataExt, PermissionsExt};

use nonlinear_core::code::{CodeSave, join_code};
use nonlinear_wire::{CodeBuffer, CodeDraft, CodeEdit, CodeLate, hex, repository_at};
use rustix::fs::{
    AtFlags, Mode, OFlags, RenameFlags, XattrFlags, fgetxattr, fgetxattr_query, flistxattr,
    flistxattr_query, fsetxattr, open, openat, renameat_with, statat,
};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use super::*;

const READ: OFlags = OFlags::RDONLY
    .union(OFlags::CLOEXEC)
    .union(OFlags::NONBLOCK)
    .union(OFlags::NOFOLLOW);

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

pub(crate) fn asks(path: &str) -> bool {
    // Any tool can install hooks or project settings under its own hidden
    // directory. Don't tie the confirmation to a list of known providers.
    let mut parts = path.split('/');
    let name = nonlinear_wire::name_key(parts.next_back().unwrap_or_default());
    parts.any(|part| part.starts_with('.') || nonlinear_wire::name_key(part) == "HOOKS")
        || matches!(
            name.as_str(),
            ".ENVRC"
                | ".GITCONFIG"
                | ".GITATTRIBUTES"
                | ".GITMODULES"
                | ".MCP.JSON"
                | "LEFTHOOK.YML"
                | "LEFTHOOK.YAML"
                | ".PRE-COMMIT-CONFIG.YAML"
                | "AGENTS.MD"
                | "PACKAGE.JSON"
                | "MAKEFILE"
                | "BUILD.RS"
                | ".DIR-LOCALS.EL"
                | ".EXRC"
        )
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
            || statat(&self.git, "index.lock", AtFlags::SYMLINK_NOFOLLOW).err()
                != Some(rustix::io::Errno::NOENT)
        {
            return Err(moved());
        }
        Ok(())
    }
}

fn writable(info: &std::fs::Metadata) -> bool {
    info.uid() == rustix::process::geteuid().as_raw()
        && info.mode() & 0o200 != 0
        && info.mode() & 0o7000 == 0
}

fn copy_attributes(old: &File, next: &File) -> io::Result<()> {
    let info = old.metadata()?;
    let made = next.metadata()?;
    if !writable(&info) || made.uid() != info.uid() {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    if made.gid() != info.gid() {
        rustix::fs::fchown(next, None, Some(rustix::fs::Gid::from_raw(info.gid())))?;
    }
    let mut names = vec![0; flistxattr_query(old)?];
    if !names.is_empty() {
        let used = flistxattr(old, &mut names[..])?;
        for name in names[..used]
            .split(|c| *c == 0)
            .filter(|name| !name.is_empty())
        {
            let name = OsStr::from_bytes(name);
            let mut value = vec![0; fgetxattr_query(old, name)?];
            let used = fgetxattr(old, name, &mut value[..])?;
            fsetxattr(next, name, &value[..used], XattrFlags::empty())?;
        }
    }
    next.set_permissions(Permissions::from_mode(info.mode() & 0o777))
}

/// The old name is random, bound to the original inode. Only that file
/// may be read again, even if the worktree is later replaced.
fn private_name<'a>(
    place: &'a Place,
    parent: &'a File,
    kept: &'a str,
) -> Option<(&'a File, &'a str, &'a str)> {
    let (where_at, kept) = kept.split_once(':')?;
    let (name, ino) = kept.split_once(':')?;
    Uuid::parse_str(name.strip_prefix(".non-save-")?).ok()?;
    let dir = match where_at {
        "git" => &place.git,
        "beside" => parent,
        _ => return None,
    };
    Some((dir, name, ino))
}

fn exchanged(place: &Place, parent: &File, kept: &str) -> Option<File> {
    let (dir, name, ino) = private_name(place, parent, kept)?;
    let old = File::from(openat(dir, name, READ, Mode::empty()).ok()?);
    let info = old.metadata().ok()?;
    (info.is_file() && info.nlink() == 1 && info.ino().to_string() == ino).then_some(old)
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
    for (id, n, path) in pending {
        if app.live.is_over() || app.in_place().is_err() {
            break;
        }
        let work = Work {
            app,
            id: &id,
            n: &n,
            path: &path,
        };
        // Don't create a save or try to put anything back on disk.
        let _ = work.buffer(None, None);
    }
}

fn late(work: &Work<'_>, place: &Place, parent: &File, buffer: &mut CodeBuffer) {
    let Work { app, path, .. } = *work;
    #[cfg(target_os = "macos")]
    let mut check = app
        .settings
        .window
        .as_ref()
        .is_some_and(|w| w.copy == nonlinear_wire::CopyKind::Everyday);
    for version in &buffer.versions {
        let Some(old) = exchanged(place, parent, &version.kept) else {
            continue;
        };
        let Ok(words) = text(&old, path) else {
            continue;
        };
        let unchanged = hex(&Sha256::digest(words.as_bytes())) == version.before;
        #[cfg(target_os = "macos")]
        if unchanged
            && check
            && app.store.blob_path(&version.before).is_ok()
            && let Some((dir, name, _)) = private_name(place, parent, &version.kept)
        {
            // Ask at most once per look, even if the Mac stopped answering.
            check = false;
            if let Some(last) = finish_copy(Path::new("/usr/sbin/lsof"), dir, name, &old, &words) {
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
                    place: 0,
                    edit: CodeEdit {
                        stamp: place.stamp.clone(),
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
        if !unchanged && words != buffer.text {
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

pub(crate) struct Work<'a> {
    pub app: &'a App,
    pub id: &'a str,
    pub n: &'a str,
    pub path: &'a str,
}

impl Work<'_> {
    pub(crate) fn save(&self, edit: &CodeEdit, ctx: &Ctx) -> Result<CodeBuffer, Refusal> {
        for _ in 0..5 {
            match self.buffer(Some(edit), Some(ctx)) {
                Err(e) if e.status == axum::http::StatusCode::CONFLICT => continue,
                result => return result,
            }
        }
        // On a busy file, show both edits without making a sixth write.
        let answer = self.buffer(Some(edit), None)?;
        if !answer.places.is_empty() {
            Ok(answer)
        } else {
            Err(changed())
        }
    }

    // A stop after the exchange leaves the original inode at the recorded
    // name. A stop before it leaves the new inode there. Never write the
    // worktree during recovery, and never infer a save from equal text alone.
    fn recover(&self, root: &Fenced, place: &Place, parent: &File) -> Result<(), Refusal> {
        let Self { app, id, n, path } = *self;
        for (draft, kept) in app.store.interrupted_code(id, &place.stamp)? {
            if draft.folder != n || draft.path != path || exchanged(place, parent, &kept).is_none()
            {
                continue;
            }
            let ctx = Ctx {
                actor: Actor::Owner,
                session: None,
                request_id: Some(draft.key),
            };
            let save = CodeSave {
                id,
                folder: n,
                root: root.path().to_str().ok_or_else(unavailable)?,
                path,
                stamp: &place.stamp,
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
    ) -> Result<CodeBuffer, Refusal> {
        let Self { app, id, n, path } = *self;
        if !inside(path) || !can_count(Path::new(path)) || holds_passwords(path, &[]) {
            return Err(protected());
        }
        let root = folder(app, id, n)?;
        let here = Folder::at(app, &root)?;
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
        let place = Place::at(&here, path)?;
        let (above, name) = path.rsplit_once('/').unwrap_or(("", path));
        let parent = root.directory(above).map_err(|_| missing())?;
        let old = root.file(path).map_err(|_| missing())?;
        let disk = text(&old, path)?;
        if saving.is_some() {
            self.recover(&root, &place, &parent)?;
        } else if let Ok(_turn) = app.busy.with("code save") {
            self.recover(&root, &place, &parent)?;
        }
        let mut buffer = CodeBuffer {
            text: disk,
            stamp: place.stamp.clone(),
            versions: app.store.code_versions(id, n, path, &place.stamp)?,
            ..CodeBuffer::default()
        };
        let info = old.metadata().map_err(cannot_save)?;
        let why = if place.main {
            Some("This is the main copy. Choose an issue’s worktree to make changes.")
        } else if !place.branch.starts_with("refs/heads/") {
            Some("No branch is checked out. Choose a branch before editing.")
        } else if !writable(&info) {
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
                let hashes = app.store.keep_code(ctx, &buffer.text, &buffer.tail)?;
                let key = Uuid::new_v4();
                let draft = CodeDraft {
                    key,
                    revision: Uuid::new_v4(),
                    folder: n.into(),
                    path: path.into(),
                    place: 0,
                    edit: CodeEdit {
                        stamp: buffer.stamp.clone(),
                        from: buffer.text.clone(),
                        to: buffer.tail.clone(),
                    },
                };
                let in_git = number(&place.git).map_err(cannot_save)?.0 == info.dev();
                let dir = if in_git { &place.git } else { &parent };
                let scratch = format!(".non-save-{key}");
                let kept = format!(
                    "{}:{scratch}:{}",
                    if in_git { "git" } else { "beside" },
                    info.ino()
                );
                app.store
                    .code_draft(ctx, id, key, None, Some(&draft), Some(&kept))?;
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
                next.write_all(buffer.tail.as_bytes())
                    .map_err(cannot_save)?;
                copy_attributes(&old, &next).map_err(cannot_save)?;
                next.sync_all().map_err(cannot_save)?;
                let same = || -> Result<bool, Refusal> {
                    Ok(number(&root.directory(above).map_err(|_| missing())?)
                        .map_err(cannot_save)?
                        == number(&parent).map_err(cannot_save)?)
                };
                let check = root.file(path).map_err(|_| missing())?;
                let latest = check.metadata().map_err(cannot_save)?;
                let staged = File::from(
                    openat(dir, scratch.as_str(), READ, Mode::empty()).map_err(cannot_save)?,
                );
                if !same()?
                    || number(&check).map_err(cannot_save)? != number(&old).map_err(cannot_save)?
                    || (latest.ctime(), latest.ctime_nsec()) != (info.ctime(), info.ctime_nsec())
                    || text(&check, path)? != buffer.text
                    || number(&staged).map_err(cannot_save)?
                        != number(&next).map_err(cannot_save)?
                    || staged.metadata().map_err(cannot_save)?.nlink() != 1
                    || text(&staged, path)? != buffer.tail
                {
                    app.store
                        .code_draft(ctx, id, key, Some(draft.revision), None, None)?;
                    return Err(changed());
                }
                app.store.takes_changes()?;
                place.check()?;
                let swap = || {
                    renameat_with(dir, scratch.as_str(), &parent, name, RenameFlags::EXCHANGE)
                        .map_err(cannot_save)
                };
                swap()?;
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
                    // Only swap back while the name still has exactly our own write.
                    if let Ok(ours) = root.file(path)
                        && number(&ours).ok() == number(&next).ok()
                        && text(&ours, path).is_ok_and(|written| written == buffer.tail)
                    {
                        swap()?;
                        app.store
                            .code_draft(ctx, id, key, Some(draft.revision), None, None)?;
                        return Err(changed());
                    }
                    return Err(Refusal::invalid(
                        "The file changed during the save. Check the file and the recovery draft before trying again.",
                    ));
                }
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
                buffer.versions = app.store.code_versions(id, n, path, &place.stamp)?;
            }
        }
        late(self, &place, &parent, &mut buffer);
        Ok(buffer)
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
        "printf more >> \"$4\"; echo p$PPID",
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
