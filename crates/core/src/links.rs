//! Web links on an issue. Ties to other issues are in relations.
use crate::issues::{find_issue, one_line, touch};
use crate::sizes::{LINE, SHORTER, at_most};
use crate::views::shown;
use crate::{Actor, CoreError, Ctx, Store, WebLink};
use serde_json::{Value, json};

pub(crate) fn check(url: &str, title: &str) -> Result<(), CoreError> {
    one_line(title, "A link's title")?;
    one_line(url, "A web address")?;
    at_most(LINE, title, "A link's title", SHORTER)?;
    let host = url
        .split_once("://")
        .filter(|(scheme, _)| matches!(*scheme, "https" | "http"))
        .and_then(|(_, rest)| rest.split(['/', '?', '#']).next());
    if host.is_none_or(|h| h.is_empty() || h.contains('@'))
        || url.contains(char::is_whitespace)
        || url.contains('\\')
        || url.len() > 8192
    {
        return Err(CoreError::Invalid(
            "Use a web address starting with https:// or http://, without a sign-in.".into(),
        ));
    }
    Ok(())
}

impl Store {
    pub fn add_link(
        &self,
        ctx: &Ctx,
        issue: &str,
        url: &str,
        title: &str,
    ) -> Result<i64, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can add a link.".into(),
            ));
        }
        check(url, title)?;
        self.write(ctx, "add_link", &(issue, url, title), |tx| {
            let issue = find_issue(tx.conn, issue)?.id;
            if tx.conn.execute(
                "INSERT INTO links(issue_id,url,title,author,at) VALUES(?1,?2,?3,?4,?5)
                ON CONFLICT DO NOTHING",
                (issue, url, title, ctx.actor.author()?, tx.now),
            )? == 0
            {
                let (id, title, trashed): (i64, String, bool) = tx.conn.query_row(
                    "SELECT id, title, trashed_at IS NOT NULL FROM links
                     WHERE issue_id=?1 AND url=?2 AND emptied_at IS NULL",
                    (issue, url),
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )?;
                if trashed {
                    let event = crate::trash_list::who_put_it_there(tx.conn)?
                        .get(&(crate::TrashKind::Link, id))
                        .map_or(0, |(event, _)| *event);
                    return Err(CoreError::LinkInTrash { id, event, title });
                }
                return Err(CoreError::Invalid(
                    "This link is already on the issue. Look under Web links.".into(),
                ));
            }
            let id = tx.conn.last_insert_rowid();
            touch(tx, issue)?;
            tx.event("link.add", Some(issue), Value::Null, json!({"link":id}))?;
            Ok(id)
        })
    }

    pub fn links(&self, issue: &str) -> Result<Vec<WebLink>, CoreError> {
        self.read(|conn| {
            let issue = find_issue(conn, issue)?.id;
            let mut statement = conn.prepare(
                "SELECT id,url,title,subtitle,author,at,outside FROM links
                WHERE issue_id=?1 AND trashed_at IS NULL ORDER BY at,id",
            )?;
            let mut rows = statement.query([issue])?;
            let mut links = Vec::new();
            while let Some(row) = rows.next()? {
                links.push(WebLink {
                    id: row.get(0)?,
                    url: row.get(1)?,
                    title: row.get(2)?,
                    subtitle: row.get(3)?,
                    author: shown(conn, row.get(4)?)?,
                    at: row.get(5)?,
                    outside: row.get(6)?,
                });
            }
            Ok(links)
        })
    }
}
