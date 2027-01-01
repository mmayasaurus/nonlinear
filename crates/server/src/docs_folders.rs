//! The Mac chooses the root. Nothing from a caller is ever joined to an absolute path.
use std::collections::{BTreeMap, HashMap};
use std::io::Read;
use std::os::unix::fs::MetadataExt;
use std::path::Path;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use base64::{Engine, engine::general_purpose::STANDARD};
use nonlinear_core::{
    Ctx, ask_disk,
    code::{Fenced, holds_passwords},
    docs_folders::{DocsFolder, NoteEdit, TEXT, inside},
    linked_names, new_key,
};
use nonlinear_wire::{
    DocsChoice, DocsEntry, DocsKind, DocsPlace, DocsRead, Hit, WindowOp, name_key,
};
use rustix::fs::{AtFlags, Dir, FileType, Stat, fstat, statat};
use serde_json::{Value, json};

use crate::{App, kinds, refusal::Refusal};

const PAGE: usize = 200;
const MEDIA: u64 = 16 * TEXT;

pub(crate) fn missing() -> Refusal {
    Refusal::invalid("Folder or file not found. Check the name and try again.")
}

fn places(app: &App, ctx: &Ctx) -> Result<Vec<DocsFolder>, Refusal> {
    if app.is_practice() || app.is_only_looked_at() {
        return Ok(vec![]);
    }
    Ok(app.store.docs_folders(ctx)?)
}

pub(crate) fn list(app: &App, ctx: &Ctx, window: bool) -> Result<Value, Refusal> {
    Ok(json!(
        places(app, ctx)?
            .into_iter()
            .filter(|f| window || f.agents)
            .map(|f| DocsPlace {
                id: f.id,
                revision: f.revision,
                name: f.name,
                project: f.project,
                agents: f.agents,
                hidden: f.hidden,
                write: f.write && (window || f.agent_write),
                agent_write: f.agent_write,
                path: window.then_some(f.path)
            })
            .collect::<Vec<_>>()
    ))
}

pub(crate) fn picked(app: &App, path: &Path, replace: Option<i64>) -> Result<Value, Refusal> {
    let folder =
        app.store
            .pick_docs_folder_for(path, app.settings.watching.user.as_deref(), replace)?;
    let pick = new_key("pick_")?;
    let choice = DocsChoice {
        pick: pick.clone(),
        name: folder.name.clone(),
        path: folder.path.clone(),
    };
    *app.docs_pick.lock().unwrap_or_else(PoisonError::into_inner) = Some((pick, folder));
    Ok(json!(choice))
}

pub(crate) fn choice(app: &App, ctx: &Ctx, op: &WindowOp) -> Result<DocsFolder, Refusal> {
    let picked = |pick: &str| {
        app.docs_pick
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .as_ref()
            .filter(|(key, _)| key == pick)
            .map(|(_, f)| f.clone())
            .ok_or_else(|| Refusal::invalid("Choose the folder again in the Mac window."))
    };
    match op {
        WindowOp::AddDocsFolder { pick, .. } => picked(pick),
        WindowOp::ChangeDocsFolder { id, from, pick, .. } => {
            let folder = places(app, ctx)?
                .into_iter()
                .find(|f| f.id == *id)
                .ok_or_else(missing)?;
            if folder.revision != *from {
                return Err(Refusal::invalid(
                    "Folder settings changed. Review the new settings and try again.",
                ));
            }
            match pick {
                Some(key) => Ok(folder.reselected(picked(key)?)),
                None => Ok(folder),
            }
        }
        _ => Err(missing()),
    }
}

