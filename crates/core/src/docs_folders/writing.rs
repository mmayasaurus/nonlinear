//! For owner edits and explicit agent grants, commit what was on disk and read
//! it back. A stop on either side of the swap leaves the original retrievable.
//! A request with no confirmation is never repeated on the owner's behalf.
use std::fs::File;
use std::io::{self, Read, Seek, Write};
use std::os::unix::fs::MetadataExt;
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use nonlinear_wire::{DocsAction, DocsChange, DocsEdit, DocsRecovery, DocsVersion, name_key};
use rusqlite::{OptionalExtension, params};
use rustix::fs::{self, AtFlags, Mode, OFlags, RenameFlags};
use serde_json::{Value, json};

use super::{DocsFolder, NoteEdit, inside};
use crate::{
    Actor, CoreError, Ctx, Store, ask_disk, code::holds_passwords, files::folder_text, home,
};

pub(crate) struct Grant {
    id: i64,
    revision: i64,
    crew: Option<i64>,
}

impl Grant {
    pub(crate) fn allowed(&self, c: &rusqlite::Connection) -> Result<bool, CoreError> {
        let Self { id, revision, crew } = self;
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
    }
}

fn too_large() -> CoreError {
    CoreError::Invalid(
        "Docs can edit files up to 1 MB. Open this larger file in another app.".into(),
    )
}

fn agent_document(path: &str, text: &str) -> bool {
    matches!(
        Path::new(path)
            .extension()
            .and_then(|s| s.to_str())
            .map(str::to_ascii_lowercase)
            .as_deref(),
        Some("md" | "markdown" | "txt" | "text" | "csv" | "tsv" | "log")
    ) && !text.trim_start_matches('\u{feff}').starts_with("#!")
}

fn only_documents() -> CoreError {
    CoreError::Forbidden(
        "Agents can edit only non-executable documents. Ask the owner to edit this file in Docs."
            .into(),
    )
}

