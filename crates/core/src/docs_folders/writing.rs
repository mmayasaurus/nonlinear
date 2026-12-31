//! For owner edits and explicit agent grants, commit what was on disk and read
//! it back. A stop on either side of the swap leaves the original retrievable.
//! A request with no confirmation is never repeated on the owner's behalf.
use std::fs::File;
use std::io::{self, Read, Seek, Write};
use std::os::unix::fs::MetadataExt;
use std::path::Path;
use std::time::{Duration, Instant};

use nonlinear_wire::{DocsAction, DocsChange, DocsEdit, DocsRecovery, DocsVersion, name_key};
use rusqlite::{OptionalExtension, params};
use rustix::fs::{self, Mode, OFlags, RenameFlags};
use serde_json::{Value, json};

use super::{DocsFolder, inside};
use crate::{
    Actor, CoreError, Ctx, Store, ask_disk, code::holds_passwords, files::edited_text, home,
};

fn changed() -> CoreError {
    CoreError::Invalid(
        "The folder or file changed. Reopen it and compare your draft before saving.".into(),
    )
}
fn uncertain() -> CoreError {
    CoreError::Invalid("The save couldn’t be confirmed. Check the file and Changes by Nonlinear before saving again.".into())
}
fn private() -> CoreError {
    CoreError::Invalid("This file may contain passwords. Edit it outside Nonlinear.".into())
}

impl DocsFolder {
    /// A change of grant, file, folder or contents invalidates an agent's copy.
    pub fn edit_stamp(&self, path: &str, text: &str) -> String {
        use sha2::{Digest, Sha256};
        let mut hash = Sha256::new();
        hash.update(self.id.to_be_bytes());
        hash.update(self.revision.to_be_bytes());
        hash.update(path.as_bytes());
        hash.update([0]);
        hash.update(text.as_bytes());
        format!("edit-{}", nonlinear_wire::hex(&hash.finalize()))
    }
}