pub(crate) fn edit_file(
    app: &App,
    ctx: &Ctx,
    id: i64,
    revision: i64,
    edit: &nonlinear_wire::DocsEdit,
    desk: std::sync::Arc<dyn crate::desk::Desk>,
) -> Result<Result<Value, crate::code::save::Target>, Refusal> {
    if app.is_only_looked_at() || app.is_practice() {
        return Err(missing());
    }
    use nonlinear_wire::DocsEdit;
    let editable = |path: &str| -> Result<(), Refusal> {
        if !matches!(
            kind(path),
            DocsKind::Note | DocsKind::Text | DocsKind::Table
        ) {
            return Err(Refusal::invalid(
                "This file can’t be edited as text. Open it in another app.",
            ));
        }
        Ok(())
    };
    match edit {
        DocsEdit::Rename { path, to, .. } => {
            editable(path)?;
            editable(to)?;
        }
        DocsEdit::Text { path, .. }
        | DocsEdit::Create { path }
        | DocsEdit::Recreate { path, .. }
        | DocsEdit::Trash { path, .. } => editable(path)?,
        DocsEdit::Restore { .. } | DocsEdit::RestoreOver { .. } => {}
    }
    let mut question = None;
    let saved = app.store.write_docs_text_if(
        ctx,
        id,
        revision,
        edit,
        |path, parent| {
            if !crate::code::save::asks(&path.to_string_lossy()) {
                return true;
            }
            let target = (path.to_owned(), parent);
            match crate::code::save::approved(app, &target) {
                Ok(true) => return true,
                Ok(false) => question = Some(Ok(target)),
                Err(why) => question = Some(Err(why)),
            }
            false
        },
        move |item| desk.to_the_trash(item).map_err(std::io::Error::other),
    )?;
    match saved {
        Some(id) => Ok(Ok(json!(id))),
        None => Ok(Err(question.ok_or_else(missing)??)),
    }
}

pub(crate) fn for_window(app: &App, ctx: &Ctx, op: WindowOp) -> Result<Value, Refusal> {
    let WindowOp::ReadDocsFolder {
        id,
        path,
        words,
        offset,
        reveal,
        known,
        visible,
    } = op
    else {
        return Err(missing());
    };
    let folder = places(app, ctx)?
        .into_iter()
        .find(|f| f.id == id)
        .ok_or_else(missing)?;
    read(
        app,
        ctx,
        folder,
        Look {
            path,
            words,
            offset,
            window: true,
            reveal,
            known,
            visible,
        },
    )
}

pub(crate) fn item(
    app: &App,
    ctx: &Ctx,
    id: i64,
    path: String,
    open_in: bool,
) -> Result<(Fenced, String, std::fs::File), Refusal> {
    let folder = places(app, ctx)?
        .into_iter()
        .find(|f| f.id == id)
        .ok_or_else(missing)?;
    if !folder.hidden && path.split('/').any(|p| p.starts_with('.')) {
        return Err(missing());
    }
    let here = folder.clone();
    let item = ask_disk(Path::new(&folder.path), move || {
        let root = here.open().map_err(|_| missing())?;
        let file = if !open_in && let Ok(dir) = root.directory(&path) {
            dir
        } else {
            let mut file = root.file(&path).map_err(|_| missing())?;
            if open_in {
                if holds_passwords(&path, &[]) {
                    return Err(missing());
                }
                let mut head = Vec::new();
                (&mut file)
                    .take(kinds::START as u64)
                    .read_to_end(&mut head)
                    .map_err(|_| missing())?;
                if holds_passwords(&path, &head) {
                    return Err(missing());
                }
            }
            file
        };
        Ok::<_, Refusal>((root, path, file))
    })
    .ok_or_else(missing)??;
    if !places(app, ctx)?.contains(&folder) {
        return Err(missing());
    }
    Ok(item)
}

pub(crate) fn for_agent(
    app: &App,
    ctx: &Ctx,
    name: &str,
    path: String,
    offset: u32,
) -> Result<Value, Refusal> {
    let key = name_key(name);
    let folder = places(app, ctx)?
        .into_iter()
        .find(|f| f.agents && name_key(&f.name) == key)
        .ok_or_else(missing)?;
    read(
        app,
        ctx,
        folder,
        Look {
            path,
            words: String::new(),
            offset,
            window: false,
            reveal: false,
            known: None,
            visible: vec![],
        },
    )
}

