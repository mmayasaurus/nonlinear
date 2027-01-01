//! The files of pages. Each is an attachment without an issue, and `page_files` says which pages
//! have it. An agent may read one only with a page that it may read.
use std::ops::Range;

use nonlinear_wire::{Attached, FileView, PageFile};
use rusqlite::{Connection, OptionalExtension, params};

use super::tree::{LIVE, find};
use crate::files::{On, Under, add_version, file_name, may_attach, whole};
use crate::sent::is_attached;
use crate::sizes::{PATH, at_most_if_any};
use crate::{Actor, CoreError, Ctx, Store, Tx};

/// Where a Markdown text names files of pages, as `/file/12`, and their numbers. The same words
/// in the address of an issue's file are something else.
pub fn file_addresses(text: &str) -> Vec<(Range<usize>, i64)> {
    const START: &str = "/file/";
    text.match_indices(START)
        .filter(|(at, _)| {
            let before = text[..*at].chars().next_back();
            before.is_none_or(|c| c.is_whitespace() || matches!(c, '(' | '<'))
        })
        .filter_map(|(at, _)| {
            let digits = &text[at + START.len()..];
            let end = digits
                .find(|c: char| !c.is_ascii_digit())
                .unwrap_or(digits.len());
            let id = digits[..end].parse().ok()?;
            Some((at..at + START.len() + end, id))
        })
        .collect()
}

/// The pages that have a file and aren't in the trash.
fn pages_with(c: &Connection, file: i64) -> Result<Vec<i64>, CoreError> {
    let mut q = c.prepare_cached(&format!(
        "{LIVE} SELECT p.id FROM live_pages p JOIN page_files f ON f.page_id=p.id
         WHERE f.attachment_id=?1 ORDER BY p.id"
    ))?;
    Ok(q.query_map([file], |r| r.get(0))?
        .collect::<Result<_, _>>()?)
}

/// Files that lose their last live page when these projects go into Trash.
pub(crate) fn files_only_in(projects: &str) -> String {
    format!(
        "{LIVE} SELECT f.attachment_id FROM page_files f JOIN live_pages p ON p.id=f.page_id
        GROUP BY f.attachment_id
        HAVING min(p.project_id IS NOT NULL AND p.project_id IN ({projects}))"
    )
}

/// The first page with this file that somebody may read.
pub(crate) fn readable_with(
    c: &Connection,
    ctx: &Ctx,
    file: i64,
    now: i64,
) -> Result<Option<i64>, CoreError> {
    for page in pages_with(c, file)? {
        match find(c, ctx, page, now, false) {
            Ok(_) => return Ok(Some(page)),
            Err(CoreError::NotFound(_)) => (),
            Err(error) => return Err(error),
        }
    }
    Ok(None)
}

/// A file that only pages have may be read by its hash with one of these pages.
pub(crate) fn readable_by_hash(
    c: &Connection,
    ctx: &Ctx,
    sha: &str,
    now: i64,
) -> Result<bool, CoreError> {
    let mut q = c.prepare_cached(
        "SELECT DISTINCT a.id FROM attachments a JOIN attachment_versions v ON v.attachment_id=a.id
         WHERE v.sha=?1 AND a.issue_id IS NULL AND a.trashed_at IS NULL",
    )?;
    for file in q.query_map([sha], |r| r.get(0))? {
        if readable_with(c, ctx, file?, now)?.is_some() {
            return Ok(true);
        }
    }
    Ok(false)
}

/// A page that begins to show a file of another page has it from now on, as long as whoever wrote
/// that may see the file. A number that only stands in the text opens nothing.
pub(super) fn may_bring(tx: &Tx, before: &str, text: &str) -> Result<Vec<i64>, CoreError> {
    let had: Vec<i64> = numbers(before).collect();
    let mut files = Vec::new();
    for file in numbers(text).filter(|id| !had.contains(id)) {
        if readable_with(tx.conn, tx.ctx, file, tx.now)?.is_some() {
            files.push(file);
        }
    }
    Ok(files)
}

pub(super) fn keep(c: &Connection, page: i64, files: &[i64]) -> Result<(), CoreError> {
    for file in files {
        c.execute(
            "INSERT OR IGNORE INTO page_files(page_id,attachment_id)
             SELECT ?1,id FROM attachments WHERE id=?2 AND emptied_at IS NULL",
            params![page, file],
        )?;
    }
    Ok(())
}