impl Store {
    fn owners_folder(&self, ctx: &Ctx, id: i64) -> Result<DocsFolder, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can see saved versions of files in Docs folders.".into(),
            ));
        }
        self.docs_folders(ctx)?
            .into_iter()
            .find(|f| f.id == id)
            .ok_or_else(changed)
    }

    pub fn docs_changes(
        &self,
        ctx: &Ctx,
        id: i64,
        change: Option<i64>,
    ) -> Result<Vec<DocsChange>, CoreError> {
        let folder = self.owners_folder(ctx, id)?;
        let mut found = self.read(|c| {
            let mut query = c.prepare(
                "SELECT d.id,d.path,e.at,d.restored,d.confirmed,
                    CASE WHEN d.id=?2 THEN d.original END,
                    CASE WHEN d.id=?2 THEN d.replacement END, e.after->'action', e.actor
                FROM docs_changes d JOIN events e ON e.id=d.id
                JOIN docs_folders f ON f.id=d.folder_id AND f.trashed_at IS NULL
                WHERE d.folder_id=?1 AND (?2 IS NULL OR d.id=?2) AND f.revision=?3
                AND (f.hidden OR (d.path NOT LIKE '.%' AND d.path NOT LIKE '%/.%')) ORDER BY d.id DESC",
            )?;
            let mut rows = query.query(params![id, change, folder.revision])?;
            let mut found = Vec::new();
            while let Some(r) = rows.next()? {
                found.push(DocsChange {
                    by: crate::views::shown(c, r.get(8)?)?,
                    id: r.get(0)?,
                    path: r.get(1)?,
                    at: r.get(2)?,
                    restored: r.get(3)?,
                    confirmed: r.get(4)?,
                    action: action(r, 7)?,
                    before: r.get(5)?,
                    after: r.get(6)?,
                    outside: None,
                });
            }
            Ok(found)
        })?;
        if let [one] = found.as_mut_slice()
            && one.action == DocsAction::Edit
            && let Some(before) = &one.before
        {
            one.outside = self.old_writer(&folder, one.id, &one.path, before)?;
        }
        Ok(found)
    }

    /// A program can keep writing to the displaced file through its old
    /// handle. Only look for that exact file, outside the database lock,
    /// when the owner opens a file or previews a particular edit.
    fn old_writer(
        &self,
        folder: &DocsFolder,
        change: i64,
        path: &str,
        before: &str,
    ) -> Result<Option<String>, CoreError> {
        if !folder.write || !inside(path) || holds_passwords(path, &[]) {
            return Ok(None);
        }
        let saved = self.read(|c| {
            Ok(c.query_row(
                "SELECT e.after->>'aside', e.after->'source' FROM docs_changes d
                 JOIN events e ON e.id=d.id
                 WHERE d.id=?1 AND d.folder_id=?2 AND d.path=?3 AND d.device=?4 AND d.inode=?5
                   AND e.after->>'aside' IS NOT NULL AND e.after->>'action'='edit'",
                params![
                    change,
                    folder.id,
                    path,
                    folder.identity.0 as i64,
                    folder.identity.1 as i64
                ],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
            )
            .optional()?)
        })?;
        let Some((aside, source)) = saved else {
            return Ok(None);
        };
        let source: Identity = serde_json::from_str(&source)?;
        if !aside.starts_with(".nonlinear-") || aside.contains('/') {
            return Ok(None);
        }
        let (parent, _) = split(path);
        let at = if parent.is_empty() {
            aside
        } else {
            format!("{parent}/{aside}")
        };
        let place = folder.clone();
        let read = ask_disk(Path::new(&folder.path), move || -> io::Result<String> {
            let root = place.open()?;
            let file = root.file(&at)?;
            same(number(&file)? == source)?;
            let then = file.metadata()?.modified()?;
            let text = read_text(&file)?;
            same(file.metadata()?.modified()? == then && number(&root.file(&at)?)? == source)?;
            Ok(text)
        });
        let Some(Ok(text)) = read else {
            return Ok(None);
        };
        if text == before || holds_passwords(path, text.as_bytes()) {
            return Ok(None);
        }
        Ok(Some(text))
    }

    /// Only a fresh owner preview can offer to put lines back. Never send
    /// saved text to an agent or apply a proposed repair to the actual file.
    pub fn docs_recovery(
        &self,
        ctx: &Ctx,
        folder: &DocsFolder,
        path: &str,
        current: &str,
    ) -> Result<Option<DocsRecovery>, CoreError> {
        if !folder.write
            || self.owners_folder(ctx, folder.id)? != *folder
            || !inside(path)
            || (!folder.hidden && path.split('/').any(|p| p.starts_with('.')))
            || holds_passwords(path, current.as_bytes())
        {
            return Ok(None);
        }
        let since = self.now().saturating_sub(600_000);
        let latest = self.read(|c| {
            Ok(c.query_row(
                "SELECT d.id,d.original,d.replacement FROM docs_changes d
                 JOIN events e ON e.id=d.id
                 WHERE d.folder_id=?1 AND d.device=?2 AND d.inode=?3 AND d.path=?4
                   AND d.confirmed AND e.at>=?5 ORDER BY d.id DESC LIMIT 1",
                params![
                    folder.id,
                    folder.identity.0 as i64,
                    folder.identity.1 as i64,
                    path,
                    since
                ],
                |r| Ok((r.get(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)),
            )
            .optional()?)
        })?;
        let Some((change, before, saved)) = latest else {
            return Ok(None);
        };
        let (words, through_old_file) = if saved != current && removed(&before, &saved, current) {
            (saved, false)
        } else if let Some(other) = self.old_writer(folder, change, path, &before)? {
            (other, true)
        } else {
            return Ok(None);
        };
        let draft = edited_text(
            path,
            &before,
            current,
            words.strip_prefix('\u{feff}').unwrap_or(&words),
        )
        .ok()
        .filter(|s| !holds_passwords(path, s.as_bytes()));
        if draft.as_deref() == Some(current) {
            return Ok(None);
        }
        Ok(Some(DocsRecovery {
            change,
            draft,
            through_old_file,
        }))
    }

    fn confirmed_docs_change(&self, id: i64) -> Result<i64, CoreError> {
        let confirmed = self.read(|c| {
            Ok(c.query_row(
                "SELECT confirmed FROM docs_changes WHERE id=?1",
                [id],
                |r| r.get::<_, bool>(0),
            )
            .optional()?)
        })?;
        if confirmed == Some(true) {
            Ok(id)
        } else {
            Err(uncertain())
        }
    }

    pub fn write_docs_text(
        &self,
        ctx: &Ctx,
        id: i64,
        revision: i64,
        edit: &DocsEdit,
        to_trash: impl FnOnce(&Path) -> io::Result<()> + Send + 'static,
    ) -> Result<i64, CoreError> {
        let crew = match ctx.actor {
            Actor::Owner => None,
            Actor::Crew(crew) if matches!(edit, DocsEdit::Text { .. }) => Some(crew),
            _ => return Err(changed()),
        };
        let folder = self
            .docs_folders(ctx)?
            .into_iter()
            .find(|f| f.id == id && (crew.is_none() || f.agent_write))
            .ok_or_else(changed)?;
        let input = (id, revision, edit);
        if self.has_answered(ctx)? {
            let saved = self.write(ctx, "write_docs_text", &input, |_| Err(uncertain()))?;
            return self.confirmed_docs_change(saved);
        }
        if !folder.write || folder.revision != revision {
            return Err(changed());
        }
        let (device, inode) = (folder.identity.0 as i64, folder.identity.1 as i64);
        let restore = if let DocsEdit::Restore { change } | DocsEdit::RestoreOver { change, .. } =
            edit
        {
            Some(self.read(|c| {
                c.query_row(
                    "SELECT d.path,d.original,d.replacement,e.after->'action',
                       (SELECT w.after->'identity' FROM events w
                        WHERE w.id>d.id AND w.kind='docs_folder.written' AND w.after->>'change'=d.id LIMIT 1)
                     FROM docs_changes d JOIN events e ON d.id=e.id
                     WHERE d.id=?1 AND d.folder_id=?2 AND d.device=?3 AND d.inode=?4",
                    params![change, id, device, inode],
                    |r| Ok(Previous {
                        path: r.get(0)?, before: r.get(1)?, after: r.get(2)?,
                        action: action(r, 3)?, identity: r.get(4)?,
                    }),
                ).optional()?.ok_or_else(changed)
            })?)
        } else {
            None
        };
        let (path, action) = match edit {
            DocsEdit::Text { path, .. } => (path, DocsAction::Edit),
            DocsEdit::Create { path } | DocsEdit::Recreate { path, .. } => {
                (path, DocsAction::Create)
            }
            DocsEdit::Rename { path, to, .. } => (path, DocsAction::Rename { to: to.clone() }),
            DocsEdit::Trash { path, .. } => (path, DocsAction::Trash),
            DocsEdit::Restore { .. } => restore.as_ref().ok_or_else(changed)?.reverse(),
            DocsEdit::RestoreOver { current, .. } => {
                let old = restore
                    .as_ref()
                    .filter(|old| old.action == DocsAction::Edit)
                    .ok_or_else(changed)?;
                (
                    &old.path,
                    if current.is_some() {
                        DocsAction::Edit
                    } else {
                        DocsAction::Create
                    },
                )
            }
        };
        validate(&folder, path)?;
        if restore.is_none() {
            let new_name = match &action {
                DocsAction::Create => Some(split(path).1),
                DocsAction::Rename { to } => Some(split(to).1),
                _ => None,
            };
            if let Some(name) = new_name
                && (name.contains([':', '\\'])
                    || name.trim() != name
                    || crate::file_name(name).is_err())
            {
                return Err(CoreError::Invalid(
                    "Choose a file name without slashes, colons or spaces at either end.".into(),
                ));
            }
        }
        if let DocsAction::Rename { to } = &action {
            validate(&folder, to)?;
            if split(path).0 != split(to).0 {
                return Err(CoreError::Invalid(
                    "Choose a name in the same folder.".into(),
                ));
            }
        }
        let (original, identity) = {
            let place = folder.clone();
            let item = path.clone();
            let kind = action.clone();
            ask_disk(Path::new(&folder.path), move || {
                let root = place.open()?;
                if let DocsAction::Rename { to } = &kind {
                    available(&root, to)?;
                }
                if kind == DocsAction::Create {
                    available(&root, &item)?;
                    return Ok((String::new(), None));
                }
                let file = root.file(&item)?;
                Ok::<_, io::Error>((read_text(&file)?, Some(home::number(&file.metadata()?))))
            })
            .ok_or_else(changed)?
            .map_err(|err| match err.kind() {
                io::ErrorKind::AlreadyExists => taken(),
                _ => CoreError::Invalid(
                    "The file or folder couldn’t be opened. Check it in Finder and try again."
                        .into(),
                ),
            })?
        };
        if holds_passwords(path, original.as_bytes()) {
            return Err(private());
        }
        let replacement = match (edit, &restore) {
            (DocsEdit::Text { base, text, .. }, _) if crew.is_some() => {
                if *base != folder.edit_stamp(path, &original) {
                    return Err(CoreError::Invalid(
                        "The file or its permissions changed. Read it again with non folder before editing.".into(),
                    ));
                }
                edited_text(
                    path,
                    &original,
                    &original,
                    text.strip_prefix('\u{feff}').unwrap_or(text),
                )?
            }
            (DocsEdit::Text { base, text, .. }, _) => edited_text(path, base, &original, text)?,
            (DocsEdit::Create { .. }, _) => String::new(),
            (DocsEdit::Recreate { base, text, .. }, _) => edited_text(path, base, base, text)?,
            (DocsEdit::Trash { base, .. }, _) if *base == original => String::new(),
            (DocsEdit::Rename { base, .. }, _) if *base == original => original.clone(),
            (
                DocsEdit::RestoreOver {
                    current,
                    version,
                    change,
                },
                Some(old),
            ) if current.as_deref() == identity.map(|_| original.as_str()) => match version {
                DocsVersion::After => old.after.clone(),
                DocsVersion::Before => old.before.clone(),
                DocsVersion::Outside(seen) => self
                    .old_writer(&folder, *change, path, &old.before)?
                    .filter(|text| text == seen)
                    .ok_or_else(changed)?,
            },
            (DocsEdit::Restore { .. }, Some(old))
                if old.after == original && old.matches(identity) =>
            {
                old.before.clone()
            }
            _ => {
                return Err(CoreError::Invalid(
                    "The file changed again. Check both versions before trying again.".into(),
                ));
            }
        };
        if holds_passwords(path, replacement.as_bytes()) {
            return Err(private());
        }
        if action == DocsAction::Edit && replacement == original {
            return Ok(0);
        }
        // Check current project membership inside the same transaction as
        // the recovery copy, then again before handing anything to the disk.
        let allowed = |c: &rusqlite::Connection| -> Result<bool, CoreError> {
            Ok(c.query_row(
                &format!(
                    "SELECT EXISTS(SELECT 1 FROM docs_folders
                 WHERE id=?1 AND revision=?3 AND write_allowed AND trashed_at IS NULL
                   AND (?2 IS NULL OR agents=2)
                   AND (project_id IS NULL OR project_id IN ({})))",
                    super::allowed_projects()
                ),
                params![id, crew, revision],
                |r| r.get(0),
            )?)
        };
        let staged = crate::new_key(".nonlinear-")?;
        let mut first = false;
        let number = self.write(ctx, "write_docs_text", &input, |tx| {
            if !allowed(tx.conn)? {
                return Err(changed());
            }
            let mut about = json!({"docs_folder":id,"action":action});
            if action == DocsAction::Edit {
                about["aside"] = json!(staged);
                about["source"] = json!(identity);
            }
            tx.event("docs_folder.kept", None, Value::Null, about)?;
            let n = tx.conn.last_insert_rowid();
            tx.conn.execute(
                "INSERT INTO docs_changes(id,folder_id,device,inode,path,original,replacement,restored)
                 VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
                params![n, id, device, inode, path, original, replacement, restore.is_some()],
            )?;
            first = true;
            Ok(n)
        })?;
        if !first {
            return self.confirmed_docs_change(number);
        }
        // Recheck the grant as well as both copies after the commit.
        let kept: bool = self.read(|c| {
            Ok(allowed(c)?
                && c.query_row(
                    "SELECT EXISTS(SELECT 1 FROM docs_changes
                 WHERE id=?1 AND original=?2 AND replacement=?3)",
                    params![number, original, replacement],
                    |r| r.get(0),
                )?)
        })?;
        if !kept {
            return Err(changed());
        }
        let change = Change {
            path: path.clone(),
            action,
            original,
            replacement,
            identity,
            staged,
            started: Instant::now(),
        };
        let root = folder.path.clone();
        let identity = ask_disk(Path::new(&root), move || change.apply(&folder, to_trash))
            .ok_or_else(uncertain)?
            .map_err(|err| {
                if err.kind() == io::ErrorKind::AlreadyExists {
                    taken()
                } else {
                    uncertain()
                }
            })?;
        // The original request already has a reply. Confirmation is its own event.
        let finish = Ctx {
            request_id: None,
            ..ctx.clone()
        };
        self.write(&finish, "finish_docs_text", &number, |tx| {
            if tx
                .conn
                .execute("UPDATE docs_changes SET confirmed=1 WHERE id=?1", [number])?
                != 1
            {
                return Err(uncertain());
            }
            tx.event(
                "docs_folder.written",
                None,
                Value::Null,
                json!({"docs_folder":id,"change":number,"identity":identity}),
            )?;
            Ok(number)
        })
    }
}