/// Agents have no path to the Mac picker, to past versions, or to file
/// operations like renaming. Only a text returned by the shared reader
/// can be edited, with the stamp for that exact version.
pub(crate) fn edit_shared(
    app: &App,
    ctx: &Ctx,
    name: &str,
    path: String,
    from: String,
    text: String,
) -> Result<Value, Refusal> {
    let key = name_key(name);
    let folder = places(app, ctx)?
        .into_iter()
        .find(|f| f.agents && f.write && f.agent_write && name_key(&f.name) == key)
        .ok_or_else(missing)?;
    if !matches!(ctx.actor, nonlinear_core::Actor::Crew(_))
        || !matches!(
            kind(&path),
            DocsKind::Note | DocsKind::Text | DocsKind::Table
        )
    {
        return Err(missing());
    }
    if !app.store.has_answered(ctx)? {
        // A grant for the owner's own saves never authorizes an agent's startup file.
        if crate::code::save::asks(&format!("{}/{path}", folder.path)) {
            return Err(Refusal::forbidden(
                "This file can change what runs on this Mac. Ask the owner to edit it in Docs.",
            ));
        }
        let seen = for_agent(app, ctx, name, path.clone(), 0)?;
        if seen["file"]["stamp"].as_str() != Some(&from) {
            return Err(Refusal::invalid(
                "This file changed. Read it again with non folder before editing.",
            ));
        }
    }
    let edit = nonlinear_wire::DocsEdit::Text {
        path,
        base: from,
        text,
    };
    Ok(json!(app.store.write_docs_text(
        ctx,
        folder.id,
        folder.revision,
        &edit,
        |_| { Err(std::io::ErrorKind::PermissionDenied.into()) }
    )?))
}

struct Look {
    path: String,
    words: String,
    offset: u32,
    window: bool,
    reveal: bool,
    known: Option<String>,
    visible: Vec<String>,
}

fn read(app: &App, ctx: &Ctx, folder: DocsFolder, look: Look) -> Result<Value, Refusal> {
    let here = folder.clone();
    let window = look.window;
    let path = look.path.clone();
    let (mut answer, identity) = ask_disk(Path::new(&folder.path), move || {
        let mut identity = None;
        look.at(&here, &mut identity)
            .map(|answer| (answer, identity))
    })
    .unwrap_or(Ok((DocsRead::Away, None)))?;
    // Permission may have been withdrawn while the disk was answering.
    if !places(app, ctx)?.contains(&folder)
        || (!window
            && matches!(
                answer,
                DocsRead::Protected | DocsRead::Away | DocsRead::Different
            ))
    {
        return Err(missing());
    }
    if !window
        && folder.write
        && folder.agent_write
        && let DocsRead::File {
            kind: DocsKind::Note | DocsKind::Text | DocsKind::Table,
            text: Some(text),
            stamp,
            ..
        } = &mut answer
    {
        *stamp = folder.edit_stamp(&path, text);
    }
    if window
        && folder.write
        && let DocsRead::File {
            kind: DocsKind::Note | DocsKind::Text | DocsKind::Table,
            text: Some(text),
            recovery,
            ..
        } = &mut answer
    {
        *recovery = app.store.docs_recovery(ctx, &folder, &path, text)?;
    }
    if window
        && let DocsRead::File {
            edited: Some(edit),
            text: Some(text),
            ..
        } = &mut answer
        && let Some(identity) = identity
    {
        match app.store.note_edit(ctx, &folder, &path, text, identity)? {
            NoteEdit::Outside => {}
            NoteEdit::Unknown => edit.1 = None,
            NoteEdit::Written { at, writer, change } => *edit = (at, Some(writer), Some(change)),
        }
    }
    Ok(json!(answer))
}

fn kind(path: &str) -> DocsKind {
    if holds_passwords(path, &[]) {
        return DocsKind::Keys;
    }
    match path
        .rsplit_once('.')
        .map(|(_, ext)| ext.to_ascii_lowercase())
        .as_deref()
    {
        Some("md" | "markdown") => DocsKind::Note,
        Some("csv" | "tsv") => DocsKind::Table,
        _ => match kinds::could_open_as(path) {
            Some("png" | "jpg" | "gif" | "webp" | "heic" | "tif" | "tiff" | "bmp") => {
                DocsKind::Picture
            }
            None | Some("txt" | "text" | "log") => DocsKind::Text,
            _ => DocsKind::Other,
        },
    }
}

