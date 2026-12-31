//! One active mark per author, emoji and target. It never changes the issue's order.
use nonlinear_wire::{InboxKind, React, Reaction};
use rusqlite::{Connection, params};
use serde_json::{Value, json};
use unicode_segmentation::UnicodeSegmentation;

use crate::inbox::{self, About};
use crate::{Actor, CoreError, Ctx, Store};

impl Store {
    pub fn react(&self, ctx: &Ctx, change: React) -> Result<bool, CoreError> {
        self.write(ctx, "react", &change, |tx| {
            let issue = crate::access::find_to_change(tx, &change.id)?;
            match ctx.actor {
                Actor::Owner => {}
                Actor::Crew(id) if crate::claims::may_work_in(tx.conn, id, issue.team)? => {}
                Actor::Crew(_) => {
                    return Err(crate::claims::wrong_team(tx.conn, &issue, "react to")?);
                }
                _ => {
                    return Err(CoreError::Forbidden(
                        "Only the owner and agents can react.".into(),
                    ));
                }
            }
            let emoji = change.emoji.as_str();
            if emoji.len() > 40
                || emoji.graphemes(true).count() != 1
                || !emoji.chars().next().is_some_and(symbol)
                || !emoji
                    .chars()
                    .all(|c| symbol(c) || matches!(c, '\u{fe0f}' | '\u{200d}'))
            {
                return Err(CoreError::Invalid("Choose a single emoji.".into()));
            }
            if let Some(comment) = change.comment
                && !tx.conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM comments
                     WHERE id=?1 AND issue_id=?2 AND trashed_at IS NULL)",
                    params![comment, issue.id],
                    |r| r.get::<_, bool>(0),
                )?
            {
                return Err(CoreError::Invalid("Choose a comment on this issue.".into()));
            }

            let author = ctx.actor.author()?;
            let args = params![issue.id, change.comment, author, emoji, tx.now];
            let added = change.add != Some(false)
                && tx.conn.execute(
                    "INSERT OR IGNORE INTO reactions(issue_id,comment_id,author,emoji,at)
                 VALUES(?1,?2,?3,?4,?5)",
                    args,
                )? != 0;
            if !added {
                if change.add == Some(true) {
                    return Ok(true);
                }
                if tx.conn.execute(
                    "UPDATE reactions SET taken_back_at=?5 WHERE issue_id=?1 AND comment_id IS ?2
                     AND author=?3 AND emoji=?4 AND taken_back_at IS NULL",
                    args,
                )? == 0
                {
                    return Ok(false);
                }
            }
            let mark = json!({"comment":change.comment, "reason":emoji});
            let (before, after) = if added {
                (Value::Null, mark)
            } else {
                (mark, Value::Null)
            };
            tx.event("issue.reaction", Some(issue.id), before, after)?;
            if added
                && ctx.actor != Actor::Owner
                && inbox::mac_notice_kinds(tx.conn)?.contains(&InboxKind::Reaction)
            {
                inbox::tell(
                    tx,
                    InboxKind::Reaction,
                    About::issue(issue.id).comment(change.comment),
                )?;
            }
            Ok(added)
        })
    }
}

fn symbol(c: char) -> bool {
    matches!(c,
        '\u{1f1e6}'..='\u{1f1ff}' | '\u{1f300}'..='\u{1faff}' | '\u{2600}'..='\u{27bf}'
        | '\u{231a}'..='\u{231b}' | '\u{23e9}'..='\u{23fa}' | '⭐' | '⭕' | '⬆' | '⬇' | '⬅')
}

pub(crate) fn on(conn: &Connection, issue: i64) -> Result<Option<Vec<Reaction>>, CoreError> {
    let mut q = conn.prepare_cached(
        "SELECT r.comment_id,r.emoji,r.author FROM reactions r
         LEFT JOIN comments c ON c.id=r.comment_id WHERE r.issue_id=?1
         AND r.taken_back_at IS NULL AND c.trashed_at IS NULL ORDER BY r.at,r.rowid",
    )?;
    let mut rows = q.query([issue])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        all.push(Reaction {
            comment: row.get(0)?,
            emoji: row.get(1)?,
            by: crate::views::shown(conn, row.get(2)?)?,
        });
    }
    Ok((!all.is_empty()).then_some(all))
}
