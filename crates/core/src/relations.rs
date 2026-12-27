//! How issues are tied to each other: one blocks another, is related to it, or is a
//! duplicate of it.

use std::collections::{HashMap, VecDeque};

use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::access::{in_the_team, may_change_one_of};
use crate::issues::{Found, find_issue, issue_name, touch};
use crate::sizes::changed_at_once;
use crate::{CoreError, Ctx, Store, Tx};

const RELATIONS: [&str; 3] = ["blocks", "related", "duplicate"];

impl Store {
    /// Records that `from` blocks, is related to, or is a duplicate of `to`. An agent may
    /// say so if one of the two is an issue that it may change. If that does something to
    /// the other one, it has to be in a team where the agent works.
    pub fn relate(&self, ctx: &Ctx, from: &str, kind: &str, to: &str) -> Result<(), CoreError> {
        self.write(ctx, "relate", &(from, kind, to), |tx| {
            let tie = Tie::find(tx, from, kind, to)?;
            if let Some(issue) = tie.acts_on() {
                in_the_team(tx, issue)?;
            }
            insert_relation(tx, &tie)
        })
    }

    /// Takes that back. If it isn't so, nothing changes. An agent may if it may change one
    /// of the two.
    pub fn unrelate(&self, ctx: &Ctx, from: &str, kind: &str, to: &str) -> Result<(), CoreError> {
        self.write(ctx, "unrelate", &(from, kind, to), |tx| {
            remove_relation(tx, &Tie::find(tx, from, kind, to)?)
        })
    }
}

/// Two issues and what is said of them.
struct Tie<'a> {
    from: Found,
    kind: &'a str,
    to: Found,
}

/// Which rows of `relations` say what a tie does. Being related goes both ways.
const SAYS_SO: &str = "kind = ?3 AND ((from_id = ?1 AND to_id = ?2)
     OR (?3 = 'related' AND from_id = ?2 AND to_id = ?1))";

impl<'a> Tie<'a> {
    fn find(tx: &Tx, from: &str, kind: &'a str, to: &str) -> Result<Tie<'a>, CoreError> {
        if !RELATIONS.contains(&kind) {
            return Err(CoreError::Invalid(format!(
                "There is no relation called \"{kind}\". Choose one of: {}.",
                RELATIONS.join(", ")
            )));
        }
        let from = find_issue(tx.conn, from)?;
        let to = find_issue(tx.conn, to)?;
        may_change_one_of(tx, &from, &to)?;
        Tie::between(from, kind, to)
    }

    fn between(from: Found, kind: &'a str, to: Found) -> Result<Tie<'a>, CoreError> {
        if from.id == to.id {
            return Err(CoreError::Invalid(format!(
                "{} can't be related to itself.",
                from.name
            )));
        }
        Ok(Tie { from, kind, to })
    }

    /// The issue that is held up, or that isn't needed because of the other one. Being
    /// related does nothing to either.
    fn acts_on(&self) -> Option<&Found> {
        match self.kind {
            "blocks" => Some(&self.to),
            "duplicate" => Some(&self.from),
            _ => None,
        }
    }

    /// Both issues changed, and each has it in its history.
    fn note(&self, tx: &Tx, event: &str, is_so: bool) -> Result<(), CoreError> {
        let tie = json!({ "from": self.from.name, "kind": self.kind, "to": self.to.name });
        for issue in [self.from.id, self.to.id] {
            touch(tx, issue)?;
            let (before, after) = if is_so {
                (Value::Null, tie.clone())
            } else {
                (tie.clone(), Value::Null)
            };
            tx.event(event, Some(issue), before, after)?;
        }
        Ok(())
    }
}

fn insert_relation(tx: &Tx, tie: &Tie) -> Result<(), CoreError> {
    let Tie { from, kind, to } = tie;
    let values = params![from.id, to.id, kind];
    let recorded: bool = tx.conn.query_row(
        &format!("SELECT EXISTS(SELECT 1 FROM relations WHERE {SAYS_SO})"),
        values,
        |r| r.get(0),
    )?;
    if recorded {
        return Ok(());
    }
    if *kind == "blocks"
        && let Some(chain) = blocking_chain(tx.conn, to.id, from.id)?
    {
        let mut message = format!("That would make a circle: {} blocks {}", from.name, to.name);
        // The chain starts at `to`, which the message has named already.
        for id in &chain[1..] {
            message.push_str(", which blocks ");
            message.push_str(&issue_name(tx.conn, *id)?);
        }
        message.push('.');
        return Err(CoreError::Invalid(message));
    }
    tx.conn.execute(
        "INSERT INTO relations(from_id, to_id, kind) VALUES(?1, ?2, ?3)",
        values,
    )?;
    tie.note(tx, "issue.relate", true)
}

fn remove_relation(tx: &Tx, tie: &Tie) -> Result<(), CoreError> {
    let removed = tx.conn.execute(
        &format!("DELETE FROM relations WHERE {SAYS_SO}"),
        params![tie.from.id, tie.to.id, tie.kind],
    )?;
    if removed == 0 {
        return Ok(());
    }
    tie.note(tx, "issue.unrelate", false)
}

/// Says which issues block this one from now on, and which don't any more. What is so
/// already stays. Whoever calls this has made sure that the issue may be changed.
pub(crate) fn set_blockers(
    tx: &Tx,
    issue: &Found,
    blocked_by: &[String],
    not_blocked_by: &[String],
) -> Result<(), CoreError> {
    changed_at_once(blocked_by.len() + not_blocked_by.len())?;
    let ties = |ids: &[String]| -> Result<Vec<Tie>, CoreError> {
        let tie = |id: &String| Tie::between(find_issue(tx.conn, id)?, "blocks", issue.clone());
        ids.iter().map(tie).collect()
    };
    let (on, off) = (ties(blocked_by)?, ties(not_blocked_by)?);
    let is_off = |tie: &&Tie| off.iter().any(|other| other.from.id == tie.from.id);
    if let Some(both) = on.iter().find(is_off) {
        return Err(CoreError::Invalid(format!(
            "This asks for {} to be blocked by {} and not to be. Say one of the two.",
            issue.name, both.from.name
        )));
    }
    // First, because one of these may be all that would close a circle.
    for tie in &off {
        remove_relation(tx, tie)?;
    }
    for tie in &on {
        insert_relation(tx, tie)?;
    }
    Ok(())
}

/// The shortest way from `start` to `end` along "blocks", both included, if
/// there is one. Finished and trashed issues count: either can come back.
fn blocking_chain(conn: &Connection, start: i64, end: i64) -> Result<Option<Vec<i64>>, CoreError> {
    let mut statement =
        conn.prepare("SELECT to_id FROM relations WHERE from_id = ?1 AND kind = 'blocks'")?;
    let mut came_from = HashMap::from([(start, None::<i64>)]);
    let mut waiting = VecDeque::from([start]);
    while let Some(issue) = waiting.pop_front() {
        if issue == end {
            let mut chain = vec![end];
            let mut at = end;
            while let Some(Some(before)) = came_from.get(&at) {
                at = *before;
                chain.push(at);
            }
            chain.reverse();
            return Ok(Some(chain));
        }
        for next in statement.query_map([issue], |r| r.get::<_, i64>(0))? {
            let next = next?;
            came_from.entry(next).or_insert_with(|| {
                waiting.push_back(next);
                Some(issue)
            });
        }
    }
    Ok(None)
}
