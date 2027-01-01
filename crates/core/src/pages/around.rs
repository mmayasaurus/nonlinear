//! What belongs to the pages without being one: the issues that link to a page, and the files of a
//! project.
use nonlinear_wire::{PageNamedIn, PageOnMap, PageReader, PageSource, ProjectFile};
use rusqlite::{Connection, params};

use super::{tree, write::linked_names};
use crate::views::shown;
use crate::{Actor, CoreError, Ctx, Store};

fn only_the_owner(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor == Actor::Owner {
        return Ok(());
    }
    Err(CoreError::Forbidden(
        "Only the owner's window shows this list.".into(),
    ))
}

/// Who read the page in the last ten minutes and is still signed on, with the issue each works on.
pub(super) fn readers(c: &Connection, page: i64, now: i64) -> Result<Vec<PageReader>, CoreError> {
    let mut q = c.prepare_cached(
        "SELECT crew.name,(SELECT t.prefix||'-'||i.number FROM claims JOIN issues i ON i.id=claims.issue_id
            JOIN teams t ON t.id=i.team_id WHERE claims.session_id=s.id AND claims.ended_at IS NULL
            ORDER BY claims.id DESC LIMIT 1) AS issue
        FROM page_reads r JOIN sessions s ON s.id=r.session_id JOIN crew ON crew.id=s.crew_id
        WHERE r.page_id=?1 AND r.at>=?2 AND s.ended_at IS NULL ORDER BY issue IS NULL,r.at DESC",
    )?;
    let mut readers: Vec<PageReader> = Vec::new();
    for reader in q.query_map(params![page, now - 600_000], |r| {
        Ok(PageReader {
            name: r.get(0)?,
            issue: r.get(1)?,
        })
    })? {
        let reader = reader?;
        if readers.iter().all(|one| one.name != reader.name) {
            readers.push(reader);
        }
    }
    Ok(readers)
}

/// The first words of a page that are no title, without the signs around them.
pub(crate) fn first_sentence(text: &str) -> (String, std::ops::Range<usize>) {
    let mut in_code = false;
    let mut next = 0;
    for line in text.split_inclusive('\n') {
        let start = next;
        next += line.len();
        let line = line.trim();
        if line.starts_with("```") || line.starts_with("~~~") {
            in_code = !in_code;
            continue;
        }
        let words = line.trim_start_matches(['>', '-', '*', '+', ' ']);
        if in_code || words.is_empty() || words.starts_with(['#', '|', '!', '<']) {
            continue;
        }
        let words = match words
            .strip_prefix("[!")
            .and_then(|rest| rest.split_once(']'))
        {
            Some((_, title)) => title.trim_start_matches(['+', '-']).trim(),
            None => words,
        };
        let plain: String = words.replace(['*', '_', '`', '[', ']'], "");
        let end = plain
            .char_indices()
            .find_map(|(at, c)| {
                let end = at + c.len_utf8();
                (matches!(c, '。' | '！' | '？')
                    || matches!(c, '.' | '!' | '?')
                        && plain[end..].starts_with(char::is_whitespace))
                .then_some(end)
            })
            .unwrap_or(plain.len());
        let short: String = plain[..end].chars().take(200).collect();
        if !short.trim().is_empty() {
            return (short.trim().to_owned(), start..next);
        }
    }
    (String::new(), 0..0)
}

/// Index the texts that already exist when the table is added, including those in the trash.
pub(crate) fn index_issue_pages(tx: &rusqlite::Transaction) -> rusqlite_migration::HookResult {
    for (table, column, text) in [
        ("issues", "issue_id", "description"),
        ("comments", "comment_id", "body"),
        ("messages", "message_id", "body"),
        ("notes", "note_id", "body"),
        ("note_replies", "reply_id", "body"),
    ] {
        let mut q = tx.prepare(&format!(
            "SELECT id,{text} FROM {table} WHERE instr({text},'[[')>0"
        ))?;
        let mut rows = q.query([])?;
        while let Some(row) = rows.next()? {
            text_links(tx, column, row.get(0)?, &row.get::<_, String>(1)?)?;
        }
    }
    Ok(())
}