pub(super) fn numbers(text: &str) -> impl Iterator<Item = i64> {
    file_addresses(text).into_iter().map(|(_, id)| id)
}

/// All files of a page that aren't in the trash, also those that its text doesn't show now.
pub(super) fn files_of(c: &Connection, page: i64) -> Result<Vec<FileView>, CoreError> {
    crate::views::files_where(
        c,
        "a.id IN (SELECT attachment_id FROM page_files WHERE page_id=?1)",
        page,
    )
}

/// A file as an export needs it, in its newest version.
pub struct FileForExport {
    pub id: i64,
    pub name: String,
    pub sha: String,
}

pub(super) fn files_to_export(
    c: &Connection,
    page: i64,
    text: &str,
) -> Result<Vec<FileForExport>, CoreError> {
    let shown: Vec<i64> = numbers(text).collect();
    Ok(files_of(c, page)?
        .into_iter()
        .filter(|file| shown.contains(&file.id))
        .filter_map(|file| {
            Some(FileForExport {
                id: file.id,
                name: file.name,
                sha: file.versions.first()?.sha.clone(),
            })
        })
        .collect())
}

impl Store {
    /// Puts a file that was sent on a page. It is always one of its own, because every picture
    /// that somebody pastes has the same name. With `file` it is the next version of that one.
    /// The text of the page stays as it is: whoever attaches a file writes where it belongs.
    pub fn attach_to_page(
        &self,
        ctx: &Ctx,
        page: i64,
        name: &str,
        sha: &str,
        file: Option<i64>,
        from: Option<&str>,
    ) -> Result<Attached, CoreError> {
        may_attach(ctx)?;
        let named = file_name(name);
        let fits = at_most_if_any(PATH, from, "The path of a file", "Move it somewhere else.");
        let checked = self.checked(sha);
        let asked = (page, name, sha, file, from);
        let attached = self.write_naming(ctx, "attach_to_page", &asked, &[sha], |tx| {
            fits?;
            find(tx.conn, ctx, page, tx.now, true)?;
            let under = match file {
                Some(id) => next_version(tx, page, id)?,
                None => Under::New(named?),
            };
            let saved = whole(tx.conn, self.dir(), sha, checked)?;
            add_version(tx, self.dir(), On::Page(page), under, &saved, from)
        })?;
        let _ = self.without_history(|tx| is_attached(tx, sha));
        Ok(attached)
    }

    /// A file of a page, for the window, with a page that shows it.
    pub fn page_file(&self, ctx: &Ctx, id: i64) -> Result<PageFile, CoreError> {
        self.read(|c| {
            let page = readable_with(c, ctx, id, self.now())?.ok_or_else(|| no_file(id))?;
            let line = find(c, ctx, page, self.now(), false)?;
            let file = files_of(c, page)?.into_iter().find(|file| file.id == id);
            Ok(PageFile {
                file: file
                    .ok_or_else(|| CoreError::NotFound(format!("File number {id} is in Trash.")))?,
                page,
                name: line.name,
                project: line.project,
            })
        })
    }
}

fn no_file(id: i64) -> CoreError {
    CoreError::NotFound(format!("There is no file number {id}."))
}

/// A new version shows on every page with the file, so an agent has to be allowed to write all
/// of them.
fn next_version(tx: &Tx, page: i64, id: i64) -> Result<Under, CoreError> {
    let found: Option<(String, bool)> = tx
        .conn
        .query_row(
            "SELECT name,trashed_at IS NOT NULL FROM attachments JOIN page_files ON attachment_id=id
             WHERE id=?1 AND page_id=?2",
            [id, page],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let (name, trashed) = found.ok_or_else(|| no_file(id))?;
    if trashed {
        return Err(CoreError::NotFound(format!(
            "File {id} is in Trash. No new version was added. Restore the file first."
        )));
    }
    if tx.ctx.actor != Actor::Owner {
        for page in pages_with(tx.conn, id)? {
            find(tx.conn, tx.ctx, page, tx.now, true)?;
        }
    }
    Ok(Under::File(id, name))
}
