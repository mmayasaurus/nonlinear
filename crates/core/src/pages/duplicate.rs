//! A second page like one that is there, with the pages inside it.
use std::collections::HashSet;

use nonlinear_wire::{name_key, pasted::TITLE_LIMIT};
use rusqlite::params;

use super::place::put;
use super::tree::find;
use super::write::{save, version};
use crate::{Actor, CoreError, Ctx, Store, Tx};

impl Store {
    /// Copies the text of a page as it is saved now, its files and who may see it, and the same for
    /// all pages in it. Each copy has a name of its own, so that every link by a name still leads
    /// to where it led. Gives back the number of the first one, which stands below its original.
    pub fn duplicate_page(&self, ctx: &Ctx, page: i64) -> Result<i64, CoreError> {
        self.write(ctx, "duplicate_page", &page, |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden(
                    "Ask the owner to duplicate the page.".into(),
                ));
            }
            let line = find(tx.conn, ctx, page, tx.now, false)?;
            // Read before the first copy: with that one there would always be another.
            let inside = below(tx, page)?;
            let first = copy(tx, page, line.parent)?;
            let mut made = vec![(page, first)];
            for (id, parent) in inside {
                let Some((_, to)) = made.iter().find(|(from, _)| *from == parent) else {
                    continue;
                };
                let copy = copy(tx, id, Some(*to))?;
                made.push((id, copy));
            }
            let next = super::place::next_to(tx.conn, page)?;
            if next != Some(first) {
                put(tx, first, line.parent, next, None)?;
            }
            Ok(first)
        })
    }
}

/// All pages inside one that aren't in the trash, each with the one it lies in. Those further out
/// come first.
fn below(tx: &Tx, page: i64) -> Result<Vec<(i64, i64)>, CoreError> {
    let mut q = tx.conn.prepare(
        "WITH RECURSIVE inside(id,parent,depth) AS (
            SELECT id,parent_id,1 FROM pages WHERE parent_id=?1 AND trashed_at IS NULL
            UNION ALL SELECT p.id,p.parent_id,depth+1 FROM pages p JOIN inside ON p.parent_id=inside.id
            WHERE p.trashed_at IS NULL)
         SELECT inside.id,inside.parent FROM inside JOIN pages USING(id) ORDER BY depth,position,inside.id",
    )?;
    Ok(q.query_map([page], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?)
}

fn copy(tx: &Tx, page: i64, parent: Option<i64>) -> Result<i64, CoreError> {
    let c = tx.conn;
    let name: String = c.query_row("SELECT name FROM pages WHERE id=?1", [page], |r| r.get(0))?;
    let mut names = c.prepare_cached("SELECT name FROM pages WHERE emptied_at IS NULL")?;
    // As a link finds them, for which big and small letters are the same.
    let taken: HashSet<String> = names
        .query_map([], |r| Ok(name_key(&r.get::<_, String>(0)?)))?
        .collect::<Result<_, _>>()?;
    let called = (1..)
        .map(|number| {
            let end = match number {
                1 => " copy".into(),
                _ => format!(" copy {number}"),
            };
            let room = TITLE_LIMIT - end.chars().count();
            let begin: String = name.chars().take(room).collect();
            format!("{}{end}", begin.trim_end())
        })
        .find(|called| !taken.contains(&name_key(called)))
        .unwrap_or_default();
    let text = version(c, page, None)?.text;
    c.execute(
        "INSERT INTO pages(project_id,parent_id,name,position,owner,access,created_by,created_at)
         SELECT project_id,?2,?3,position,'owner',access,'owner',?4 FROM pages WHERE id=?1",
        params![page, parent, called, tx.now],
    )?;
    let id = c.last_insert_rowid();
    save(tx, id, None, &text, "written", 0)?;
    // Agents can do the same with it: suggest, and decide on suggestions.
    c.execute(
        "INSERT INTO settings(key,value) SELECT its.name||?2,s.value
         FROM (SELECT 'page.suggest.' AS name UNION ALL SELECT 'page.decide.'
             UNION ALL SELECT 'page.only.') its JOIN settings s ON s.key=its.name||?1",
        params![page, id],
    )?;
    // A link leads where the original's leads, also if that page has another name by now.
    c.execute(
        "UPDATE page_links SET to_page=coalesce((SELECT o.to_page FROM page_links o
           WHERE o.page_id=?1 AND o.name=page_links.name), to_page) WHERE page_id=?2",
        params![page, id],
    )?;
    // The files that the original has, and no other one that its text only names.
    c.execute("DELETE FROM page_files WHERE page_id=?1", [id])?;
    c.execute(
        "INSERT INTO page_files(page_id,attachment_id) SELECT ?2,attachment_id FROM page_files WHERE page_id=?1",
        params![page, id],
    )?;
    Ok(id)
}
