//! How issues are tied to each other: one blocks another, is related to it, or is a
//! duplicate of it.

use std::collections::{HashMap, VecDeque};

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::access::{find_to_change, in_the_team, may_change, may_change_one_of};
use crate::issues::{Found, find_issue, issue_name, known_issue, touch};
use crate::sizes::changed_at_once;
use crate::store::newest_event;
use crate::undo_rules::events_of_step;
use crate::{CoreError, Ctx, Store, Tx};

pub(crate) const RELATIONS: [&str; 3] = ["blocks", "related", "duplicate"];

impl Store {
    /// The owner can ask one issue to wait for a particular merge. A
    /// pre-existing block is never converted to one that ends automatically.
    pub fn goes_first(
        &self,
        ctx: &Ctx,
        first: &str,
        then: &str,
        pull: Option<i64>,
    ) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != crate::Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can choose who goes first.".into(),
            ));
        }
        self.write(ctx, "goes_first", &(first, then, pull), |tx| {
            let since = newest_event(tx.conn)?;
            let tie = Tie::find(tx, first, "blocks", then)?;
            let previous = waits_for(tx.conn, &tie)?.flatten();
            if let Some(id) = pull {
                let repo = waiting_repo(tx.conn, tie.from.id, id)?;
                let shared = crate::overlaps::conflicts(tx.conn, &tie.from)?;
                if !shared
                    .iter()
                    .any(|s| s.issue == tie.to.name && Some(&s.repo) == repo.as_ref())
                {
                    return Err(order_changed());
                }
                if previous.is_some_and(|old| old != id) {
                    return Err(order_changed());
                }
                insert_until(tx, &tie, Some(id))?;
            } else if previous.is_some() {
                remove_relation(tx, &tie)?;
            }
            events_of_step(tx.conn, since)
        })
    }

    /// Records that `from` blocks, is related to, or is a duplicate of `to`. An agent may
    /// say so if one of the two is an issue that it may change. If that does something to
    /// the other one, it has to be in a team where the agent works. Gives back the numbers of
    /// the events that the owner can take back.
    pub fn relate(
        &self,
        ctx: &Ctx,
        from: &str,
        kind: &str,
        to: &str,
    ) -> Result<Vec<i64>, CoreError> {
        self.write(ctx, "relate", &(from, kind, to), |tx| {
            let since = newest_event(tx.conn)?;
            let tie = Tie::find(tx, from, kind, to)?;
            if let Some(issue) = tie.acts_on() {
                in_the_team(tx, issue)?;
            }
            insert_relation(tx, &tie)?;
            events_of_step(tx.conn, since)
        })
    }

    /// Takes that back. If it isn't so, nothing changes. An agent may if it may change one
    /// of the two. One of them can be in the trash: it would come back with the tie, and
    /// then nobody would see before why the other one is held up. Such a one gives no say.
    /// Gives back what `relate` does.
    pub fn unrelate(
        &self,
        ctx: &Ctx,
        from: &str,
        kind: &str,
        to: &str,
    ) -> Result<Vec<i64>, CoreError> {
        self.write(ctx, "unrelate", &(from, kind, to), |tx| {
            let since = newest_event(tx.conn)?;
            let (tie, _) = Tie::find_known(tx, from, kind, to)?;
            remove_relation(tx, &tie)?;
            events_of_step(tx.conn, since)
        })
    }
}