fn changed() -> CoreError {
    CoreError::Invalid(
        "The file or folder changed. Reopen the file and compare it with your draft before saving."
            .into(),
    )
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

    /// Credit a writer only for the same file and the exact bytes of the last confirmed change.
    pub fn note_edit(
        &self,
        ctx: &Ctx,
        folder: &DocsFolder,
        path: &str,
        text: &str,
        identity: Identity,
    ) -> Result<NoteEdit, CoreError> {
        if self.owners_folder(ctx, folder.id)? != *folder
            || !inside(path)
            || (!folder.hidden && path.split('/').any(|p| p.starts_with('.')))
            || holds_passwords(path, text.as_bytes())
        {
            return Ok(NoteEdit::Outside);
        }
        self.read(|c| {
            let latest = c.query_row(
                "SELECT e.at,e.actor,d.id,d.replacement=?5 AND coalesce(e.after->>'$.action.rename.to',d.path)=?4,e.after->>'action',
                   (SELECT w.after->'identity' FROM events w
                    WHERE w.id>d.id AND w.kind='docs_folder.written' AND w.after->>'change'=d.id LIMIT 1)
                 FROM docs_changes d JOIN events e ON e.id=d.id
                 WHERE d.folder_id=?1 AND d.device=?2 AND d.inode=?3 AND d.confirmed
                   AND (d.path=?4 OR e.after->>'$.action.rename.to'=?4)
                 ORDER BY d.id DESC LIMIT 1",
                params![folder.id, folder.identity.0 as i64, folder.identity.1 as i64, path, text],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get::<_, bool>(3)?, r.get::<_, String>(4)?, r.get::<_, Option<String>>(5)?)),
            ).optional()?;
            if let Some((at, actor, change, true, action, saved)) = latest
                && action != "trash"
            {
                if saved.as_deref().and_then(|s| serde_json::from_str::<Identity>(s).ok()) != Some(identity) {
                    return Ok(NoteEdit::Unknown);
                }
                return Ok(NoteEdit::Written { at, writer: crate::views::shown(c, actor)?, change });
            }
            Ok(NoteEdit::Outside)
        })
    }

    pub fn docs_changes(
        &self,
        ctx: &Ctx,
        id: i64,
        change: Option<i64>,
    ) -> Result<Vec<DocsChange>, CoreError> {
        Ok(self.docs_changes_part(ctx, id, change, None, None)?.1)
    }

    pub fn docs_changes_part(
        &self,
        ctx: &Ctx,
        id: i64,
        change: Option<i64>,
        before: Option<i64>,
        limit: Option<u32>,
    ) -> Result<(i64, Vec<DocsChange>), CoreError> {
        let folder = self.owners_folder(ctx, id)?;
        let (total, mut found) = self.read(|c| {
            let total = c.query_row(
                "SELECT count(*) FROM docs_changes d JOIN docs_folders f ON f.id=d.folder_id
                 WHERE d.folder_id=?1 AND f.revision=?2 AND f.trashed_at IS NULL
                   AND (f.hidden OR (d.path NOT LIKE '.%' AND d.path NOT LIKE '%/.%'))",
                params![id, folder.revision],
                |r| r.get(0),
            )?;
            let mut query = c.prepare(
                "SELECT d.id,d.path,e.at,d.restored,d.confirmed,
                    CASE WHEN d.id=?2 THEN d.original END,
                    CASE WHEN d.id=?2 THEN d.replacement END, e.after->'action', e.actor
                FROM docs_changes d JOIN events e ON e.id=d.id
                JOIN docs_folders f ON f.id=d.folder_id AND f.trashed_at IS NULL
                WHERE d.folder_id=?1 AND (?2 IS NULL OR d.id=?2) AND f.revision=?3
                AND (f.hidden OR (d.path NOT LIKE '.%' AND d.path NOT LIKE '%/.%'))
                AND (?4 IS NULL OR d.id<?4) ORDER BY d.id DESC LIMIT coalesce(?5,-1)",
            )?;
            let mut rows = query.query(params![id, change, folder.revision, before, limit])?;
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
                    oversized_copy: None,
                });
            }
            Ok((total, found))
        })?;
        if let [one] = found.as_mut_slice()
            && one.action == DocsAction::Edit
            && let Some(before) = &one.before
        {
            match self.old_writer(&folder, one.id, &one.path, before)? {
                Some(CopyState::Preview(text)) => one.outside = Some(text),
                Some(CopyState::Oversized(name)) => one.oversized_copy = Some(name),
                _ => (),
            }
        }
        Ok((total, found))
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
    ) -> Result<Option<CopyState>, CoreError> {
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
        let Some(copy) = Displaced::saved(path, aside, &source) else {
            return Ok(None);
        };
        let place = folder.clone();
        let read = ask_disk(Path::new(&folder.path), move || {
            copy.look(&place, None, &|_| false)
        });
        Ok(match read {
            Some(Ok(CopyState::Preview(text)))
                if text == before || holds_passwords(path, text.as_bytes()) =>
            {
                None
            }
            Some(Ok(copy)) => Some(copy),
            _ => None,
        })
    }

    /// Each round checks up to eight eligible copies, skipping those already recorded.
    pub fn clear_docs_copies(
        &self,
        before: Option<i64>,
        unused: impl Fn(&Path) -> bool + Send + Clone + 'static,
    ) -> Result<Option<i64>, CoreError> {
        const BATCH: usize = 8;
        let check = self.before_pause();
        let until = self.now().saturating_sub(3_600_000);
        // Count the hour from confirmation, even if the exchange was slow.
        let copies = self.read(|c| {
            let mut q = c.prepare(
                "SELECT d.id,d.folder_id,d.path,e.after->>'aside',e.after->'source'
                 FROM docs_changes d JOIN events e ON e.id=d.id
                 JOIN docs_folders f ON f.id=d.folder_id
                 WHERE d.id<?1 AND d.confirmed AND f.write_allowed AND f.trashed_at IS NULL
                   AND d.device=f.device AND d.inode=f.inode
                   AND NOT EXISTS(SELECT 1 FROM settings WHERE key='docs.copy.'||d.id)
                   AND e.kind='docs_folder.kept' AND e.after->>'action'='edit'
                   AND e.after->>'aside' IS NOT NULL AND e.at<=?2
                   AND (SELECT w.at FROM events w WHERE w.id>d.id AND w.kind='docs_folder.written'
                       AND w.after->>'change'=d.id ORDER BY w.id LIMIT 1)<=?2
                 ORDER BY d.id DESC LIMIT ?3",
            )?;
            let rows = q.query_map(
                params![before.unwrap_or(i64::MAX), until, BATCH as i64],
                |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, i64>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, String>(3)?,
                        r.get::<_, String>(4)?,
                    ))
                },
            )?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })?;
        let mut done = Vec::new();
        let mut next = None;
        let mut folders = None;
        let started = Instant::now();
        for (index, (id, folder_id, path, aside, source)) in copies.iter().enumerate() {
            check()?;
            // Leave the rest of the round to other housekeeping after a slow read.
            if index > 0 && started.elapsed() >= Duration::from_millis(200) {
                next = Some(copies[index - 1].0);
                break;
            }
            let Some(copy) = Displaced::saved(path, aside.clone(), source) else {
                continue;
            };
            let all = match &folders {
                Some(all) => all,
                None => folders.insert(self.docs_folders(&Ctx {
                    actor: Actor::Owner,
                    session: None,
                    request_id: None,
                })?),
            };
            let Some(folder) = all.iter().find(|f| f.id == *folder_id) else {
                continue;
            };
            if !folder.write || validate(folder, path).is_err() {
                continue;
            }
            // Recheck access just before opening each file and hold only one original at a time.
            let original = self.read(|c| {
                Ok(c.query_row(
                    "SELECT d.original FROM docs_changes d JOIN docs_folders f ON f.id=d.folder_id
                     WHERE d.id=?1 AND f.id=?2 AND f.revision=?3 AND f.trashed_at IS NULL AND f.write_allowed
                       AND d.device=f.device AND d.inode=f.inode",
                    params![id, folder.id, folder.revision], |r| r.get::<_, String>(0),
                ).optional()?)
            })?;
            let Some(original) = original else { continue };
            check()?;
            let place = folder.clone();
            let unused = unused.clone();
            let grant = self.hold_docs_grant(Grant {
                id: folder.id,
                revision: folder.revision,
                crew: None,
            })?;
            match ask_disk(Path::new(&folder.path), move || {
                let _grant = grant;
                copy.look(&place, Some(&original), &unused)
            }) {
                Some(Ok(CopyState::Finished(state))) => done.push((*id, state)),
                // Keep moving past a busy disk. Try it again next time around.
                None => {
                    next = Some(*id);
                    break;
                }
                _ => (),
            }
        }
        if !done.is_empty() {
            self.without_history(|tx| {
                check()?;
                for (id, state) in done {
                    tx.conn.execute(
                        "INSERT OR IGNORE INTO settings(key,value)
                         SELECT 'docs.copy.'||id,?2 FROM docs_changes WHERE id=?1",
                        params![id, state],
                    )?;
                }
                Ok(())
            })?;
        }
        Ok(next.or_else(|| {
            copies
                .last()
                .map(|row| row.0)
                .filter(|_| copies.len() == BATCH)
        }))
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
        } else if let Some(CopyState::Preview(other)) =
            self.old_writer(folder, change, path, &before)?
        {
            (other, true)
        } else {
            return Ok(None);
        };
        let draft = folder_text(path, &before, current, &words)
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
            Err(CoreError::DocsUncertain)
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
        self.write_docs_text_if(ctx, id, revision, edit, |_, _| true, to_trash)?
            .ok_or_else(changed)
    }

    /// Only the validated destination can be approved, including for a restore.
    /// Return None before recording or changing anything if the Mac needs to ask.
    pub fn write_docs_text_if(
        &self,
        ctx: &Ctx,
        id: i64,
        revision: i64,
        edit: &DocsEdit,
        allow: impl FnOnce(&Path, (u64, u64)) -> bool,
        to_trash: impl FnOnce(&Path) -> io::Result<()> + Send + 'static,
    ) -> Result<Option<i64>, CoreError> {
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
        if let DocsEdit::Text { base, text, .. } | DocsEdit::Recreate { base, text, .. } = edit
            && base.len().max(text.len()) as u64 > super::TEXT
        {
            return Err(too_large());
        }
        let input = (id, revision, edit);
        if self.has_answered(ctx)? {
            let saved = self.write(ctx, "write_docs_text", &input, |_| {
                Err(CoreError::DocsUncertain)
            })?;
            return self.confirmed_docs_change(saved).map(Some);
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
                    "Choose a filename without slashes, backslashes or colons. Don’t start or end it with a space, or use “.” or “..” as the name.".into(),
                ));
            }
        }
        if let DocsAction::Rename { to } = &action {
            validate(&folder, to)?;
            if split(path).0 != split(to).0 {
                return Err(CoreError::Invalid(
                    "Rename the file without moving it to another folder.".into(),
                ));
            }
        }
        let (original, identity, parent) = {
            let place = folder.clone();
            let item = path.clone();
            let kind = action.clone();
            ask_disk(Path::new(&folder.path), move || {
                let opening = |err: io::Error| match err.kind() {
                    io::ErrorKind::AlreadyExists => taken(),
                    io::ErrorKind::InvalidData => changed(),
                    _ => CoreError::Invalid(
                        "The file or folder couldn’t be opened. Check it in Finder and try again."
                            .into(),
                    ),
                };
                let root = place.open().map_err(opening)?;
                let parent =
                    number(&root.directory(split(&item).0).map_err(opening)?).map_err(opening)?;
                if let DocsAction::Rename { to } = &kind {
                    available(&root, to).map_err(opening)?;
                }
                if kind == DocsAction::Create {
                    available(&root, &item).map_err(opening)?;
                    return Ok::<_, CoreError>((String::new(), None, parent));
                }
                let file = root.file(&item).map_err(opening)?;
                let text = read_text(&file).map_err(|err| {
                    if err.kind() == io::ErrorKind::FileTooLarge {
                        too_large()
                    } else if err.kind() == io::ErrorKind::InvalidData {
                        CoreError::Invalid(
                            "This file isn’t plain UTF-8 text. Edit it in another app.".into(),
                        )
                    } else {
                        opening(err)
                    }
                })?;
                let info = file.metadata().map_err(opening)?;
                if crew.is_some() && (!agent_document(&item, &text) || info.mode() & 0o111 != 0) {
                    return Err(only_documents());
                }
                Ok((text, Some(home::number(&info)), parent))
            })
            .ok_or_else(changed)??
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
                folder_text(path, &original, &original, text)?
            }
            (DocsEdit::Text { base, text, .. }, _) => folder_text(path, base, &original, text)?,
            (DocsEdit::Create { .. }, _) => String::new(),
            (DocsEdit::Recreate { base, text, .. }, _) => folder_text(path, base, base, text)?,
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
                DocsVersion::Outside(seen) => {
                    match self.old_writer(&folder, *change, path, &old.before)? {
                        Some(CopyState::Preview(text)) if &text == seen => text,
                        Some(CopyState::Oversized(_)) => return Err(too_large()),
                        _ => return Err(changed()),
                    }
                }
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
        if replacement.len() as u64 > super::TEXT {
            return Err(too_large());
        }
        if crew.is_some() && !agent_document(path, &replacement) {
            return Err(only_documents());
        }
        if holds_passwords(path, replacement.as_bytes()) {
            return Err(private());
        }
        if action == DocsAction::Edit && replacement == original {
            return Ok(Some(0));
        }
        let destination = match &action {
            DocsAction::Rename { to } => to,
            _ => path,
        };
        if action != DocsAction::Trash && !allow(&Path::new(&folder.path).join(destination), parent)
        {
            return Ok(None);
        }
        // Check current project membership inside the same transaction as
        // the recovery copy, then again before handing anything to the disk.
        let grant = Grant { id, revision, crew };
        let staged = crate::new_key(".nonlinear-")?;
        let mut first = false;
        let number = self.write(ctx, "write_docs_text", &input, |tx| {
            if !grant.allowed(tx.conn)? {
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
            return self.confirmed_docs_change(number).map(Some);
        }
        // Recheck the grant as well as both copies after the commit.
        let grant = self.hold_docs_grant(grant)?;
        let kept: bool = self.read(|c| {
            Ok(c.query_row(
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
            parent,
            staged,
            #[cfg(feature = "testing")]
            before_exchange: self
                .before_docs_exchange
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner)
                .take(),
            started: Instant::now(),
        };
        let place = folder.clone();
        // Either the worker starts the rename or the caller cancels it. A
        // timeout before that point must never be followed by a late change.
        let claimed = Arc::new(AtomicBool::new(false));
        let worker = Arc::clone(&claimed);
        let identity = ask_disk(Path::new(&folder.path), move || {
            let _grant = grant;
            change.apply(&place, crew.is_some(), &worker, to_trash)
        })
        .unwrap_or_else(|| Err(io::ErrorKind::TimedOut.into()))
        .map_err(|err| {
            if claimed.swap(true, Ordering::SeqCst) {
                return CoreError::DocsUncertain;
            }
            match err.kind() {
                io::ErrorKind::AlreadyExists => taken(),
                io::ErrorKind::InvalidData => changed(),
                io::ErrorKind::WouldBlock => {
                    CoreError::Invalid("The file is busy. Try again when it’s free.".into())
                }
                _ => CoreError::Invalid(
                    "Nonlinear didn’t change the file. Check the folder in Finder and try again."
                        .into(),
                ),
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
                return Err(CoreError::DocsUncertain);
            }
            tx.event(
                "docs_folder.written",
                None,
                Value::Null,
                json!({"docs_folder":id,"change":number,"identity":identity}),
            )?;
            Ok(number)
        })
        .map_err(|_| CoreError::DocsUncertain)?;
        Ok(Some(number))
    }
}

enum CopyState {
    Preview(String),
    Oversized(String),
    Finished(&'static str),
}

struct Displaced {
    path: String,
    source: Identity,
}

impl Displaced {
    fn saved(path: &str, aside: String, source: &str) -> Option<Self> {
        let suffix = aside.strip_prefix(".nonlinear-")?;
        if suffix.len() != 43
            || !suffix
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
        {
            return None;
        }
        let (parent, _) = split(path);
        Some(Self {
            path: if parent.is_empty() {
                aside
            } else {
                format!("{parent}/{aside}")
            },
            source: serde_json::from_str(source).ok()?,
        })
    }

    fn look(
        &self,
        folder: &DocsFolder,
        clear_if: Option<&str>,
        unused: &dyn Fn(&Path) -> bool,
    ) -> io::Result<CopyState> {
        let started = Instant::now();
        let root = folder.open()?;
        let (parent, name) = split(&self.path);
        let dir = root.directory(parent)?;
        if clear_if.is_some() {
            match named(&dir, name) {
                Err(error) if error.kind() == io::ErrorKind::NotFound => {
                    return Ok(CopyState::Finished("gone"));
                }
                Ok(id) if id != self.source => return Ok(CopyState::Finished("replaced")),
                _ => (),
            }
        }
        let file = root.file(&self.path)?;
        same(number(&file)? == self.source)?;
        if clear_if.is_some() {
            file.try_lock().map_err(io::Error::from)?;
        }
        let then = file.metadata()?.modified()?;
        let text = match read_text(&file) {
            Err(error)
                if clear_if.is_some()
                    && matches!(
                        error.kind(),
                        io::ErrorKind::InvalidData | io::ErrorKind::FileTooLarge
                    ) =>
            {
                return Ok(CopyState::Finished("changed"));
            }
            Err(error) if error.kind() == io::ErrorKind::FileTooLarge => {
                return Ok(CopyState::Oversized(name.to_string()));
            }
            result => result?,
        };
        same(
            file.metadata()?.modified()? == then && number(&root.file(&self.path)?)? == self.source,
        )?;
        if clear_if == Some(&text) {
            // Advisory locks alone do not protect an editor's open descriptor.
            if !unused(&root.path().join(&self.path)) {
                return Err(io::ErrorKind::WouldBlock.into());
            }
            same(
                read_text(&file)? == text
                    && number(&dir)? == number(&root.directory(parent)?)?
                    && sibling(&dir, name)? == self.source
                    && file.metadata()?.modified()? == then
                    && started.elapsed() < Duration::from_secs(3),
            )?;
            fs::unlinkat(&dir, name, AtFlags::empty())?;
            return Ok(CopyState::Finished("cleared"));
        }
        if clear_if.is_some() {
            return Ok(CopyState::Finished("changed"));
        }
        Ok(CopyState::Preview(text))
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
    let mut bytes = Vec::new();
    file.take(super::TEXT + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > super::TEXT {
        return Err(io::ErrorKind::FileTooLarge.into());
    }
    let text = String::from_utf8(bytes).map_err(|_| io::ErrorKind::InvalidData)?;
    if text.contains('\0') {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(text)
}

fn metadata(from: &File, to: &File) -> io::Result<()> {
    let info = from.metadata()?;
    let new = to.metadata()?;
    if info.uid() != new.uid()
        || info.gid() != new.gid()
        || !crate::file_attributes::writable(&info)
    {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    crate::file_attributes::copy_attributes(from, to, true)?;
    #[cfg(target_os = "macos")]
    {
        use std::os::macos::fs::FileTimesExt;
        if let Err(err) = info
            .created()
            .and_then(|time| to.set_times(std::fs::FileTimes::new().set_created(time)))
            && err.kind() != io::ErrorKind::Unsupported
        {
            return Err(err);
        }
    }
    to.set_permissions(info.permissions())
}

type Identity = (u64, u64);

fn taken() -> CoreError {
    CoreError::Invalid("That name is already in use. Choose another.".into())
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
    parent: Identity,
    staged: String,
    #[cfg(feature = "testing")]
    before_exchange: Option<crate::store::BeforeDocsExchange>,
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

/// Only unlink the entry we made, even on an early return. A nonempty
/// Trash directory may contain the only copy of the original.
struct Staged<'a> {
    dir: &'a File,
    name: &'a str,
    entry: Option<StagedEntry<'a>>,
}

enum StagedEntry<'a> {
    Directory(Identity),
    File(&'a File),
}

fn named(dir: &File, name: &str) -> io::Result<Identity> {
    let info = fs::statat(dir, name, AtFlags::SYMLINK_NOFOLLOW)?;
    #[cfg(target_os = "macos")]
    let device = info.st_dev as u64;
    #[cfg(not(target_os = "macos"))]
    let device = info.st_dev;
    Ok((device, info.st_ino))
}

impl Drop for Staged<'_> {
    fn drop(&mut self) {
        let (id, flags) = match self.entry {
            Some(StagedEntry::Directory(id)) => (id, AtFlags::REMOVEDIR),
            Some(StagedEntry::File(file)) => {
                // An empty file can get a new number when its first bytes arrive.
                let Ok(id) = number(file) else { return };
                (id, AtFlags::empty())
            }
            None => return,
        };
        if named(self.dir, self.name).ok() == Some(id) {
            let _ = fs::unlinkat(self.dir, self.name, flags);
        }
    }
}

// Closing our handle alone need not release the lock. A program starting
// at the same time can hold a duplicate until exec, even with CLOEXEC.
struct Locked(File);

impl Drop for Locked {
    fn drop(&mut self) {
        let _ = self.0.unlock();
    }
}

impl Change {
    fn apply(
        self,
        folder: &DocsFolder,
        agent: bool,
        claimed: &AtomicBool,
        to_trash: impl FnOnce(&Path) -> io::Result<()>,
    ) -> io::Result<Option<Identity>> {
        let root = folder.open()?;
        let (parent, name) = split(&self.path);
        let dir = root.directory(parent)?;
        same(self.parent == number(&dir)?)?;
        let check = || {
            same(
                number(&dir)? == number(&root.directory(parent)?)?
                    && self.started.elapsed() < Duration::from_secs(3),
            )
        };
        let move_file = |from: &str,
                         into: &File,
                         to: &str,
                         source: Identity,
                         replace: Option<Identity>|
         -> io::Result<()> {
            let flags = if replace.is_some() {
                RenameFlags::EXCHANGE
            } else {
                RenameFlags::NOREPLACE
            };
            if claimed.swap(true, Ordering::SeqCst) {
                return Err(io::ErrorKind::TimedOut.into());
            }
            let Err(error) = fs::renameat_with(&dir, from, into, to, flags) else {
                return Ok(());
            };
            // Trust a definite refusal only on a known local disk. A network
            // server can report even EEXIST on replay after a successful move.
            use rustix::io::Errno;
            let refused = matches!(
                error,
                Errno::ACCESS
                    | Errno::PERM
                    | Errno::ROFS
                    | Errno::EXIST
                    | Errno::NOENT
                    | Errno::NOSPC
                    | Errno::DQUOT
                    | Errno::BUSY
                    | Errno::NOTEMPTY
                    | Errno::NOTDIR
                    | Errno::ISDIR
                    | Errno::INVAL
                    | Errno::LOOP
                    | Errno::NAMETOOLONG
                    | Errno::XDEV
                    | Errno::MLINK
                    | Errno::NOTSUP
                    | Errno::NOSYS
                    | Errno::BADF
                    | Errno::FAULT
                    | Errno::TXTBSY
            ) && fs::fstatfs(&dir).is_ok_and(|disk| {
                #[cfg(target_os = "macos")]
                {
                    disk.f_flags & 0x1000 != 0 // MNT_LOCAL
                }
                #[cfg(target_os = "linux")]
                // Only known local types, not every disk the watcher can try.
                // ext, tmpfs, xfs, btrfs and overlayfs.
                {
                    matches!(
                        u64::try_from(disk.f_type),
                        Ok(0xef53 | 0x0102_1994 | 0x5846_5342 | 0x9123_683e | 0x794c_7630)
                    )
                }
                #[cfg(not(any(target_os = "macos", target_os = "linux")))]
                {
                    let _ = disk;
                    false
                }
            });
            // For I/O errors and remote disks, compare both entries against
            // the open files. A failed lookup is not proof of an absent name.
            if refused
                || match (named(&dir, from), named(into, to)) {
                    (Ok(a), Ok(b)) => {
                        a == source && b != source && replace.is_none_or(|old| b == old)
                    }
                    (Ok(a), Err(e)) => {
                        a == source && replace.is_none() && e.kind() == io::ErrorKind::NotFound
                    }
                    _ => false,
                }
            {
                claimed.store(false, Ordering::SeqCst);
            }
            Err(error.into())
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
            let writable = Locked(writable);
            let current = || {
                same(was == number(&root.file(&self.path)?)? && read_text(&old)? == self.original)
            };
            same(was == number(&old)? && was == number(&writable.0)?)?;
            current()?;
            match &self.action {
                DocsAction::Rename { to } => {
                    available(&root, to)?;
                    current()?;
                    check()?;
                    #[cfg(feature = "testing")]
                    if let Some(run) = self.before_exchange {
                        run(&writable.0);
                    }
                    move_file(name, &dir, split(to).1, was, None)?;
                    crate::wait_for_the_disk(&dir)?;
                    same(was == number(&root.file(to)?)? && read_text(&old)? == self.original)?;
                    return Ok(Some(was));
                }
                DocsAction::Trash => {
                    // Keep the original name in Finder. Hand the Mac only a
                    // file moved through our directory handle into a fresh
                    // private folder, never a path supplied by the window.
                    check()?;
                    fs::mkdirat(&dir, self.staged.as_str(), Mode::RWXU)?;
                    let made = named(&dir, &self.staged)?;
                    let _cleanup = Staged {
                        dir: &dir,
                        name: &self.staged,
                        entry: Some(StagedEntry::Directory(made)),
                    };
                    let room = File::from(fs::openat(
                        &dir,
                        self.staged.as_str(),
                        OFlags::DIRECTORY | OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::CLOEXEC,
                        Mode::empty(),
                    )?);
                    same(number(&room)? == made)?;
                    current()?;
                    check()?;
                    move_file(name, &room, name, was, None)?;
                    let moved = || -> io::Result<()> {
                        crate::wait_for_the_disk(&room)?;
                        crate::wait_for_the_disk(&dir)?;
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
                            if let Err(error) =
                                fs::renameat_with(&room, name, &dir, name, RenameFlags::NOREPLACE)
                                && !named(&room, name)
                                    .is_err_and(|e| e.kind() == io::ErrorKind::NotFound)
                            {
                                return Err(error.into());
                            }
                            crate::wait_for_the_disk(&dir)?;
                            current()?;
                            claimed.store(false, Ordering::SeqCst);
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
        check()?;
        let next = File::from(fs::openat(
            &dir,
            staged,
            OFlags::CREATE | OFlags::EXCL | OFlags::RDWR | OFlags::NOFOLLOW | OFlags::CLOEXEC,
            Mode::RUSR | Mode::WUSR,
        )?);
        let mut cleanup = Staged {
            dir: &dir,
            name: staged,
            entry: Some(StagedEntry::File(&next)),
        };
        check()?;
        (&next).write_all(self.replacement.as_bytes())?;
        if let Some((file, _, _)) = &old {
            metadata(file, &next)?;
        }
        crate::wait_for_the_disk(&next)?;
        let now = number(&next)?;
        same(read_text(&next)? == self.replacement && now == sibling(&dir, staged)?)?;
        if let Some((file, _writable, was)) = &old {
            if agent {
                same((file.metadata()?.mode() | next.metadata()?.mode()) & 0o111 == 0)?;
            }
            same(read_text(file)? == self.original && *was == number(&root.file(&self.path)?)?)?;
            check()?;
            #[cfg(feature = "testing")]
            if let Some(run) = self.before_exchange {
                run(&_writable.0);
            }
            // Retain the displaced inode. A program may still be writing
            // through an open descriptor when the exchange finishes.
            move_file(staged, &dir, name, now, Some(*was))?;
            cleanup.entry = None;
            same(*was == sibling(&dir, staged)? && read_text(file)? == self.original)?;
        } else {
            available(&root, &self.path)?;
            check()?;
            move_file(staged, &dir, name, now, None)?;
            cleanup.entry = None;
        }
        crate::wait_for_the_disk(&dir)?;
        same(now == number(&root.file(&self.path)?)? && read_text(&next)? == self.replacement)?;
        Ok(Some(now))
    }
}