fn source_of(source: PageSource) -> (&'static str, i64) {
    match source {
        PageSource::Comment(id) => ("comment_id", id),
        PageSource::Message(id) => ("message_id", id),
        PageSource::Note(id) => ("note_id", id),
        PageSource::Reply(id) => ("reply_id", id),
    }
}

/// Messages, notes and replies never change once saved.
pub(crate) fn link_text(c: &Connection, source: PageSource, text: &str) -> rusqlite::Result<()> {
    if !text.contains("[[") {
        return Ok(());
    }
    let (column, id) = source_of(source);
    text_links(c, column, id, text)
}

pub(crate) fn issue_links(
    c: &Connection,
    issue: i64,
    comment: Option<i64>,
    text: &str,
) -> rusqlite::Result<()> {
    let (column, id) = comment.map_or(("issue_id", issue), |id| ("comment_id", id));
    text_links(c, column, id, text)
}

/// Keep the target of every link still in this text. A new use of the title can point elsewhere.
fn text_links(c: &Connection, column: &'static str, id: i64, text: &str) -> rusqlite::Result<()> {
    // Upgrade tests also write issues with the schema of an earlier release.
    #[cfg(test)]
    if !c.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name='text_page_links')",
        [],
        |r| r.get::<_, bool>(0),
    )? {
        return Ok(());
    }
    let names = linked_names(text);
    if matches!(column, "issue_id" | "comment_id") {
        c.prepare_cached(&format!(
            "DELETE FROM text_page_links WHERE {column}=?1
             AND name NOT IN (SELECT value FROM json_each(?2))"
        ))?
        .execute(params![id, serde_json::json!(names).to_string()])?;
    }
    if names.is_empty() {
        return Ok(());
    }
    let mut add = c.prepare_cached(&format!(
        "{} INSERT OR IGNORE INTO text_page_links({column},name,to_page)
         VALUES(?1,?2,(SELECT CASE WHEN count(*)=1 THEN min(id) END FROM live_pages WHERE name=?2))",
        tree::LIVE
    ))?;
    for name in names {
        add.execute(params![id, name])?;
    }
    Ok(())
}