fn changed_at(info: &rustix::fs::Stat) -> i64 {
    info.st_mtime
        .saturating_mul(1000)
        .saturating_add(i64::from(info.st_mtime_nsec as u32) / 1_000_000)
}

fn modified(info: &Stat) -> String {
    format!(
        "{}:{}:{}:{}:{}:{}",
        info.st_ino,
        info.st_size,
        info.st_mtime,
        info.st_mtime_nsec,
        info.st_ctime,
        info.st_ctime_nsec
    )
}

// Never follow a link, even for the date in a listing.
fn entries(
    root: &Fenced,
    parent: &str,
    hidden: bool,
    mut visit: impl FnMut(DocsEntry) -> bool,
) -> Result<(), Refusal> {
    let dir = root.directory(parent).map_err(|_| missing())?;
    let device = dir.metadata().map_err(|_| missing())?.dev();
    let names = Dir::read_from(&dir).map_err(|_| missing())?;
    for child in names {
        let child = child.map_err(|_| missing())?;
        let file = child.file_name();
        let Ok(name) = file.to_str() else { continue };
        if (!hidden && name.starts_with('.')) || !inside(name) {
            continue;
        }
        let Ok(info) = statat(&dir, file, AtFlags::SYMLINK_NOFOLLOW) else {
            continue;
        };
        let on_disk = i128::from(info.st_dev) as u64;
        #[cfg(target_os = "macos")]
        if nonlinear_core::code::dataless(info.st_flags) {
            continue;
        }
        if on_disk != device {
            continue;
        }
        let path = if parent.is_empty() {
            name.to_owned()
        } else {
            format!("{parent}/{name}")
        };
        let kind = match FileType::from_raw_mode(info.st_mode) {
            FileType::Directory if !name.starts_with('.') => DocsKind::Folder,
            FileType::RegularFile if info.st_nlink == 1 => kind(&path),
            _ => continue,
        };
        let name = if kind == DocsKind::Note {
            name.rsplit_once('.')
                .filter(|(s, _)| !s.is_empty())
                .map_or(name, |(s, _)| s)
        } else {
            name
        };
        let at = changed_at(&info);
        if !visit(DocsEntry {
            name: name.into(),
            path,
            kind,
            at,
            count: None,
        }) {
            break;
        }
    }
    Ok(())
}

fn walk(root: &Fenced, hidden: bool, mut visit: impl FnMut(DocsEntry) -> bool) {
    let mut todo = vec![String::new()];
    let until = Instant::now() + Duration::from_secs(2);
    let mut left = 50_000;
    while let Some(parent) = todo.pop() {
        let mut stop = false;
        let _ = entries(root, &parent, hidden, |entry| {
            if entry.kind == DocsKind::Folder && entry.path.len() < 4096 {
                todo.push(entry.path.clone());
            }
            left -= 1;
            stop = !visit(entry) || left == 0 || Instant::now() >= until;
            !stop
        });
        if stop {
            break;
        }
    }
}

fn can_read(root: &Fenced, path: &str) -> bool {
    if holds_passwords(path, &[]) {
        return false;
    }
    let mut bytes = Vec::new();
    root.file(path)
        .and_then(|file| file.take(4096).read_to_end(&mut bytes))
        .is_ok()
        && !holds_passwords(path, &bytes)
}

