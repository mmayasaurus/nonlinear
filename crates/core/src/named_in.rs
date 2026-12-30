//! Where an issue is named. Keep the numbers of the two rows, so a move or a new
//! prefix changes neither end. Like search, keep the index while a text is in the trash.

use std::collections::BTreeMap;

use nonlinear_wire::NamedIn;
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::issues::{find_issue, known_issue};
use crate::pull_ids::{ids, seen};
use crate::pull_text::in_sight;
use crate::store::newest_event;
use crate::undo_rules::events_of_step;
use crate::{Actor, CoreError, Ctx, Store, Tx};

/// Read each text separately. An unfinished code block only hides the rest of its own text.
fn count(text: &str, names: &mut BTreeMap<String, u32>) {
    if text.contains('-') {
        for (_, name) in ids(&seen(&in_sight(text))) {
            *names.entry(name.id()).or_default() += 1;
        }
    }
}

pub(crate) fn issue(conn: &Connection, from: i64) -> Result<(), CoreError> {
    let mut names = BTreeMap::new();
    let mut texts = conn.prepare_cached(
        "SELECT description FROM issues WHERE id = ?1
         UNION ALL SELECT text FROM done_means WHERE issue_id = ?1
         UNION ALL SELECT answer FROM asks WHERE issue_id = ?1 AND answer IS NOT NULL",
    )?;
    let mut rows = texts.query([from])?;
    while let Some(row) = rows.next()? {
        count(&row.get::<_, String>(0)?, &mut names);
    }
    conn.prepare_cached("DELETE FROM named WHERE from_issue = ?1 AND comment_id IS NULL")?
        .execute([from])?;
    save(conn, from, None, names)
}

pub(crate) fn comment(
    conn: &Connection,
    from: i64,
    comment: i64,
    body: &str,
) -> Result<(), CoreError> {
    let mut names = BTreeMap::new();
    count(body, &mut names);
    conn.prepare_cached("DELETE FROM named WHERE comment_id = ?1")?
        .execute([comment])?;
    save(conn, from, Some(comment), names)
}

fn save(
    conn: &Connection,
    from: i64,
    comment: Option<i64>,
    names: BTreeMap<String, u32>,
) -> Result<(), CoreError> {
    for (name, times) in names {
        let to = match known_issue(conn, &name) {
            Ok((found, _)) => found.id,
            Err(CoreError::NotFound(_) | CoreError::Invalid(_)) => continue,
            Err(error) => return Err(error),
        };
        if from != to {
            conn.prepare_cached(
                "INSERT INTO named(from_issue, comment_id, to_issue, times)
                 SELECT ?1, ?2, id, ?4 FROM issues WHERE id = ?3 AND emptied_at IS NULL",
            )?
            .execute(params![from, comment, to, times])?;
        }
    }
    Ok(())
}

/// Apply the team's choice and the reader's teams before counting or taking the first 50.
/// Only the rows that will be sent need their titles and statuses.
pub(crate) fn read(
    conn: &Connection,
    issue: i64,
    crew: Option<i64>,
    after: Option<i64>,
    limit: u32,
) -> Result<(Vec<NamedIn>, u32, u32), CoreError> {
    let mut statement = conn.prepare_cached(&format!(
        "WITH mentions AS (
           SELECT n.from_issue AS source, sum(n.times) AS times,
                  max(i.outside OR coalesce(c.outside, 0)) AS outside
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
         ), page AS (
           -- Give both headings their first lines even when one has hundreds more.
           SELECT *, count(*) OVER () AS total, sum(related) OVER () AS tied,
                  row_number() OVER (PARTITION BY related ORDER BY source) AS place
           FROM shown ORDER BY place, source LIMIT ?4 OFFSET ?3
         )
         SELECT t.prefix || '-' || i.number, i.title, s.name, s.kind,
                EXISTS(SELECT 1 FROM imported_ids WHERE kind='status' AND ours=s.id),
                page.times, page.outside, page.related, page.total, page.tied
         FROM page JOIN issues i ON i.id = source JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id ORDER BY place, source",
        teams = crate::views::VISIBLE_TEAMS
    ))?;
    let mut number = after.unwrap_or_default().max(0);
    let mut rows = statement.query(params![issue, crew, number, limit.min(50)])?;
    let (mut lines, mut total, mut tied) = (Vec::new(), 0, 0);
    while let Some(row) = rows.next()? {
        number += 1;
        lines.push(NamedIn {
            id: row.get(0)?,
            title: row.get(1)?,
            status: row.get(2)?,
            status_kind: row.get(3)?,
            status_outside: row.get(4)?,
            times: row.get(5)?,
            outside: row.get(6)?,
            related: row.get(7)?,
            number,
        });
        total = row.get(8)?;
        tied = row.get(9)?;
    }
    Ok((lines, total, tied))
}

impl Store {
    /// More lines for the owner's window.
    pub fn named_in(
        &self,
        id: &str,
        after: Option<i64>,
        limit: u32,
    ) -> Result<Vec<NamedIn>, CoreError> {
        self.read(|conn| Ok(read(conn, find_issue(conn, id)?.id, None, after, limit)?.0))
    }

    pub fn not_related(&self, ctx: &Ctx, from: &str, to: &str) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can take away a relation made by a mention.".into(),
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