/// The original link still points at the same page after a rename. Callers
/// that show a page to an agent must check that the agent can see it now.
pub(crate) fn linked_pages(
    c: &Connection,
    issue: i64,
) -> Result<Vec<(Option<i64>, String, i64)>, CoreError> {
    let mut q = c.prepare_cached(
        "SELECT l.comment_id,l.name,l.to_page FROM text_page_links l
         WHERE l.issue_id=?1 AND l.to_page IS NOT NULL
         UNION ALL SELECT l.comment_id,l.name,l.to_page FROM comments c
         JOIN text_page_links l ON l.comment_id=c.id
         WHERE c.issue_id=?1 AND l.to_page IS NOT NULL AND c.trashed_at IS NULL",
    )?;
    let rows = q.query_map([issue], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

impl Store {
    /// The issues that link to a page by its title, in the description or in a comment. The newest
    /// first.
    pub fn page_named_in(&self, ctx: &Ctx, page: i64) -> Result<Vec<PageNamedIn>, CoreError> {
        only_the_owner(ctx)?;
        self.read(|c| {
            tree::find(c, ctx, page, self.now(), false)?;
            let mut q = c.prepare_cached(
                "SELECT DISTINCT i.id,t.prefix||'-'||i.number,i.title,s.kind
                 FROM text_page_links l LEFT JOIN comments c ON c.id=l.comment_id
                 JOIN issues i ON i.id=coalesce(l.issue_id,c.issue_id)
                 JOIN teams t ON t.id=i.team_id JOIN statuses s ON s.id=i.status_id
                 WHERE l.to_page=?1 AND i.trashed_at IS NULL AND t.trashed_at IS NULL AND c.trashed_at IS NULL
                 ORDER BY i.id DESC",
            )?;
            let rows = q.query_map([page], |r| Ok(PageNamedIn {
                issue: r.get(1)?, title: r.get(2)?, status_kind: r.get(3)?,
            }))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// For the map of the pages: how each begins, and how many pages and issues link to it.
    pub fn pages_map(&self, ctx: &Ctx, project: Option<i64>) -> Result<Vec<PageOnMap>, CoreError> {
        only_the_owner(ctx)?;
        self.read(|c| {
            let mut q = c.prepare_cached(&format!(
                "{} SELECT p.id,t.text,
                   (SELECT count(*) FROM page_links l JOIN live_pages f ON f.id=l.page_id WHERE l.to_page=p.id)
                   + (SELECT count(DISTINCT coalesce(l.issue_id,c.issue_id)) FROM text_page_links l
                      LEFT JOIN comments c ON c.id=l.comment_id AND c.trashed_at IS NULL
                      JOIN issues i ON i.id=coalesce(l.issue_id,c.issue_id) JOIN teams m ON m.id=i.team_id
                      WHERE l.to_page=p.id AND i.trashed_at IS NULL AND m.trashed_at IS NULL)
                 FROM live_pages p JOIN page_versions v ON v.page_id=p.id AND v.version=p.current_version
                 JOIN page_texts t USING(sha) WHERE p.project_id IS ?1",
                tree::LIVE
            ))?;
            let rows = q.query_map([project], |r| {
                Ok(PageOnMap {
                    id: r.get(0)?,
                    begins: first_sentence(&r.get::<_, String>(1)?).0,
                    links: r.get(2)?,
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// The owner’s window resolves old titles by number, even if a different page has that title now.
    pub fn issue_page_links(
        &self,
        ctx: &Ctx,
        id: &str,
    ) -> Result<Vec<(Option<i64>, String, i64)>, CoreError> {
        only_the_owner(ctx)?;
        self.read(|c| {
            let issue = crate::issues::find_issue(c, id)?.id;
            linked_pages(c, issue)
        })
    }

    pub fn text_page_links(
        &self,
        ctx: &Ctx,
        source: PageSource,
    ) -> Result<Vec<(String, i64)>, CoreError> {
        only_the_owner(ctx)?;
        let (column, id) = source_of(source);
        self.read(|c| {
            let mut q = c.prepare_cached(&format!(
                "SELECT name,to_page FROM text_page_links WHERE {column}=?1 AND to_page IS NOT NULL"
            ))?;
            let rows = q.query_map([id], |r| Ok((r.get(0)?, r.get(1)?)))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// The files on the issues of one project, or of every project. The newest first.
    pub fn project_files(
        &self,
        ctx: &Ctx,
        project: Option<i64>,
    ) -> Result<Vec<ProjectFile>, CoreError> {
        only_the_owner(ctx)?;
        self.read(|c| {
            let mut q = c.prepare_cached(
                "SELECT a.id,a.name,t.prefix||'-'||i.number,i.project_id,v.author,v.at,v.version
                FROM attachments a JOIN issues i ON i.id=a.issue_id JOIN teams t ON t.id=i.team_id
                JOIN projects p ON p.id=i.project_id JOIN attachment_versions v ON v.attachment_id=a.id
                WHERE a.trashed_at IS NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL AND p.trashed_at IS NULL
                  AND v.version=(SELECT max(version) FROM attachment_versions WHERE attachment_id=a.id)
                  AND (?1 IS NULL OR i.project_id=?1) ORDER BY v.at DESC,a.id DESC",
            )?;
            let mut rows = q.query([project])?;
            let mut files = Vec::new();
            while let Some(r) = rows.next()? {
                let author: String = r.get(4)?;
                files.push(ProjectFile {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    issue: r.get(2)?,
                    project: r.get(3)?,
                    author_is_person: author.starts_with("person:"),
                    author: shown(c, author)?,
                    at: r.get(5)?,
                    versions: r.get(6)?,
                });
            }
            Ok(files)
        })
    }
}
