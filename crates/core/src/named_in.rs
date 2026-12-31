//! Where an issue is named. Keep the numbers of the two rows, so a move or a new
//! prefix changes neither end. Like search, keep the index while a text is in the trash.

use std::collections::{BTreeMap, BTreeSet};

use comrak::{Arena, Options, nodes::NodeValue, parse_document};
use nonlinear_wire::NamedIn;
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::issues::{find_issue, known_issue};
use crate::pull_ids::{ids, seen};
use crate::pull_text::in_sight;
use crate::store::newest_event;
use crate::undo_rules::events_of_step;
use crate::{Actor, CoreError, Ctx, Ms, Store, Tx};

/// Read each text separately. An unfinished code block only hides the rest of its own text.
fn count(text: &str, names: &mut BTreeMap<String, u32>) {
    if text.contains('-') {
        for (_, name) in ids(&seen(&in_sight(text))) {
            *names.entry(name.id()).or_default() += 1;
        }
    }
    // Pull requests only count visible words. Here a link can itself name
    // an issue, even when the writer called it "the bug".
    if !text.contains("/issue/") || !text.contains('[') {
        return;
    }
    let arena = Arena::new();
    let mut options = Options::default();
    options.extension.table = true;
    options.extension.footnotes = true;
    let page = parse_document(&arena, text, &options);
    for node in page.descendants() {
        let data = node.data();
        let NodeValue::Link(link) = &data.value else {
            continue;
        };
        let Some(target) = link.url.strip_prefix("/issue/") else {
            continue;
        };
        let Some((0, name)) = ids(target).next() else {
            continue;
        };
        if name.number.len() > 16
            || !name.id().eq_ignore_ascii_case(target)
            || node.ancestors().any(|n| {
                matches!(
                    n.data().value,
                    NodeValue::BlockQuote | NodeValue::FootnoteDefinition(_)
                )
            })
        {
            continue;
        }
        // A number already counted in the label names the same issue once.
        if !node.descendants().any(
            |n| matches!(&n.data().value, NodeValue::Text(t) if ids(t).any(|(_, id)| id == name)),
        ) {
            *names.entry(name.id()).or_default() += 1;
        }
    }
}

pub(crate) fn issue(conn: &Connection, from: i64) -> Result<(), CoreError> {
    let mut names = BTreeMap::new();
    let mut texts = conn.prepare_cached(
        "SELECT description,1 FROM issues WHERE id = ?1
         UNION ALL SELECT text,0 FROM done_means WHERE issue_id = ?1
         UNION ALL SELECT answer,0 FROM asks WHERE issue_id = ?1 AND answer IS NOT NULL",
    )?;
    let mut rows = texts.query([from])?;
    while let Some(row) = rows.next()? {
        let text: String = row.get(0)?;
        if row.get::<_, bool>(1)? {
            crate::pages::issue_links(conn, from, None, &text)?;
        }
        count(&text, &mut names);
    }
    conn.prepare_cached("DELETE FROM named WHERE from_issue = ?1 AND comment_id IS NULL")?
        .execute([from])?;
    save(conn, from, None, names, None)
}

pub(crate) fn comment(
    conn: &Connection,
    from: i64,
    comment: i64,
    body: &str,
    at: Ms,
) -> Result<(), CoreError> {
    let mut names = BTreeMap::new();
    crate::pages::issue_links(conn, from, Some(comment), body)?;
    count(body, &mut names);
    conn.prepare_cached("DELETE FROM named WHERE comment_id = ?1")?
        .execute([comment])?;
    save(conn, from, Some(comment), names, Some(at))
}

fn save(
    conn: &Connection,
    from: i64,
    comment: Option<i64>,
    names: BTreeMap<String, u32>,
    at: Option<Ms>,
) -> Result<(), CoreError> {
    for (name, times) in names {
        let to = match known_issue(conn, &name) {
            Ok((found, _)) => found.id,
            Err(CoreError::NotFound(_) | CoreError::Invalid(_)) => continue,
            Err(error) => return Err(error),
        };
        if from != to {
            conn.prepare_cached(
                "INSERT INTO named(from_issue, comment_id, to_issue, times, named_at)
                 SELECT ?1, ?2, id, ?4, coalesce(?5, (SELECT updated_at FROM issues WHERE id = ?1))
                 FROM issues WHERE id = ?3 AND emptied_at IS NULL",
            )?
            .execute(params![from, comment, to, times, at])?;
        }
    }
    Ok(())
}