fn is_a_relation(kind: &str) -> Result<(), CoreError> {
    if RELATIONS.contains(&kind) {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "There is no relation called \"{kind}\". Choose one of: {}.",
        RELATIONS.join(", ")
    )))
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
        is_a_relation(kind)?;
        let from = find_to_change(tx, from)?;
        let to = find_to_change(tx, to)?;
        may_change_one_of(tx, &from, &to)?;
        Tie::between(from, kind, to)
    }

    /// The same if one of the two is in the trash. A tie to that one can be there anyway, and
    /// it counts again once that issue is back. Such a one gives no say, and nobody would see
    /// anything of a tie between two of them.
    fn find_known(
        tx: &Tx,
        from: &str,
        kind: &'a str,
        to: &str,
    ) -> Result<(Tie<'a>, Option<String>), CoreError> {
        is_a_relation(kind)?;
        let (one, one_shows) = known_issue(tx.conn, from)?;
        let (other, other_shows) = known_issue(tx.conn, to)?;
        match (one_shows, other_shows) {
            (true, true) => may_change_one_of(tx, &one, &other)?,
            (true, false) => may_change(tx, &one)?,
            (false, true) => may_change(tx, &other)?,
            // Refuses it, and says why.
            (false, false) => drop(find_to_change(tx, from)?),
        }
        let hidden = if !one_shows {
            Some(one.name.clone())
        } else if !other_shows {
            Some(other.name.clone())
        } else {
            None
        };
        Ok((Tie::between(one, kind, other)?, hidden))
    }

    fn between(from: Found, kind: &'a str, to: Found) -> Result<Tie<'a>, CoreError> {
        if from.id == to.id {
            let what = match kind {
                "blocks" => "block",
                "duplicate" => "be a duplicate of",
                _ => "be related to",
            };
            return Err(CoreError::Invalid(format!(
                "{} can't {what} itself.",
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
    fn note(&self, tx: &Tx, is_so: bool, until: Option<i64>, along: bool) -> Result<(), CoreError> {
        let mut tie = json!({ "from": self.from.name, "kind": self.kind, "to": self.to.name });
        let event = if let Some(pull) = until {
            tie["until_pull"] = json!(pull);
            if along {
                tie["with"] = json!(true);
            }
            if is_so {
                "issue.wait_pull"
            } else {
                "issue.release_pull"
            }
        } else if is_so {
            "issue.relate"
        } else {
            "issue.unrelate"
        };
        for issue in [self.from.id, self.to.id] {
            touch(tx, issue)?;
            let (before, after) = if is_so {
                (Value::Null, tie.clone())
            } else {
                (tie.clone(), Value::Null)
            };
            tx.event(event, Some(issue), before, after)?;
            if until.is_some() {
                tx.conn.execute(
                    "UPDATE claims SET overlap_pending=?1
                    WHERE ended_at IS NULL AND kind='work' AND issue_id=?2",
                    [newest_event(tx.conn)?, issue],
                )?;
            }
        }
        Ok(())
    }
}

/// Ties two issues as one side of an event says, or takes that tie away. If it is so
/// already, nothing changes. One of the two can be in the trash by now.
pub(crate) fn tie_again(tx: &Tx, side: &Value, is_so: bool) -> Result<Option<String>, CoreError> {
    let part = |name: &str| side[name].as_str().unwrap_or_default();
    let (tie, hidden) = Tie::find_known(tx, part("from"), part("kind"), part("to"))?;
    let until = side["until_pull"].as_i64();
    if is_so {
        if let Some(id) = until
            && waiting_repo(tx.conn, tie.from.id, id)?.is_none()
        {
            return Err(order_changed());
        }
        insert_until(tx, &tie, until)?;
        Ok(hidden)
    } else {
        if waits_for(tx.conn, &tie)?.is_some_and(|now| now != until) {
            return Err(order_changed());
        }
        remove_relation(tx, &tie)?;
        Ok(None)
    }
}

fn order_changed() -> CoreError {
    CoreError::Invalid(
        "The pull request or the block changed. Check both issues and try again.".into(),
    )
}

/// None is no relation. Some(None) is one that belongs to the person who made it.
fn waits_for(conn: &Connection, tie: &Tie) -> Result<Option<Option<i64>>, CoreError> {
    Ok(conn
        .query_row(
            &format!("SELECT until_pull FROM relations WHERE {SAYS_SO}"),
            params![tie.from.id, tie.to.id, tie.kind],
            |row| row.get(0),
        )
        .optional()?)
}

// Starting a wait, keeping it and undoing its removal all need the same live link.
fn waiting_repo(conn: &Connection, issue: i64, pull: i64) -> Result<Option<String>, CoreError> {
    Ok(conn.query_row(
        "SELECT r.name FROM issue_pulls ip JOIN pull_requests p ON p.id=ip.pull_id
         JOIN repos r ON r.id=p.repo_id JOIN issues i ON i.id=ip.issue_id
         JOIN teams t ON t.id=i.team_id JOIN repo_teams rt ON rt.team_id=t.id AND rt.repo_id=r.id
         WHERE ip.issue_id=?1 AND p.id=?2 AND p.counts_here AND p.state IN ('open','draft')
           AND ip.kind IN ('part','finishes') AND rt.linked_at IS NOT NULL AND t.trashed_at IS NULL AND i.trashed_at IS NULL",
        [issue,pull], |r| r.get(0)).optional()?)
}

pub(crate) fn release_finished_waits(tx: &Tx, pull: i64, along: bool) -> Result<(), CoreError> {
    let mut q = tx
        .conn
        .prepare_cached("SELECT from_id,to_id FROM relations WHERE until_pull=?1")?;
    let ties = q
        .query_map([pull], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    for (from, to) in ties {
        if waiting_repo(tx.conn, from, pull)?.is_some() {
            continue;
        }
        let known = |id| known_issue(tx.conn, &issue_name(tx.conn, id)?).map(|(found, _)| found);
        remove_tie(
            tx,
            &Tie::between(known(from)?, "blocks", known(to)?)?,
            along,
        )?;
    }
    Ok(())
}

fn insert_relation(tx: &Tx, tie: &Tie) -> Result<(), CoreError> {
    insert_until(tx, tie, None)
}

fn insert_until(tx: &Tx, tie: &Tie, until: Option<i64>) -> Result<(), CoreError> {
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
    check_circle(tx.conn, kind, from.id, to.id)?;
    tx.conn.execute(
        "INSERT INTO relations(from_id, to_id, kind, until_pull) VALUES(?1, ?2, ?3, ?4)",
        params![from.id, to.id, kind, until],
    )?;
    tie.note(tx, true, until, false)
}

fn remove_relation(tx: &Tx, tie: &Tie) -> Result<(), CoreError> {
    remove_tie(tx, tie, false)
}

fn remove_tie(tx: &Tx, tie: &Tie, along: bool) -> Result<(), CoreError> {
    let until = waits_for(tx.conn, tie)?.flatten();
    if until.is_some() && !matches!(tx.ctx.actor, crate::Actor::Owner | crate::Actor::System) {
        return Err(CoreError::Forbidden(
            "The owner chose who goes first. Wait for the merge or ask the owner.".into(),
        ));
    }
    let removed = tx.conn.execute(
        &format!("DELETE FROM relations WHERE {SAYS_SO}"),
        params![tie.from.id, tie.to.id, tie.kind],
    )?;
    if removed == 0 {
        return Ok(());
    }
    tie.note(tx, false, until, along)
}

/// Only the issue being edited needs permission. It is the one blocked or
/// marked as a duplicate. A link between related issues works both ways.
pub(crate) fn set_relations(
    tx: &Tx,
    issue: &Found,
    kind: &str,
    add: &[String],
    remove: &[String],
) -> Result<(), CoreError> {
    changed_at_once(add.len() + remove.len())?;
    let tie = |other: Found| {
        if kind == "blocks" {
            Tie::between(other, kind, issue.clone())
        } else {
            Tie::between(issue.clone(), kind, other)
        }
    };
    let on: Vec<_> = add
        .iter()
        .map(|id| tie(find_issue(tx.conn, id)?))
        .collect::<Result<_, _>>()?;
    // A link to an issue in the trash would come back with it.
    let off: Vec<_> = remove
        .iter()
        .map(|id| tie(known_issue(tx.conn, id)?.0))
        .collect::<Result<_, _>>()?;
    if let Some(both) = on.iter().find(|one| {
        off.iter()
            .any(|other| one.from.id == other.from.id && one.to.id == other.to.id)
    }) {
        let (what, other) = match kind {
            "blocks" => ("blocked by", &both.from),
            "duplicate" => ("a duplicate of", &both.to),
            _ => ("related to", &both.to),
        };
        return Err(CoreError::Invalid(format!(
            "This asks for {} to be {what} {} and not to be. Say one of the two.",
            issue.name, other.name
        )));
    }
    for tie in &off {
        remove_relation(tx, tie)?;
    }
    for tie in &on {
        insert_relation(tx, tie)?;
    }
    Ok(())
}

pub(crate) fn check_circle(
    conn: &Connection,
    kind: &str,
    from: i64,
    to: i64,
) -> Result<(), CoreError> {
    if kind != "related"
        && let Some(chain) = chain(conn, kind, to, from)?
    {
        let verb = if kind == "blocks" {
            "blocks"
        } else {
            "is a duplicate of"
        };
        let mut message = format!(
            "That would make a circle: {} {verb} {}",
            issue_name(conn, from)?,
            issue_name(conn, to)?
        );
        // The chain starts at `to`, which the message has named already.
        for id in &chain[1..] {
            message.push_str(&format!(", which {verb} "));
            message.push_str(&issue_name(conn, *id)?);
        }
        message.push('.');
        return Err(CoreError::Invalid(message));
    }
    Ok(())
}

/// The shortest way from `start` to `end` along one kind of relation, both included, if
/// there is one. Finished and trashed issues count: either can come back.
fn chain(
    conn: &Connection,
    kind: &str,
    start: i64,
    end: i64,
) -> Result<Option<Vec<i64>>, CoreError> {
    let mut statement =
        conn.prepare("SELECT to_id FROM relations WHERE from_id = ?1 AND kind = ?2")?;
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
        for next in statement.query_map((issue, kind), |r| r.get::<_, i64>(0))? {
            let next = next?;
            came_from.entry(next).or_insert_with(|| {
                waiting.push_back(next);
                Some(issue)
            });
        }
    }
    Ok(None)
}

/// The same wait applies when we grant a merge, describe it, and tell the agent.
pub(crate) const WAITING_FOR_PULL: &str =
    "SELECT b.to_id FROM relations b JOIN issues f ON f.id=b.from_id JOIN teams t ON t.id=f.team_id
     WHERE b.until_pull IS NOT NULL AND f.trashed_at IS NULL AND t.trashed_at IS NULL";
