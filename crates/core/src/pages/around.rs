//! What belongs to the pages without being one: the issues that link to a page, and the files of a
//! project.
use nonlinear_wire::{PageNamedIn, PageReader, ProjectFile};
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

/// Index the texts that already exist when the table is added, including those in the trash.
pub(crate) fn index_issue_pages(tx: &rusqlite::Transaction) -> rusqlite_migration::HookResult {
    let mut q = tx.prepare(
        "SELECT id,NULL,description FROM issues WHERE instr(description,'[[')>0
         UNION ALL SELECT issue_id,id,body FROM comments WHERE instr(body,'[[')>0",
    )?;
    let mut rows = q.query([])?;
    while let Some(row) = rows.next()? {
        issue_links(tx, row.get(0)?, row.get(1)?, &row.get::<_, String>(2)?)?;
    }
    Ok(())
}

/// Keep the target of every link still in this text. A new use of the title can point elsewhere.
pub(crate) fn issue_links(
    c: &Connection,
    issue: i64,
    comment: Option<i64>,
    text: &str,
) -> rusqlite::Result<()> {
    // Upgrade tests also write issues with the schema of an earlier release.
    #[cfg(test)]
    if !c.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name='issue_page_links')",
        [],
        |r| r.get::<_, bool>(0),
    )? {
        return Ok(());
    }
    let names = linked_names(text);
    c.prepare_cached(
        "DELETE FROM issue_page_links WHERE issue_id=?1 AND comment_id IS ?2
         AND name NOT IN (SELECT value FROM json_each(?3))",
    )?
    .execute(params![
        issue,
        comment,
        serde_json::json!(names).to_string()
    ])?;
    if names.is_empty() {
        return Ok(());
    }
    let mut add = c.prepare_cached(&format!(
        "{} INSERT OR IGNORE INTO issue_page_links(issue_id,comment_id,name,to_page)
         VALUES(?1,?2,?3,(SELECT CASE WHEN count(*)=1 THEN min(id) END FROM live_pages WHERE name=?3))",
        tree::LIVE
    ))?;
    for name in names {
        add.execute(params![issue, comment, name])?;
    }
    Ok(())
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
                 FROM issue_page_links l JOIN issues i ON i.id=l.issue_id
                 JOIN teams t ON t.id=i.team_id JOIN statuses s ON s.id=i.status_id
                 LEFT JOIN comments c ON c.id=l.comment_id
                 WHERE l.to_page=?1 AND i.trashed_at IS NULL AND t.trashed_at IS NULL AND c.trashed_at IS NULL
                 ORDER BY i.id DESC",
            )?;
            let rows = q.query_map([page], |r| Ok(PageNamedIn {
                issue: r.get(1)?, title: r.get(2)?, status_kind: r.get(3)?,
            }))?;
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
            let mut q = c.prepare_cached(
                "SELECT l.comment_id,l.name,l.to_page FROM issue_page_links l
                 LEFT JOIN comments c ON c.id=l.comment_id
                 WHERE l.issue_id=?1 AND l.to_page IS NOT NULL AND c.trashed_at IS NULL",
            )?;
            let rows = q.query_map([issue], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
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