// Count occurrences so moving text does not cause an alarm, but losing
// the second copy of a line can. Blank lines alone do not need a warning.
fn removed(before: &str, saved: &str, current: &str) -> bool {
    let mut count = std::collections::HashMap::new();
    for (i, text) in [before, saved, current].into_iter().enumerate() {
        for line in text
            .trim_start_matches('\u{feff}')
            .lines()
            .filter(|s| !s.trim().is_empty())
        {
            count.entry(line).or_insert([0usize; 3])[i] += 1;
        }
    }
    count
        .values()
        .any(|[old, ours, now]| ours > old && ours > now)
}

fn read_text(mut file: &File) -> io::Result<String> {
    file.rewind()?;
    let mut text = String::new();
    file.read_to_string(&mut text)?;
    if text.contains('\0') {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(text)
}

fn metadata(from: &File, to: &File) -> io::Result<()> {
    let info = from.metadata()?;
    let new = to.metadata()?;
    if info.uid() != new.uid() || info.gid() != new.gid() || info.mode() & 0o6000 != 0 {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    let mut names = vec![0; fs::flistxattr_query(from)?];
    let len = fs::flistxattr(from, names.as_mut_slice())?;
    for name in names[..len].split(|b| *b == 0).filter(|s| !s.is_empty()) {
        let mut bytes = vec![0; fs::fgetxattr_query(from, name)?];
        let len = fs::fgetxattr(from, name, bytes.as_mut_slice())?;
        fs::fsetxattr(to, name, &bytes[..len], fs::XattrFlags::empty())?;
    }
    #[cfg(target_os = "macos")]
    {
        use std::os::macos::fs::FileTimesExt;
        to.set_times(std::fs::FileTimes::new().set_created(info.created()?))?;
    }
    to.set_permissions(info.permissions())
}

type Identity = (u64, u64);

fn taken() -> CoreError {
    CoreError::Invalid("That name is already in use. Choose another name.".into())
}

fn action(row: &rusqlite::Row<'_>, index: usize) -> rusqlite::Result<DocsAction> {
    serde_json::from_str(&row.get::<_, String>(index)?).map_err(|e| {
        rusqlite::Error::FromSqlConversionFailure(index, rusqlite::types::Type::Text, Box::new(e))
    })
}

fn split(path: &str) -> (&str, &str) {
    path.rsplit_once('/').unwrap_or(("", path))
}

fn validate(folder: &DocsFolder, path: &str) -> Result<(), CoreError> {
    if !inside(path) || (!folder.hidden && path.split('/').any(|p| p.starts_with('.'))) {
        return Err(changed());
    }
    if holds_passwords(path, &[]) {
        return Err(private());
    }
    Ok(())
}

// Also check the names on a case-sensitive disk. The operation itself
// always uses NOREPLACE, including when a name looked unused a moment ago.
fn available(root: &crate::code::Fenced, path: &str) -> io::Result<()> {
    let (parent, name) = split(path);
    let wanted = name_key(name);
    let dir = root.directory(parent)?;
    for entry in fs::Dir::read_from(&dir)? {
        if entry?
            .file_name()
            .to_str()
            .is_ok_and(|other| name_key(other) == wanted)
        {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
    }
    Ok(())
}

struct Previous {
    path: String,
    before: String,
    after: String,
    action: DocsAction,
    identity: Option<String>,
}

impl Previous {
    fn reverse(&self) -> (&String, DocsAction) {
        match &self.action {
            DocsAction::Rename { to } => (
                to,
                DocsAction::Rename {
                    to: self.path.clone(),
                },
            ),
            DocsAction::Trash => (&self.path, DocsAction::Create),
            DocsAction::Create => (&self.path, DocsAction::Trash),
            DocsAction::Edit => (&self.path, DocsAction::Edit),
        }
    }

    fn matches(&self, identity: Option<Identity>) -> bool {
        // Never remove or rename an unrelated file that took the same name,
        // even if it too is empty. An unconfirmed change has no such proof.
        match self.action {
            DocsAction::Create | DocsAction::Rename { .. } => {
                identity.is_some()
                    && self
                        .identity
                        .as_ref()
                        .and_then(|s| serde_json::from_str::<Identity>(s).ok())
                        == identity
            }
            _ => true,
        }
    }
}

struct Change {
    path: String,
    action: DocsAction,
    original: String,
    replacement: String,
    identity: Option<Identity>,
    staged: String,
    started: Instant,
}

fn same(ok: bool) -> io::Result<()> {
    if ok {
        Ok(())
    } else {
        Err(io::ErrorKind::InvalidData.into())
    }
}

fn number(file: &File) -> io::Result<Identity> {
    Ok(home::number(&file.metadata()?))
}

fn sibling(dir: &File, name: &str) -> io::Result<Identity> {
    let file = File::from(fs::openat(
        dir,
        name,
        OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC,
        Mode::empty(),
    )?);
    let info = file.metadata()?;
    same(info.is_file() && info.nlink() == 1)?;
    Ok(home::number(&info))
}

impl Change {
    fn apply(
        self,
        folder: &DocsFolder,
        to_trash: impl FnOnce(&Path) -> io::Result<()>,
    ) -> io::Result<Option<Identity>> {
        let root = folder.open()?;
        let (parent, name) = split(&self.path);
        let dir = root.directory(parent)?;
        let check = || {
            same(
                number(&dir)? == number(&root.directory(parent)?)?
                    && self.started.elapsed() < Duration::from_secs(3),
            )
        };
        let old = if let Some(was) = self.identity {
            let old = root.file(&self.path)?;
            let writable = File::from(fs::openat(
                &dir,
                name,
                OFlags::WRONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC,
                Mode::empty(),
            )?);
            // Hold the lock through the exchange. Other programs need not
            // take it, so both identity and contents must still be checked.
            writable.try_lock().map_err(io::Error::from)?;
            let current = || {
                same(was == number(&root.file(&self.path)?)? && read_text(&old)? == self.original)
            };
            same(was == number(&old)? && was == number(&writable)?)?;
            current()?;
            match &self.action {
                DocsAction::Rename { to } => {
                    available(&root, to)?;
                    current()?;
                    check()?;
                    fs::renameat_with(&dir, name, &dir, split(to).1, RenameFlags::NOREPLACE)?;
                    dir.sync_all()?;
                    same(was == number(&root.file(to)?)? && read_text(&old)? == self.original)?;
                    return Ok(Some(was));
                }
                DocsAction::Trash => {
                    // Keep the original name in Finder. Hand the Mac only a
                    // file moved through our directory handle into a fresh
                    // private folder, never a path supplied by the window.
                    fs::mkdirat(&dir, self.staged.as_str(), Mode::RWXU)?;
                    let room = File::from(fs::openat(
                        &dir,
                        self.staged.as_str(),
                        OFlags::DIRECTORY | OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::CLOEXEC,
                        Mode::empty(),
                    )?);
                    current()?;
                    check()?;
                    fs::renameat_with(&dir, name, &room, name, RenameFlags::NOREPLACE)?;
                    let moved = || -> io::Result<()> {
                        room.sync_all()?;
                        dir.sync_all()?;
                        let place = root.path().join(parent).join(&self.staged);
                        let info = place.symlink_metadata()?;
                        same(
                            info.is_dir()
                                && home::number(&info) == number(&room)?
                                && sibling(&room, name)? == was
                                && read_text(&old)? == self.original,
                        )?;
                        check()?;
                        to_trash(&place.join(name))
                    };
                    if let Err(reason) = moved() {
                        // The original is either back, still in the staging
                        // folder, or already in Trash. Never replace a new file.
                        if sibling(&room, name).is_ok_and(|id| id == was) {
                            fs::renameat_with(&room, name, &dir, name, RenameFlags::NOREPLACE)?;
                            dir.sync_all()?;
                        }
                        return Err(reason);
                    }
                    return Ok(None);
                }
                DocsAction::Edit => Some((old, writable, was)),
                DocsAction::Create => return Err(io::ErrorKind::InvalidData.into()),
            }
        } else {
            same(self.action == DocsAction::Create)?;
            None
        };
        let staged = self.staged.as_str();
        let mut next = File::from(fs::openat(
            &dir,
            staged,
            OFlags::CREATE | OFlags::EXCL | OFlags::RDWR | OFlags::NOFOLLOW | OFlags::CLOEXEC,
            Mode::RUSR | Mode::WUSR,
        )?);
        next.write_all(self.replacement.as_bytes())?;
        if let Some((file, _, _)) = &old {
            metadata(file, &next)?;
        }
        next.sync_all()?;
        let now = number(&next)?;
        same(read_text(&next)? == self.replacement && now == sibling(&dir, staged)?)?;
        if let Some((file, _, was)) = &old {
            same(read_text(file)? == self.original && *was == number(&root.file(&self.path)?)?)?;
            check()?;
            // Retain the displaced inode. A program may still be writing
            // through an open descriptor when the exchange finishes.
            fs::renameat_with(&dir, staged, &dir, name, RenameFlags::EXCHANGE)?;
            same(*was == sibling(&dir, staged)? && read_text(file)? == self.original)?;
        } else {
            available(&root, &self.path)?;
            check()?;
            fs::renameat_with(&dir, staged, &dir, name, RenameFlags::NOREPLACE)?;
        }
        dir.sync_all()?;
        same(now == number(&root.file(&self.path)?)? && read_text(&next)? == self.replacement)?;
        Ok(Some(now))
    }
}
