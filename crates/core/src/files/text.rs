//! Changes to the text of a file. The editor reads UTF-8 with plain line endings.
//! Keep the signature and line endings of the file on disk.
use std::sync::PoisonError;

use similar::{Algorithm, DiffOp, capture_diff_slices};

use super::{by_number, may_attach, newest_version};
use crate::{Attached, AttachedFile, CoreError, Ctx, Store, pages};

impl Store {
    /// Only a request for this particular file counts. Looking at an issue
    /// or checking a version while merging doesn't change a shift's base.
    pub fn read_attachment(
        &self,
        ctx: &Ctx,
        file: i64,
        version: Option<u32>,
    ) -> Result<AttachedFile, CoreError> {
        let read = self.read(|c| self.read.begin(c, ctx))?;
        let found = self.attached_file_for(ctx, file, version)?;
        if let Some(read) = read
            && found.page.is_none()
        {
            read.lock()
                .unwrap_or_else(PoisonError::into_inner)
                .files
                .insert(file, found.version);
        }
        Ok(found)
    }

    pub(super) fn last_file_read(
        &self,
        ctx: &Ctx,
        issue: &str,
        name: &str,
    ) -> Result<Option<(i64, u32)>, CoreError> {
        self.read(|c| {
            let Some(read) = self.read.begin(c, ctx)? else {
                return Ok(None);
            };
            // Let the ordinary attach transaction tell a shift that a
            // claim ended when the issue went into Trash.
            let on = match super::find_issue(c, issue) {
                Err(CoreError::NotFound(_)) => return Ok(None),
                other => other?,
            };
            let Some((file, _)) = super::attachment_named(c, on.id, name)? else {
                return Ok(None);
            };
            let version = read
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .files
                .get(&file)
                .copied();
            Ok(version.map(|version| (file, version)))
        })
    }

    /// A command sends a whole file. Only join if it changed since that
    /// shift read it, and all three versions are text. Binary uploads remain
    /// whole versions. A retry is identified by the original upload.
    pub(super) fn attach_after_read(
        &self,
        ctx: &Ctx,
        asked: (&str, &str, &str, Option<&str>),
        file: i64,
        version: u32,
    ) -> Result<Attached, CoreError> {
        let (issue, _, sha, from) = asked;
        let current = self.attached_file_for(ctx, file, None)?;
        let mut upload = sha.to_owned();
        if version != current.version && current.sha != sha {
            let base = self.attached_file_for(ctx, file, Some(version))?;
            self.outside_chats(ctx, sha, true)?;
            let read = |sha: &str| -> Result<Option<String>, CoreError> {
                let at = self.blob_for(ctx.actor, sha, false)?;
                let bytes = std::fs::read(at.path).map_err(|_| unreadable())?;
                Ok(String::from_utf8(bytes).ok().filter(|s| !s.contains('\0')))
            };
            if let Some(text) = read(sha)? {
                self.outside_chats(ctx, &base.sha, false)?;
                self.outside_chats(ctx, &current.sha, false)?;
                if let Some(old) = read(&base.sha)?
                    && let Some(now) = read(&current.sha)?
                {
                    let made = edited_text(
                        &current.name,
                        &old,
                        &now,
                        text.strip_prefix('\u{feff}').unwrap_or(&text),
                    )?;
                    upload = self.save_for_issue(ctx, made.as_bytes())?.0;
                }
            }
        }
        let added = self.attach_as(
            ctx,
            "attach",
            &asked,
            (issue, &upload, from),
            (upload != sha).then_some(current.version),
            |tx, on| verify_version(tx, on, file, &current),
        )?;
        // After a join the agent still has its own words. It hasn't seen
        // the result yet, so never treat it as the base of its next edit.
        if upload == sha
            && let Ok(Some(read)) = self.read(|c| self.read.begin(c, ctx))
        {
            let mut read = read.lock().unwrap_or_else(PoisonError::into_inner);
            if read.files.get(&file) == Some(&version) {
                read.files.insert(file, added.version);
            }
        }
        Ok(added)
    }