impl Look {
    fn at(
        &self,
        folder: &DocsFolder,
        identity: &mut Option<(u64, u64)>,
    ) -> Result<DocsRead, Refusal> {
        let path = self.path.as_str();
        if !path.is_empty()
            && (!inside(path) || (!folder.hidden && path.split('/').any(|p| p.starts_with('.'))))
        {
            return Err(missing());
        }
        let root = match folder.open() {
            Ok(root) => root,
            Err(error) if error.kind() == std::io::ErrorKind::InvalidData => {
                return Ok(DocsRead::Different);
            }
            Err(_) => return Ok(DocsRead::Away),
        };
        if !self.words.is_empty() || root.directory(path).is_ok() {
            let mut all = Vec::new();
            let words = name_key(&self.words);
            let mut stamp = String::new();
            if words.is_empty() {
                let dir = root.directory(path).map_err(|_| missing())?;
                let meta = fstat(&dir).map_err(|_| missing())?;
                stamp = modified(&meta);
                if self.window && self.known.as_ref() == Some(&stamp) {
                    // The directory has the same children. Only visible dates can have changed.
                    let mut times = Vec::new();
                    for name in self.visible.iter().take(PAGE) {
                        if name.contains('/')
                            || !inside(name)
                            || (!folder.hidden && name.starts_with('.'))
                        {
                            continue;
                        }
                        if let Ok(info) = statat(&dir, name.as_str(), AtFlags::SYMLINK_NOFOLLOW) {
                            times.push((name.clone(), changed_at(&info), modified(&info)));
                        }
                    }
                    return Ok(DocsRead::Times(times));
                }
                entries(&root, path, folder.hidden, |e| {
                    all.push(e);
                    true
                })?;
            } else {
                walk(&root, folder.hidden, |e| {
                    if name_key(&e.name).contains(&words) {
                        all.push(e);
                    }
                    true
                });
            }
            all.sort_by_cached_key(|e| {
                (
                    e.kind != DocsKind::Folder,
                    name_key(&e.name),
                    e.path.clone(),
                )
            });
            let total = self.window.then_some(all.len());
            let mut page = Vec::new();
            let mut next = None;
            // The cursor counts sorted candidates, including any skipped private files.
            for (i, entry) in all.into_iter().enumerate().skip(self.offset as usize) {
                if !self.window && entry.kind != DocsKind::Folder && !can_read(&root, &entry.path) {
                    continue;
                }
                if page.len() == PAGE {
                    next = Some(i as u32);
                    break;
                }
                page.push(entry);
            }
            return Ok(DocsRead::Listing {
                entries: page,
                total,
                next,
                stamp,
            });
        }
        let file = root.file(path).map_err(|_| missing())?;
        let meta = fstat(&file).map_err(|_| missing())?;
        let stamp = modified(&meta);
        let size = meta.st_size as u64;
        if self.known.as_ref() == Some(&stamp) && self.window {
            return Ok(DocsRead::Unchanged);
        }
        let mut kind = kind(path);
        if kind == DocsKind::Keys && !self.reveal {
            return Ok(DocsRead::Protected);
        }
        let is_media = matches!(kind, DocsKind::Picture | DocsKind::Other);
        let limit = if is_media && self.window { MEDIA } else { TEXT };
        let mut bytes = Vec::new();
        // For an oversized file only the password check needs any bytes.
        (&file)
            .take(if size > limit { 4096 } else { limit + 1 })
            .read_to_end(&mut bytes)
            .map_err(|_| missing())?;
        if (size <= limit && bytes.len() as u64 != size)
            || modified(&fstat(&file).map_err(|_| missing())?) != stamp
        {
            return Err(Refusal::invalid(
                "The file changed while it was being read. Open it again.",
            ));
        }
        if holds_passwords(path, &bytes) {
            if !self.reveal {
                return Ok(DocsRead::Protected);
            }
            kind = DocsKind::Keys;
        } else if self.reveal {
            return Err(missing());
        }
        let mut links = Vec::new();
        let preview = self.window && kind != DocsKind::Keys;
        let (text, media) = if size > limit || bytes.len() as u64 > limit {
            if !preview {
                return Err(Refusal::too_large(
                    "This file is too large to preview. Choose a smaller file.",
                ));
            }
            (None, None)
        } else if is_media && preview {
            (
                None,
                kinds::opens_as(path, &bytes).map(|_| STANDARD.encode(&bytes)),
            )
        } else {
            let text = String::from_utf8(bytes).ok().filter(|s| !s.contains('\0'));
            if let Some(text) = &text {
                if kind == DocsKind::Note && self.window && text.contains("[[") {
                    links = targets(&root, path, text, folder.hidden);
                }
            } else if !preview {
                return Err(Refusal::invalid(
                    "This file can’t be shown as text. Choose a UTF-8 file.",
                ));
            }
            (text, None)
        };
        *identity = Some((i128::from(meta.st_dev) as u64, meta.st_ino));
        Ok(DocsRead::File {
            edited: (self.window && kind == DocsKind::Note)
                .then(|| (changed_at(&meta), Some("outside".into()), None)),
            kind,
            size,
            text,
            media,
            stamp,
            links,
            recovery: None,
        })
    }
}