/// Earlier batches may have named a number that only this batch supplies. Search
/// narrows the texts to read again. Only the ordinary reader decides what counts.
pub(crate) fn imported(
    conn: &Connection,
    mut written: BTreeSet<i64>,
    names: &[String],
) -> Result<(), CoreError> {
    let mut comments = BTreeSet::new();
    for group in names.chunks(50) {
        if let Some(query) = crate::search::any_of_every(group) {
            let mut found = conn.prepare_cached(
                "SELECT kind, ref FROM search WHERE search MATCH ?1 AND kind IN ('issue','comment')"
            )?;
            let mut rows = found.query([query])?;
            while let Some(row) = rows.next()? {
                let id: i64 = row.get(1)?;
                if row.get::<_, String>(0)? == "issue" {
                    written.insert(id);
                } else {
                    comments.insert(id);
                }
            }
        }
    }
    for id in written {
        issue(conn, id)?;
    }
    for id in comments {
        let (from, body, at): (i64, String, Ms) = conn
            .prepare_cached("SELECT issue_id, body, at FROM comments WHERE id = ?1")?
            .query_row([id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        comment(conn, from, id, &body, at)?;
    }
    Ok(())
}

pub(crate) enum For {
    Page,
    Expanded,
    Brief,
}

/// Count only what the reader can see. The brief budgets its own text, so give it every tie.
pub(crate) fn read(
    conn: &Connection,
    issue: i64,
    crew: Option<i64>,
    for_what: For,
) -> Result<(Vec<NamedIn>, u32, u32), CoreError> {
    let (ties_only, limit) = match for_what {
        For::Page => (false, 50),
        For::Expanded => (false, 500),
        For::Brief => (true, -1),
    };
    let mut statement = conn.prepare_cached(&format!(
        "WITH mentions AS (
           SELECT n.from_issue AS source, sum(n.times) AS times,
                  min(i.outside OR coalesce(c.outside, 0)) AS outside, max(n.named_at) AS newest, max(n.rowid) AS last
           FROM named n
           JOIN issues i ON i.id = n.from_issue
           JOIN teams t ON t.id = i.team_id
           LEFT JOIN comments c ON c.id = n.comment_id
           WHERE n.to_issue = ?1 AND i.trashed_at IS NULL AND t.trashed_at IS NULL
             AND c.trashed_at IS NULL AND {teams}
           GROUP BY n.from_issue
         ), shown AS (
           SELECT *, NOT outside AND
             (SELECT t.related_by_name FROM issues i JOIN teams t ON t.id = i.team_id WHERE i.id = ?1)
             AND NOT EXISTS(SELECT 1 FROM not_related WHERE from_issue = source AND to_issue = ?1) AS related
           FROM mentions
           WHERE NOT EXISTS(SELECT 1 FROM relations WHERE from_id = source AND to_id = ?1 AND kind = 'related')
             AND NOT EXISTS(SELECT 1 FROM relations WHERE from_id = ?1 AND to_id = source AND kind = 'related')
         ), ranked AS (
           SELECT *, count(*) OVER () AS total, sum(related) OVER () AS tied,
                  row_number() OVER (PARTITION BY related ORDER BY newest DESC, last DESC) AS place
           FROM shown WHERE NOT ?3 OR related
         ), page AS (
           -- Keep the first five under Named in even when there are many ties.
           SELECT * FROM ranked ORDER BY place <= 5 DESC, related DESC, newest DESC, last DESC LIMIT ?4
         )
         SELECT t.prefix || '-' || i.number, i.title, s.name, s.kind,
                EXISTS(SELECT 1 FROM imported_ids WHERE kind='status' AND ours=s.id),
                page.times, page.outside, page.related, page.total, page.tied
         FROM page JOIN issues i ON i.id = source JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id ORDER BY related DESC, newest DESC, last DESC",
        teams = crate::views::VISIBLE_TEAMS
    ))?;
    let mut rows = statement.query(params![issue, crew, ties_only, limit])?;
    let (mut lines, mut total, mut tied) = (Vec::new(), 0, 0);
    while let Some(row) = rows.next()? {
        lines.push(NamedIn {
            id: row.get(0)?,
            title: row.get(1)?,
            status: row.get(2)?,
            status_kind: row.get(3)?,
            status_outside: row.get(4)?,
            times: row.get(5)?,
            outside: row.get(6)?,
            related: row.get(7)?,
        });
        total = row.get(8)?;
        tied = row.get(9)?;
    }
    Ok((lines, total, tied))
}

impl Store {
    /// One answer replaces the short list so an edit cannot shift a line between pages.
    pub fn named_in(&self, id: &str) -> Result<Vec<NamedIn>, CoreError> {
        self.read(|conn| Ok(read(conn, find_issue(conn, id)?.id, None, For::Expanded)?.0))
    }

    pub fn not_related(&self, ctx: &Ctx, from: &str, to: &str) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can take this tie away.".into(),
            ));
        }
        self.write(ctx, "not_related", &(from, to), |tx| {
            let since = newest_event(tx.conn)?;
            let source = find_issue(tx.conn, from)?;
            let target = find_issue(tx.conn, to)?;
            if !tx.conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM named n LEFT JOIN comments c ON c.id = n.comment_id
                 WHERE n.from_issue = ?1 AND n.to_issue = ?2 AND c.trashed_at IS NULL)",
                [source.id, target.id],
                |r| r.get::<_, bool>(0),
            )? {
                return Err(CoreError::Invalid(format!(
                    "{} no longer names {}. Look at the issue again.",
                    source.name, target.name
                )));
            }
            except(tx, source.id, target.id, true)?;
            events_of_step(tx.conn, since)
        })
    }
}

/// Only the owner's choice has a line in the history. The list itself never does.
pub(crate) fn except(tx: &Tx, from: i64, to: i64, away: bool) -> Result<(), CoreError> {
    let sql = if away {
        "INSERT OR IGNORE INTO not_related(from_issue, to_issue) VALUES(?1, ?2)"
    } else {
        "DELETE FROM not_related WHERE from_issue = ?1 AND to_issue = ?2"
    };
    if tx.conn.execute(sql, [from, to])? != 0 {
        let choice = json!({"from": from, "name": crate::issues::issue_name(tx.conn, from)?});
        let (before, after) = if away {
            (Value::Null, choice)
        } else {
            (choice, Value::Null)
        };
        tx.event("issue.not_related", Some(to), before, after)?;
    }
    Ok(())
}