    pub fn attach_text(
        &self,
        ctx: &Ctx,
        file: i64,
        from: u32,
        text: &str,
    ) -> Result<Attached, CoreError> {
        may_attach(ctx)?;
        let asked = (file, from, text);
        // A retry must return the version that was saved even if another writer has
        // since changed the same lines.
        if self.has_answered(ctx)? {
            return self.write(ctx, "attach_text", &asked, |_| {
                Err(CoreError::Invalid("No saved answer. Try again.".into()))
            });
        }
        let base = self.attached_file_for(ctx, file, Some(from))?;
        if base.page.is_some() {
            return Err(CoreError::Invalid(
                "This file belongs to a page. Add a version there.".into(),
            ));
        }
        let current = self.attached_file_for(ctx, file, None)?;
        let read = |version: &AttachedFile| -> Result<String, CoreError> {
            if matches!(ctx.actor, crate::Actor::Crew(_)) {
                self.outside_chats(ctx, &version.sha, false)?;
            }
            let at = self.blob_for(ctx.actor, &version.sha, false)?;
            std::fs::read_to_string(at.path).map_err(|_| unreadable())
        };
        let old = read(&base)?;
        let other = (base.sha != current.sha)
            .then(|| read(&current))
            .transpose()?;
        let made = edited_text(&current.name, &old, other.as_deref().unwrap_or(&old), text)?;
        let (sha, _) = self.save_for_issue(ctx, made.as_bytes())?;
        self.attach_as(
            ctx,
            "attach_text",
            &asked,
            (&current.issue, &sha, None),
            (from != current.version).then_some(current.version),
            |tx, on| verify_version(tx, on, file, &current),
        )
    }
}

fn verify_version(
    tx: &crate::Tx,
    on: &super::Found,
    file: i64,
    current: &AttachedFile,
) -> Result<super::Under, CoreError> {
    crate::access::in_the_team(tx, on)?;
    let under = by_number(tx, on, file)?;
    // Another version could have arrived while the new bytes were prepared.
    if newest_version(tx, file)? != Some((current.version, current.sha.clone())) {
        return Err(CoreError::Invalid(
            "Another version just arrived. Read it and try saving again.".into(),
        ));
    }
    Ok(under)
}

fn unreadable() -> CoreError {
    CoreError::Invalid(
        "This file couldn’t be read as UTF-8 text. Add a version from disk instead.".into(),
    )
}

pub(crate) fn edited_text(
    name: &str,
    old: &str,
    current: &str,
    text: &str,
) -> Result<String, CoreError> {
    join_text(name, old, current, text, false)
}

pub(crate) fn folder_text(
    name: &str,
    old: &str,
    current: &str,
    text: &str,
) -> Result<String, CoreError> {
    join_text(name, old, current, text, true)
}