// Resolve from actual names. No word from a note ever becomes a path to open.
fn targets(root: &Fenced, path: &str, text: &str, hidden: bool) -> Vec<(String, String)> {
    let mut notes = Vec::new();
    walk(root, hidden, |entry| {
        if entry.kind == DocsKind::Note {
            notes.push(entry.path)
        }
        true
    });
    let mut names = linked_names(text);
    names.sort_unstable();
    names.dedup();
    let mut best = std::collections::HashMap::new();
    notes.sort();
    for file in notes {
        let stem = file.rsplit_once('.').map_or(file.as_str(), |(s, _)| s);
        let common = file
            .split('/')
            .zip(path.split('/'))
            .take_while(|(a, b)| a == b)
            .count();
        let distance = file.split('/').count() + path.split('/').count() - 2 * common;
        for name in [
            stem,
            stem.rsplit('/').next().unwrap_or(stem),
            &file,
            file.rsplit('/').next().unwrap_or(&file),
        ] {
            let slot = best
                .entry(name_key(name))
                .or_insert((usize::MAX, String::new()));
            if distance < slot.0 {
                *slot = (distance, file.clone())
            }
        }
    }
    names
        .into_iter()
        .take(512)
        .filter_map(|s| Some((s.into(), best.get(&name_key(s))?.1.clone())))
        .collect()
}

pub(crate) fn search(
    app: &App,
    ctx: &Ctx,
    window: bool,
    words: &str,
    limit: usize,
    hits: &mut Vec<Hit>,
) -> Result<(), Refusal> {
    let exact = hits
        .first()
        .is_some_and(|hit| hit.id.eq_ignore_ascii_case(words.trim()));
    let (files, _) = matching(app, ctx, window, words, limit)?;
    merge(hits, files, exact, limit);
    Ok(())
}

// Only reuse words after opening the same file through the current fence.
// A renamed file, replacement or edit changes its identity or timestamps.
const NOTE_BYTES: usize = 32 * 1024 * 1024;

#[derive(Default)]
struct NoteTexts {
    files: HashMap<String, (String, Option<Arc<str>>)>,
    bytes: usize,
    revision: i64,
}

#[derive(Default)]
pub(crate) struct Notes(Mutex<HashMap<i64, Arc<NoteTexts>>>);

impl Notes {
    fn publish(&self, id: i64, next: NoteTexts) {
        let mut notes = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if notes
            .get(&id)
            .is_some_and(|old| old.revision > next.revision)
        {
            return;
        }
        notes.remove(&id);
        let mut room = NOTE_BYTES - next.bytes;
        notes.retain(|_, old| {
            if old.bytes > room {
                return false;
            }
            room -= old.bytes;
            true
        });
        notes.insert(id, Arc::new(next));
    }
}

fn note_words(
    root: &Fenced,
    path: &str,
    before: &NoteTexts,
    next: &mut NoteTexts,
) -> Option<Arc<str>> {
    let file = root.file(path).ok()?;
    let stamp = modified(&fstat(&file).ok()?);
    let body = if let Some((_, body)) = before.files.get(path).filter(|(old, _)| *old == stamp) {
        body.clone()
    } else {
        let mut bytes = Vec::new();
        (&file).take(TEXT + 1).read_to_end(&mut bytes).ok()?;
        if modified(&fstat(&file).ok()?) != stamp {
            return None;
        }
        if bytes.len() as u64 > TEXT || bytes.contains(&0) || holds_passwords(path, &bytes) {
            None
        } else {
            std::str::from_utf8(&bytes)
                .ok()
                .map(|text| Arc::from(name_key(text)))
        }
    };
    let bytes = path.len() + stamp.len() + body.as_deref().map_or(0, str::len);
    if next.bytes + bytes <= NOTE_BYTES {
        next.bytes += bytes;
        next.files.insert(path.to_owned(), (stamp, body.clone()));
    }
    body
}

/// A folder is live. Recheck it even if a slow disk finished after it was closed.
pub(crate) fn matching(
    app: &App,
    ctx: &Ctx,
    window: bool,
    words: &str,
    limit: usize,
) -> Result<(Vec<Hit>, usize), Refusal> {
    if words.trim().is_empty() {
        return Ok((Vec::new(), 0));
    }
    let terms: Vec<_> = words.split_whitespace().map(name_key).collect();
    let mut found = BTreeMap::new();
    let mut total = 0;
    let asked = name_key(words);
    let until = Instant::now() + Duration::from_secs(2);
    let folders = places(app, ctx)?;
    let notes = &app.finder.notes.0;
    if window {
        notes
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .retain(|id, old| {
                folders
                    .iter()
                    .any(|f| f.id == *id && f.revision <= old.revision)
            });
    }
    for folder in folders.into_iter().filter(|f| window || f.agents) {
        if Instant::now() >= until {
            break;
        }
        let key = format!("finding.folder.{}", folder.id);
        if app.store.pref(&key)? == Some(Value::Bool(false)) {
            continue;
        }
        let before = notes
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(&folder.id)
            .filter(|old| old.revision == folder.revision)
            .cloned()
            .unwrap_or_default();
        let here = folder.clone();
        let terms = terms.clone();
        let asked = asked.clone();
        let add = ask_disk(Path::new(&folder.path), move || {
            let mut matches = BTreeMap::new();
            let mut number = total;
            let mut next = NoteTexts {
                revision: here.revision,
                ..Default::default()
            };
            if let Ok(root) = here.open() {
                walk(&root, here.hidden, |e| {
                    if Instant::now() >= until {
                        return false;
                    }
                    if e.kind != DocsKind::Note {
                        return true;
                    }
                    let Some(body) = note_words(&root, &e.path, &before, &mut next) else {
                        return true;
                    };
                    let title = name_key(&e.name);
                    if terms
                        .iter()
                        .all(|term| title.contains(term) || body.contains(term))
                    {
                        // Traversal order breaks ties, just as in the stable sort.
                        let order = (title != asked, std::cmp::Reverse(e.at), number);
                        number += 1;
                        matches.insert(
                            order,
                            Hit {
                                kind: "folder_note".into(),
                                place: "folder_note".into(),
                                id: format!("{}/{}", here.id, e.path),
                                title: e.name,
                                at: e.at,
                                project: here.project,
                                snippet: format!("{}/{}", here.name, e.path),
                                by_person: false,
                                outside: true,
                                authors: vec![],
                                by: String::new(),
                                reported: false,
                                comment: None,
                                file: None,
                                versions: None,
                            },
                        );
                        if limit > 0 && matches.len() > limit {
                            matches.pop_last();
                        }
                    }
                    true
                });
            }
            (matches, next, number)
        });
        if let Some((add, next, number)) = add
            && places(app, ctx)?.contains(&folder)
            && app.store.pref(&key)? != Some(Value::Bool(false))
        {
            app.finder.notes.publish(folder.id, next);
            total = number;
            found.extend(add);
            while limit > 0 && found.len() > limit {
                found.pop_last();
            }
        }
    }
    let omitted = total - found.len();
    Ok((found.into_values().collect(), omitted))
}

/// Preserve both orders and keep an exact issue ID first, for both generations of non.
pub(crate) fn merge<T>(hits: &mut Vec<T>, files: Vec<T>, exact: bool, limit: usize) -> usize {
    if files.is_empty() {
        return 0;
    }
    let mut others = std::mem::take(hits).into_iter();
    if exact {
        hits.extend(others.next());
    }
    for note in files {
        hits.push(note);
        hits.extend(others.next());
    }
    hits.extend(others);
    if limit == 0 {
        return 0;
    }
    let more = hits.len().saturating_sub(limit);
    hits.truncate(limit);
    more
}

#[cfg(test)]
#[path = "docs_folders_tests.rs"]
mod tests;