fn join_text(
    name: &str,
    old: &str,
    current: &str,
    text: &str,
    in_folder: bool,
) -> Result<String, CoreError> {
    if [old, current, text].iter().any(|s| s.contains('\0')) {
        return Err(if in_folder {
            CoreError::Invalid(
                "This file contains a null character. Edit it in another app.".into(),
            )
        } else {
            unreadable()
        });
    }
    let bom = "\u{feff}";
    let base = pages::plain_ends(old.strip_prefix(bom).unwrap_or(old));
    let now = pages::plain_ends(current.strip_prefix(bom).unwrap_or(current));
    let next = pages::plain_ends(text.strip_prefix(bom).unwrap_or(text));
    if next == base || next == now {
        return Ok(current.to_string());
    }
    let ends = pages::only_line_end(current);
    if ends.is_none() && current.contains('\r') {
        return Err(CoreError::Invalid(
            if in_folder {
                "This file uses different line endings. Edit it in another app to keep them."
            } else {
                "This file uses different line endings. Add a version from disk to keep them."
            }
            .into(),
        ));
    }
    let ext = name
        .rsplit_once('.')
        .map(|(_, ext)| ext.to_ascii_lowercase());
    // The page editor already keeps the source spelling of unchanged
    // blocks. A person editing the source can deliberately change just
    // that spelling. Do not discard it as an editor's round trip.
    let saved = if base == now {
        Some(next.into_owned())
    } else if matches!(ext.as_deref(), Some("md" | "markdown")) {
        let joined = pages::join(&base, &now, &next);
        joined.places.is_empty().then_some(joined.text)
    } else {
        let delimiter = match ext.as_deref() {
            Some("csv") => Some(b','),
            Some("tsv") => Some(b'\t'),
            _ => None,
        };
        together(&base, &now, &next, delimiter)
    }.ok_or_else(|| {
        CoreError::Invalid(
            "Someone else changed the same lines. Compare your text with the newest version and try again.".into(),
        )
    })?;
    let signature = if current.starts_with(bom) { bom } else { "" };
    Ok(format!("{signature}{}", pages::with_ends(&saved, ends)))
}

/// Choose boundaries for the diff without decoding or reprinting cells.
/// Never cut a record inside a quoted field. A broken quote or a change
/// of table shape needs the writer to compare the texts.
fn records(text: &str, delimiter: Option<u8>) -> Option<Vec<&str>> {
    let Some(sep) = delimiter else {
        return Some(text.split_inclusive('\n').collect());
    };
    let bytes = text.as_bytes();
    let mut rows = Vec::new();
    let (mut begin, mut field, mut at) = (0, 0, 0);
    let mut columns = 1;
    let mut width = None;
    while at < bytes.len() {
        match bytes[at] {
            b'"' if at == field => {
                at += 1;
                loop {
                    at += text.get(at..)?.find('"')? + 1;
                    if bytes.get(at) != Some(&b'"') {
                        break;
                    }
                    at += 1;
                }
                if bytes.get(at).is_some_and(|&b| b != sep && b != b'\n') {
                    return None;
                }
                continue;
            }
            b'"' => return None,
            b'\n' => {
                if *width.get_or_insert(columns) != columns {
                    return None;
                }
                rows.push(&text[begin..=at]);
                begin = at + 1;
                field = begin;
                columns = 1;
            }
            ch if ch == sep => {
                field = at + 1;
                columns += 1;
            }
            _ => {}
        }
        at += 1;
    }
    if begin < bytes.len() {
        if width.is_some_and(|n| n != columns) {
            return None;
        }
        rows.push(&text[begin..]);
    }
    Some(rows)
}

/// Apply both sets of edits in the coordinates of the common version. Never choose
/// between different replacements or between insertions at the same place.
fn together(base: &str, now: &str, next: &str, delimiter: Option<u8>) -> Option<String> {
    let lines = records(base, delimiter)?;
    let mut changes = Vec::new();
    for text in [now, next] {
        let other = records(text, delimiter)?;
        if delimiter.is_some() && lines.first() != other.first() {
            return None;
        }
        for op in capture_diff_slices(Algorithm::Patience, &lines, &other) {
            if !matches!(op, DiffOp::Equal { .. }) {
                changes.push((op.old_range(), other[op.new_range()].concat()));
            }
        }
    }
    changes.sort_by_key(|(range, _)| range.start);
    changes.dedup();
    let mut out = String::new();
    let mut at = 0;
    let mut last = None;
    for (range, words) in changes {
        if last == Some(range.start) || range.start < at {
            return None;
        }
        out.extend(lines[at..range.start].iter().copied());
        if !out.is_empty() && !out.ends_with('\n') && !words.is_empty() {
            return None;
        }
        out.push_str(&words);
        last = Some(range.start);
        at = range.end;
    }
    out.extend(lines[at..].iter().copied());
    Some(out)
}
